#!/usr/bin/env node
/*
 * b131 — the barcode library (ZXing) is a file read when it is first needed, not a part of the page:
 *   1  nothing of it at start and unlock          2  every use works the first time from a fresh page (no BarcodeDetector),
 *      and the payment QR on a sent page / picture / print reads back exactly
 *   3  a phone with its own BarcodeDetector doesn't read it      4  the file missing: a plain message; back again: it works
 *   5  a double tap, a sheet closed meanwhile     6  the page's size     7  "Close the day" beside / under a big amount
 *   node test/b131.js          (made-up codes and QRs only)
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');
const { payload } = require('./fixtures/banglaqr.js');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-131-'));
const LIB = path.join(__dirname, '..', 'node_modules', '@zxing', 'library', 'umd', 'index.min.js');
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };
const J = JSON.stringify, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EAN = '8901234567890', QR = payload(), STICKER = '{SN:8H0A1B2PAZ12345,DT:IPC-A26LP-D,SC:L2AB34CD,NC:009}';
const DAY = 86400000, TODAY = Math.floor((Date.now() + 6 * 36e5) / DAY) * DAY - 6 * 36e5;

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'জয়তুন স্টোর', ownerName: 'করিম', plan: 'standard', days: 900, maxDevices: 9 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, J({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  step('6 · the page: small, and without the library');
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'ignore' });
  const DIST = path.join(__dirname, '..', 'dist'), real = fs.readFileSync(path.join(DIST, 'FaceLedgerOnline.htm'), 'utf8'), size = fs.statSync(path.join(DIST, 'FaceLedgerOnline.htm')).size;
  must(size < 2600000, `dist/FaceLedgerOnline.htm: ${size.toLocaleString('en')} bytes`);
  must(!/HybridBinarizer\s*=\s*function|ZXingStringEncoding=|createAbstractExpandedDecoder/.test(real) && fs.readFileSync(path.join(DIST, 'assets', 'lib', 'zxing.js')).equals(fs.readFileSync(LIB)), 'the library is not in it: the same file, unchanged, is at assets/lib/zxing.js');
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'ignore', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(DIST, 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(DIST, 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  const FILE = path.join(TMP, 'assets', 'lib', 'zxing.js'), missing = (on) => fs.renameSync(on ? FILE : FILE + '.off', on ? FILE + '.off' : FILE);

  // a page of its own that draws the test pictures and reads QRs back (never the app's page)
  const CH = process.env.CHROME || '/usr/bin/google-chrome', ARGS = ['--no-sandbox', '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'];
  const lab = await (await chromium.launch({ executablePath: CH, args: ARGS })).newPage(); await lab.addScriptTag({ path: LIB });
  const draw = (o) => lab.evaluate((o) => {
    const Z = window.ZXing, c = document.createElement('canvas'); c.width = o.w; c.height = o.h; const g = c.getContext('2d'); g.fillStyle = '#b9b3a8'; g.fillRect(0, 0, o.w, o.h);
    const h = new Map(); h.set(Z.EncodeHintType.ERROR_CORRECTION, Z.QRCodeDecoderErrorCorrectionLevel.M);
    const m = o.ean ? null : Z.QRCodeEncoder.encode(o.text, Z.QRCodeDecoderErrorCorrectionLevel.M, h).getMatrix();
    const n = o.ean ? o.ean.length : m.getWidth(), px = o.px, H = o.ean ? o.bar : n * px, x0 = Math.round(o.x - (n * px) / 2), y0 = Math.round(o.y - H / 2);
    g.fillStyle = '#fff'; g.fillRect(x0 - 10 * px, y0 - 4 * px, (n + 20) * px, H + 8 * px); g.fillStyle = '#111';
    if (o.ean) { for (let i = 0; i < n; i++) if (o.ean[i] === '1') g.fillRect(x0 + i * px, y0, px, H); } else for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m.get(x, y) === 1) g.fillRect(x0 + x * px, y0 + y * px, px, px);
    if (!o.raw) return c.toDataURL('image/png');
    const d = g.getImageData(0, 0, o.w, o.h).data; let s = ''; for (let i = 0; i < o.w * o.h; i++) s += String.fromCharCode(Math.max(16, Math.min(235, d[i * 4]))); return btoa(s);
  }, o);
  /** the text of a QR in a picture (at: only that square of it) */
  const readBack = (url, at) => lab.evaluate(async ([u, a]) => {
    const im = new Image(); im.src = u; await im.decode(); const side = a ? (a.n + 8) * a.mod : 0, c = document.createElement('canvas'); c.width = side || im.naturalWidth; c.height = side || im.naturalHeight; c.getContext('2d').drawImage(im, a ? -a.x : 0, a ? -a.y : 0);
    const Z = window.ZXing, h = new Map(); h.set(Z.DecodeHintType.TRY_HARDER, true); try { return new Z.QRCodeReader().decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(c))), h).getText(); } catch (e) { return 'ERR ' + e; }
  }, [url, at]);
  const EL = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'], inv = (x) => x.replace(/./g, (c) => (c === '1' ? '0' : '1')), rev = (x) => x.split('').reverse().join('');
  const PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  const bars = (code) => '101' + [1, 2, 3, 4, 5, 6].map((i) => (PAR[+code[0]][i - 1] === 'L' ? EL[+code[i]] : rev(inv(EL[+code[i]])))).join('') + '01010' + [7, 8, 9, 10, 11, 12].map((i) => inv(EL[+code[i]])).join('') + '101';
  const video = async (name, o) => { const Y = Buffer.from(await draw({ w: 640, h: 480, x: 320, y: 240, raw: true, ...o }), 'base64'), f = Buffer.concat([Buffer.from('FRAME\n'), Y, Buffer.alloc((640 * 480) / 2, 128)]), to = path.join(TMP, name); fs.writeFileSync(to, Buffer.concat([Buffer.from('YUV4MPEG2 W640 H480 F30:1 Ip A1:1 C420jpeg\n'), ...Array(10).fill(f)])); return to; };
  const V = { ean: await video('ean.y4m', { ean: bars(EAN), px: 2, bar: 110 }), qr: await video('qr.y4m', { text: QR, px: 4 }), sticker: await video('st.y4m', { text: STICKER, px: 6 }) };

  const errs = []; global.__errs = errs;
  /** a phone with the shop in it, its camera showing `vid`; own: it has its own BarcodeDetector */
  async function phone(vid, o = {}) {
    const browser = await chromium.launch({ executablePath: CH, args: [...ARGS, `--use-file-for-fake-video-capture=${vid}`] });
    const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka', acceptDownloads: true, permissions: ['camera'],
      userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
    await ctx.addInitScript(([own, native]) => {
      window.__det = 0;
      window.BarcodeDetector = undefined; delete window.BarcodeDetector;
      if (own) window.BarcodeDetector = class { static async getSupportedFormats() { return ['ean_13', 'qr_code']; } async detect() { window.__det++; return [{ rawValue: own }]; } };
      if (native) window.Capacitor = { isNativePlatform: () => true, Plugins: { FLCamera: {}, FLDevice: {} }, addListener() { return { remove() {} }; },
        nativePromise(plugin, method) { if (method === 'scanBarcode') return Promise.reject(new Error('scan_unavailable')); if (method === 'status') return Promise.resolve({ notifications: true, battery: true, reopen: true, running: true, sdk: 34 }); if (plugin === 'FLCamera' && method === 'scan') return Promise.resolve({ found: [] }); return Promise.resolve({}); } };
      localStorage.setItem('fl.camWhy', '1');
    }, [o.own || '', !!o.native]);
    const p = await ctx.newPage(), reads = [];
    p.on('request', (r) => { if (/lib\/zxing\.js/.test(r.url())) reads.push(r.url()); });
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|device\.scanBarcode Error: scan_unavailable/.test(m.text())) errs.push(m.text()); });
    p.on('dialog', (d) => d.accept());
    const fresh = async () => {
      reads.length = 0; await p.goto('file://' + APP);
      await p.waitForFunction(() => /কাউন্টারে কে আছেন|Who is (at|using) the counter/.test(document.body.innerText) || document.querySelector('.pinpad') || document.querySelector('#homeReceive'), null, { timeout: 60000 });
      if (!(await p.$('.pinpad')) && !(await p.$('#homeReceive'))) { await p.getByText('করিম', { exact: true }).first().click(); await p.waitForSelector('.pinpad'); }
      if (await p.$('.pinpad')) for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`);
      await p.waitForSelector('#homeReceive', { timeout: 30000, state: 'attached' }); if (await p.$('#tourSkip')) await p.click('#tourSkip');
      await sleep(1200);
      if (await p.evaluate(() => typeof window.ZXing) !== 'undefined' || reads.length) throw new Error('FAILED: the library was read at start');
    };
    await p.goto('file://' + APP); await p.waitForSelector('.lang-card', { timeout: 60000 }); await p.click('.lang-card[data-pick="bn"]'); await p.click('#langGo');
    await p.evaluate(async ([ean, qr]) => {
      const f = window.fl.call; await f('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' }); await f('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: 'জয়তুন স্টোর' });
      await f('local.set', { confirmAfterSave: false, speakAloud: false, lang: 'bn' });
      await f('svc.saveProduct', { name: 'সাবান', price: 6000, cost: 5000, unit: 'pcs', barcode: ean });
      const a = await f('svc.createCustomer', { name: 'করিম উদ্দিন', phone: '01712345678' }); await f('svc.createSale', { customerId: a.id, items: [{ name: 'চাল', qty: 2, price: 85000 }], paid: 0 });
      if (qr) await f('svc.saveSettings', { key: 'pay', value: { bkash: '01711223344', qrText: qr, qrName: 'Test Shop Owner', qrCity: 'Dhaka', qrKind: 'bangla', qrAt: '1' } });
    }, [EAN, o.noQr ? '' : QR]);
    await sleep(2500);
    const T = {
      browser, p, reads, fresh, lib: () => p.evaluate(() => !!window.ZXing), toasts: () => p.evaluate(() => [...document.querySelectorAll('#toasts > *')].map((x) => x.innerText.trim()).join(' | ')),
      tab: async (x) => { await p.evaluate((tb) => { [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === tb).click(); }, x); await sleep(600); },
      shut: () => p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) { d._beforeClose = null; d.close(); } document.querySelectorAll('dialog.imp-dlg, dialog.pfb-dlg').forEach((x) => x.__close && x.__close(null)); }),
      cust: async () => { await p.evaluate(() => { const c = window.__fl.S.customers.find((x) => x.name === 'করিম উদ্দিন'); window.__fl.rmOpen('cust:' + c.id); }); await p.waitForSelector('.kpg-tbl .lr:not(.lh)', { timeout: 8000 }); await sleep(500); },
      pay: async () => { await T.tab('settings'); await p.evaluate(() => { const S = window.__fl.S; S.settingsTab = 'counter'; }); await p.evaluate(() => { const b = document.querySelector('#v-settings [data-st="shop"]'); if (b) b.click(); }); if (!(await p.$('#payOpen'))) { await p.click('#v-settings [data-st="shop"]').catch(() => {}); } await p.waitForSelector('#payOpen'); await p.click('#payOpen'); await p.waitForSelector('#paySec'); },
      stmt: async () => { await T.cust(); await p.click('[data-act="stmt"]'); await p.click('#kprMonth'); await p.waitForSelector('#stPrint'); await p.waitForSelector('#stPreview .st-sum'); await p.evaluate(() => { window.__saved = []; window.flSaveFile = (blob, name) => { const r = new FileReader(); r.onload = () => window.__saved.push({ name, url: r.result }); r.readAsDataURL(blob); }; }); },
      prints: () => p.evaluate(() => { window.__printed = []; const ob = new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.tagName === 'IFRAME' && n.srcdoc) window.__printed.push(n.srcdoc); }); ob.observe(document.body, { childList: true }); window.print = () => {}; }),
      page: async () => { await T.cust(); await p.evaluate(() => { window.__flPayBox = null; }); await p.click('[data-act="sharekhata"]'); },
      pageUrl: () => p.evaluate(async () => { const b = await (await fetch(document.querySelector('#kpsPrev img').src)).blob(); return new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); }),
      sell: async () => { await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open] #camBtn'); await sleep(700); await p.click('#camBtn'); },
      onBill: () => p.waitForFunction(() => [...document.querySelectorAll('#dlg #rows .nm, #dlg #rows *')].some((e) => /সাবান/.test(e.value || (e.children.length ? '' : e.textContent))), null, { timeout: 15000 }),
      at: () => p.evaluate(() => window.__flPayQrAt),
    };
    return T;
  }

  step('1 · start and unlock: nothing of the library');
  const A = await phone(V.ean); const p = A.p;
  await A.fresh(); await A.tab('reports'); await A.tab('khata'); await A.tab('counter');
  must(!(await A.lib()) && A.reads.length === 0, 'after start, unlock, হিসাব and খাতা: no window.ZXing, lib/zxing.js not asked for');

  step('2 · each from a fresh page, no BarcodeDetector: works the first time');
  await A.sell(); await A.onBill(); must(await A.lib() && A.reads.length === 1, 'the Sell camera reads the barcode: সাবান is on the bill (the library read once)'); await A.shut();
  await A.fresh(); await A.pay(); await p.waitForSelector('#qrPrev canvas', { timeout: 8000 });
  must((await readBack(await p.evaluate(() => document.querySelector('#qrPrev canvas').toDataURL()))) === QR, 'the QR preview in settings: drawn, and it reads back');
  await A.fresh(); await A.stmt(); await p.click('#stImg'); await p.waitForFunction(() => window.__saved.length, null, { timeout: 8000 });
  let im = (await p.evaluate(() => window.__saved))[0]; fs.writeFileSync(path.join(OUT, 'b131-statement.png'), Buffer.from(im.url.split(',')[1], 'base64')); must(/^statement-/.test(im.name) && (await readBack(im.url, await A.at())) === QR, 'the statement as a picture: its QR reads back exactly');
  await A.fresh(); await A.stmt(); await A.prints(); await p.click('#stPrint'); await p.waitForFunction(() => window.__printed.length, null, { timeout: 8000 });
  must((await readBack(((await p.evaluate(() => window.__printed[0])).match(/<img src="(data:image\/png[^"]+)"/) || [])[1])) === QR, 'the statement printed: its QR reads back exactly');
  await A.fresh(); await A.page(); await p.waitForSelector('#kpsPrev img', { timeout: 10000 });
  must((await readBack(await A.pageUrl(), await A.at())) === QR && A.reads.length === 1, 'a khata page as a picture: its QR reads back exactly');
  await A.shut();

  step('4 · the file can\'t be read: a plain message, the app goes on; back again: the next try works');
  missing(true);
  await A.fresh(); await A.sell(); await p.waitForFunction(() => /স্ক্যান করা যাচ্ছে না/.test(document.querySelector('#toasts').innerText), null, { timeout: 8000 }); must(await p.$('#dlg[open] #sellCam:not(.hidden)'), `the Sell camera: "${await A.toasts()}"; the sheet stays`); await A.shut();
  await A.fresh(); await A.stmt(); await A.prints(); await p.click('#stImg'); await p.waitForFunction(() => /লোড হয়নি/.test(document.querySelector('#toasts').innerText), null, { timeout: 8000 }); await p.click('#stPrint'); await sleep(900);
  must((await p.evaluate(() => window.__saved.length + window.__printed.length)) === 0 && (await p.$('#dlg[open] #stPrint')), `the statement: "${(await A.toasts()).split(' | ')[0]}"; no picture and no print without its QR`);
  missing(false); await p.click('#stImg'); await p.waitForFunction(() => window.__saved.length, null, { timeout: 8000 }); must((await readBack((await p.evaluate(() => window.__saved))[0].url, await A.at())) === QR, 'the file is back: the same button works, with the QR');
  missing(true); await A.fresh(); await A.page(); await p.waitForSelector('#kpsPrev [data-again]', { timeout: 8000 }); await p.screenshot({ path: path.join(OUT, 'b131-missing.png') }); must(/লোড হয়নি/.test(await p.textContent('#kpsPrev')) && !(await p.$('#kpsPrev img')), `the khata page: "${(await p.textContent('#kpsPrev')).trim()}", no picture`);
  missing(false); await p.click('#kpsPrev [data-again]'); await p.waitForSelector('#kpsPrev img', { timeout: 8000 }); must((await readBack(await A.pageUrl(), await A.at())) === QR, 'tapped again: the page with its QR'); await A.shut();
  missing(true); await A.fresh(); await A.pay(); await p.waitForFunction(() => /লোড হয়নি/.test(document.querySelector('#toasts').innerText), null, { timeout: 8000 }); must(!(await p.$('#qrPrev canvas')) && !/undefined|ZXing|asset|Error/i.test(await A.toasts()) && !/undefined|ZXing/i.test(await p.evaluate(() => document.querySelector('#paySec').innerText)), 'the settings preview: the message, no error words');
  missing(false); await A.tab('counter'); await A.pay(); await p.waitForSelector('#qrPrev canvas', { timeout: 8000 }); ok('opened again: the preview is there');
  await p.evaluate(async () => window.fl.call('local.set', { lang: 'en' })); missing(true); await A.fresh(); await A.stmt(); await p.click('#stImg'); await p.waitForFunction(() => document.querySelector('#toasts').innerText.trim(), null, { timeout: 8000 }); must(/^Didn't load — try again/.test(await A.toasts()), `in English: "${await A.toasts()}"`); missing(false); await p.evaluate(async () => window.fl.call('local.set', { lang: 'bn' }));

  step('5 · a double tap; the sheet closed while it loads');
  const slow = (ms) => p.evaluate((d) => { const o = window.FLAssets.script; window.FLAssets.script = async (x) => { await new Promise((r) => setTimeout(r, d)); return o(x); }; }, ms);
  await A.fresh(); await slow(700); await A.stmt(); await A.prints(); await p.evaluate(() => { const b = document.querySelector('#stImg'), c = document.querySelector('#stPrint'); b.click(); b.click(); c.click(); c.click(); }); await sleep(2200);
  must(A.reads.length === 1 && J(await p.evaluate(() => [window.__saved.length, window.__printed.length])) === '[1,1]', 'picture and print tapped twice each: one library load, one picture, one print'); await A.shut();
  await A.fresh(); await slow(700); await A.pay(); await A.tab('counter'); await A.pay(); await A.tab('counter'); await A.pay(); await sleep(1600);
  must(A.reads.length === 1 && (await p.$$('#qrPrev canvas')).length === 1, 'the settings page opened three times while it loads: one load, one QR');
  await A.fresh(); await slow(900); await A.stmt(); await A.prints(); await p.evaluate(() => { document.querySelector('#stImg').click(); document.querySelector('#stPrint').click(); document.querySelector('#dlg [data-close]').click(); }); await sleep(1800); must((await p.evaluate(() => window.__saved.length + window.__printed.length)) === 0 && !(await A.toasts()), 'the statement closed meanwhile: nothing goes out, no message');
  await A.fresh(); await slow(900); await A.page(); await sleep(250); await A.shut(); await A.sell(); await sleep(250); await A.shut(); await sleep(1500); must(!(await A.toasts()), 'the khata page and the Sell camera closed meanwhile: quiet');
  await A.browser.close();

  step('2 · a payment QR added: from the camera, from the gallery');
  const B = await phone(V.qr, { noQr: true }), b = B.p, kept = () => b.evaluate(async () => (await window.fl.call('svc.getSettings')).pay.qrText || '');
  await B.fresh(); await B.pay(); await b.click('#paySec [data-qrw="cam"]'); await b.waitForSelector('#qrrDrawn canvas', { timeout: 20000 }); must((await b.$$('#qrrDrawn canvas')).length === 1 && (await readBack(await b.evaluate(() => document.querySelector('#qrrDrawn canvas').toDataURL()))) === QR, 'the camera reads it; it is drawn once and reads back');
  await b.click('#qrrKeep'); await b.waitForSelector('#qrPrev canvas'); must((await kept()) === QR, 'kept: exactly the same text');
  await b.evaluate(async () => window.fl.call('svc.saveSettings', { key: 'pay', value: { qrText: '', qrName: '', qrCity: '', qrKind: '', qrAt: '' } })); await sleep(1500);
  const GAL = await draw({ text: QR, w: 1080, h: 1920, x: 540, y: 900, px: 9 }), gal = async () => { await b.evaluate((u) => { window.__flQrResult = null; window.__flPickImage = async () => u; }, GAL); await b.click('#paySec [data-qrw="gal"]'); };
  missing(true); await B.fresh(); await B.pay(); await gal(); await b.waitForFunction(() => /লোড হয়নি/.test(document.querySelector('#toasts').innerText), null, { timeout: 8000 }); must(!(await b.$('.qrr')) && (await kept()) === '', `the file missing: "${await B.toasts()}" (not "no QR in this picture")`);
  missing(false); await gal(); await b.waitForFunction(() => window.__flQrResult, null, { timeout: 30000 }); must((await b.evaluate(() => window.__flQrResult.kind)) === 'bangla', 'the file is back: the next try finds it');
  await b.evaluate(() => document.querySelector('.qrr .imp-back').click()); await B.fresh(); await B.pay(); await gal(); await b.waitForSelector('#qrrKeep', { timeout: 30000 }); await b.click('#qrrKeep'); await b.waitForSelector('#qrPrev canvas'); must((await kept()) === QR && B.reads.length === 1, 'from the gallery, a fresh page: found and kept, exactly the same text');
  await B.browser.close();

  step('2 · the camera sticker: scanned, and from a photo');
  const D = await phone(V.sticker, { native: true }), d = D.p;
  const cams = async () => { await D.tab('settings'); await d.click('#v-settings [data-st="cameras"]'); await d.waitForSelector('#addStream'); await d.click('#addStream'); await d.waitForSelector('.cqr:not(.cqrp)'); await sleep(300); };
  const gotIt = () => d.waitForSelector('#qrSteps', { timeout: 20000 });
  await D.fresh(); await cams(); await d.click('.cqr:not(.cqrp)'); await gotIt(); must(D.reads.length === 1 && !(await d.$('dialog.scan-dlg')), 'the sticker scan reads it the first time'); await D.shut();
  const pick = async (url) => { const [fc] = await Promise.all([d.waitForEvent('filechooser'), d.click('.cqrp')]); await fc.setFiles({ name: 's.png', mimeType: 'image/png', buffer: Buffer.from(url.split(',')[1], 'base64') }); };
  const SP = await draw({ text: STICKER, w: 2400, h: 1800, x: 1700, y: 600, px: 9 });
  await D.fresh(); await cams(); await pick(SP); await gotIt(); must(D.reads.length === 1, 'a small sticker in a big photo: read the first time'); await D.shut();
  missing(true); await D.fresh(); await cams(); await d.click('.cqr:not(.cqrp)'); await d.waitForFunction(() => /স্ক্যান করা যাচ্ছে না/.test(document.querySelector('#toasts').innerText), null, { timeout: 8000 }); must(!(await d.$('dialog.scan-dlg')), `the file missing: "${await D.toasts()}", no scan screen`);
  await d.evaluate(() => { document.querySelector('#toasts').innerHTML = ''; }); await pick(SP); await d.waitForFunction(() => /স্ক্যান করা যাচ্ছে না/.test(document.querySelector('#toasts').innerText), null, { timeout: 8000 }); ok('…and for a photo');
  missing(false); await d.click('.cqr:not(.cqrp)'); await gotIt(); ok('the file is back: the scan works'); await D.shut();
  await D.fresh(); await d.evaluate(() => { const o = window.FLAssets.script; window.FLAssets.script = async (x) => { await new Promise((r) => setTimeout(r, 700)); return o(x); }; }); await cams(); await d.evaluate(() => { window.__scans = 0; new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.classList && n.classList.contains('scan-dlg')) window.__scans++; }))).observe(document.body, { childList: true }); const x = document.querySelector('.cqr:not(.cqrp)'); x.click(); x.click(); }); await gotIt(); await sleep(600); must((await d.evaluate(() => window.__scans)) === 1 && D.reads.length === 1, 'tapped twice while it loads: one scan screen, one load'); await D.shut();
  await D.browser.close();

  step('3 · a phone with its own BarcodeDetector');
  const E = await phone(V.ean, { own: EAN }); await E.fresh(); await E.sell(); await E.onBill(); must((await E.p.evaluate(() => window.__det)) >= 3 && !(await E.lib()) && E.reads.length === 0, 'the Sell camera uses it: the library is not read');
  await E.browser.close();

  step('7 · হিসাব: "দিন শেষ" under the amount, as wide as the card (b136)');
  const G = await phone(V.ean), g = G.p; await G.fresh();
  const box = () => g.evaluate(() => { const d = document.querySelector('.rep-drawer'), r = (e) => { const x = e.getBoundingClientRect(); return { l: x.left, r: x.right, t: x.top, b: x.bottom }; }, rg = document.createRange(); rg.selectNodeContents(d.querySelector('b')); const w = r(rg), s = r(d.querySelector('p')), b = r(d.querySelector('button')), c = r(d); return { amt: d.querySelector('b').textContent, w, s, b, c, below: b.t >= w.b - 0.5, hit: b.l < w.r + 4 && w.l < b.r && b.t < w.b && w.t < b.b, out: Math.max(w.r, b.r, s.r) > c.r - 10 || b.b > c.b, h: Math.round(c.b - c.t) }; });
  const views = [['bn', 360, 'm', 'light'], ['bn', 360, 'm', 'dark'], ['bn', 320, 'm', 'light'], ['bn', 360, 'l', 'light'], ['bn', 320, 'l', 'dark'], ['en', 360, 'm', 'light'], ['en', 320, 'm', 'light'], ['en', 320, 'm', 'dark'], ['en', 360, 'l', 'dark'], ['en', 320, 'l', 'light']];
  for (const [what, add] of [['small', 0], ['crore', 24691300000]]) {
    if (add) await g.evaluate((v) => window.fl.call('svc.createSale', { customerId: 'cash-sale', amount: v, paid: null, method: 'cash' }), add);
    else await g.evaluate(() => window.fl.call('svc.createSale', { customerId: 'cash-sale', amount: 25000, paid: null, method: 'cash' }));
    for (const [l, w, ts, th] of views) {
      await g.setViewportSize({ width: w, height: 780 }); await g.evaluate(async ([a, b, c]) => { await window.fl.call('local.set', { textSize: a, lang: b, theme: c }); }, [ts, l, th]); await sleep(700); await G.tab('counter'); await G.tab('reports'); await g.waitForSelector('.rep-drawer'); await g.evaluate(() => document.querySelector('.rep-drawer').scrollIntoView({ block: 'center' })); await sleep(250);
      const B = await box(); await g.screenshot({ path: path.join(OUT, `b131-drawer-${what}-${l}-${w}-${ts}-${th}.png`) });
      must(!B.hit && !B.out && B.below && Math.abs((B.b.l - B.c.l) - (B.c.r - B.b.r)) <= 1 && B.b.l - B.c.l <= 20, `${l} ${w}dp${ts === 'l' ? ' large text' : ''} ${th}: ${B.amt}, the button ${B.below ? 'below' : 'beside'} it`);
      (global.__dr = global.__dr || []).push([what, l, w, ts, B]);
    }
  }
  if (process.env.B131_BOX) fs.writeFileSync(process.env.B131_BOX, J(global.__dr));
  await G.browser.close();
  await lab.context().browser().close();
  if (errs.length) throw new Error('FAILED: console errors: ' + errs.slice(0, 4).join(' | '));
  console.log('\nb131 PASSED');
  srv.close && srv.close();
}
main().then(() => process.exit(0)).catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error('page errors:', global.__errs.slice(0, 5)); process.exit(1); });
