'use strict';
// b042: History, entry details, edit / return / void, khata running balance — all from the entries.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { LocalDB } = require('../src/main/db');
const { Session } = require('../src/main/auth');
const { Service } = require('../src/main/service');
const quiet = { info() {}, warn() {}, error() {} };
const DAY = 86400e3;

function shop() {
  const db = new LocalDB(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'flh-')), 'f.db'));
  const session = new Session();
  const svc = new Service(db, { session, deviceId: () => 'dev1', licenceState: () => 'active', log: quiet, onChange: () => {} });
  svc.setupOwner({ name: 'Owner', pin: '1234' });
  return { db, session, svc };
}
const backdate = (db, id, ts) => db.run('UPDATE entries SET created_at = ? WHERE id = ?', ts, id);
const ok = (svc) => { const r = svc.checkBalances(); assert.deepEqual(r.bad, [], JSON.stringify(r.bad)); return r; };

test('history: kinds, filters, search by item / Bangla / amount / number, totals and day headers', () => {
  const { svc, db } = shop();
  svc.saveProduct({ nameEn: 'Soybean Oil 1L', nameBn: 'সয়াবিন তেল ১ লিটার', price: 19000, unit: 'pcs' });
  const oil = svc.listProducts().find((p) => p.name_en === 'Soybean Oil 1L');
  const karim = svc.createCustomer({ name: 'Karim Mia', phone: '01711000001' }).id;
  const s1 = svc.createSale({ customerId: 'cash-sale', items: [{ name: 'Lux Soap', qty: 2, price: 6000 }], paid: 12000 });
  const s2 = svc.createSale({ customerId: karim, items: [{ name: oil.name, productId: oil.id, qty: 2, price: 19000 }, { name: 'Salt', qty: 1, price: 4500 }], paid: 10000, method: 'cash' });
  const p1 = svc.createPayment({ customerId: karim, amount: 5000, method: 'bkash' });
  const q = svc.createQuickBaki({ items: [{ name: 'Biscuit', qty: 1, price: 2000 }], paid: 0, tag: 'red shirt' });
  backdate(db, s1.id, Date.now() - DAY); // yesterday
  const all = svc.history({ from: 0 });
  assert.equal(all.count, 4);
  assert.deepEqual(all.rows.map((r) => r.kind).sort(), ['baki', 'baki', 'cash', 'received']);
  assert.equal(all.rows.at(-1).id, s1.id, 'newest first');
  const sale2 = all.rows.find((r) => r.id === s2.id);
  assert.equal(sale2.no, 2); assert.equal(sale2.name, 'Karim Mia'); assert.equal(sale2.amount, 42500);
  const qrow = all.rows.find((r) => r.id === q.entryId);
  assert.ok(qrow.quick); assert.equal(qrow.tag, 'red shirt');
  assert.equal(all.summary.sales, 12000 + 42500 + 2000);
  assert.equal(all.summary.cash, 12000 + 10000);
  assert.equal(all.summary.baki, 32500 + 2000);
  assert.equal(all.summary.received, 5000);
  assert.equal(Object.keys(all.days).length, 2);
  // type chips
  assert.deepEqual(svc.history({ from: 0, type: 'cash' }).rows.map((r) => r.id), [s1.id]);
  assert.deepEqual(svc.history({ from: 0, type: 'received' }).rows.map((r) => r.id), [p1.id]);
  assert.equal(svc.history({ from: 0, type: 'baki' }).count, 2);
  // search: item (English, Bangla, Banglish), customer, tag, amount, sale number
  const find = (q) => svc.history({ from: 0, q }).rows.map((r) => r.id);
  assert.deepEqual(find('soybean'), [s2.id]);
  assert.deepEqual(find('সয়াবিন'), [s2.id]);
  assert.deepEqual(find('soyabin'), [s2.id]);
  assert.deepEqual(find('karim'), [p1.id, s2.id]);
  assert.deepEqual(find('red shirt'), [q.entryId]);
  assert.deepEqual(find('425'), [s2.id]);
  assert.deepEqual(find('৪২৫'), [s2.id]);
  assert.deepEqual(find('#1'), [s1.id]);
  assert.deepEqual(find('lux'), [s1.id]);
  // date range: only today
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  assert.equal(svc.history({ from: d0.getTime(), to: d0.getTime() + DAY }).count, 3);
  ok(svc);
});

test('details, edit, return by item, void: stock, baki and the running balance stay right', () => {
  const { svc } = shop();
  const rice = svc.saveProduct({ nameEn: 'Rice 5kg', price: 40000, unit: 'pcs' }).id;
  svc.adjustStock({ productId: rice, qty: 10, reason: 'count' });
  const stock = () => svc.stockLevels()[rice];
  const c = svc.createCustomer({ name: 'Rahima', openingDue: 10000 }).id;
  const s = svc.createSale({ customerId: c, items: [{ name: 'Rice 5kg', productId: rice, qty: 3, price: 40000 }, { name: 'Egg', qty: 12, price: 1200 }], paid: 50000, method: 'nagad' });
  const owes = () => svc.getCustomer({ id: c }).due;
  assert.equal(stock(), 7);
  assert.equal(owes(), 10000 + 134400 - 50000);
  let d = svc.entryDetail({ id: s.id });
  assert.equal(d.no, 1); assert.equal(d.staff, 'Owner'); assert.equal(d.customer.name, 'Rahima'); assert.equal(d.customer.due, owes());
  assert.deepEqual(d.returnable, [3, 12]);
  assert.deepEqual(d.balance, { before: 10000, after: 94400 });
  // edit: 2 bags instead of 3; the number and date stay, the old one is kept as "edited"
  const e = svc.editSale({ entryId: s.id, items: [{ name: 'Rice 5kg', productId: rice, qty: 2, price: 40000 }, { name: 'Egg', qty: 12, price: 1200 }], paid: 50000, method: 'nagad' });
  assert.equal(stock(), 8);
  assert.equal(owes(), 10000 + 94400 - 50000);
  d = svc.entryDetail({ id: e.id });
  assert.equal(d.no, 1); assert.equal(d.entry.created_at, svc.entryDetail({ id: s.id }).entry.created_at);
  assert.equal(d.edited.prevId, s.id); assert.equal(d.edited.by, 'Owner');
  assert.equal(svc.entryDetail({ id: s.id }).replaced.by, e.id);
  const h = svc.history({ from: 0 });
  assert.ok(!h.rows.some((r) => r.id === s.id), 'the old version is not a second row');
  assert.ok(h.rows.find((r) => r.id === e.id).edited);
  assert.throws(() => svc.editSale({ entryId: s.id, items: [{ name: 'X', qty: 1, price: 1 }] }), /already/);
  ok(svc);
  // return one bag: stock up, baki down
  const r = svc.returnItems({ saleId: e.id, lines: [{ line: 0, qty: 1 }] });
  assert.equal(r.amount, 40000); assert.equal(r.refunded, 0);
  assert.equal(stock(), 9);
  assert.equal(owes(), 54400 - 40000);
  assert.deepEqual(svc.entryDetail({ id: e.id }).returnable, [1, 12]);
  assert.throws(() => svc.returnItems({ saleId: e.id, lines: [{ line: 0, qty: 2 }] }), /More than/);
  assert.throws(() => svc.editSale({ entryId: e.id, items: [{ name: 'X', qty: 1, price: 1 }] }), /returned/);
  let st = svc.khataStatement({ id: c, from: 0 });
  assert.equal(st.closing, owes()); assert.equal(st.rows.at(-1).balance, owes());
  assert.deepEqual(st.rows.map((x) => x.type), ['adjust', 'sale', 'return']);
  ok(svc);
  // void the sale: its return goes with it, all goods back, only the opening baki left
  svc.voidEntry({ entryId: e.id, reason: 'wrong customer' });
  assert.equal(stock(), 10);
  assert.equal(owes(), 10000);
  st = svc.khataStatement({ id: c, from: 0 });
  assert.equal(st.rows.length, 1);
  const sv = svc.khataStatement({ id: c, from: 0, showVoided: true });
  assert.equal(sv.rows.length, 3); assert.equal(sv.closing, 10000);
  const h2 = svc.history({ from: 0 });
  assert.ok(h2.rows.find((x) => x.id === e.id).voided);
  assert.equal(svc.history({ from: 0, type: 'baki' }).count, 1, 'voided rows only under All');
  assert.equal(h2.summary.sales, 0);
  ok(svc);
});

test('cash sale return refunds cash; voiding a return takes the goods out again', () => {
  const { svc } = shop();
  const soap = svc.saveProduct({ nameEn: 'Lux', price: 6000 }).id;
  svc.adjustStock({ productId: soap, qty: 5, reason: 'count' });
  const s = svc.createSale({ customerId: 'cash-sale', items: [{ name: 'Lux', productId: soap, qty: 2, price: 6000 }], discount: 2000, paid: 10000 });
  const r = svc.returnItems({ saleId: s.id, lines: [{ line: 0, qty: 1 }] });
  assert.equal(r.amount, 5000, 'the discount is shared across the items'); assert.equal(r.refunded, 5000);
  assert.equal(svc.stockLevels()[soap], 4);
  svc.voidEntry({ entryId: r.id, reason: 'mistake' });
  assert.equal(svc.stockLevels()[soap], 3);
  assert.deepEqual(svc.entryDetail({ id: s.id }).returnable, [2]);
});

test('quick baki: shows its tag, and once linked its entries are on that customer\'s khata', () => {
  const { svc, db } = shop();
  const c = svc.createCustomer({ name: 'Jamal' }).id;
  const s0 = svc.createSale({ customerId: c, items: [{ name: 'Tea', qty: 1, price: 3000 }], paid: 0 });
  backdate(db, s0.id, Date.now() - 10 * DAY);
  const q = svc.createQuickBaki({ items: [{ name: 'Sugar', qty: 1, price: 13000 }], paid: 3000, tag: 'tall man' });
  backdate(db, q.entryId, Date.now() - 5 * DAY);
  svc.mergeQuick({ fromId: q.id, toId: c });
  const st = svc.khataStatement({ id: c, from: 0 });
  assert.deepEqual(st.rows.map((x) => x.type), ['sale', 'sale'], 'the quick sale, not a "moved" line');
  assert.equal(st.rows[1].quickTag, 'tall man');
  assert.equal(st.closing, 13000); assert.equal(st.owes, 13000);
  const row = svc.history({ from: 0 }).rows.find((x) => x.id === q.entryId);
  assert.equal(row.customerId, c); assert.equal(row.name, 'Jamal'); assert.equal(row.tag, 'tall man');
  assert.equal(svc.history({ from: 0 }).count, 2, 'the transfer lines are not shown');
  const d = svc.entryDetail({ id: q.entryId });
  assert.equal(d.customer.id, c); assert.equal(d.customer.due, 13000);
  assert.throws(() => svc.voidEntry({ entryId: q.entryId, reason: 'x' }), /khata/);
  // a period that starts after the first sale opens with that baki
  const p = svc.khataStatement({ id: c, from: Date.now() - 7 * DAY });
  assert.equal(p.opening, 3000); assert.equal(p.rows.length, 1); assert.equal(p.closing, 13000);
  assert.equal(p.took, 13000); assert.equal(p.paid, 3000); assert.equal(p.net, 10000);
  ok(svc);
});

test('supplier dena statement: bought +, paid −, running balance', () => {
  const { svc } = shop();
  const sup = svc.saveSupplier({ name: 'ACI' }).id;
  svc.createPurchase({ supplierId: sup, items: [{ name: 'Salt', qty: 10, cost: 3000 }], paid: 10000 });
  svc.paySupplier({ supplierId: sup, amount: 5000, method: 'cash' });
  const st = svc.supplierStatement({ id: sup, from: 0 });
  assert.deepEqual(st.rows.map((r) => r.balance), [20000, 15000]);
  assert.equal(st.closing, st.owed);
  ok(svc);
});

test('history stays fast with 12,000 entries', () => {
  const { svc, db } = shop();
  const ids = [];
  for (let i = 0; i < 300; i++) ids.push(svc.createCustomer({ name: 'Customer ' + i }).id);
  const now = Date.now();
  db.tx(() => {
    for (let i = 0; i < 12000; i++) {
      const at = now - Math.floor(i / 130) * DAY - (i % 130) * 60000;
      const cust = i % 3 === 0 ? 'cash-sale' : ids[i % 300];
      const items = JSON.stringify([{ name: ['Rice', 'Oil', 'Salt', 'Lux', 'Tea'][i % 5], qty: 1, price: 5000 + (i % 7) * 100, product_id: 'p' + (i % 5) }]);
      const total = 5000 + (i % 7) * 100;
      db.run(`INSERT INTO entries (id, created_at, updated_at, deleted, dirty, customer_id, type, items, total, paid, staff_id) VALUES (?, ?, ?, 0, 0, ?, 'sale', ?, ?, ?, '')`,
        crypto.randomUUID(), at, at, cust, items, total, cust === 'cash-sale' ? total : i % 2 ? 0 : total);
    }
  });
  let t0 = Date.now();
  const r = svc.history({ from: 0, limit: 50 });
  const t1 = Date.now() - t0;
  assert.equal(r.count, 12000); assert.equal(r.rows.length, 50); assert.ok(r.more);
  t0 = Date.now(); const next = svc.history({ from: 0, offset: 50, limit: 50 }); const t2 = Date.now() - t0;
  assert.notEqual(next.rows[0].id, r.rows[0].id);
  t0 = Date.now(); const sr = svc.history({ from: 0, q: 'oil' }); const t3 = Date.now() - t0;
  assert.equal(sr.count, 2400);
  t0 = Date.now(); const day = svc.history({ from: now - DAY, to: now + 1 }); const t4 = Date.now() - t0;
  assert.ok(day.count > 0 && day.count < 300);
  console.log(`    all-time page ${t1} ms · next page ${t2} ms · search ${t3} ms · one day ${t4} ms`);
  assert.ok(t1 < 1500 && t2 < 1500 && t3 < 3000 && t4 < 300, 'fast enough');
  ok(svc);
});
