'use strict';
// b121: bnPossessive — "<name>-এর" the way it is said (রহিমের, রহিমার), English and Latin names unchanged.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');

const ctx = { console, FLMoney: { asciiToBnDigits: (s) => String(s).replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[d]) }, document: { documentElement: {} } };
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'i18n.js'), 'utf8'), ctx);
const I = ctx.I18N;

test('bnPossessive: vowel → র, consonant → ের, anything else → -এর', () => {
  const want = {
    'রহিম': 'রহিমের', 'রহিমা': 'রহিমার', 'সুমি': 'সুমির', 'বাবু': 'বাবুর', 'মা': 'মার', 'দোকানী': 'দোকানীর', 'মৌ': 'মৌর', 'অনু': 'অনুর',
    'শংকর': 'শংকরের', 'তানভীর': 'তানভীরের', 'হাসান': 'হাসানের', 'রাজ্': 'রাজের', 'রুবিনা আপা': 'রুবিনা আপার', 'বউ': 'বউর',
    'Rahim': 'Rahim-এর', 'Shop 2': 'Shop 2-এর', '৫': '৫-এর',
  };
  for (const [n, w] of Object.entries(want)) assert.strictEqual(I.bnPossessive(n), w, n);
});

test('the texts: a name before "-এর" is joined in Bangla; English unchanged', () => {
  I.setLang('bn');
  assert.strictEqual(I.t('fl_paidoff_t', { name: 'রহিম' }), 'রহিমের বাকি শোধ!');
  assert.ok(I.t('confirm_remove_face', { name: 'সুমি' }).startsWith('সুমির '));
  assert.strictEqual(I.t('pm_ask', { other: 'Karim', name: 'হাসান' }), 'এটা Karim-এর নম্বর থেকে এসেছে। তবুও হাসানের খাতায় লিখবেন?');
  assert.strictEqual(I.t('tx_eff_day', { d: '৫ ডিসে' }), '৫ ডিসে-এর বিক্রি'); // (a date, not a name: as it was)
  I.setLang('en');
  assert.strictEqual(I.t('fl_paidoff_t', { name: 'Rahim' }), "Rahim's baki is paid off!");
});
