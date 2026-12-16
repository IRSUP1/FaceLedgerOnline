'use strict';
/*
 * b087: two separate actions on any transaction (sale, baki, nameless baki, আদায়, return, due adjustment):
 *
 *  - "হোম থেকে লুকান" (txHide): a flag on the entry (hidden_home, hidden_at, hidden_by). It only leaves Home's
 *    "সব লেনদেন" list; it still counts in every total, khata, report, backup and History (with a লুকানো tag).
 *  - "পুরোপুরি মুছুন" (txDelete): the entry and everything that hangs on it — earlier versions of an edited sale,
 *    voids, returns, payments made for it, their stock moves — are removed from the database. Only a readable
 *    line in কাজের ইতিহাস stays. The backend asks for the owner's PIN or fingerprint first (backend.js 'tx.delete').
 *    For 6 s it can be put back exactly as it was (txUndoDelete); then the snapshot is gone.
 */
const { summarize, CASH_SALE_ID } = require('../shared/schema');
const { err } = require('./auth');
const crypto = require('node:crypto');

const DAYMS = 86400000, BDMS = 6 * 3600000; // (Dhaka days, as Home's day bands count them)
const dayStart = (ts) => Math.floor((ts + BDMS) / DAYMS) * DAYMS - BDMS;
const UNDO_MS = 6000, UNDO_GRACE = 4000; // (the bar shows 6 s; a tap just at the end still counts)

function kindOf(e) {
  if (e.type === 'sale') return e.customer_id === CASH_SALE_ID || (e.total || 0) - (e.paid || 0) <= 0 ? 'cash' : 'baki';
  if (e.type === 'payment') return 'received';
  if (e.type === 'return') return 'return';
  return (e.amount || 0) > 0 ? 'baki' : 'adjust';
}
const shown = (e) => (e.type === 'sale' ? e.total || 0 : Math.abs(e.amount || 0));
const itemsOf = (e) => { let it = e.items; if (typeof it === 'string') { try { it = JSON.parse(it); } catch (x) { it = []; } } return Array.isArray(it) ? it : []; };
const inList = (ids) => ids.map(() => '?').join(',');
const RANK = { made: 0, voice: 1 };
// (the allocation the খাতা uses, for one customer)
const allocateBakiOf = (svc, cid) => require('./service').allocateBaki(svc.db.all('SELECT id, type, total, paid, amount, refunded, ref_id, note, created_at, deleted FROM entries WHERE customer_id = ? AND deleted = 0', cid));

module.exports = {
  /** The entry the person opened (never a void row). */
  txRow(entryId) {
    const e = this.db.getRow('entries', String(entryId || ''));
    if (!e || e.deleted || e.type === 'void') throw err('Entry not found', 'not_found');
    return e;
  },
  /** What a log line / the sheet says about an entry: who, how much, what kind, when, what was in it. */
  txSnap(e) {
    const c = e.customer_id === CASH_SALE_ID ? null : this.db.getRow('customers', e.customer_id);
    const st = e.staff_id ? this.db.getRow('staff', e.staff_id) : null;
    let items = itemsOf(e).map((it) => [String(it.name || '').slice(0, 40), Number(it.qty) || 0, String(it.unit || '').slice(0, 8), String(it.product_id || '').slice(0, 40)]);
    while (items.length && JSON.stringify(items).length > 420) items = items.slice(0, -1);
    return { name: c ? c.name || '' : '', quick: !!(c && c.quick && !c.name), tag: c && c.quick ? String(c.notes || '').slice(0, 40) : '', cash: e.customer_id === CASH_SALE_ID,
      type: e.type, kind: kindOf(e), amount: shown(e), at: e.created_at, items, more: itemsOf(e).length - items.length, by: st ? st.name : '' };
  },
  /**
   * Everything that goes with an entry when it is deleted: the earlier versions of an edited sale (back), and
   * whatever points at it (forward): its void, its returns, payments made for it, the sale that replaced it.
   */
  txClosure(root) {
    const ids = new Set([root.id]);
    const edited = (id) => !!this.db.get("SELECT 1 FROM entries WHERE type = 'void' AND ref_id = ? AND note = '#edited' AND deleted = 0", id);
    for (let e = root, n = 0; e && e.type === 'sale' && e.ref_id && n < 50; n++) { // an edit's earlier versions
      const prev = this.db.getRow('entries', e.ref_id);
      if (!prev || prev.type !== 'sale' || !edited(prev.id) || ids.has(prev.id)) break;
      ids.add(prev.id); e = prev;
    }
    const queue = [...ids];
    while (queue.length) {
      const id = queue.shift();
      for (const r of this.db.all('SELECT id FROM entries WHERE ref_id = ?', id)) if (!ids.has(r.id)) { ids.add(r.id); queue.push(r.id); }
    }
    return [...ids];
  },
  /** The customer's due as their khata shows it (with any nameless baki linked to them). */
  txDueOf(customerId, without) {
    if (!customerId || customerId === CASH_SALE_ID) return null;
    const list = this.khataEntries(customerId);
    return { before: summarize(list).due, after: summarize(list.filter((x) => !without.has(x.id))).due };
  },

  /**
   * b088: the Details screen — amounts as the খাতা counts them, and everything that happened to the entry, in time
   * order: made (first version), each payment / return that went to it, each edit (what changed), the voice note,
   * a name / photo given to the nameless customer, hidden / shown on Home.
   */
  entryTimeline({ id }) {
    this.session.require('customer.view');
    const e = this.db.getRow('entries', String(id || ''));
    if (!e || e.deleted || e.type === 'void') throw err('Entry not found', 'not_found');
    const names = {}; const roles = {};
    for (const s of this.db.all('SELECT id, name, role FROM staff')) { names[s.id] = s.name; roles[s.id] = s.role; }
    const edited = (vid) => !!this.db.get("SELECT 1 FROM entries WHERE type = 'void' AND ref_id = ? AND note = '#edited' AND deleted = 0", vid);
    // the versions: the first … this one
    const chain = [e];
    for (let x = e, n = 0; x.type === 'sale' && x.ref_id && n < 50; n++) {
      const prev = this.db.getRow('entries', x.ref_id);
      if (!prev || prev.type !== 'sale' || !edited(prev.id)) break;
      chain.unshift(prev); x = prev;
    }
    const first = chain[0];
    const ev = [];
    const made = { type: 'made', at: first.created_at, by: names[first.staff_id] || '', entryType: first.type, kind: kindOf(first), amount: shown(first), paid: first.type === 'sale' ? first.paid || 0 : 0, method: first.method || '' };
    if (first.type === 'sale') made.amount = first.total || 0;
    ev.push(made);
    // edits: what changed between one version and the next
    const key = (it) => String(it.product_id || it.name || '');
    for (let i = 1; i < chain.length; i++) {
      const a = chain[i - 1], b = chain[i], diff = [];
      const ia = itemsOf(a), ib = itemsOf(b);
      for (const x of ib) {
        const y = ia.find((z) => key(z) === key(x));
        if (!y) diff.push({ k: 'add', name: x.name, pid: x.product_id || '' });
        else {
          if (Number(y.price) !== Number(x.price)) diff.push({ k: 'price', name: x.name, pid: x.product_id || '', from: Number(y.price) || 0, to: Number(x.price) || 0 });
          if (Number(y.qty) !== Number(x.qty)) diff.push({ k: 'qty', name: x.name, pid: x.product_id || '', unit: x.unit || '', from: Number(y.qty) || 0, to: Number(x.qty) || 0 });
        }
      }
      for (const y of ia) if (!ib.find((z) => key(z) === key(y))) diff.push({ k: 'remove', name: y.name, pid: y.product_id || '' });
      if ((a.discount || 0) !== (b.discount || 0)) diff.push({ k: 'discount', from: a.discount || 0, to: b.discount || 0 });
      if ((a.paid || 0) !== (b.paid || 0)) diff.push({ k: 'paid', from: a.paid || 0, to: b.paid || 0 });
      if (!diff.length && (a.total || 0) !== (b.total || 0)) diff.push({ k: 'total', from: a.total || 0, to: b.total || 0 });
      ev.push({ type: 'edit', at: b.created_at, by: names[b.staff_id] || '', diff });
    }
    // what the খাতা counts: this entry's baki, and the payments / returns that went to it
    let bk = null;
    const st = this.bakiStatusFor([e]).get(e.id);
    if (st && st.orig != null) {
      bk = { orig: st.orig, left: st.left, collected: st.collected };
      const a = allocateBakiOf(this, e.customer_id).debts.get(e.id);
      for (const p of (a ? a.pays : [])) {
        if (p.type !== 'payment') continue;
        const r = this.db.getRow('entries', p.id);
        ev.push({ type: 'pay', at: p.at, amount: p.amount, method: (r && r.method) || 'cash', by: r ? names[r.staff_id] || '' : '', id: p.id });
      }
    }
    for (const r of this.db.all("SELECT id, amount, refunded, created_at, staff_id FROM entries WHERE type = 'return' AND deleted = 0 AND ref_id IN (" + chain.map(() => '?').join(',') + ')', ...chain.map((x) => x.id))) {
      if (this.db.get("SELECT 1 FROM entries WHERE type = 'void' AND ref_id = ? AND deleted = 0", r.id)) continue;
      ev.push({ type: 'return', at: r.created_at, amount: r.amount || 0, refunded: r.refunded || 0, by: names[r.staff_id] || '', id: r.id });
    }
    // the nameless customer: their voice, a name, a photo (only what came after this entry)
    const c = e.customer_id && e.customer_id !== CASH_SALE_ID ? this.db.getRow('customers', e.customer_id) : null;
    const wasQuick = !!(c && (c.quick || this.db.get("SELECT 1 FROM audit WHERE action = 'customer.quick_create' AND target_id = ?", c.id)));
    const vo = (this.voiceMap ? this.voiceMap() : new Map()).get(e.id);
    if (vo) ev.push({ type: 'voice', at: first.created_at, by: '' });
    const ids = chain.map((x) => x.id);
    const audits = this.db.all(`SELECT action, target_id, detail, staff_id, created_at FROM audit WHERE deleted = 0 AND created_at >= ? AND (target_id IN (${ids.map(() => '?').join(',')})${c ? ' OR target_id = ?' : ''}) ORDER BY created_at`,
      first.created_at - 1000, ...ids, ...(c ? [c.id] : []));
    for (const a of audits) {
      let d = {}; try { d = JSON.parse(a.detail || '{}'); } catch (x) { d = {}; }
      const by = names[a.staff_id] || '';
      if (a.action === 'entry.hide') ev.push({ type: 'hide', at: a.created_at, by });
      else if (a.action === 'entry.unhide') ev.push({ type: 'show', at: a.created_at, by });
      else if (wasQuick && a.target_id === c.id && a.action === 'customer.update' && d.name) ev.push({ type: 'name', at: a.created_at, by, name: d.name });
      else if (wasQuick && a.target_id === c.id && a.action === 'customer.face_add') ev.push({ type: 'photo', at: a.created_at, by });
    }
    // a "name given" is said once (later edits of the customer are not about this entry)
    const seen = new Set();
    const events = ev.filter((x) => { if (x.type !== 'name') return true; if (seen.has('name')) return false; seen.add('name'); return true; })
      .sort((p, q) => p.at - q.at || (RANK[p.type] ?? 2) - (RANK[q.type] ?? 2)); // (same moment: made, then its voice, then the rest)
    let notes = [];
    try {
      notes = this.db.all("SELECT id, title, created_at, linked_tx_ids FROM voice_notes WHERE deleted = 0 AND linked_tx_ids IS NOT NULL AND linked_tx_ids != '[]'")
        .filter((n) => { let l = []; try { l = JSON.parse(n.linked_tx_ids || '[]'); } catch (x) { l = []; } return l.some((x) => ids.includes(x)); })
        .map((n) => ({ id: n.id, title: n.title || '', at: n.created_at }));
    } catch (x) { notes = []; }
    return { bk, events, enteredBy: { name: names[first.staff_id] || '', role: roles[first.staff_id] || '' }, firstAt: first.created_at, versions: chain.length, hidden: !!e.hidden_home, notes };
  },

  /** Hide from Home / show on Home again (no PIN: anyone who can see it). */
  txHide({ entryId, hidden }) {
    const staff = this.session.require('customer.view');
    const e = this.txRow(entryId);
    const on = hidden !== false;
    if (!!e.hidden_home === on) return { ok: true, hidden: on };
    this.db.tx(() => {
      this.save('entries', { ...e, hidden_home: on ? 1 : 0, hidden_at: on ? Date.now() : null, hidden_by: on ? staff.id : null });
      this.audit(on ? 'entry.hide' : 'entry.unhide', e.id, this.txSnap(e));
    });
    this.changed('entries');
    return { ok: true, hidden: on };
  },
  /** How many hidden entries a day (Dhaka day 'YYYY-MM-DD') has; not voided ones. */
  hiddenByDay(from, to) {
    const out = {};
    for (const r of this.db.all(`SELECT CAST((created_at + ${BDMS}) / ${DAYMS} AS INTEGER) dn, COUNT(*) n FROM entries
        WHERE deleted = 0 AND hidden_home = 1 AND type != 'void' AND created_at >= ? AND created_at < ?
          AND id NOT IN (SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL) GROUP BY dn`, Number(from) || 0, Number(to) || Date.now() + DAYMS)) {
      out[new Date(r.dn * DAYMS).toISOString().slice(0, 10)] = r.n;
    }
    return out;
  },

  /** "যা বদলাবে": worked out before anything is deleted. */
  txDeletePreview({ entryId }) {
    this.session.require('customer.view');
    const e = this.txRow(entryId);
    if (this.mergeMap().has(e.customer_id)) throw err("This quick baki is now on a customer's khata", 'invalid');
    const ids = this.txClosure(e), set = new Set(ids);
    const rows = this.db.all(`SELECT * FROM entries WHERE id IN (${inList(ids)})`, ...ids).map((r) => this.db.decode('entries', r));
    const voided = new Set(rows.filter((r) => r.type === 'void').map((r) => r.ref_id));
    const live = rows.filter((r) => r.type !== 'void' && !voided.has(r.id));
    // that day's sales (as Home's day band counts them)
    const d0 = dayStart(e.created_at), d1 = d0 + DAYMS;
    const before = this.db.get(`SELECT COALESCE(SUM(total), 0) s FROM entries WHERE deleted = 0 AND type = 'sale' AND created_at >= ? AND created_at < ?
      AND id NOT IN (SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL)`, d0, d1).s;
    const gone = live.filter((r) => r.type === 'sale' && r.created_at >= d0 && r.created_at < d1).reduce((s, r) => s + (r.total || 0), 0);
    const today = d0 === dayStart(Date.now());
    // stock: what the deleted rows' stock moves did, undone (+ = goes back on the shelf)
    const stock = [];
    const mv = this.db.all(`SELECT product_id, SUM(qty) q FROM stock_moves WHERE deleted = 0 AND ref_id IN (${inList(ids)}) GROUP BY product_id`, ...ids);
    for (const m of mv) {
      if (!m.q) continue;
      const p = this.db.getRow('products', m.product_id);
      stock.push({ id: m.product_id, name: p ? p.name || '' : m.product_id, unit: p ? p.unit || '' : '', qty: -m.q / 1000 });
    }
    const linked = live.filter((r) => r.id !== e.id && r.type !== 'sale').map((r) => ({ id: r.id, type: r.type, kind: kindOf(r), amount: shown(r), at: r.created_at }));
    const voice = (this.voiceMap ? this.voiceMap() : new Map()).get(e.id);
    return {
      entry: { id: e.id, ...this.txSnap(e) }, ids,
      sales: before !== before - gone ? { day: new Date(d0 + BDMS).toISOString().slice(0, 10), today, before, after: before - gone } : null,
      due: this.txDueOf(e.customer_id, set), stock, linked, voice: !!voice,
    };
  },

  /**
   * Delete for good (the caller has checked the owner's PIN / fingerprint). → { token } for ফেরত আনুন (6 s).
   * via: 'pin' | 'bio'; approver: the owner whose PIN / fingerprint allowed it.
   */
  txDelete({ entryId, via, approverId }) {
    const staff = this.session.require('customer.view');
    const e = this.txRow(entryId);
    if (this.mergeMap().has(e.customer_id)) throw err("This quick baki is now on a customer's khata", 'invalid');
    const pv = this.txDeletePreview({ entryId: e.id });
    const ids = pv.ids;
    const snap = {
      entries: this.db.all(`SELECT rowid AS _rowid, * FROM entries WHERE id IN (${inList(ids)})`, ...ids),
      moves: this.db.all(`SELECT rowid AS _rowid, * FROM stock_moves WHERE ref_id IN (${inList(ids)})`, ...ids),
      customers: [], notes: [],
    };
    // the nameless baki's voice (b081) goes with it
    const vo = (this.voiceMap ? this.voiceMap() : new Map()).get(e.id);
    if (vo) { const c = this.db.get('SELECT rowid AS _rowid, * FROM customers WHERE id = ?', vo.vid); if (c) snap.customers.push(c); }
    // b083 voice notes that were linked to it: the link goes (the note stays)
    let notes = []; try { notes = this.db.all("SELECT rowid AS _rowid, * FROM voice_notes WHERE linked_tx_ids IS NOT NULL AND linked_tx_ids != '[]'"); } catch (x) { notes = []; }
    snap.notes = notes.filter((n) => { let l = []; try { l = JSON.parse(n.linked_tx_ids || '[]'); } catch (x) { l = []; } return l.some((id) => ids.includes(id)); });
    const log = { ...pv.entry, via: via === 'bio' ? 'bio' : 'pin', approver: approverId ? ((this.db.getRow('staff', approverId) || {}).name || '') : '',
      linked: pv.linked.slice(0, 6).map((l) => [l.kind, l.amount]) };
    delete log.id;
    try { this.db.db.exec('PRAGMA secure_delete = ON'); } catch (x) { /* (old bytes are zeroed, so a file backup does not keep them) */ }
    this.db.tx(() => {
      this.db.run(`DELETE FROM stock_moves WHERE ref_id IN (${inList(ids)})`, ...ids);
      this.db.run(`DELETE FROM entries WHERE id IN (${inList(ids)})`, ...ids);
      for (const c of snap.customers) { const row = this.db.getRow('customers', c.id); this.save('customers', { ...row, voice: null, voice_ms: null }); }
      for (const n of snap.notes) { const row = this.db.getRow('voice_notes', n.id); this.save('voice_notes', { ...row, linked_tx_ids: (row.linked_tx_ids || []).filter((x) => !ids.includes(x)) }); }
      this.audit('entry.delete', e.id, log);
    });
    const token = crypto.randomBytes(12).toString('hex');
    this._txUndo = { token, at: Date.now(), by: staff.id, snap, id: e.id, log };
    this._saleNos = null; this._nos = null;
    this.changed('entries', 'stock_moves', 'customers', ...(snap.notes.length ? ['voice_notes'] : []));
    return { ok: true, token, removed: ids.length };
  },
  // ---------- b114: several entries at once (Home / সব দেখুন, hold a row to select) ----------
  /** The picked entries, checked before anything is done; a problem names the entry. (At most 200.) */
  txPick(entryIds) {
    const ids = [...new Set((Array.isArray(entryIds) ? entryIds : []).map((x) => String(x || '')).filter(Boolean))];
    if (!ids.length) throw err('Nothing is selected', 'invalid');
    if (ids.length > 200) throw err('Select at most 200 entries at a time', 'invalid');
    const merged = this.mergeMap();
    return ids.map((id) => {
      const e = this.db.getRow('entries', id);
      if (!e || e.deleted || e.type === 'void') throw err('One of the selected entries is no longer there. Nothing was changed', 'not_found');
      if (merged.has(e.customer_id)) throw err(`This entry is now on a customer's khata: ${this.txLabel(e)}`, 'invalid');
      return e;
    });
  },
  /** "Greeen city · ৳700" — for a message (the amount in plain taka). */
  txLabel(e) {
    const s = this.txSnap(e);
    const who = s.cash ? 'Cash sale' : s.name || s.tag || 'Quick baki';
    return `${who} · ৳${Math.round((s.amount || 0) / 100).toLocaleString('en-US')}`;
  },
  /** Hide from Home / show again, all in one go (no PIN). One activity-log line per entry, as for one. */
  txHideMany({ entryIds, hidden }) {
    const staff = this.session.require('customer.view');
    const on = hidden !== false;
    const es = this.txPick(entryIds).filter((e) => !!e.hidden_home !== on);
    if (es.length) {
      this.db.tx(() => {
        for (const e of es) {
          this.save('entries', { ...e, hidden_home: on ? 1 : 0, hidden_at: on ? Date.now() : null, hidden_by: on ? staff.id : null });
          this.audit(on ? 'entry.hide' : 'entry.unhide', e.id, this.txSnap(e));
        }
      });
      this.changed('entries');
    }
    return { ok: true, hidden: on, changed: es.length };
  },
  /**
   * What deleting them would do, worked out first (nothing is written): each customer's due before → after, the
   * days whose totals change (today?), stock that goes back, and what goes with them (payments made for a sale…).
   */
  txDeletePreviewMany({ entryIds }) {
    this.session.require('customer.view');
    const es = this.txPick(entryIds);
    const picked = new Set(es.map((e) => e.id)), all = new Set(), closures = {};
    for (const e of es) { closures[e.id] = this.txClosure(e); for (const id of closures[e.id]) all.add(id); }
    const ids = [...all];
    const rows = this.db.all(`SELECT * FROM entries WHERE id IN (${inList(ids)})`, ...ids).map((r) => this.db.decode('entries', r));
    const voided = new Set(rows.filter((r) => r.type === 'void').map((r) => r.ref_id));
    const live = rows.filter((r) => r.type !== 'void' && !voided.has(r.id));
    const dues = [];
    for (const cid of [...new Set(live.map((r) => r.customer_id))]) {
      const d = this.txDueOf(cid, all);
      if (!d || d.before === d.after) continue;
      const c = this.db.getRow('customers', cid) || {};
      dues.push({ id: cid, name: c.name || '', tag: c.quick ? String(c.notes || '').slice(0, 40) : '', quick: !!(c.quick && !c.name), before: d.before, after: d.after });
    }
    const today0 = dayStart(Date.now());
    const days = [...new Set(live.map((r) => dayStart(r.created_at)))].sort((a, b) => b - a).map((d0) => new Date(d0 + BDMS).toISOString().slice(0, 10));
    const stock = [];
    for (const m of this.db.all(`SELECT product_id, SUM(qty) q FROM stock_moves WHERE deleted = 0 AND ref_id IN (${inList(ids)}) GROUP BY product_id`, ...ids)) {
      if (!m.q) continue;
      const p = this.db.getRow('products', m.product_id);
      stock.push({ id: m.product_id, name: p ? p.name || '' : m.product_id, unit: p ? p.unit || '' : '', qty: -m.q / 1000 });
    }
    const vmap = this.voiceMap ? this.voiceMap() : new Map();
    return {
      entries: es.map((e) => ({ id: e.id, ...this.txSnap(e) })), ids, closures,
      dues, days, today: live.some((r) => dayStart(r.created_at) === today0), stock,
      linked: live.filter((r) => !picked.has(r.id)).map((r) => ({ id: r.id, type: r.type, kind: kindOf(r), amount: shown(r), at: r.created_at })),
      voice: es.some((e) => vmap.has(e.id)),
    };
  },
  /**
   * Delete them for good, all or none, in ONE transaction (the caller has checked the owner's PIN / fingerprint once).
   * One activity-log line per entry, plus one "N entries deleted together". No ফেরত আনুন for a batch.
   * (failOn: an entry id that fails on purpose inside the transaction — the phone check that nothing half-happens.)
   */
  txDeleteMany({ entryIds, via, approverId, failOn }) {
    this.session.require('customer.view');
    const pv = this.txDeletePreviewMany({ entryIds });
    const ids = pv.ids, es = pv.entries;
    const vmap = this.voiceMap ? this.voiceMap() : new Map();
    const voiceCust = es.map((e) => vmap.get(e.id)).filter(Boolean).map((v) => v.vid);
    let notes = []; try { notes = this.db.all("SELECT id, linked_tx_ids FROM voice_notes WHERE linked_tx_ids IS NOT NULL AND linked_tx_ids != '[]'"); } catch (x) { notes = []; }
    notes = notes.filter((n) => { let l = []; try { l = JSON.parse(n.linked_tx_ids || '[]'); } catch (x) { l = []; } return l.some((id) => ids.includes(id)); });
    const approver = approverId ? ((this.db.getRow('staff', approverId) || {}).name || '') : '';
    const linkedOf = (e) => pv.linked.filter((l) => pv.closures[e.id].includes(l.id)).slice(0, 6).map((l) => [l.kind, l.amount]);
    try { this.db.db.exec('PRAGMA secure_delete = ON'); } catch (x) { /* (old bytes are zeroed, so a file backup does not keep them) */ }
    this.db.tx(() => {
      for (const e of es) {
        const cl = pv.closures[e.id];
        this.db.run(`DELETE FROM stock_moves WHERE ref_id IN (${inList(cl)})`, ...cl);
        this.db.run(`DELETE FROM entries WHERE id IN (${inList(cl)})`, ...cl);
        if (failOn && String(failOn) === e.id) {
          const row = { name: e.name, cash: e.cash, tag: e.tag, amount: e.amount };
          throw err(`Nothing was deleted: ${row.cash ? 'Cash sale' : row.name || row.tag || 'Quick baki'} · ৳${Math.round((row.amount || 0) / 100).toLocaleString('en-US')} could not be deleted`, 'invalid');
        }
        const log = { ...e, via: via === 'bio' ? 'bio' : 'pin', approver, linked: linkedOf(e), batch: es.length };
        delete log.id;
        this.audit('entry.delete', e.id, log);
      }
      for (const vid of voiceCust) { const row = this.db.getRow('customers', vid); if (row) this.save('customers', { ...row, voice: null, voice_ms: null }); }
      for (const n of notes) { const row = this.db.getRow('voice_notes', n.id); if (row) this.save('voice_notes', { ...row, linked_tx_ids: (row.linked_tx_ids || []).filter((x) => !ids.includes(x)) }); }
      this.audit('entry.delete_many', '', { n: es.length, removed: ids.length, via: via === 'bio' ? 'bio' : 'pin', approver });
    });
    this._saleNos = null; this._nos = null; this._txUndo = null;
    this.changed('entries', 'stock_moves', 'customers', ...(notes.length ? ['voice_notes'] : []));
    return { ok: true, deleted: es.length, removed: ids.length };
  },
  /** ফেরত আনুন within 6 s: every row back exactly as it was (same ids, times, order). */
  txUndoDelete({ token }) {
    this.session.require('customer.view');
    const u = this._txUndo;
    if (!u || !token || u.token !== String(token) || Date.now() - u.at > UNDO_MS + UNDO_GRACE) throw err('This can no longer be brought back', 'invalid');
    this._txUndo = null;
    const put = (table, raw) => {
      const cols = Object.keys(raw).filter((k) => k !== '_rowid');
      const sql = (withRowid) => `INSERT OR REPLACE INTO ${table} (${withRowid ? 'rowid, ' : ''}${cols.join(', ')}) VALUES (${withRowid ? '?, ' : ''}${cols.map(() => '?').join(', ')})`;
      const taken = raw._rowid != null && this.db.get(`SELECT id FROM ${table} WHERE rowid = ?`, raw._rowid);
      if (raw._rowid != null && (!taken || taken.id === raw.id)) this.db.run(sql(true), raw._rowid, ...cols.map((k) => raw[k]));
      else this.db.run(sql(false), ...cols.map((k) => raw[k]));
    };
    this.db.tx(() => {
      for (const r of u.snap.entries) put('entries', r);
      for (const r of u.snap.moves) put('stock_moves', r);
      for (const r of u.snap.customers) put('customers', r);
      for (const r of u.snap.notes) put('voice_notes', r);
      this.audit('entry.restore', u.id, u.log);
    });
    this._saleNos = null; this._nos = null;
    this.changed('entries', 'stock_moves', 'customers', ...(u.snap.notes.length ? ['voice_notes'] : []));
    return { ok: true, id: u.id };
  },
};
