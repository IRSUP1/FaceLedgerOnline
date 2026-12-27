#!/usr/bin/env node
/* Barcode scanning in the phone app (Android plugins simulated; Chrome's fake camera shows a barcode):
 *  1. a camera button sits next to the box in New sale, and a Scan button in the Barcode field of Add product
 *  2. a barcode in the camera's square -> the product is added to the sale
 *  3. the real reader reads the barcode from the camera picture (a made-up one, drawn here)
 *  4. Add product: the barcode sheet fills the Barcode field
 *  5. a handheld scanner (types the code + Enter) still works
 * (b132: it draws its own video, so it needs no file and no code by hand. Since b106 the camera of New sale is inside
 *  the sheet and never opens Google's scanner screen; that one is only for camera stickers — sticker.js checks it.)
 *   node test/barcode.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { personalise } = require('./personalise');
const CODE = '8901234567890'; // made up
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-bc-'));
const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const APP = path.join(TMP, 'FaceLedger.htm');
personalise(null, APP, { trialDays: 7, name: 'Rafiq Tech' });
const ok = (m) => console.log('  ✓ ' + m);

/** a still camera picture (y4m, 640x480, grey) with an EAN-13 barcode in the middle */
function barcodeVideo(code, to) {
  const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'], inv = (x) => x.replace(/./g, (c) => (c === '1' ? '0' : '1')), rev = (x) => x.split('').reverse().join('');
  const PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  const bars = '101' + [1, 2, 3, 4, 5, 6].map((i) => (PAR[+code[0]][i - 1] === 'L' ? L[+code[i]] : rev(inv(L[+code[i]])))).join('') + '01010' + [7, 8, 9, 10, 11, 12].map((i) => inv(L[+code[i]])).join('') + '101';
  const W = 640, H = 480, px = 2, Y = Buffer.alloc(W * H, 175), x0 = (W - bars.length * px) >> 1, y0 = 185, h = 110;
  const box = (x, y, w, hh, v) => { for (let j = y; j < y + hh; j++) Y.fill(v, j * W + x, j * W + x + w); };
  box(x0 - 20, y0 - 8, bars.length * px + 40, h + 16, 235);
  for (let i = 0; i < bars.length; i++) if (bars[i] === '1') box(x0 + i * px, y0, px, h, 17);
  const frame = Buffer.concat([Buffer.from('FRAME\n'), Y, Buffer.alloc((W * H) / 2, 128)]);
  fs.writeFileSync(to, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F30:1 Ip A1:1 C420jpeg\n`), ...Array(10).fill(frame)]));
  return to;
}
const Y4M = barcodeVideo(CODE, path.join(TMP, 'barcode.y4m'));

const FAKE = () => {
  window.__native = { calls: [], googleScanner: 'ok' };
  window.Capacitor = {
    isNativePlatform: () => true, Plugins: { FLCamera: {}, FLDevice: {} }, addListener() { return { remove() {} }; },
    nativePromise(plugin, method, o) {
      window.__native.calls.push({ plugin, method });
      if (method === 'scanBarcode') {
        if (window.__native.googleScanner === 'missing') return Promise.reject(new Error('scan_unavailable'));
        return Promise.resolve({ code: window.__native.googleCode, format: 32 });
      }
      if (method === 'status') return Promise.resolve({ notifications: true, battery: true, reopen: true, running: true, sdk: 34 });
      return Promise.resolve({});
    },
  };
};

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--allow-file-access-from-files', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${Y4M}`] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true, permissions: ['camera'],
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  await ctx.addInitScript(FAKE); await ctx.addInitScript(() => { localStorage.setItem('fl.camWhy', '1'); window.BarcodeDetector = undefined; delete window.BarcodeDetector; }); // (the app's own reader, not the browser's)
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  try {
    await page.goto('file://' + APP);
    await page.waitForSelector('#setupForm', { timeout: 60000 });
    await page.evaluate(async (code) => {
      await window.fl.call('local.set', { lang: 'en' });
      await window.fl.call('auth.setupOwner', { name: 'Owner', pin: '1234' });
      window.__cid = (await window.fl.call('svc.createCustomer', { name: 'Shirin', phone: '' })).id;
      await window.fl.call('svc.saveProduct', { name: 'Miniket Rice 5kg', price: 38000, cost: 35000, unit: 'bag', barcode: code });
      await window.fl.call('svc.saveProduct', { name: 'Lux Soap', price: 6000, unit: 'pcs', barcode: '1111111111116' });
    }, CODE);
    await page.waitForSelector('#homeReceive', { timeout: 30000 });
    // the bill: what a row says, and what is in it
    const line = (name) => page.evaluate((n) => { const r = [...document.querySelectorAll('#rows .ci')].find((x) => x.querySelector('.ci-nm').textContent === n), l = window.__flSell.cart().find((x) => x.name === n); return r && l ? { qty: l.qty, price: l.price, shown: r.querySelector('.ci-qty').textContent.trim() } : null; }, name);
    const onBill = async (name, qty, ms) => { const end = Date.now() + ms; let l = null; while (Date.now() < end) { l = await line(name); if (l && l.qty === qty && l.shown.startsWith(String(qty))) return l; await page.waitForTimeout(150); } throw new Error(`${name} x ${qty} is not on the bill: ${JSON.stringify(l)}`); };
    const show = (code) => page.evaluate((c) => { window.__flSellCode = c; }, code); // what the camera has in its square ('' nothing; undefined: the real picture)
    const takeAway = async () => { await show(''); await page.waitForTimeout(1400); };

    // 1 + 2: New sale, the camera button, a code in the square
    await page.evaluate(() => window.__fl.showCustomer(window.__cid)); await page.waitForTimeout(500);
    await page.click('#nav .sellfab'); await page.waitForSelector('#dlg[open] #scan', { state: 'attached' }); await page.waitForTimeout(600);
    await page.click('[data-smode="items"]'); await page.waitForTimeout(300); // (the "Pick items" side)
    await page.waitForSelector('#camBtn');
    const near = await page.evaluate(() => { const a = document.querySelector('#scan').getBoundingClientRect(), b = document.querySelector('#camBtn').getBoundingClientRect(); return Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) < 12 && b.left - a.right < 60 && b.width >= 40; });
    if (!near) throw new Error('the camera button is not beside the box');
    await page.screenshot({ path: path.join(OUT, 'bc-sale-button.png') });
    ok('New sale: a camera button next to the box');
    await show('1111111111116'); await page.click('#camBtn');
    await onBill('Lux Soap', 1, 10000);
    if (await page.evaluate(() => window.__native.calls.some((c) => c.method === 'scanBarcode'))) throw new Error("New sale opened Google's scanner");
    ok('a barcode in the camera\'s square -> Lux Soap added');
    await page.click('#camBtn');

    // 3: the real picture -> our own reader reads the barcode from the camera
    await show(undefined);
    await page.click('#camBtn');
    await page.waitForSelector('#sellCam video', { timeout: 10000 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(OUT, 'bc-own-scanner.png') });
    await onBill('Miniket Rice 5kg', 1, 20000);
    ok('our own reader read the barcode in the picture -> Miniket Rice 5kg added');
    await page.waitForTimeout(1500); await onBill('Miniket Rice 5kg', 1, 1000); // (held in view: once)
    await page.click('#camBtn'); await page.waitForFunction(() => document.querySelector('#sellCam').classList.contains('hidden'));
    if (await page.locator('#sellCam video').count()) throw new Error('the camera did not close');

    // scanning the same product again adds to its quantity
    await page.click('#camBtn');
    await onBill('Miniket Rice 5kg', 2, 20000);
    ok('scanned again -> quantity 2');
    await page.click('#camBtn');

    // 5: handheld scanner: types the code and Enter
    await page.fill('#scan', '');
    await page.type('#scan', '1111111111116'); await page.keyboard.press('Enter');
    await onBill('Lux Soap', 2, 10000);
    ok('handheld scanner (code + Enter) still works');
    await page.screenshot({ path: path.join(OUT, 'bc-sale-rows.png') });

    // (b106: a code with a wrong check digit is a misread and is dropped, so this made-up one has a right one)
    // an unknown barcode: add the product right there, then it is in the sale with name and price
    await show('8941100500019'); await page.click('#camBtn');
    await page.waitForSelector('dialog.pf-dlg #pfSave', { timeout: 10000 }); // (b115: the product form, over the bill)
    if ((await page.inputValue('dialog.pf-dlg input[name=barcode]')) !== '8941100500019') throw new Error('new-product form lacks the scanned code');
    await page.screenshot({ path: path.join(OUT, 'bc-new-product.png') });
    await page.fill('dialog.pf-dlg input[name=name]', 'Pran Mango Juice 250ml');
    await page.fill('dialog.pf-dlg input[name=price]', '30');
    await page.click('#pfSave');
    if ((await onBill('Pran Mango Juice 250ml', 1, 10000)).price !== 3000 || (await page.$('dialog.pf-dlg'))) throw new Error('added without its price, or the form stayed');
    ok('unknown barcode -> name + price once -> added to the sale with its price');
    await takeAway(); await show('8941100500019');
    await onBill('Pran Mango Juice 250ml', 2, 10000);
    ok('next scan of that barcode finds the product (quantity 2)');

    // the same code with an extra leading zero (UPC-A read as EAN-13) still matches
    await takeAway(); await show('0' + '8941100500019');
    await onBill('Pran Mango Juice 250ml', 3, 10000);
    ok('same code with a leading zero still matches');
    await page.screenshot({ path: path.join(OUT, 'bc-sale-after-new.png') });
    await page.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; d.close(); });

    // 4: Add product: Scan fills the Barcode field
    await page.click('#nav [data-tab=settings]'); await page.click('[data-st=products]');
    await page.click('#addProd'); await page.waitForSelector('.ach-sheet'); await page.waitForTimeout(400);
    await page.evaluate(() => { const d = document.querySelector('#dlg'); d.close(); window.__flScanCode = '4006381333931'; window.__flProductForm(null, {}); });
    await page.waitForSelector('#pfBScan'); await page.click('#pfBScan');
    await page.waitForFunction(() => document.querySelector('dialog.pf-dlg input[name=barcode]').value === '4006381333931', null, { timeout: 10000 });
    await page.screenshot({ path: path.join(OUT, 'bc-product.png') });
    ok('Add product: Scan fills the Barcode field');

    if (errs.length) throw new Error('page errors: ' + errs.join(' | '));
    console.log('\nBARCODE TEST PASSED');
  } catch (e) {
    await page.screenshot({ path: path.join(OUT, 'bc-fail.png') }).catch(() => {});
    console.error('FAILED:', e.message, errs);
    process.exitCode = 1;
  } finally { await browser.close(); }
})();
