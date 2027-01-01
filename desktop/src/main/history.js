'use strict';
/*
 * History: one list of every sale, baki, payment and return, with search and filters; the details of
 * one entry (and what can be done with it: edit, return items, void); a customer's khata as a
 * running-balance statement, and the same for a supplier's dena.
 *
 * Nothing here stores a balance: every figure is worked out from the entries each time, so it cannot
 * drift. checkBalances() proves that each khata's last line equals what the customer owes now.
 */
const { summarize, summarizePurchases, dueDelta, purchaseDelta, toQtyMilli, CASH_SALE_ID } = require('../shared/schema');
const TM = require('../shared/textmatch');
const money = require('../shared/money');
const { err } = require('./auth');
const crypto = require('node:crypto');

const MERGE_FROM = '#merged from quick baki';
const isMergeNote = (n) => typeof n === 'string' && n.startsWith('#merged');
const EDITED = '#edited';
const CUT = '#cut'; // b091: cut on the khata page (a void that stays visible there)
const { editsOf, amountOnly } = require('./khataline');
const UNDO = '#undo'; // b073: a payment taken back with ফেরত নিন right after it was made: as if it never happened
/** b073: the status fields a row carries (baki: what is left of it; a payment: what it paid). */
function bkOf(m, e) {
  const b = m.get(e.id);
  if (!b) return {};
  if (b.applies) return { applies: b.applies };
  return { bk: { orig: b.orig, left: b.left, collected: b.collected, lastAt: b.lastAt, debtId: b.debtId, customerId: b.customerId } };
}
// by time; entries saved in the same millisecond keep the order they were saved in (rowid)
const byTime = (a, b) => a.created_at - b.created_at || (a._r || 0) - (b._r || 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const dayKey = (ts, tzMin) => new Date(ts - (Number(tzMin) || 0) * 60000).toISOString().slice(0, 10);

/** What kind of row it is in History: cash / baki / received / return / adjust. */
function kindOf(e) {
  if (e.type === 'sale') return e.customer_id === CASH_SALE_ID || (e.total || 0) - (e.paid || 0) <= 0 ? 'cash' : 'baki';
  if (e.type === 'payment') return 'received';
  if (e.type === 'return') return 'return';
  return (e.amount || 0) > 0 ? 'baki' : 'adjust';
}
/** The amount shown on a History row. */
const shownAmount = (e) => (e.type === 'sale' ? e.total || 0 : Math.abs(e.amount || 0));

/**
 * b110: one sold item for the khata page, the sent page and the print — its name, and quantity × price as SAVED in
 * that sale (never the product's price today): u unit, pr price (paisa), lt the line's amount (qty × price, or the
 * taka asked for when sold by taka). a = an amount-only line (no quantity × price under it).
 */
function khItem(it) {
  const q = Number(it.qty), pr = Number(it.price);
  const lt = Number(it.taka) > 0 ? Number(it.taka) : Number.isFinite(q) && Number.isFinite(pr) ? Math.round(q * pr) : 0;
  return { n: it.name, p: it.product_id || '', q: it.qty, u: it.unit || '', ...(Number.isFinite(pr) ? { pr, lt } : {}), ...(Number(it.taka) > 0 ? { tk: Number(it.taka) } : {}), ...(it.amount ? { a: 1 } : {}) };
}


module.exports = {
  // ---------- shared pieces ----------
  /** Which quick baki was linked to which customer: Map quickId -> customerId. */
  mergeMap() {
    const fp = this.db.get("SELECT COUNT(*) || ':' || COALESCE(MAX(created_at), 0) k FROM audit WHERE action IN ('customer.merge', 'customer.unmerge')").k;
    if (this._merge && this._merge.k === fp) return this._merge.m;
    const m = new Map();
    for (const a of this.db.all("SELECT action, target_id, detail FROM audit WHERE action IN ('customer.merge', 'customer.unmerge') AND deleted = 0 ORDER BY created_at, rowid")) {
      if (a.action === 'customer.unmerge') { m.delete(a.target_id); continue; } // (b070: ফেরত নিন right after the merge)
      try { const d = JSON.parse(a.detail || '{}'); if (d.toId) m.set(a.target_id, d.toId); } catch (e) { /* skip */ }
    }
    this._merge = { k: fp, m };
    return m;
  },
  /** Sale numbers (#1, #2 … in the order they were made); an edited sale keeps its number. */
  saleNos() {
    const fp = this.db.get("SELECT COUNT(*) || ':' || COALESCE(MAX(updated_at), 0) k FROM entries WHERE type = 'sale'").k;
    if (this._nos && this._nos.k === fp) return this._nos.m;
    const m = new Map(), later = [];
    let n = 0;
    for (const r of this.db.all("SELECT id, ref_id FROM entries WHERE type = 'sale' AND deleted = 0 ORDER BY created_at, id")) {
      if (r.ref_id) later.push(r); else m.set(r.id, ++n);
    }
    for (let pass = 0; pass < 4 && later.length; pass++) {
      for (let i = later.length - 1; i >= 0; i--) if (m.has(later[i].ref_id)) { m.set(later[i].id, m.get(later[i].ref_id)); later.splice(i, 1); }
    }
    this._nos = { k: fp, m };
    return m;
  },
  /** Every void (target id -> { at, staff, reason, edited }). */
  voidMap() {
    const m = new Map();
    for (const v of this.db.all("SELECT ref_id, note, method, created_at, staff_id FROM entries WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL")) {
      m.set(v.ref_id, { at: v.created_at, staffId: v.staff_id, reason: v.note === EDITED || v.note === UNDO || v.note === CUT ? '' : v.note || '', edited: v.note === EDITED, undone: v.note === UNDO,
        cut: v.note === CUT, via: v.note === CUT ? (v.method === 'none' ? '' : v.method || 'pin') : '' }); // (b091: "#cut" = cut on the khata page)
    }
    return m;
  },
  /**
   * b081: the entry each voice note belongs to — a nameless baki's first sale / baki line (not voided), on the
   * customer row that holds the voice (it stays there when the baki is named, linked, part-paid or paid off).
   * Map entryId -> { vid: that customer row's id, vms: its length in ms }. Lists carry only these, never the audio.
   */
  voiceMap() {
    const vs = this.db.all('SELECT id, voice_ms FROM customers WHERE voice_ms > 0');
    const m = new Map(); if (!vs.length) return m;
    const ms = new Map(vs.map((r) => [r.id, r.voice_ms]));
    const voided = new Set(this.db.all("SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL").map((r) => r.ref_id));
    const seen = new Set(), ids = [...ms.keys()];
    for (let i = 0; i < ids.length; i += 400) {
      const part = ids.slice(i, i + 400);
      for (const e of this.db.all(`SELECT id, customer_id, type, amount, note FROM entries WHERE deleted = 0 AND type IN ('sale', 'adjust') AND customer_id IN (${part.map(() => '?').join(',')}) ORDER BY created_at, rowid`, ...part)) {
        if (seen.has(e.customer_id) || voided.has(e.id)) continue;
        if (e.type === 'adjust' && (!(e.amount > 0) || isMergeNote(e.note))) continue;
        seen.add(e.customer_id); m.set(e.id, { vid: e.customer_id, vms: ms.get(e.customer_id) });
      }
    }
    return m;
  },
  staffNames() { return Object.fromEntries(this.db.all('SELECT id, name FROM staff').map((s) => [s.id, s.name])); },
  /**
   * A customer's entries as their khata shows them: their own, plus the entries of any quick baki that
   * was linked to them (in place of the one "moved from quick baki" line). Void rows are included.
   */
  rowsOf(id) { return this.db.all('SELECT rowid AS _r, * FROM entries WHERE customer_id = ? AND deleted = 0', id).map((e) => this.db.decode('entries', e)); },
  khataEntries(id) {
    const own = this.rowsOf(id);
    const quicks = [...this.mergeMap()].filter(([, to]) => to === id).map(([from]) => from);
    if (!quicks.length) return own;
    const tags = new Map(this.db.all(`SELECT id, notes FROM customers WHERE id IN (${quicks.map(() => '?').join(',')})`, ...quicks).map((r) => [r.id, r.notes || '']));
    const out = own.filter((e) => !(e.type === 'adjust' && e.note === MERGE_FROM));
    for (const q of quicks) for (const e of this.rowsOf(q)) if (!(e.type === 'adjust' && isMergeNote(e.note))) out.push({ ...e, fromQuick: q, quickTag: tags.get(q) || '' });
    return out;
  },
  /**
   * b136: since when has a customer not paid — the ONE count behind ধীরে শোধ, কত দিন টাকা দেননি and usageStats.
   * From the LATER of their last payment and the day their present baki began (the last time the balance went from zero
   * or less to above zero). The balance goes line by line as on the khata page (khataStatement): cut / cancelled / edited
   * entries out, an edited sale once, returns and the opening baki in, a linked nameless baki at its own dates.
   * One pass over the entries, kept while they are unchanged; after new entries only their customers are read again.
   * Map customerId → { pay (last payment), began, since }.
   */
  sinceMap() {
    const moved = this.mergeMap(), K = this._since, r0 = K ? K.r : 0;
    // (what is there now, and how the part already read looks: an older entry changed → everything is read again)
    const f = this.db.get(`SELECT COUNT(*) n, COALESCE(MAX(rowid), 0) r, COALESCE(SUM(updated_at % 1000003 + deleted), 0) s,
      COALESCE(SUM(rowid <= ?), 0) n0, COALESCE(SUM(CASE WHEN rowid <= ? THEN updated_at % 1000003 + deleted END), 0) s0 FROM entries`, r0, r0);
    const same = K && K.mk === this._merge.k && f.n0 === K.n && f.s0 === K.s;
    if (same && f.n === K.n) return K.m;
    const read = (m, where, args) => {
      const q = `SELECT e.customer_id AS c, e.created_at AS at, CASE e.type WHEN 'sale' THEN e.total - e.paid WHEN 'payment' THEN -e.amount WHEN 'adjust' THEN e.amount ELSE -(e.amount - COALESCE(e.refunded, 0)) END AS d, e.type = 'payment' AS p${moved.size ? ", CASE WHEN e.type = 'adjust' AND e.note LIKE '#merged%' THEN e.note END AS mg" : ''}
        FROM entries e WHERE e.deleted = 0 AND e.type IN ('sale', 'payment', 'adjust', 'return') AND ${where}
        AND e.id NOT IN (SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL) ORDER BY e.created_at, e.rowid`;
      const into = new Set(moved.values()), seen = new Map();
      for (const e of this.db.all(q, ...args)) {
        let c = e.c;
        if (moved.size) { // (as khataEntries: the linked baki's own lines in place of the one "moved" line)
          const to = moved.get(c);
          if (e.mg && (to || (e.mg === MERGE_FROM && into.has(c)))) continue;
          if (to) c = to;
        }
        let x = seen.get(c); if (!x) seen.set(c, x = { bal: 0, pay: 0, began: 0, since: 0 });
        const was = x.bal; x.bal += e.d;
        if (was <= 0 && x.bal > 0) x.began = e.at;
        if (e.p) x.pay = e.at;
      }
      for (const [c, x] of seen) { x.since = Math.max(x.pay, x.began); m.set(c, x); }
    };
    let m = same ? K.m : new Map();
    if (same) {
      const ch = new Set();
      for (const e of this.db.all("SELECT customer_id AS c, (SELECT t.customer_id FROM entries t WHERE t.id = e.ref_id AND e.type = 'void') AS t FROM entries e WHERE rowid > ?", r0)) for (const c of [e.c, e.t]) if (c && c !== CASH_SALE_ID) ch.add(moved.get(c) || c);
      if (ch.size > 60) m = new Map();
      else if (ch.size) { const ids = [...ch].concat([...moved].filter(([, to]) => ch.has(to)).map(([q]) => q)); for (const c of ch) m.delete(c); if (ids.length > 300) m = new Map(); else read(m, `e.customer_id IN (${ids.map(() => '?').join(',')})`, ids); }
    }
    if (!same || !m.size) { m = new Map(); read(m, 'e.customer_id != ?', [CASH_SALE_ID]); }
    this._since = { mk: this._merge.k, n: f.n, r: f.r, s: f.s, m };
    return m;
  },
  /** …counted to today: (a customer of listCustomers()) → { days (whole Bangladesh days), pay (0: never) } */
  unpaidDays(now = Date.now()) {
    const m = this.sinceMap(), day = (ts) => Math.floor((ts + 6 * 3600e3) / 86400e3), today = day(now);
    return (c) => { const x = m.get(c.id); return { days: Math.max(0, today - day((x && x.since) || c.created_at || now)), pay: (x && x.pay) || 0 }; };
  },
  /** Product names for search (both names + Banglish), cached by the products table. */
  productKeys() {
    const fp = this.db.get("SELECT COUNT(*) || ':' || COALESCE(MAX(updated_at), 0) k FROM products").k;
    if (this._pkeys && this._pkeys.k === fp) return this._pkeys.m;
    const m = new Map();
    for (const p of this.db.all('SELECT id, name, name_en, name_bn FROM products')) m.set(p.id, TM.keysOf(p.name, p.name_en, p.name_bn));
    this._pkeys = { k: fp, m };
    return m;
  },

  // ---------- History ----------
  /**
   * history({ from, to, type, staffId, q, offset, limit, tz }) → a page of rows (newest first), how many
   * match, the period's totals (sales, cash, baki, received) and each day's sales for the day headers.
   * type: all | cash | baki | received | return. Voided rows are only in "all".
   */
  history({ from, to, type = 'all', staffId, q, offset = 0, limit = 50, tz, all, home } = {}) {
    this.session.require('customer.view');
    const a = Number(from) || 0, b = Number(to) || Date.now() + 60000;
    const query = String(q || '').trim();
    const args = [a, b];
    let sql = `SELECT id, customer_id, type, total, paid, amount, refunded, discount, method, note, ref_id, staff_id, created_at, hidden_home${query ? ', items' : ''}
      FROM entries WHERE deleted = 0 AND created_at >= ? AND created_at < ? AND type != 'void'`;
    if (staffId) { sql += ' AND staff_id = ?'; args.push(String(staffId)); }
    sql += ' ORDER BY created_at DESC, rowid DESC';
    const voids = this.voidMap(), nos = this.saleNos(), moved = this.mergeMap();
    const cust = new Map(this.db.all('SELECT id, name, quick, notes, deleted FROM customers').map((c) => [c.id, c]));
    let rows = this.db.all(sql, ...args).filter((e) => !(e.type === 'adjust' && isMergeNote(e.note)) && !(voids.get(e.id) || {}).edited && !(voids.get(e.id) || {}).undone);
    // b087: "হোম থেকে লুকান" — Home's list leaves them out (they still count in its day totals); History shows them
    // with a লুকানো tag, and its লুকানো filter has only them
    if (home) rows = rows.filter((e) => !e.hidden_home && !(e.type === 'adjust' && this.isOpeningNote(e.note))); // (b090: an opening balance is not a day's transaction)
    const hiddenCount = home ? 0 : rows.filter((e) => e.hidden_home && !voids.has(e.id)).length;
    if (type === 'hidden') rows = rows.filter((e) => e.hidden_home && !voids.has(e.id));
    const want = { cash: 'cash', baki: 'baki', received: 'received', return: 'return', returns: 'return' }[type];
    if (want) rows = rows.filter((e) => !voids.has(e.id) && kindOf(e) === want);
    // b075 (Home feed): বিক্রি = every sale (cash and baki); বাকি = baki sales only (paid off or not)
    if (type === 'sales') rows = rows.filter((e) => !voids.has(e.id) && e.type === 'sale');
    if (type === 'bakisales') rows = rows.filter((e) => !voids.has(e.id) && e.type === 'sale' && e.customer_id !== CASH_SALE_ID && (e.total || 0) - (e.paid || 0) > 0);
    if (query) {
      const qa = TM.asciiDigits(query).replace(/[,৳\s]/g, '');
      const num = /^#?\d+(\.\d{1,2})?$/.test(qa) ? qa : '';
      const noOnly = num.startsWith('#'), n = Number(num.replace('#', ''));
      const pk = this.productKeys(), keyCache = new Map();
      const nameKeys = (c) => { if (!keyCache.has(c.id)) keyCache.set(c.id, TM.keysOf(c.name || '', c.quick || c.deleted ? c.notes || '' : '')); return keyCache.get(c.id); };
      rows = rows.filter((e) => {
        if (num) {
          if (e.type === 'sale' && nos.get(e.id) === n) return true;
          if (noOnly) return false;
          const p = Math.round(n * 100);
          if ([e.total, e.amount, e.paid].some((v) => v != null && Math.abs(v) === p)) return true;
        }
        const c = cust.get(e.customer_id);
        if (c && TM.score(query, nameKeys(c)) > 0) return true;
        let items = e.items;
        if (typeof items === 'string') { try { items = JSON.parse(items); } catch (x) { items = []; } }
        return (items || []).some((it) => TM.score(query, pk.get(it.product_id) || TM.keysOf(it.name)) > 0 || TM.score(query, TM.keysOf(it.name)) > 0);
      });
    }
    // totals for the period (voided rows count for nothing) and per day, for the sticky headers
    const sum = { sales: 0, salesCount: 0, cash: 0, baki: 0, received: 0, returns: 0 };
    const days = {};
    for (const e of rows) {
      if (voids.has(e.id)) continue;
      const d = dayKey(e.created_at, tz), day = days[d] || (days[d] = { sales: 0, count: 0, entries: 0 });
      day.entries++;
      if (e.type === 'sale') { sum.sales += e.total; sum.salesCount++; sum.cash += e.customer_id === CASH_SALE_ID ? e.total : e.paid || 0; sum.baki += Math.max(0, (e.total || 0) - (e.paid || 0)); day.sales += e.total; day.count++; }
      else if (e.type === 'payment') sum.received += e.amount || 0;
      else if (e.type === 'return') sum.returns += e.amount || 0;
      // (b076: বাকি = baki given on sales, as হিসাব and Home's day bands count it; opening dues are not that day's baki)
    }
    const off = Math.max(0, Number(offset) || 0), lim = all ? Math.max(1, rows.length) : Math.min(200, Math.max(1, Number(limit) || 50));
    const page = rows.slice(off, off + lim);
    const full = new Map(page.length ? this.db.all(`SELECT id, items FROM entries WHERE id IN (${page.map(() => '?').join(',')})`, ...page.map((e) => e.id)).map((r) => [r.id, r.items]) : []);
    const names = this.staffNames();
    const bks = this.bakiStatusFor(page.map((e) => ({ ...e, customer_id: e.customer_id })));
    const vm = this.voiceMap();
    const out = page.map((e) => {
      let items = []; try { items = JSON.parse(full.get(e.id) || '[]') || []; } catch (x) { items = []; }
      const c = cust.get(e.customer_id), to = moved.get(e.customer_id), toC = to ? cust.get(to) : null, v = voids.get(e.id);
      return {
        id: e.id, type: e.type, kind: kindOf(e), at: e.created_at, day: dayKey(e.created_at, tz), amount: shownAmount(e), total: e.total, paid: e.paid, refunded: e.refunded,
        method: e.method || '', note: e.note || '',
        customerId: e.customer_id === CASH_SALE_ID ? null : to || e.customer_id, cash: e.customer_id === CASH_SALE_ID,
        name: toC ? toC.name || '' : c ? c.name || '' : '', quick: !!(c && (c.quick || (to && !c.name))), tag: c && (c.quick || to) ? c.notes || '' : '', movedTo: to || null,
        items: items.map((it) => ({ n: it.name, p: it.product_id || '', q: it.qty, ...(it.amount ? { a: 1 } : {}) })), no: e.type === 'sale' ? nos.get(e.id) || null : null,
        voided: !!v, edited: e.type === 'sale' && !!e.ref_id, staff: names[e.staff_id] || '', hidden: !!e.hidden_home, ...bkOf(bks, e), ...(vm.get(e.id) || {}),
      };
    });
    const staffList = this.db.all('SELECT id, name FROM staff WHERE deleted = 0 ORDER BY name');
    return { rows: out, count: rows.length, more: off + lim < rows.length, summary: sum, days, staff: staffList, hiddenCount, ...(home ? {} : { rem: this.remindMap() }) };
  },
  /** b100: one row as History has it (a notification for a nameless baki opens its sheet from this). */
  entryRow({ id } = {}) {
    this.session.require('customer.view');
    const e = this.db.getRow('entries', String(id || ''));
    if (!e || e.deleted) return null;
    return this.history({ from: e.created_at, to: e.created_at + 1, all: true, tz: -360 }).rows.find((x) => x.id === e.id) || null;
  },

  /**
   * b075: Home's "সব লেনদেন" — one page = 30 Dhaka calendar days ending at `to` (default: the end of today),
   * moved further back past any empty stretch. rows: newest first, as History has them (with the baki
   * status); days: each day's FULL totals (whatever the filter), from one grouped query.
   * type: all | sales | bakisales | received; q: History's search (names, tags, products, amounts).
   * b121: days = 1 → just the day ending at `to` (after a sale, Home redraws today's rows only).
   */
  homeFeed({ to, type = 'all', q, days: nDays } = {}) {
    this.session.require('customer.view');
    const DAYMS = 86400000, BDMS = 6 * 3600000;
    const dayStart = (ts) => Math.floor((ts + BDMS) / DAYMS) * DAYMS - BDMS;
    let end = Number(to) || dayStart(Date.now()) + DAYMS;
    const oldest = this.db.get("SELECT MIN(created_at) t FROM entries WHERE deleted = 0 AND type != 'void'").t;
    const kind = { all: 'all', sales: 'sales', baki: 'bakisales', bakisales: 'bakisales', received: 'received', pay: 'received' }[type] || 'all';
    const one = Number(nDays) === 1;
    let start = end - (one ? 1 : 30) * DAYMS, h = { rows: [] };
    for (let i = 0; i < (one ? 1 : 60); i++) { // (skip months with nothing in them, up to the very first record)
      h = this.history({ from: start, to: end, type: kind, q, all: true, tz: -360, home: true });
      if (h.rows.length || oldest == null || start <= oldest) break;
      end = start; start = end - 30 * DAYMS;
    }
    const days = {};
    for (const r of this.db.all(`SELECT CAST((created_at + ${BDMS}) / ${DAYMS} AS INTEGER) dn,
        SUM(CASE WHEN type = 'sale' THEN total ELSE 0 END) billed, SUM(CASE WHEN type = 'sale' THEN 1 ELSE 0 END) n,
        SUM(CASE WHEN type = 'sale' THEN paid ELSE 0 END) cash, SUM(CASE WHEN type = 'sale' THEN total - paid ELSE 0 END) baki,
        SUM(CASE WHEN type = 'payment' THEN amount ELSE 0 END) recv
      FROM entries WHERE deleted = 0 AND type != 'void' AND created_at >= ? AND created_at < ?
        AND id NOT IN (SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL)
      GROUP BY dn`, start, end)) {
      days[new Date(r.dn * DAYMS).toISOString().slice(0, 10)] = { billed: r.billed || 0, n: r.n || 0, cash: r.cash || 0, baki: r.baki || 0, recv: r.recv || 0 };
    }
    return { from: start, to: end, rows: h.rows, days, hidden: this.hiddenByDay(start, end), atStart: oldest == null || start <= oldest, rem: this.remindMap() }; // (b100: the bells)
  },

  /** Balance before and after one entry, on the khata it belongs to. */
  balanceAround(list, e) {
    const vo = new Set(list.filter((x) => x.type === 'void').map((x) => x.ref_id));
    let before = 0;
    for (const x of list) if (x.type !== 'void' && !vo.has(x.id) && byTime(x, e) < 0) before += dueDelta(x);
    return { before, after: before + (vo.has(e.id) ? 0 : dueDelta(e)) };
  },
  /** Everything about one entry, for the detail sheet. */
  entryDetail({ id }) {
    this.session.require('customer.view');
    const e = this.db.getRow('entries', String(id || ''));
    if (!e || e.deleted || e.type === 'void') throw err('Entry not found', 'not_found');
    const names = this.staffNames(), voids = this.voidMap(), nos = this.saleNos();
    const v = voids.get(e.id);
    const out = { entry: e, kind: kindOf(e), no: e.type === 'sale' ? nos.get(e.id) || null : null, staff: names[e.staff_id] || '', cash: e.customer_id === CASH_SALE_ID, hidden: !!e.hidden_home,
      voided: v && !v.edited ? { at: v.at, by: names[v.staffId] || '', reason: v.reason } : null, replaced: null, edited: null, returns: [], sale: null, customer: null, balance: null,
      voice: (() => { const x = this.voiceMap().get(e.id); return x ? { id: x.vid, ms: x.vms } : null; })() };
    if (v && v.edited) { const nx = this.db.get("SELECT id FROM entries WHERE ref_id = ? AND type = 'sale' AND deleted = 0", e.id); out.replaced = { by: nx ? nx.id : null, at: v.at, staff: names[v.staffId] || '' }; }
    if (e.type === 'sale' && e.ref_id) { const pv = voids.get(e.ref_id); out.edited = { prevId: e.ref_id, at: pv ? pv.at : e.updated_at, by: pv ? names[pv.staffId] || '' : '' }; }
    if (e.type === 'sale') {
      out.returns = this.db.all("SELECT * FROM entries WHERE type = 'return' AND ref_id = ? AND deleted = 0 ORDER BY created_at", e.id).map((r) => this.db.decode('entries', r))
        .map((r) => ({ id: r.id, at: r.created_at, amount: r.amount, refunded: r.refunded || 0, items: r.items || [], voided: voids.has(r.id) }));
      const back = (e.items || []).map(() => 0);
      for (const r of out.returns) if (!r.voided) for (const it of r.items) if (Number.isInteger(it.line) && it.line < back.length) back[it.line] += Number(it.qty) || 0;
      out.returnable = (e.items || []).map((it, i) => Math.max(0, Math.round((Number(it.qty) - back[i]) * 1000) / 1000));
    }
    if (e.type === 'return' && e.ref_id) { const s = this.db.getRow('entries', e.ref_id); if (s) out.sale = { id: s.id, no: nos.get(s.id) || null, at: s.created_at }; }
    if (!out.cash) {
      const moved = this.mergeMap().get(e.customer_id);
      const c = this.db.getRow('customers', e.customer_id), home = moved ? this.db.getRow('customers', moved) : c;
      const list = home ? this.khataEntries(home.id) : [];
      out.customer = c ? { id: home ? home.id : c.id, name: home ? home.name || '' : '', quick: !!(home && home.quick), tag: c.quick || moved ? c.notes || '' : '', phone: home ? home.phone || '' : '',
        movedFrom: moved ? c.id : null, due: summarize(list).due } : null;
      if (home) out.balance = this.balanceAround(list, list.find((x) => x.id === e.id) || e);
    }
    return out;
  },

  /** Edit a sale: the old one is voided (kept, marked "edited") and the new one takes its place, number and date. */
  editSale({ entryId, items, paid, discount, note, method }) {
    this.session.require('entry.void');
    const t = this.db.getRow('entries', String(entryId || ''));
    if (!t || t.deleted || t.type !== 'sale') throw err('Entry not found', 'not_found');
    if (this.db.get("SELECT 1 FROM entries WHERE type = 'void' AND ref_id = ? AND deleted = 0", t.id)) throw err('This sale was already changed or voided', 'invalid');
    if (this.db.get("SELECT 1 FROM entries r WHERE r.type = 'return' AND r.ref_id = ? AND r.deleted = 0 AND NOT EXISTS (SELECT 1 FROM entries v WHERE v.type = 'void' AND v.ref_id = r.id AND v.deleted = 0)", t.id)) throw err('Items of this sale were returned: void the return first', 'invalid');
    if (this.mergeMap().has(t.customer_id)) throw err("This quick baki is now on a customer's khata", 'invalid');
    const r = this._sale({ customerId: t.customer_id, items, paid: t.customer_id === CASH_SALE_ID ? undefined : paid, discount, note, method, overLimit: true }, t);
    this.audit('sale.edit', t.id, { newId: r.id });
    return r;
  },

  /**
   * Take goods back from a sale, by item: stock goes back up; the money comes off the baki or is handed
   * back (a cash sale always hands it back). lines: [{ line, qty }] (line = the item's place on the bill).
   */
  returnItems({ saleId, lines, refund, note }) {
    const staff = this.session.require('entry.void');
    const d = this.entryDetail({ id: saleId });
    const s = d.entry;
    if (s.type !== 'sale') throw err('Pick a sale', 'invalid');
    if (d.voided || d.replaced) throw err('This sale was voided', 'invalid');
    if (d.customer && d.customer.movedFrom) throw err("This quick baki is now on a customer's khata", 'invalid');
    const its = s.items || [];
    const gross = money.sumItems(its), factor = gross > 0 ? (s.total || 0) / gross : 1;
    const back = [];
    for (const l of lines || []) {
      const i = Number(l.line), q = Math.round(Number(l.qty) * 1000) / 1000;
      if (!Number.isInteger(i) || !its[i] || !(q > 0)) continue;
      if (q > d.returnable[i] + 1e-9) throw err('More than was sold', 'invalid');
      const it = its[i];
      back.push({ name: it.name, qty: q, price: it.price, product_id: it.product_id, unit: it.unit, line: i });
    }
    if (!back.length) throw err('Pick what came back', 'invalid');
    const value = back.reduce((sum, it) => sum + Math.round(it.qty * it.price), 0);
    // b133: never more than the bill; and what completes the bill takes what is left of it (no paisa stays on the khata)
    const left = Math.max(0, (s.total || 0) - d.returns.reduce((a, r) => a + (r.voided ? 0 : r.amount || 0), 0));
    const all = d.returnable.every((q, i) => q - back.reduce((a, b) => a + (b.line === i ? b.qty : 0), 0) < 0.0005);
    const amount = all ? left : Math.min(left, Math.max(0, Math.round(value * factor)));
    const cash = s.customer_id === CASH_SALE_ID;
    // a cash sale gives the money back; a credit sale takes it off the baki first, unless asked to hand it back
    const refunded = cash ? amount : refund === true ? amount : Math.max(0, Math.min(amount, Math.round(Number(refund) || 0)));
    const entry = { id: crypto.randomUUID(), customer_id: s.customer_id, type: 'return', items: back, amount, refunded, ref_id: s.id, note: String(note || '').slice(0, 300), staff_id: staff.id, device_id: this.ctx.deviceId() };
    this.db.tx(() => {
      this.save('entries', entry);
      for (const it of back) if (it.product_id) this.stockMove(it.product_id, toQtyMilli(it.qty), 'reverse', entry.id);
      this.audit('return.create', entry.id, { saleId: s.id, amount, refunded });
    });
    this.changed('entries', 'stock_moves');
    return { id: entry.id, amount, refunded };
  },

  /**
   * A customer's khata as a statement: opening baki, then each entry with what it added (+) or took off
   * (−) and the balance after it. from/to in ms; showVoided adds voided lines (they change nothing).
   */
  khataStatement({ id, from, to, showVoided, showCut, notes } = {}) {
    this.session.require('customer.view');
    const c = this.customerOrThrow(id);
    // b091 (notes: the khata page): page notes are lines too (no money); cut lines stay, struck (showCut)
    const list = this.khataEntries(id).concat(notes ? this.pageNotes(id) : []).sort(byTime);
    const voids = this.voidMap(), nos = this.saleNos(), names = notes ? this.staffNames() : {};
    const a = Number(from) || 0, b = Number(to) || Date.now() + 60000;
    let bal = 0, opening = 0, took = 0, paid = 0, returned = 0, opened = false;
    const rows = [];
    const bks = this.bakiStatusFor(list.filter((e) => e.type !== 'void' && e.type !== 'note'));
    const vm = this.voiceMap();
    const ed = (e) => { const l = editsOf(e); if (!notes || !l.length) return null; const am = l.find((x) => x.o && x.o.amount != null), last = l[l.length - 1]; return { n: l.length, at: last.at, by: names[last.by] || '', old: am ? am.o.amount : null }; };
    for (const e of list) {
      if (e.type === 'void') continue;
      if (e.type === 'note') {
        if (e.created_at < a) continue;
        if (e.created_at >= b) break;
        if (!opened) { opening = bal; opened = true; }
        if (e._cut && !showCut && !showVoided) continue;
        rows.push({ id: e.id, at: e.created_at, type: 'note', kind: 'note', nk: e.kind || 'note', items: [], note: e.text || '', delta: 0, balance: bal, voided: !!e._cut, cut: e._cut, ed: ed(e), by: names[e.staff_id] || '' });
        continue;
      }
      const v = voids.get(e.id);
      if (v && (v.edited || v.undone)) continue; // replaced by its edit: the edit is the line (a payment taken back: gone)
      const delta = v ? 0 : dueDelta(e);
      if (e.created_at < a) { bal += delta; continue; }
      if (e.created_at >= b) break;
      if (!opened) { opening = bal; opened = true; }
      if (v && !(showVoided || (v.cut && showCut))) continue;
      bal += delta;
      if (!v) {
        if (e.type === 'sale') { took += e.total; paid += e.paid || 0; }
        else if (e.type === 'payment') paid += e.amount || 0;
        else if (e.type === 'adjust' && e.amount > 0) took += e.amount;
        else if (e.type === 'return') returned += (e.amount || 0) - (e.refunded || 0);
      }
      rows.push({ id: e.id, at: e.created_at, type: e.type, kind: kindOf(e), items: (e.items || []).map(khItem),
        ...(e.type === 'sale' && (e.discount || e.roundoff) ? { disc: e.discount || 0, ro: e.roundoff || 0 } : {}), // (b110: so the items add up to the total)
        total: e.total, paid: e.paid, amount: e.amount, refunded: e.refunded, method: e.method || '', note: e.note || '', no: e.type === 'sale' ? nos.get(e.id) || null : null,
        delta, balance: bal, voided: !!v, edited: e.type === 'sale' && !!e.ref_id, fromQuick: e.fromQuick || null, quickTag: e.quickTag || '', ...bkOf(bks, e), ...(vm.get(e.id) || {}),
        // (b097: cut — an older বাতিল line too — shows struck the same way, with its day)
        ...(notes ? { cut: v ? { at: v.at, by: names[v.staffId] || '', via: v.cut ? v.via : '', old: !v.cut } : null, ed: ed(e), ao: amountOnly(e), by: names[e.staff_id] || '' } : {}) });
    }
    if (!opened) opening = bal;
    const owes = summarize(list.filter((e) => e.type !== 'note')).due;
    return { customer: { id: c.id, name: c.name, phone: c.phone || '' }, from: a, to: b, opening, closing: bal, owes, took, paid, returned, net: bal - opening, rows };
  },

  /** A supplier's dena the same way: bought (+), paid (−), balance after each line. */
  supplierStatement({ id, from, to, showVoided } = {}) {
    this.session.require('customer.view');
    const s = this.supplierOrThrow(id);
    const list = this.db.all('SELECT rowid AS _r, * FROM purchases WHERE supplier_id = ? AND deleted = 0', id).map((e) => this.db.decode('purchases', e)).sort(byTime);
    const sum = summarizePurchases(list);
    const a = Number(from) || 0, b = Number(to) || Date.now() + 60000;
    let bal = 0, opening = null, bought = 0, paid = 0;
    const rows = [];
    for (const e of list) {
      if (e.type === 'void') continue;
      const v = sum.voided.has(e.id), delta = v ? 0 : purchaseDelta(e);
      if (e.created_at < a) { bal += delta; continue; }
      if (e.created_at >= b) break;
      if (opening === null) opening = bal;
      if (v && !showVoided) continue;
      bal += delta;
      if (!v) { if (e.type === 'purchase') { bought += e.total; paid += e.paid || 0; } else if (e.type === 'payment') paid += e.amount || 0; }
      rows.push({ id: e.id, at: e.created_at, type: e.type, items: (e.items || []).map((it) => { const pr = Number(it.cost != null ? it.cost : it.price); return { n: it.name, q: it.qty, u: it.unit || '', ...(Number.isFinite(pr) ? { pr, lt: Math.round(Number(it.qty) * pr) } : {}) }; }), total: e.total, paid: e.paid, amount: e.amount, method: e.method || '', note: e.note || '', delta, balance: bal, voided: v });
    }
    if (opening === null) opening = bal;
    return { supplier: { id: s.id, name: s.name }, from: a, to: b, opening, closing: bal, owed: sum.owed, bought, paid, net: bal - opening, rows };
  },

  /**
   * The check: for every customer, the khata's last balance (entry by entry) must equal what they owe
   * now (worked out separately in SQL); the same for each supplier. Returns what does not match.
   */
  checkBalances() {
    this.session.require('customer.view');
    const bad = [];
    const moved = this.mergeMap();
    let n = 0;
    for (const c of this.db.all("SELECT id, name FROM customers WHERE deleted = 0")) {
      if (moved.has(c.id)) continue;
      n++;
      const st = this.khataStatement({ id: c.id, from: 0 });
      const sql = this.balanceOf(c.id);
      if (st.closing !== sql || st.owes !== sql) bad.push({ id: c.id, name: c.name, khata: st.closing, owes: sql });
    }
    for (const s of this.db.all('SELECT id, name FROM suppliers WHERE deleted = 0')) {
      n++;
      const st = this.supplierStatement({ id: s.id, from: 0 });
      if (st.closing !== st.owed) bad.push({ id: s.id, name: s.name, supplier: true, khata: st.closing, owes: st.owed });
    }
    return { checked: n, bad };
  },
};
module.exports.kindOf = kindOf;
