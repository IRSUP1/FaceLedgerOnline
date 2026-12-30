#!/usr/bin/env node
/*
 * b112 — back on the Khata list within a minute (the list reused): the header's Options are there and work;
 *   the app is called FaceLedger (launcher, page title); the new amber logo everywhere (launcher icons, header,
 *   receipt, lockups).
 *   node test/b112.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-112-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };
const STOP = process.env.STOP || '';

/** A real, playable WAV (8 kHz, 8-bit mono): a soft tone that rises and falls, `sec` seconds long. */
function wav(sec) {
  const rate = 8000, n = Math.round(rate * sec), b = Buffer.alloc(44 + n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  for (let i = 0; i < n; i++) b[44 + i] = 128 + Math.round(20 * Math.sin(i / 9) * Math.sin((Math.PI * i) / n));
  return 'data:audio/wav;base64,' + b.toString('base64');
}

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'জয়তুন স্টোর', ownerName: 'করিম', plan: 'standard', days: 900, maxDevices: 9 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const errs = []; global.__errs = errs;
  const newPhone = async (w = 360, h = 780) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka', acceptDownloads: true,
      userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text()); });
    p.on('dialog', (d) => d.accept());
    return { ctx, p };
  };
  const { ctx, p } = await newPhone();
  // (the tablet part: the page as the Android app opens it — Capacitor native — at any width)
  await ctx.addInitScript(() => { try { if (localStorage.getItem('fl.test.cap') === '1' && !window.Capacitor) window.Capacitor = { isNativePlatform: () => true, Plugins: {} }; } catch (e) { /* */ } });
  await ctx.addInitScript(() => {
    const K = 'fl.test.rm';
    const load = () => { try { return JSON.parse(localStorage.getItem(K) || '{}'); } catch (e) { return {}; } };
    const save = (o) => { try { localStorage.setItem(K, JSON.stringify(o)); } catch (e) { /* */ } };
    window.__rmState = () => load();
    window.__flRemind = (what, o) => {
      const st = load(); st.plans = st.plans || []; st.tests = st.tests || []; st.asks = st.asks || 0;
      const status = { notifications: st.notif !== false, exact: false, battery: false, maker: 'xiaomi', sdk: 34, scheduled: 0 };
      if (what === 'plan') { st.plans.push(o); st.plans = st.plans.slice(-4); }
      if (what === 'test') st.tests.push(o);
      if (what === 'ask') st.asks++;
      if (what === 'later') { const l = st.later || []; st.later = []; save(st); return { list: l }; }
      save(st); return status;
    };
    window.__flShareImage = (x) => { const st = load(); (st.shares = st.shares || []).push(x); save(st); };
    window.__flOpenUrl = (u) => { const st = load(); (st.urls = st.urls || []).push(u); save(st); };
  });
  const home = (pg = p) => pg.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && document.querySelector('#homeReceive') && document.querySelector('#fdList .fd-day'); }, null, { timeout: 30000 });
  const toTab = async (x, pg = p) => { await pg.evaluate((tb) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === tb).click(); }, x); await pg.waitForTimeout(700); };
  const unlock = async (pg = p) => {
    await pg.waitForFunction(() => /কাউন্টারে কে আছেন|Who is (at|using) the counter/.test(document.body.innerText) || document.querySelector('.pinpad') || document.querySelector('#homeReceive'), null, { timeout: 60000 });
    if (!(await pg.$('.pinpad')) && !(await pg.$('#homeReceive'))) { await pg.getByText('করিম', { exact: true }).first().click(); await pg.waitForSelector('.pinpad'); }
    if (await pg.$('.pinpad')) for (const k of ['1', '2', '3', '4', 'ok']) await pg.click(`.pinpad [data-k="${k}"]`);
    await home(pg);
    if (await pg.$('#tourSkip')) await pg.click('#tourSkip');
  };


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
  await unlock();

  const sleep = (ms) => p.waitForTimeout(ms);
  const setTS = async (ts, w, h, lang, theme) => { await p.setViewportSize({ width: w, height: h }); await p.evaluate(async ([a, l, th]) => { await window.fl.call('local.set', { textSize: a, lang: l, theme: th }); }, [ts, lang, theme]); await sleep(900); };

  const ROOT = path.join(__dirname, '..', '..'), RES = path.join(ROOT, 'mobile/android/app/src/main/res');
  step('the name: FaceLedger');
  must(/<string name="app_name">FaceLedger<\/string>/.test(fs.readFileSync(path.join(RES, 'values/strings.xml'), 'utf8')) && /<string name="title_activity_main">FaceLedger<\/string>/.test(fs.readFileSync(path.join(RES, 'values/strings.xml'), 'utf8')), 'launcher label: FaceLedger');
  for (const f of ['mobile/capacitor.config.json', 'mobile/android/app/src/main/assets/capacitor.config.json']) must(JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')).appName === 'FaceLedger', `${f}: appName FaceLedger`);
  must(JSON.parse(fs.readFileSync(path.join(ROOT, 'mobile/android/app/src/main/assets/capacitor.config.json'), 'utf8')).appId === 'com.faceledger.online', 'the package stays com.faceledger.online');
  must(await p.title() === 'FaceLedger', `page title: "${await p.title()}"`);

  step('the new logo files');
  const pngSize = (f) => { const b = fs.readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
  for (const [q, s, a] of [['mdpi', 48, 108], ['hdpi', 72, 162], ['xhdpi', 96, 216], ['xxhdpi', 144, 324], ['xxxhdpi', 192, 432]]) {
    const d = path.join(RES, 'mipmap-' + q);
    must(['ic_launcher', 'ic_launcher_round'].every((n) => pngSize(path.join(d, n + '.png')).join() === `${s},${s}`) && ['background', 'foreground', 'monochrome'].every((n) => pngSize(path.join(d, `ic_launcher_${n}.png`)).join() === `${a},${a}`), `${q}: launcher ${s}px, adaptive layers ${a}px`);
  }
  for (const n of ['icon_primary', 'icon_mono_black', 'adaptive_foreground', 'adaptive_background']) must(/#FFC414|#FDB005|M50\.2 56\.6 L59\.8 66\.8 L84\.2 43\.2/.test(fs.readFileSync(path.join(ROOT, 'brand/svg', n + '.svg'), 'utf8')), `brand/svg/${n}.svg: the new drawing`);
  must(!/#1E3A5F" ?\/><rect x="25"/.test(fs.readFileSync(path.join(ROOT, 'brand/svg/icon_primary.svg'), 'utf8')), 'the old navy tile is gone');
  const B = await p.evaluate(() => ({ primary: (window.FL_BRAND_SVG || {}).primary || '', mono: (window.FL_BRAND_SVG || {}).mono || '' }));
  must(B.primary.includes('#FFC414') && B.primary.includes('M50.2 56.6') && B.mono.includes('M50.2 56.6') && !B.mono.includes('#FFC414'), 'in the app: the header icon is the amber logo, the receipt icon the one-ink version');
  // the lockup (activation / About): the new icon at its left
  const lk = await p.evaluate(async () => { const u = await window.FLAssets.blobUrl('brand/lockup_en_light.webp', 'image/webp'); const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); return [...x.getImageData(110, 228, 1, 1).data].slice(0, 3); });
  must(lk[0] > 240 && lk[1] > 170 && lk[1] < 215 && lk[2] < 60, `lockup: the amber tile (${lk})`);

  step('Khata → Home → Khata within a minute: the list reused, Options still there');
  await p.evaluate(async () => { const f = window.fl.call; for (let i = 0; i < 4; i++) { const c = await f('svc.createCustomer', { name: 'Rahim ' + i, phone: '0187855' + (2500 + i) }); await f('svc.createSale', { customerId: c.id, items: [{ name: 'chal', qty: 2, price: 8400, unit: 'kg' }], paid: 0, method: 'cash' }); } });
  for (const lang of ['bn', 'en']) {
    await p.evaluate(async (l) => { await window.fl.call('local.set', { lang: l }); }, lang); await sleep(700);
    await toTab('khata'); await p.waitForSelector('.kp-list'); await sleep(700);
    must(await p.isVisible('#hdrMenuBtn'), `${lang}: Options on the first visit`);
    const at = await p.evaluate(() => window.__fl.S.khata.at);
    await toTab('counter'); await sleep(600); await toTab('khata'); await sleep(700);
    must(await p.evaluate((a) => window.__fl.S.khata.at === a, at), `${lang}: the list was reused (not drawn again)`);
    must(await p.isVisible('#hdrMenuBtn'), `${lang}: Options there after coming back`);
    await p.click('#hdrMenuBtn'); await p.waitForSelector('#hmWrap .hm-row');
    const rows = await p.evaluate(() => [...document.querySelectorAll('#hmWrap .hm-row')].map((r) => r.textContent.trim()));
    must(rows.length >= 4, `${lang}: the menu: ${rows.join(' · ')}`);
    await p.evaluate(() => [...document.querySelectorAll('#hmWrap .hm-row')].find((r) => /খাতার নিয়ম|Khata rules/.test(r.textContent)).click()); // (b116: “অন্য জায়গা থেকে আনুন” is now the last row)
    await p.waitForSelector('.ks-row', { timeout: 8000 });
    must(true, `${lang}: the menu works (Khata rules opened)`);
    for (let i = 0; i < 3; i++) { await toTab('reports'); await sleep(300); await toTab('khata'); await sleep(400); must(await p.isVisible('#hdrMenuBtn'), `${lang}: Options after switch ${i + 1}`); }
  }

  if (errs.length) throw new Error('FAILED: console errors: ' + errs.slice(0, 4).join(' | '));
  console.log('\nb112 PASSED');
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error('page errors:', global.__errs.slice(0, 5)); process.exit(1); });
