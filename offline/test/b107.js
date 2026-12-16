#!/usr/bin/env node
/*
 * b107 — the scanner without the phone's own barcode reader (ZXing only), on a real camera picture:
 *   1  Chrome's camera plays a video of a real EAN-13 label on a striped background (no window.BarcodeDetector,
 *      no __flAddCode): "Scan products" confirms the code within 3 s when the label is in the box,
 *      and confirms nothing when the same label sits in the top-left corner (outside the box)
 *   2  while the camera is stopped on a result card the three dots stay full and green (they don't count 1-2-3)
 *   node test/b107.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');
const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-107-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };

// ---------- a real EAN-13, drawn as a camera would see it ----------
const ean = (b) => { const d = b.split('').map(Number); const s = d.reduce((a, x, i) => a + x * (i % 2 ? 3 : 1), 0); return b + ((10 - (s % 10)) % 10); };
const CODE = ean('894110058123');
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = L.map((x) => x.split('').reverse().map((c) => (c === '1' ? '0' : '1')).join(''));
const R = L.map((x) => x.split('').map((c) => (c === '1' ? '0' : '1')).join(''));
const PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
function modules(code) {
  const d = code.split('').map(Number), par = PAR[d[0]];
  let m = '101';
  for (let i = 1; i <= 6; i++) m += (par[i - 1] === 'L' ? L : G)[d[i]];
  m += '01010';
  for (let i = 7; i <= 12; i++) m += R[d[i]];
  return m + '101';
}
// check the table G (the left-hand "even" set = L reversed): G[0] must be 0100111
if (G[0] !== '0100111') throw new Error('EAN table');
/**
 * a 640×480 y4m (I420), 30 frames, as a phone camera sees a label: grey diagonal stripes, a white label with the bars,
 * 1.9 px a module (not whole pixels), tilted 5°, soft focus, low contrast, noise that changes every frame, and the shine
 * of a glossy pack across the middle of the bars. (Measured in Chrome on the 563×173 box picture: without TRY_HARDER
 * ZXing reads 0 of 20 frames, with it 15 of 20 — like the real camera.)
 */
function video(file, at, o = {}) {
  const W = 640, H = 480, mod = modules(CODE), mw = o.mw || 1.9, bw = mod.length * mw, bh = o.bh || 110, q = 10 * mw;
  const cx0 = at === 'centre' ? W / 2 : 14 + bw / 2 + q, cy0 = at === 'centre' ? H / 2 : 14 + bh / 2 + 10;
  const ang = ((o.tilt === undefined ? 5 : o.tilt) * Math.PI) / 180, ca = Math.cos(ang), sa = Math.sin(ang);
  const dark = o.dark || 78, white = o.white || 196;
  const glare = o.glare === undefined ? 70 : o.glare;
  const scene = (x, y) => {
    const u = (x - cx0) * ca + (y - cy0) * sa + bw / 2, v = -(x - cx0) * sa + (y - cy0) * ca + bh / 2; // label coordinates
    if (u >= -q && u < bw + q && v >= -10 && v < bh + 10) {
      const c = u >= 0 && u < bw && v >= 0 && v < bh && mod[Math.floor(u / mw)] === '1' ? dark : white;
      const g = glare ? Math.max(0, 1 - Math.abs(v - bh / 2) / (glare / 2)) : 0; // shine on a glossy pack, across the middle
      return c + (250 - c) * Math.min(1, g * 1.6);
    }
    return ((x + y) >> 4) & 1 ? 112 : 160; // the striped background
  };
  const base = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let t = 0; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) t += scene(x + (i + 0.5) / 3, y + (j + 0.5) / 3); base[y * W + x] = t / 9; }
  // soft focus: a box blur, twice, each way
  const blur = (a, r) => { const b = new Float32Array(a.length); for (let pass = 0; pass < 2; pass++) { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let t = 0, n = 0; for (let k = -r; k <= r; k++) { const xx = x + k; if (xx >= 0 && xx < W) { t += a[y * W + xx]; n++; } } b[y * W + x] = t / n; } for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let t = 0, n = 0; for (let k = -r; k <= r; k++) { const yy = y + k; if (yy >= 0 && yy < H) { t += b[yy * W + x]; n++; } } a[y * W + x] = t / n; } } return a; };
  blur(base, o.blur === undefined ? 1 : o.blur);
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const frames = [];
  for (let f = 0; f < 30; f++) {
    const Y = Buffer.alloc(W * H), nz = o.noise === undefined ? 14 : o.noise;
    for (let k = 0; k < W * H; k++) Y[k] = Math.max(16, Math.min(235, Math.round(base[k] + (rnd() - 0.5) * nz)));
    frames.push(Buffer.concat([Buffer.from('FRAME\n'), Y, Buffer.alloc((W * H) / 2, 128)]));
  }
  fs.writeFileSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F30:1 Ip A1:1 C420jpeg\n`), ...frames]));
}

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'জয়তুন স্টোর', ownerName: 'করিম', plan: 'basic', days: 900, maxDevices: 9 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  const errs = [];

  /** a fresh phone whose camera plays `vid`; the phone has no BarcodeDetector (ZXing only) */
  async function phone(vid) {
    const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome',
      args: ['--no-sandbox', '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${vid}`] });
    const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka',
      userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
    await ctx.addInitScript(() => { try { delete window.BarcodeDetector; } catch (e) { /* */ } window.BarcodeDetector = undefined; try { delete window.BarcodeDetector; } catch (e) { /* */ } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text()); });
    p.on('dialog', (d) => d.accept());
    await p.goto('file://' + APP);
    await p.waitForSelector('.lang-card', { timeout: 60000 });
    await p.click('.lang-card[data-pick="bn"]'); await p.click('#langGo');
    await p.evaluate(async () => {
      const f = window.fl.call;
      await f('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
      await f('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: 'জয়তুন স্টোর' });
      try { await f('local.set', { confirmAfterSave: false, speakAloud: false }); } catch (e) { /* */ }
      await f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'চাল', qty: 1, price: 6500 }], paid: 6500, method: 'cash' });
    });
    await p.waitForTimeout(2500); await p.goto('file://' + APP);
    await p.waitForFunction(() => /কাউন্টারে কে আছেন|Who is (at|using) the counter/.test(document.body.innerText) || document.querySelector('.pinpad') || document.querySelector('#homeReceive'), null, { timeout: 60000 });
    if (!(await p.$('.pinpad')) && !(await p.$('#homeReceive'))) { await p.getByText('করিম', { exact: true }).first().click(); await p.waitForSelector('.pinpad'); }
    if (await p.$('.pinpad')) for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`);
    await p.waitForSelector('#homeReceive', { timeout: 30000 });
    if (await p.$('#tourSkip')) await p.click('#tourSkip');
    must(await p.evaluate(() => !('BarcodeDetector' in window) || !window.BarcodeDetector) && await p.evaluate(() => window.__flAddCode === undefined && window.__flScanFrame === undefined), 'no BarcodeDetector, no test codes: ZXing reads the real camera');
    return { browser, p };
  }
  const dlgOpen = (p) => p.waitForFunction(() => { const d = document.querySelector('#dlg'); return d && d.open && !d.classList.contains('closing'); }, null, { timeout: 8000 });
  /** open "Scan products" and return the time the camera picture started */
  async function scanMany(p) {
    await p.evaluate(() => { localStorage.setItem('fl.camWhy', '1'); const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((x) => x.dataset.tab === 'settings').click(); });
    await p.waitForSelector('#v-settings [data-st]'); await p.click('#v-settings [data-st="products"]'); await p.waitForSelector('#addProd'); await p.waitForTimeout(300);
    await p.click('#addProd'); await dlgOpen(p); await p.click('[data-way=many]'); await dlgOpen(p);
    await p.waitForSelector('#smCount', { timeout: 8000 });
    await p.waitForFunction(() => { const v = document.querySelector('#smCam video'); return v && v.videoWidth > 0 && !v.paused; }, null, { timeout: 10000 });
    return Date.now();
  }
  const dotsOn = (p) => p.evaluate(() => [...document.querySelectorAll('#smCam .cr-dots i')].map((d) => (d.classList.contains('on') ? 1 : 0)).join(''));

  step('1 · the label in the box: ZXing confirms it within 3 s');
  const vIn = path.join(TMP, 'in.y4m'), vOut = path.join(TMP, 'corner.y4m');
  const VO = process.env.B107_VIDEO ? JSON.parse(process.env.B107_VIDEO) : {};
  video(vIn, 'centre', VO); video(vOut, 'corner', VO);
  {
    const { browser, p } = await phone(vIn);
    const t0 = await scanMany(p);
    const vw = await p.evaluate(() => { const v = document.querySelector('#smCam video'); return `${v.videoWidth}×${v.videoHeight}`; });
    await p.waitForFunction(() => window.__flScanMany && window.__flScanMany.paused, null, { timeout: 3000 }).catch(() => {});
    const ms = Date.now() - t0;
    await p.waitForFunction(() => window.__flScanMany.card && window.__flScanMany.card !== 'wait', null, { timeout: 5000 }).catch(() => {}); // (the shared catalog is asked first)
    const s = await p.evaluate(() => ({ ...window.__flScanMany }));
    const card = await p.textContent('#smRes');
    must(ms <= 3000 && s.paused && s.card === 'new' && card.includes(CODE), `camera ${vw}: ${CODE} confirmed in ${ms} ms (≤ 3000), the card shows it`);
    await p.screenshot({ path: path.join(OUT, 'b107-1-confirmed.png') });

    step('2 · stopped on the card: the dots stay full and green');
    // (a label this hard to read can miss for a whole second; the app then takes the box as empty and goes on by itself —
    //  that is allowed: then the dots must stay still for the pack it just handled)
    const trail = [];
    for (let i = 0; i < 25; i++) { trail.push(await p.evaluate(() => [...document.querySelectorAll('#smCam .cr-dots i')].map((d) => (d.classList.contains('on') ? 1 : 0)).join('') + (window.__flScanMany.paused ? 'P' : 'r'))); await p.waitForTimeout(80); }
    const green = await p.evaluate(() => { const d = document.querySelector('#smCam .cr-dots i.on'); return d ? getComputedStyle(d).backgroundColor : ''; });
    const badP = trail.filter((x) => x.endsWith('P') && !x.startsWith('111')), badR = trail.filter((x) => x.endsWith('r') && !x.startsWith('000'));
    must(trail.filter((x) => x.endsWith('P')).length >= 3 && !badP.length && !badR.length && green === 'rgb(34, 197, 94)',
      `2 s with the label still in view: while stopped the dots stay full and green, they never count (${[...new Set(trail)].join(' ')})`);
    if (await p.evaluate(() => window.__flScanMany.paused)) { await p.click('#smLater2'); await p.waitForFunction(() => !window.__flScanMany.paused, null, { timeout: 4000 }); }
    must((await p.evaluate(() => window.__flScanMany.needs)) === 1, '"পরে দেব" (or the box taken as empty): one "নাম লাগবে" row, reading again');
    const after = [];
    for (let i = 0; i < 18; i++) { after.push(await dotsOn(p)); await p.waitForTimeout(80); }
    must((await p.evaluate(() => window.__flScanMany.needs)) === 1 && !(await p.evaluate(() => window.__flScanMany.paused)) && after.every((x) => x === '000'),
      `the same label still in view within 10 s: quietly ignored, the dots stay still (${[...new Set(after)].join(' ')})`);
    await browser.close();
  }

  if (process.env.B107_ONLY_IN) { console.log('\n(only the label in the box)'); process.exit(0); }
  step('1 · the same label in the top-left corner (outside the box): nothing');
  {
    const { browser, p } = await phone(vOut);
    await scanMany(p);
    await p.waitForTimeout(4000);
    const s = await p.evaluate(() => ({ ...window.__flScanMany }));
    const d = await dotsOn(p);
    must(!s.paused && !s.card && s.added === 0 && s.needs === 0 && d === '000', `4 s: nothing confirmed, no dots (${d})`);
    await p.screenshot({ path: path.join(OUT, 'b107-1-corner.png') });
    await browser.close();
  }

  if (errs.length) throw new Error('FAILED: console errors: ' + errs.slice(0, 4).join(' | '));
  console.log('\nb107 PASSED');
  srv.close && srv.close();
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
