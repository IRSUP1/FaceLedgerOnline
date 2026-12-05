'use strict';
// The Google Drive backup file: AES-256-GCM, key from the account password (PBKDF2-SHA256 600k).
const test = require('node:test');
const assert = require('node:assert/strict');
const BC = require('../src/shared/backup-crypto');

test('encrypt → decrypt with the password; a wrong password or a changed header fails', async () => {
  const data = new TextEncoder().encode('SQLite format 3\u0000 Jamal Uddin owes 420');
  const k = await BC.newKey('start-1234');
  const file = await BC.encrypt(data, k, { at: 1, shop: 'shop-1' });
  assert.equal(String.fromCharCode(...file.slice(0, 4)), 'FLBK');
  assert.ok(!Buffer.from(file).toString('latin1').includes('Jamal'));
  const { bytes, header } = await BC.decrypt(file, 'start-1234');
  assert.equal(new TextDecoder().decode(bytes), new TextDecoder().decode(data));
  assert.equal(header.iter, 600000); assert.equal(header.shop, 'shop-1'); assert.equal(header.alg, 'AES-256-GCM');
  await assert.rejects(BC.decrypt(file, 'start-12345'), (e) => e.code === 'bad_password');
  const t = file.slice(); const h = BC.readHeader(t); t[9 + h.raw.indexOf(0x31)] = 0x32; // shop-1 -> shop-2 in the header
  await assert.rejects(BC.decrypt(t, 'start-1234'), (e) => e.code === 'bad_password');
  await assert.rejects(BC.decrypt(new Uint8Array(20), 'x'), (e) => e.code === 'bad_file');
});
