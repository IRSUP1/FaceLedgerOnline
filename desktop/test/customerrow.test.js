'use strict';
// b122: svc.customerRow(id) — the very row listCustomers() gives for that customer (after sales, payments, voids, visits).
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
  const db = new LocalDB(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'flcr-')), 'f.db'));
  const session = new Session();
  const svc = new Service(db, { session, deviceId: () => 'dev1', licenceState: () => 'active', log: quiet, onChange: () => {} });
  svc.setupOwner({ name: 'Owner', pin: '1234' });
  return { db, svc };
}

test('customerRow = that customer\'s row of listCustomers, whatever happened on the khata', () => {
  const { svc } = shop();
  const a = svc.createCustomer({ name: 'Karim', phone: '01711000001' }).id;
  const b = svc.createCustomer({ name: 'Rahima', phone: '01711000002' }).id;
  const c = svc.createCustomer({ name: 'Nobody' }).id;
  const s1 = svc.createSale({ customerId: a, items: [{ name: 'Rice', qty: 5, price: 7800 }], paid: 10000 });
  svc.createSale({ customerId: b, amount: 25000, paid: 0 });
  svc.createPayment({ customerId: b, amount: 5000, method: 'cash' });
  svc.createSale({ customerId: a, amount: 12000, paid: 0 });
  svc.voidEntry({ entryId: s1.id, reason: 'test' });
  svc.setPromise({ id: b, at: Date.now() + 86400000, amount: 10000, note: '' });
  const q = svc.createQuickBaki({ amount: 3000, tag: 'red shirt' });
  const all = svc.listCustomers();
  for (const id of [a, b, c, q.id, 'cash-sale']) {
    const want = all.find((r) => r.id === id) || null;
    assert.deepEqual(svc.customerRow({ id }), want, id);
  }
  assert.equal(svc.customerRow({ id: 'no-such-id' }), null);
  assert.equal(svc.customerRow({ id: a }).due, 12000);
  assert.equal(svc.customerRow({ id: b }).due, 20000);
});
