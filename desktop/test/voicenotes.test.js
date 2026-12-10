'use strict';
// b083: ভয়েস নোট — the list, one note, হিসাব, heard / done, links to sales, delete + undo, staff permission.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { LocalDB } = require('../src/main/db');
const { Session } = require('../src/main/auth');
const { Service } = require('../src/main/service');
const C = require('../src/shared/calc');
const quiet = { info() {}, warn() {}, error() {} };

function shop() {
  const db = new LocalDB(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'flv-')), 'f.db'));
  const session = new Session();
  const svc = new Service(db, { session, deviceId: () => 'dev1', licenceState: () => 'active', log: quiet, onChange: () => {} });
  svc.setupOwner({ name: 'Owner', pin: '1234' });
  return { db, session, svc };
}

test('voice notes: create, list by status, search, heard, done, link, delete + undo', () => {
  const { svc, db } = shop();
  const a = svc.createVoiceNote({ id: 'vn_a', ms: 35000, file: 'vn_a' });
  svc.createVoiceNote({ id: 'vn_b', ms: 72000, file: 'vn_b' });
  assert.equal(a.status, 'new');
  assert.equal(svc.createVoiceNote({ id: 'vn_a', ms: 36000 }).ms, 36000, 'the same id again: only the length changes');
  let info = svc.voiceNotesInfo();
  assert.equal(info.unheard, 2); assert.equal(info.total, 2); assert.equal(info.allowed, true);
  svc.updateVoiceNote({ id: 'vn_b', title: 'মাল অর্ডার', text: 'চাল ২ বস্তা, তেল ১ কার্টন\nডাল ৫ কেজি', calc: ['১৫০০×২ + ২২০০ + ১৪০×৫'] });
  assert.equal(svc.listVoiceNotes({ q: 'dal' }).notes.map((n) => n.id).join(), 'vn_b', 'Banglish finds the Bangla text');
  assert.equal(svc.listVoiceNotes({ q: 'মাল' }).notes[0].line, 'চাল ২ বস্তা, তেল ১ কার্টন');
  svc.markVoiceNoteHeard({ id: 'vn_a' });
  assert.equal(svc.voiceNotesInfo().unheard, 1);
  assert.deepEqual(svc.listVoiceNotes({ filter: 'new' }).notes.map((n) => n.id), ['vn_b']);
  svc.updateVoiceNote({ id: 'vn_b', status: 'done' });
  assert.equal(svc.markVoiceNoteHeard({ id: 'vn_b' }).status, 'done', 'a done note stays done');
  const total = C.evaluate(svc.getVoiceNote({ id: 'vn_b' }).calc[0]);
  assert.equal(total, 5900);
  const k = svc.createCustomer({ name: 'Karim', phone: '01711000001' }).id;
  const s = svc.createSale({ customerId: k, items: [{ name: 'মাল অর্ডার', qty: 1, price: total * 100 }], paid: 0 });
  const n = svc.linkVoiceNote({ id: 'vn_b', entryId: s.id });
  assert.equal(n.tx.length, 1); assert.equal(n.tx[0].total, 590000); assert.equal(n.tx[0].baki, true);
  const d = svc.deleteVoiceNote({ id: 'vn_a' });
  assert.equal(d.file, 'vn_a');
  assert.equal(svc.voiceNotesInfo().total, 1);
  assert.deepEqual(svc.deletedVoiceFiles(), ['vn_a']);
  svc.undeleteVoiceNote({ id: 'vn_a' });
  assert.equal(svc.voiceNotesInfo().total, 2);
  assert.equal(db.get('SELECT COUNT(*) n FROM voice_notes').n, 2);
});

test('voice notes: staff only while the owner allows it', () => {
  const { svc, session } = shop();
  const m = svc.saveStaff({ name: 'Rahim', role: 'cashier', pin: '5678', active: 1 });
  const owner = session.staff;
  svc.saveSettings({ key: 'voicenotes', value: { staff: 'false' } });
  session.staff = { id: m.id, name: 'Rahim', role: 'cashier' };
  assert.equal(svc.voiceNotesInfo().allowed, false);
  assert.throws(() => svc.createVoiceNote({ id: 'vn_x', ms: 2000 }), /not allowed/);
  session.staff = owner;
  svc.saveSettings({ key: 'voicenotes', value: { staff: 'true' } });
  session.staff = { id: m.id, name: 'Rahim', role: 'cashier' };
  assert.equal(svc.createVoiceNote({ id: 'vn_x', ms: 2000 }).by, m.id);
});

test('হিসাব: Bangla / English digits, ×, x, *, ÷, ( ), grouping; nonsense is null', () => {
  for (const [s, v] of [['১৫০০×২ + ২২০০ + ১৪০×৫', 5900], ['1500x2 + 2200 + 140*5', 5900], ['১,৫০০ × ২', 3000], ['(১০+৫)÷৩', 5], ['৳১২০ − ৳২০', 100], ['2.5*4', 10]]) assert.equal(C.evaluate(s), v, s);
  for (const s of ['ভাড়া ২০০', '5/0', '', '2+', '(1+2', '1..2']) assert.equal(C.evaluate(s), null, s);
});
