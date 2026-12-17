'use strict';
/*
 * b090: খাতা as the paper khata — the opening balance brought over from the old paper khata.
 *
 * One per customer: an 'adjust' entry whose note is "#opening|<paper page>|<note>" (customers made before b090 with
 * an opening due carry the note "Opening due": the same thing). It counts in the customer's due, মোট পাওনা and the
 * reports' outstanding; it is not a sale, so no day's sales include it, and Home's list leaves it out.
 */
const { err } = require('./auth');
const money = require('../shared/money');
const crypto = require('node:crypto');

const isOpening = (note) => note === 'Opening due' || String(note || '').startsWith('#opening');
function parseOpening(note) {
  if (!String(note || '').startsWith('#opening')) return { paperPage: '', note: '' };
  const [, page = '', ...rest] = String(note).split('|');
  return { paperPage: page, note: rest.join('|') };
}

module.exports = {
  isOpeningNote: isOpening,
  openingRow(customerId) {
    const rows = this.db.all("SELECT * FROM entries WHERE customer_id = ? AND type = 'adjust' AND deleted = 0 AND (note = 'Opening due' OR note LIKE '#opening%') ORDER BY created_at", customerId)
      .filter((e) => !this.db.get("SELECT 1 FROM entries WHERE type = 'void' AND ref_id = ? AND deleted = 0", e.id));
    return rows[0] || null;
  },
  /** → { id, amount, at, paperPage, note } | null */
  openingBalance({ customerId }) {
    this.session.require('customer.view');
    this.customerOrThrow(customerId);
    const e = this.openingRow(customerId);
    return e ? { id: e.id, amount: e.amount, at: e.created_at, ...parseOpening(e.note) } : null;
  },
  /** "পুরোনো খাতা থেকে আনুন": set (or correct) the one opening line of a customer's page. */
  setOpeningBalance({ customerId, amount, at, paperPage, note, advance }) { // (b116: advance → the shop owes: a negative line)
    const had = this.openingRow(customerId);
    const staff = this.session.require(had ? 'due.adjust' : 'customer.create');
    const c = this.customerOrThrow(customerId);
    if (c.quick) throw err('Give this customer a name first', 'invalid');
    const amt = Math.abs(Number(amount)) * (advance ? -1 : 1);
    if (!money.isValidPaisa(Math.abs(amt)) || !amt) throw err('Enter how much was owed', 'invalid');
    let when = Number(at) || Date.now();
    if (when > Date.now()) when = Date.now();
    const page = String(paperPage == null ? '' : paperPage).replace(/[|\n]/g, ' ').trim().slice(0, 12);
    const text = String(note || '').replace(/[|\n]/g, ' ').trim().slice(0, 120);
    const nt = `#opening|${page}|${text}`;
    let id;
    this.db.tx(() => {
      if (had) {
        id = had.id;
        const row = this.db.getRow('entries', had.id);
        this.save('entries', { ...row, amount: amt, created_at: when, note: nt, updated_at: Date.now() });
        this.audit('opening.edit', id, { customerId, name: c.name, from: had.amount, to: amt, at: when, page });
      } else {
        id = crypto.randomUUID();
        this.save('entries', { id, customer_id: customerId, type: 'adjust', amount: amt, note: nt, created_at: when, staff_id: staff.id, device_id: this.ctx.deviceId() });
        this.audit('opening.set', id, { customerId, name: c.name, amount: amt, at: when, page });
      }
    });
    this.changed('entries');
    return { id };
  },
  /** The lowest page number nobody has (the new-customer sheet fills it in). from: start looking at this page. */
  /**
   * b103: when each customer last paid, exactly as the report's debtors list has it (the খাতা list of an owner;
   * the screen no longer runs the whole month's report before it can draw the names).
   */
  lastPayments() {
    this.session.require('reports.view');
    return Object.fromEntries(this.db.all("SELECT customer_id, MAX(created_at) p FROM entries WHERE deleted = 0 AND type = 'payment' GROUP BY customer_id").map((r) => [r.customer_id, r.p]));
  },
  /** When each customer last paid — for the খাতা list of someone without the reports permission (a cashier). */
  khataLastPay() {
    this.session.require('customer.view');
    const out = {};
    for (const r of this.db.all("SELECT customer_id AS c, MAX(created_at) AS at FROM entries WHERE type = 'payment' AND deleted = 0 AND id NOT IN (SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL) GROUP BY customer_id")) out[r.c] = r.at;
    return out;
  },
  /** The free page numbers to give `n` customers: from the lowest page in use (or 1) up, skipping pages in use. */
  freePages(n) {
    const used = new Set(this.db.all('SELECT page_no FROM customers WHERE deleted = 0 AND page_no IS NOT NULL').map((r) => r.page_no));
    const out = [];
    let p = used.size ? Math.min(...used) : 1;
    while (out.length < n && p <= 99999) { if (!used.has(p)) out.push(p); p++; }
    return out;
  },
  /**
   * b097 "সবাইকে নম্বর দিন": every customer without a page number gets the next free one, in the order given
   * (by name, or the order they were added). One transaction: no page is given twice.
   * { ids } (the renderer's list, in its order) → { given: [{ id, page }] }
   */
  assignPages({ ids } = {}) {
    this.session.require('customer.edit');
    const want = [...new Set((Array.isArray(ids) ? ids : []).map(String))].slice(0, 5000);
    const rows = want.map((id) => this.db.getRow('customers', id)).filter((c) => c && !c.deleted && c.page_no == null && !c.quick);
    if (!rows.length) return { given: [] };
    const given = [];
    this.db.tx(() => {
      const pages = this.freePages(rows.length);
      rows.forEach((c, i) => { this.save('customers', { ...c, page_no: pages[i] }); given.push({ id: c.id, page: pages[i] }); });
      this.audit('pages.assign', null, { n: given.length, from: given[0].page, to: given[given.length - 1].page });
    });
    this.changed('customers');
    return { given };
  },
  /** What "সবাইকে নম্বর দিন" would give (for the question before). */
  previewPages({ n } = {}) { this.session.require('customer.view'); return { pages: this.freePages(Math.max(0, Math.min(5000, parseInt(n, 10) || 0))) }; },
  freePage({ from } = {}) {
    this.session.require('customer.view');
    const used = new Set(this.db.all('SELECT page_no FROM customers WHERE deleted = 0 AND page_no IS NOT NULL').map((r) => r.page_no));
    let n = Math.max(1, parseInt(from, 10) || 1);
    while (used.has(n) && n < 99999) n++;
    return { pageNo: n };
  },
};
