'use strict';
// b043: customers saved with the classic face engine move to the phone engine without losing a face.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { LocalDB } = require('../src/main/db');
const { Session } = require('../src/main/auth');
const { Service } = require('../src/main/service');
const quiet = { info() {}, warn() {}, error() {} };
const vec = (seed) => { let r = seed; const v = []; for (let i = 0; i < 128; i++) { r = (r * 16807) % 2147483647; v.push((r / 2147483647 - 0.5) * 0.1); } return v; };
const near = (v, k) => v.map((x, i) => x + (i === k ? 0.01 : 0));

test('photo codes are provisional; a live code confirms or replaces them; nothing is deleted', () => {
  const db = new LocalDB(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'flf-')), 'f.db'));
  const session = new Session();
  const svc = new Service(db, { session, deviceId: () => 'd', licenceState: () => 'active', log: quiet, onChange: () => {} });
  svc.setupOwner({ name: 'Owner', pin: '1234' });
  const classic = [vec(1), vec(2)];
  const a = svc.createCustomer({ name: 'Old A', descriptors: classic, consent: true }).id;
  const b = svc.createCustomer({ name: 'Old B', descriptors: [vec(3)], consent: true }).id;
  const saved = svc.faces().find((x) => x.id === a).descriptors;
  let st = svc.faceMoveStatus();
  assert.equal(st.waiting.length, 2);
  // A: code from the saved photo → provisional, still waiting for the classic engine too
  const photo = vec(10);
  assert.equal(svc.moveFace({ id: a, descriptor: photo, fromPhoto: true }).provisional, true);
  let f = svc.faces().find((x) => x.id === a);
  assert.equal(f.prov, true); assert.deepEqual(f.sface, [photo]); assert.deepEqual(f.descriptors, saved, 'classic codes kept');
  st = svc.faceMoveStatus();
  assert.equal(st.waiting.length, 1); assert.equal(st.fromPhoto.length, 1);
  assert.equal(svc.moveFace({ id: a, descriptor: vec(11), fromPhoto: true }).moved, false, 'a second photo code is not taken');
  // a live code close to the photo's: both kept, confirmed
  const r = svc.moveFace({ id: a, descriptor: near(photo, 5) });
  assert.equal(r.confirmed, true);
  f = svc.faces().find((x) => x.id === a);
  assert.equal(f.prov, undefined); assert.equal(f.sface.length, 2); assert.deepEqual(f.descriptors, saved);
  // B: photo code far from the real face → the live code replaces it
  svc.moveFace({ id: b, descriptor: vec(20), fromPhoto: true });
  const live = vec(20).map((x) => -x); // clearly another face (distance ≈ 0.65)
  svc.moveFace({ id: b, descriptor: live });
  f = svc.faces().find((x) => x.id === b);
  assert.deepEqual(f.sface, [live]); assert.equal(f.prov, undefined);
  assert.deepEqual(svc.faceMoveStatus(), { waiting: [], fromPhoto: [], total: 2 });
});
