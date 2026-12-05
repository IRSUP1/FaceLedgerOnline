'use strict';
const test = require('node:test');
const assert = require('node:assert');
const TM = require('../../shared/textmatch');

test('Bangla in Latin letters', () => {
  assert.strictEqual(TM.bnToLatin('সয়াবিন'), 'soyabin');
  assert.strictEqual(TM.bnToLatin('চাল'), 'chal');
  assert.strictEqual(TM.bnToLatin('তেল'), 'tel');
  assert.strictEqual(TM.bnToLatin('আটা'), 'ata');
  assert.strictEqual(TM.bnToLatin('বিস্কুট'), 'biskut');
});

test('either name, part of a word, Banglish', () => {
  const teer = TM.keysOf('Teer Soybean Oil', 'তীর সয়াবিন তেল');
  for (const q of ['teer', 'TEER', 'soy', 'Oil', 'তীর', 'সয়া', 'soyabin', 'shoyabin', 'tel', 'teer tel']) assert.ok(TM.score(q, teer) > 0, q);
  for (const q of ['rice', 'চাল', 'biscuit']) assert.strictEqual(TM.score(q, teer), 0, q);
  const rice = TM.keysOf('', 'মিনিকেট চাল');
  for (const q of ['chal', 'chaal', 'miniket', 'মিনি']) assert.ok(TM.score(q, rice) > 0, q);
  assert.ok(TM.score('৮৯০১', TM.keysOf('8901 Soap')) > 0, 'Bangla digits = English digits');
});

test('better matches rank higher', () => {
  const k = TM.keysOf('Teer Soybean Oil', 'তীর সয়াবিন তেল');
  assert.ok(TM.score('teer soybean oil', k) > TM.score('soy', k));
  assert.ok(TM.score('soy', k) > TM.score('shoyabin', k));
});

test('one or two letters: no sound-alike matches', () => {
  assert.strictEqual(TM.score('ri', TM.keysOf('Red lentils')), 0);
  assert.ok(TM.score('ri', TM.keysOf('Rice 1kg')) > 0);
});
