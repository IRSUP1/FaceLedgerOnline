'use strict';
// b136: days without a payment — one count (history.js sinceMap) behind the slow payers, the age rows and usageStats:
// from the later of the last payment and the day the present baki began.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const nacl = require('tweetnacl');
const { LocalDB } = require('../src/main/db');
const { createOfflineLicence } = require('../src/main/offline-licence');
const { createBackend } = require('../src/main/backend');

const DAY = 86400000, BD = 6 * 3600e3, seller = nacl.sign.keyPair(), real = Date.now, CASH = 'cash-sale';
const NOON = Math.floor((real() + BD) / DAY) * DAY - BD + 12 * 3600e3; // today 12:00, Bangladesh
const tk = (n) => Math.round(n * 100), dayNo = (ts) => Math.floor((ts + BD) / DAY);

function shop() {
  const db = new LocalDB(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fl-136-')), 'm.db'));
  const lic = createOfflineLicence({ db, nacl, publicKey: seller.publicKey, randomBytes: (n) => crypto.randomBytes(n), trialDays: 9999, now: real });
  const be = createBackend({ db, config: {}, appVersion: 't', platform: 'offline', emit: () => {}, log: { info() {}, warn() {}, error() {} }, newId: () => crypto.randomUUID(), offline: true, licenceProvider: lic });
  be.svc.setupOwner({ name: 'Owner', pin: '1234' });
  const k = { db, svc: be.svc, tick: 0 };
  /** the call, made `ago` days before today's noon */
  k.at = (ago, name, a) => { const t = NOON - ago * DAY + (k.tick += 1000); Date.now = () => t; try { return k.svc[name](a || {}); } finally { Date.now = real; } };
  k.now = (fn) => { Date.now = () => NOON + 3600e3; try { return fn(); } finally { Date.now = real; } };
  k.cust = (name, ago = 200, o = {}) => k.at(ago, 'createCustomer', { name, ...o }).id;
  k.baki = (ago, c, amt, paid = 0) => k.at(ago, 'createSale', { customerId: c, amount: tk(amt), paid: tk(paid), method: 'cash' }).id;
  k.pay = (ago, c, amt) => k.at(ago, 'createPayment', { customerId: c, amount: tk(amt), method: 'cash' });
  k.slow = () => k.now(() => k.svc.analytics({}).slow);
  k.days = (c) => { const x = k.slow().find((y) => y.id === c); return x ? x.days : null; };
  k.ages = () => k.now(() => k.svc.report({ from: NOON - DAY, to: NOON + DAY }).dueAging);
  return k;
}
/** the plain way: the khata page's own lines, one by one */
const plain = (k, c) => k.now(() => {
  const st = k.svc.khataStatement({ id: c, from: 0 }); let began = 0, pay = 0;
  for (const r of st.rows) { if (r.balance - r.delta <= 0 && r.balance > 0) began = r.at; if (r.type === 'payment') pay = r.at; }
  return { due: st.closing, days: Math.max(0, dayNo(Date.now()) - dayNo(Math.max(pay, began))), pay };
});

test('never paid and buys every day: counted from the day the baki began', () => {
  const k = shop(), c = k.cust('A');
  for (let d = 20; d >= 0; d--) k.baki(d, c, 10);
  assert.equal(k.days(c), 20); assert.equal(k.slow()[0].lastPayment, null);
});
test('cleared 60 days ago, new baki yesterday: 1 day, in the youngest age', () => {
  const k = shop(), c = k.cust('B');
  k.baki(100, c, 500); k.pay(60, c, 500); k.baki(1, c, 80);
  assert.equal(k.days(c), 1); const a = k.ages(); assert.deepEqual([a.d0, a.n0, a.n30, a.n60, a.n90], [tk(80), 1, 0, 0, 0]);
});
test('paid a part 10 days ago: 10 days, however often goods were taken since', () => {
  const k = shop(), c = k.cust('C');
  k.baki(40, c, 500); k.pay(10, c, 200); k.baki(3, c, 50); k.baki(0, c, 50);
  assert.equal(k.days(c), 10); assert.equal(k.ages().n0, 1);
});
test('a payment that was cancelled is no payment', () => {
  const k = shop(), c = k.cust('D');
  k.baki(45, c, 500); const p = k.pay(5, c, 100); assert.equal(k.days(c), 5);
  k.at(2, 'voidEntry', { entryId: p.id, reason: 'x' });
  assert.equal(k.days(c), 45); const s = k.slow()[0]; assert.equal(s.lastPayment, null); assert.equal(k.ages().n30, 1);
  assert.equal(k.now(() => k.svc.lastPayments())[c], undefined);
});
test('a full payment that was cancelled: the baki goes on from where it began', () => {
  const k = shop(), c = k.cust('D2');
  k.baki(70, c, 300); const p = k.pay(30, c, 300); k.baki(4, c, 20); assert.equal(k.days(c), 4);
  k.at(1, 'voidEntry', { entryId: p.id, reason: 'x' }); assert.equal(k.days(c), 70); assert.equal(k.ages().n60, 1);
});
test('an edited sale counts once, on its own day', () => {
  const k = shop(), c = k.cust('E'), s = k.baki(33, c, 500);
  const e = k.now(() => k.svc.entryDetail({ id: s }).entry);
  k.at(2, 'editSale', { entryId: s, items: [{ name: e.items[0].name, qty: 1, price: tk(700) }], paid: 0, discount: 0, note: '', method: 'cash' });
  assert.equal(k.days(c), 33); assert.equal(k.slow()[0].due, tk(700)); assert.equal(k.ages().d30, tk(700));
});
test('an opening baki, a return that clears it, and change the shop owed', () => {
  const k = shop(), c = k.cust('F', 90, { openingDue: tk(400) }); assert.equal(k.days(c), 90);
  k.at(50, 'createReturn', { customerId: c, amount: tk(400) }); assert.equal(k.days(c), null);
  k.pay(40, c, 100); k.baki(20, c, 60); assert.equal(k.days(c), null); // (the shop still owes 40)
  k.baki(8, c, 90); assert.equal(k.days(c), 8);
  const g = k.cust('G', 30); k.now(() => k.svc.setOpeningBalance({ customerId: g, amount: tk(50), at: NOON - 75 * DAY })); assert.equal(k.days(g), 75);
});
test('a nameless baki linked to a customer keeps its own day; the nameless are not slow payers but are in the ages', () => {
  const k = shop(), c = k.cust('H'), q = k.at(38, 'createQuickBaki', { amount: tk(30) }).id;
  assert.equal(k.slow().length, 0); assert.deepEqual([k.ages().d30, k.ages().n30], [tk(30), 1]);
  k.at(2, 'mergeQuick', { fromId: q, toId: c }); assert.equal(k.days(c), 38);
  k.now(() => assert.equal(k.svc.checkBalances().bad.length, 0));
});
test('a long random shop: the same as the khata page for everyone, kept and read again alike; the ages add up', () => {
  const k = shop(); let sd = 136; const R = (n) => { sd = (sd * 1103515245 + 12345) & 0x7fffffff; return sd % n; };
  const cs = Array.from({ length: 14 }, (_, i) => k.cust('R' + i, 130, R(4) ? {} : { openingDue: tk(10 + R(90)) })), made = [];
  for (let d = 120; d >= 0; d--) {
    for (let j = R(4); j > 0; j--) {
      const c = cs[R(cs.length)], r = R(10);
      if (r < 5) made.push(k.baki(d, c, 5 + R(200), R(3) ? 0 : 5)); else if (r < 8) made.push(k.pay(d, c, 1 + R(300)).id);
      else if (r < 9 && made.length) { const x = made.splice(R(made.length), 1)[0]; k.at(d, 'voidEntry', { entryId: x, reason: 'x' }); } else k.at(d, 'createReturn', { customerId: c, amount: tk(1 + R(40)) });
    }
    if (d % 11 === 0) k.slow(); // (so the kept counts are brought up to date in parts)
  }
  const kept = k.slow(), ages = k.ages(); k.svc._since = null; assert.deepEqual(k.slow(), kept); assert.deepEqual(k.ages(), ages);
  const want = cs.map((c) => [c, plain(k, c)]).filter(([, x]) => x.due > 0);
  assert.equal(kept.length, want.length); assert.ok(want.length > 5);
  for (const [c, x] of want) { const s = kept.find((y) => y.id === c); assert.deepEqual([s.due, s.days, s.lastPayment || 0], [x.due, x.days, x.pay], s.name); }
  assert.deepEqual(kept.map((x) => x.days), kept.map((x) => x.days).sort((a, b) => b - a));
  const owed = k.now(() => k.svc.report({ from: NOON - DAY, to: NOON + DAY })).outstanding;
  assert.equal(ages.d0 + ages.d30 + ages.d60 + ages.d90, owed); assert.equal(ages.n0 + ages.n30 + ages.n60 + ages.n90, want.length);
  const u = k.now(() => k.svc.usageStats()); assert.deepEqual(u.aging, { d0: ages.n0, d30: ages.n30, d60: ages.n60, d90: ages.n90 });
  assert.deepEqual(Object.keys(u).sort(), ['activeCustomers30', 'aging', 'categories', 'customers', 'dueTotal', 'firstRun', 'installId', 'newCustomers30', 'payments30', 'products', 'sales30', 'staff', 'visits30', 'withDue']); // (nothing new is sent)
});
