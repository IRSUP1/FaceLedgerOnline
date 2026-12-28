'use strict';
/*
 * All business rules for the shop live here (main process), not in the UI.
 * Every write is validated with the shared schema, permission-checked against
 * the logged-in staff member, written to the audit log, and marked for sync.
 */
const crypto = require('node:crypto');
const { TABLES, validateRow, validateEntry, validatePurchase, summarize, summarizePurchases, dueDelta, toQtyMilli, fromQtyMilli, CASH_SALE_ID } = require('../shared/schema');
const { normalizeBD, fillTemplate, smsParts } = require('../shared/phone');
const TM = require('../shared/textmatch');
const money = require('../shared/money');
const { pruneDescriptors, distance } = require('../shared/matcher');
const { isLook, parseLooks, addLook } = require('../shared/productmatch');
const { hashPin, validPin, err } = require('./auth');

const uid = () => crypto.randomUUID();
const productId = (name) => 'p_' + crypto.createHash('sha1').update(name.trim().toLowerCase()).digest('hex').slice(0, 24);
const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
/** A product name -> its English / Bangla field, by the letters it is written in. */
/** An older caller that sends one `name` for a product that has two: change only the field of its script. */
const legacyNames = (n, ex) => { if (n.name === ex.name_en || n.name === ex.name_bn) return {}; const en = n.name_en || ex.name_en || '', bn = n.name_bn || ex.name_bn || ''; return { name: en || bn, name_en: en, name_bn: bn }; };
const namesOf = (name) => { const n = str(name, 120); return /[\u0980-\u09FF]/.test(n) ? { name: n, name_en: '', name_bn: n } : { name: n, name_en: n, name_bn: '' }; };

// built-in reminder texts of earlier versions: a shop that never edited them gets the new wording
const OLD_TEMPLATES_BN = ['প্রিয় {name}, {shop} এ আপনার বকেয়া {due}। অনুগ্রহ করে পরিশোধ করুন। ধন্যবাদ।', 'প্রিয় {name}, {shop} এ আপনার বাকি {due}। অনুগ্রহ করে পরিশোধ করুন। ধন্যবাদ।'].map((x) => x.normalize('NFC'));
const OLD_TEMPLATES_EN = ['Dear {name}, your due at {shop} is {due}. Please pay at your convenience. Thank you.'];
const DEFAULT_SETTINGS = {
  catalog: { share: true }, // share barcode -> names / size / MRP / category with other shops (FaceLedger server only)
  shop: { name: '', address: '', phone: '', receiptFooter: '' }, // (empty footer: "ধন্যবাদ, আবার আসবেন" / "Thank you, come again")
  sms: {
    // three tones (নরম / সাধারণ / জরুরি); template_bn / template_en is the সাধারণ one. Each fits one SMS
    // for a usual name, amount and shop name ({ভাই} is ভাই or আপা, chosen per customer).
    template_bn: '{নাম} {ভাই}, আপনার বাকি {বাকি}। এই সপ্তাহে দিবেন। – {দোকান}',
    template_en: '{name}, your due is {due}. Please pay this week. - {shop}',
    soft_bn: '{নাম} {ভাই}, আপনার {বাকি} বাকি আছে। সময় করে দিয়ে যাবেন। – {দোকান}',
    soft_en: '{name}, you have {due} due. Please pay when you can. - {shop}',
    urgent_bn: '{নাম} {ভাই}, {বাকি} বাকি অনেকদিন হলো। আজই দিবেন। – {দোকান}',
    urgent_en: '{name}, {due} has been due for long. Please pay today. - {shop}',
    tone: 'normal',
    lang: 'bn',
  },
  // Data-protection: face data (biometric) for customers not seen for this many months is
  // erased automatically. '0' turns it off. Default 12 months, as a data-minimisation measure.
  privacy: { faceRetentionMonths: '12' },
  // Counter behaviour. highDue: warn when a recognised customer owes at least this (paisa), '0' off.
  // roundTo: round each bill's payable total to the nearest this-many paisa ('0' off, '100' = nearest ৳1).
  // quickBakiStaleDays: a quick baki (no name/photo) still unidentified after this many days gets a
  // gentle, non-blocking "add details?" nudge. '0' turns the nudge off; the entry is never expired.
  counter: { highDue: '100000', roundTo: '0', quickBakiStaleDays: '7', areas: '' }, // areas: b069, the area chips for a nameless baki ('|'-separated)
  // Baki limit: the shop's default limit (paisa, '0' = none) for customers without their own, and whether
  // Helpers may still "Give baki anyway" over a limit ('false' = they may; it only warns).
  credit: { defaultLimit: '0', helperBlock: 'false' },
  // b101: খাতার নিয়ম — showPages: the small পাতা tag in the khata list ('false' hides it; numbers are kept);
  // autoPage: a new customer gets the smallest free page number unless one is typed.
  khata: { showPages: 'true', autoPage: 'true' },
  // b116: টাকা নেওয়ার নম্বর — the shop's own bKash / Nagad / Rocket numbers (and kind: merchant | personal | agent), its QR
  // picture (a small JPEG data URL), and whether they go on the sent khata page / the reminder message ('' = on once a
  // number is there). The money goes straight to the shop; the app only prints the numbers.
  // b117: the QR kept as what it SAYS (qrText ≤ 512, byte for byte) with its name / city / kind; 'qr' (a picture) only for b116 shops not moved over
  pay: { bkash: '', bkashType: 'merchant', nagad: '', nagadType: 'personal', rocket: '', rocketType: 'personal', qr: '', qrText: '', qrName: '', qrCity: '', qrKind: '', qrAt: '', onPage: '', inMsg: '' },
  // b118: a guess % for sales typed as an amount (0 = no guess line): 0 · 5 · 8 · 10 · 15
  profit: { guessPct: '0' },
  voicenotes: { staff: 'true' }, // b083: may staff keep voice notes (the owner always may)
  // b093: বাকির রিমাইন্ডার. morningAt 'HH:MM'; longDays: no money for this many days; overLimit: baki over this (paisa);
  // snooze: "পরে" on a notification, minutes ('0' = tomorrow morning). template: the মনে করান message
  // ({নাম} {দোকান} {বাকি} {খাতা}; {বাকি} is the number only, the ৳ is in the text).
  remind: {
    on: 'true', morning: 'true', morningAt: '09:00', longOn: 'true', longDays: '15', overOn: 'true', overLimit: '300000', snooze: '60',
    template: 'আসসালামু আলাইকুম {নাম} ভাই, {দোকান}-এ আপনার বাকি ৳{বাকি} (খাতা {খাতা})। সুবিধামতো দিয়ে দিবেন।\n{নম্বর}\nধন্যবাদ।',
  },
};

// Money paid in these ways goes into the drawer; everything else (bKash, Nagad, Rocket, Bank) does not.
// Older rows have no method: they were cash.
const DRAWER = (m) => !m || m === 'cash';
const METHODS = ['cash', 'bkash', 'nagad', 'rocket', 'bank', 'card', 'other'];
const method = (m) => { const x = str(m, 30).toLowerCase(); return METHODS.includes(x) ? x : (x ? 'other' : 'cash'); };
// Bangladesh shop day: YYYY-MM-DD and its [start, end) in ms (UTC+6, no daylight saving)
const BD = 6 * 3600e3, DAY_MS = 86400e3;
const dayOf = (ts) => new Date(ts + BD).toISOString().slice(0, 10);
const dayRange = (day) => { const a = Date.parse(day + 'T00:00:00Z') - BD; return [a, a + DAY_MS]; };
/**
 * The next due date of a supplier's unpaid purchases: payments pay off the oldest purchases first, and
 * the earliest due date of a purchase that is still (partly) unpaid is next. null when none is set.
 */
function nextDue(rows, sum) {
  const voided = sum.voided;
  const live = rows.filter((e) => !e.deleted && e.type !== 'void' && !voided.has(e.id));
  let credit = live.reduce((t, e) => t + (e.type === 'payment' ? e.amount : e.type === 'return' ? (e.amount || 0) - (e.refunded || 0) : 0), 0);
  let best = null;
  for (const p of live.filter((e) => e.type === 'purchase').sort((a, b) => a.created_at - b.created_at)) {
    const open = p.total - p.paid;
    const use = Math.min(open, credit); credit -= use;
    if (open - use > 0 && p.due_at && (best == null || p.due_at < best)) best = p.due_at;
  }
  return best;
}

const RETENTION_CHOICES = ['0', '6', '12', '24'];

/**
 * b073: which baki each payment paid off — the ONE calculation every screen uses for a baki entry's
 * status (the customer's total due stays the plain sum of their entries, and always equals the sum of
 * what is left here minus any advance).
 *   baki entries: a sale's unpaid part (total − paid), and a positive adjustment (opening / moved due)
 *   money in: payments, returns (amount − refunded) and negative adjustments
 *   1. a payment made for one entry (ref_id = that entry; "টাকা পেলাম" on a row) goes to it first
 *      (b133: when that sale was edited since, to the sale that took its place);
 *   2. everything else — customer-level আদায় and every payment from before b073 — pays the oldest
 *      unpaid entries first (FIFO). Nothing stored is changed, so every old due is exactly what it was,
 *      and a backup from b072 or older reads the same way.
 * rows: one customer's entries, voids included. → { debts: Map(id → {id, at, orig, left, pays[]}),
 *   applies: Map(creditId → [{saleId, amount}]), advance }
 */
function allocateBaki(rows) {
  const voided = new Set(rows.filter((e) => e.type === 'void' && !e.deleted).map((e) => e.ref_id));
  const live = rows.filter((e) => !e.deleted && e.type !== 'void' && !voided.has(e.id))
    .sort((a, b) => a.created_at - b.created_at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const debts = new Map(), applies = new Map(), pool = [];
  const next = new Map(rows.filter((e) => e.type === 'sale' && e.ref_id && !e.deleted).map((e) => [e.ref_id, e.id])); // an edited sale → the one in its place
  const nowOf = (id) => { for (let n = 0; next.has(id) && n < 1000; n++) id = next.get(id); return id; };
  for (const e of live) {
    const d = e.type === 'sale' ? (e.total || 0) - (e.paid || 0) : e.type === 'adjust' && e.amount > 0 ? e.amount : 0;
    if (d > 0) debts.set(e.id, { id: e.id, at: e.created_at, orig: d, left: d, pays: [] });
  }
  const give = (c, d, amt) => {
    d.left -= amt; d.pays.push({ id: c.id, amount: amt, at: c.created_at, type: c.type });
    if (!applies.has(c.id)) applies.set(c.id, []);
    applies.get(c.id).push({ saleId: d.id, amount: amt });
  };
  for (const e of live) {
    const amt = e.type === 'payment' ? e.amount || 0 : e.type === 'return' ? (e.amount || 0) - (e.refunded || 0) : e.type === 'adjust' && e.amount < 0 ? -e.amount : 0;
    if (!(amt > 0)) continue;
    let rest = amt;
    const target = (e.type === 'payment' || e.type === 'return') && e.ref_id && e.note !== '#change' ? debts.get(nowOf(e.ref_id)) : null; // (#change: extra money left with the shop — linked to its sale, but not paid for it)
    if (target && target.left > 0) { const u = Math.min(target.left, rest); give(e, target, u); rest -= u; }
    if (rest > 0) pool.push({ e, rest });
  }
  const order = [...debts.values()];
  let i = 0;
  for (const p of pool) {
    while (p.rest > 0 && i < order.length) {
      const d = order[i];
      if (d.left <= 0) { i++; continue; }
      const u = Math.min(d.left, p.rest); give(p.e, d, u); p.rest -= u;
    }
  }
  return { debts, applies, advance: pool.reduce((t, p) => t + p.rest, 0) };
}
const UNDO = '#undo'; // a payment taken back with ফেরত নিন: gone from every list and total
/** b073: the status fields a list row carries (baki: what is left of it; a payment: what it paid). */
function bkFields(m, e) {
  const b = m.get(e.id);
  if (!b) return {};
  if (b.applies) return { applies: b.applies };
  return { bk: { orig: b.orig, left: b.left, collected: b.collected, lastAt: b.lastAt, debtId: b.debtId, customerId: b.customerId } };
}

/** The customers list's query: every customer, or (one) only the customer given 5 times as its parameters. */
function customersSql(one) {
  const one1 = one ? ' AND customer_id = ?' : '';
  return `
      WITH voided AS (SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL),
      dues AS (
        SELECT customer_id,
          SUM(CASE type WHEN 'sale' THEN total - paid WHEN 'payment' THEN -amount WHEN 'adjust' THEN amount WHEN 'return' THEN -(amount - COALESCE(refunded, 0)) ELSE 0 END) AS due,
          MAX(created_at) AS last_tx, MAX(CASE WHEN type = 'sale' THEN created_at END) AS last_sale
        FROM entries WHERE deleted = 0 AND type != 'void' AND id NOT IN (SELECT ref_id FROM voided)${one1}
        GROUP BY customer_id),
      vis AS (SELECT customer_id, COUNT(*) AS n, MAX(at) AS last FROM visits WHERE deleted = 0${one1} GROUP BY customer_id),
      -- last time money was actually received (a payment, or a sale with something paid)
      paid AS (
        SELECT customer_id, MAX(created_at) AS last_paid FROM entries
        WHERE deleted = 0 AND id NOT IN (SELECT ref_id FROM voided) AND ((type = 'payment' AND amount > 0) OR (type = 'sale' AND paid > 0))${one1}
        GROUP BY customer_id),
      -- times the camera saw the customer after their last dealing with the shop (sale, payment, due entry;
      -- 30 minutes' grace for the same stay): seen, but did not come to pay
      seen AS (
        SELECT v.customer_id, COUNT(*) AS n, SUM(CASE WHEN COALESCE(v.kind, 'pass') = 'pass' THEN 1 ELSE 0 END) AS passed
        FROM visits v LEFT JOIN dues p ON p.customer_id = v.customer_id
        WHERE v.deleted = 0 AND v.at > COALESCE(p.last_tx, 0) + 1800000${one ? ' AND v.customer_id = ?' : ''} GROUP BY v.customer_id)
      SELECT c.id, c.name, c.phone, c.phones2, c.notes, c.sms_opt_out, c.credit_limit, c.tags, c.updated_at, c.created_at, COALESCE(c.quick, 0) AS quick,
        MAX(CASE WHEN c.descriptors IS NULL OR c.descriptors IN ('null', '[]') THEN 0 ELSE json_array_length(c.descriptors) END,
            CASE WHEN c.sface IS NULL OR c.sface IN ('null', '[]') THEN 0 ELSE json_array_length(c.sface) END) AS faces,
        CASE WHEN c.photo IS NULL OR c.photo = '' THEN 0 ELSE 1 END AS has_photo, c.photo_own,
        COALESCE(d.due, 0) AS due, d.last_tx, d.last_sale, COALESCE(v.n, 0) AS visits, v.last AS last_visit,
        pd.last_paid, COALESCE(sn.n, 0) AS seen_since, COALESCE(sn.passed, 0) AS passed_since,
        c.promise_at, c.promise_amount, c.promise_set_at, c.reminded_at, c.no_answer_at, c.page_no, c.area, c.voice_ms
      FROM customers c LEFT JOIN dues d ON d.customer_id = c.id LEFT JOIN vis v ON v.customer_id = c.id
        LEFT JOIN paid pd ON pd.customer_id = c.id LEFT JOIN seen sn ON sn.customer_id = c.id
      WHERE c.deleted = 0${one ? ' AND c.id = ?' : ''}`;
}

class Service {
  /**
   * @param {LocalDB} db
   * @param {{session, deviceId:()=>string, licenceState:()=>string, onChange:(tables:string[])=>void, log}} ctx
   */
  constructor(db, ctx) {
    this.db = db;
    this.ctx = ctx;
  }

  // ---------- helpers ----------
  get session() { return this.ctx.session; }
  changed(...tables) { try { this.ctx.onChange && this.ctx.onChange(tables); } catch (e) {} }
  save(table, row) {
    const v = validateRow(table, { created_at: Date.now(), updated_at: Date.now(), deleted: 0, ...row });
    if (!v.ok) throw err('Invalid data: ' + v.error, 'invalid');
    return this.db.saveLocal(table, v.row);
  }
  audit(action, targetId, detail) {
    const staff = this.session.staff;
    this.save('audit', { id: uid(), staff_id: staff ? staff.id : '', action, target_id: targetId || '', detail: detail ? JSON.stringify(detail).slice(0, 1000) : '', device_id: this.ctx.deviceId() });
  }
  requireWritable(kind) {
    const st = this.ctx.licenceState();
    if (st === 'readonly' && ['sale', 'register', 'sms', 'face', 'purchase'].includes(kind))
      throw err('Your FaceLedger subscription has expired. You can still view accounts and take payments. Please renew to continue sales.', 'licence');
    if (st === 'none') throw err('This PC is not activated', 'licence');
  }
  customerOrThrow(id) {
    const c = this.db.getRow('customers', id);
    if (!c || c.deleted) throw err('Customer not found', 'not_found');
    return c;
  }

  // ---------- staff & login ----------
  staffForLogin() {
    return this.db.all('SELECT id, name, role FROM staff WHERE deleted = 0 AND active = 1 ORDER BY role = \'owner\' DESC, name');
  }
  needsOwnerSetup() { return !this.db.get("SELECT 1 FROM staff WHERE deleted = 0 AND active = 1 AND role = 'owner'"); }
  setupOwner({ name, pin }) {
    if (!this.needsOwnerSetup()) throw err('Owner already exists', 'exists');
    if (!str(name, 80)) throw err('Name is required', 'invalid');
    if (!validPin(pin)) throw err('PIN must be 4 to 8 digits', 'invalid');
    const row = this.save('staff', { id: uid(), name: str(name, 80), role: 'owner', pin_hash: hashPin(pin), active: 1 });
    this.session.tryLogin(row, pin);
    this.audit('staff.owner_setup', row.id);
    this.changed('staff');
    return this.session.staff;
  }
  login({ staffId, pin }) {
    const s = this.db.getRow('staff', staffId);
    if (!s) throw err('Unknown staff member', 'not_found');
    const me = this.session.tryLogin(s, pin);
    this.audit('login', me.id);
    return me;
  }
  logout() { if (this.session.staff) this.audit('logout', this.session.staff.id); this.session.logout(); }
  /** Re-check PIN of the current user (unlock after idle). */
  unlock({ pin }) {
    const cur = this.session.staff;
    if (!cur) throw err('Please log in', 'not_logged_in');
    return this.login({ staffId: cur.id, pin });
  }

  listStaff() {
    this.session.require('staff.manage');
    return this.db.all('SELECT id, name, role, active, created_at, photo FROM staff WHERE deleted = 0 ORDER BY name');
  }
  saveStaff({ id, name, role, pin, active, photo }) {
    this.session.require('staff.manage');
    const existing = id ? this.db.getRow('staff', id) : null;
    if (id && !existing) throw err('Staff not found', 'not_found');
    if (!existing && !validPin(pin)) throw err('PIN must be 4 to 8 digits', 'invalid');
    if (pin && !validPin(pin)) throw err('PIN must be 4 to 8 digits', 'invalid');
    const row = {
      ...(existing || { id: uid(), active: 1 }),
      name: str(name, 80) || (existing && existing.name),
      role: ['owner', 'manager', 'cashier'].includes(role) ? role : (existing ? existing.role : 'cashier'),
      active: active === undefined ? (existing ? existing.active : 1) : (active ? 1 : 0),
    };
    // picture: undefined = unchanged, '' = removed
    if (photo !== undefined) row.photo = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(photo || '')) && String(photo).length <= 200000 ? String(photo) : null;
    if (pin) row.pin_hash = hashPin(pin);
    if (existing && existing.role === 'owner' && (row.role !== 'owner' || !row.active)) {
      const owners = this.db.get("SELECT COUNT(*) n FROM staff WHERE deleted = 0 AND active = 1 AND role = 'owner' AND id != ?", existing.id).n;
      if (!owners) throw err('The shop must keep at least one active owner', 'invalid');
    }
    const saved = this.save('staff', row);
    this.audit(existing ? 'staff.update' : 'staff.create', saved.id, { name: saved.name, role: saved.role, active: saved.active, pinChanged: !!pin });
    this.changed('staff');
    return { id: saved.id };
  }

  // ---------- customers ----------
  listCustomers() {
    this.session.requireWatch('customer.view');
    return this.db.all(customersSql(false));
  }
  /**
   * b122: one row of the customers list — the same columns and values as listCustomers() gives for this customer
   * (null if it is gone). After an everyday save on this phone, the app reads only the customer it changed.
   */
  customerRow({ id } = {}) {
    this.session.requireWatch('customer.view');
    const cid = String(id || '');
    return this.db.get(customersSql(true), cid, cid, cid, cid, cid) || null;
  }
  photos({ ids }) {
    this.session.require('customer.view');
    const out = {};
    for (const id of (ids || []).slice(0, 500)) {
      const r = this.db.get('SELECT photo, updated_at FROM customers WHERE id = ?', id);
      if (r) out[id] = { photo: r.photo || '', v: r.updated_at };
    }
    return out;
  }
  /** Nameless baki in the Khata list: what was bought (first item) or the note, per quick customer. */
  quickInfo() {
    this.session.require('customer.view');
    const out = {};
    const rows = this.db.all("SELECT e.* FROM entries e JOIN customers c ON c.id = e.customer_id WHERE COALESCE(c.quick, 0) = 1 AND c.deleted = 0 AND e.deleted = 0 AND e.type IN ('sale', 'adjust') ORDER BY e.created_at ASC");
    for (const r of rows) {
      if (out[r.customer_id]) continue;
      const e = this.db.decode('entries', r);
      const it = (e.items || [])[0];
      const prod = it && it.product_id ? this.db.get('SELECT unit FROM products WHERE id = ?', it.product_id) : null;
      out[r.customer_id] = { first: it && !it.amount ? it.name : '', qty: it && !it.amount ? Number(it.qty) || 0 : 0, unit: (prod && prod.unit) || '', more: Math.max(0, (e.items || []).length - 1), note: e.note || '', at: Number(e.created_at) || 0, items: (e.items || []).filter((x) => !x.amount).slice(0, 6).map((x) => ({ name: x.name, qty: Number(x.qty) || 0 })), total: Number(e.total) || 0 };
    }
    return out;
  }
  getCustomer({ id }) {
    this.session.require('customer.view');
    const c = this.customerOrThrow(id);
    const entries = this.db.all('SELECT * FROM entries WHERE customer_id = ? AND deleted = 0 ORDER BY created_at DESC', id).map((e) => this.db.decode('entries', e));
    const sum = summarize(entries);
    const staffNames = Object.fromEntries(this.db.all('SELECT id, name FROM staff').map((s) => [s.id, s.name]));
    const items = new Map();
    for (const e of entries) if (e.type === 'sale' && !sum.voided.has(e.id)) for (const it of e.items || []) {
      if (it.amount) continue; // (a sale by amount is not a product they buy)
      const k = it.name.trim();
      const cur = items.get(k) || { name: k, qty: 0, amount: 0, times: 0, last: 0, price: it.price };
      cur.qty += it.qty; cur.amount += Math.round(it.qty * it.price); cur.times++;
      if (e.created_at > cur.last) { cur.last = e.created_at; cur.price = it.price; }
      items.set(k, cur);
    }
    const visits = this.db.get('SELECT COUNT(*) n, MAX(at) last FROM visits WHERE customer_id = ? AND deleted = 0', id);
    const sms = this.db.all('SELECT id, status, error, created_at, sent_at, message FROM sms WHERE customer_id = ? AND deleted = 0 ORDER BY created_at DESC LIMIT 20', id);
    return {
      customer: { ...c, descriptors: undefined, sface: undefined, faces: Math.max((c.descriptors || []).length, (c.sface || []).length) },
      due: sum.due, billed: sum.billed, collected: sum.collected,
      entries: entries.map((e) => ({ ...e, voided: sum.voided.has(e.id), staff: staffNames[e.staff_id] || '' })),
      topItems: [...items.values()].sort((a, b) => b.times - a.times || b.amount - a.amount).slice(0, 12),
      // for the customer's report: everything bought (by money spent) and when the camera saw them
      allItems: [...items.values()].sort((a, b) => b.amount - a.amount || b.times - a.times).slice(0, 100),
      visitLog: this.db.all('SELECT id, at, camera, kind, seen_s FROM visits WHERE customer_id = ? AND deleted = 0 ORDER BY at DESC LIMIT 5000', id),
      promise: this.promiseOf(c), reminder: this.reminderOf(c.id), // (b093: the open "মনে করিয়ে দিন")
      visits: visits.n, lastVisit: visits.last, sms, ...this.seenSincePaid(id),
    };
  }
  faces() {
    // Descriptors for the recogniser. Needs a logged-in user (also works behind the lock screen).
    this.session.requireWatch('customer.view');
    // both engines' face codes: the classic one (PC, web) and the phone app's (sface)
    const list = (s) => { try { const v = JSON.parse(s); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
    // prov: the phone-engine code came from the saved face photo and waits to be confirmed live
    const prov = new Set(this.db.kvGet('face.provisional', []) || []);
    return this.db.all(`SELECT id, descriptors, sface FROM customers WHERE deleted = 0
        AND ((descriptors IS NOT NULL AND descriptors NOT IN ('null', '[]')) OR (sface IS NOT NULL AND sface NOT IN ('null', '[]')))`)
      .map((r) => ({ id: r.id, descriptors: list(r.descriptors), sface: list(r.sface), ...(prov.has(r.id) ? { prov: true } : {}) }));
  }
  // ---------- b069: page numbers (পাতা নং), like the paper khata ----------
  /** A page number as typed (Bangla or English digits) → a whole number 1–99999, null for none; else an error. */
  pageNoOf(v) {
    if (v === undefined || v === null || String(v).trim() === '') return null;
    const n = Number(money.bnToAsciiDigits(String(v).trim()));
    if (!Number.isInteger(n) || n < 1 || n > 99999) throw err('Khata number must be a whole number from 1 to 99999', 'invalid');
    return n;
  }
  /** Who already has this page (an active customer other than exceptId), or null. */
  pageOwner(n, exceptId) {
    if (n == null) return null;
    return this.db.get('SELECT id, name FROM customers WHERE page_no = ? AND deleted = 0 AND id != ? LIMIT 1', n, exceptId || '') || null;
  }
  requireFreePage(n, exceptId) {
    const o = this.pageOwner(n, exceptId);
    if (o) throw Object.assign(err('This khata number is already used', 'page_taken'), { owner: { id: o.id, name: o.name } });
  }
  /**
   * b101 "দুজনের নম্বর বদলে দিন": page `n` is taken by another customer — they get `give` (this customer's old
   * number), or, for a customer who had none, the smallest free page. Runs inside the caller's transaction.
   */
  swapPageFrom(n, me, give, myName) {
    const o = this.pageOwner(n, me); if (!o) return null;
    const other = this.db.getRow('customers', o.id);
    let to = give == null ? null : give;
    if (to == null) { const used = new Set(this.db.all('SELECT page_no FROM customers WHERE deleted = 0 AND page_no IS NOT NULL').map((r) => r.page_no)); to = 1; while (used.has(to) && to < 99999) to++; }
    this.save('customers', { ...other, page_no: to });
    this.audit('page.swap', me, { name: myName || '', page: n, other: other.name || '', otherId: other.id, otherPage: to });
    return { id: other.id, page: to };
  }
  /** The next free page: the highest page in use + 1 (1 for the first). */
  nextPageNo() {
    this.session.require('customer.view');
    const r = this.db.get('SELECT MAX(page_no) m FROM customers WHERE deleted = 0 AND page_no IS NOT NULL');
    return { pageNo: (Number(r && r.m) || 0) + 1 };
  }
  /** Is this page free? → { free, owner: { id, name } | null } (the new-customer box and the edit form ask as you type) */
  pageCheck({ pageNo, exceptId }) {
    this.session.require('customer.view');
    let n; try { n = this.pageNoOf(pageNo); } catch (e) { return { free: false, invalid: true, owner: null }; }
    const o = this.pageOwner(n, exceptId);
    return { free: !o, owner: o ? { id: o.id, name: o.name } : null };
  }
  createCustomer({ name, phone, notes, openingDue, descriptors, sface, photo, consent, pageNo, area, swapPage }) {
    const staff = this.session.require('customer.create');
    this.requireWritable('register');
    if (!str(name, 120)) throw err('Name is required', 'invalid');
    const hasClassic = Array.isArray(descriptors) && descriptors.length, hasSface = Array.isArray(sface) && sface.length;
    const hasFace = hasClassic || hasSface;
    if (hasFace && !consent) throw err('Customer consent is required to save a face', 'consent');
    const plain = !hasFace && photo ? this.plainPhoto(photo) : ''; // (b126: a photo without face data is the shop's own plain picture)
    const opening = openingDue ? Number(openingDue) : 0;
    if (opening && !money.isValidPaisa(opening)) throw err('Opening due is invalid', 'invalid');
    let page = this.pageNoOf(pageNo);
    // b101: খাতার নিয়ম "নতুন কাস্টমারে নিজে নম্বর দিন" (on by default): no number typed → the smallest free page
    if (page == null && ((this.getSettings().khata || {}).autoPage) !== 'false') { const used = new Set(this.db.all('SELECT page_no FROM customers WHERE deleted = 0 AND page_no IS NOT NULL').map((r) => r.page_no)); page = 1; while (used.has(page) && page < 99999) page++; }
    if (!swapPage) this.requireFreePage(page, null);
    const id = uid();
    this.db.tx(() => {
      if (swapPage && page != null) this.swapPageFrom(page, id, null, str(name, 120)); // (b101)
      this.save('customers', {
        id, name: str(name, 120), phone: str(phone, 30), notes: str(notes, 500), page_no: page, area: str(area, 40) || null,
        descriptors: hasClassic ? pruneDescriptors(descriptors, 12) : null,
        sface: hasSface ? pruneDescriptors(sface, 12) : null,
        photo: hasFace && photo ? String(photo) : plain, photo_own: plain ? 1 : null, consent_at: hasFace ? Date.now() : null, sms_opt_out: 0,
      });
      if (opening > 0) this.save('entries', { id: uid(), customer_id: id, type: 'adjust', amount: opening, note: 'Opening due', staff_id: staff.id, device_id: this.ctx.deviceId() });
      this.save('visits', { id: uid(), customer_id: id, at: Date.now(), camera: '', device_id: this.ctx.deviceId() });
      this.audit('customer.create', id, { name, openingDue: opening, face: !!hasFace, ...(plain ? { photo: true } : {}) });
    });
    this.changed('customers', 'entries', 'visits');
    return { id };
  }
  /** b126: a plain customer photo — a small JPEG data: URL within the column's limit, or it is refused. */
  plainPhoto(photo) {
    const p = String(photo || '');
    if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(p) || p.length > TABLES.customers.columns.photo.max) throw err('This photo cannot be saved', 'invalid');
    return p;
  }
  /**
   * b126: the customer's plain photo: put, changed, or removed (photo ''). It is only a picture: it is never looked at
   * for a face. The first one needs customer.create; changing or removing one needs customer.edit.
   */
  setCustomerPhoto({ id, photo }) {
    const c = this.customerOrThrow(id), had = !!c.photo;
    this.session.require(had ? 'customer.edit' : 'customer.create');
    this.requireWritable('register');
    const p = photo ? this.plainPhoto(photo) : '';
    if (!p && !had) return { id, photo: false };
    this.save('customers', { ...c, photo: p, photo_own: p ? 1 : null });
    this.audit('customer.photo', id, { name: c.name, did: !p ? 'removed' : had ? 'changed' : 'added' });
    this.changed('customers');
    return { id, photo: !!p };
  }
  /**
   * Quick Baki: log credit with no name and no photo. Makes an anonymous "quick" customer (name '',
   * quick = 1) carrying only an optional tag (kept in notes) and phone, then records the credit against
   * it. With items it is a normal credit sale; with only an amount it is a credit adjustment. The entry
   * never expires and can be given a name, a photo, or linked to a saved customer later.
   */
  /** b069: a nameless baki's voice note — a data: URL of mono opus/webm (≤10 s), or nothing. */
  voiceOf(voice, ms) {
    if (!voice) return { voice: null, voice_ms: null };
    const v = String(voice);
    // b070: a voice that is too long (the column holds 200,000 characters; kept under 190,000) or not audio is
    // left out — the baki itself is always saved
    if (!/^data:audio\/(webm|ogg|mp4|mpeg|wav)[;,]/.test(v) || v.length > 190000) return { voice: null, voice_ms: null, dropped: true };
    return { voice: v, voice_ms: Math.max(0, Math.min(15000, Math.round(Number(ms) || 0))) };
  }
  /** A nameless baki's voice note, for playing it back (the day close, its page). */
  quickVoice({ id }) {
    this.session.require('customer.view');
    // (b081: also a nameless baki linked to a customer — its row is kept, marked deleted, with the voice)
    const c = this.db.getRow('customers', String(id || ''));
    if (!c) throw err('Customer not found', 'not_found');
    return { voice: c.voice || null, ms: c.voice_ms || 0 };
  }
  /** b081: ভয়েস মুছুন — remove a baki's voice note (the baki itself stays). */
  deleteVoice({ id }) {
    this.session.require('customer.edit');
    const c = this.db.getRow('customers', String(id || ''));
    if (!c) throw err('Customer not found', 'not_found');
    if (!c.voice && !c.voice_ms) return { ok: true };
    this.save('customers', { ...c, voice: null, voice_ms: null });
    this.audit('customer.voice_delete', c.id, {});
    this.changed('customers');
    return { ok: true };
  }
  createQuickBaki({ items, paid, discount, note, method, tag, phone, amount, amountSale, amountName, area, voice, voiceMs }) {
    const staff = this.session.require('sale.create');
    this.requireWritable('sale');
    const hasItems = Array.isArray(items) && items.some((it) => it && str(it.name, 120));
    const amt = amount ? Math.round(Number(amount)) : 0;
    if (!hasItems && !(amt > 0)) throw err('Nothing to save', 'invalid');
    if (amt && !money.isValidPaisa(amt)) throw err('Amount is invalid', 'invalid');
    const { dropped: voiceDropped, ...vo } = this.voiceOf(voice, voiceMs);
    const id = uid();
    this.db.tx(() => {
      this.save('customers', { id, name: '', quick: 1, phone: str(phone, 30), notes: str(tag, 500), sms_opt_out: 0, area: str(area, 40) || null, ...vo });
      this.audit('customer.quick_create', id, { tag: str(tag, 500) || '', phone: str(phone, 30) || '' });
    });
    this.changed('customers');
    let r;
    if (hasItems || amountSale) { // (amountSale: the টাকা keypad's baki, saved as a sale like any other)
      r = this.createSale({ customerId: id, items: hasItems ? items : [], amount: hasItems ? 0 : amt, amountName, paid, discount, note, method });
    } else {
      this.db.tx(() => {
        this.save('entries', { id: uid(), customer_id: id, type: 'adjust', amount: amt, note: str(note, 300) || '#quick baki', staff_id: staff.id, device_id: this.ctx.deviceId() });
        this.audit('quickbaki.create', id, { amount: amt });
      });
      this.changed('entries');
      r = { id: null, due: amt };
    }
    // id = the quick customer; entryId = the sale/adjust entry (for printing a receipt)
    return { id, entryId: r.id, due: r.due, total: r.total, changeOwed: r.changeOwed || 0, voiceDropped: !!voiceDropped };
  }
  /**
   * Add details to a quick baki by linking it to a saved customer: the quick baki's balance moves onto
   * that customer's khata (offsetting credit notes keep the money exact), and the quick entry is retired.
   */
  mergeQuick({ fromId, toId }) {
    const staff = this.session.require('customer.edit');
    const from = this.customerOrThrow(fromId);
    const to = this.customerOrThrow(toId);
    if (fromId === toId) throw err('Pick a different customer', 'invalid');
    const due = summarize(this.entriesOf(fromId)).due;
    const ids = []; let gavePhoto = false;
    this.db.tx(() => {
      if (due !== 0) {
        const a = { id: uid(), customer_id: toId, type: 'adjust', amount: due, ref_id: fromId, note: '#merged from quick baki', staff_id: staff.id, device_id: this.ctx.deviceId() };
        const b = { id: uid(), customer_id: fromId, type: 'adjust', amount: -due, note: '#merged into ' + (to.name || toId), staff_id: staff.id, device_id: this.ctx.deviceId() };
        this.save('entries', a); this.save('entries', b); ids.push(a.id, b.id);
      }
      // b100: a reminder set on the nameless baki moves to the customer (it replaces theirs: it is the newer)
      const moving = this.reminderRows('AND done_at IS NULL AND customer_id = ?', fromId);
      if (moving.length) {
        for (const o of this.reminderRows('AND done_at IS NULL AND customer_id = ?', toId)) this.save('reminders', { ...o, done_at: Date.now() });
        for (const r of moving) this.save('reminders', { ...r, customer_id: toId, entry_id: null });
      }
      // b126: a plain photo of the nameless one goes over, if the customer has none (never a recognition photo)
      if (from.photo && from.photo_own === 1 && !to.photo) { this.save('customers', { ...to, photo: from.photo, photo_own: 1 }); gavePhoto = true; }
      this.save('customers', { ...from, deleted: 1, quick: 0, descriptors: null, sface: null, photo: '', photo_own: null, consent_at: null });
      this.audit('customer.merge', fromId, { toId, due });
    });
    // b070: kept (in memory, for a few minutes) so ফেরত নিন can put it back exactly — photo and face included
    this._merges = this._merges || new Map();
    this._merges.set(fromId, { row: { ...from }, toId, ids, gavePhoto, at: Date.now() });
    this.changed('customers', 'entries', 'reminders');
    return { id: toId, due, undo: true };
  }
  /** b070: undo a merge just made (ফেরত নিন): the nameless baki and its entries go back to the nameless customer. */
  unmergeQuick({ fromId }) {
    this.session.require('customer.edit');
    const m = this._merges && this._merges.get(fromId);
    if (!m || Date.now() - m.at > 10 * 60000) throw err('This can no longer be undone', 'invalid');
    const cur = this.db.getRow('customers', fromId);
    if (!cur || !cur.deleted) throw err('This can no longer be undone', 'invalid');
    // nothing new on either side since the merge (else undoing would not be the same as before)
    const later = this.db.get('SELECT COUNT(*) n FROM entries WHERE customer_id IN (?, ?) AND deleted = 0 AND created_at > ? AND id NOT IN (' + (m.ids.map(() => '?').join(',') || "''") + ')', fromId, m.toId, m.at - 1, ...m.ids);
    if (later && later.n) throw err('This can no longer be undone', 'invalid');
    this.db.tx(() => {
      for (const id of m.ids) { const e = this.db.getRow('entries', id); if (e && !e.deleted) this.save('entries', { ...e, deleted: 1, updated_at: Date.now() }); }
      this.save('customers', { ...m.row, deleted: 0, updated_at: Date.now() });
      if (m.gavePhoto) { const to = this.db.getRow('customers', m.toId); if (to && to.photo === m.row.photo) this.save('customers', { ...to, photo: '', photo_own: null, updated_at: Date.now() }); } // (b126: the photo goes back too)
      this.audit('customer.unmerge', fromId, { toId: m.toId });
    });
    this._merges.delete(fromId);
    this.changed('customers', 'entries');
    return { id: fromId };
  }
  updateCustomer({ id, name, phone, notes, smsOptOut, creditLimit, tags, pageNo, area, swapPage }) {
    this.session.require('customer.edit');
    const c = this.customerOrThrow(id);
    const page = pageNo !== undefined ? this.pageNoOf(pageNo) : c.page_no;
    if (pageNo !== undefined && !swapPage) this.requireFreePage(page, id);
    const cleanTags = tags !== undefined ? [...new Set(String(tags || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean))].slice(0, 6).join(',') : c.tags;
    const row = {
      ...c, name: name !== undefined ? str(name, 120) : c.name, phone: phone !== undefined ? str(phone, 30) : c.phone, notes: notes !== undefined ? str(notes, 500) : c.notes,
      sms_opt_out: smsOptOut !== undefined ? (smsOptOut ? 1 : 0) : c.sms_opt_out,
      credit_limit: creditLimit !== undefined ? Math.max(0, Number(creditLimit) || 0) : c.credit_limit,
      tags: str(cleanTags, 120), page_no: page == null ? null : page, area: area !== undefined ? (str(area, 40) || null) : (c.area || null),
    };
    if (!row.name) throw err('Name is required', 'invalid');
    if (row.name) row.quick = 0; // giving a quick baki a name identifies it
    if (swapPage && pageNo !== undefined && page != null && page !== c.page_no) this.db.tx(() => { this.swapPageFrom(page, id, c.page_no, row.name); this.save('customers', row); }); // (b101)
    else this.save('customers', row);
    this.audit('customer.update', id, { name: row.name, phone: row.phone });
    this.changed('customers');
    return { id };
  }
  /**
   * The camera recognised this customer for certain from a new angle or light: keep that look.
   * Checked again here: it must be close to the customer's kept looks and clearly new, and the
   * customer must have agreed to face recognition. At most one new look per customer per 10 minutes.
   */
  learnFace({ id, descriptor, kind }) {
    this.session.requireWatch('customer.view');
    const c = this.customerOrThrow(id);
    const col = kind === 'sface' ? 'sface' : 'descriptors';
    const have = Array.isArray(c[col]) ? c[col] : [];
    if (!c.consent_at || !have.length) return { learned: false };
    if (!Array.isArray(descriptor) || descriptor.length !== 128 || descriptor.some((n) => typeof n !== 'number' || !isFinite(n))) throw err('Bad face sample', 'invalid');
    if (!this.learnedAt) this.learnedAt = new Map();
    const key = col + ':' + id;
    if (Date.now() - (this.learnedAt.get(key) || 0) < 10 * 60000) return { learned: false };
    const near = Math.min(...have.map((d) => distance(d, descriptor)));
    if (near > 0.45 || near < 0.2) return { learned: false }; // not clearly them, or nothing new
    this.learnedAt.set(key, Date.now());
    this.save('customers', { ...c, [col]: pruneDescriptors([...have, descriptor], 12) });
    return { learned: true };
  }

  /**
   * Moving to the phone app's face engine: the classic engine recognised this customer for certain,
   * so the new engine's face code from the same moment is kept for them (no re-registering). Only for
   * customers who agreed to face recognition and have no new-engine code yet; a few per customer.
   */
  /**
   * Moving a customer saved with the classic engine over to the phone engine. fromPhoto: the code was made
   * from the customer's saved face photo; it is kept as provisional (the customer stays known to the
   * classic engine too) until a live sighting confirms it: a live code then joins it, or replaces it when
   * the photo's code turned out far from the real face. Nothing old is deleted.
   */
  moveFace({ id, descriptor, fromPhoto }) {
    this.session.requireWatch('customer.view');
    const c = this.customerOrThrow(id);
    if (!Array.isArray(descriptor) || descriptor.length !== 128 || descriptor.some((n) => typeof n !== 'number' || !isFinite(n))) throw err('Bad face sample', 'invalid');
    const provList = this.db.kvGet('face.provisional', []) || [];
    const isProv = provList.includes(id);
    let have = Array.isArray(c.sface) ? c.sface : [];
    if (!c.consent_at || !Array.isArray(c.descriptors) || !c.descriptors.length) return { moved: false };
    if (fromPhoto) {
      if (c.photo_own === 1) return { moved: false }; // (b126: a plain photo is never used for recognition)
      if (have.length) return { moved: false }; // already has phone-engine codes
      this.db.tx(() => {
        this.save('customers', { ...c, sface: [descriptor] });
        this.db.kvSet('face.provisional', [...provList.filter((x) => x !== id), id]);
        this.audit('customer.face_moved', id, { engine: 'sface', from: 'photo' });
      });
      this.changed('customers');
      return { moved: true, codes: 1, provisional: true };
    }
    if (isProv) { // a live sighting confirmed this customer: the photo's code stays only if it was close
      const keep = have.filter((d) => distance(d, descriptor) <= 0.45);
      this.db.tx(() => {
        this.save('customers', { ...c, sface: [...keep, descriptor].slice(-3) });
        this.db.kvSet('face.provisional', provList.filter((x) => x !== id));
        this.audit('customer.face_moved', id, { engine: 'sface', confirmed: true, photoKept: keep.length > 0 });
      });
      this.changed('customers');
      return { moved: true, codes: Math.min(3, keep.length + 1), confirmed: true };
    }
    if (have.length >= 3) return { moved: false };
    if (have.length && Math.min(...have.map((d) => distance(d, descriptor))) > 0.45) return { moved: false }; // does not fit the codes already moved
    if (have.some((d) => distance(d, descriptor) < 0.15)) return { moved: false }; // nothing new
    this.save('customers', { ...c, sface: [...have, descriptor] });
    if (!have.length) this.audit('customer.face_moved', id, { engine: 'sface' });
    this.changed('customers');
    return { moved: true, codes: have.length + 1 };
  }

  addFace({ id, descriptors, sface, photo, setPhoto, consent }) {
    this.session.require('customer.face');
    this.requireWritable('face');
    const c = this.customerOrThrow(id);
    const cl = Array.isArray(descriptors) ? descriptors : [], sf = Array.isArray(sface) ? sface : [];
    if (!cl.length && !sf.length) throw err('No face samples captured', 'invalid');
    if (!consent && !c.consent_at) throw err('Customer consent is required to save a face', 'consent');
    const all = cl.length ? pruneDescriptors([...(c.descriptors || []), ...cl], 12) : (c.descriptors || null);
    const allS = sf.length ? pruneDescriptors([...(c.sface || []), ...sf], 12) : (c.sface || null);
    const use = (setPhoto || !c.photo) && !!photo; // (b126: a plain photo stays unless the owner ticked the box)
    this.save('customers', { ...c, descriptors: all, sface: allS, photo: use ? photo : c.photo, photo_own: use ? null : c.photo_own, consent_at: c.consent_at || Date.now(), quick: 0 });
    this.audit('customer.face_add', id, { samples: Math.max(cl.length, sf.length) });
    this.changed('customers');
    return { faces: Math.max((all || []).length, (allS || []).length) };
  }
  removeFace({ id }) {
    this.session.require('face.remove');
    const c = this.customerOrThrow(id);
    this.save('customers', { ...c, descriptors: null, sface: null, ...(c.photo_own === 1 ? {} : { photo: '' }), consent_at: null }); // (b126: a plain photo stays)
    this.audit('customer.face_remove', id);
    this.changed('customers');
    return { ok: true };
  }
  /** Who still waits to be moved to the phone engine (for the owner's list). */
  faceMoveStatus() {
    this.session.require('customer.view');
    const prov = new Set(this.db.kvGet('face.provisional', []) || []);
    const rows = this.db.all(`SELECT id, name, sface FROM customers WHERE deleted = 0 AND descriptors IS NOT NULL AND descriptors NOT IN ('null', '[]')`);
    const none = (s) => !s || s === 'null' || s === '[]';
    const waiting = rows.filter((r) => none(r.sface)).map((r) => ({ id: r.id, name: r.name || '' }));
    const fromPhoto = rows.filter((r) => !none(r.sface) && prov.has(r.id)).map((r) => ({ id: r.id, name: r.name || '' }));
    return { waiting, fromPhoto, total: rows.length };
  }
  deleteCustomer({ id }) {
    this.session.require('customer.delete');
    const c = this.customerOrThrow(id);
    // keep the ledger for accounting, but erase biometric data immediately
    this.save('customers', { ...c, deleted: 1, descriptors: null, sface: null, photo: '', photo_own: null, consent_at: null, voice: null, voice_ms: null }); // (b081: its voice note goes too)
    this.audit('customer.delete', id, { name: c.name, due: summarize(this.entriesOf(id)).due });
    this.changed('customers');
    return { ok: true };
  }
  entriesOf(id) { return this.db.all('SELECT * FROM entries WHERE customer_id = ? AND deleted = 0', id).map((e) => this.db.decode('entries', e)); }

  // A statement for one customer over [from, to): opening balance, the period's rows, closing balance.
  customerStatement({ id, from, to }) {
    this.session.require('customer.view');
    const c = this.customerOrThrow(id);
    const rows = this.khataEntries(id); // (with any quick baki linked to this customer)
    const voided = new Set(rows.filter((e) => e.type === 'void').map((e) => e.ref_id));
    const active = rows.filter((e) => e.type !== 'void' && !voided.has(e.id));
    const opening = active.filter((e) => e.created_at < from).reduce((s, e) => s + dueDelta(e), 0);
    const inRange = active.filter((e) => e.created_at >= from && e.created_at < to).sort((a, b) => a.created_at - b.created_at);
    let billed = 0, paid = 0;
    for (const e of inRange) { if (e.type === 'sale') { billed += e.total; paid += e.paid; } else if (e.type === 'payment') { paid += e.amount; } }
    const closing = inRange.reduce((s, e) => s + dueDelta(e), opening);
    return { customer: { id: c.id, name: c.name, phone: c.phone }, from, to, opening, closing, billed, paid, rows: inRange };
  }

  // Footfall (by hour of day and day of week), best customers and slowest payers over a window.
  analytics({ from, to } = {}) {
    this.session.require('reports.view');
    const now = Date.now();
    to = to || now;
    from = from || (to - 90 * 86400e3);
    const visits = this.db.all('SELECT at FROM visits WHERE deleted = 0 AND at >= ? AND at < ?', from, to);
    const footfallHour = Array(24).fill(0), footfallDay = Array(7).fill(0);
    for (const v of visits) { const d = new Date(v.at); footfallHour[d.getHours()]++; footfallDay[d.getDay()]++; }
    const customers = this.listCustomers();
    const nameOf = Object.fromEntries(customers.map((c) => [c.id, c.name]));
    const visitMap = Object.fromEntries(this.db.all('SELECT customer_id, COUNT(*) n FROM visits WHERE deleted = 0 AND at >= ? AND at < ? GROUP BY customer_id', from, to).map((r) => [r.customer_id, r.n]));
    const best = this.db.all("SELECT customer_id, SUM(total) spend, COUNT(*) sales FROM entries WHERE deleted = 0 AND type = 'sale' AND created_at >= ? AND created_at < ? GROUP BY customer_id", from, to)
      .filter((r) => nameOf[r.customer_id]).map((r) => ({ id: r.customer_id, name: nameOf[r.customer_id], spend: r.spend, sales: r.sales, visits: visitMap[r.customer_id] || 0 }))
      .sort((a, b) => b.spend - a.spend).slice(0, 15);
    const lastPay = Object.fromEntries(this.db.all("SELECT customer_id, MAX(created_at) p FROM entries WHERE deleted = 0 AND type = 'payment' GROUP BY customer_id").map((r) => [r.customer_id, r.p]));
    const slow = customers.filter((c) => c.due > 0).map((c) => { const ref = lastPay[c.id] || c.last_tx || c.last_visit || now; return { id: c.id, name: c.name, due: c.due, days: Math.max(0, Math.floor((now - ref) / 86400e3)), lastPayment: lastPay[c.id] || null }; })
      .sort((a, b) => b.days - a.days || b.due - a.due).slice(0, 15);
    return { from, to, footfallHour, footfallDay, totalVisits: visits.length, best, slow };
  }

  // A plain-data export of the shop's books (no biometrics), for the owner to keep or move elsewhere.
  exportData() {
    this.session.require('reports.view');
    const customers = this.listCustomers().map((c) => ({ id: c.id, name: c.name, phone: c.phone || '', due: c.due, credit_limit: c.credit_limit || 0, tags: c.tags || '', notes: c.notes || '', last_visit: c.last_visit || null }));
    const entries = this.db.all("SELECT * FROM entries WHERE deleted = 0 AND type != 'void' ORDER BY created_at").map((e) => this.db.decode('entries', e))
      .map((e) => ({ id: e.id, customer_id: e.customer_id, type: e.type, at: e.created_at, total: e.total || 0, paid: e.paid || 0, amount: e.amount || 0, discount: e.discount || 0, items: e.items || null, note: e.note || '' }));
    const products = this.listProducts({ includeArchived: true });
    const suppliers = this.listSuppliers().map((s) => ({ id: s.id, name: s.name, phone: s.phone || '', owed: s.owed }));
    return { exportedAt: Date.now(), shop: this.getSettings().shop || {}, customers, entries, products, suppliers };
  }

  retentionMonths() {
    const m = Number((this.getSettings().privacy || {}).faceRetentionMonths);
    return Number.isFinite(m) && m > 0 && m <= 120 ? m : 0;
  }
  /**
   * Data-protection: erase the face data (photo + descriptors) of customers whose last
   * activity is older than the retention window. The customer and the money ledger are kept;
   * only the biometric data is removed. Runs automatically; needs no logged-in user.
   */
  purgeExpiredFaces(now = Date.now()) {
    const months = this.retentionMonths();
    if (!months) { this.db.kvSet('privacy.lastPurge', now); return { purged: 0, months: 0 }; }
    const cut = new Date(now); cut.setMonth(cut.getMonth() - months);
    const cutoff = cut.getTime();
    const rows = this.db.all(`
      SELECT c.id, MAX(
        c.created_at,
        COALESCE(c.consent_at, 0),
        COALESCE((SELECT MAX(at) FROM visits v WHERE v.customer_id = c.id AND v.deleted = 0), 0),
        COALESCE((SELECT MAX(created_at) FROM entries e WHERE e.customer_id = c.id AND e.deleted = 0), 0)
      ) AS last_activity
      FROM customers c
      WHERE c.deleted = 0 AND ((c.descriptors IS NOT NULL AND c.descriptors NOT IN ('null', '[]')) OR (c.sface IS NOT NULL AND c.sface NOT IN ('null', '[]')) OR (c.photo IS NOT NULL AND c.photo != '' AND COALESCE(c.photo_own, 0) != 1))`); // (b126: a plain photo is not face data)
    let purged = 0;
    this.db.tx(() => {
      for (const r of rows) {
        if (r.last_activity >= cutoff) continue;
        const c = this.db.getRow('customers', r.id);
        if (!c) continue;
        this.save('customers', { ...c, descriptors: null, sface: null, ...(c.photo_own === 1 ? {} : { photo: '' }), consent_at: null });
        this.audit('privacy.face_purged', r.id, { months, lastActivity: r.last_activity });
        purged++;
      }
    });
    this.db.kvSet('privacy.lastPurge', now);
    if (purged) this.changed('customers');
    return { purged, months };
  }
  purgeFacesNow() { this.session.require('settings.manage'); return this.purgeExpiredFaces(); }

  /** Called by the recogniser. Returns whether this counts as a new visit. */
  /** { lastPaid: when money was last received, seenSince: sightings after the last dealing with the shop }. */
  seenSincePaid(id) {
    const lastPaid = this.db.get(`SELECT MAX(created_at) t FROM entries WHERE customer_id = ? AND deleted = 0
      AND id NOT IN (SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL)
      AND ((type = 'payment' AND amount > 0) OR (type = 'sale' AND paid > 0))`, id).t || 0;
    const lastTx = this.db.get(`SELECT MAX(created_at) t FROM entries WHERE customer_id = ? AND deleted = 0 AND type != 'void'
      AND id NOT IN (SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL)`, id).t || 0;
    // seen after the last dealing with the shop (30 minutes' grace for the same stay)
    const seenSince = this.db.get('SELECT COUNT(*) n FROM visits WHERE customer_id = ? AND deleted = 0 AND at > ?', id, lastTx + 1800000).n;
    // walked past without coming in (older visits, from before this was told apart, count as passes)
    const passedSince = this.db.get("SELECT COUNT(*) n FROM visits WHERE customer_id = ? AND deleted = 0 AND at > ? AND COALESCE(kind, 'pass') = 'pass'", id, lastTx + 1800000).n;
    return { lastPaid, seenSince, passedSince, promise: this.promiseOf(this.db.getRow('customers', id)) };
  }
  /** Every visit is recorded: a new visit whenever the customer is seen again after being out of
   *  the camera's sight for gapMinutes (default 2). While they stay in view it is the same visit. */
  visitCount() { this.session.require('customer.view'); return this.db.get('SELECT COUNT(*) n FROM visits WHERE deleted = 0').n; }
  /** Owner only: delete visit history - one visit (visitId), one customer's (customerId) or all (all). */
  /** Camera recordings are kept in the activity log: who started, stopped or deleted which. */
  logRecording({ action, camera, file }) {
    if (!['started', 'stopped', 'deleted'].includes(action)) throw err('Unknown recording action', 'invalid');
    if (action === 'deleted') this.session.require('cameras.manage'); else this.session.require('customer.view');
    this.audit('recording.' + action, String(camera || '').slice(0, 80), { file: String(file || '').slice(0, 200) });
    return true;
  }

  deleteVisits({ visitId, customerId, all }) {
    this.session.require('customer.delete');
    let rows;
    if (visitId) rows = this.db.all('SELECT * FROM visits WHERE id = ? AND deleted = 0', String(visitId));
    else if (customerId) { this.customerOrThrow(customerId); rows = this.db.all('SELECT * FROM visits WHERE customer_id = ? AND deleted = 0', String(customerId)); }
    else if (all === true) rows = this.db.all('SELECT * FROM visits WHERE deleted = 0');
    else throw err('Nothing to delete', 'invalid');
    this.db.tx(() => { for (const r of rows) this.save('visits', { ...r, deleted: 1 }); });
    if (this.openVisits) { if (all === true) this.openVisits.clear(); else for (const r of rows) this.openVisits.delete(r.customer_id); }
    this.audit('visits.deleted', customerId || visitId || 'all', { count: rows.length });
    this.changed('visits');
    return { deleted: rows.length };
  }
  /**
   * Every sighting. A new visit starts when the customer is seen again after being out of sight for
   * gapMinutes (default 2); while they stay in view the same visit goes on. Each visit is told apart:
   * 'came' (seen by a counter camera, in view for passSec seconds or more, or bought / paid during
   * it) or 'pass' (walked past the door without coming in).
   */
  recordVisit({ id, camera, gapMinutes, role, passSec }) {
    this.session.requireWatch('customer.view');
    this.customerOrThrow(id);
    const gap = Math.max(1, Math.min(24 * 60, Number(gapMinutes) || 2)) * 60000;
    const dwell = Math.max(2, Math.min(600, Number(passSec) || 10)) * 1000;
    if (!this.openVisits) this.openVisits = new Map();
    const now = Date.now();
    let open = this.openVisits.get(id);
    if (!open) {
      // after a restart: the last visit may still be going on
      const r = this.db.get('SELECT * FROM visits WHERE customer_id = ? AND deleted = 0 ORDER BY at DESC LIMIT 1', id);
      if (r) open = { row: r, last: r.ended_at || r.at, saved: r.ended_at || r.at };
    }
    if (!open || now - open.last >= gap) {
      const row = { id: uid(), customer_id: id, at: now, camera: str(camera, 80), device_id: this.ctx.deviceId(), kind: role === 'counter' ? 'came' : 'pass', seen_s: 0, ended_at: now };
      this.save('visits', row);
      this.openVisits.set(id, { row, last: now, saved: now });
      this.changed('visits');
      return { newVisit: true, visitId: row.id, ...this.seenSincePaid(id) };
    }
    open.last = now;
    const was = open.row.kind;
    const seen = Math.round((now - open.row.at) / 1000);
    const kind = was === 'came' || role === 'counter' || seen * 1000 >= dwell ? 'came' : 'pass';
    // write it down when it changes, and otherwise at most every 15 s (not on every picture)
    if (kind !== was || now - open.saved >= 15000) {
      open.row = { ...open.row, kind, seen_s: seen, ended_at: now };
      open.saved = now;
      this.save('visits', open.row);
      if (kind !== was) this.changed('visits');
    }
    this.openVisits.set(id, open);
    return { newVisit: false, visitId: open.row.id, kind };
  }

  /** Bought or paid: the visit going on (or just ended) was a real visit, not a pass. */
  markCame(customerId) {
    const r = this.db.get('SELECT * FROM visits WHERE customer_id = ? AND deleted = 0 AND COALESCE(ended_at, at) > ? ORDER BY at DESC LIMIT 1', customerId, Date.now() - 30 * 60000);
    if (!r || r.kind === 'came') return;
    const row = { ...r, kind: 'came', ended_at: Math.max(Date.now(), (r.ended_at || r.at) + 1) };
    this.save('visits', row);
    if (this.openVisits && this.openVisits.get(customerId)) this.openVisits.get(customerId).row = row;
  }

  // ---------- promises to pay ----------
  /** { at, amount, note, setAt, status: 'pending' | 'missed', paid } or null. Kept promises are cleared when paid. */
  promiseOf(c) {
    if (!c || !c.promise_at) return null;
    // (b127: a sale paid in full on the spot pays nothing off the baki — it never keeps a promise)
    const paid = this.db.get(`SELECT COALESCE(SUM(CASE type WHEN 'payment' THEN amount WHEN 'sale' THEN CASE WHEN paid < total THEN paid ELSE 0 END ELSE 0 END), 0) s FROM entries
      WHERE customer_id = ? AND deleted = 0 AND created_at >= ? AND type IN ('payment', 'sale')
      AND id NOT IN (SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL)`, c.id, c.promise_set_at || 0).s;
    return { at: c.promise_at, amount: c.promise_amount || 0, note: c.promise_note || '', setAt: c.promise_set_at || 0, paid,
      status: Date.now() > c.promise_at ? 'missed' : 'pending' };
  }
  setPromise({ id, at, amount, note }) {
    this.session.require('payment.create');
    const c = this.customerOrThrow(id);
    const when = Number(at);
    if (!Number.isFinite(when) || when < Date.now() - 86400000 || when > Date.now() + 400 * 86400000) throw err('Pick a date for the promise', 'invalid');
    const amt = Math.max(0, Math.round(Number(amount) || 0));
    // the end of that day
    const end = new Date(when); end.setHours(23, 59, 59, 0);
    this.save('customers', { ...c, promise_at: end.getTime(), promise_amount: amt, promise_set_at: Date.now(), promise_note: str(note, 200) || null });
    this.audit('promise.set', id, { at: end.getTime(), amount: amt });
    this.changed('customers');
    return { at: end.getTime() };
  }
  clearPromise({ id, reason }) {
    this.session.require('payment.create');
    const c = this.customerOrThrow(id);
    if (!c.promise_at) return true;
    this.save('customers', { ...c, promise_at: null, promise_amount: null, promise_set_at: null, promise_note: null });
    this.audit('promise.' + (reason === 'kept' ? 'kept' : 'cleared'), id);
    this.changed('customers');
    return true;
  }
  /** After money came in: a promise paid in full is kept (and cleared). */
  checkPromise(customerId) {
    const c = this.db.getRow('customers', customerId);
    const p = this.promiseOf(c);
    if (!p) return;
    const due = this.db.get(`SELECT COALESCE(SUM(CASE type WHEN 'sale' THEN total - paid WHEN 'payment' THEN -amount WHEN 'adjust' THEN amount WHEN 'return' THEN -(amount - COALESCE(refunded, 0)) ELSE 0 END), 0) d
      FROM entries WHERE customer_id = ? AND deleted = 0 AND type != 'void' AND id NOT IN (SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL)`, customerId).d;
    if (p.paid > 0 && (p.paid >= p.amount || due <= 0)) {
      this.save('customers', { ...c, promise_at: null, promise_amount: null, promise_set_at: null, promise_note: null });
      this.audit('promise.kept', customerId, { paid: p.paid });
    }
  }

  // ---------- reminders ----------
  /** A due reminder was sent (SMS or WhatsApp, from the phone). */
  /**
   * A phone call about the due. The app only opens the dialer, so it cannot know whether the call
   * connected: what is written down is what the shopkeeper tapped afterwards.
   */
  logCall({ id, result }) {
    this.session.require('customer.view');
    const c = this.customerOrThrow(id);
    const r = ['dialer', 'no_answer', 'promised', 'paying'].includes(result) ? result : null;
    if (!r) throw err('Unknown call result', 'invalid');
    if (r === 'no_answer') this.save('customers', { ...c, no_answer_at: Date.now() });
    this.audit('call.' + r, id);
    if (r === 'no_answer') this.changed('customers');
    return true;
  }
  logReminder({ id, via }) {
    this.session.require('customer.view');
    const c = this.customerOrThrow(id);
    this.save('customers', { ...c, reminded_at: Date.now() });
    this.audit('reminder.sent', id, { via: via === 'wa' ? 'whatsapp' : 'sms' });
    this.changed('customers');
    return true;
  }

  /**
   * The day in one look: customers who owe money and walked past without coming in, how many times,
   * promises missed, money received. from/to: the day (ms).
   */
  daySummary({ from, to }) {
    this.session.requireWatch('customer.view');
    const a = Number(from) || 0, b = Number(to) || Date.now();
    const dueOf = Object.fromEntries(this.listCustomers().map((c) => [c.id, c]));
    const passes = this.db.all(`SELECT customer_id, COUNT(*) n FROM visits WHERE deleted = 0 AND at >= ? AND at < ? AND COALESCE(kind, 'pass') = 'pass' GROUP BY customer_id`, a, b);
    const passed = passes.filter((p) => dueOf[p.customer_id] && dueOf[p.customer_id].due > 0)
      .map((p) => ({ id: p.customer_id, name: dueOf[p.customer_id].name, due: dueOf[p.customer_id].due, passes: p.n }))
      .sort((x, y) => y.due - x.due);
    const came = this.db.get('SELECT COUNT(DISTINCT customer_id) n FROM visits WHERE deleted = 0 AND at >= ? AND at < ? AND kind = \'came\'', a, b).n;
    const missed = Object.values(dueOf).filter((c) => c.promise_at && c.promise_at < b && c.promise_at >= a - 86400000 * 30 && c.due > 0).map((c) => ({ id: c.id, name: c.name, due: c.due, at: c.promise_at }));
    const received = this.db.get(`SELECT COALESCE(SUM(CASE type WHEN 'payment' THEN amount WHEN 'sale' THEN paid ELSE 0 END), 0) s FROM entries
      WHERE deleted = 0 AND created_at >= ? AND created_at < ? AND type IN ('payment', 'sale') AND customer_id IS NOT NULL
      AND id NOT IN (SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL)`, a, b).s;
    return { passed, passedDue: passed.reduce((s, p) => s + p.due, 0), came, missed, received };
  }

  /**
   * The camera put the wrong name on someone. The visit it made for that customer is removed, a look
   * the app learned from that sighting is unlearned, and - if the owner said who it really was - that
   * customer gets this face code and the visit.
   */
  correctRecognition({ wrongId, rightId, visitId, learned, code, kind }) {
    this.session.require('customer.view');
    const wrong = this.customerOrThrow(wrongId);
    if (visitId) {
      const v = this.db.getRow('visits', String(visitId));
      if (v && v.customer_id === wrongId && !v.deleted && v.at > Date.now() - 3 * 3600000) this.save('visits', { ...v, deleted: 1 });
    }
    if (this.openVisits) this.openVisits.delete(wrongId);
    const col = kind === 'sface' ? 'sface' : 'descriptors';
    const isCode = (d) => Array.isArray(d) && d.length === 128 && d.every((n) => typeof n === 'number' && isFinite(n));
    if (isCode(learned) && Array.isArray(wrong[col])) {
      const keep = wrong[col].filter((d) => distance(d, learned) > 1e-4);
      if (keep.length && keep.length < wrong[col].length) this.save('customers', { ...wrong, [col]: keep });
    }
    let taught = false;
    if (rightId) {
      const right = this.customerOrThrow(rightId);
      if (isCode(code) && right.consent_at) {
        const have = Array.isArray(right[col]) ? right[col] : [];
        this.save('customers', { ...right, [col]: pruneDescriptors([...have, code], 12) });
        taught = true;
      }
      this.save('visits', { id: uid(), customer_id: rightId, at: Date.now(), camera: null, device_id: this.ctx.deviceId(), kind: 'came', seen_s: 0, ended_at: Date.now() });
    }
    this.audit('recognition.corrected', wrongId, { right: rightId || null });
    this.changed('customers'); this.changed('visits');
    return { taught };
  }

  // ---------- ledger ----------
  createSale(a) { return this._sale(a || {}, null); }
  /** A sale; with `replaces` (an earlier sale, from editSale) it takes that sale's place, number and date. */
  _sale({ customerId, items, paid, note, method: how, discount, overLimit, amount, amountName }, replaces) {
    const staff = this.session.require('sale.create');
    const method = how;
    this.requireWritable('sale');
    // a cash sale has no customer: the buyer pays the whole bill on the spot, nothing goes on an account
    const cash = customerId === CASH_SALE_ID;
    if (!cash) this.customerOrThrow(customerId);
    // snapshot each line against the catalogue: cost (for profit) and unit are frozen at sale time
    // a sale by amount only (the টাকা keypad): one line for the whole amount, with no product behind it —
    // it counts in every total, the khata and the cash book; stock is not touched; no cost, so no profit
    const amt = Math.round(Number(amount) || 0);
    if (amt > 0 && !(items || []).length) {
      if (!money.isValidPaisa(amt)) throw err('Amount is invalid', 'invalid');
      { const nm = str(amountName, 120); items = [{ name: (nm === 'টাকায় বিক্রি' ? '' : nm) || 'Sale by amount', qty: 1, price: amt, amountOnly: true }]; } // (b102: one stored name for the default; the screen shows it in its language)
    }
    // b133: an edited sale keeps the buying prices it was sold with (also "none"): only a product new to the bill takes today's
    const oldCost = new Map();
    if (replaces) for (const it of replaces.items || []) if (it.product_id) { if (!oldCost.has(it.product_id)) oldCost.set(it.product_id, []); oldCost.get(it.product_id).push(Math.max(0, Number(it.cost) || 0)); }
    const clean = (items || []).map((it) => {
      const name = str(it.name, 120);
      if (!name) return null;
      if (it.amountOnly) return { name, qty: 1, price: Number(it.price), product_id: '', amount: true };
      const pid = it.productId || productId(name);
      const p = this.db.getRow('products', pid);
      const was = oldCost.get(pid);
      const cost = was ? (was.length > 1 ? was.shift() : was[0]) : it.cost !== undefined && it.cost !== null ? Math.max(0, Number(it.cost) || 0) : (p && Number.isFinite(p.cost) ? p.cost : 0);
      const unit = str(it.unit || (p && p.unit) || '', 16);
      const line = { name, qty: Number(it.qty), price: Number(it.price), cost, product_id: pid };
      if (unit) line.unit = unit;
      // sold by taka (loose goods): the customer asked for ৳N worth; the line comes to exactly N and the
      // quantity is N ÷ price (stock goes down by that, to the nearest ml / g)
      const taka = Number(it.taka);
      if (taka > 0 && money.isValidPaisa(taka) && line.price > 0) {
        let q = Math.round((taka / line.price) * 1e6) / 1e6;
        if (Math.round(q * line.price) !== taka) q = taka / line.price;
        line.qty = q; line.taka = taka;
      }
      if (it.oneOff) Object.defineProperty(line, 'oneOff', { value: true }); // (not stored: the price was changed for this sale only)
      return line;
    }).filter(Boolean);
    const gross = money.sumItems(clean);
    const disc = Math.max(0, Math.min(gross, Number(discount) || 0));
    const net = gross - disc;
    const roundTo = Math.min(50000, Math.max(0, Number((this.getSettings().counter || {}).roundTo) || 0));
    // (b133: an edit that leaves the bill's sum as it was keeps its rounding too, whatever the setting is now)
    const total = replaces && net === (replaces.total || 0) - (replaces.roundoff || 0) ? replaces.total : roundTo > 0 ? Math.round(net / roundTo) * roundTo : net;
    const roundoff = total - net;
    if (!(total > 0)) throw err('The total is ৳0. Enter a price', 'zero_total'); // (b114: a ৳0 sale is never saved, whatever the path)
    // more money than the bill (no change in the drawer): the bill is paid in full, and the rest is
    // kept on the customer's account - it clears an old due first, and what is left is change the shop owes
    const given = cash ? total : Number(paid) || 0; // (a cash sale is always paid in full; change is handed back, not kept)
    // (b133: the extra this sale brought in already is not taken a second time when the sale is edited)
    const had = replaces && !cash ? this.saleExtras(replaces).reduce((a, x) => a + x.amount, 0) : 0;
    const extra = Number.isFinite(given) && given > total + had ? Math.round(given - total - had) : 0;
    if (extra > 0) this.session.require('payment.create');
    paid = given > total ? total : given;
    const entry = { id: uid(), customer_id: customerId, type: 'sale', items: clean, total, discount: disc, roundoff, paid: Number(paid) || 0, note: str(note, 300), method: method ? str(method, 30) : '', staff_id: staff.id, device_id: this.ctx.deviceId() };
    if (replaces) { entry.ref_id = replaces.id; entry.created_at = replaces.created_at; }
    const e = validateEntry(entry);
    if (e) throw err(e, 'invalid');
    // baki limit: the app warns before saving; the Owner may stop Helpers from going over it anyway
    if (!cash && !replaces && entry.total > entry.paid) {
      const lim = this.limitCheck(customerId, entry.total - entry.paid);
      if (lim.over > 0 && !overLimit) throw Object.assign(err('Over the baki limit', 'over_limit'), { limit: lim });
      if (lim.over > 0 && lim.blocked) throw err('Only the owner can give baki over the limit', 'forbidden');
    }
    this.db.tx(() => {
      if (replaces) { // the edited sale: voided as "#edited", its goods back on the shelf, then the new one
        const ve = { id: uid(), customer_id: replaces.customer_id, type: 'void', ref_id: replaces.id, note: '#edited', staff_id: staff.id, device_id: this.ctx.deviceId() };
        this.save('entries', ve);
        for (const it of replaces.items || []) if (it.product_id) this.stockMove(it.product_id, toQtyMilli(it.qty), 'reverse', ve.id);
      }
      this.save('entries', entry);
      for (const it of clean) { // learn the last-sold price without wiping managed cost/unit/barcode
        if (!it.product_id) continue; // (a sale by amount has no product)
        const ex = this.db.getRow('products', it.product_id);
        // (b133: an edit never writes a product that is there: the price on an old bill is not today's)
        if (!(replaces && ex)) this.save('products', { ...(ex || {}), id: it.product_id, ...(ex ? {} : namesOf(it.name)), price: it.oneOff && ex ? ex.price : it.price, active: ex && ex.active != null ? ex.active : 1 });
        this.stockMove(it.product_id, -toQtyMilli(it.qty), 'sale', entry.id); // goods leave stock
      }
      this.audit('sale.create', entry.id, { customerId, total, paid: entry.paid, discount: disc, roundoff });
      if (extra > 0) {
        const pay = { id: uid(), customer_id: customerId, type: 'payment', amount: extra, note: '#change', method: str(method, 30), ref_id: entry.id, staff_id: staff.id, device_id: this.ctx.deviceId(), ...(replaces ? { created_at: replaces.created_at } : {}) }; // (b133: ref_id = its sale; it goes when the sale goes)
        const pe = validateEntry(pay);
        if (pe) throw err(pe, 'invalid');
        this.save('entries', pay);
        this.audit('payment.create', pay.id, { customerId, amount: extra, change: true });
      }
    });
    this.changed('entries', 'products', 'stock_moves');
    if (cash) return { id: entry.id, total, roundoff, due: 0, extra: 0, changeOwed: 0 };
    this.markCame(customerId);
    if (entry.paid > 0) this.checkPromise(customerId);
    const balance = extra > 0 ? this.balanceOf(customerId) : 0;
    return { id: entry.id, total, roundoff, due: total - entry.paid, extra, changeOwed: balance < 0 ? -balance : 0 };
  }
  /** Cash sales (no customer), newest first, and what they add up to in [from, to). Cancelled ones are marked. */
  cashSales({ from, to, limit } = {}) {
    this.session.require('sale.create');
    const a = Number(from) || 0, b = Number(to) || Date.now() + 60000;
    const voided = new Set(this.db.all("SELECT ref_id FROM entries WHERE type = 'void' AND customer_id = ? AND deleted = 0", CASH_SALE_ID).map((r) => r.ref_id));
    const rows = this.db.all("SELECT * FROM entries WHERE customer_id = ? AND type = 'sale' AND deleted = 0 AND created_at >= ? AND created_at < ? ORDER BY created_at DESC LIMIT ?",
      CASH_SALE_ID, a, b, Math.min(500, Math.max(1, Number(limit) || 100))).map((e) => this.db.decode('entries', e));
    const staff = Object.fromEntries(this.db.all('SELECT id, name FROM staff').map((s) => [s.id, s.name]));
    const list = rows.map((e) => ({ id: e.id, at: e.created_at, total: e.total, method: e.method || '', note: e.note || '', staff: staff[e.staff_id] || '', voided: voided.has(e.id),
      items: (e.items || []).map((it) => ({ name: it.name, qty: it.qty, unit: it.unit || '' })) }));
    const good = list.filter((x) => !x.voided);
    return { list, count: good.length, total: good.reduce((s, x) => s + x.total, 0) };
  }
  balanceOf(customerId) {
    return this.db.get(`SELECT COALESCE(SUM(CASE type WHEN 'sale' THEN total - paid WHEN 'payment' THEN -amount WHEN 'adjust' THEN amount WHEN 'return' THEN -(amount - COALESCE(refunded, 0)) ELSE 0 END), 0) d
      FROM entries WHERE customer_id = ? AND deleted = 0 AND type != 'void' AND id NOT IN (SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL)`, customerId).d;
  }
  /** The shop handed back change it owed (all of it, or part). */
  /** The baki limit that applies to a customer (paisa; 0 = none): their own, else the shop's default. */
  limitOf(c) {
    if (c && Number(c.credit_limit) > 0) return Number(c.credit_limit);
    return Math.max(0, Number(this.getSettings().credit.defaultLimit) || 0);
  }
  /** Would `add` more baki take this customer over their limit? { owes, add, limit, after, over, blocked } */
  limitCheck(customerId, add) {
    const c = this.db.getRow('customers', customerId);
    const limit = this.limitOf(c), owes = this.balanceOf(customerId), after = owes + Math.max(0, Number(add) || 0);
    const over = limit > 0 ? Math.max(0, after - limit) : 0;
    const helper = this.session.staff && this.session.staff.role === 'cashier';
    const s = this.getSettings().credit;
    return { name: c ? c.name : '', owes, add: Math.max(0, Number(add) || 0), limit, after, over, blocked: over > 0 && helper && (s.helperBlock === true || s.helperBlock === 'true') };
  }
  checkLimit({ customerId, add }) { this.session.require('sale.create'); return this.limitCheck(customerId, add); }
  giveChange({ customerId, amount }) {
    const staff = this.session.require('payment.create');
    this.customerOrThrow(customerId);
    const owed = -this.balanceOf(customerId);
    if (!(owed > 0)) throw err('The shop does not owe this customer any change', 'invalid');
    const amt = amount == null || amount === '' ? owed : Math.round(Number(amount));
    if (!(amt > 0) || amt > owed) throw err('Enter an amount up to what the shop owes', 'invalid');
    const entry = { id: uid(), customer_id: customerId, type: 'adjust', amount: amt, note: '#change-back', staff_id: staff.id, device_id: this.ctx.deviceId() };
    const e = validateEntry(entry);
    if (e) throw err(e, 'invalid');
    this.db.tx(() => { this.save('entries', entry); this.audit('change.given', entry.id, { customerId, amount: amt }); });
    this.changed('entries');
    return { id: entry.id, left: owed - amt };
  }
  createReturn({ customerId, amount, refunded, note }) {
    const staff = this.session.require('entry.void'); // returns correct money, so manager+
    this.customerOrThrow(customerId);
    const entry = { id: uid(), customer_id: customerId, type: 'return', amount: Number(amount), refunded: Math.max(0, Number(refunded) || 0), note: str(note, 300), staff_id: staff.id, device_id: this.ctx.deviceId() };
    const e = validateEntry(entry);
    if (e) throw err(e, 'invalid');
    this.db.tx(() => { this.save('entries', entry); this.audit('return.create', entry.id, { customerId, amount: entry.amount, refunded: entry.refunded }); });
    this.changed('entries');
    return { id: entry.id };
  }

  // ---------- expenses / cash book ----------
  addExpense({ amount, category, note, method: how }) {
    const staff = this.session.require('payment.create');
    const amt = Number(amount);
    if (!money.isValidPaisa(amt) || amt <= 0) throw err('Enter an amount', 'invalid');
    const row = this.save('expenses', { id: uid(), amount: amt, category: str(category, 40), note: str(note, 300), method: method(how), at: Date.now(), staff_id: staff.id, device_id: this.ctx.deviceId() });
    this.audit('expense.add', row.id, { amount: amt, category });
    this.changed('expenses');
    return { id: row.id };
  }
  /** b129: ok = { via, approverId } from the owner's PIN / fingerprint check (backend.js ownerCheck) — without it nothing is deleted. */
  deleteExpense({ id }, ok) {
    this.session.require('entry.void');
    if (!ok || !ok.approverId) throw err('Wrong PIN', 'bad_pin');
    const r = this.db.getRow('expenses', id);
    if (!r || r.deleted) throw err('Not found', 'not_found');
    this.save('expenses', { ...r, deleted: 1 });
    this.audit('expense.delete', id, { amount: r.amount, category: r.category, via: ok.via === 'bio' ? 'bio' : 'pin', approver: (this.db.getRow('staff', ok.approverId) || {}).name || '' });
    this.changed('expenses');
    return { ok: true };
  }
  /** b130: an expense written wrong is corrected in place (who wrote it first stays) — the same approval as for deleting it. */
  editExpense({ id, amount, category, note, method: how, at }, ok) {
    this.session.require('entry.void');
    if (!ok || !ok.approverId) throw err('Wrong PIN', 'bad_pin');
    const r = this.db.getRow('expenses', id);
    if (!r || r.deleted) throw err('Not found', 'not_found');
    const amt = Number(amount);
    if (!money.isValidPaisa(amt) || amt <= 0) throw err('Enter an amount', 'invalid');
    const when = at == null ? r.at : Number(at);
    if (!Number.isFinite(when) || when <= 0) throw err('The date is invalid', 'invalid');
    if (when > Date.now()) throw err("The date can't be in the future", 'invalid');
    const n = { amount: amt, category: str(category, 40), note: str(note, 300), method: method(how), at: when };
    this.save('expenses', { ...r, ...n });
    const f = (x) => ({ amount: x.amount, category: x.category || '', method: x.method || 'cash', at: x.at });
    this.audit('expense.edit', id, { o: f(r), n: f(n), via: ok.via === 'bio' ? 'bio' : 'pin', approver: (this.db.getRow('staff', ok.approverId) || {}).name || '' });
    this.changed('expenses');
    return { ok: true };
  }
  listExpenses({ from, to }) {
    this.session.require('reports.view');
    from = Number(from) || 0; to = Number(to) || Date.now() + 1;
    const names = Object.fromEntries(this.db.all('SELECT id, name FROM staff').map((s) => [s.id, s.name]));
    return this.db.all('SELECT * FROM expenses WHERE deleted = 0 AND at >= ? AND at < ? ORDER BY at DESC', from, to)
      .map((e) => ({ id: e.id, amount: e.amount, category: e.category, note: e.note, method: e.method || 'cash', at: e.at, staff: names[e.staff_id] || '' }));
  }
  createPayment({ customerId, amount, note, method, entryId, trxId }) {
    const staff = this.session.require('payment.create');
    // b117: a bKash / Nagad / Rocket payment is written once: its TrxID on a live (not taken back) line → refused
    const trx = String(trxId || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
    if (trx) { const had = this.trxInfo({ trxId: trx }); if (had) throw Object.assign(err('dup_trx', 'invalid'), had); }
    // b073: "টাকা পেলাম" on one baki entry: the payment is for that entry (never more than is left on it)
    let target = null;
    if (entryId) {
      const row = this.db.getRow('entries', String(entryId));
      target = row && !row.deleted ? this.bakiStatusFor([row]).get(row.id) : null;
      if (!target || !(target.left > 0)) throw err('This baki is already paid', 'invalid');
      customerId = target.customerId;
      amount = Math.min(Number(amount), target.left);
    }
    this.customerOrThrow(customerId);
    const entry = { id: uid(), customer_id: customerId, type: 'payment', amount: Number(amount), note: str(note, 300), method: str(method, 30), staff_id: staff.id, device_id: this.ctx.deviceId() };
    if (target) entry.ref_id = target.debtId;
    if (trx) entry.trx_id = trx;
    const e = validateEntry(entry);
    if (e) throw err(e, 'invalid');
    this.db.tx(() => { this.save('entries', entry); this.audit('payment.create', entry.id, { customerId, amount: entry.amount, entryId: target ? target.debtId : undefined, trxId: trx || undefined }); this.markCame(customerId); this.checkPromise(customerId); });
    this.changed('entries');
    // part: something is still owed after it (on that entry; or, for a customer-level আদায়, on the khata)
    const part = target ? target.left - entry.amount > 0 : summarize(this.entriesOf(customerId)).due > 0;
    return { id: entry.id, amount: entry.amount, left: target ? target.left - entry.amount : null, part };
  }
  /** b117: the live payment that already has this TrxID → { entryId, customerId, customerName, amount, at } | null. */
  trxInfo({ trxId } = {}) {
    this.session.require('payment.create');
    const trx = String(trxId || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!trx) return null;
    const r = this.db.get(`SELECT e.id, e.customer_id, e.amount, e.created_at, c.name FROM entries e LEFT JOIN customers c ON c.id = e.customer_id
      WHERE e.trx_id = ? AND e.deleted = 0 AND NOT EXISTS (SELECT 1 FROM entries v WHERE v.type = 'void' AND v.ref_id = e.id AND v.deleted = 0) LIMIT 1`, trx);
    return r ? { entryId: r.id, customerId: r.customer_id, customerName: r.name || '', amount: r.amount, at: r.created_at } : null;
  }
  /**
   * b117: another number a customer pays from (their bKash may be a family member's): kept in phones2, at most 3,
   * never the shop's own numbers nor their main phone again.
   */
  addCustomerPhone({ customerId, phone } = {}) {
    this.session.require('payment.create');
    const c = this.customerOrThrow(customerId);
    const n = normalizeBD(phone); if (!n) throw err('Phone number is invalid', 'invalid');
    const num = '0' + n.replace(/^880/, '');
    const pay = (this.getSettings().pay) || {};
    const own = ['bkash', 'nagad', 'rocket'].map((k) => normalizeBD(String(pay[k] || '').slice(0, 11))).filter(Boolean);
    if (own.includes(n)) throw err("That is the shop's own number", 'invalid');
    const list = String(c.phones2 || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (normalizeBD(c.phone) === n || list.some((x) => normalizeBD(x) === n)) return { phones2: list.join(','), added: false };
    if (list.length >= 3) list.shift(); // (the oldest of three goes)
    list.push(num);
    this.db.tx(() => { this.save('customers', { ...c, phones2: list.join(',') }); this.audit('customer.phone2', c.id, { name: c.name, phone: num }); });
    this.changed('customers');
    return { phones2: list.join(','), added: true };
  }
  /** b073: ফেরত নিন right after a payment: it is taken back completely (a void the lists and totals skip). */
  undoPayment({ id }) {
    const staff = this.session.require('payment.create');
    const p = this.db.getRow('entries', String(id || ''));
    if (!p || p.deleted || p.type !== 'payment') throw err('Entry not found', 'not_found');
    if (this.db.get("SELECT 1 FROM entries WHERE type = 'void' AND ref_id = ? AND deleted = 0", p.id)) throw err('Already cancelled', 'invalid');
    if (Date.now() - p.created_at > 10 * 60000 || (p.staff_id !== staff.id && staff.role !== 'owner')) throw err('This can no longer be undone', 'invalid');
    const v = { id: uid(), customer_id: p.customer_id, type: 'void', ref_id: p.id, note: UNDO, staff_id: staff.id, device_id: this.ctx.deviceId() };
    this.db.tx(() => { this.save('entries', v); this.audit('payment.undo', p.id, { customerId: p.customer_id, amount: p.amount }); });
    this.changed('entries');
    return { ok: true };
  }
  /**
   * b073: the status of these baki entries and payments, from allocateBaki (one calculation everywhere).
   * A nameless baki moved onto a khata reads the balance it moved as. → Map(entryId → {orig, left,
   * collected, lastAt, debtId, customerId} for baki; {applies:[{saleId, amount}]} for a payment)
   */
  bakiStatusFor(rows) {
    const moved = this.mergeMap();
    const allocs = new Map();
    const alloc = (cid) => {
      if (!allocs.has(cid)) allocs.set(cid, allocateBaki(this.db.all('SELECT id, type, total, paid, amount, refunded, ref_id, note, created_at, deleted FROM entries WHERE customer_id = ? AND deleted = 0', cid)));
      return allocs.get(cid);
    };
    const view = (d, orig, cid) => { const last = d.pays.length ? d.pays[d.pays.length - 1].at : null; const left = Math.min(orig, d.left); return { orig, left, collected: orig - left, lastAt: last, debtId: d.id, customerId: cid }; };
    const out = new Map();
    for (const e of rows) {
      if (!e || e.customer_id === CASH_SALE_ID || out.has(e.id)) continue;
      if (e.type === 'sale' || e.type === 'adjust') {
        const own = alloc(e.customer_id).debts.get(e.id);
        if (!own) continue;
        const to = moved.get(e.customer_id);
        if (to) {
          const adj = this.db.get("SELECT id FROM entries WHERE customer_id = ? AND type = 'adjust' AND ref_id = ? AND deleted = 0 ORDER BY created_at DESC LIMIT 1", to, e.customer_id);
          const d = adj && alloc(to).debts.get(adj.id);
          if (d) out.set(e.id, view(d, own.orig, to));
          continue;
        }
        out.set(e.id, view(own, own.orig, e.customer_id));
      } else if (e.type === 'payment') {
        const a = alloc(e.customer_id).applies.get(e.id);
        if (a) out.set(e.id, { applies: a });
      }
    }
    return out;
  }
  /** b073: every nameless baki's status (for the খাতা box: remaining, collected, paid off). */
  quickStatus() {
    this.session.require('customer.view');
    const moved = this.mergeMap();
    const ids = this.db.all('SELECT id FROM customers WHERE deleted = 0 AND quick = 1').map((r) => r.id).filter((id) => !moved.has(id));
    const out = {};
    for (const id of ids) {
      const a = allocateBaki(this.db.all('SELECT id, type, total, paid, amount, refunded, ref_id, note, created_at, deleted FROM entries WHERE customer_id = ? AND deleted = 0', id));
      let orig = 0, left = 0, lastAt = null, open = null;
      for (const d of a.debts.values()) { orig += d.orig; left += d.left; if (!open && d.left > 0) open = d; for (const p of d.pays) if (!lastAt || p.at > lastAt) lastAt = p.at; }
      const l = Math.max(0, left - a.advance);
      // entryId / entryLeft: the (oldest) entry still open — what "টাকা পেলাম" on this row pays
      if (orig > 0) out[id] = { orig, left: l, collected: orig - l, lastAt, entryId: open ? open.id : null, entryLeft: open ? Math.min(open.left, l) : 0 };
    }
    return out;
  }
  adjustDue({ customerId, amount, note }) {
    const staff = this.session.require('due.adjust');
    this.customerOrThrow(customerId);
    if (!str(note, 300)) throw err('Please give a reason for the adjustment', 'invalid');
    const entry = { id: uid(), customer_id: customerId, type: 'adjust', amount: Number(amount), note: str(note, 300), staff_id: staff.id, device_id: this.ctx.deviceId() };
    const e = validateEntry(entry);
    if (e) throw err(e, 'invalid');
    this.db.tx(() => { this.save('entries', entry); this.audit('due.adjust', entry.id, { customerId, amount: entry.amount, note }); });
    this.changed('entries');
    return { id: entry.id };
  }
  voidEntry({ entryId, reason }, opt = {}) { // (opt: b091's "লাইন কাটুন", after the owner's PIN / fingerprint)
    const staff = this.session.require(opt.approved ? 'customer.view' : 'entry.void');
    const target = this.db.getRow('entries', entryId);
    if (!target || target.deleted) throw err('Entry not found', 'not_found');
    if (target.type === 'void') throw err('This entry cannot be cancelled', 'invalid');
    if (this.db.get("SELECT 1 FROM entries WHERE type = 'void' AND ref_id = ? AND deleted = 0", entryId)) throw err('Already cancelled', 'invalid');
    if (!str(reason, 300)) throw err('Please give a reason', 'invalid');
    if (this.mergeMap().has(target.customer_id)) throw err("This quick baki is now on a customer's khata", 'invalid');
    const entry = { id: uid(), customer_id: target.customer_id, type: 'void', ref_id: entryId, note: str(reason, 300), staff_id: staff.id, device_id: this.ctx.deviceId() };
    if (opt.method) entry.method = str(opt.method, 30);
    // b081: undoing / cancelling a baki that carries a voice note deletes the voice with it
    const vo = (this.voiceMap ? this.voiceMap() : new Map()).get(entryId);
    const items = (e) => (typeof e.items === 'string' ? JSON.parse(e.items || '[]') : e.items) || [];
    this.db.tx(() => {
      // a sale's returns go with it (their goods are counted back out first)
      if (target.type === 'sale') {
        for (const r of this.db.all("SELECT * FROM entries r WHERE r.type = 'return' AND r.ref_id = ? AND r.deleted = 0 AND NOT EXISTS (SELECT 1 FROM entries v WHERE v.type = 'void' AND v.ref_id = r.id AND v.deleted = 0)", entryId)) {
          const rv = { id: uid(), customer_id: r.customer_id, type: 'void', ref_id: r.id, note: str(reason, 300), staff_id: staff.id, device_id: this.ctx.deviceId() };
          this.save('entries', rv);
          for (const it of items(r)) if (it.product_id) this.stockMove(it.product_id, -toQtyMilli(it.qty), 'reverse', rv.id);
        }
      }
      this.save('entries', entry);
      if (target.type === 'sale') for (const it of target.items || []) { // cancelling a sale puts the goods back
        if (it.product_id) this.stockMove(it.product_id, toQtyMilli(it.qty), 'reverse', entry.id);
      }
      // b133: the extra money that came with the sale goes with it (what was handed back already is not taken twice)
      if (target.type === 'sale') for (const x of this.extrasPlan([target])) {
        if (x.rest >= x.row.amount) continue;
        this.save('entries', { id: uid(), customer_id: x.row.customer_id, type: 'void', ref_id: x.row.id, note: str(reason, 300), ...(entry.method ? { method: entry.method } : {}), staff_id: staff.id, device_id: this.ctx.deviceId() });
        if (x.rest > 0) this.keepRest(x);
      }
      if (target.type === 'return') for (const it of target.items || []) { // cancelling a return takes them out again
        if (it.product_id) this.stockMove(it.product_id, -toQtyMilli(it.qty), 'reverse', entry.id);
      }
      if (opt.audit) this.audit(opt.audit[0], entryId, opt.audit[1]); else this.audit('entry.void', entryId, { reason, type: target.type });
      if (vo) { const vc = this.db.getRow('customers', vo.vid); if (vc) this.save('customers', { ...vc, voice: null, voice_ms: null }); }
    });
    this.changed('entries', 'stock_moves', ...(vo ? ['customers'] : []));
    return { id: entry.id };
  }
  getEntry({ id }) {
    this.session.require('receipt.print');
    const e = this.db.getRow('entries', id);
    if (!e) throw err('Entry not found', 'not_found');
    if (e.customer_id === CASH_SALE_ID) { // no customer, no account: a plain receipt
      const st = e.staff_id ? this.db.getRow('staff', e.staff_id) : null;
      return { entry: e, customer: null, cash: true, staff: st ? st.name : '', dueAfter: 0, dueNow: 0, voided: !!this.db.get("SELECT 1 FROM entries WHERE type='void' AND ref_id = ? AND deleted = 0", id) };
    }
    const c = this.db.getRow('customers', e.customer_id);
    const staff = e.staff_id ? this.db.getRow('staff', e.staff_id) : null;
    const after = summarize(this.entriesOf(e.customer_id).filter((x) => x.created_at <= e.created_at || x.type === 'void')).due;
    return { entry: e, customer: c ? { id: c.id, name: c.name, phone: c.phone } : null, staff: staff ? staff.name : '', dueAfter: after, dueNow: summarize(this.entriesOf(e.customer_id)).due, voided: !!this.db.get("SELECT 1 FROM entries WHERE type='void' AND ref_id = ? AND deleted = 0", id) };
  }
  products() { // price hints for the sale box (any logged-in user)
    this.session.require('customer.view');
    return this.db.all('SELECT name, price FROM products WHERE deleted = 0 ORDER BY name');
  }
  /** Products saved before there were two name fields: the name goes to the field of its script (once). */
  migrateProductNames() {
    if (this._namesDone) return; this._namesDone = true;
    const rows = this.db.all("SELECT id, name FROM products WHERE (name_en IS NULL OR name_en = '') AND (name_bn IS NULL OR name_bn = '')");
    if (!rows.length) return;
    this.db.tx(() => { for (const r of rows) { const n = namesOf(r.name); this.db.run('UPDATE products SET name_en = ?, name_bn = ? WHERE id = ?', n.name_en, n.name_bn, r.id); } });
  }
  listProducts({ includeArchived } = {}) {
    this.session.require('customer.view');
    this.migrateProductNames();
    const where = includeArchived ? '' : ' AND (active IS NULL OR active = 1)';
    return this.db.all(`SELECT id, name, name_en, name_bn, price, cost, unit, barcode, category, active, reorder, expiry, COALESCE(loose, 0) AS loose, supplier_id, pack, ordered_at,
      CASE WHEN looks IS NULL OR looks = '' OR looks = '[]' THEN 0 ELSE LENGTH(looks) - LENGTH(REPLACE(looks, ',', '')) + 1 END AS lk,
      CASE WHEN photo IS NOT NULL AND photo != '' THEN updated_at ELSE 0 END AS pv FROM products WHERE deleted = 0${where} ORDER BY category, name`);
  }
  /**
   * What the Sell sheet needs beside the product list: the shop's most-sold products of the last `days`
   * days (ids, most sold first), and the stock of products whose stock is kept (bought in or counted at
   * least once; a product only ever sold has no stock to show).
   */
  sellPicks({ days = 30, limit = 6 } = {}) {
    this.session.require('customer.view');
    const since = Date.now() - Math.max(1, Math.min(365, Number(days) || 30)) * 86400000;
    const voided = new Set(this.db.all("SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL").map((r) => r.ref_id));
    const sold = new Map();
    for (const r of this.db.all("SELECT id, items FROM entries WHERE type = 'sale' AND deleted = 0 AND created_at >= ?", since)) {
      if (voided.has(r.id)) continue;
      let items; try { items = typeof r.items === 'string' ? JSON.parse(r.items) : r.items; } catch (e) { continue; }
      for (const it of Array.isArray(items) ? items : []) {
        if (!it || !it.product_id) continue;
        const q = Number(it.qty); if (!(q > 0)) continue;
        const k = sold.get(it.product_id) || { q: 0, n: 0 }; k.q += q; k.n += 1; sold.set(it.product_id, k);
      }
    }
    const live = new Set(this.db.all('SELECT id FROM products WHERE deleted = 0 AND (active IS NULL OR active = 1)').map((r) => r.id));
    const top = [...sold.entries()].filter(([id]) => live.has(id)).sort((a, b) => b[1].n - a[1].n || b[1].q - a[1].q).slice(0, Math.max(1, Math.min(24, Number(limit) || 6))).map(([id]) => id);
    const stock = {};
    for (const r of this.db.all("SELECT product_id, SUM(qty) m FROM stock_moves WHERE deleted = 0 AND product_id IN (SELECT DISTINCT product_id FROM stock_moves WHERE deleted = 0 AND kind IN ('purchase', 'adjust')) GROUP BY product_id")) stock[r.product_id] = fromQtyMilli(r.m);
    return { top, stock };
  }
  /** Product pictures, fetched apart from the list (they are big). */
  productPhotos({ ids }) {
    this.session.require('customer.view');
    const out = {};
    for (const id of (ids || []).slice(0, 300)) {
      const r = this.db.get('SELECT photo, updated_at FROM products WHERE id = ? AND deleted = 0', String(id));
      if (r && r.photo) out[id] = { photo: r.photo, v: r.updated_at };
    }
    return out;
  }
  /**
   * What the product camera remembers: [{ id, looks: [look, …] }] of the products that were shown to it
   * (all of them, or only `ids`). Looks never leave the device.
   */
  productLooks({ ids } = {}) {
    this.session.require('customer.view');
    const rows = this.db.all("SELECT id, looks FROM products WHERE deleted = 0 AND looks IS NOT NULL AND looks != '' AND looks != '[]'");
    const only = Array.isArray(ids) ? new Set(ids.map(String)) : null;
    return rows.filter((r) => !only || only.has(r.id)).map((r) => ({ id: r.id, looks: parseLooks(r.looks) })).filter((r) => r.looks.length);
  }
  /** The camera was told "this is that product" on a bill: remember the look (anyone who can sell). */
  learnProductLook({ id, look }) {
    this.session.require('sale.create');
    const p = this.db.getRow('products', String(id || ''));
    if (!p || p.deleted) throw err('Product not found', 'not_found');
    if (!isLook(look)) throw err('Bad look', 'invalid');
    const before = parseLooks(p.looks), after = addLook(before, look);
    if (after.length !== before.length || after.some((x, i) => x !== before[i])) {
      this.save('products', { ...p, looks: JSON.stringify(after) });
      this.changed('products');
    }
    return { id: p.id, looks: after.length };
  }
  findByBarcode({ code }) {
    this.session.require('customer.view');
    const bc = str(code, 40);
    if (!bc) return null;
    const r = this.db.get('SELECT id, name, price, cost, unit, barcode, category, active FROM products WHERE barcode = ? AND deleted = 0 LIMIT 1', bc);
    if (r) return r;
    // the same code read with/without leading zeros (UPC-A 12 digits vs EAN-13 "0..." from some scanners)
    const bare = bc.replace(/^0+/, '');
    if (!bare) return null;
    return this.db.get("SELECT id, name, price, cost, unit, barcode, category, active FROM products WHERE ltrim(barcode, '0') = ? AND barcode <> '' AND deleted = 0 LIMIT 1", bare) || null;
  }
  saveProduct({ id, name, nameEn, nameBn, price, cost, unit, barcode, category, active, reorder, expiry, photo, looks, loose, supplierId, pack, takeBarcode }) {
    this.session.require('product.manage');
    // two names (English, Bangla): at least one. A single `name` goes to the field of its script.
    const both = nameEn !== undefined || nameBn !== undefined;
    let names;
    if (both) { const en = str(nameEn, 120), bn = str(nameBn, 120); names = { name: en || bn, name_en: en, name_bn: bn }; }
    else names = namesOf(name);
    name = names.name;
    if (!name) throw err('Name is required', 'invalid');
    const pid = id || productId(name);
    const bc = str(barcode, 40);
    let moveFrom = null;
    if (bc) {
      const clash = this.db.get('SELECT id FROM products WHERE barcode = ? AND deleted = 0 AND id != ?', bc, pid);
      // b115: "Already used by X. Use it here anyway?" → the barcode moves here (one code, one product — Sell finds one)
      if (clash && !takeBarcode) throw err('That barcode is already used by another product', 'invalid');
      if (clash) moveFrom = clash.id;
    }
    const old = this.db.getRow('products', pid);
    // adding a product again after it was deleted (same name = same id): a fresh product, not the old one
    const revive = !!(old && old.deleted && !id);
    const ex = revive ? null : old;
    const row = {
      ...(ex || {}), id: pid, ...(both || !ex ? names : legacyNames(names, ex)), ...(revive ? { deleted: 0, created_at: old.created_at } : {}),
      price: price !== undefined ? Math.max(0, Number(price) || 0) : (ex ? ex.price : 0),
      cost: cost !== undefined ? Math.max(0, Number(cost) || 0) : (ex ? ex.cost : 0),
      unit: unit !== undefined ? str(unit, 16) : (ex ? ex.unit : ''),
      barcode: barcode !== undefined ? bc : (ex ? ex.barcode : ''),
      category: category !== undefined ? str(category, 40) : (ex ? ex.category : ''),
      active: active !== undefined ? (active ? 1 : 0) : (ex && ex.active != null ? ex.active : 1),
      reorder: reorder !== undefined ? Math.max(0, toQtyMilli(reorder)) : (ex ? ex.reorder : 0), // stored in milli-units
      expiry: expiry !== undefined ? (expiry ? Number(expiry) : 0) : (ex ? ex.expiry : 0),
      loose: loose !== undefined ? (loose ? 1 : 0) : (ex ? ex.loose || 0 : 0),
      supplier_id: supplierId !== undefined ? str(supplierId, 64) : (ex ? ex.supplier_id || '' : ''),
      pack: pack !== undefined ? Math.max(0, toQtyMilli(pack)) : (ex ? ex.pack || 0 : 0),
      photo: photo !== undefined ? (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(photo || '')) && String(photo).length <= 200000 ? String(photo) : null) : (ex ? ex.photo || null : null),
      // the product camera's looks: a new list replaces the old one ([] = forget)
      looks: looks !== undefined ? (parseLooks(looks).length ? JSON.stringify(parseLooks(looks)) : null) : (ex ? ex.looks || null : null),
    };
    const doSave = () => {
      if (moveFrom) { const o = this.db.getRow('products', moveFrom); if (o) { this.save('products', { ...o, barcode: '' }); this.audit('product.save', o.id, { name: o.name, barcodeMovedTo: row.name }); } }
      this.save('products', row);
      this.audit('product.save', pid, { name: row.name });
    };
    if (moveFrom) this.db.tx(doSave); else doSave();
    if (row.barcode) this.rememberBarcode(row.barcode, row);
    this.changed('products');
    return { id: pid };
  }
  /** Is this name (either language, any case) or barcode already one of the shop's products? → that product, else null. */
  findDuplicate({ names, barcode } = {}) {
    this.session.require('customer.view');
    // same name typed another way (য় as one letter or two, ZWJ/ZWNJ, case, spaces) is the same product
    const want = new Set((Array.isArray(names) ? names : [names]).map((n) => TM.sameKey(str(n, 120))).filter(Boolean));
    const bc = str(barcode, 40), bare = bc.replace(/^0+/, '');
    for (const p of this.db.all("SELECT id, name, name_en, name_bn, price, unit, barcode FROM products WHERE deleted = 0")) {
      if ([p.name, p.name_en, p.name_bn].some((n) => n && want.has(TM.sameKey(n)))) return p;
      if (bc && p.barcode && (p.barcode === bc || (bare && p.barcode.replace(/^0+/, '') === bare))) return p;
    }
    return null;
  }
  /**
   * Many products in one go (the starter list, a scan session): each needs a name and a price; the rest is
   * optional. Products that already exist (same name or barcode) are skipped, never doubled.
   */
  addProducts({ items } = {}) {
    this.session.require('product.manage');
    const added = [], skipped = [];
    this.db.tx(() => {
      for (const it of (Array.isArray(items) ? items : []).slice(0, 500)) {
        const en = str(it.nameEn, 120), bn = str(it.nameBn, 120), price = Math.round(Number(it.price) || 0);
        if (!(en || bn) || !(price > 0)) { skipped.push({ name: en || bn, why: 'invalid' }); continue; }
        const dup = this.findDuplicate({ names: [en, bn], barcode: it.barcode });
        if (dup) { skipped.push({ name: en || bn, why: 'exists', id: dup.id }); continue; }
        const r = this.saveProduct({ nameEn: en, nameBn: bn, price, unit: it.unit, category: it.category, barcode: it.barcode, loose: it.loose, photo: it.photo });
        added.push(r.id);
      }
    });
    return { added, skipped };
  }
  // ---------- "Needs name": packs scanned with an unknown barcode, kept on this phone until named ----------
  needsList() { this.session.require('customer.view'); return this.db.kvGet('needs_name', []) || []; }
  needsAdd({ barcode, photo, nameEn, nameBn, unit, category }) {
    this.session.require('product.manage');
    const list = this.db.kvGet('needs_name', []) || [];
    const bc = str(barcode, 40);
    if (bc && list.some((x) => x.barcode === bc)) return { id: list.find((x) => x.barcode === bc).id, dup: true };
    const ph = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(photo || '')) && String(photo).length <= 200000 ? String(photo) : '';
    const row = { id: uid(), barcode: bc, photo: ph, nameEn: str(nameEn, 120), nameBn: str(nameBn, 120), unit: str(unit, 16), category: str(category, 40), at: Date.now() };
    list.push(row); this.db.kvSet('needs_name', list.slice(-200));
    this.changed('products');
    return { id: row.id };
  }
  needsRemove({ id }) {
    this.session.require('product.manage');
    this.db.kvSet('needs_name', (this.db.kvGet('needs_name', []) || []).filter((x) => x.id !== id));
    this.changed('products');
    return { ok: true };
  }
  /** Every barcode the shop saves: its name / unit / category, so a scan of the same pack fills them at once. */
  rememberBarcode(code, p) {
    const key = String(code || '').trim(); if (!key || key.length > 40) return;
    const cur = this.db.getRow('settings', 'barcode_memory'), mem = { ...((cur && cur.value) || {}) };
    mem[key] = { name: str(p.name, 120), name_en: str(p.name_en || '', 120), name_bn: str(p.name_bn || '', 120), unit: str(p.unit || '', 20), price: Number(p.price) || 0, category: str(p.category || '', 60), at: Date.now() };
    const keys = Object.keys(mem);
    if (keys.length > 3000) keys.sort((a, b) => (mem[a].at || 0) - (mem[b].at || 0)).slice(0, keys.length - 3000).forEach((k) => delete mem[k]);
    this.save('settings', { id: 'barcode_memory', created_at: cur ? cur.created_at : Date.now(), value: mem });
  }
  /**
   * A scanned code: is it one of this shop's products already (don't add it twice), or a pack the shop
   * saved before (fill its name / unit / category)? Leading zeros don't matter (UPC-A read as EAN-13).
   */
  barcodeInfo({ code }) {
    this.session.require('customer.view');
    const c = String(code || '').trim(); if (!c) return { product: null, memory: null };
    const bare = c.replace(/^0+/, '') || c;
    const same = (b) => b && (b === c || (b.replace(/^0+/, '') || b) === bare);
    const rows = this.db.all("SELECT id, name, name_en, name_bn, price, unit, category, barcode, deleted, active FROM products WHERE barcode IS NOT NULL AND barcode != ''").filter((r) => same(r.barcode));
    const live = rows.find((r) => !r.deleted);
    if (live) return { product: { id: live.id, name: live.name, name_en: live.name_en || '', name_bn: live.name_bn || '', price: live.price, unit: live.unit || '', category: live.category || '', barcode: live.barcode }, memory: null };
    const cur = this.db.getRow('settings', 'barcode_memory'), mem = (cur && cur.value) || {};
    const k = Object.keys(mem).find((x) => same(x));
    if (k) { const x = mem[k], n = x.name_en || x.name_bn ? { name_en: x.name_en || '', name_bn: x.name_bn || '' } : namesOf(x.name || ''); return { product: null, memory: { name: x.name || n.name_en || n.name_bn, name_en: n.name_en, name_bn: n.name_bn, unit: x.unit || '', price: x.price || 0, category: x.category || '' } }; }
    const gone = rows[0]; // a deleted product still remembers what it was
    return { product: null, memory: gone ? { name: gone.name, name_en: gone.name_en || namesOf(gone.name).name_en, name_bn: gone.name_bn || namesOf(gone.name).name_bn, unit: gone.unit || '', price: gone.price || 0, category: gone.category || '' } : null };
  }
  archiveProduct({ id, active }) {
    this.session.require('product.manage');
    const p = this.db.getRow('products', id);
    if (!p) throw err('Product not found', 'not_found');
    this.save('products', { ...p, active: active ? 1 : 0 });
    this.audit('product.archive', id, { active: active ? 1 : 0 });
    this.changed('products');
    return { id };
  }
  deleteProduct({ id }) {
    this.session.require('product.manage');
    const p = this.db.getRow('products', id);
    if (!p || p.deleted) throw err('Product not found', 'not_found');
    this.save('products', { ...p, deleted: 1 });
    this.audit('product.delete', id, { name: p.name });
    this.changed('products');
    return { id };
  }

  // ---------- stock ----------
  stockMove(productId, qtyMilli, kind, refId) { // internal; always inside a tx
    if (!productId || !qtyMilli) return;
    this.save('stock_moves', { id: uid(), product_id: productId, qty: qtyMilli, kind, ref_id: refId || '', at: Date.now(), staff_id: this.session.staff ? this.session.staff.id : '', device_id: this.ctx.deviceId() });
  }
  /** b102: stock is "kept" for a product once it has a count of its own — an opening, a purchase or a correction.
   *  Sales alone (a product never counted) give no stock number: not "-৮৫ কেজি আছে", not in the order list. */
  keptStockSql() { return "SELECT DISTINCT product_id FROM stock_moves WHERE deleted = 0 AND kind IN ('purchase', 'adjust', 'opening')"; }
  stockLevels() { // { product_id: qty } for products whose stock is kept
    this.session.require('customer.view');
    const out = {};
    for (const r of this.db.all(`SELECT product_id, SUM(qty) m FROM stock_moves WHERE deleted = 0 AND product_id IN (${this.keptStockSql()}) GROUP BY product_id`)) out[r.product_id] = fromQtyMilli(r.m);
    return out;
  }
  adjustStock({ productId, qty, note }) { // set/correct the on-hand count; qty is the NEW level
    this.session.require('product.manage');
    const p = this.db.getRow('products', productId);
    if (!p || p.deleted) throw err('Product not found', 'not_found');
    const cur = this.db.get('SELECT SUM(qty) m FROM stock_moves WHERE product_id = ? AND deleted = 0', productId);
    const delta = toQtyMilli(qty) - (cur && cur.m ? cur.m : 0);
    if (!delta) return { id: productId };
    this.db.tx(() => { this.stockMove(productId, delta, 'adjust', ''); this.audit('stock.adjust', productId, { to: qty, note: str(note, 120) }); });
    this.changed('stock_moves');
    return { id: productId };
  }
  stockReport() {
    this.session.require('reports.view');
    const levels = this.stockLevels();
    const prods = this.db.all('SELECT id, name, unit, cost, price, reorder, expiry, category, active FROM products WHERE deleted = 0 ORDER BY name');
    const now = Date.now(), SOON = 30 * 86400e3;
    const rows = prods.map((p) => ({ ...p, stock: levels[p.id] || 0, reorderQty: fromQtyMilli(p.reorder || 0) }));
    const stockValue = rows.reduce((s, p) => s + Math.round(Math.max(0, p.stock) * (p.cost || 0)), 0);
    return {
      stockValue,
      lowStock: rows.filter((p) => p.active !== 0 && p.reorder > 0 && toQtyMilli(p.stock) <= p.reorder).sort((a, b) => a.stock - b.stock),
      expiringSoon: rows.filter((p) => p.expiry && p.expiry <= now + SOON && p.stock > 0).sort((a, b) => a.expiry - b.expiry),
      items: rows.filter((p) => p.active !== 0).sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  // ---------- suppliers & purchasing ----------
  supplierOrThrow(id) { const s = this.db.getRow('suppliers', id); if (!s || s.deleted) throw err('Supplier not found', 'not_found'); return s; }
  purchasesOf(id) { return this.db.all('SELECT * FROM purchases WHERE supplier_id = ? AND deleted = 0', id).map((e) => this.db.decode('purchases', e)); }
  listSuppliers() {
    this.session.require('customer.view');
    const sup = this.db.all("SELECT id, name, phone, notes, visit, active, created_at FROM suppliers WHERE deleted = 0 ORDER BY name");
    const byId = new Map();
    for (const r of this.db.all('SELECT * FROM purchases WHERE deleted = 0').map((e) => this.db.decode('purchases', e))) { const l = byId.get(r.supplier_id) || []; l.push(r); byId.set(r.supplier_id, l); }
    return sup.map((s) => { const rows = byId.get(s.id) || []; const sum = summarizePurchases(rows); return { ...s, owed: sum.owed, last_tx: rows.reduce((m, r) => Math.max(m, r.created_at), 0) || null, next_due: nextDue(rows, sum) }; });
  }
  /** What the shop owes all its suppliers together (dena). */
  totalDena() {
    // Home and Close the day ask often: reuse the last total while purchases and suppliers are unchanged
    this.session.require('customer.view');
    const f = this.db.get("SELECT (SELECT COUNT(*) || ':' || COALESCE(MAX(updated_at), 0) FROM purchases) || '|' || (SELECT COUNT(*) || ':' || COALESCE(MAX(updated_at), 0) FROM suppliers) AS k").k;
    if (this._dena && this._dena.k === f) return this._dena.v;
    const v = this.listSuppliers().reduce((t, s) => t + Math.max(0, s.owed), 0);
    this._dena = { k: f, v };
    return v;
  }
  getSupplier({ id }) {
    this.session.require('customer.view');
    const s = this.supplierOrThrow(id);
    const rows = this.purchasesOf(id).sort((a, b) => b.created_at - a.created_at);
    const sum = summarizePurchases(rows);
    return { supplier: s, ...sum, voided: [...sum.voided], nextDue: nextDue(rows, sum), ledger: rows };
  }
  saveSupplier({ id, name, phone, notes, visit, active }) {
    this.session.require('product.manage');
    name = str(name, 120);
    if (!name) throw err('Name is required', 'invalid');
    const ex = id ? this.db.getRow('suppliers', id) : null;
    const row = { ...(ex || {}), id: id || uid(), name, phone: str(phone, 30), notes: notes !== undefined ? str(notes, 500) : (ex ? ex.notes || '' : ''), visit: visit !== undefined ? str(visit, 120) : (ex ? ex.visit || '' : ''), active: active !== undefined ? (active ? 1 : 0) : (ex && ex.active != null ? ex.active : 1) };
    this.save('suppliers', row);
    this.audit('supplier.save', row.id, { name });
    this.changed('suppliers');
    return { id: row.id };
  }
  deleteSupplier({ id }) {
    this.session.require('product.manage');
    const s = this.supplierOrThrow(id);
    this.save('suppliers', { ...s, deleted: 1 });
    this.audit('supplier.delete', id, { name: s.name });
    this.changed('suppliers');
    return { id };
  }
  /**
   * Buy on credit (stock in from a supplier): each item's qty goes into stock, each product's cost price
   * becomes this buying price, and what was not paid now is added to what the shop owes the supplier.
   */
  createPurchase({ supplierId, items, paid, note, method: how, dueAt, replaces }) {
    const staff = this.session.require('purchase.create');
    this.requireWritable('purchase');
    this.supplierOrThrow(supplierId);
    const clean = (items || []).map((it) => {
      const name = str(it.name, 120); if (!name) return null;
      const pid = it.productId || productId(name);
      const line = { name, qty: Number(it.qty), cost: Number(it.cost), product_id: pid };
      const unit = str(it.unit, 16); if (unit) line.unit = unit;
      if (it.expiry) line.expiry = Number(it.expiry);
      return line;
    }).filter(Boolean);
    const total = clean.reduce((s, it) => s + Math.round(it.qty * it.cost), 0);
    const due = Number(dueAt) > 0 ? Math.round(Number(dueAt)) : null;
    const entry = { id: uid(), supplier_id: supplierId, type: 'purchase', items: clean, total, paid: Number(paid) || 0, note: str(note, 300), method: method(how), due_at: due, staff_id: staff.id, device_id: this.ctx.deviceId() };
    const e = validatePurchase(entry);
    if (e) throw err(e, 'invalid');
    // b133: an edited purchase keeps its own date and time (the drawer of its day)
    const old = replaces ? this.db.getRow('purchases', replaces) : null;
    if (old) entry.created_at = old.created_at;
    this.db.tx(() => {
      // b133: each line remembers the buying price the product had before it (was), for when the purchase is cancelled
      for (const it of clean) {
        const o = old && (old.items || []).find((x) => x.product_id === it.product_id), p = o ? null : this.db.getRow('products', it.product_id);
        const was = o ? o.was : p && !p.deleted ? p.cost : 0;
        if (was > 0) it.was = was;
      }
      const costs = old ? this.costsBefore(old, clean) : null;
      if (replaces) this.voidPurchaseTx(replaces, 'Edited', staff, supplierId, true);
      this.save('purchases', entry);
      for (const it of clean) {
        const ex = this.db.getRow('products', it.product_id);
        const live = ex && !ex.deleted ? ex : null;
        this.save('products', { ...(live || {}), id: it.product_id, ...(live ? {} : { ...namesOf(it.name), price: 0, deleted: 0, ...(ex ? { created_at: ex.created_at } : {}) }), cost: costs && live ? live.cost : it.cost, // (an edit: costsAfter)
          ...(!live && it.unit ? { unit: it.unit } : {}), supplier_id: (live && live.supplier_id) || supplierId, ordered_at: 0,
          active: live && live.active != null ? live.active : 1, ...(it.expiry ? { expiry: it.expiry } : {}) });
        this.stockMove(it.product_id, toQtyMilli(it.qty), 'purchase', entry.id); // goods arrive
      }
      if (costs) this.costsAfter(costs, entry);
      this.audit(replaces ? 'purchase.edit' : 'purchase.create', entry.id, { supplierId, total, paid: entry.paid, replaces: replaces || undefined });
    });
    this.changed('purchases', 'products', 'stock_moves');
    return { id: entry.id, total, owed: total - entry.paid };
  }
  /** Pay supplier: reduces dena. A cash payment comes out of the drawer (cash book, Close the day). */
  paySupplier({ supplierId, amount, note, method: how, replaces }) {
    const staff = this.session.require('payment.create');
    this.requireWritable('purchase');
    this.supplierOrThrow(supplierId);
    const entry = { id: uid(), supplier_id: supplierId, type: 'payment', amount: Math.round(Number(amount) || 0), note: str(note, 300), method: method(how), staff_id: staff.id, device_id: this.ctx.deviceId() };
    const e = validatePurchase(entry);
    if (e) throw err(e, 'invalid');
    const old = replaces ? this.db.getRow('purchases', replaces) : null;
    if (old) entry.created_at = old.created_at; // (b133: an edit keeps its own date and time)
    this.db.tx(() => {
      if (replaces) this.voidPurchaseTx(replaces, 'Edited', staff, supplierId);
      this.save('purchases', entry); this.audit(replaces ? 'supplier.pay.edit' : 'supplier.pay', entry.id, { supplierId, amount: entry.amount, method: entry.method });
    });
    this.changed('purchases', 'stock_moves');
    return { id: entry.id };
  }
  /** b133: the latest purchase still valid that has this product → { id, cost, was } (its last line of it) | null */
  lastBuy(productId) {
    for (const r of this.db.all("SELECT id, items FROM purchases p WHERE type = 'purchase' AND deleted = 0 AND NOT EXISTS (SELECT 1 FROM purchases v WHERE v.type = 'void' AND v.ref_id = p.id AND v.deleted = 0) AND instr(items, ?) > 0 ORDER BY created_at DESC, rowid DESC", JSON.stringify(productId))) {
      const it = (this.db.decode('purchases', r).items || []).filter((x) => x.product_id === productId).pop();
      if (it) return { id: r.id, cost: it.cost, was: it.was || 0 };
    }
    return null;
  }
  /**
   * b133: before a purchase is cancelled or edited — for each of its products, may its buying price follow? Only when
   * this purchase is the latest one with the product and the price is still the one it set (a price typed since stays).
   * more: the lines of the edited purchase (a product new to it had no price from it).
   */
  costsBefore(target, more = []) {
    const out = new Map();
    for (const it of [...(target.items || []), ...more]) {
      if (!it.product_id || out.has(it.product_id)) continue;
      const p = this.db.getRow('products', it.product_id), b = this.lastBuy(it.product_id), mine = (target.items || []).some((x) => x.product_id === it.product_id);
      if (p && !p.deleted) out.set(p.id, { ok: mine ? !!b && b.id === target.id && b.cost === p.cost : true, was: mine && b && b.id === target.id ? b.was : 0, mine });
    }
    return out;
  }
  /** …and after it: the price of the latest purchase still valid; none left: the one before this purchase, if known. */
  costsAfter(costs, entry) {
    for (const [id, c] of costs) {
      const b = this.lastBuy(id);
      if (!c.ok || (!c.mine && !(b && entry && b.id === entry.id))) continue; // (new to an edited purchase: its price counts when no later purchase has the product)
      const cost = b ? b.cost : c.was, p = this.db.getRow('products', id);
      // (nothing known before it: left as it is — a price of 0 would take the profit off what was sold meanwhile)
      if (cost > 0 && p && p.cost !== cost) this.save('products', { ...p, cost });
    }
  }
  voidPurchaseTx(purchaseId, reason, staff, supplierId, keepCost) {
    const target = this.db.getRow('purchases', purchaseId);
    if (!target || target.deleted) throw err('Entry not found', 'not_found');
    if (supplierId && target.supplier_id !== supplierId) throw err('Entry not found', 'not_found');
    if (target.type === 'void') throw err('This entry cannot be cancelled', 'invalid');
    if (this.db.get("SELECT 1 FROM purchases WHERE type = 'void' AND ref_id = ? AND deleted = 0", purchaseId)) throw err('Already cancelled', 'invalid');
    const entry = { id: uid(), supplier_id: target.supplier_id, type: 'void', ref_id: purchaseId, note: str(reason, 300), staff_id: staff.id, device_id: this.ctx.deviceId() };
    const costs = target.type === 'purchase' && !keepCost ? this.costsBefore(target) : null; // (b133; an edit does it with its new lines)
    this.save('purchases', entry);
    if (costs) this.costsAfter(costs);
    if (target.type === 'purchase') for (const it of target.items || []) {
      if (it.product_id) this.stockMove(it.product_id, -toQtyMilli(it.qty), 'reverse', entry.id); // undo the stock-in
    }
    this.audit('purchase.void', purchaseId, { reason, type: target.type });
    return entry;
  }
  voidPurchase({ purchaseId, reason }) {
    const staff = this.session.require('entry.void');
    if (!str(reason, 300)) throw err('Please give a reason', 'invalid');
    let entry;
    this.db.tx(() => { entry = this.voidPurchaseTx(purchaseId, reason, staff); });
    this.changed('purchases', 'stock_moves', 'products');
    return { id: entry.id };
  }
  /** Editing an entry is cancelling it and saving the corrected one in its place (both stay in the history). */
  editPurchase(a) {
    const target = this.db.getRow('purchases', String((a && a.purchaseId) || ''));
    if (!target || target.deleted) throw err('Entry not found', 'not_found');
    this.session.require('entry.void');
    if (target.type === 'purchase') return this.createPurchase({ ...a, supplierId: target.supplier_id, replaces: target.id });
    if (target.type === 'payment') return this.paySupplier({ ...a, supplierId: target.supplier_id, replaces: target.id });
    throw err('This entry cannot be edited', 'invalid');
  }

  // ---------- reorder list ----------
  /**
   * Products at or below their low-stock level (or out of stock), grouped by supplier, each with a
   * suggested order: last 14 days' sales minus stock, at least 1, rounded up to the pack size.
   * "Mark as ordered" hides a product for 3 days (or until it is bought in).
   */
  reorderList() {
    this.session.require('customer.view');
    const now = Date.now();
    const kept = new Set(this.db.all(this.keptStockSql()).map((r) => r.product_id)); // (b102: a count of its own, not just sales)
    const level = {}; for (const r of this.db.all('SELECT product_id, SUM(qty) m FROM stock_moves WHERE deleted = 0 GROUP BY product_id')) level[r.product_id] = r.m || 0;
    // b133: what a sale's edit, cancel or return put back comes off (a cancelled purchase is no sale), all on the SALE's date:
    // e = the entry that moved the goods, t = what it points at (a void's or a return's), u = a cancelled return's sale
    const sold = {}; for (const r of this.db.all(`SELECT m.product_id, -SUM(m.qty) m FROM stock_moves m LEFT JOIN entries e ON e.id = m.ref_id LEFT JOIN entries t ON t.id = e.ref_id AND e.type IN ('void', 'return')
        LEFT JOIN entries u ON u.id = t.ref_id AND t.type = 'return' WHERE m.deleted = 0 AND (m.kind = 'sale' OR (m.kind = 'reverse' AND e.id IS NOT NULL)) AND COALESCE(u.created_at, t.created_at, e.created_at, m.at) >= ? GROUP BY m.product_id`, now - 14 * DAY_MS)) sold[r.product_id] = Math.max(0, r.m || 0);
    const sups = Object.fromEntries(this.db.all('SELECT id, name, phone FROM suppliers WHERE deleted = 0').map((x) => [x.id, x]));
    const rows = [];
    for (const p of this.db.all("SELECT id, name, name_en, name_bn, unit, reorder, pack, supplier_id, ordered_at FROM products WHERE deleted = 0 AND (active IS NULL OR active = 1)")) {
      if (!kept.has(p.id)) continue; // stock is not kept for it (b102: a reorder level alone is not a count)
      const m = level[p.id] || 0;
      if (!(m <= 0 || (p.reorder > 0 && m <= p.reorder))) continue;
      if (p.ordered_at && now - p.ordered_at < 3 * DAY_MS) continue;
      let want = Math.max(1000, Math.ceil(((sold[p.id] || 0) - m) / 1000) * 1000);
      if (p.pack > 0) want = Math.ceil(want / p.pack) * p.pack;
      const sup = p.supplier_id && sups[p.supplier_id] ? p.supplier_id : '';
      rows.push({ id: p.id, name: p.name, name_en: p.name_en || '', name_bn: p.name_bn || '', unit: p.unit || '', stock: fromQtyMilli(m), low: fromQtyMilli(p.reorder || 0), sold14: fromQtyMilli(sold[p.id] || 0), pack: fromQtyMilli(p.pack || 0), suggest: fromQtyMilli(want), supplier_id: sup });
    }
    const groups = new Map();
    for (const r of rows) { const g = groups.get(r.supplier_id) || { supplier_id: r.supplier_id, name: r.supplier_id ? sups[r.supplier_id].name : '', phone: r.supplier_id ? sups[r.supplier_id].phone || '' : '', items: [] }; g.items.push(r); groups.set(r.supplier_id, g); }
    const list = [...groups.values()].sort((a, b) => (!a.supplier_id) - (!b.supplier_id) || a.name.localeCompare(b.name));
    for (const g of list) g.items.sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name));
    return { groups: list, count: rows.length };
  }
  markOrdered({ ids, on }) {
    this.session.require('purchase.create');
    const at = on === false ? 0 : Date.now();
    this.db.tx(() => { for (const id of (ids || []).slice(0, 500)) { const p = this.db.getRow('products', String(id)); if (p && !p.deleted) this.save('products', { ...p, ordered_at: at }); } this.audit('reorder.ordered', '', { n: (ids || []).length, on: on !== false }); });
    this.changed('products');
    return { ok: true };
  }

  // ---------- close the day (দিন শেষের হিসাব) ----------
  /** b133: the cash that went into the drawer less what went out of it in [a, b) — dayCash's own sum, over many days. */
  drawerNet(a, b) {
    const cash = "(COALESCE(method, '') IN ('', 'cash'))";
    const e = this.db.get(`SELECT SUM(CASE type WHEN 'sale' THEN CASE WHEN ${cash} THEN paid END WHEN 'payment' THEN CASE WHEN ${cash} THEN amount END WHEN 'return' THEN -refunded
        WHEN 'adjust' THEN CASE WHEN note = '#change-back' THEN -amount END END) v FROM entries WHERE deleted = 0 AND type != 'void' AND created_at >= ? AND created_at < ?
        AND id NOT IN (SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL)`, a, b).v || 0;
    const x = this.db.get(`SELECT SUM(amount) v FROM expenses WHERE deleted = 0 AND ${cash} AND at >= ? AND at < ?`, a, b).v || 0;
    const p = this.db.get(`SELECT SUM(CASE type WHEN 'purchase' THEN paid ELSE amount END) v FROM purchases WHERE deleted = 0 AND type IN ('purchase', 'payment') AND ${cash} AND created_at >= ? AND created_at < ?
        AND id NOT IN (SELECT ref_id FROM purchases WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL)`, a, b).v || 0;
    return e - x - p;
  }
  /** Everything that moved cash in or out of the drawer on one shop day, and what else came in (bKash...). */
  dayCash({ day } = {}) {
    this.session.require('sale.create');
    day = /^\d{4}-\d{2}-\d{2}$/.test(String(day || '')) ? String(day) : dayOf(Date.now());
    const [a, b] = dayRange(day);
    const vE = new Set(this.db.all("SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL").map((r) => r.ref_id));
    const vP = new Set(this.db.all("SELECT ref_id FROM purchases WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL").map((r) => r.ref_id));
    const x = { cashSales: 0, bakiCash: 0, expensesCash: 0, supplierCash: 0, otherCash: 0, digital: 0, digitalBy: {}, sales: 0, salesCount: 0, bakiGiven: 0, bakiCollected: 0, expensesAll: 0 };
    const dig = (m, v) => { x.digital += v; x.digitalBy[m] = (x.digitalBy[m] || 0) + v; };
    for (const e of this.db.all("SELECT id, customer_id, type, total, paid, amount, refunded, note, method FROM entries WHERE deleted = 0 AND type != 'void' AND created_at >= ? AND created_at < ?", a, b)) {
      if (vE.has(e.id)) continue;
      if (e.type === 'sale') {
        x.sales += e.total; x.salesCount++; x.bakiGiven += e.total - e.paid;
        if (DRAWER(e.method)) x.cashSales += e.paid; else dig(e.method, e.paid);
      } else if (e.type === 'payment') {
        if (e.note === '#change') { if (DRAWER(e.method)) x.cashSales += e.amount; else dig(e.method, e.amount); continue; } // paid more than the bill
        x.bakiCollected += e.amount;
        if (DRAWER(e.method)) x.bakiCash += e.amount; else dig(e.method, e.amount);
      } else if (e.type === 'return') x.otherCash += e.refunded || 0;
      else if (e.type === 'adjust' && e.note === '#change-back') x.otherCash += e.amount; // change handed back later
    }
    for (const r of this.db.all('SELECT amount, method FROM expenses WHERE deleted = 0 AND at >= ? AND at < ?', a, b)) { x.expensesAll += r.amount; if (DRAWER(r.method)) x.expensesCash += r.amount; }
    for (const p of this.db.all("SELECT id, type, paid, amount, method FROM purchases WHERE deleted = 0 AND type IN ('purchase', 'payment') AND created_at >= ? AND created_at < ?", a, b)) {
      if (vP.has(p.id)) continue;
      const v = p.type === 'purchase' ? p.paid || 0 : p.amount || 0;
      if (DRAWER(p.method)) x.supplierCash += v;
    }
    const rec = this.db.getRow('day_closings', 'day:' + day);
    const closed = rec && !rec.deleted && !rec.reopened ? rec : null;
    const prev = this.db.get("SELECT day, counted FROM day_closings WHERE deleted = 0 AND COALESCE(reopened, 0) = 0 AND day < ? ORDER BY day DESC LIMIT 1", day);
    const firstTime = !prev;
    // b133: the last count, and the cash of every day after it that was not closed (skipped: { from: the day last counted, days, net })
    let skipped = null;
    if (!closed && prev) { const from = dayRange(prev.day)[1], days = Math.round((a - from) / DAY_MS); if (days > 0) skipped = { from: prev.day, days, net: this.drawerNet(from, a) }; }
    const opening = closed ? closed.opening : prev ? prev.counted + (skipped ? skipped.net : 0) : Math.max(0, Number(this.db.kvGet('drawer.opening', 0)) || 0);
    const expected = opening + x.cashSales + x.bakiCash - x.expensesCash - x.supplierCash - x.otherCash;
    const staff = closed && closed.staff_id ? (this.db.get('SELECT name FROM staff WHERE id = ?', closed.staff_id) || {}).name || '' : '';
    return { day, ...x, opening, firstTime, skipped, expected, closed: closed ? { counted: closed.counted, diff: closed.diff, note: closed.note, at: closed.closed_at, by: staff, expected: closed.expected } : null, reopened: !!(rec && rec.reopened), dena: this.totalDena() };
  }
  closeDay({ day, counted, note, opening }) {
    const staff = this.session.require('day.close');
    day = /^\d{4}-\d{2}-\d{2}$/.test(String(day || '')) ? String(day) : dayOf(Date.now());
    const c = Math.round(Number(counted));
    if (!money.isValidPaisa(c) || c < 0) throw err('Enter the cash you counted', 'invalid');
    const cur = this.dayCash({ day });
    if (cur.closed) throw err('This day is already closed', 'invalid');
    if (opening !== undefined && opening !== null && opening !== '' && cur.firstTime) { // the first time, the opening cash may be typed
      const o = Math.max(0, Math.round(Number(opening) || 0));
      this.db.kvSet('drawer.opening', o);
    }
    const d = this.dayCash({ day });
    const ex = this.db.getRow('day_closings', 'day:' + day);
    const row = { ...(ex || {}), id: 'day:' + day, day, opening: d.opening, cash_sales: d.cashSales, baki_cash: d.bakiCash, expenses_cash: d.expensesCash, supplier_cash: d.supplierCash, other_cash: d.otherCash,
      expected: d.expected, counted: c, diff: c - d.expected, digital: d.digital, note: str(note, 300), staff_id: staff.id, closed_at: Date.now(), reopened: 0, deleted: 0, device_id: this.ctx.deviceId() };
    this.save('day_closings', row);
    this.audit('day.close', row.id, { expected: row.expected, counted: c, diff: row.diff });
    this.changed('day_closings');
    return { id: row.id, diff: row.diff, expected: row.expected };
  }
  reopenDay({ day }) {
    this.session.require('day.reopen');
    const r = this.db.getRow('day_closings', 'day:' + String(day || ''));
    if (!r || r.deleted || r.reopened) throw err('This day is not closed', 'invalid');
    this.save('day_closings', { ...r, reopened: 1 });
    this.audit('day.reopen', r.id, { counted: r.counted });
    this.changed('day_closings');
    return { ok: true };
  }
  dayClosings({ limit } = {}) {
    this.session.require('reports.view');
    const names = Object.fromEntries(this.db.all('SELECT id, name FROM staff').map((s) => [s.id, s.name]));
    return this.db.all('SELECT * FROM day_closings WHERE deleted = 0 ORDER BY day DESC LIMIT ?', Math.min(400, Number(limit) || 60))
      .map((r) => ({ day: r.day, opening: r.opening, expected: r.expected, counted: r.counted, diff: r.diff, digital: r.digital, note: r.note, by: names[r.staff_id] || '', at: r.closed_at, reopened: !!r.reopened }));
  }
  /** Today's four numbers for the night notification (computed on the phone; never sent anywhere). */
  todayNumbers() {
    const d = this.dayCash({});
    // "Cash in" as on Home's Today card: all money received today (cash, bKash, Nagad, ...)
    return { day: d.day, sales: d.sales, salesCount: d.salesCount, cashIn: d.cashSales + d.bakiCash + d.digital, bakiGiven: d.bakiGiven, bakiCollected: d.bakiCollected };
  }

  // ---------- settings (shared by all PCs of the shop) ----------
  getSettings() {
    const out = {};
    for (const k of Object.keys(DEFAULT_SETTINGS)) {
      const r = this.db.getRow('settings', k);
      out[k] = { ...DEFAULT_SETTINGS[k], ...((r && r.value) || {}) };
    }
    if (!out.shop.name) { const shop = this.db.kvGet('shop'); if (shop && shop.name) out.shop.name = shop.name; } // name given at activation
    // a shop that still has the old built-in Bangla reminder text (never edited) gets the new wording
    if (typeof out.sms.template_bn === 'string' && OLD_TEMPLATES_BN.includes(out.sms.template_bn.normalize('NFC'))) out.sms.template_bn = DEFAULT_SETTINGS.sms.template_bn;
    if (OLD_TEMPLATES_EN.includes(out.sms.template_en)) out.sms.template_en = DEFAULT_SETTINGS.sms.template_en;
    return out;
  }
  saveSettings({ key, value }) {
    if (key === 'counter' && value && Object.keys(value).length === 1 && value.areas !== undefined) this.session.require('sale.create'); // (b069: anyone at the counter may add an area chip)
    else this.session.require('settings.manage');
    if (!DEFAULT_SETTINGS[key]) throw err('Unknown setting', 'invalid');
    const clean = {};
    for (const k of Object.keys(DEFAULT_SETTINGS[key])) if (value && value[k] !== undefined) clean[k] = key === 'pay' && k === 'qrText' ? String(value[k] == null ? '' : value[k]).slice(0, 512) : str(value[k], key === 'pay' && k === 'qr' ? 120000 : 1000); // (b117: the QR's text untouched — never trimmed) // (b116: the QR picture, ≤ 80 KB)
    if (key === 'privacy' && clean.faceRetentionMonths !== undefined && !RETENTION_CHOICES.includes(clean.faceRetentionMonths)) throw err('Invalid retention period', 'invalid');
    const cur = this.db.getRow('settings', key);
    this.save('settings', { id: key, created_at: cur ? cur.created_at : Date.now(), value: { ...((cur && cur.value) || {}), ...clean } });
    this.audit('settings.update', key);
    this.changed('settings');
    if (key === 'privacy') this.purgeExpiredFaces(); // apply a shortened window straight away
    return this.getSettings();
  }

  // ---------- SMS ----------
  smsPreview({ customerId, lang, tone }) {
    this.session.require('sms.send');
    const c = this.customerOrThrow(customerId);
    const s = this.getSettings();
    const l = lang === 'en' || lang === 'bn' ? lang : s.sms.lang || 'bn';
    const tn = ['soft', 'normal', 'urgent'].includes(tone) ? tone : s.sms.tone || 'normal';
    const due = summarize(this.entriesOf(customerId)).due;
    const tpl = tn === 'normal' ? (l === 'bn' ? s.sms.template_bn : s.sms.template_en) : s.sms[tn + '_' + l];
    const honorOf = this.smsHonor({ customerId }).honor;
    // ভাই / আপা after the name, unless the saved name already says it
    const honor = l === 'bn' && !/(ভাই|আপা|ভাবী|বোন|চাচা|খালা|সাহেব|সাব)$/.test(String(c.name).trim()) ? (honorOf === 'apa' ? 'আপা' : 'ভাই') : '';
    const text = fillTemplate(tpl, { name: c.name, honor, shop: s.shop.name || (l === 'bn' ? 'আমাদের দোকান' : 'our shop'), due: money.format(due, { lang: l, symbol: l === 'bn' ? '৳' : 'Tk' }), phone: s.shop.phone || '' });
    return { text, phone: c.phone, valid: !!normalizeBD(c.phone), optOut: !!c.sms_opt_out, due, tone: tn, honor: honorOf, ...smsParts(text) };
  }
  /** ভাই or আপা for one customer's reminders (this shop's choice; default ভাই). */
  smsHonor({ customerId, honor } = {}) {
    const map = this.db.kvGet('sms.honor', {}) || {};
    if (honor !== undefined) {
      this.session.require('sms.send');
      this.customerOrThrow(customerId);
      map[customerId] = honor === 'apa' ? 'apa' : 'bhai';
      this.db.kvSet('sms.honor', map);
    }
    if (map[customerId]) return { honor: map[customerId] };
    // not chosen yet: ভাই, or আপা for a name that ends like a woman's (বেগম, খাতুন, আক্তার …)
    const c = this.db.getRow('customers', customerId);
    const woman = c && /(বেগম|খাতুন|আক্তার|আখতার|বিবি|নেছা|নেসা|সুলতানা|পারভীন|আপা|ভাবী)$/.test(String(c.name || '').normalize('NFC').trim());
    return { honor: woman ? 'apa' : 'bhai' };
  }
  sendSms({ customerId, message }) {
    const staff = this.session.require('sms.send');
    this.requireWritable('sms');
    const c = this.customerOrThrow(customerId);
    if (c.sms_opt_out) throw err('This customer asked not to receive SMS', 'opt_out');
    if (!normalizeBD(c.phone)) throw err('Customer has no valid mobile number', 'invalid');
    const text = str(message, 700);
    if (!text) throw err('Message is empty', 'invalid');
    const recent = this.db.get('SELECT created_at FROM sms WHERE customer_id = ? AND deleted = 0 ORDER BY created_at DESC LIMIT 1', customerId);
    const row = this.save('sms', { id: uid(), customer_id: customerId, phone: c.phone, message: text, status: 'queued', staff_id: staff.id });
    this.audit('sms.queue', row.id, { customerId });
    this.changed('sms');
    return { id: row.id, warnRecent: !!(recent && Date.now() - recent.created_at < 24 * 3600e3) };
  }
  smsBulkTargets({ minDue }) {
    this.session.require('reports.view');
    return this.listCustomers().filter((c) => c.due >= (Number(minDue) || 1) && !c.sms_opt_out && normalizeBD(c.phone)).map((c) => ({ id: c.id, name: c.name, due: c.due }));
  }

  // ---------- reports ----------
  /**
   * De-identified usage counts for the developer's anonymous stats. Counts and shop-catalogue labels
   * only — never a customer name, phone, face, or any per-customer row. The installId identifies the
   * shop's device (so the developer can see per-shop trends), not any customer.
   */
  usageStats() {
    const now = Date.now(), D30 = now - 30 * 86400000;
    const kv = (k, d) => (this.db.kvGet ? this.db.kvGet(k, d) : d);
    const custs = this.listCustomers();
    let withDue = 0, dueTotal = 0; const aging = { d0: 0, d30: 0, d60: 0, d90: 0 };
    const lastPay = Object.fromEntries(this.db.all("SELECT customer_id, MAX(created_at) p FROM entries WHERE deleted = 0 AND type = 'payment' GROUP BY customer_id").map((r) => [r.customer_id, r.p]));
    for (const c of custs) {
      if (c.due > 0) { withDue++; dueTotal += c.due; const d = (now - (lastPay[c.id] || c.created_at || now)) / 86400000; aging[d <= 30 ? 'd0' : d <= 60 ? 'd30' : d <= 90 ? 'd60' : 'd90']++; }
    }
    const sales30 = this.db.get("SELECT COUNT(*) n, COALESCE(SUM(total),0) billed, COALESCE(SUM(paid),0) paid FROM entries WHERE deleted = 0 AND type = 'sale' AND created_at >= ?", D30);
    const pay30 = this.db.get("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM entries WHERE deleted = 0 AND type = 'payment' AND created_at >= ?", D30);
    return {
      installId: kv('offline.installId', null),
      firstRun: kv('offline.firstRun', 0) || null,
      customers: custs.length,
      withDue, dueTotal, aging,
      activeCustomers30: this.db.get('SELECT COUNT(DISTINCT customer_id) n FROM visits WHERE deleted = 0 AND at >= ?', D30).n,
      newCustomers30: this.db.get("SELECT COUNT(*) n FROM customers WHERE deleted = 0 AND COALESCE(quick, 0) = 0 AND COALESCE(name, '') != '' AND created_at >= ?", D30).n,
      sales30: { n: sales30.n, billed: sales30.billed, collected: sales30.paid },
      payments30: { n: pay30.n, amount: pay30.s },
      visits30: this.db.get('SELECT COUNT(*) n FROM visits WHERE deleted = 0 AND at >= ?', D30).n,
      products: this.db.get('SELECT COUNT(*) n FROM products WHERE deleted = 0').n,
      categories: this.db.all("SELECT COALESCE(NULLIF(TRIM(category), ''), '-') c, COUNT(*) n FROM products WHERE deleted = 0 GROUP BY c ORDER BY n DESC LIMIT 6").map((r) => ({ c: r.c, n: r.n })),
      staff: this.db.get('SELECT COUNT(*) n FROM staff WHERE deleted = 0').n,
    };
  }

  report({ from, to, lite }) {
    this.session.require('reports.view');
    from = Number(from); to = Number(to);
    if (!(to > from)) throw err('Invalid date range', 'invalid');
    const voided = new Set(this.db.all("SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0").map((r) => r.ref_id));
    const undone = new Set(this.db.all("SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0 AND note = ?", UNDO).map((r) => r.ref_id));
    const rows = this.db.all("SELECT * FROM entries WHERE deleted = 0 AND type != 'void' AND created_at >= ? AND created_at < ? ORDER BY created_at", from, to).map((e) => this.db.decode('entries', e)).filter((e) => !undone.has(e.id));
    const bk = this.bakiStatusFor(rows);
    const staffNames = Object.fromEntries(this.db.all('SELECT id, name FROM staff').map((s) => [s.id, s.name]));
    const custNames = Object.fromEntries(this.db.all('SELECT id, name FROM customers').map((s) => [s.id, s.name]));
    custNames[CASH_SALE_ID] = 'Cash sale';
    const t = { drawerSales: 0, drawerDues: 0, digital: 0, sales: 0, billed: 0, cashFromSales: 0, credit: 0, payments: 0, paymentCount: 0, adjustments: 0, returns: 0, refunds: 0, changeBack: 0, discounts: 0, roundoff: 0, cogs: 0, costedRevenue: 0, costedDiscount: 0, voidedCount: 0 };
    const items = new Map(), byStaff = new Map(), byDay = new Map();
    // a line's cost counts only while its product still has a cost price: a cost that was later cleared
    // in Products is "no cost price" to the shop, so it must not show as a (zero) profit
    const prodCost = new Map(this.db.all('SELECT id, cost FROM products WHERE deleted = 0').map((r) => [r.id, Number(r.cost) || 0]));
    const dayKey = (ts) => new Date(ts + 6 * 3600e3).toISOString().slice(0, 10); // Bangladesh date
    const late = this.lateCostMap(); // b118: buying prices given afterwards for sales already made
    const backUnc = [];
    const uncBy = new Map(); // b118: product lines with no buying price (the card's button; no second pass)
    const retParts = this.returnParts(rows.filter((e) => e.type === 'return' && !voided.has(e.id)), voided, prodCost, late, rows); // b130: what came back, at its sale's own prices
    Object.assign(t, { costedLines: 0, returnsProfit: 0, returnedRevenue: 0, returnsUnknown: 0 }); // (returnsProfit: taken off the profit; returnsUnknown: returns whose goods aren't known)
    t.amountSales = 0; // b118: sales typed as an amount (or a name with no product): no buying price can be given
    for (const e of rows) {
      if (voided.has(e.id)) { t.voidedCount++; continue; }
      const st = byStaff.get(e.staff_id) || { id: e.staff_id, name: staffNames[e.staff_id] || '—', sales: 0, billed: 0, collected: 0 };
      const d = byDay.get(dayKey(e.created_at)) || { day: dayKey(e.created_at), billed: 0, collected: 0, credit: 0, costedRevenue: 0, cogs: 0, costedDiscount: 0, returnsProfit: 0, returnedRevenue: 0 };
      if (e.type === 'sale') {
        t.sales++; t.billed += e.total; t.cashFromSales += e.paid; t.credit += e.total - e.paid; t.discounts += e.discount || 0; t.roundoff += e.roundoff || 0;
        if (DRAWER(e.method)) t.drawerSales += e.paid; else t.digital += e.paid;
        st.sales++; st.billed += e.total; st.collected += e.paid;
        d.billed += e.total; d.collected += e.paid; d.credit += e.total - e.paid;
        // Profit is counted only on lines whose cost price is known. A line with no cost used to count as
        // pure profit, which made the profit figure (and its %) far too high for shops that enter few costs.
        let gross = 0, costed = 0;
        for (const it of e.items || []) {
          if (it.amount) { const a = Math.round(it.qty * it.price); gross += a; t.amountSales += a; continue; } // a sale by amount: in the totals, not a product line, no profit
          const k = it.name.trim();
          const cur = items.get(k) || { name: k, qty: 0, amount: 0, cost: 0, costed: 0, unit: it.unit || '' };
          // (its own cost, else a late cost covering the sale's time: one rule, also for what came back — profit.js)
          const lc = this.lineCost(it, e.created_at, prodCost, late);
          const lineAmt = Math.round(it.qty * it.price), lineCost = Math.round(it.qty * lc.unit);
          if (lc.kind === 'typed') t.amountSales += lineAmt; // (no product behind it: like an amount)
          else if (lc.kind === 'unc') { const u = uncBy.get(it.product_id) || { qty: 0, amount: 0, unit: it.unit || '' }; u.qty += Number(it.qty) || 0; u.amount += lineAmt; uncBy.set(it.product_id, u); }
          cur.qty += it.qty; cur.amount += lineAmt; cur.cost += lineCost;
          gross += lineAmt;
          if (lineCost > 0) { cur.costed += lineAmt; costed += lineAmt; t.costedLines++; }
          items.set(k, cur);
          t.cogs += lineCost; d.cogs += lineCost;
        }
        t.costedRevenue += costed; d.costedRevenue += costed;
        if (gross > 0 && costed > 0) { const cd = Math.round(((e.discount || 0) - (e.roundoff || 0)) * (costed / gross)); t.costedDiscount += cd; d.costedDiscount += cd; } // the bill discount's share
      } else if (e.type === 'payment') {
        t.payments += e.amount; t.paymentCount++; st.collected += e.amount; d.collected += e.amount;
        if (DRAWER(e.method)) t.drawerDues += e.amount; else t.digital += e.amount;
      } else if (e.type === 'adjust') { t.adjustments += e.amount; if (e.note === '#change-back') t.changeBack += e.amount; }
      else if (e.type === 'return') {
        t.returns += e.amount || 0; t.refunds += e.refunded || 0;
        // b130: the goods' profit comes off on the day they came back (the sale's own day does not change)
        const x = retParts.get(e.id);
        if (x) {
          for (const o of [t, d]) { o.costedRevenue -= x.costed; o.costedDiscount -= x.cd; o.cogs -= x.cogs; o.returnedRevenue += x.returned; o.returnsProfit += x.costed - x.cd - x.cogs; }
          for (const l of x.lines) {
            if (l.kind === 'costed') t.costedLines++; else if (l.kind === 'unc') backUnc.push(l); else t.amountSales -= l.amt;
            if (l.kind === 'amount') continue;
            const cur = items.get(l.name) || { name: l.name, qty: 0, amount: 0, cost: 0, costed: 0, unit: l.unit };
            cur.qty = Math.round((cur.qty - l.qty) * 1000) / 1000; cur.amount -= l.amt; cur.cost -= l.cost; if (l.kind === 'costed') cur.costed -= l.amt;
            items.set(l.name, cur);
          }
        } else if (x !== null) t.returnsUnknown += e.amount || 0;
      }
      byStaff.set(e.staff_id, st); byDay.set(d.day, d);
    }
    for (const l of backUnc) this.takeBack(uncBy, l);
    t.amountSales = Math.max(0, t.amountSales);
    for (const [k, i] of items) if (!i.qty && !i.amount && !i.cost) items.delete(k); // (all of it came back)
    // b130: sales with no known profit: what was sold less what came back, never below 0
    const uncOf = (x) => Math.max(0, x.billed - x.returnedRevenue - (x.costedRevenue - x.costedDiscount));
    const expenseRows = this.db.all('SELECT id, amount, category, note, method, at, staff_id FROM expenses WHERE deleted = 0 AND at >= ? AND at < ? ORDER BY at DESC', from, to);
    const expensesTotal = expenseRows.reduce((s, x) => s + x.amount, 0);
    const cashIn = t.cashFromSales + t.payments; // all money received, any method
    const profit = t.costedRevenue - t.costedDiscount - t.cogs;
    // b129: netProfit = the sales profit less ALL the shop's expenses of the period, however they were paid
    const totals = { ...t, collected: cashIn, profit, uncostedRevenue: uncOf(t), netDueChange: t.credit - t.payments + t.adjustments - (t.returns - t.refunds), expensesTotal, expensesCount: expenseRows.length, netProfit: profit - expensesTotal };
    // (lite: only the totals — হিসাব's months; older: is there anything before this period)
    if (lite) return { from, to, totals, older: !!(this.db.get("SELECT 1 x FROM entries WHERE deleted = 0 AND type = 'sale' AND created_at < ? LIMIT 1", from) || this.db.get('SELECT 1 x FROM expenses WHERE deleted = 0 AND at < ? LIMIT 1', from)) };
    const customers = this.listCustomers();
    // due-aging: group outstanding by time since the customer's last payment (or since they were created)
    const lastPay = Object.fromEntries(this.db.all("SELECT customer_id, MAX(created_at) p FROM entries WHERE deleted = 0 AND type = 'payment' GROUP BY customer_id").map((r) => [r.customer_id, r.p]));
    const DAY = 86400000, nowTs = Date.now();
    const aging = { d0: 0, d30: 0, d60: 0, d90: 0, n0: 0, n30: 0, n60: 0, n90: 0 };
    for (const c of customers) {
      if (c.due <= 0) continue;
      const ref = lastPay[c.id] || c.created_at || nowTs;
      const days = (nowTs - ref) / DAY;
      const k = days <= 30 ? '0' : days <= 60 ? '30' : days <= 90 ? '60' : '90';
      aging['d' + k] += c.due; aging['n' + k] += 1;
    }
    const visitors = this.db.get('SELECT COUNT(DISTINCT customer_id) n, COUNT(*) v FROM visits WHERE deleted = 0 AND at >= ? AND at < ?', from, to);
    const expByCat = new Map();
    for (const x of expenseRows) { const k = x.category || '—'; expByCat.set(k, (expByCat.get(k) || 0) + x.amount); }
    // the cash book is the drawer: only Cash counts (bKash / Nagad / Rocket / Bank are shown apart)
    const vP = new Set(this.db.all("SELECT ref_id FROM purchases WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL").map((r) => r.ref_id));
    let supplierCash = 0, supplierAll = 0;
    for (const p of this.db.all("SELECT id, type, paid, amount, method FROM purchases WHERE deleted = 0 AND type IN ('purchase', 'payment') AND created_at >= ? AND created_at < ?", from, to)) {
      if (vP.has(p.id)) continue; const v = p.type === 'purchase' ? p.paid || 0 : p.amount || 0; supplierAll += v; if (DRAWER(p.method)) supplierCash += v;
    }
    const expensesCash = expenseRows.filter((x) => DRAWER(x.method)).reduce((s, x) => s + x.amount, 0);
    const drawerIn = t.drawerSales + t.drawerDues;
    const cashOut = t.refunds + t.changeBack + expensesCash + supplierCash; // (change handed back later is cash out of the drawer)
    return {
      from, to,
      totals,
      // b118: the guess for sales typed as an amount — its own number, NEVER in totals.profit; guessAll also puts the
      // guess on the product sales with no buying price (only for the "আন্দাজে…" line)
      guessPct: this.guessPct(),
      guessProfit: Math.round((t.amountSales * this.guessPct()) / 100),
      uncosted: this.uncostedRows(uncBy, t.amountSales, from, to, late),
      guessAll: Math.round((totals.uncostedRevenue * this.guessPct()) / 100),
      cash: { in: drawerIn, fromSales: t.drawerSales, fromDues: t.drawerDues, refunds: t.refunds, changeBack: t.changeBack, expenses: expensesCash, suppliers: supplierCash, out: cashOut, net: drawerIn - cashOut, digital: t.digital, received: cashIn, suppliersAll: supplierAll },
      dena: this.totalDena(),
      closings: this.dayClosings({ limit: 30 }), // the latest days closed, whatever the period
      expenses: expenseRows.map((x) => ({ id: x.id, amount: x.amount, category: x.category, note: x.note, method: x.method || 'cash', at: x.at, staff: staffNames[x.staff_id] || '' })),
      expensesAny: expenseRows.length > 0 || !!this.db.get('SELECT 1 x FROM expenses WHERE deleted = 0 LIMIT 1'), // (b129: written at any time)
      expensesByCategory: [...expByCat.entries()].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
      outstanding: customers.reduce((s, c) => s + Math.max(0, c.due), 0),
      debtors: customers.filter((c) => c.due > 0).sort((a, b) => b.due - a.due).slice(0, 50).map((c) => ({ id: c.id, name: c.name, phone: c.phone, due: c.due, lastVisit: c.last_visit, lastTx: c.last_tx, lastPayment: lastPay[c.id] || null })),
      dueAging: aging,
      newCustomers: customers.filter((c) => !c.quick && c.name && c.created_at >= from && c.created_at < to).length, // a quick baki is not a customer yet
      visitors: visitors.n, visits: visitors.v,
      items: [...items.values()].map((i) => ({ ...i, profit: i.costed - i.cost })).sort((a, b) => b.amount - a.amount).slice(0, 30),
      staff: [...byStaff.values()].sort((a, b) => b.billed - a.billed).map((s) => ({ ...s, photo: (this.db.get('SELECT photo FROM staff WHERE id = ?', s.id || '') || {}).photo || null })),
      days: [...byDay.values()].sort((a, b) => (a.day < b.day ? -1 : 1)).map((d) => ({ ...d, profit: d.costedRevenue - d.costedDiscount - d.cogs, uncosted: uncOf(d) })),
      transactions: rows.map((e) => ({ id: e.id, at: e.created_at, type: e.type, customerId: e.customer_id, cash: e.customer_id === CASH_SALE_ID, customer: custNames[e.customer_id] || '', total: e.total, paid: e.paid, amount: e.amount, items: Array.isArray(e.items) ? e.items.map((i) => i.name) : [], staff: staffNames[e.staff_id] || '', voided: voided.has(e.id), note: e.note, ...bkFields(bk, e) })),
    };
  }
  /**
   * Home's Today card and Today's entries: just the day's totals and entries. Anyone who can sell may
   * see them (Reports, with profit and the rest, stays for the Owner / Manager).
   */
  homeToday({ from, to }) {
    this.session.require('sale.create');
    from = Number(from); to = Number(to);
    if (!(to > from)) throw err('Invalid date range', 'invalid');
    const voided = new Set(this.db.all("SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0 AND ref_id IS NOT NULL").map((r) => r.ref_id));
    const undone = new Set(this.db.all("SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0 AND note = ?", UNDO).map((r) => r.ref_id));
    const rows = this.db.all("SELECT * FROM entries WHERE deleted = 0 AND type != 'void' AND created_at >= ? AND created_at < ? ORDER BY created_at", from, to).map((e) => this.db.decode('entries', e)).filter((e) => !undone.has(e.id));
    const bk = this.bakiStatusFor(rows);
    const staffNames = Object.fromEntries(this.db.all('SELECT id, name FROM staff').map((x) => [x.id, x.name]));
    const custNames = Object.fromEntries(this.db.all('SELECT id, name FROM customers').map((x) => [x.id, x.name]));
    const totals = { sales: 0, billed: 0, cashFromSales: 0, credit: 0, payments: 0 };
    for (const e of rows) {
      if (voided.has(e.id)) continue;
      if (e.type === 'sale') { totals.sales++; totals.billed += e.total; totals.cashFromSales += e.paid; totals.credit += e.total - e.paid; }
      else if (e.type === 'payment') totals.payments += e.amount;
    }
    return {
      totals,
      transactions: rows.map((e) => ({ id: e.id, at: e.created_at, type: e.type, customerId: e.customer_id, cash: e.customer_id === CASH_SALE_ID, customer: custNames[e.customer_id] || '', total: e.total, paid: e.paid, amount: e.amount, items: Array.isArray(e.items) ? e.items.map((i) => i.name) : [], staff: staffNames[e.staff_id] || '', voided: voided.has(e.id), note: e.note, method: e.method || '', ...bkFields(bk, e), amountOnly: Array.isArray(e.items) && e.items.length === 1 && !!e.items[0].amount })),
    };
  }
  /** An online-backup problem, kept in the Activity log (code + message only). */
  logEvent({ action, detail }) {
    this.session.require('backup.manage');
    const a = String(action || ''); if (!/^cloud\.[a-z_]{2,30}$/.test(a)) throw err('Unknown event', 'invalid');
    this.audit(a, '', { detail: str(detail, 400) });
    return { ok: true };
  }
  auditLog({ limit }) {
    this.session.require('settings.manage');
    const names = Object.fromEntries(this.db.all('SELECT id, name FROM staff').map((s) => [s.id, s.name]));
    return this.db.all('SELECT * FROM audit ORDER BY created_at DESC LIMIT ?', Math.min(1000, Number(limit) || 200)).map((a) => ({ ...a, staff: names[a.staff_id] || '' }));
  }
}

Object.assign(Service.prototype, require('./history'));
Object.assign(Service.prototype, require('./voicenotes')); // b083: ভয়েস নোট
Object.assign(Service.prototype, require('./txactions')); // b087: হোম থেকে লুকান · পুরোপুরি মুছুন
Object.assign(Service.prototype, require('./khatapage')); // b090: আগের হিসাব (opening balance), খালি পাতা
Object.assign(Service.prototype, require('./khataline')); // b091: লাইন লিখুন · ঠিক করুন · কাটুন
Object.assign(Service.prototype, require('./reminders'));
Object.assign(Service.prototype, require('./profit')); // b118: কেনা দাম দিন · late costs
Object.assign(Service.prototype, require('./importbooks')); // b116: অন্য জায়গা থেকে আনুন // b093: মনে করান · বাকির রিমাইন্ডার · আজ চাইতে হবে

module.exports = { Service, DEFAULT_SETTINGS, productId, allocateBaki };
