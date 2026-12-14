#!/usr/bin/env node
/*
 * b106 — the barcode scanner and a few layout bugs:
 *   A/B one shared reader: a code counts only after the same value is read 3 times (no different value between);
 *       "Scan products" stops after each pack (found / already there / new: name now or later), resumes on "next"
 *       or when the box is empty for 1 s; help after 8 s; a typed number goes the same way
 *   C   the Sell camera: misreads never open "new product"; a pack held in view is added once
 *   E   the khata row: "দোকান দেবে" box, the call button inside the row, the "when" text not cut
 *   F   the floating mic tucks to the edge while a list scrolls, and comes back
 *   G   320/360: Sell mode tabs not cut; expense categories translated in the activity log; long button texts wrap
 *   node test/b106.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-106-'));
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
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'জয়তুন স্টোর', ownerName: 'করিম', plan: 'basic', days: 900, maxDevices: 9 });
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

  const F = (name, a) => p.evaluate(([n, x]) => window.fl.call(n, x), [name, a || {}]);
  const shot = (n) => p.screenshot({ path: path.join(OUT, `b106-${n}.png`) });
  const dlgOpen = () => p.waitForFunction(() => { const d = document.querySelector('#dlg'); return d && d.open && !d.classList.contains('closing'); }, null, { timeout: 8000 });
  const sleep = (ms) => p.waitForTimeout(ms);
  /** a valid EAN-13 from 12 digits */
  const ean = (b) => { const d = b.split('').map(Number); const s = d.reduce((a, x, i) => a + x * (i % 2 ? 3 : 1), 0); return b + ((10 - (s % 10)) % 10); };
  const [A, B, C, D, U1, U2] = ['894110051001', '894110051002', '894110051003', '894110051004', '894110059901', '894110059902'].map(ean);
  // A–D known to this shop's barcode memory (a product once saved with it, then deleted)
  for (const [n, c, pr] of [['Plain Biscuit 250 g', A, 5000], ['Fresh Sugar 1 kg', B, 13500], ['ACI Salt 1 kg', C, 4200], ['Teer Oil 1 L', D, 19000]]) {
    const r = await F('svc.saveProduct', { nameEn: n, price: pr, barcode: c }); await F('svc.deleteProduct', { id: r.id });
  }
  const st = () => p.evaluate(() => ({ ...(window.__flScanMany || {}) }));
  const feed = async (codes, ms = 150) => { for (const c of codes) { await p.evaluate((x) => { window.__flAddCode = x; }, c); await sleep(ms); } };

  if (!process.env.ONLY_EG) {
  step('A/B · Scan products: a code counts only after 3 equal reads');
  await p.evaluate(() => { window.__flAddCode = ''; localStorage.setItem('fl.camWhy', '1'); });
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((x) => x.dataset.tab === 'settings').click(); });
  await p.waitForSelector('#v-settings [data-st]'); await p.click('#v-settings [data-st="products"]'); await p.waitForSelector('#addProd'); await sleep(300);
  await p.click('#addProd'); await dlgOpen(); await p.click('[data-way=scan]'); await dlgOpen();
  await p.waitForSelector('#smCount', { timeout: 8000 }).catch(async (e) => { await shot('dbg'); console.log(await p.evaluate(() => document.querySelector('#dlg').innerHTML.slice(0, 600))); throw e; }); await sleep(400);
  await feed([A, B, A, C, D]); await feed(['']); await sleep(300);
  let s0 = await st();
  must(s0.added === 0 && s0.needs === 0 && !s0.paused, 'A,B,A,C,D (150 ms each): nothing accepted');
  await feed([A, A, A]);
  await p.waitForFunction(() => window.__flScanMany.paused && window.__flScanMany.card === 'known', null, { timeout: 4000 });
  s0 = await st();
  must(s0.added === 1, 'A,A,A: one accepted, and the camera stops on it');
  must(await p.$eval('#smChip', (e) => !e.classList.contains('hidden') && /থামানো/.test(e.textContent)), 'the "⏸ থামানো" chip');
  const card = await p.textContent('#smRes');
  must(/Plain Biscuit 250 g/.test(card) && card.includes(A) && /পণ্য তালিকায় যোগ হলো/.test(card) && /ফিরিয়ে নিন/.test(card) && /পরের পণ্য/.test(card) && /নিজেই আবার পড়া শুরু হবে/.test(card), 'green card: name, barcode, price, "✓ পণ্য তালিকায় যোগ হলো", "ফিরিয়ে নিন", "পরের পণ্য ›" and the grey line');
  await shot('02-found');
  await feed([A], 3000);
  s0 = await st();
  must(s0.added === 1 && s0.paused, 'keep feeding A for 3 s: no second add, still stopped');
  await feed([''], 1300);
  must(!(await st()).paused, 'the box empty for 1 s → reading again by itself');
  await feed([B, B, B]);
  await p.waitForFunction(() => window.__flScanMany.added === 2, null, { timeout: 4000 });
  must(true, 'B,B,B: the second pack accepted');
  await p.click('#smNext');
  must(!(await st()).paused, '"পরের পণ্য ›" resumes at once');
  await feed([B, B, B, B]); await feed(['']);
  must((await st()).added === 2 && !(await st()).paused, 'the same code again within 10 s: quietly ignored');
  await p.click('#smUndo').catch(() => {});

  step('B · an unknown code: "পরে দেব" or "নাম ও দাম দিন"');
  await feed([U1, U1, U1]);
  await p.waitForFunction(() => window.__flScanMany.card === 'new', null, { timeout: 4000 });
  const nc = await p.textContent('#smRes');
  must(/নতুন পণ্য/.test(nc) && nc.includes(U1) && /দোকানে এখনো নেই/.test(nc) && /নাম ও দাম দিন/.test(nc) && /পরে দেব/.test(nc), 'amber card "নতুন পণ্য", the barcode, "দোকানে এখনো নেই", two buttons');
  await shot('03-new');
  const n0 = (await st()).needs;
  await p.click('#smLater2');
  await p.waitForFunction((n) => window.__flScanMany.needs === n + 1 && !window.__flScanMany.paused, n0, { timeout: 4000 });
  must(true, '"পরে দেব": one "নাম লাগবে" row, scanning again');
  await feed(['', U2, U2, U2]);
  await p.waitForFunction(() => window.__flScanMany.card === 'new', null, { timeout: 4000 });
  await p.click('#smName');
  await p.waitForSelector('#nfName');
  await p.fill('#nfName', 'Mango Juice 250 ml'); await p.fill('#nfPrice', '30'); await p.click('#nfSave');
  await p.waitForFunction(() => !document.querySelector('#nfName') && !window.__flScanMany.paused, null, { timeout: 5000 });
  const pj = await F('svc.findByBarcode', { code: U2 });
  must(pj && /Mango Juice/.test(pj.name || pj.name_en || '') , '"নাম ও দাম দিন": saved as a product with that barcode, then back to scanning');

  step('B · help after 8 s, and a typed number');
  await p.evaluate(() => { window.__flAddCode = ''; });
  await p.waitForSelector('#smHelp:not(.hidden)', { timeout: 11000 });
  const hp = await p.textContent('#smHelp');
  must(/আরেকটু দূরে ধরুন/.test(hp) && /উপরের বাতি/.test(hp) && await p.$('#smType:not(.hidden)') && await p.$('#smShot:not(.hidden)'), 'the grey tip card, "বারকোড নেই? ছবি তুলুন" and "নম্বর হাতে লিখুন"');
  must(/বারকোড পড়া যাচ্ছে না/.test(await p.textContent('#smHint')), 'the camera says "বারকোড পড়া যাচ্ছে না"');
  await shot('04-help');
  await p.click('#smType'); await p.waitForSelector('#smCode');
  await p.fill('#smCode', '1234567890128'.slice(0, 12) + '9'); await p.click('#smCodeOk');
  must(/ঠিক নয়/.test(await p.textContent('#smCodeErr')), 'a wrong check digit is refused');
  await p.fill('#smCode', C); await p.click('#smCodeOk');
  await p.waitForFunction(() => window.__flScanMany.paused && window.__flScanMany.card === 'known', null, { timeout: 4000 });
  must((await p.$('#smHelp.hidden')) && /ACI Salt/.test(await p.textContent('#smRes')), 'typed code → the same flow as a scanned one; the tip is gone');
  await p.click('#smNext');
  must(/যোগ হলো \S+ · নাম লাগবে \S+/.test(await p.textContent('#smCount')), 'the counter line "যোগ হলো N · নাম লাগবে M"');
  await p.click('#smDone'); if (await p.$('#smLater')) await p.click('#smLater');
  await p.waitForFunction(() => !document.querySelector('#dlg').open, null, { timeout: 5000 });
  await p.evaluate(() => { window.__flAddCode = undefined; });

  step('C · the Sell camera');
  const SC = ean('894110058801');
  await F('svc.saveProduct', { nameEn: 'Lux Soap', price: 6500, barcode: SC });
  await p.evaluate(() => { window.__flSellCode = ''; });
  await p.evaluate(() => { document.querySelector('#nav .sellfab').click(); });
  await dlgOpen(); await p.waitForSelector('#camBtn');
  await p.tap('#camBtn'); await p.waitForSelector('#sellCam:not(.hidden) .sc-done');
  await p.waitForFunction(() => !document.querySelector('#sellCam .sc-busy'), null, { timeout: 8000 });
  for (const c of [U1, ean('894110050001'), U2, ean('123456789012'), '20112211141']) { await p.evaluate((x) => { window.__flSellCode = x; }, c); await sleep(120); }
  await p.evaluate(() => { window.__flSellCode = ''; }); await sleep(500);
  must(!(await p.$('#nwBox #nwName')), 'a run of different misreads never opens the "new product" box');
  const qty = () => p.evaluate(() => { const l = window.__flSell.cart().find((x) => x.name === 'Lux Soap'); return l ? l.qty : 0; });
  await p.evaluate((x) => { window.__flSellCode = x; }, SC); await sleep(3000);
  must((await qty()) === 1, 'holding one pack for 3 s adds it once');
  await p.evaluate(() => { window.__flSellCode = ''; }); await sleep(1300);
  await p.evaluate((x) => { window.__flSellCode = x; }, SC);
  await p.waitForFunction(() => window.__flSell.cart().find((x) => x.name === 'Lux Soap').qty === 2, null, { timeout: 4000 });
  must(true, 'taken away (1 s) and shown again → +1');
  await p.evaluate(() => { window.__flSellCode = ''; });
  await p.tap('#sellCam .sc-done');
  await p.evaluate(() => { window.__flSellCode = undefined; const d = document.querySelector('#dlg'); if (d.open) d.close(); });
  await sleep(600);


  }
  // ---------- E · the khata row ----------
  const setTS = async (ts, w, h, lang = 'bn', theme = 'light') => { await p.setViewportSize({ width: w, height: h }); await p.evaluate(async ([a, l, th]) => { await window.fl.call('local.set', { textSize: a, lang: l, theme: th }); }, [ts, lang, theme]); await p.waitForTimeout(900); };
  const seedE = await p.evaluate(async () => {
    const f = window.fl.call, real = Date.now, DAY = 86400000, H = 3600000, now = real();
    const when = async (ts, fn) => { Date.now = () => ts; try { return await fn(); } finally { Date.now = real; } };
    const c = async (name, page, phone) => (await f('svc.createCustomer', { name, phone: phone || '', pageNo: page })).id;
    const over = await c('রফিক মিয়া', 31, '01711000031'), miss = await c('আয়েশা আক্তার আব্দুর রহমান চৌধুরী (বড় বাজার)', 32, '01711000032'), big = await c('জামাল হোসেন', 33, '01711000033');
    const sale = (cid, price, ts) => when(ts, () => f('svc.createSale', { customerId: cid, items: [{ name: 'চাল', qty: 1, price }], paid: 0, method: 'cash' }));
    await sale(over, 22000, now - 5 * DAY); await when(now - 2 * H, () => f('svc.createPayment', { customerId: over, amount: 29800, method: 'cash' }));
    await sale(miss, 1234500, now - 12 * DAY); await when(now - 3 * DAY, () => f('svc.addReminder', { customerId: miss, at: now - 2 * DAY }));
    await sale(big, 9876500, now - 40 * DAY);
    await f('svc.addExpense', { amount: 5000, category: 'other', note: '', method: 'cash' });
    return { over, miss, big };
  });
  const rowCheck = () => p.evaluate(() => [...document.querySelectorAll('.kp-row.kr2')].slice(0, 12).map((r) => {
    const rr = r.getBoundingClientRect(), call = r.querySelector('.kp-call'), cr = call ? call.getBoundingClientRect() : null, w = r.querySelector('.kp-when'), own = r.querySelector('.kp-own'), rem = r.querySelector('.kp-rem');
    const wr = w && w.getBoundingClientRect();
    return { id: r.dataset.open, callIn: !cr || (cr.right <= rr.right + 0.5 && cr.left >= rr.left), whenCut: !!w && (w.scrollWidth > w.clientWidth + 1 || wr.width < 24 || wr.right > (cr ? cr.left : rr.right) + 0.5), whenTxt: w ? w.textContent : '',
      own: own ? { txt: own.innerText.replace(/\s+/g, ' '), bg: getComputedStyle(own).backgroundColor, col: getComputedStyle(own.querySelector('strong')).color, small: getComputedStyle(own.querySelector('small')).fontSize, big: getComputedStyle(own.querySelector('strong')).fontSize } : null,
      remLines: rem ? Math.round(rem.getBoundingClientRect().height / parseFloat(getComputedStyle(rem).lineHeight || 16)) : 0, remH: rem ? rem.getBoundingClientRect().height : 0 };
  }));
  step('E · the khata row: "দোকান দেবে" box, the call button inside, the "when" text never cut');
  for (const lang of ['bn', 'en']) for (const [w, h] of [[320, 640], [360, 780]]) for (const ts of ['m', 'l']) {
    await setTS(ts, w, h, lang); await toTab('khata'); await p.waitForSelector('.kp-list'); await p.waitForTimeout(500);
    const R = await rowCheck();
    const bad = R.filter((x) => !x.callIn || x.whenCut || x.remH > 24);
    must(R.length >= 3 && !bad.length, `${lang} ${w} ${ts}: ${R.length} rows — call button inside, "when" whole, reminder on one line ${bad.length ? JSON.stringify(bad) : ''}`);
    const o = R.find((x) => x.id === seedE.over);
    must(o && o.own && o.own.txt === (lang === 'bn' ? 'দোকান দেবে ৳৭৮' : 'Shop owes ৳78') && o.own.bg === 'rgb(229, 238, 253)' && o.own.col === 'rgb(31, 95, 209)', `${lang} ${w} ${ts}: the overpaid row says "${o && o.own && o.own.txt}" in the small blue box (${o && o.own && o.own.bg})`);
    if (w === 320 && ts === 'l') await shot(`05-khata-${lang}`);
  }
  await setTS('m', 360, 780, 'bn', 'dark'); await toTab('khata'); await p.waitForSelector('.kp-list'); await p.waitForTimeout(500);
  { const o = (await rowCheck()).find((x) => x.id === seedE.over); must(o.own.bg === 'rgb(31, 52, 89)' && o.own.col === 'rgb(140, 184, 255)', `night: ${o.own.bg} / ${o.own.col}`); }
  await shot('05-khata-night');

  step('F · the mic tucks to the edge while a list scrolls, and comes back');
  // (b108: on the list screens it now rests tucked; the scroll tuck is checked on Settings, where it rests fully shown)
  await setTS('m', 360, 780, 'bn'); await toTab('settings'); await p.waitForTimeout(800);
  const mic = () => p.evaluate(() => { const f = document.querySelector('#vnFab'), b = f && f.querySelector('.vnf-b'); if (!f || f.classList.contains('hidden') || !b) return null; const r = b.getBoundingClientRect(); return { tucked: f.classList.contains('tucked'), shown: Math.max(0, Math.min(innerWidth, r.right) - Math.max(0, r.left)) / r.width, op: +getComputedStyle(b).opacity, right: innerWidth - r.right, rec: f.classList.contains('rec') }; });
  let m0 = await mic();
  must(m0 && !m0.tucked && m0.shown > 0.99, 'the mic is on the screen');
  const scrollBy = (dy) => p.evaluate((d) => { const se = document.scrollingElement; se.scrollTop += d; window.dispatchEvent(new Event('scroll')); document.dispatchEvent(new Event('scroll')); }, dy);
  for (let i = 0; i < 6; i++) { await scrollBy(i % 2 ? -40 : 40); await sleep(80); }
  await sleep(260);
  m0 = await mic();
  must(m0.tucked && m0.shown > 0.3 && m0.shown < 0.5 && Math.abs(m0.op - 0.85) < 0.02, `while scrolling: tucked, ${Math.round(m0.shown * 100)}% shows, opacity ${m0.op}`);
  await shot('06-mic-tucked');
  await sleep(800);
  m0 = await mic();
  must(!m0.tucked && m0.shown > 0.99 && m0.op === 1, '600 ms after scrolling stops: back');
  await scrollBy(40); await sleep(300);
  must((await mic()).tucked, 'tucked again');
  await p.evaluate(() => { const b = document.querySelector('#vnfBtn'), r = b.getBoundingClientRect(), x = Math.min(innerWidth - 4, r.right - 6), y = r.top + r.height / 2;
    for (const ty of ['pointerdown', 'pointerup']) b.dispatchEvent(new PointerEvent(ty, { bubbles: true, clientX: x, clientY: y, pointerId: 7, isPrimary: true, button: 0 })); });
  await sleep(500);
  m0 = await mic();
  must(!m0.tucked && !m0.rec && !(await p.$('#dlg[open]')) && m0.shown > 0.99, 'a tap on the tucked mic only brings it back (no recording, nothing opens)');
  // a drag still works
  const d0 = await p.evaluate(() => document.querySelector('#vnFab').getBoundingClientRect().top);
  await p.evaluate(() => { const b = document.querySelector('#vnfBtn'), r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, pointerId: 8, isPrimary: true, button: 0 }));
    for (let i = 1; i <= 6; i++) b.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: y - i * 25, pointerId: 8, isPrimary: true }));
    b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x, clientY: y - 150, pointerId: 8, isPrimary: true, button: 0 })); });
  await sleep(600);
  const d1 = await p.evaluate(() => document.querySelector('#vnFab').getBoundingClientRect().top);
  must(d1 < d0 - 100 && !(await mic()).rec, `a drag still moves it (${Math.round(d0)} → ${Math.round(d1)})`);

  // ---------- G ----------
  const inside = (sel) => p.evaluate((q) => [...document.querySelectorAll(q)].filter((e) => e.offsetWidth).map((e) => {
    const r = e.getBoundingClientRect(); let out = 0;
    const tw = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n;
    while ((n = tw.nextNode())) { if (!n.textContent.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(n); for (const x of rg.getClientRects()) if (x.left < r.left - 0.5 || x.right > r.right + 0.5 || x.top < r.top - 0.5 || x.bottom > r.bottom + 0.5) out++; }
    return { t: e.innerText.replace(/\s+/g, ' ').trim(), out, sw: e.scrollWidth - e.clientWidth, w: Math.round(r.width) };
  }), sel);
  step('G1 · Sell: the two mode tabs share the width, nothing cut');
  for (const lang of ['en', 'bn']) for (const [w, h] of [[320, 640], [360, 780]]) for (const ts of ['m', 'l']) {
    await setTS(ts, w, h, lang); await toTab('counter');
    await p.evaluate(() => document.querySelector('#nav .sellfab').click()); await dlgOpen(); await p.waitForSelector('.sell-modes [data-smode]'); await sleep(300);
    const T = await inside('.sell-modes [data-smode]');
    must(T.length === 2 && T.every((x) => !x.out && x.sw <= 1) && Math.abs(T[0].w - T[1].w) <= 1, `${lang} ${w} ${ts}: ${T.map((x) => `"${x.t}" ${x.w}px${x.out || x.sw > 1 ? ` CUT(out ${x.out}, sw ${x.sw})` : ''}`).join(' | ')}`);
    if (lang === 'en' && w === 320 && ts === 'm') await shot('07-sell-modes-en-320');
    await p.evaluate(() => document.querySelector('#dlg').close()); await sleep(300);
  }
  step('G2 · the activity log: expense categories translated');
  for (const lang of ['bn', 'en']) {
    await setTS('m', 360, 780, lang); await toTab('settings'); await p.click('[data-st="activity"]'); await p.waitForSelector('.actlog .act'); await sleep(300);
    const A = await p.evaluate(() => [...document.querySelectorAll('.actlog .act')].map((x) => x.innerText.replace(/\s+/g, ' ')).find((x) => /খরচ লেখা|Expense/i.test(x)) || '');
    must(lang === 'bn' ? /অন্যান্য/.test(A) && !/\bother\b/i.test(A) : /\bOther\b/.test(A) && !/\bother\b/.test(A), `${lang}: "${A}"`);
  }
  step('G3 · "Like the phone" and "Show the tour again" wrap inside their buttons');
  for (const lang of ['en', 'bn']) for (const [w, h] of [[320, 640], [360, 780]]) for (const ts of ['m', 'l']) {
    await setTS(ts, w, h, lang); await toTab('settings'); await p.click('[data-st="look"]'); await p.waitForSelector('#lookTheme'); await sleep(300);
    const L = await inside('#lookTheme button, #lookLang button');
    must(L.length >= 5 && L.every((x) => !x.out && x.sw <= 1), `${lang} ${w} ${ts} theme: ${L.map((x) => `"${x.t}"`).join(' ')}${L.filter((x) => x.out || x.sw > 1).length ? ' CUT ' + JSON.stringify(L.filter((x) => x.out || x.sw > 1)) : ''}`);
    if (lang === 'en' && w === 320 && ts === 'l') await shot('08-theme-en-320');
    await p.evaluate(() => window.__fl.help()); await p.waitForSelector('#dlg[open] #helpTour'); await sleep(300);
    const H = await inside('#helpTour');
    must(H.length === 1 && !H[0].out && H[0].sw <= 1, `${lang} ${w} ${ts} tour: "${H[0] && H[0].t}"${H[0] && (H[0].out || H[0].sw > 1) ? ' CUT ' + JSON.stringify(H[0]) : ''}`);
    if (lang === 'en' && w === 320 && ts === 'l') await shot('09-tour-en-320');
    await p.evaluate(() => document.querySelector('#dlg').close()); await sleep(200);
  }
  if (errs.length) throw new Error('FAILED: console errors: ' + errs.slice(0, 4).join(' | '));
  console.log('\nb106 PASSED');
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error('page errors:', global.__errs.slice(0, 5)); process.exit(1); });
