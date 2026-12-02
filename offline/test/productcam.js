#!/usr/bin/env node
/*
 * End-to-end test of the product camera: the real page in Chrome, as a phone (390px), against a stand-in
 * licence server. Pictures of made-up packs (drawn on a canvas, then tilted / moved / dimmed like a hand
 * would) stand in for products held to the camera.
 *
 *  cash sale (no customer): paid in full, change to give back, the list, cancel ->
 *  the network starts and passes its self-test (processor engine; graphics engine too) ->
 *  New sale: Camera button -> nothing learned yet: "which product is this?" -> pick -> on the bill, remembered ->
 *  the same pack again (held differently): offered first, one tap -> quantity 2 ->
 *  Products: "Show to camera" (3 looks, the same picture twice is refused) -> saved -> known in a sale ->
 *  a pack the shop never showed: "Another product" -> new product with a price, right there ->
 *  Forget -> Bangla -> the real camera path (Chrome's stand-in camera) -> nothing but the licence server
 *  was contacted and no look left the phone.
 *
 *   node test/productcam.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-pcam-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (cond, m) => { if (!cond) throw new Error('FAILED: ' + m); ok(m); };

// Made-up packs. window.__pack(name, variant) puts one "in front of the camera".
const PACKS = () => {
  const designs = {
    tea: (g) => { g.fillStyle = '#b3261e'; g.fillRect(60, 30, 280, 340); g.fillStyle = '#f7d774'; g.beginPath(); g.ellipse(200, 150, 100, 60, 0, 0, 7); g.fill(); g.fillStyle = '#3b1d0c'; g.font = 'bold 54px sans-serif'; g.fillText('TAZA', 132, 168); g.fillStyle = '#fff'; g.font = 'bold 30px sans-serif'; g.fillText('BLACK TEA', 112, 280); g.fillText('200 g', 160, 330); },
    soap: (g) => { g.fillStyle = '#e9f6ff'; g.fillRect(40, 110, 320, 180); g.fillStyle = '#1565c0'; g.fillRect(40, 110, 320, 46); g.fillStyle = '#0d47a1'; g.font = 'italic bold 64px serif'; g.fillText('Lila', 130, 235); g.fillStyle = '#ec407a'; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(80 + i * 60, 268, 9, 0, 7); g.fill(); } },
    salt: (g) => { g.fillStyle = '#fafafa'; g.fillRect(90, 20, 220, 360); g.fillStyle = '#2e7d32'; g.fillRect(90, 20, 220, 90); g.fillRect(90, 320, 220, 60); g.fillStyle = '#fff'; g.font = 'bold 44px sans-serif'; g.fillText('SALT', 148, 82); g.strokeStyle = '#2e7d32'; g.lineWidth = 8; g.strokeRect(130, 150, 140, 130); g.fillStyle = '#2e7d32'; g.font = 'bold 34px sans-serif'; g.fillText('1 kg', 165, 228); },
    milk: (g) => { g.fillStyle = '#fff59d'; g.fillRect(70, 40, 260, 320); g.fillStyle = '#4e342e'; g.beginPath(); g.moveTo(70, 40); g.lineTo(330, 40); g.lineTo(330, 140); g.lineTo(70, 200); g.fill(); g.fillStyle = '#fff'; g.font = 'bold 46px sans-serif'; g.fillText('MOO', 150, 110); g.fillStyle = '#4e342e'; g.font = 'bold 36px sans-serif'; g.fillText('milk powder', 92, 280); g.fillText('500 g', 150, 330); },
    chips: (g) => { g.fillStyle = '#ff6f00'; g.fillRect(50, 30, 300, 340); g.fillStyle = '#212121'; for (let i = 0; i < 6; i++) g.fillRect(50, 60 + i * 55, 300, 14); g.fillStyle = '#fff'; g.beginPath(); g.arc(200, 200, 95, 0, 7); g.fill(); g.fillStyle = '#d50000'; g.font = 'bold 50px sans-serif'; g.fillText('CRNCH', 122, 218); },
    biscuit: (g) => { g.fillStyle = '#6a1b9a'; g.fillRect(30, 120, 340, 160); g.fillStyle = '#ffd54f'; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(80 + i * 80, 200, 30, 0, 7); g.fill(); } g.fillStyle = '#fff'; g.font = 'bold 30px sans-serif'; g.fillText('Nice Biscuit', 110, 268); },
  };
  window.__pack = (name, v = 0) => {
    const c = document.createElement('canvas'); c.width = c.height = 400;
    const g = c.getContext('2d');
    // a shop counter behind the pack, different every time
    const bg = ['#8d6e63', '#90a4ae', '#a1887f', '#78909c', '#bcaaa4'][v % 5]; g.fillStyle = bg; g.fillRect(0, 0, 400, 400);
    g.fillStyle = 'rgba(0,0,0,.12)'; for (let i = 0; i < 9; i++) g.fillRect((i * 53 + v * 31) % 400, 0, 6, 400);
    g.save();
    g.translate(200 + [0, 14, -12, 8, -6][v % 5], 200 + [0, -10, 12, 6, -14][v % 5]);
    g.rotate([0, 0.1, -0.08, 0.05, -0.12][v % 5]);
    const k = [1, 0.9, 1.06, 0.84, 0.96][v % 5]; g.scale(k, k);
    g.translate(-200, -200);
    designs[name](g);
    g.restore();
    g.fillStyle = `rgba(${v % 2 ? '0,0,0' : '255,255,255'},${[0, 0.12, 0.08, 0.16, 0.05][v % 5]})`; g.fillRect(0, 0, 400, 400); // light
    window.__flProductFrame = c;
    return c;
  };
};

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'Karim Store', ownerName: 'Karim', plan: 'standard', days: 200, maxDevices: 5 });

  step('build the page against the stand-in server');
  const cfg = path.join(TMP, 'config.json');
  fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'inherit', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'FaceLedgerOnline.htm');
  fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP);
  const html = fs.readFileSync(APP, 'utf8');
  must(/window\.FL_PRODUCT_NET = "/.test(html), 'the picture network travels inside the page');
  must(/connect-src 'self' data: blob: http:\/\/127\.0\.0\.1:47321 http:\/\/127\.0\.0\.1:\d+;/.test(html), 'the page may still talk to the licence server only');

  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ['camera'],
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  await ctx.addInitScript(PACKS);
  const p = await ctx.newPage();
  const errs = [], net = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|rec_not_supported/.test(m.text())) errs.push(m.text()); });
  p.on('request', (r) => { if (!/^(file|data|blob|about):/.test(r.url())) net.push({ url: r.url(), body: r.postData() || '' }); });
  p.on('dialog', (d) => d.accept());
  const shot = (name) => p.screenshot({ path: path.join(OUT, name + '.png') });
  const fits = async (label) => {
    const bad = await p.evaluate(() => {
      const w = window.innerWidth, out = [];
      for (const el of document.querySelectorAll('dialog.see-dlg[open] *, #dlg[open] .pteach, #dlg[open] .pteach *, #dlg[open] .qsbar *')) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || el.classList.contains('see-frame')) continue;
        if (r.right > w + 1 || r.left < -1) out.push((el.id || el.className || el.tagName) + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
        if (el.tagName === 'BUTTON' && r.height < 36) out.push('small tap target ' + Math.round(r.height) + 'px: ' + (el.id || el.textContent.trim().slice(0, 20)));
      }
      return out.slice(0, 5);
    });
    must(bad.length === 0, `${label}: nothing cut off at 390px, buttons finger-sized${bad.length ? ' — ' + bad.join(' | ') : ''}`);
  };
  const rows = () => p.$$eval('#rows .it:not(.ih)', (rs) => rs.map((r) => [r.querySelector('.nm').value, r.querySelector('.qt').value, r.querySelector('.pr').value].join('|')).filter((x) => !x.startsWith('|')));
  const products = () => p.evaluate(async () => Object.fromEntries((await window.fl.call('svc.listProducts', { includeArchived: true })).map((x) => [x.name, x.lk])));
  const decision = () => p.getAttribute('dialog.see-dlg', 'data-decision');
  const answered = () => p.waitForFunction(() => { const d = document.querySelector('dialog.see-dlg'); return d && d.dataset.decision; }, null, { timeout: 60000 });
  const closed = () => p.waitForFunction(() => !document.querySelector('dialog.see-dlg'), null, { timeout: 15000 });

  await p.goto('file://' + APP);
  await p.waitForSelector('#obNew', { timeout: 60000 });
  await p.evaluate(async () => {
    await window.fl.call('local.set', { lang: 'en' });
    await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'Test phone' });
    await window.fl.call('auth.setupOwner', { name: 'Karim', pin: '1234', shopName: 'Karim Store' });
    window.__cid = (await window.fl.call('svc.createCustomer', { name: 'Shirin', phone: '' })).id;
    for (const [name, price] of [['Taza Black Tea 200g', 12000], ['Lila Soap', 4500], ['Salt 1kg', 4000], ['Moo Milk Powder 500g', 42000]]) await window.fl.call('svc.saveProduct', { name, price });
  });
  const pinIn = async () => { await p.waitForSelector('.pinpad', { timeout: 60000 }); for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`); await p.waitForSelector('#camGrid', { timeout: 30000 }); };
  await p.waitForFunction(() => document.querySelector('#camGrid') || document.querySelector('.pinpad'), null, { timeout: 30000 }).catch(async () => { await shot('pcam-00-debug'); console.log(await p.evaluate(() => document.querySelector('#root').innerText.slice(0, 300)), errs); throw new Error('did not reach the app'); });
  if (!(await p.$('#camGrid'))) await pinIn();

  step('cash sale: a sale with no customer');
  must((await p.textContent('#v-counter .cash-new')).trim() === 'Cash sale' && (await p.textContent('#v-counter .cash-list')).trim() === 'Today’s cash sales', 'Counter screen: "Cash sale" and "Today’s cash sales" buttons');
  await p.click('#v-counter .cash-new');
  await p.waitForSelector('#dlg[open] #rows');
  must((await p.textContent('#dlg h2')) === 'Cash sale — no customer' && /For a buyer who pays now/.test(await p.textContent('.cash-hint')), 'opens "Cash sale — no customer" without choosing anyone');
  must(await p.$eval('.paidbtns', (e) => e.classList.contains('hidden')) && /Cash received/.test(await p.textContent('#dlg label:has(input[name=paid])')) && (await p.textContent('#sDueL')) === 'Change to give back', 'no baki here: "Cash received (optional)" and "Change to give back"');
  must(!!(await p.$('#seeCam')) && !!(await p.$('#scanCam')), 'Scan and Camera work in a cash sale too');
  await p.fill('#rows .nm', 'Salt 1kg'); await p.dispatchEvent('#rows .nm', 'change');
  await p.fill('#rows .qt', '2');
  await p.waitForFunction(() => /80/.test(document.querySelector('#sTotal').textContent));
  await p.fill('#dlg input[name=paid]', '50');
  await p.click('#dlg button[type=submit]');
  await p.waitForFunction(() => /must be paid in full/.test(document.querySelector('#dlg .err').textContent));
  ok('less cash than the bill is refused: "A cash sale must be paid in full. For baki, sell from the customer’s account."');
  await p.fill('#dlg input[name=paid]', '100');
  must(/20/.test(await p.textContent('#sDue')), '100 received for a bill of 80 -> change to give back 20');
  await p.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('#dlg[open] *')) { const r = el.getBoundingClientRect(); if (r.width && r.height && (r.right > innerWidth + 1 || r.left < -1)) out.push(el.id || el.className || el.tagName); }
    if (out.length) throw new Error('cut off: ' + out.slice(0, 4).join(', '));
  });
  ok('cash sale screen: nothing cut off at 390px'); await shot('pcam-10-cash-sale');
  await p.click('#dlg button[type=submit]');
  await p.waitForFunction(() => !document.querySelector('#dlg[open]'));
  await p.click('#v-counter .cash-new'); await p.waitForSelector('#dlg[open] #rows');
  await p.fill('#rows .nm', 'Loose rice'); await p.fill('#rows .pr', '60');
  await p.click('#dlg button[type=submit]'); // nothing typed in "cash received": the bill is simply paid
  await p.waitForFunction(() => !document.querySelector('#dlg[open]'));
  const books = await p.evaluate(async () => ({ cs: await window.fl.call('svc.cashSales', {}), custs: (await window.fl.call('svc.listCustomers')).map((c) => c.name + ':' + c.due) }));
  must(books.cs.count === 2 && books.cs.total === 14000 && books.custs.join() === 'Shirin:0', 'two cash sales saved (৳140); no customer was created and nobody owes anything');
  await p.click('#v-counter .cash-list');
  await p.waitForSelector('#dlg[open] .cs-row');
  must((await p.$$eval('.cs-row', (r) => r.length)) === 2 && /2 sales/.test(await p.textContent('#dlg .sumrow')) && /140/.test(await p.textContent('#dlg .sumrow')), '"Today’s cash sales": 2 sales, ৳140, each with its items');
  await shot('pcam-11-cash-list');
  await p.click('.cs-row:has-text("Loose rice") [data-csvoid]');
  await p.fill('#dlg input[name=reason]', 'wrong');
  await p.click('#dlg button.primary, #dlg button[type=submit]');
  await p.waitForFunction(async () => (await window.fl.call('svc.cashSales', {})).count === 1, null, { timeout: 10000 });
  ok('a wrong cash sale can be cancelled from the list');
  await p.waitForFunction(() => !document.querySelector('#dlg[open]'));
  await p.click('#nav [data-tab=customers]');
  must(await p.isVisible('#v-customers .cash-new'), 'the Customers screen has the Cash sale button too');
  await p.click('#nav [data-tab=counter]');

  step('the picture network');
  must(await p.evaluate(() => window.FLProductEye.available()), 'available in this browser');
  const eng = await p.evaluate(async () => {
    const eye = window.FLProductEye, t0 = performance.now();
    await eye.start();
    const a = await eye.look(window.__pack('tea', 0)), b = await eye.look(window.__pack('tea', 0)), c = await eye.look(window.__pack('tea', 1)), d = await eye.look(window.__pack('soap', 0));
    return { backend: eye.backend, ms: eye.ms, start: Math.round(performance.now() - t0), n: a.length, finite: a.every(Number.isFinite), same: eye.matcher.alike(a, b), held: eye.matcher.alike(a, c), other: eye.matcher.alike(a, d) };
  });
  must(eng.n === 192 && eng.finite, `started on the "${eng.backend}" engine and passed its self-test (start ${eng.start} ms, one picture ${eng.ms} ms)`);
  must(eng.same > 0.999, 'the same picture gives the same feature');
  must(eng.held > eng.other + 0.05, `the same pack held differently is closer (${eng.held.toFixed(2)}) than another pack (${eng.other.toFixed(2)})`);
  const gl = await p.evaluate(async () => {
    const eye = window.FLProductEye, ref = await eye.look(window.__pack('salt', 2));
    eye.stop(); window.__flProductBackend = 'webgl';
    try { await eye.start(); const f = await eye.look(window.__pack('salt', 2)); return { backend: eye.backend, alike: eye.matcher.alike(ref, f) }; }
    catch (e) { return { error: e.message }; }
    finally { eye.stop(); window.__flProductBackend = null; }
  });
  must(gl.error ? /wrong answer|not available|no offscreen/.test(gl.error) : (gl.backend === 'webgl' && gl.alike > 0.999), gl.error ? `graphics engine not usable here and refused cleanly (${gl.error})` : 'the graphics engine gives the same answer as the processor engine');

  step('new sale: nothing learned yet');
  await p.evaluate(() => window.__fl.showCustomer(window.__cid));
  await p.click('#detail-counter [data-act=sale]');
  await p.waitForSelector('#seeCam');
  must((await p.textContent('#seeCam')).trim() === 'Camera' && !!(await p.$('#scanCam')), 'a Camera button next to Scan');
  await fits('sale bar'); await shot('pcam-01-sale-bar');
  await p.evaluate(() => window.__pack('tea', 0));
  await p.click('#seeCam');
  await answered();
  must(await decision() === 'pick' && /has not learned any product yet/.test(await p.textContent('.see-q')), 'first time: "The camera has not learned any product yet. Which product is this?"');
  must((await p.$$eval('.see-item[data-pid]', (b) => b.length)) === 5, 'the shop\'s products are listed to pick from');
  await fits('picker'); await shot('pcam-02-first-pick');
  await p.fill('.see-search', 'taza');
  must((await p.$$eval('.see-item[data-pid]', (b) => b.map((x) => x.textContent).join())).startsWith('Taza Black Tea 200g'), 'search narrows the list');
  await p.click('.see-item[data-pid]');
  await closed();
  must((await rows()).join() === 'Taza Black Tea 200g|1|120', 'picked -> Taza Black Tea 200g on the bill with its price');
  await p.waitForFunction(async () => (await window.fl.call('svc.listProducts')).find((x) => x.name === 'Taza Black Tea 200g').lk === 1);
  ok('and the camera remembered the look (1 look)');

  step('the same pack again, held differently');
  await p.evaluate(() => window.__pack('tea', 1));
  await p.click('#seeCam');
  await answered();
  must(await decision() === 'sure' && (await p.textContent('.see-opt.big .see-nm')) === 'Taza Black Tea 200g' && /120/.test(await p.textContent('.see-opt.big .see-pr')), 'offered first, big, with its price: "Is it this one? Tap to add."');
  await fits('answer'); await shot('pcam-03-sure');
  await p.click('.see-opt.big');
  await closed();
  must((await rows()).join() === 'Taza Black Tea 200g|2|120', 'one tap -> quantity 2');

  step('cancel and try again');
  await p.evaluate(() => window.__pack('tea', 2));
  await p.click('#seeCam'); await answered();
  await p.click('.see-again');
  await p.waitForFunction(() => /Hold the product/.test(document.querySelector('.see-panel').textContent) || document.querySelector('dialog.see-dlg').dataset.decision);
  await answered();
  ok('"Try again" looks again');
  await p.click('dialog.see-dlg .scan-cancel');
  await closed();
  must((await rows()).join() === 'Taza Black Tea 200g|2|120', 'Cancel adds nothing');
  await p.click('#dlg [data-close]');
  await p.waitForFunction(() => !document.querySelector('#dlg[open]'));

  step('Products: show a product to the camera');
  await p.click('#nav [data-tab=settings]');
  await p.click('.snav [data-st=products]');
  await p.waitForSelector('#addProd', { timeout: 10000 });
  await p.click('.prodtbl tr:has-text("Lila Soap") [data-edit]');
  await p.waitForSelector('#ptTeach');
  must(/Not shown to the camera yet/.test(await p.textContent('#ptCount')) && await p.$eval('#ptForget', (b) => b.classList.contains('hidden')), 'product editor: "Product camera — Not shown to the camera yet", no Forget button');
  await fits('product editor'); await shot('pcam-04-editor');
  await p.evaluate(() => window.__pack('soap', 0));
  await p.click('#ptTeach');
  await p.waitForSelector('dialog.see-dlg .see-shot:not([disabled])', { timeout: 60000 });
  must((await p.textContent('.see-q')) === 'Lila Soap' && /front of the pack/.test(await p.textContent('.see-tip')) && await p.$eval('.see-done', (b) => b.disabled), 'teach screen: the product name, "Hold the front of the pack…", Done is off until one look is taken');
  const takeLook = async (n, why) => { await p.click('.see-shot'); await p.waitForFunction((x) => document.querySelectorAll('.see-dots i.on').length === x && !document.querySelector('.see-shot').disabled, n, { timeout: 60000 }); ok(why); };
  await takeLook(1, 'look 1 taken');
  must(/Now the back/.test(await p.textContent('.see-tip')), 'the tip moves on: "Now the back."');
  await p.click('.see-shot');
  await p.waitForFunction(() => /Same as before/.test(document.querySelector('.see-msg').textContent), null, { timeout: 60000 });
  must((await p.$$eval('.see-dots i.on', (d) => d.length)) === 1, 'the same picture again is refused: "Same as before. Turn the pack a little."');
  await p.evaluate(() => window.__pack('soap', 1)); await takeLook(2, 'look 2 (tilted)');
  await p.evaluate(() => window.__pack('soap', 3)); await takeLook(3, 'look 3 (further away)');
  must(/Good\. Add more sides, or tap Done\./.test(await p.textContent('.see-msg')) && /3 looks remembered/.test(await p.textContent('.see-dots')), 'after 3: "Good. Add more sides, or tap Done."');
  await fits('teach screen'); await shot('pcam-05-teach');
  await p.click('.see-done');
  await closed();
  must(/3 looks remembered/.test(await p.textContent('#ptCount')) && !(await p.$eval('#ptForget', (b) => b.classList.contains('hidden'))), 'back in the editor: "3 looks remembered" and a Forget button');
  must((await products())['Lila Soap'] === 0, 'nothing is stored until Save');
  await p.click('#dlg button.primary');
  await p.waitForFunction(async () => (await window.fl.call('svc.listProducts')).find((x) => x.name === 'Lila Soap').lk === 3, null, { timeout: 10000 });
  ok('Save -> 3 looks stored with the product');

  step('a sale with two known products and one the shop never showed');
  await p.click('#nav [data-tab=counter]');
  await p.evaluate(() => window.__fl.showCustomer(window.__cid));
  await p.click('#detail-counter [data-act=sale]');
  await p.waitForSelector('#seeCam');
  await p.evaluate(() => window.__pack('soap', 2));
  await p.click('#seeCam'); await answered();
  must(await decision() === 'sure' && (await p.textContent('.see-opt.big .see-nm')) === 'Lila Soap', 'the soap (held in a new way) is offered first');
  must((await p.$$eval('.see-row .see-opt .see-nm', (b) => b.map((x) => x.textContent))).join() === 'Taza Black Tea 200g', 'with the other known product as "Or one of these"');
  await p.click('.see-opt.big'); await closed();
  await p.evaluate(() => window.__pack('tea', 3));
  await p.click('#seeCam'); await answered();
  must(['sure', 'choose'].includes(await decision()) && (await p.textContent('.see-opt .see-nm')) === 'Taza Black Tea 200g', 'the tea is first in the list');
  await p.click('.see-opt'); await closed();
  must((await rows()).join(' / ') === 'Lila Soap|1|45 / Taza Black Tea 200g|1|120', 'both on the bill');

  await p.evaluate(() => window.__pack('chips', 0));
  await p.click('#seeCam'); await answered();
  const unknown = await decision();
  must(!!(await p.$('.see-other')), `a pack never shown (camera says "${unknown}"): "Another product" is offered`);
  await shot('pcam-06-unknown');
  await p.click('.see-other');
  await p.fill('.see-search', 'Crnch Chips');
  must(/Add “Crnch Chips” as a new product/.test(await p.textContent('.see-new')), 'typing a new name offers: Add “Crnch Chips” as a new product');
  await p.click('.see-new');
  await p.fill('.see-price', '25');
  await fits('new product'); await shot('pcam-07-new-product');
  await p.click('.see-save');
  await closed();
  must((await rows()).join(' / ') === 'Lila Soap|1|45 / Taza Black Tea 200g|1|120 / Crnch Chips|1|25', 'saved with its price and added to the bill');
  must((await products())['Crnch Chips'] === 1, 'the new product already has its first look');
  await p.evaluate(() => window.__pack('chips', 1));
  await p.click('#seeCam'); await answered();
  must((await p.textContent('.see-opt .see-nm')) === 'Crnch Chips', 'next time the camera offers it first');
  await p.click('.see-opt'); await closed();
  must((await rows()).pop() === 'Crnch Chips|2|25', 'quantity 2');

  // a wrong first guess is corrected by tapping another one: the camera learns from it
  await p.evaluate(() => window.__pack('salt', 0));
  await p.click('#seeCam'); await answered();
  await p.click('.see-other');
  await p.fill('.see-search', 'salt');
  await p.click('.see-item[data-pid]'); await closed();
  must((await products())['Salt 1kg'] === 1 && (await rows()).pop() === 'Salt 1kg|1|40', '"Another product" -> Salt 1kg: on the bill and remembered');
  const lk = await products();
  must(lk['Taza Black Tea 200g'] >= 2 && lk['Lila Soap'] >= 3, `looks grow with use while a product has few (tea ${lk['Taza Black Tea 200g']}, soap ${lk['Lila Soap']})`);
  await p.click('#dlg [data-close]');
  await p.waitForFunction(() => !document.querySelector('#dlg[open]'));

  step('Bangla');
  await p.evaluate(() => window.fl.call('local.set', { lang: 'bn' }));
  await p.waitForFunction(() => document.documentElement.lang === 'bn');
  await p.evaluate(() => window.__fl.showCustomer(window.__cid));
  await p.click('#detail-counter [data-act=sale]');
  await p.waitForSelector('#seeCam');
  must((await p.textContent('#seeCam')).trim() === 'ক্যামেরা', 'the button says ক্যামেরা');
  await p.evaluate(() => window.__pack('soap', 4));
  await p.click('#seeCam'); await answered();
  must((await p.textContent('.see-q')) === 'এটাই কি? যোগ করতে চাপুন।' && (await p.textContent('.see-opt.big .see-nm')) === 'Lila Soap', 'answer in Bangla: এটাই কি? যোগ করতে চাপুন।');
  await fits('answer (Bangla)'); await shot('pcam-08-sure-bn');
  await p.click('.see-opt.big'); await closed();

  step('the real camera path (Chrome\'s stand-in camera)');
  await p.evaluate(() => { window.__flProductFrame = null; });
  await p.click('#seeCam');
  await p.waitForFunction(() => { const v = document.querySelector('dialog.see-dlg video'); return v && v.videoWidth > 0; }, null, { timeout: 20000 });
  await answered();
  must(['sure', 'choose', 'none'].includes(await decision()), `the camera picture inside the square was looked at (it says "${await decision()}" for Chrome's test picture)`);
  await shot('pcam-09-real-camera');
  await p.click('dialog.see-dlg .scan-cancel'); await closed();
  must(await p.evaluate(() => !document.querySelector('video[srcObject]') && !window.__flScanning), 'Cancel closes the camera');
  await p.click('#dlg [data-close]');

  step('Forget');
  await p.evaluate(() => window.fl.call('local.set', { lang: 'en' }));
  const soap = await p.evaluate(async () => (await window.fl.call('svc.listProducts')).find((x) => x.name === 'Lila Soap'));
  await p.evaluate(async (id) => { await window.fl.call('svc.saveProduct', { id, name: 'Lila Soap', looks: [] }); }, soap.id);
  must((await products())['Lila Soap'] === 0 && (await p.evaluate(async () => (await window.fl.call('svc.productLooks')).length)) === 3, 'a product can be made to forget its looks; the others keep theirs');

  step('privacy and errors');
  await p.evaluate(() => window.fl.call('sync.now'));
  const hosts = [...new Set(net.map((x) => new URL(x.url).origin))];
  must(hosts.length === 1 && hosts[0] === srv.url, 'the page talked to the licence server only: ' + hosts.join(', '));
  const looks = await p.evaluate(async () => (await window.fl.call('svc.productLooks')).flatMap((x) => x.looks));
  const sent = srv.requests.map((x) => x.raw).join('\n');
  must(looks.length > 0 && !looks.some((l) => sent.includes(l)) && !/Crnch|Lila|Taza/.test(sent), 'no look and no product name left the phone');
  must(srv.requests.filter((x) => x.path === '/api/v1/sync').every((x) => Array.isArray(x.body.changes) && x.body.changes.length === 0), 'check-ins still send "changes": []');
  must(errs.length === 0, 'no errors on the page' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));

  await browser.close(); await srv.close();
  console.log('\nALL PRODUCT CAMERA CHECKS PASSED');
}
main().catch((e) => { console.error('\n' + (e.stack || e)); process.exit(1); });
