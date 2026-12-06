#!/usr/bin/env node
/*
 * b043: app start. A shop with 300 customers and 2,000 entries; the page is opened cold (as when the
 * phone app starts) with the CPU slowed 4x (about a budget Android phone), then unlocked with the PIN.
 * Measures: page opened → PIN screen, PIN → Home. Also checks the big files are not read at start.
 *
 *   node test/startup.js [pageDir]     pageDir: a dist folder with FaceLedgerOnline-test.htm (+ assets-test)
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };

async function main() {
  const dir = path.resolve(process.argv[2] || path.join(__dirname, '..'));
  const label = process.argv[3] || path.basename(path.dirname(dir));
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'Karim Store', ownerName: 'Karim', plan: 'basic', days: 200, maxDevices: 5 });
  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-start-'));
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(dir, 'build.js')], { stdio: 'ignore', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm');
  fs.copyFileSync(path.join(dir, 'dist', 'FaceLedgerOnline-test.htm'), APP);
  const split = fs.existsSync(path.join(dir, 'dist', 'assets-test'));
  if (split) fs.cpSync(path.join(dir, 'dist', 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  console.log(`\n▶ ${label}: page ${(fs.statSync(APP).size / 1048576).toFixed(1)} MB${split ? ' + assets' : ''}`);

  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const read = []; p.on('request', (r) => { if (/\/assets\//.test(r.url())) read.push(r.url().split('/assets/')[1]); });
  await p.goto('file://' + APP);
  await p.waitForSelector('#obNew, .lang-card', { timeout: 60000 }); if (await p.$('.lang-card')) { await p.click('#langGo'); await p.waitForSelector('#obNew', { timeout: 20000 }); } // (a new phone: the language screen first)
  await p.evaluate(async () => {
    const call = (n, a) => window.fl.call(n, a);
    await call('local.set', { lang: 'en' });
    await call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await call('auth.setupOwner', { name: 'Karim', pin: '1234', shopName: 'Karim Store' });
    const ids = [];
    for (let i = 0; i < 300; i++) ids.push((await call('svc.createCustomer', { name: 'Customer ' + i, phone: '0171100' + String(1000 + i) })).id);
    for (let i = 0; i < 2000; i++) await call('svc.createSale', { customerId: i % 3 ? ids[i % 300] : 'cash-sale', items: [{ name: ['Rice', 'Oil', 'Salt', 'Tea'][i % 4], qty: 1, price: 5000 }], paid: i % 2 ? 0 : 5000 });
  });
  await p.waitForTimeout(3000); // the database is written a moment after the last change
  const cdp = await ctx.newCDPSession(p);
  const runs = [];
  for (let k = 0; k < 3; k++) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await p.evaluate(() => window.fl.call('auth.lock')).catch(() => {});
    await p.waitForTimeout(1500);
    read.length = 0;
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const t0 = Date.now();
    await p.reload();
    await p.waitForSelector('.lockscreen .pinpad, #pinPad, .pinpad', { timeout: 60000 });
    const tLock = Date.now() - t0;
    const fcp = await p.evaluate(() => { const e = performance.getEntriesByName('first-contentful-paint')[0]; return e ? Math.round(e.startTime) : -1; });
    await p.waitForTimeout(300);
    const t1 = Date.now(); // (the tap on OK is what starts the clock below: taps take time of their own)
    for (const k of ['1', '2', '3', '4']) await p.click(`.pinpad [data-k="${k}"]`);
    if (process.env.TRACE) await p.evaluate(() => { const o = window.fl.call; window.__tr = []; const T0 = performance.now(); window.fl.call = function (n, a) { const t = performance.now(); const r = o.call(this, n, a); Promise.resolve(r).finally(() => window.__tr.push([n, Math.round(t - T0), Math.round(performance.now() - t)])); return r; }; });
    const t2 = Date.now();
    await p.click('.pinpad [data-k="ok"]');
    await p.waitForFunction(() => document.querySelector('#v-counter .home') && !document.querySelector('#v-counter .home .skel'), null, { timeout: 30000 });
    const tHome = Date.now() - t2;
    if (process.env.TRACE && k === 2) console.log(JSON.stringify(await p.evaluate(() => window.__tr.sort((x, y) => x[1] - y[1]))));
    runs.push({ tLock, fcp, tHome, read: read.slice() });
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await p.screenshot({ path: path.join(OUT, `start-${label}.png`) });
  const med = (k) => runs.map((r) => r[k]).sort((a, b) => a - b)[1];
  console.log(`    first paint ${med('fcp')} ms · page opened → PIN screen ${med('tLock')} ms · PIN → Home ${med('tHome')} ms  (CPU 4x slower, median of 3)`);
  if (split) {
    const big = [...new Set(runs.flatMap((r) => r.read))];
    console.log('    files read at start:', big.join(', ') || '(none)');
    // (in this desktop browser the classic face engine is the PC's engine and starts after Home is shown; the
    // phone app uses its own engine and reads these only while some customer still has only old face codes)
    must(!big.some((f) => /product-net|ocr\//.test(f)), 'no product-model or OCR file is read at start');
  }
  if (split) {
    console.log('\n▶ files read on first use');
    const r = await p.evaluate(async () => {
      const out = {};
      const fm = await FLAssets.faceModels();
      out.faceModels = Object.keys(fm).map((k) => `${k}:${fm[k].bin.byteLength}`).join(' ');
      let t = performance.now(); out.ocrStart = await FLPackReader.start(); out.ocrMs = Math.round(performance.now() - t);
      // English on the phone: ML Kit (stand-in here: the test browser has no ML Kit)
      FL_ASSETS.ocr.eng = false;
      const orig = window.fl.call;
      window.fl.call = (n, a) => (n === 'device.readText' ? Promise.resolve({ lines: [{ text: 'Teer Soybean Oil', conf: 93, x: 100, y: 40, w: 300, h: 30 }] }) : orig(n, a));
      const c = document.createElement('canvas'); c.width = 4800; c.height = 2400;
      out.hasEng = FLAssets.has('ocr/eng');
      let ls; try { ls = await FLPackReader.lines(c, 'eng'); } catch (e) { out.err = String(e.stack || e).slice(0, 400); ls = []; ls.all = []; }
      window.fl.call = orig; FL_ASSETS.ocr.eng = true;
      out.mlkit = ls.map((l) => `${l.text}@${l.x},${l.y},${l.w}x${l.h}:${l.src}`).join(';') + ' all=' + ls.all.length;
      return out;
    });
    must(/face_recognition:6444032/.test(r.faceModels), 'classic face models read from files: ' + r.faceModels);
    must(r.ocrStart === true, `Bangla OCR engine started from its files (${r.ocrMs} ms)`);
    must(r.mlkit === 'Teer Soybean Oil@200,80,600x60:mlkit all=1', 'English goes to ML Kit when the app has no English model; lines come back in the picture\'s pixels: ' + r.mlkit);
  }
  must(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
  fs.writeFileSync(path.join(OUT, `start-${label}.json`), JSON.stringify({ fcp: med('fcp'), lock: med('tLock'), home: med('tHome'), runs }, null, 1));
  await browser.close(); await srv.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
