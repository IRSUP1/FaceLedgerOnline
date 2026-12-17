'use strict';
// b116: reading another khata's customer list (pictures' words, CSV, Excel, PDF text) — the pure parts
const test = require('node:test');
const assert = require('node:assert');
const zlib = require('zlib');
globalThis.__flInflate = async (b, raw) => new Uint8Array(raw ? zlib.inflateRawSync(b) : zlib.inflateSync(b));
const I = require('../src/renderer/importread.js');

test('amounts: ৳ and commas, Bangla digits, the readers\' ৳ (ট, ৮ before a lakh-less number, $)', () => {
  const v = (s) => (I.amount(s) || {}).value;
  assert.strictEqual(v('৳১,৭০৫'), 170500);
  assert.strictEqual(v('1,705 Tk'), 170500);
  assert.strictEqual(v('৳45,110.50'), 4511050);
  assert.strictEqual(v('ট১,৭০৫'), 170500);
  assert.strictEqual(v('৮৪৫,১১০'), 4511000);
  assert.strictEqual(v('৮,৪৫,১১০'), 84511000);
  assert.strictEqual(v('$3,250'), 325000);
  assert.strictEqual(v('১,০৫,০০০ টাকা'), 10500000);
  assert.strictEqual(I.amount('দেবো ৳১২০').dir, 'adv');
  assert.strictEqual(I.amount('৳৫০০ পাবো').dir, 'baki');
  assert.strictEqual(I.amount('12/12/26'), null);
  assert.strictEqual(I.amount('10:30'), null);
  assert.strictEqual(I.amount('01711223344'), null);
  assert.ok(I.amount('1,7O5').fixed, 'an O read for a 0 is marked for checking');
});

const L = (text, x, y, h = 30, conf = 92) => ({ text, x, y, w: text.length * h * 0.5, h, conf });
test('one picture: name + amount rows, a phone under the name, a word for which way, totals and menus left out', () => {
  const rows = I.rows([
    L('টালি খাতা', 20, 10), L('মোট পাবো', 20, 60), L('৳৪৫,১১০', 520, 60),
    L('করিম উদ্দিন', 80, 140), L('01711-223344', 80, 178, 20), L('৳১,৭০৫', 540, 150),
    L('Rahim Store', 80, 240), L('2 days ago', 80, 278, 20), L('৳860', 560, 250),
    L('হাসান মিয়া', 80, 340), L('দেবো', 570, 330, 18), L('৳১২০', 560, 352),
    L('Total', 20, 440), L('৳9,015', 540, 440),
    L('Home', 40, 520), L('Customers', 250, 520), L('Reports', 520, 520),
  ], { width: 720, colorOf: () => 'red' });
  assert.deepStrictEqual(rows.map((r) => [r.name, r.phone, r.amount]), [['করিম উদ্দিন', '01711223344', 170500], ['Rahim Store', '', 86000], ['হাসান মিয়া', '', -12000]]);
});

test('which way by colour; no word and no colour → baki, marked', () => {
  const r1 = I.rows([L('Babul', 80, 100), L('৳300', 560, 100)], { width: 720, colorOf: () => 'green' });
  assert.strictEqual(r1[0].amount, -30000);
  const r2 = I.rows([L('Babul', 80, 100), L('৳300', 560, 100)], { width: 720, colorOf: () => '' });
  assert.strictEqual(r2[0].amount, 30000); assert.ok(r2[0].dirUnsure);
});

test('a smudged amount is kept, marked unclear', () => {
  const r = I.rows([L('জয়নাল আবেদীন', 80, 100), { text: 'উ.ঞ', x: 560, y: 100, w: 80, h: 30, conf: 10 }], { width: 720 });
  assert.strictEqual(r.length, 1); assert.ok(r[0].unclear);
});

test('two pictures: the same name and amount once', () => {
  const m = I.merge([[{ name: 'সালমা বেগম', amount: 50000, phone: '' }, { name: 'A', amount: 100 }], [{ name: 'সালমা  বেগম', amount: 50000, phone: '01811000222' }, { name: 'B', amount: 1 }]]);
  assert.deepStrictEqual(m.map((r) => r.name), ['সালমা বেগম', 'A', 'B']);
  assert.strictEqual(m[0].phone, '01811000222');
});

test('the two readers: Bangla digits from the Bangla reader, English digits from the Latin one, its ৳ fixed', () => {
  const lat = [{ text: '5860', x: 600, y: 480, w: 86, h: 29, conf: 76 }, { text: 'Faw ofa', x: 131, y: 311, w: 178, h: 44, conf: 30 }, { text: 'By,90¢', x: 574, y: 338, w: 113, h: 35, conf: 16 }];
  const bn = [{ text: 'ট৪60০', x: 601, y: 480, w: 86, h: 29, conf: 44 }, { text: 'করিম উদ্দিন', x: 135, y: 314, w: 171, h: 34, conf: 96 }, { text: 'ট১,৭০৫', x: 573, y: 338, w: 114, h: 35, conf: 84 }];
  const out = I.mergeReads(lat, bn).map((x) => x.text).sort();
  assert.deepStrictEqual(out, ['ট১,৭০৫', 'করিম উদ্দিন', '৳860'].sort());
});

test('CSV: columns by their header words; a type column; total row left out', () => {
  const t = I.table(I.csv('\uFEFFনাম,মোবাইল,টাকা,ধরন\nকরিম উদ্দিন,01711-223344,"1,705",পাবো\nহাসান,,120,দেবো\nমোট,,"1,825",\n'));
  assert.deepStrictEqual(t.map((r) => [r.name, r.phone, r.amount]), [['করিম উদ্দিন', '01711223344', 170500], ['হাসান', '', -12000]]);
  const t2 = I.table(I.csv('Customer;Phone;You will get;You will give\nKarim;01711223344;1705;\nHasan;;;120\n'));
  assert.deepStrictEqual(t2.map((r) => [r.name, r.amount]), [['Karim', 170500], ['Hasan', -12000]]);
});

/** A tiny .xlsx (a zip): the shared strings and one sheet, one of them deflated. */
function xlsxBytes() {
  const files = {
    'xl/workbook.xml': '<workbook><sheets><sheet name="A" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><t>নাম</t></si><si><t>মোবাইল</t></si><si><t>বাকি</t></si><si><t>করিম উদ্দিন</t></si><si><r><t>Rahim </t></r><r><t>Store</t></r></si></sst>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row><row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2" t="inlineStr"><is><t>01711-223344</t></is></c><c r="C2"><v>1705</v></c></row><row r="3"><c r="A3" t="s"><v>4</v></c><c r="C3"><v>860.5</v></c></row></sheetData></worksheet>',
  };
  const local = [], central = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text), deflate = name.includes('sheet1'), data = deflate ? zlib.deflateRawSync(raw) : raw, nb = Buffer.from(name);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(deflate ? 8 : 0, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nb.length, 26);
    local.push(h, nb, data);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(deflate ? 8 : 0, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(off, 42);
    central.push(c, nb); off += 30 + nb.length + data.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Object.keys(files).length, 8); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...local, cd, e]));
}
test('Excel (.xlsx): the first sheet, shared and inline strings, numbers', async () => {
  const cells = await I.xlsx(xlsxBytes());
  assert.deepStrictEqual(cells[1], ['করিম উদ্দিন', '01711-223344', '1705']);
  const t = I.table(cells);
  assert.deepStrictEqual(t.map((r) => [r.name, r.phone, r.amount]), [['করিম উদ্দিন', '01711223344', 170500], ['Rahim Store', '', 86050]]);
});

test('PDF: the text of a simple PDF (a compressed page, a font with a ToUnicode map, /ActualText)', async () => {
  const content = 'BT /F1 12 Tf 1 0 0 1 40 700 Tm (Karim Uddin) Tj ET BT /F1 12 Tf 1 0 0 1 400 700 Tm (1,705) Tj ET '
    + 'BT /Span<</ActualText <FEFF09B909BE09B809BE09A8> >> BDC /F1 12 Tf 1 0 0 1 40 670 Tm (abc) Tj EMC ET BT /F1 12 Tf 1 0 0 1 400 670 Tm (120) Tj ET';
  const z = zlib.deflateSync(Buffer.from(content));
  const parts = ['%PDF-1.4\n', '1 0 obj <</Type /Catalog /Pages 2 0 R>> endobj\n', '2 0 obj <</Type /Pages /Kids [3 0 R] /Count 1>> endobj\n',
    '3 0 obj <</Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources <</Font <</F1 5 0 R>> >> /Contents 4 0 R>> endobj\n',
    `4 0 obj <</Length ${z.length} /Filter /FlateDecode>> stream\n`];
  const tail = '\nendstream endobj\n5 0 obj <</Type /Font /Subtype /Type1 /BaseFont /Helvetica /FirstChar 32 /Widths [' + Array(96).fill(500).join(' ') + ']>> endobj\ntrailer <</Root 1 0 R>>\n%%EOF';
  const buf = Buffer.concat([Buffer.from(parts.join(''), 'latin1'), z, Buffer.from(tail, 'latin1')]);
  const r = await I.pdf(new Uint8Array(buf));
  assert.deepStrictEqual(r.items.map((x) => x.text), ['Karim Uddin', '1,705', 'হাসান', '120']);
  const rows = I.rows(r.items, { width: r.width, plain: true });
  assert.deepStrictEqual(rows.map((x) => [x.name, x.amount]), [['Karim Uddin', 170500], ['হাসান', 12000]]);
});
