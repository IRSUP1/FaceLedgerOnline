'use strict';
// b037: supplier dena, close the day, sell by taka, baki limit, reorder list — the numbers must agree.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { LocalDB } = require('../src/main/db');
const { Session } = require('../src/main/auth');
const { Service } = require('../src/main/service');
const quiet = { info() {}, warn() {}, error() {} };

function shop() {
  const db = new LocalDB(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'flb-')), 'f.db'));
  const session = new Session();
  const svc = new Service(db, { session, deviceId: () => 'dev1', licenceState: () => 'active', log: quiet, onChange: () => {} });
  svc.setupOwner({ name: 'Owner', pin: '1234' });
  return { db, session, svc };
}
const today = () => new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10);

test('buy on credit, pay supplier, sell, close the day: stock, dena and cash agree', () => {
  const { svc, db } = shop();
  const { id: sup } = svc.saveSupplier({ name: 'Rahim Traders', phone: '01711000000', visit: 'ACI DSR · comes Sunday' });
  const due = Date.now() + 5 * 86400e3;
  const p = svc.createPurchase({ supplierId: sup, items: [{ name: 'ACI Salt 1kg', qty: 20, cost: 3800 }, { name: 'Soybean oil', qty: 10, cost: 17000, unit: 'L' }], paid: 20000, method: 'cash', dueAt: due });
  assert.equal(p.total, 20 * 3800 + 10 * 17000);
  const salt = svc.listProducts().find((x) => x.name === 'ACI Salt 1kg');
  assert.equal(salt.cost, 3800);
  assert.equal(salt.supplier_id, sup);
  assert.equal(svc.stockLevels()[salt.id], 20);
  let S = svc.getSupplier({ id: sup });
  assert.equal(S.owed, p.total - 20000);
  assert.equal(S.nextDue, due);
  assert.equal(S.supplier.visit, 'ACI DSR · comes Sunday');
  // a second purchase updates the cost to the latest buying price
  svc.createPurchase({ supplierId: sup, items: [{ name: 'ACI Salt 1kg', qty: 5, cost: 4000, productId: salt.id }], paid: 0 });
  assert.equal(svc.listProducts().find((x) => x.id === salt.id).cost, 4000);
  assert.equal(svc.stockLevels()[salt.id], 25);
  // pay by bKash: dena goes down, the drawer does not
  svc.paySupplier({ supplierId: sup, amount: 10000, method: 'bkash' });
  svc.paySupplier({ supplierId: sup, amount: 5000, method: 'cash' });
  S = svc.getSupplier({ id: sup });
  assert.equal(S.owed, p.total + 20000 - 20000 - 15000);
  assert.equal(svc.totalDena(), S.owed);

  // sales by method
  const { id: cid } = svc.createCustomer({ name: 'Karim' });
  svc.createSale({ customerId: 'cash-sale', items: [{ name: 'ACI Salt 1kg', qty: 2, price: 5000, productId: salt.id }], paid: 10000, method: 'cash' });
  svc.createSale({ customerId: 'cash-sale', items: [{ name: 'ACI Salt 1kg', qty: 1, price: 5000, productId: salt.id }], paid: 5000, method: 'bkash' });
  svc.createSale({ customerId: cid, items: [{ name: 'ACI Salt 1kg', qty: 1, price: 5000, productId: salt.id }], paid: 1000, method: 'cash' });
  svc.createPayment({ customerId: cid, amount: 2000, method: 'cash' });
  svc.createPayment({ customerId: cid, amount: 1000, method: 'nagad' });
  svc.addExpense({ amount: 3000, category: 'Tea', method: 'cash' });
  svc.addExpense({ amount: 7000, category: 'Bill', method: 'bkash' });
  assert.equal(svc.stockLevels()[salt.id], 21);

  const d = svc.dayCash({});
  assert.equal(d.cashSales, 11000);
  assert.equal(d.bakiCash, 2000);
  assert.equal(d.expensesCash, 3000);
  assert.equal(d.supplierCash, 20000 + 5000);
  assert.equal(d.digital, 5000 + 1000);
  assert.equal(d.opening, 0);
  assert.equal(d.expected, 0 + 11000 + 2000 - 3000 - 25000);
  assert.equal(d.dena, S.owed);
  const rep = svc.report({ from: Date.now() - 86400e3, to: Date.now() + 1000 });
  assert.equal(rep.cash.in, 13000);
  assert.equal(rep.cash.expenses, 3000);
  assert.equal(rep.cash.suppliers, 25000);
  assert.equal(rep.cash.net, d.expected - d.opening);
  assert.equal(rep.cash.digital, 6000);
  assert.equal(rep.dena, S.owed);

  // close: counted 500 less -> short
  const r = svc.closeDay({ counted: d.expected + 50000 - 500, opening: 50000, note: 'tea money' });
  assert.equal(r.expected, d.expected + 50000);
  assert.equal(r.diff, -500);
  assert.throws(() => svc.closeDay({ counted: 1 }), /already closed/);
  const c = svc.dayClosings({});
  assert.equal(c.length, 1); assert.equal(c[0].diff, -500);
  // tomorrow opens with today's count
  const tomorrow = new Date(Date.now() + 6 * 3600e3 + 86400e3).toISOString().slice(0, 10);
  assert.equal(svc.dayCash({ day: tomorrow }).opening, d.expected + 50000 - 500);
  // reopen: owner only
  svc.saveStaff({ name: 'Helper', role: 'cashier', pin: '5555' });
  const helper = svc.staffForLogin().find((x) => x.name === 'Helper');
  svc.logout(); svc.login({ staffId: helper.id, pin: '5555' });
  assert.throws(() => svc.reopenDay({ day: today() }), /permission|allowed|not/i);
  // a Helper can buy stock and close a day
  svc.createPurchase({ supplierId: sup, items: [{ name: 'ACI Salt 1kg', qty: 1, cost: 4000, productId: salt.id }], paid: 0 });
  assert.throws(() => svc.voidPurchase({ purchaseId: p.id, reason: 'x' }), /permission|allowed|not/i);
  svc.logout(); svc.login({ staffId: svc.staffForLogin().find((x) => x.role === 'owner').id, pin: '1234' });
  svc.reopenDay({ day: today() });
  assert.equal(svc.dayCash({}).closed, null);
  assert.ok(db);
});

test('edit / void a purchase keeps stock and dena right', () => {
  const { svc } = shop();
  const { id: sup } = svc.saveSupplier({ name: 'Ma Store' });
  const p = svc.createPurchase({ supplierId: sup, items: [{ name: 'Sugar', qty: 10, cost: 12000, unit: 'kg' }], paid: 0 });
  const pid = svc.listProducts().find((x) => x.name === 'Sugar').id;
  svc.editPurchase({ purchaseId: p.id, items: [{ name: 'Sugar', qty: 8, cost: 12500, productId: pid }], paid: 10000, method: 'cash' });
  assert.equal(svc.stockLevels()[pid], 8);
  assert.equal(svc.getSupplier({ id: sup }).owed, 8 * 12500 - 10000);
  const pay = svc.paySupplier({ supplierId: sup, amount: 5000, method: 'cash' });
  svc.editPurchase({ purchaseId: pay.id, amount: 6000, method: 'rocket' });
  assert.equal(svc.getSupplier({ id: sup }).owed, 8 * 12500 - 10000 - 6000);
  const led = svc.getSupplier({ id: sup }).ledger.find((e) => e.type === 'payment' && !svc.getSupplier({ id: sup }).voided.includes(e.id));
  assert.equal(led.method, 'rocket');
});

test('sell by taka: the line is exactly the taka typed, stock goes down by the quantity', () => {
  const { svc } = shop();
  svc.saveProduct({ name: 'Soybean oil', price: 18000, unit: 'L', loose: true });
  const oil = svc.listProducts()[0];
  assert.equal(oil.loose, 1);
  svc.adjustStock({ productId: oil.id, qty: 5 });
  const r = svc.createSale({ customerId: 'cash-sale', items: [{ name: oil.name, productId: oil.id, qty: 0.111, price: 18000, taka: 2000 }], paid: 2000, method: 'cash' });
  assert.equal(r.total, 2000);
  assert.equal(Math.round(svc.stockLevels()[oil.id] * 1000), 5000 - 111);
  for (const taka of [1000, 2000, 5000, 10000, 3300, 700]) {
    const x = svc.createSale({ customerId: 'cash-sale', items: [{ name: oil.name, productId: oil.id, qty: 1, price: 18000, taka }], paid: taka });
    assert.equal(x.total, taka);
  }
});

test('baki limit: warns, Helpers can be blocked, shop default applies', () => {
  const { svc } = shop();
  const { id: cid } = svc.createCustomer({ name: 'Jamal' });
  svc.updateCustomer({ id: cid, creditLimit: 100000 });
  svc.createSale({ customerId: cid, items: [{ name: 'Rice', qty: 1, price: 80000 }], paid: 0 });
  const chk = svc.checkLimit({ customerId: cid, add: 30000 });
  assert.deepEqual([chk.owes, chk.add, chk.limit, chk.after, chk.over], [80000, 30000, 100000, 110000, 10000]);
  assert.throws(() => svc.createSale({ customerId: cid, items: [{ name: 'Dal', qty: 1, price: 30000 }], paid: 0 }), (e) => e.code === 'over_limit');
  svc.createSale({ customerId: cid, items: [{ name: 'Dal', qty: 1, price: 30000 }], paid: 0, overLimit: true });
  // shop default for a customer without their own limit
  const { id: c2 } = svc.createCustomer({ name: 'Nobi' });
  assert.equal(svc.checkLimit({ customerId: c2, add: 1e6 }).limit, 0);
  svc.saveSettings({ key: 'credit', value: { defaultLimit: 50000, helperBlock: true } });
  assert.equal(svc.checkLimit({ customerId: c2, add: 60000 }).over, 10000);
  svc.saveStaff({ name: 'Helper', role: 'cashier', pin: '5555' });
  svc.logout(); svc.login({ staffId: svc.staffForLogin().find((x) => x.name === 'Helper').id, pin: '5555' });
  assert.equal(svc.checkLimit({ customerId: c2, add: 60000 }).blocked, true);
  assert.throws(() => svc.createSale({ customerId: c2, items: [{ name: 'Rice', qty: 1, price: 60000 }], paid: 0, overLimit: true }), /owner/i);
  // paying in cash is never limited
  svc.createSale({ customerId: c2, items: [{ name: 'Rice', qty: 1, price: 60000 }], paid: 60000 });
});

test('reorder list: low items by supplier, suggestion from 14 days of sales, pack rounding, mark ordered', () => {
  const { svc } = shop();
  const { id: sup } = svc.saveSupplier({ name: 'Rahim Traders', phone: '01711000000' });
  svc.createPurchase({ supplierId: sup, items: [{ name: 'Salt', qty: 12, cost: 3800 }, { name: 'Soap', qty: 30, cost: 4000 }], paid: 0 });
  const salt = svc.listProducts().find((x) => x.name === 'Salt');
  svc.saveProduct({ id: salt.id, name: 'Salt', reorder: 5, pack: 12 });
  svc.saveProduct({ name: 'Matches', price: 200 });
  const mid = svc.listProducts().find((x) => x.name === 'Matches').id;
  svc.adjustStock({ productId: mid, qty: 1 });
  svc.createSale({ customerId: 'cash-sale', items: [{ name: 'Matches', qty: 1, price: 200, productId: mid }], paid: 200 }); // now 0 left
  for (let i = 0; i < 10; i++) svc.createSale({ customerId: 'cash-sale', items: [{ name: 'Salt', qty: 1, price: 5000, productId: salt.id }], paid: 5000 });
  const r = svc.reorderList();
  const g = r.groups.find((x) => x.supplier_id === sup);
  const it = g.items.find((x) => x.id === salt.id);
  assert.equal(it.stock, 2);
  assert.equal(it.suggest, 12); // 10 sold - 2 left = 8 -> one pack of 12
  assert.ok(!g.items.find((x) => x.name === 'Soap'));
  const none = r.groups.find((x) => !x.supplier_id);
  assert.ok(none && none.items.find((x) => x.name === 'Matches'));
  svc.markOrdered({ ids: [salt.id] });
  assert.ok(!svc.reorderList().groups.flatMap((x) => x.items).find((x) => x.id === salt.id));
  svc.createPurchase({ supplierId: sup, items: [{ name: 'Salt', qty: 1, cost: 3800, productId: salt.id }], paid: 0 }); // received: shows again if still low
  assert.ok(svc.reorderList().groups.flatMap((x) => x.items).find((x) => x.id === salt.id));
});

test('adding products: name + price only, duplicates found by either name or barcode, needs-name list', () => {
  const { svc } = shop();
  const r = svc.addProducts({ items: [{ nameEn: 'Teer Soybean Oil 1 L', nameBn: 'তীর সয়াবিন তেল ১ লিটার', price: 19000 }, { nameBn: 'আদা', price: 22000, unit: 'kg', loose: true }, { nameEn: 'No price', price: 0 }, { nameEn: 'teer soybean oil 1 l', price: 1 }] });
  assert.equal(r.added.length, 2);
  assert.deepEqual(r.skipped.map((x) => x.why), ['invalid', 'exists']);
  assert.equal(svc.findDuplicate({ names: ['তীর সয়াবিন তেল ১ লিটার'] }).name, 'Teer Soybean Oil 1 L');
  svc.saveProduct({ nameEn: 'Lux', price: 6500, barcode: '0123456789012' });
  assert.equal(svc.findDuplicate({ names: ['x'], barcode: '123456789012' }).name, 'Lux');
  assert.equal(svc.findDuplicate({ names: ['Nothing'] }), null);
  const a = svc.needsAdd({ barcode: '8941100519999' });
  assert.equal(svc.needsAdd({ barcode: '8941100519999' }).dup, true);
  assert.equal(svc.needsList().length, 1);
  svc.needsRemove({ id: a.id });
  assert.equal(svc.needsList().length, 0);
  // a product without cost or stock still sells
  const p = svc.listProducts().find((x) => x.name_bn === 'আদা');
  assert.equal(svc.createSale({ customerId: 'cash-sale', items: [{ name: p.name, productId: p.id, qty: 0.25, price: p.price }], paid: 5500 }).total, 5500);
});
