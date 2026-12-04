'use strict';
const test = require('node:test');
const assert = require('node:assert');
const PS = require('../../shared/productscan');

// lines as Tesseract gives them (word, letter height, confidence), from the test packs
const L = (y, h, ...ws) => ({ text: ws.map((w) => w[0]).join(' '), words: ws.map(([text, conf], i) => ({ text, conf, h, x: i * 50, y })), h, conf: ws.reduce((s, w) => s + w[1], 0) / ws.length, y });

test('English pack: brand + product line, size apart, MRP', () => {
  const r = PS.parsePack([L(80, 60, ['TEER', 97]), L(200, 53, ['Soybean', 96], ['Oil', 95]), L(240, 16, ['Fortified', 90], ['with', 92], ['Vitamin', 91], ['A', 88]),
    L(320, 44, ['1L', 93]), L(420, 24, ['MRP', 92], ['Tk', 90], ['185', 94]), L(480, 16, ['City', 90], ['Edible', 88], ['Oil', 90], ['Ltd.', 85])]);
  assert.deepStrictEqual(r.name, 'Teer Soybean Oil');
  assert.strictEqual(r.size, '1 L');
  assert.strictEqual(r.mrp, 18500);
});

test('Bangla pack: name, ২০০ গ্রাম -> 200 g, ৳ read as ট', () => {
  const r = PS.parsePack([L(60, 151, ['রীধুনী', 80]), L(200, 105, ['হলুদ', 96], ['গুঁড়া', 86]), L(300, 52, ['নিট', 97], ['ওজন', 97], ['২০০', 96], ['গ্রাম', 96]),
    L(400, 49, ['সর্বোচ্চ', 93], ['খুচরা', 91], ['মূল্য', 93], ['ট৮৫', 91])]);
  assert.strictEqual(r.name, 'রীধুনী হলুদ গুঁড়া');
  assert.strictEqual(r.size, '200 g');
  assert.strictEqual(r.mrp, 8500);
  assert.strictEqual(PS.guessCategory(r.name, 'bn'), 'মসলা');
  assert.strictEqual(PS.guessCategory(r.name, 'en'), 'Spices');
});

test('sizes and MRPs written many ways', () => {
  for (const [t, s] of [['500g', '500 g'], ['Net Wt. 1 kg', '1 kg'], ['250 ML', '250 ml'], ['২৫০ গ্রাম', '250 g'], ['১ লিটার', '1 L'], ['2 Ltr', '2 L'], ['1 Lux', ''], ['Vitamin A', '']]) assert.strictEqual(PS.findSize(t), s, t);
  for (const [t, v] of [['MRP Tk 185', 18500], ['M.R.P. ৳ 1,200', 120000], ['M.R.P. ৳1200', 120000], ['মূল্য: ৳৫৫', 5500], ['185 টাকা', 18500], ['Tk. 40.50', 4050], ['Price 99', 9900], ['nothing 12', 0]]) assert.strictEqual(PS.findMrp(t), v, t);
});

test('categories from the keyword table', () => {
  assert.strictEqual(PS.guessCategory('Teer Soybean Oil', 'en'), 'Oil & ghee');
  assert.strictEqual(PS.guessCategory('Miniket Rice', 'en'), 'Rice');
  assert.strictEqual(PS.guessCategory('Lux Soap', 'en'), 'Toiletries');
  assert.strictEqual(PS.guessCategory('Olympic Biscuit', 'bn'), 'বিস্কুট ও নাস্তা');
  assert.strictEqual(PS.guessCategory('Something', 'en'), '');
});

test('barcode / QR: only plain product codes', () => {
  assert.strictEqual(PS.productCode('8941100500019'), '8941100500019'); // valid EAN-13
  assert.strictEqual(PS.productCode('8941100500018'), '');              // wrong check digit = misread
  assert.strictEqual(PS.productCode('036000291452'), '036000291452');   // UPC-A
  assert.strictEqual(PS.productCode('https://brand.com/p/123'), '');
  assert.strictEqual(PS.productCode('Thank you for buying'), '');
  assert.strictEqual(PS.productCode('SKU-4471'), 'SKU-4471');
  assert.strictEqual(PS.productCode('৮৯৪১১০০৫০০০১৯'), '8941100500019');
});

test('several pictures: the most seen answer wins', () => {
  const m = PS.mergeReads([{ name: 'Teer Soybean Oil', size: '1 L', mrp: 18500, conf: 90 }, { name: 'Teer Soybean 0il', size: '', mrp: 0, conf: 60 }, { name: 'Teer Soybean Oil', size: '1 L', mrp: 18500, conf: 88 }]);
  assert.deepStrictEqual(m, { name: 'Teer Soybean Oil', size: '1 L', mrp: 18500 });
});

test('TSV -> lines', () => {
  const tsv = ['level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',
    '5\t1\t1\t1\t1\t1\t100\t50\t200\t60\t97\tTEER', '5\t1\t2\t1\t1\t1\t90\t200\t180\t53\t96\tSoybean', '5\t1\t2\t1\t1\t2\t280\t200\t80\t53\t95\tOil'].join('\n');
  const lines = PS.readTsv(tsv);
  assert.strictEqual(lines.length, 2);
  assert.strictEqual(lines[1].text, 'Soybean Oil');
  assert.strictEqual(PS.parsePack(lines).name, 'Teer Soybean Oil');
});

test('stripes and short junk are not a name', () => {
  assert.strictEqual(PS.parsePack([L(100, 40, ['ll', 60]), L(200, 30, ['|', 50])]).name, '');
  assert.strictEqual(PS.parsePack([L(100, 40, ['চা', 92])]).name, 'চা');
});

test('the brand alone does not beat brand + product line', () => {
  assert.strictEqual(PS.mergeReads([{ name: 'রীধুনী হলুদ গুঁড়া', conf: 85 }, { name: 'রাধুনী', conf: 93 }]).name, 'রীধুনী হলুদ গুঁড়া');
});

test('the two readings of one picture are combined line by line', () => {
  const gray = [L(60, 151, ['রীধুনী', 70]), L(200, 105, ['হলুদ', 96], ['গুঁড়া', 86])];
  const light = [L(90, 93, ['রাধুনী', 93])];
  assert.strictEqual(PS.parsePack(PS.mergeLines(gray, light)).name, 'রাধুনী হলুদ গুঁড়া');
});
