'use strict';
// b055: Bangla for Bangladeshi shops — reminders (tones, ভাই / আপা, one SMS), lakh money, Bangla dates and
// times, voice phrases, Banglish search, Unicode spellings, duplicates.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { LocalDB } = require('../src/main/db');
const { Session } = require('../src/main/auth');
const { Service } = require('../src/main/service');
const money = require('../src/shared/money');
const phone = require('../src/shared/phone');
const TM = require('../src/shared/textmatch');
const V = require('../src/shared/bnvoice');
const quiet = { info() {}, warn() {}, error() {} };

function shop() {
  const db = new LocalDB(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'flbn-')), 'f.db'));
  const session = new Session();
  const svc = new Service(db, { session, deviceId: () => 'd', licenceState: () => 'active', log: quiet, onChange: () => {} });
  svc.setupOwner({ name: 'Owner', pin: '1234' });
  svc.saveSettings({ key: 'shop', value: { name: 'জয়তুন স্টোর' } });
  return svc;
}

test('reminders: three tones, ভাই / আপা per customer, each fits one Bangla SMS', () => {
  const svc = shop();
  const k = svc.createCustomer({ name: 'করিম', phone: '01711000005', openingDue: 170500 }).id;
  const r = svc.createCustomer({ name: 'রহিমা বেগম', phone: '01711000006', openingDue: 50000 }).id;
  const soft = svc.smsPreview({ customerId: k, lang: 'bn', tone: 'soft' });
  assert.equal(soft.text, 'করিম ভাই, আপনার ৳১,৭০৫ বাকি আছে। সময় করে দিয়ে যাবেন। – জয়তুন স্টোর'.normalize('NFC'));
  assert.equal(soft.parts, 1); assert.ok(soft.length <= 70, soft.length);
  for (const tone of ['soft', 'normal', 'urgent']) { const p = svc.smsPreview({ customerId: k, lang: 'bn', tone }); assert.equal(p.parts, 1, tone + ': ' + p.text); assert.equal(p.tone, tone); }
  assert.match(svc.smsPreview({ customerId: k, lang: 'bn' }).text, /এই সপ্তাহে/); // সাধারণ by default
  assert.match(svc.smsPreview({ customerId: k, lang: 'bn', tone: 'urgent' }).text, /আজই/);
  // a name like "… বেগম" is addressed আপা unless the shop chooses otherwise
  assert.match(svc.smsPreview({ customerId: r, lang: 'bn' }).text, /^রহিমা বেগম আপা,/);
  svc.smsHonor({ customerId: k, honor: 'apa' });
  assert.match(svc.smsPreview({ customerId: k, lang: 'bn' }).text, /^করিম আপা,/);
  svc.smsHonor({ customerId: r, honor: 'bhai' });
  assert.match(svc.smsPreview({ customerId: r, lang: 'bn' }).text, /^রহিমা বেগম ভাই,/);
  // a name that already says ভাই gets no second one; English has no honorific
  const kb = svc.createCustomer({ name: 'জামাল ভাই', phone: '01711000007', openingDue: 1000 }).id;
  assert.match(svc.smsPreview({ customerId: kb, lang: 'bn' }).text, /^জামাল ভাই, আপনার/);
  assert.match(svc.smsPreview({ customerId: k, lang: 'en' }).text, /^করিম, your due is Tk 1,705\./);
  // the owner's own text, with Bangla blanks
  svc.saveSettings({ key: 'sms', value: { soft_bn: '{নাম} {ভাই}, {বাকি} — {দোকান}' } });
  assert.equal(svc.smsPreview({ customerId: k, lang: 'bn', tone: 'soft' }).text, 'করিম আপা, ৳১,৭০৫ — জয়তুন স্টোর'.normalize('NFC'));
});

test('SMS parts: Bangla 70 / 67 per part, English 160 / 153', () => {
  assert.deepEqual([phone.smsParts('ক'.repeat(70)).parts, phone.smsParts('ক'.repeat(70)).cap], [1, 70]);
  assert.deepEqual([phone.smsParts('ক'.repeat(71)).parts, phone.smsParts('ক'.repeat(71)).cap], [2, 134]);
  assert.deepEqual([phone.smsParts('a'.repeat(160)).parts, phone.smsParts('a'.repeat(161)).parts, phone.smsParts('a'.repeat(161)).cap], [1, 2, 306]);
});

test('money in lakh grouping, both languages', () => {
  assert.equal(money.format(12545000, { lang: 'bn' }), '৳১,২৫,৪৫০');
  assert.equal(money.format(123456700, { lang: 'bn' }), '৳১২,৩৪,৫৬৭');
  assert.equal(money.format(12545000, { lang: 'en' }), '৳1,25,450');
  assert.equal(money.format(-50050, { lang: 'bn' }), '−৳৫০০.৫০');
});

test('Bangla dates, times of day, relative days, counts, big amounts in words', () => {
  global.window = {}; global.document = { documentElement: {} }; global.FLMoney = money;
  delete require.cache[require.resolve('../src/renderer/i18n.js')];
  require('../src/renderer/i18n.js');
  const I = global.window.I18N; I.setLang('bn');
  const at = (h, m) => new Date(2026, 11, 5, h, m).getTime();
  assert.equal(I.fmtTime(at(9, 42)), 'সকাল ৯:৪২');
  assert.equal(I.fmtTime(at(13, 10)), 'দুপুর ১:১০');
  assert.equal(I.fmtTime(at(16, 10)), 'বিকাল ৪:১০');
  assert.equal(I.fmtTime(at(17, 40)), 'সন্ধ্যা ৫:৪০');
  assert.equal(I.fmtTime(at(18, 20)), 'সন্ধ্যা ৬:২০');
  assert.equal(I.fmtTime(at(20, 30)), 'রাত ৮:৩০');
  assert.equal(I.fmtTime(at(4, 50)), 'ভোর ৪:৫০');
  assert.equal(I.fmtTime(at(2, 5)), 'রাত ২:০৫');
  assert.equal(I.fmtDate(new Date(2026, 11, 5).getTime(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), 'শনিবার, ৫ ডিসেম্বর ২০২৬');
  assert.equal(I.fmtStamp(at(9, 42)), '৫ ডিসেম্বর ২০২৬ · সকাল ৯:৪২');
  const now = Date.now();
  assert.equal(I.relDay(now), 'আজ'); assert.equal(I.relDay(now - 86400000), 'গতকাল'); assert.equal(I.relDay(now - 2 * 86400000), 'পরশু');
  assert.equal(I.bigWords(12545000), '১ লাখ ২৫ হাজার');
  assert.equal(I.bigWords(9999900), '');
  assert.equal(I.t('rep_sales_n', { n: 42 }), '৪২টি বিক্রি');
  I.setLang('en'); assert.equal(I.bigWords(12545000), '1 lakh 25 thousand'); I.setLang('bn');
});

test('voice: what a dokani says', () => {
  assert.deepEqual(V.parse('দুই কেজি চাল'), { qty: 2, unit: 'kg', name: 'চাল', said: true });
  assert.equal(V.parse('পাঁচশো টাকা').amount, 500);
  assert.equal(V.amount('দুই হাজার পাঁচশো'), 2500);
  assert.equal(V.amount('৫০০ টাকা'), 500);
  assert.equal(V.parse('আড়াই কেজি আলু').qty, 2.5);
  assert.equal(V.parse('এক হালি ডিম').qty, 4);
  assert.equal(V.parse('সাড়ে তিন কেজি পেঁয়াজ').qty, 3.5);
  assert.equal(V.inUnit(500, 'g', 'kg'), 0.5);
  assert.equal(V.amount('দেড়শো'), 150);
  assert.equal(V.amount('নিরানব্বই'), 99);
});

test('search: Banglish finds Bangla; Bangla spelled two ways is the same', () => {
  const k = (bn) => TM.keysOf('', bn);
  assert.ok(TM.score('chal', k('মিনিকেট চাল')) > 0);
  assert.ok(TM.score('tel', k('সয়াবিন তেল')) > 0);
  assert.ok(TM.score('dal', k('মসুর ডাল')) > 0);
  assert.ok(TM.score('soyabin', k('সয়াবিন তেল')) > 0);
  const oneLetter = 'সয়াবিন', twoLetters = 'সয়াবিন'; // য় as one letter, and as য + dot
  assert.equal(TM.sameKey(oneLetter), TM.sameKey(twoLetters));
  assert.ok(TM.score(twoLetters, k(oneLetter)) >= 90);
  assert.equal(TM.sameKey('ডা‌ল'), TM.sameKey('ডাল'), 'ZWNJ ignored');
  assert.equal(TM.sameKey('উৎসব'), TM.sameKey('উত্‍সব'), 'ৎ typed as ত্ + ZWJ');
  assert.ok(TM.matchPerson('rohima', 'রহিমা বেগম', ''));
  assert.ok(TM.matchPerson('০১৭১১', 'X', '01711000002'), 'phone digits in Bangla');
});

test('duplicates: the same product name typed another way is found', () => {
  const svc = shop();
  svc.saveProduct({ nameBn: 'সয়াবিন তেল', price: 19000, unit: 'pcs' });
  assert.ok(svc.findDuplicate({ names: ['সয়াবিন  তেল'] }), 'য + dot, double space');
});

test('a sale by amount (টাকা keypad): counted everywhere, no product, no stock, no profit', () => {
  const svc = shop();
  const egg = svc.saveProduct({ nameBn: 'ডিম', price: 1300, unit: 'pcs' }).id;
  svc.adjustStock({ productId: egg, qty: 30 });
  const k = svc.createCustomer({ name: 'করিম', phone: '01711000005' }).id;
  const products0 = svc.listProducts({ includeArchived: true }).length;
  const cash = svc.createSale({ customerId: 'cash-sale', amount: 23000, amountName: 'টাকায় বিক্রি', note: '৫০ + ১২০ + ৬০', paid: 23000, method: 'cash' });
  const baki = svc.createSale({ customerId: k, amount: 46500, amountName: 'টাকায় বিক্রি', paid: 0 });
  assert.equal(svc.getCustomer({ id: k }).due, 46500);
  const e = svc.getEntry({ id: cash.id }).entry;
  assert.equal(e.total, 23000); assert.equal(e.items.length, 1); assert.equal(e.items[0].amount, true); assert.equal(e.items[0].product_id, ''); assert.equal(e.note, '৫০ + ১২০ + ৬০');
  assert.equal(svc.listProducts({ includeArchived: true }).length, products0, 'no product made for it');
  assert.equal(svc.stockLevels()[egg], 30, 'stock unchanged');
  const r = svc.report({ from: 0, to: Date.now() + 1 });
  assert.equal(r.totals.billed, 69500); assert.equal(r.totals.profit, 0); assert.ok(!r.items.some((i) => i.name === 'টাকায় বিক্রি'));
  const q = svc.createQuickBaki({ amountSale: true, amount: 8000, amountName: 'টাকায় বিক্রি', paid: 0 });
  assert.ok(q.entryId); assert.equal(svc.getEntry({ id: q.entryId }).entry.type, 'sale');
  svc.voidEntry({ entryId: baki.id, reason: 'undo' });
  assert.equal(svc.getCustomer({ id: k }).due, 0, 'ফেরত নিন: the baki is taken back');
});
