#!/usr/bin/env node
'use strict';
// b117: the Bangla QR check (shared/emvqr.js). Synthetic payloads only — never a real shop's QR. node test/emvqr.test.js
const test = require('node:test');
const assert = require('node:assert');
const Q = require('../../shared/emvqr.js');
const { piece: P, withCrc } = Q;

const { payload } = require('./fixtures/banglaqr.js');

test('CRC-16/CCITT-FALSE', () => {
  assert.strictEqual(Q.crc16('123456789'), '29B1'); // the standard check value
});
test('a Bangla QR: name and city in Title Case; about 275 characters', () => {
  const s = payload();
  assert.ok(s.length > 220 && s.length < 330, `length ${s.length}`);
  assert.deepStrictEqual(Q.check(s), { kind: 'bangla', name: 'Test Shop Owner', city: 'Dhaka' });
});
test('a wrong CRC, a cut payload', () => {
  const s = payload();
  const bad = s.slice(0, -1) + (s.endsWith('0') ? '1' : '0');
  assert.strictEqual(Q.check(bad).kind, 'other');
  assert.strictEqual(Q.check(s.slice(0, 150)).kind, 'other');
  assert.strictEqual(Q.check(s.slice(0, -6)).kind, 'other');
});
test('a one-time QR (01 = "12", an amount in 54) is refused', () => {
  assert.strictEqual(Q.check(payload({ once: true })).kind, 'onetime');
});
test('not Bangladesh, not taka, no account tag', () => {
  assert.strictEqual(Q.check(payload({ cc: 'IN' })).kind, 'other');
  assert.strictEqual(Q.check(payload({ cur: '356' })).kind, 'other');
  assert.strictEqual(Q.check(withCrc(P('00', '01') + P('01', '11') + P('58', 'BD') + P('59', 'X'))).kind, 'other');
});
test('not a payment QR: a web address, Wi-Fi, contact cards, links, words', () => {
  for (const s of ['https://example.com/pay?x=1', 'http://a.b', 'WIFI:T:WPA;S:Shop;P:secret;;', 'BEGIN:VCARD\nVERSION:3.0\nFN:Test\nEND:VCARD', 'MECARD:N:Test;TEL:017;;', 'tel:+8801700000000', 'mailto:a@b.c', 'sms:01700000000', 'Thank you for shopping'])
    assert.strictEqual(Q.check(s).kind, 'notpay', s);
});
test('a provider\'s own format (not EMV): other', () => {
  assert.strictEqual(Q.check('{"id":"bkash:01700000000","v":2}').kind, 'other');
  assert.strictEqual(Q.check('0123456789ABCDEF').kind, 'other');
});
