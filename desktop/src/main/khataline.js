'use strict';
/*
 * b091: write, correct and cut lines on the khata page — like ink on paper, nothing disappears.
 *
 *  - lineWrite: the page's last (amber) row — "বাকি দিলাম" (a sale by amount), "পেলাম" (a payment) or "শুধু নোট"
 *    (a page note: the page_notes table; it never counts in any total).
 *  - lineEdit: the line itself is corrected in place and every change is kept on it (entries.edits /
 *    page_notes.edits: when, who, old → new), so the page can show the old amount struck through.
 *  - lineCut: a cut line counts nowhere (for a money line it is a void whose note is "#cut"), but it stays on the
 *    page, struck through, with who cut it and how.
 *
 * Who may do it is decided in backend.js ('line.edit' / 'line.cut'): these two are never svc.* calls.
 */
const { validateEntry, CASH_SALE_ID } = require('../shared/schema');
const { err } = require('./auth');
const money = require('../shared/money');
const crypto = require('node:crypto');

const CUT = '#cut';
const STOCK_NAMES = new Set(['Sale by amount', 'টাকায় বিক্রি']); // (a sale by amount with no words of its own)
const DAYMS = 86400000, BDMS = 6 * 3600000; // (Dhaka days)
const dayNo = (ts) => Math.floor((ts + BDMS) / DAYMS);
const clean = (s, n) => String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').trim().slice(0, n);
const itemsOf = (e) => { let it = e.items; if (typeof it === 'string') { try { it = JSON.parse(it); } catch (x) { it = []; } } return Array.isArray(it) ? it : []; };
const editsOf = (e) => { let it = e.edits; if (typeof it === 'string') { try { it = JSON.parse(it); } catch (x) { it = []; } } return Array.isArray(it) ? it : []; };
const amountOnly = (e) => { const it = itemsOf(e); return e.type === 'sale' && it.length === 1 && !!it[0].amount && !it[0].product_id; };

/** What the edit box shows for a line, and which parts of it can be changed. */
function shapeOf(e, deps) {
  if (e._note) return { kind: 'note', what: e.text || '', amount: 0, can: { what: true, amount: false, kind: false, at: true } };
  if (e.type === 'sale') {
    const ao = amountOnly(e), plain = ao && !(e.discount || 0) && !(e.roundoff || 0);
    return { kind: 'gave', what: ao ? itemsOf(e)[0].name || '' : e.note || '', amount: e.total || 0,
      can: { what: true, amount: plain, kind: plain && !(e.paid > 0) && !deps, at: true }, items: !ao };
  }
  if (e.type === 'payment') {
    const sys = String(e.note || '').startsWith('#');
    return { kind: 'got', what: sys ? '' : e.note || '', amount: e.amount || 0, can: { what: !sys, amount: !sys, kind: !sys && !e.ref_id, at: true } };
  }
  if (e.type === 'return') return { kind: 'got', what: e.note || '', amount: Math.max(0, (e.amount || 0) - (e.refunded || 0)), can: { what: true, amount: false, kind: false, at: true } };
  const sys = String(e.note || '').startsWith('#') || e.note === 'Opening due';
  return { kind: (e.amount || 0) > 0 ? 'gave' : 'got', what: sys ? '' : e.note || '', amount: Math.abs(e.amount || 0), can: { what: !sys, amount: !sys, kind: !sys, at: !sys } };
}

module.exports = {
  CUT_NOTE: CUT,
  /** The line behind an id: a ledger entry, or a page note (→ row._note = true). */
  lineRow(id) {
    id = String(id || '');
    const e = this.db.getRow('entries', id);
    if (e && !e.deleted && e.type !== 'void') return e;
    const n = this.db.getRow('page_notes', id);
    if (n && !n.deleted) return { ...n, _note: true };
    throw err('Entry not found', 'not_found');
  },
  lineIsCut(e) { return e._note ? !!e.cut_at : !!this.db.get("SELECT 1 FROM entries WHERE type = 'void' AND ref_id = ? AND deleted = 0", e.id); },
  /** Changing or cutting this line needs the owner's PIN / fingerprint? (today's line: its writer or the owner do not) */
  lineNeedsPin(id) {
    const staff = this.session.require('customer.view');
    const e = this.lineRow(id);
    const today = dayNo(e.created_at) === dayNo(Date.now());
    if (staff.role === 'cashier') return true; // (a cashier writes new lines; changing or cutting one is the owner's say)
    return !(today && (staff.role === 'owner' || (e.staff_id && e.staff_id === staff.id)));
  },
  lineDeps(e) { return e._note ? 0 : this.db.all("SELECT 1 FROM entries WHERE ref_id = ? AND deleted = 0 AND type != 'void'", e.id).length; },
  lineEditsOut(e) {
    const names = this.staffNames();
    return editsOf(e).map((x) => ({ at: x.at, by: names[x.by] || '', via: x.via || '', o: x.o || {}, n: x.n || {} }));
  },
  /** For the edit box. */
  lineInfo({ id }) {
    const staff = this.session.require('customer.view');
    const e = this.lineRow(id);
    const names = this.staffNames();
    const moved = !e._note && this.mergeMap().has(e.customer_id);
    const sh = shapeOf(e, this.lineDeps(e));
    if (moved || this.lineIsCut(e)) sh.can = { what: false, amount: false, kind: false, at: false };
    return { id: e.id, note: !!e._note, type: e._note ? 'note' : e.type, customerId: e.customer_id, at: e.created_at, by: names[e.staff_id] || '', ...sh,
      cut: this.lineIsCut(e), needPin: this.lineNeedsPin(id), owner: staff.role === 'owner', cashier: staff.role === 'cashier', edits: this.lineEditsOut(e) };
  },

  /** The amber row. kind: 'gave' | 'got' | 'note'. No PIN: whoever may sell / take money may write. */
  lineWrite({ customerId, kind, amount, what, overLimit }) {
    const c = this.customerOrThrow(customerId);
    if (c.quick || customerId === CASH_SALE_ID) throw err('Give this customer a name first', 'invalid');
    const text = clean(what, 120);
    if (kind === 'note') {
      const staff = this.session.require('customer.view');
      if (!text) throw err('Write the note first', 'invalid');
      const row = { id: crypto.randomUUID(), customer_id: customerId, text, kind: 'note', staff_id: staff.id };
      this.db.tx(() => { this.save('page_notes', row); this.audit('line.note', row.id, { customerId, name: c.name, text: text.slice(0, 80) }); });
      this.changed('page_notes');
      return { id: row.id, kind: 'note' };
    }
    const amt = Math.round(Number(amount) || 0);
    if (!money.isValidPaisa(amt) || amt <= 0) throw err('Amount is invalid', 'invalid');
    if (kind === 'got') { const r = this.createPayment({ customerId, amount: amt, note: text }); return { id: r.id, kind: 'got' }; }
    const r = this._sale({ customerId, amount: amt, amountName: text, paid: 0, overLimit: !!overLimit }, null);
    return { id: r.id, kind: 'gave' };
  },

  /**
   * Correct a line in place (the caller has done the PIN / fingerprint check when one is needed).
   * { id, what, amount, at, kind } — only what the line allows is changed; every change is kept in `edits`.
   */
  lineEdit({ id, what, amount, at, kind } = {}, ok = {}) {
    const staff = this.session.require('customer.view');
    const e = this.lineRow(id);
    if (this.lineIsCut(e)) throw err('This line is cut', 'invalid');
    if (!e._note && this.mergeMap().has(e.customer_id)) throw err("This quick baki is now on a customer's khata", 'invalid');
    const c = this.db.getRow('customers', e.customer_id) || {};
    const sh = shapeOf(e, this.lineDeps(e));
    const o = {}, n = {};
    const next = { ...e }; delete next._note;
    // the date: the day changes, the time of day stays; never in the future
    if (sh.can.at && at != null && Number(at) > 0) {
      let when = Math.round(Number(at));
      if (dayNo(when) !== dayNo(e.created_at)) {
        when = dayNo(when) * DAYMS - BDMS + ((e.created_at + BDMS) % DAYMS);
        if (when > Date.now()) when = Date.now();
        if (when < 946684800000) throw err('The date is invalid', 'invalid');
        o.at = e.created_at; n.at = when; next.created_at = when;
      }
    }
    const text = what == null ? sh.what : clean(what, e._note ? 300 : 120);
    const amt = sh.can.amount && amount != null ? Math.round(Number(amount)) : sh.amount;
    if (sh.can.amount && (!money.isValidPaisa(amt) || amt <= 0)) throw err('Amount is invalid', 'invalid');
    const flip = sh.can.kind && (kind === 'gave' || kind === 'got') && kind !== sh.kind;
    if (sh.can.what && text !== sh.what) { o.what = sh.what; n.what = text; }
    if (amt !== sh.amount) { o.amount = sh.amount; n.amount = amt; }
    if (flip) { o.kind = sh.kind; n.kind = kind; }
    if (!Object.keys(n).length) return { ok: true, same: true };
    if (e._note) {
      if (!text) throw err('Write the note first', 'invalid');
      next.text = text;
    } else if (e.type === 'sale') {
      if (amountOnly(e)) {
        if (flip) Object.assign(next, { type: 'payment', amount: amt, note: STOCK_NAMES.has(text) ? '' : text, items: null, total: null, paid: null, discount: null, roundoff: null, method: '' });
        else {
          if ((e.paid || 0) > amt) throw err('The amount cannot be less than what was paid on it', 'invalid');
          const it = itemsOf(e)[0];
          next.items = [{ ...it, name: (STOCK_NAMES.has(text) ? 'Sale by amount' : text) || it.name, price: amt }]; next.total = amt; // (b102: the default stays one stored name, shown in the app's language)
        }
      } else next.note = text;
    } else if (e.type === 'payment') {
      if (flip) Object.assign(next, { type: 'sale', items: [{ name: (STOCK_NAMES.has(text) ? '' : text) || 'Sale by amount', qty: 1, price: amt, product_id: '', amount: true }], total: amt, paid: 0, discount: 0, roundoff: 0, amount: null, note: '', ref_id: null });
      else { next.amount = amt; if (sh.can.what) next.note = text; }
    } else if (e.type === 'return') next.note = text;
    else { // a due adjustment
      const sign = (sh.kind === 'gave') !== flip ? 1 : -1;
      next.amount = sign * amt;
      next.note = text || e.note;
    }
    if (!e._note) { const bad = validateEntry(next); if (bad) throw err(bad, 'invalid'); }
    const via = ok.via || '', approver = ok.approverId ? ((this.db.getRow('staff', ok.approverId) || {}).name || '') : '';
    next.edits = [...editsOf(e), { at: Date.now(), by: staff.id, via, o, n }].slice(-20);
    this.db.tx(() => {
      this.save(e._note ? 'page_notes' : 'entries', next);
      this.audit('line.edit', e.id, { customerId: e.customer_id, name: c.name || '', type: e._note ? 'note' : e.type, kind: sh.kind, amount: sh.amount, at: e.created_at, o, n, via, approver });
    });
    this._saleNos = null; this._nos = null;
    this.changed(e._note ? 'page_notes' : 'entries');
    return { ok: true, id: e.id };
  },

  /** Cut a line (the caller has checked the owner's PIN / fingerprint). It stays on the page, struck through. */
  lineCut({ id } = {}, ok = {}) {
    const staff = this.session.require('customer.view');
    const e = this.lineRow(id);
    if (this.lineIsCut(e)) throw err('This line is cut', 'invalid');
    const c = this.db.getRow('customers', e.customer_id) || {};
    const via = ok.via === 'bio' ? 'bio' : ok.via === 'pin' ? 'pin' : '', approver = ok.approverId ? ((this.db.getRow('staff', ok.approverId) || {}).name || '') : '';
    const sh = shapeOf(e, 0);
    const log = { customerId: e.customer_id, name: c.name || '', type: e._note ? 'note' : e.type, kind: sh.kind, amount: sh.amount, what: String(sh.what || '').slice(0, 80), at: e.created_at, via, approver };
    if (e._note) {
      const row = { ...e }; delete row._note;
      this.db.tx(() => { this.save('page_notes', { ...row, cut_at: Date.now(), cut_by: staff.id, cut_via: via }); this.audit('line.cut', e.id, log); });
      this.changed('page_notes');
      return { ok: true, id: e.id };
    }
    this.voidEntry({ entryId: e.id, reason: CUT }, { approved: true, method: via || 'none', audit: ['line.cut', log] });
    this._saleNos = null; this._nos = null;
    return { ok: true, id: e.id };
  },

  /** "বদলের ইতিহাস": every correction and cut on this customer's page, newest first. */
  lineHistory({ customerId }) {
    this.session.require('customer.view');
    this.customerOrThrow(customerId);
    const names = this.staffNames();
    const out = [];
    const what = (e) => { const s = shapeOf(e, 0); return { kind: s.kind, what: s.what, amount: s.amount, lineAt: e.created_at }; };
    const list = this.khataEntries(customerId);
    const cuts = new Map(list.filter((e) => e.type === 'void' && e.note === CUT).map((v) => [v.ref_id, v]));
    for (const e of list) {
      if (e.type === 'void') continue;
      for (const x of editsOf(e)) out.push({ id: e.id, act: 'edit', at: x.at, by: names[x.by] || '', via: x.via || '', o: x.o || {}, n: x.n || {}, ...what(e) });
      const v = cuts.get(e.id);
      if (v) out.push({ id: e.id, act: 'cut', at: v.created_at, by: names[v.staff_id] || '', via: v.method === 'none' ? '' : v.method || 'pin', ...what(e) });
    }
    for (const r of this.db.all('SELECT * FROM page_notes WHERE customer_id = ? AND deleted = 0', customerId)) {
      const nrow = { ...this.db.decode('page_notes', r), _note: true };
      for (const x of editsOf(nrow)) out.push({ id: nrow.id, act: 'edit', at: x.at, by: names[x.by] || '', via: x.via || '', o: x.o || {}, n: x.n || {}, ...what(nrow) });
      if (nrow.cut_at) out.push({ id: nrow.id, act: 'cut', at: nrow.cut_at, by: names[nrow.cut_by] || '', via: nrow.cut_via || '', ...what(nrow) });
    }
    return out.sort((a, b) => b.at - a.at);
  },
  /** The page notes of a customer, as statement rows (khataStatement merges them in by time). */
  pageNotes(customerId) {
    const names = this.staffNames();
    return this.db.all('SELECT rowid AS _r, * FROM page_notes WHERE customer_id = ? AND deleted = 0', customerId).map((r) => {
      const nrow = this.db.decode('page_notes', r);
      return { ...nrow, _r: 1e12 + r._r, type: 'note', // (at the very same moment a note comes after the money lines)
        _note: true, _cut: nrow.cut_at ? { at: nrow.cut_at, by: names[nrow.cut_by] || '', via: nrow.cut_via || '' } : null };
    });
  },
};
module.exports.editsOf = editsOf;
module.exports.amountOnly = amountOnly;
