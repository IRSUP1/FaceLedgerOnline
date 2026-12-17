'use strict';
/*
 * b116: "অন্য জায়গা থেকে আনুন" — customers and their baki brought over from another khata app, a report file or the
 * phone's contacts, in ONE transaction; and "আমদানি ফিরিয়ে নিন" for 24 hours.
 *
 * Each new customer gets the next free page (b101's rule) and one opening line dated today, whose note is
 * "#opening||#app" (the khata page reads it as "অন্য অ্যাপ থেকে আনা বাকি"). An advance (the shop owes) is the same
 * line with a negative amount: the page shows "দোকান দেবে ৳…", never a red minus. A row joined to a customer who is
 * already in the khata adds the line to them (their opening line if they have none yet, else a "#app" line).
 *
 * What one import added is kept on this phone (kv "import.last"): the undo removes exactly those rows, and only for
 * customers with nothing newer written since.
 */
const crypto = require('node:crypto');
const { err } = require('./auth');
const money = require('../shared/money');
const { normalizeBD } = require('../shared/phone');

const uid = () => crypto.randomUUID();
const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const UNDO_MS = 24 * 3600e3;
const SOURCES = ['shots', 'file', 'contacts', 'paper'];

module.exports = {
  /**
   * rows: [{ name, phone, amount (paisa; < 0 = advance), joinId? (an existing customer to add it to) }]
   * → { n, ids: [{ id, page, joined }], total, advances }
   */
  importCustomers({ rows, source } = {}) {
    const staff = this.session.require('customer.create');
    this.requireWritable('register');
    const list = (Array.isArray(rows) ? rows : []).slice(0, 2000).map((r) => ({
      name: str(r && r.name, 120), phone: str(r && r.phone, 30), amount: Math.round(Number(r && r.amount) || 0), joinId: r && r.joinId ? String(r.joinId) : '',
    }));
    if (!list.length) throw err('Nothing to bring', 'invalid');
    for (const r of list) {
      if (!r.joinId && !r.name) throw err('Name is required', 'invalid');
      if (r.amount && !money.isValidPaisa(Math.abs(r.amount))) throw err('Opening due is invalid', 'invalid');
    }
    const auto = ((this.getSettings().khata || {}).autoPage) !== 'false';
    const now = Date.now();
    const out = [], rec = [];
    let total = 0, advances = 0;
    this.db.tx(() => {
      const used = new Set(this.db.all('SELECT page_no FROM customers WHERE deleted = 0 AND page_no IS NOT NULL').map((x) => x.page_no));
      let p = 1;
      const nextPage = () => { while (used.has(p) && p < 99999) p++; used.add(p); return p; };
      for (const r of list) {
        let id, page = null, joined = false, entryId = null;
        if (r.joinId) {
          const c = this.db.getRow('customers', r.joinId);
          if (!c || c.deleted) throw err('Customer not found', 'not_found');
          id = c.id; page = c.page_no == null ? null : c.page_no; joined = true;
        } else {
          id = uid();
          page = auto ? nextPage() : null;
          const n = normalizeBD(r.phone);
          this.save('customers', { id, name: r.name, phone: n ? '0' + n.replace(/^880/, '') : r.phone, notes: '', page_no: page, area: null,
            descriptors: null, sface: null, photo: '', consent_at: null, sms_opt_out: 0 });
        }
        if (r.amount) {
          entryId = uid();
          const hasOpening = joined && this.openingRow(id);
          this.save('entries', { id: entryId, customer_id: id, type: 'adjust', amount: r.amount, note: hasOpening ? '#app' : '#opening||#app', created_at: now, staff_id: staff.id, device_id: this.ctx.deviceId() });
          if (r.amount > 0) total += r.amount; else advances += 1;
        }
        const name = joined ? (this.db.getRow('customers', id) || {}).name || r.name : r.name;
        this.audit('customer.import', id, { name, amount: r.amount, page: page == null ? undefined : page, joined: joined || undefined });
        out.push({ id, page, joined });
        rec.push({ id, created: !joined, entryId, name });
      }
      this.audit('import.done', null, { n: list.length, total, source: SOURCES.includes(source) ? source : undefined });
      this.db.kvSet('import.last', { at: now, by: staff.id, source: SOURCES.includes(source) ? source : '', rows: rec });
    });
    this.changed('customers', 'entries');
    return { n: out.length, ids: out, total, advances };
  },

  /** The last import, while it can still be taken back: { at, until, n, blocked: [names] } | null */
  importInfo() {
    this.session.require('customer.view');
    const last = this.db.kvGet('import.last');
    if (!last || !Array.isArray(last.rows) || Date.now() - last.at > UNDO_MS || last.undone) return null;
    return { at: last.at, until: last.at + UNDO_MS, n: last.rows.length, blocked: this.importBlocked(last).map((r) => r.name) };
  },
  /** The customers of an import with something newer than the import on their page (those are not undone). */
  importBlocked(last) {
    const out = [];
    for (const r of last.rows) {
      // a line written after the import, or the imported line itself changed since (its amount or date)
      const later = !!this.db.get('SELECT 1 FROM entries WHERE customer_id = ? AND deleted = 0 AND id != ? AND created_at > ? LIMIT 1', r.id, r.entryId || '', last.at);
      const own = r.entryId ? this.db.getRow('entries', r.entryId) : null;
      const changed = !!(own && !own.deleted && own.updated_at && own.updated_at > last.at + 1000);
      if (later || changed) out.push(r);
    }
    return out;
  },
  /** "আমদানি ফিরিয়ে নিন": → { undone, blocked: [names] } */
  undoImport() {
    this.session.require('customer.create');
    const last = this.db.kvGet('import.last');
    if (!last || !Array.isArray(last.rows) || last.undone) throw err('Nothing to undo', 'nothing');
    if (Date.now() - last.at > UNDO_MS) throw err('More than 24 hours have passed', 'invalid');
    const blocked = this.importBlocked(last), skip = new Set(blocked.map((r) => r.id));
    let undone = 0;
    this.db.tx(() => {
      for (const r of last.rows) {
        if (skip.has(r.id)) continue;
        if (r.entryId) { const e = this.db.getRow('entries', r.entryId); if (e && !e.deleted) this.save('entries', { ...e, deleted: 1, updated_at: Date.now() }); }
        if (r.created) {
          const c = this.db.getRow('customers', r.id);
          if (c && !c.deleted) this.save('customers', { ...c, deleted: 1, page_no: null });
        }
        undone++;
      }
      this.audit('import.undo', null, { n: undone, blocked: blocked.length || undefined });
      this.db.kvSet('import.last', { ...last, undone: Date.now(), rows: last.rows.filter((r) => skip.has(r.id)) });
    });
    this.changed('customers', 'entries');
    return { undone, blocked: blocked.map((r) => r.name) };
  },
};
