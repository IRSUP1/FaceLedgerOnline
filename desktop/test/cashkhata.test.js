'use strict';
// b127: a cash sale written on a customer's khata — the due, the promise, the reminder and "অনেকদিন দেয়নি" do not move.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { LocalDB } = require('../src/main/db');
const { Session } = require('../src/main/auth');
const { Service } = require('../src/main/service');
const quiet = { info() {}, warn() {}, error() {} };
const DAY = 86400000;
function shop() {
  const db = new LocalDB(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'flck-')), 'f.db'));
  const svc = new Service(db, { session: new Session(), deviceId: () => 'dev1', licenceState: () => 'active', log: quiet, onChange: () => {} });
  svc.setupOwner({ name: 'Owner', pin: '1234' });
  return { db, svc };
}
const at = (ts, f) => { const real = Date.now; Date.now = () => ts; try { return f(); } finally { Date.now = real; } };
const now = Date.now();
const long = (svc, id) => { const r = svc.todayAsk({}).rows.find((x) => x.id === id); const w = r && r.why.find((x) => x.k === 'long'); return w ? [w.days, w.paidEver] : null; };

test('paid in full on a khata: no promise kept, no reminder closed, the long-unpaid days go on', () => {
  const { svc, db } = shop();
  const id = at(now - 40 * DAY, () => svc.createCustomer({ name: 'A' }).id);
  at(now - 40 * DAY, () => svc.createSale({ customerId: id, amount: 62000, paid: 0 }));
  at(now - 20 * DAY, () => svc.createPayment({ customerId: id, amount: 1000, method: 'cash' }));
  svc.addReminder({ customerId: id, at: now + 2 * DAY, amount: 10000 });
  const before = long(svc, id); assert.deepEqual(before, [20, true]);
  const r = svc.createSale({ customerId: id, amount: 15500, paid: 15500, method: 'cash' });
  assert.equal(r.due, 0); assert.equal(svc.customerRow({ id }).due, 61000);
  assert.deepEqual(long(svc, id), before);
  assert.equal(svc.openReminder({ customerId: id }).amount, 10000);
  assert.equal(svc.promiseOf(db.getRow('customers', id)).paid, 0);
  // a part payment, and a payment, count as before
  svc.createSale({ customerId: id, amount: 15000, paid: 10000, method: 'cash' });
  assert.equal(long(svc, id), null); assert.equal(db.getRow('customers', id).promise_at, null);
  svc.todayAsk({}); assert.equal(svc.openReminder({ customerId: id }), null);
});

test('last_sale: the newest sale that was not cancelled, never a payment', () => {
  const { svc } = shop();
  const id = svc.createCustomer({ name: 'B' }).id; assert.equal(svc.customerRow({ id }).last_sale, null);
  at(now - 3 * DAY, () => svc.createSale({ customerId: id, amount: 5000, paid: 0 }));
  const s = at(now - 2 * DAY, () => svc.createSale({ customerId: id, amount: 5000, paid: 5000 }));
  at(now - DAY, () => svc.createPayment({ customerId: id, amount: 1000, method: 'cash' }));
  assert.equal(svc.customerRow({ id }).last_sale, now - 2 * DAY);
  svc.voidEntry({ entryId: s.id, reason: 'x' }); assert.equal(svc.customerRow({ id }).last_sale, now - 3 * DAY);
});
