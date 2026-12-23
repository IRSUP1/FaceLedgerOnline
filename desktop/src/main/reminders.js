'use strict';
/*
 * b093: বাকির রিমাইন্ডার — everything stays on the phone (no paid SMS, no server).
 *
 *  - "আমাকে মনে করিয়ে দিন": one open reminder per customer (a newer one closes the older). With
 *    "দেবে বলেছে ৳" it is a promise (and the customer's promise is set too, as before).
 *  - todayAsk(): "আজ চাইতে হবে" — promises / reminders due today or missed, no money for N days, baki over a limit.
 *  - reminderPlan(): what the phone schedules as notifications (the page hands it to Android).
 *  - logReminderSent(): a reminder sent by WhatsApp / SMS / call is a grey line on the page and in কাজের ইতিহাস.
 * A reminder closes by itself once the customer owes nothing, or has paid what was promised.
 */
const crypto = require('node:crypto');
const { err } = require('./auth');
const { CASH_SALE_ID } = require('../shared/schema');

const DAY = 86400000, BD = 6 * 3600000;
const dayNo = (ts) => Math.floor((ts + BD) / DAY);
const endOfDay = (ts) => (dayNo(ts) + 1) * DAY - BD - 1;
const clean = (s, n) => String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').trim().slice(0, n);
const hhmm = (s, d) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); const h = m ? +m[1] : d[0], mi = m ? +m[2] : d[1]; return [Math.min(23, h), Math.min(59, mi)]; };
/** The next "HH:MM" in Dhaka after `from`. */
function nextAt(from, h, m) {
  let t = dayNo(from) * DAY - BD + h * 3600000 + m * 60000;
  if (t <= from) t += DAY;
  return t;
}

module.exports = {
  remindCfg() {
    const r = (this.getSettings().remind) || {};
    const [h, m] = hhmm(r.morningAt, [9, 0]);
    return {
      on: r.on !== 'false', morning: r.morning !== 'false', h, m, morningAt: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
      longOn: r.longOn !== 'false', longDays: Math.max(1, Math.min(365, parseInt(r.longDays, 10) || 15)),
      overOn: r.overOn !== 'false', overLimit: Math.max(0, parseInt(r.overLimit, 10) || 0),
      snooze: Math.max(0, parseInt(r.snooze, 10) || 0), template: r.template || '',
    };
  },
  reminderRows(where = '', ...args) {
    return this.db.all(`SELECT * FROM reminders WHERE deleted = 0 ${where}`, ...args).map((r) => this.db.decode('reminders', r));
  },
  /** The open reminder of a customer (or null). */
  reminderOf(customerId) {
    const r = this.reminderRows('AND done_at IS NULL AND customer_id = ? ORDER BY at DESC LIMIT 1', customerId)[0];
    return r ? this.reminderView(r) : null;
  },
  reminderView(r) { return { id: r.id, at: r.snoozed_to || r.at, setAt: r.at, kind: r.kind || 'custom', amount: r.promised_amount || 0, note: r.note || '', created: r.created_at, entryId: r.entry_id || null }; },
  /** b103: every customer's open reminder (as reminderOf has it) from one query — not one query per customer. */
  openReminders() {
    const m = new Map();
    for (const r of this.reminderRows('AND done_at IS NULL ORDER BY at DESC')) if (!m.has(r.customer_id)) m.set(r.customer_id, this.reminderView(r));
    return m;
  },
  /**
   * b100: whose reminder an entry gets. A named customer's baki → that customer's one reminder (the same as the
   * khata page's). A nameless baki → its own (customer_id = the hidden nameless customer, entry_id = the entry).
   */
  remindTarget(customerId, entryId) {
    if (!entryId) return { cid: String(customerId || ''), eid: null };
    const e = this.db.getRow('entries', String(entryId));
    if (!e || e.deleted) throw err('Entry not found', 'not_found');
    const cid = this.mergeMap().get(e.customer_id) || e.customer_id;
    const c = this.db.getRow('customers', cid);
    return { cid, eid: c && c.quick ? e.id : null };
  },
  openReminder({ customerId, entryId } = {}) { this.session.require('customer.view'); return this.reminderOf(this.remindTarget(customerId, entryId).cid); },
  /**
   * b100: one map of the open reminders for Home's list and History (never one query per row):
   * c = { customerId: {at, amount, missed} } for named customers; e = { entryId: … } for nameless baki.
   */
  remindMap() {
    this.session.require('customer.view');
    const out = { c: {}, e: {} };
    if (!this.reminderRows('AND done_at IS NULL LIMIT 1').length) return out;
    this.sweepReminders(this.listCustomers());
    const now = Date.now();
    const quick = new Set(this.db.all('SELECT id FROM customers WHERE COALESCE(quick, 0) = 1 AND deleted = 0').map((r) => r.id));
    for (const r of this.reminderRows('AND done_at IS NULL ORDER BY at')) {
      const at = r.snoozed_to || r.at;
      const v = { at, amount: r.promised_amount || 0, missed: at < now, kind: r.kind || 'custom' };
      if (quick.has(r.customer_id)) { if (r.entry_id) out.e[r.entry_id] = v; } else out.c[r.customer_id] = v;
    }
    return out;
  },
  /** "আমাকে মনে করিয়ে দিন": { customerId, at, amount (দেবে বলেছে, paisa), note } */
  addReminder({ customerId: cid0, entryId, at, amount, note } = {}) {
    const staff = this.session.require('customer.view');
    const { cid: customerId, eid } = this.remindTarget(cid0, entryId); // (b100: from a list row — a nameless baki's own)
    const c = this.customerOrThrow(customerId);
    if ((c.quick && !eid) || customerId === CASH_SALE_ID) throw err('Give this customer a name first', 'invalid');
    const when = Math.round(Number(at));
    if (!Number.isFinite(when) || when < Date.now() - 5 * 60000 || when > Date.now() + 400 * DAY) throw err('Pick a time in the future', 'invalid');
    const amt = Math.max(0, Math.round(Number(amount) || 0));
    if (amt > 0) this.session.require('payment.create'); // (a promise is what the আদায় sheet's "কবে দেবে" sets too)
    const now = Date.now();
    const row = { id: crypto.randomUUID(), customer_id: customerId, at: when, kind: amt > 0 ? 'promise' : 'custom', promised_amount: amt || null, note: clean(note, 200) || null, staff_id: staff.id, entry_id: eid };
    this.db.tx(() => {
      for (const o of this.reminderRows('AND done_at IS NULL AND customer_id = ?', customerId)) this.save('reminders', { ...o, done_at: now });
      this.save('reminders', row);
      if (amt > 0) {
        const end = endOfDay(when);
        this.save('customers', { ...this.db.getRow('customers', customerId), promise_at: end, promise_amount: amt, promise_set_at: now, promise_note: row.note });
        this.audit('promise.set', customerId, { at: end, amount: amt });
      }
      this.audit('remind.set', customerId, { name: c.name || '', at: when, amount: amt, ...(eid ? { entryId: eid } : {}) });
    });
    this.changed('reminders', 'customers');
    return { id: row.id, at: when, kind: row.kind };
  },
  /** ✓ "হয়ে গেছে" (or the reminder is no longer wanted). */
  reminderDone({ id, customerId, entryId } = {}) {
    this.session.require('customer.view');
    const cid = entryId ? this.remindTarget(customerId, entryId).cid : String(customerId || '');
    const rows = id ? this.reminderRows('AND id = ?', String(id)) : this.reminderRows('AND done_at IS NULL AND customer_id = ?', cid);
    if (!rows.length) return { ok: true };
    this.db.tx(() => { for (const r of rows) if (!r.done_at) { this.save('reminders', { ...r, done_at: Date.now() }); this.audit('remind.done', r.customer_id, { name: (this.db.getRow('customers', r.customer_id) || {}).name || '' }); } });
    this.changed('reminders');
    return { ok: true };
  },
  /** "পরে" — from the page, or taken over from the notification (Android keeps it until the app opens). */
  snoozeReminder({ id, to } = {}) {
    this.session.require('customer.view');
    const r = this.reminderRows('AND id = ?', String(id || ''))[0];
    const t = Math.round(Number(to));
    if (!r || r.done_at || !Number.isFinite(t) || t < Date.now() - DAY) return { ok: false };
    this.save('reminders', { ...r, snoozed_to: t });
    this.changed('reminders');
    return { ok: true };
  },
  applySnoozes({ list } = {}) {
    let n = 0;
    for (const s of Array.isArray(list) ? list.slice(0, 200) : []) if (this.snoozeReminder({ id: s.id, to: s.to }).ok) n++;
    return { n };
  },
  /** Close reminders that are settled: nothing owed, or the promised money came in. */
  sweepReminders(custs) {
    const open = this.reminderRows('AND done_at IS NULL');
    if (!open.length) return;
    const byId = new Map(custs.map((c) => [c.id, c]));
    // b100: a nameless customer is not in the reminder list: look it up (gone → 0)
    const cOf = (id) => { if (!byId.has(id)) { const row = this.db.getRow('customers', id); byId.set(id, row && !row.deleted && id !== CASH_SALE_ID ? { id, due: this.balanceOf(id) } : null); } return byId.get(id); };
    const voided = new Set(this.db.all("SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL").map((x) => x.ref_id));
    const shut = [];
    for (const r of open) {
      const c = cOf(r.customer_id);
      if (!c || c.due <= 0) { shut.push(r); continue; }
      if (r.entry_id) { // b100: a nameless baki's own: deleted, or that entry fully collected
        const e = this.db.getRow('entries', r.entry_id);
        if (!e || e.deleted || voided.has(e.id)) { shut.push(r); continue; }
        const st = this.bakiStatusFor([e]).get(e.id);
        if (st && !st.applies && !(st.left > 0)) { shut.push(r); continue; }
      }
      if (r.kind === 'promise' && r.promised_amount > 0) {
        const paid = this.db.get(`SELECT COALESCE(SUM(CASE type WHEN 'payment' THEN amount WHEN 'sale' THEN CASE WHEN paid < total THEN paid ELSE 0 END ELSE 0 END), 0) s FROM entries
          WHERE customer_id = ? AND deleted = 0 AND created_at >= ? AND type IN ('payment', 'sale')
          AND id NOT IN (SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL)`, r.customer_id, r.created_at).s;
        if (paid >= r.promised_amount) shut.push(r);
      }
    }
    if (!shut.length) return;
    this.db.tx(() => { for (const r of shut) this.save('reminders', { ...r, done_at: Date.now() }); });
    this.changed('reminders');
  },
  /** Why this customer is to be asked for money on the day `day` (a dayNo), or [] — ordered by weight. */
  askReasons(c, rem, cfg, at) {
    const out = [];
    if (c.due <= 0 || c.quick) return out;
    const today = dayNo(at);
    if (rem && dayNo(rem.at) <= today) out.push({ k: rem.kind === 'promise' ? 'promise' : 'custom', at: rem.at, amount: rem.amount, rid: rem.id, late: dayNo(rem.at) < today });
    else if (!rem && c.promise_at && dayNo(c.promise_at) <= today) out.push({ k: 'promise', at: c.promise_at, amount: c.promise_amount || 0, late: dayNo(c.promise_at) < today });
    if (cfg.overOn && cfg.overLimit > 0 && c.due >= cfg.overLimit) out.push({ k: 'over', limit: cfg.overLimit });
    const since = c.last_paid || c.first_baki || c.created_at || at; // (never paid: since the first baki)
    const days = Math.floor((at - since) / DAY);
    if (cfg.longOn && days >= cfg.longDays) out.push({ k: 'long', days, paidEver: !!c.last_paid });
    return out;
  },
  /** The customers who may owe, each with the time of their first baki (for "কখনো দেয়নি · N দিন"). */
  remindCustomers() {
    const first = new Map(this.db.all("SELECT customer_id c, MIN(created_at) t FROM entries WHERE deleted = 0 AND (type = 'sale' AND total > paid OR type = 'adjust' AND amount > 0) GROUP BY customer_id").map((r) => [r.c, r.t]));
    // b127: a cash sale written on a khata is not money for the baki: "অনেকদিন দেয়নি" goes on counting from the last real one
    const paid = new Map(this.db.all("SELECT customer_id c, MAX(created_at) t FROM entries WHERE deleted = 0 AND (type = 'payment' AND amount > 0 OR type = 'sale' AND paid > 0 AND paid < total) AND id NOT IN (SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL) GROUP BY customer_id").map((r) => [r.c, r.t]));
    return this.listCustomers().filter((c) => !c.quick && c.id !== CASH_SALE_ID).map((c) => ({ ...c, last_paid: paid.get(c.id) || null, first_baki: first.get(c.id) || null }));
  },
  /** "আজ চাইতে হবে": who to ask today, and why. */
  todayAsk({ at } = {}) {
    this.session.require('customer.view');
    const now = Number(at) || Date.now();
    const cfg = this.remindCfg();
    const custs = this.remindCustomers();
    this.sweepReminders(custs);
    const rems = this.openReminders(); // (b103: one query)
    const rows = [];
    for (const c of custs) {
      const why = this.askReasons(c, rems.get(c.id), cfg, now);
      if (!why.length) continue;
      const r = rems.get(c.id);
      rows.push({ id: c.id, name: c.name, phone: c.phone || '', page: c.page_no || null, due: c.due, why, rid: r ? r.id : null, remAt: r ? r.at : null });
    }
    const w = (x) => (x.why[0].k === 'promise' ? 0 : x.why[0].k === 'custom' ? 1 : x.why[0].k === 'over' ? 2 : 3);
    rows.sort((a, b) => w(a) - w(b) || (w(a) < 2 ? (a.why[0].at || 0) - (b.why[0].at || 0) : b.due - a.due));
    return { at: now, cfg, rows, total: rows.reduce((s, r) => s + r.due, 0) };
  },
  /**
   * For the phone's alarms: the open reminders still to come (exact time), tomorrow morning's list, and
   * the customers for the "অনেকদিন দেয়নি" / "বেশি বাকি" notifications. The page re-sends this whenever
   * something changes and at every start, so a restart / an update / a restore reschedules everything.
   */
  reminderPlan() {
    this.session.require('customer.view');
    const now = Date.now();
    const cfg = this.remindCfg();
    const shop = (this.getSettings().shop || {}).name || '';
    const custs = this.remindCustomers();
    this.sweepReminders(custs);
    const byId = new Map(custs.map((c) => [c.id, c]));
    const items = [];
    for (const r of this.reminderRows('AND done_at IS NULL')) {
      const c = byId.get(r.customer_id); if (!c || c.due <= 0) continue;
      const at = r.snoozed_to || r.at;
      if (at < now - 60000) continue; // (gone by: it is in "আজ চাইতে হবে" now)
      items.push({ id: r.id, cid: c.id, at, kind: r.kind || 'custom', amount: r.promised_amount || 0, name: c.name, phone: c.phone || '', page: c.page_no || null, due: c.due });
    }
    // b100: a nameless baki's own reminder — "cid" e:<entry> (the notification opens that entry's sheet)
    for (const r of this.reminderRows('AND done_at IS NULL AND entry_id IS NOT NULL')) {
      if (byId.has(r.customer_id)) continue;
      const e = this.db.getRow('entries', r.entry_id); if (!e || e.deleted) continue;
      const st = this.bakiStatusFor([e]).get(e.id), left = st && !st.applies ? st.left : 0;
      const at = r.snoozed_to || r.at;
      if (!(left > 0) || at < now - 60000) continue;
      items.push({ id: r.id, cid: 'e:' + e.id, at, kind: r.kind || 'custom', amount: r.promised_amount || 0, name: '', nameless: true, entryAt: e.created_at, phone: '', page: null, due: left });
    }
    items.sort((a, b) => a.at - b.at);
    const morningAt = nextAt(now, cfg.h, cfg.m);
    const rems = this.openReminders(); // (b103: one query)
    const list = [];
    for (const c of custs) { const why = this.askReasons(c, rems.get(c.id), cfg, morningAt); if (why.length) list.push({ cid: c.id, name: c.name, phone: c.phone || '', page: c.page_no || null, due: c.due, why }); }
    const w = (x) => ['promise', 'custom', 'over', 'long'].indexOf(x.why[0].k);
    list.sort((a, b) => w(a) - w(b) || b.due - a.due);
    // one notification each for the biggest few "অনেকদিন দেয়নি" / "বেশি বাকি" (Android shows each at most weekly)
    const auto = list.filter((x) => x.why.some((y) => y.k === 'long' || y.k === 'over') && !x.why.some((y) => y.k === 'promise' || y.k === 'custom')).slice(0, 3);
    return { on: cfg.on, now, shop, cfg, items: items.slice(0, 60), morning: { on: cfg.on && cfg.morning, at: morningAt, list: list.slice(0, 40), count: list.length, total: list.reduce((s, x) => s + x.due, 0) }, auto };
  },
  /** A reminder was sent (WhatsApp / SMS) or the customer was called: a grey line on the page + কাজের ইতিহাস. */
  logReminderSent({ customerId, via, text } = {}) {
    const staff = this.session.require('customer.view');
    const c = this.customerOrThrow(customerId);
    const v = ['wa', 'sms', 'call'].includes(via) ? via : null;
    if (!v) throw err('Unknown reminder way', 'invalid');
    const row = { id: crypto.randomUUID(), customer_id: customerId, text: clean(text, 300) || v, kind: 'remind', staff_id: staff.id };
    this.db.tx(() => {
      this.save('page_notes', row);
      this.save('customers', { ...this.db.getRow('customers', customerId), reminded_at: Date.now() });
      this.audit('remind.sent', customerId, { name: c.name, via: v, due: this.balanceOf(customerId) });
    });
    this.changed('page_notes', 'customers');
    return { id: row.id };
  },
};
module.exports.nextAt = nextAt;
