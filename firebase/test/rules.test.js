/*
 * Firestore rules for the online backup (build 71), against the Firestore emulator:
 *   cd firebase && npm i && npx firebase emulators:exec --only firestore --project demo-faceledger "node --test test/"
 * (CI: .github/workflows/firestore-rules.yml)
 */
'use strict';
const test = require('node:test');
const fs = require('fs'), path = require('path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { doc, setDoc, getDoc, getDocs, collection, updateDoc, deleteDoc, serverTimestamp, Bytes } = require('firebase/firestore');

let env;
const A = 'uidAAAA1', B = 'uidBBBB2';
const bytes = (n, v = 7) => Bytes.fromUint8Array(new Uint8Array(n).fill(v));
const header = (o = {}) => ({ createdAt: serverTimestamp(), appVersion: '1.15.0', bytes: 1800000, chunks: 2, sha256: 'a'.repeat(64), salt: bytes(16), iter: 600000, status: 'uploading', ...o });
const chunk = (n = 900000) => ({ data: bytes(n), iv: bytes(12) });

test.before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-faceledger', firestore: { rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8') } });
});
test.after(async () => { if (env) await env.cleanup(); });
test.beforeEach(async () => { await env.clearFirestore(); });

const as = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
const bk = (db, uid, id = 'b1') => doc(db, 'users', uid, 'backups', id);
const ck = (db, uid, i, id = 'b1') => doc(db, 'users', uid, 'backups', id, 'chunks', String(i));

test('the owner: header (uploading) → chunks → ready → read back → delete', async () => {
  const db = as(A);
  await assertSucceeds(setDoc(bk(db, A), header()));
  await assertSucceeds(setDoc(ck(db, A, 0), chunk()));
  await assertSucceeds(setDoc(ck(db, A, 1), chunk(900000)));
  await assertSucceeds(updateDoc(bk(db, A), { status: 'ready' }));
  await assertSucceeds(getDoc(bk(db, A)));
  await assertSucceeds(getDocs(collection(db, 'users', A, 'backups')));
  await assertSucceeds(getDocs(collection(db, 'users', A, 'backups', 'b1', 'chunks')));
  await assertSucceeds(deleteDoc(ck(db, A, 0)));
  await assertSucceeds(deleteDoc(bk(db, A)));
});

test('a second account can see or touch nothing of the first', async () => {
  await assertSucceeds(setDoc(bk(as(A), A), header()));
  await assertSucceeds(setDoc(ck(as(A), A, 0), chunk()));
  const db = as(B);
  await assertFails(getDoc(bk(db, A)));
  await assertFails(getDocs(collection(db, 'users', A, 'backups')));
  await assertFails(getDoc(ck(db, A, 0)));
  await assertFails(getDocs(collection(db, 'users', A, 'backups', 'b1', 'chunks')));
  await assertFails(setDoc(bk(db, A, 'b2'), header()));
  await assertFails(setDoc(ck(db, A, 1), chunk()));
  await assertFails(updateDoc(bk(db, A), { status: 'ready' }));
  await assertFails(deleteDoc(bk(db, A)));
  await assertFails(deleteDoc(ck(db, A, 0)));
});

test('signed out: nothing', async () => {
  await assertSucceeds(setDoc(bk(as(A), A), header()));
  const db = as(null);
  await assertFails(getDoc(bk(db, A)));
  await assertFails(setDoc(bk(db, A, 'b2'), header()));
});

test('a header must be well formed and start as "uploading"', async () => {
  const db = as(A);
  await assertFails(setDoc(bk(db, A), header({ status: 'ready' })));          // never born ready
  await assertFails(setDoc(bk(db, A), header({ iter: 100000 })));             // weaker key derivation
  await assertFails(setDoc(bk(db, A), header({ bytes: 10485761 })));          // over 10 MB
  await assertFails(setDoc(bk(db, A), header({ chunks: 13 })));
  await assertFails(setDoc(bk(db, A), header({ sha256: 'abc' })));
  await assertFails(setDoc(bk(db, A), header({ salt: bytes(8) })));
  await assertFails(setDoc(bk(db, A), { ...header(), name: 'Rahima' }));      // no other fields
  const { status, ...noStatus } = header();
  await assertFails(setDoc(bk(db, A), noStatus));
  await assertSucceeds(setDoc(bk(db, A), header({ bytes: 10485760, chunks: 12 })));
});

test('chunks: ≤ 950,000 bytes, a 12-byte IV, an announced index, only while uploading', async () => {
  const db = as(A);
  await assertFails(setDoc(ck(db, A, 0), chunk()));                           // no header yet
  await assertSucceeds(setDoc(bk(db, A), header()));
  await assertSucceeds(setDoc(ck(db, A, 0), chunk(950000)));
  await assertFails(setDoc(ck(db, A, 1), chunk(950001)));
  await assertFails(setDoc(ck(db, A, 1), { data: bytes(10), iv: bytes(16) }));
  await assertFails(setDoc(ck(db, A, 1), { ...chunk(10), note: 'x' }));
  await assertFails(setDoc(ck(db, A, 2), chunk(10)));                         // the header said 2 chunks: 0 and 1
  await assertFails(setDoc(ck(db, A, 0), chunk(10)));                         // a chunk is never rewritten
  await assertSucceeds(setDoc(ck(db, A, 1), chunk(10)));
  await assertSucceeds(updateDoc(bk(db, A), { status: 'ready' }));
  await assertFails(setDoc(ck(db, A, 1, 'b1'), chunk(10)));                   // ready: nothing more
});

test('ready is final: no going back, no edits', async () => {
  const db = as(A);
  await assertSucceeds(setDoc(bk(db, A), header()));
  await assertFails(updateDoc(bk(db, A), { status: 'ready', bytes: 5 }));     // only status may change
  await assertSucceeds(updateDoc(bk(db, A), { status: 'ready' }));
  await assertFails(updateDoc(bk(db, A), { status: 'uploading' }));
  await assertFails(updateDoc(bk(db, A), { appVersion: 'x' }));
});

test('everything else is denied', async () => {
  const db = as(A);
  await assertFails(setDoc(doc(db, 'users', A), { name: 'x' }));
  await assertFails(getDoc(doc(db, 'users', A)));
  await assertFails(setDoc(doc(db, 'shops', 's1'), { a: 1 }));
  await assertFails(setDoc(doc(db, 'users', A, 'other', 'x'), { a: 1 }));
});
