'use strict';
const test = require('node:test');
const assert = require('node:assert');
const PS = require('../../shared/productscan');

// a read line: text, letter height, confidence, top
const L = (text, h = 30, conf = 90, y = 0) => ({ text, h, conf, y, x: 10, w: text.length * h * 0.5 });
const picked = (chips) => chips.filter((c) => c.pick).sort((a, b) => a.pick - b.pick).map((c) => c.text).join(' ');

test('Teer front + back: brand + product line in English and Bangla, size, MRP', () => {
  const c = PS.candidates([L('TEER', 90, 95, 40), L('তীর', 80, 80, 140), L('Soybean Oil', 50, 94, 240), L('সয়াবিন তেল', 46, 78, 300), L('Fortified with Vitamin A', 18, 90, 360),
    L('Net Volume 1 L', 22, 92, 420), L('City Edible Oil Ltd.', 14, 88, 470), L('MRP Tk 185.00', 20, 91, 520), L('MFG: 12/08/26 EXP: 11/08/27', 14, 85, 560), L('Batch No: 2314', 14, 85, 590)]);
  assert.strictEqual(picked(c.en), 'Teer Soybean Oil');
  assert.strictEqual(picked(c.bn), 'তীর সয়াবিন তেল');
  assert.deepStrictEqual(c.sizes.map((s) => s.value), ['1 L']);
  assert.strictEqual(c.prices[0].value, 18500);
  assert.ok(!c.prices.some((p) => p.value === 231400 || p.value === 1100), 'no batch or date numbers as prices');
  assert.ok(!c.en.some((x) => /Ltd|Fortified/.test(x.text)) || !c.en.find((x) => /Ltd/.test(x.text)), 'no company line');
});

test('junk is dropped in both scripts', () => {
  for (const t of ['ACI Limited', 'Manufactured by: Pran Foods', 'Marketed by Square', 'উৎপাদনকারী: প্রাণ', 'বাজারজাতকারী', 'MFG 01/26', 'Batch 33', 'Lot: A12', '12/08/2026',
    'Ingredients: wheat, sugar, palm oil, salt', 'ab', 'লি', 'www.pran.com', 'BSTI']) assert.ok(PS.isJunk(t), t);
  for (const t of ['Soybean Oil', 'Fresh Atta', 'সয়াবিন তেল', 'Lux']) assert.ok(!PS.isJunk(t), t);
});

test('Bangla-only pack, price label on the line before its number', () => {
  const c = PS.candidates([L('রাঁধুনী', 80, 82, 40), L('হলুদ গুঁড়া', 60, 88, 160), L('নিট ওজন ২০০ গ্রাম', 30, 90, 260), L('সর্বোচ্চ খুচরা মূল্য', 26, 88, 320), L('৳৮৫', 30, 70, 360)]);
  assert.strictEqual(picked(c.bn), 'রাঁধুনী হলুদ গুঁড়া');
  assert.strictEqual(c.en.length, 0);
  assert.strictEqual(c.sizes[0].value, '200 g');
  assert.strictEqual(c.prices[0].value, 8500);
});

test('MRP misreads: MBP, MRF, M.R.P., ৳ read as b / & / 8 / ট', () => {
  for (const [t, v] of [['MBP Tk 40', 4000], ['MRF 25', 2500], ['M.R.P. ৳1,200', 120000], ['MRP b185', 18500], ['MRP &60', 6000], ['মূল্য ট৮৫', 8500], ['দাম: ৫০ টাকা', 5000], ['Price 99/-', 9900]])
    assert.strictEqual(PS.findMrp(t), v, t);
  const c = PS.candidates([L('MRP 8185', 20, 80)]); // ৳185 read as 8185: both offered, 185 first
  assert.deepStrictEqual(c.prices.map((p) => p.value), [18500, 818500]);
  assert.strictEqual(PS.findMrp('EXP 12/26 Tk 1226'), 122600);
  assert.deepStrictEqual(PS.pricesIn('Batch Tk 2314'), []);
});

test('sizes written many ways, every one offered', () => {
  for (const [t, s] of [['500g', '500 g'], ['Net Wt. 1 kg', '1 kg'], ['250 ML', '250 ml'], ['২৫০ গ্রাম', '250 g'], ['১ লিটার', '1 L'], ['2 Ltr', '2 L'], ['12 pcs', '12 pcs'], ['1 Lux', ''], ['Vitamin A', '']])
    assert.strictEqual(PS.findSize(t), s, t);
  const c = PS.candidates([L('Available in 1 L and 5 L', 14), L('Net Volume 5 L', 20)]);
  assert.strictEqual(c.sizes[0].value, '5 L'); // the one next to "Net Volume" first
  assert.deepStrictEqual(c.sizes.map((s) => s.value).sort(), ['1 L', '5 L']);
});

test('nothing found -> empty rows (the form asks instead of guessing)', () => {
  const c = PS.candidates([L('ab', 20), L('|||', 10), L('www.x.com', 12)]);
  assert.deepStrictEqual([c.en.length, c.bn.length, c.sizes.length, c.prices.length], [0, 0, 0, 0]);
});

test('categories from either name', () => {
  assert.strictEqual(PS.guessCategory('Teer Soybean Oil', '', 'en'), 'Oil & ghee');
  assert.strictEqual(PS.guessCategory('', 'মিনিকেট চাল', 'bn'), 'চাল');
  assert.strictEqual(PS.guessCategory('Fresh Atta', '', 'en'), 'Flour & atta');
  assert.strictEqual(PS.guessCategory('ACI Pure Salt', '', 'en'), 'Sugar & salt');
  assert.strictEqual(PS.guessCategory('Lux', 'লাক্স সাবান', 'en'), 'Toiletries');
  assert.strictEqual(PS.guessCategory('Something', '', 'en'), '');
});

test('barcode / QR: only plain product codes', () => {
  assert.strictEqual(PS.productCode('8941100500019'), '8941100500019');
  assert.strictEqual(PS.productCode('8941100500018'), '');
  assert.strictEqual(PS.productCode('https://brand.com/p/123'), '');
  assert.strictEqual(PS.productCode('SKU-4471'), 'SKU-4471');
  assert.strictEqual(PS.productCode('৮৯৪১১০০৫০০০১৯'), '8941100500019');
});

test('two readings of one picture are combined line by line; TSV -> lines', () => {
  const a = [{ text: 'রীধুনী', h: 90, conf: 60, y: 40, x: 100, w: 300 }, { text: 'হলুদ গুঁড়া', h: 60, conf: 88, y: 160, x: 100, w: 300 }];
  const b = [{ text: 'রাঁধুনী', h: 88, conf: 91, y: 42, x: 104, w: 290 }];
  assert.deepStrictEqual(PS.mergeLines(a, b).map((l) => l.text), ['রাঁধুনী', 'হলুদ গুঁড়া']);
  const tsv = ['level', '5\t1\t1\t1\t1\t1\t100\t50\t200\t60\t97\tTEER', '5\t1\t2\t1\t1\t1\t90\t200\t180\t53\t96\tSoybean', '5\t1\t2\t1\t1\t2\t280\t200\t80\t53\t95\tOil'].join('\n');
  assert.deepStrictEqual(PS.readTsv(tsv).map((l) => l.text), ['TEER', 'Soybean Oil']);
});

test('what the reader drops or slips on: "Net Volume 1", "250 mi", the brand in the maker line', () => {
  const c = PS.candidates([L('Mango Juice', 86, 96, 100), L('250 mi', 48, 93, 200), L('MRP 25I-', 50, 52, 300), L('PRAN Foods Ltd.', 27, 94, 400), L('Net Volume 1', 38, 96, 500)]);
  assert.strictEqual(picked(c.en), 'Pran Mango Juice', 'no brand line on the front: the maker leads');
  const d = PS.candidates([L('TEER', 90, 95, 40), L('Soybean Oil', 50, 94, 240)], { makerLines: [L('City Edible Oil Ltd.', 14, 88, 470)] });
  assert.strictEqual(picked(d.en), 'Teer Soybean Oil', 'a brand line on the front wins over the maker');
  assert.ok(d.en.some((x) => x.text === 'City' && !x.pick), 'the maker is still offered');
  assert.deepStrictEqual(c.sizes.map((x) => x.value).slice(0, 3), ['250 ml', '1 L', '1 ml']);
  assert.strictEqual(c.prices[0].value, 2500);
});

test('stray bits at the ends of a name line are dropped', () => {
  const c = PS.candidates([L('F Fresh', 120, 80, 40), L('Atta', 100, 95, 160)]);
  assert.strictEqual(picked(c.en), 'Fresh Atta');
  const d = PS.candidates([L('JE Olympic', 110, 80, 40), L('Energy Plus Biscuit', 60, 95, 160)]);
  assert.strictEqual(picked(d.en), 'Olympic Energy Plus Biscuit');
});

test('a brand read with a letter lost takes the maker line\'s spelling', () => {
  const c = PS.candidates([L('RAN', 104, 97, 40), L('Mango Juice', 86, 96, 160)], { makerLines: [L('PRAN Foods Ltd.', 27, 94, 400)] });
  assert.strictEqual(picked(c.en), 'Pran Mango Juice');
});

test('"Volume 1", "Net Weight" are labels, not names', () => {
  for (const t of ['Volume 1', 'Net Weight', 'Quantity']) assert.ok(PS.isJunk(t), t);
});
