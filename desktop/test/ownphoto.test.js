'use strict';
// b126: a plain customer photo (photo_own = 1) — apart from the face data: what adds, keeps, moves and removes it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { LocalDB } = require('../src/main/db');
const { Session } = require('../src/main/auth');
const { Service } = require('../src/main/service');
const quiet = { info() {}, warn() {}, error() {} };
const J = 'data:image/jpeg;base64,/9j/AAAA', K = 'data:image/jpeg;base64,/9j/BBBB';
const V = (n) => Array.from({ length: 128 }, (_, i) => Math.sin(i * n) / 10);
const DAY = 86400000;

function shop() {
  const db = new LocalDB(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'flph-')), 'f.db'));
  const session = new Session();
  const svc = new Service(db, { session, deviceId: () => 'dev1', licenceState: () => 'active', log: quiet, onChange: () => {} });
  svc.setupOwner({ name: 'Owner', pin: '1234' });
  return { db, svc, row: (id) => db.getRow('customers', id) };
}
const at = (ts, f) => { const real = Date.now; Date.now = () => ts; try { return f(); } finally { Date.now = real; } };

test('createCustomer keeps a plain photo: photo_own 1, no face data, no consent; a face photo as before', () => {
  const { svc, row } = shop();
  const a = row(svc.createCustomer({ name: 'A', photo: J }).id);
  assert.equal(a.photo, J); assert.equal(a.photo_own, 1); assert.ok(!a.consent_at); assert.ok(!a.descriptors && !a.sface);
  const b = row(svc.createCustomer({ name: 'B', photo: J, sface: [V(1)], consent: true }).id);
  assert.equal(b.photo, J); assert.ok(!b.photo_own); assert.ok(b.consent_at);
  assert.throws(() => svc.createCustomer({ name: 'C', photo: 'data:image/png;base64,AAAA' }), /cannot be saved/);
  assert.throws(() => svc.createCustomer({ name: 'C', photo: 'data:image/jpeg;base64,' + 'A'.repeat(80000) }), /cannot be saved/);
});

test('setCustomerPhoto: add, change, remove, and who may', () => {
  const { svc, row } = shop();
  const a = svc.createCustomer({ name: 'A' }).id;
  svc.setCustomerPhoto({ id: a, photo: J }); assert.equal(row(a).photo_own, 1);
  svc.setCustomerPhoto({ id: a, photo: K }); assert.equal(row(a).photo, K);
  svc.setCustomerPhoto({ id: a, photo: '' }); assert.equal(row(a).photo, ''); assert.ok(!row(a).photo_own);
  assert.deepEqual(svc.auditLog({}).filter((x) => x.action === 'customer.photo').map((x) => JSON.parse(x.detail).did).sort(), ['added', 'changed', 'removed']);
  assert.throws(() => svc.setCustomerPhoto({ id: a, photo: 'x' }), /cannot be saved/);
  svc.saveStaff({ name: 'Roni', role: 'cashier', pin: '4321' });
  svc.login({ staffId: svc.listStaff().find((s) => s.name === 'Roni').id, pin: '4321' });
  svc.setCustomerPhoto({ id: a, photo: J }); assert.equal(row(a).photo, J);
  assert.throws(() => svc.setCustomerPhoto({ id: a, photo: K })); assert.throws(() => svc.setCustomerPhoto({ id: a, photo: '' }));
  assert.equal(row(a).photo, J);
});

test('addFace leaves a plain photo unless asked; removeFace keeps it, and deletes a face photo', () => {
  const { svc, row } = shop();
  const a = svc.createCustomer({ name: 'A', photo: J }).id, b = svc.createCustomer({ name: 'B', photo: J, sface: [V(1)], consent: true }).id;
  svc.addFace({ id: a, sface: [V(2)], photo: K, setPhoto: false, consent: true });
  assert.equal(row(a).photo, J); assert.equal(row(a).photo_own, 1); assert.ok(row(a).consent_at);
  svc.removeFace({ id: a }); assert.equal(row(a).photo, J); assert.equal(row(a).photo_own, 1); assert.ok(!row(a).sface && !row(a).consent_at);
  svc.removeFace({ id: b }); assert.equal(row(b).photo, '');
  svc.addFace({ id: a, sface: [V(2)], photo: K, setPhoto: true, consent: true }); assert.equal(row(a).photo, K); assert.ok(!row(a).photo_own);
});

test('the clean-up of old face data keeps plain photos, never counts them, and still deletes face photos', () => {
  const { svc, row } = shop(); const old = Date.now() - 400 * DAY;
  const [a, b, c] = at(old, () => [svc.createCustomer({ name: 'A', photo: J }).id, svc.createCustomer({ name: 'B', photo: J, sface: [V(1)], consent: true }).id, svc.createCustomer({ name: 'C', photo: J }).id]);
  at(old + 1000, () => svc.addFace({ id: c, sface: [V(3)], photo: K, consent: true }));
  svc.saveSettings({ key: 'privacy', value: { faceRetentionMonths: '6' } }); // (the clean-up runs at once)
  assert.equal(svc.auditLog({}).filter((x) => x.action === 'privacy.face_purged').length, 2); assert.equal(svc.purgeExpiredFaces().purged, 0);
  assert.equal(row(a).photo, J); assert.equal(row(b).photo, ''); assert.ok(!row(b).sface);
  assert.equal(row(c).photo, J); assert.equal(row(c).photo_own, 1); assert.ok(!row(c).sface && !row(c).consent_at);
});

test('a plain photo is never used to make a face code', () => {
  const { svc, row } = shop();
  const a = svc.createCustomer({ name: 'A', photo: J, descriptors: [V(1)], consent: true }).id;
  svc.setCustomerPhoto({ id: a, photo: K });
  assert.deepEqual(svc.moveFace({ id: a, descriptor: V(1), fromPhoto: true }), { moved: false }); assert.ok(!row(a).sface);
});

test('linking a nameless customer moves its plain photo (only to one without), undo brings it back; deleting deletes', () => {
  const { svc, row } = shop();
  const q = svc.createQuickBaki({ amount: 5000, tag: 'cap' }).id; svc.setCustomerPhoto({ id: q, photo: J });
  const a = svc.createCustomer({ name: 'A' }).id;
  svc.mergeQuick({ fromId: q, toId: a }); assert.equal(row(a).photo, J); assert.equal(row(a).photo_own, 1); assert.equal(row(q).photo, '');
  svc.unmergeQuick({ fromId: q }); assert.equal(row(a).photo, ''); assert.equal(row(q).photo, J);
  const b = svc.createCustomer({ name: 'B', photo: K }).id; svc.mergeQuick({ fromId: q, toId: b }); assert.equal(row(b).photo, K);
  svc.deleteCustomer({ id: b }); assert.equal(row(b).photo, ''); assert.ok(!row(b).photo_own);
});
