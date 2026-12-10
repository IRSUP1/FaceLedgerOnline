#!/usr/bin/env node
/*
 * b081 — (A) a compact Home top, so today's entries show on the first screen; (B) voice notes playable
 * everywhere with a light round ▶ (voice notes stay offline only: never in the online backup).
 *  1. 360×780 + 412×915, light + night, Bangla + English: camera off → the "আজ" header and 2+ rows without
 *     scrolling; "৳ লুকান" pill; a slim camera row + switch; no eye icon anywhere; day headers never truncate
 *  2. camera: on → the live feed opens above the row (smooth), off → back to the slim row; no camera → "ক্যামেরা যোগ করুন"
 *  3. a nameless baki's voice plays from Home, History, the খাতা box, the আদায় sheet and the details; one at a
 *     time; the ring shows progress; a tap on the circle only plays; still plays after naming and after payment
 *  4. ভয়েস মুছুন on the details; undo a baki → its voice is gone; a note that can't play hides with a toast
 *  5. phone file backup → restore on a new phone: the voice still plays (and the online backup has none)
 *   node test/b081.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-81-'));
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
  const errs = [];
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
  const home = (pg = p) => pg.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && document.querySelector('#homeReceive') && document.querySelector('#fdList .fd-day'); }, null, { timeout: 30000 });
  const toTab = async (x, pg = p) => { await pg.evaluate((tb) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === tb).click(); }, x); await pg.waitForTimeout(700); };
  const unlock = async (pg = p) => {
    await pg.waitForFunction(() => /কাউন্টারে কে আছেন|Who is at the counter/.test(document.body.innerText) || document.querySelector('.pinpad') || document.querySelector('#homeReceive'), null, { timeout: 60000 });
    if (!(await pg.$('.pinpad')) && !(await pg.$('#homeReceive'))) { await pg.getByText('করিম', { exact: true }).first().click(); await pg.waitForSelector('.pinpad'); }
    if (await pg.$('.pinpad')) for (const k of ['1', '2', '3', '4', 'ok']) await pg.click(`.pinpad [data-k="${k}"]`);
    await home(pg);
    if (await pg.$('#tourSkip')) await pg.click('#tourSkip');
  };

  await p.goto('file://' + APP);
  await p.waitForSelector('.lang-card', { timeout: 60000 });
  await p.click('.lang-card[data-pick="bn"]'); await p.click('#langGo');
  const V7 = wav(7), V4 = wav(4);
  const seed = await p.evaluate(async ({ V7, V4 }) => {
    const f = window.fl.call, real = Date.now, DAY = 86400000;
    await f('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await f('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: '' });
    try { await f('local.set', { confirmAfterSave: false, speakAloud: false }); } catch (e) { /* older */ }
    const at = (d, h, m = 5) => { const n = new Date(real()); n.setHours(h, m, 0, 0); return n.getTime() - d * DAY; };
    const when = async (ts, fn) => { Date.now = () => ts; try { return await fn(); } finally { Date.now = real; } };
    const a = (await f('svc.createCustomer', { name: 'a', phone: '01711000101' })).id;
    // yesterday: a cash sale and a payment
    await when(at(1, 10), () => f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'চাল', qty: 1, price: 5000 }], paid: 5000, method: 'cash' }));
    // today: a cash sale, two nameless baki with voice notes, a named baki (from a nameless one, named), …
    await when(at(0, 5, 2), () => f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'ডিম', qty: 1, price: 12000 }], paid: 12000, method: 'cash' }));
    const q1 = await when(at(0, 5, 10), () => f('svc.createQuickBaki', { amount: 3600, amountSale: true, amountName: 'x', paid: 0, tag: '', voice: V7, voiceMs: 7000 }));
    const q2 = await when(at(0, 4, 50), () => f('svc.createQuickBaki', { items: [{ name: 'green tea', qty: 1, price: 2000 }], paid: 0, tag: 'green tea', voice: V4, voiceMs: 4000 }));
    const q3 = await when(at(0, 4, 10), () => f('svc.createQuickBaki', { amount: 1500, amountSale: true, amountName: 'x', paid: 0, tag: '', voice: V4, voiceMs: 3000 }));
    const q4 = await when(at(0, 3, 0), () => f('svc.createQuickBaki', { amount: 900, amountSale: true, amountName: 'x', paid: 0, tag: 'undo me', voice: V4, voiceMs: 2000 }));
    return { a, q1, q2, q3, q4 };
  }, { V7, V4 });
  await p.waitForTimeout(2500); await p.goto('file://' + APP);
  await unlock();

  // ================================================================================================
  step('1 · the compact Home: the "আজ" header and 2+ rows on the first screen, camera off');
  const firstScreen = async (pg) => pg.evaluate(() => {
    const vh = innerHeight, nav = document.querySelector('#nav').getBoundingClientRect().top;
    const dh = document.querySelector('#fdList .fd-day .fd-dh'), rows = [...document.querySelectorAll('#fdList .fd-day')][0].querySelectorAll('.fdr');
    const R = (s) => { const e = typeof s === 'string' ? document.querySelector(s) : s; const r = e.getBoundingClientRect(); return { t: Math.round(r.top), b: Math.round(r.bottom), h: Math.round(r.height), l: Math.round(r.left), r: Math.round(r.right) }; };
    const lab = document.querySelector('#fdList .fd-dlab'), plus = document.querySelector('#nav .sell, #nav [data-tab="sell"], .nav-sell, #navSell') || null;
    const vis = [...rows].filter((r) => r.getBoundingClientRect().bottom <= nav + 1).length;
    return { vh, nav: Math.round(nav), dh: R(dh), vis, lab: lab.textContent.trim(), labTrunc: lab.scrollWidth > lab.clientWidth + 1,
      sum: R('#todaySum'), cam: R('#camDrawer'), camRow: R('#cdHandle'), joma: R('#homeReceive'), setup: document.querySelector('#setupCard .setup-card') ? R('#setupCard .setup-card') : null,
      label: document.querySelector('#todaySum .ts-hero>span').textContent.trim(), amt: getComputedStyle(document.querySelector('#todaySum .ts-hero>b')).fontSize,
      pill: document.querySelector('#todaySum [data-tseye]').textContent.trim(), sw: !!document.querySelector('#cdSwitch.cd-sw'), title: document.querySelector('#cdTitle').textContent };
  });
  // no camera yet: "ক্যামেরা যোগ করুন" with an amber যোগ করুন (no switch)
  const N0 = await p.evaluate(() => ({ title: document.querySelector('#cdTitle').textContent, btn: document.querySelector('#cdSwitch').textContent.trim(), cls: document.querySelector('#cdSwitch').className, h: Math.round(document.querySelector('#cdHandle').getBoundingClientRect().height) }));
  must(N0.title === 'ক্যামেরা যোগ করুন' && N0.btn === 'যোগ করুন' && /add/.test(N0.cls) && N0.h <= 60, `no camera: "${N0.title}" + "${N0.btn}" (${N0.h}px)`);
  await p.screenshot({ path: path.join(OUT, 'b081-0-nocam.png') });
  await p.evaluate(() => window.fl.call('local.set', { cameras: [{ id: 'c1', name: 'ফোন', kind: 'webcam', deviceId: '', facing: 'environment', enabled: true }] }));
  await p.waitForTimeout(2000); await p.goto('file://' + APP); await unlock();
  await p.waitForFunction(() => document.querySelector('#cdSwitch.cd-sw'), null, { timeout: 10000 });
  await p.waitForTimeout(600);
  const H = await firstScreen(p);
  console.log('   ', JSON.stringify(H));
  await p.screenshot({ path: path.join(OUT, 'b081-1-home-360.png') });
  must(/^আজকের বিক্রি · .টি$/.test(H.label) && H.amt === '28px' && H.pill === '৳ লুকান', `summary: "${H.label}", 28sp amount, "${H.pill}" pill`);
  must(H.sw && H.title === 'ক্যামেরা বন্ধ' && H.camRow.h >= 54 && H.camRow.h <= 60, `camera: one slim row (${H.camRow.h}px) "ক্যামেরা বন্ধ" + a switch`);
  must(H.joma.h >= 58 && H.joma.h <= 64, `বাকি আদায়: ${H.joma.h}px`);
  must(!H.setup || (H.setup.h >= 43 && H.setup.h <= 48), `setup banner: one line (${H.setup && H.setup.h}px)`);
  for (const [a, b] of [['sum', 'cam'], ['cam', 'joma']]) must(H[b].t - H[a].b === 8, `8dp between ${a} and ${b} (${H[b].t - H[a].b})`);
  must(H.dh.b < H.nav && H.vis >= 2, `"আজ" header (bottom ${H.dh.b}) and ${H.vis} rows above the nav (${H.nav})`);
  must(/^আজ · বৃহঃ|^আজ · /.test(H.lab) && !H.labTrunc && !/বৃহস্পতিবার|ডিসেম্বর/.test(H.lab), `day header short: "${H.lab}"`);
  if (STOP === '1') { await browser.close(); return; }

  // ================================================================================================
  step('2 · camera on: the live feed opens above the row (smoothly); off: back to the slim row');
  const camState = () => p.evaluate(() => { const b = document.querySelector('#cdBody').getBoundingClientRect(), h = document.querySelector('#cdHandle').getBoundingClientRect();
    return { on: document.querySelector('#camDrawer').classList.contains('on'), bodyH: Math.round(b.height), feedH: Math.round(document.querySelector('#camGrid').getBoundingClientRect().height), above: b.bottom <= h.top + 1, title: document.querySelector('#cdTitle').textContent, sw: document.querySelector('#cdSwitch').getAttribute('aria-checked'),
      trans: getComputedStyle(document.querySelector('#cdBody')).transitionProperty, w: Math.round(b.width), cardW: Math.round(document.querySelector('#camDrawer').getBoundingClientRect().width) }; });
  await p.click('#cdHandle .cd-title'); await p.waitForTimeout(40);
  const mid = await camState();
  await p.waitForTimeout(700);
  let C = await camState();
  await p.screenshot({ path: path.join(OUT, 'b081-2-cam-on.png') });
  must(C.on && C.title === 'ক্যামেরা চালু' && C.sw === 'true' && C.feedH >= 150 && C.feedH <= 200 && C.above && C.cardW - C.w <= 2, `a tap on the row → on: the feed (${C.feedH}px, full card width) above "ক্যামেরা চালু" + green switch`);
  must(/max-height/.test(C.trans) && mid.bodyH < C.bodyH, `it opens smoothly (max-height animation: ${mid.bodyH}px → ${C.bodyH}px)`);
  await p.waitForFunction(() => document.querySelector('#camGrid video, #camGrid canvas, #camGrid img'), null, { timeout: 15000 }).catch(() => {});
  must(await p.evaluate(() => !!document.querySelector('#camGrid video, #camGrid canvas, #camGrid img, #camGrid .cam')), 'the live feed is there (recognition runs on it as before)');
  await p.screenshot({ path: path.join(OUT, 'b081-2-cam-on.png') });
  await p.click('#cdSwitch'); await p.waitForTimeout(700);
  C = await camState();
  must(!C.on && C.bodyH === 0 && C.title === 'ক্যামেরা বন্ধ' && C.sw === 'false', 'the switch → off: back to the slim row');

  // ================================================================================================
  step('3 · voice notes: Home, History, the খাতা box, the আদায় sheet, the details — one at a time, with a ring');
  const vstate = (vid) => p.evaluate((v) => ({ played: window.__flVoicePlayed || 0, prog: window.__flVoiceProg || 0, on: [...document.querySelectorAll('[data-vplay].on')].map((b) => b.dataset.vplay), dlg: document.querySelector('#dlg').open,
    arc: (() => { const a = document.querySelector(`[data-vplay="${v}"] .vp-arc`); return a ? Number(a.getAttribute('stroke-dashoffset')) : null; })() }), vid);
  const look = await p.evaluate((q1) => { const b = document.querySelector(`#fdList [data-vplay="${q1}"]`), cs = getComputedStyle(b), r = b.getBoundingClientRect(), row = b.closest('.fdr'), amt = row.querySelector('.txr-r').getBoundingClientRect();
    const t = b.parentElement.querySelector('.vp-t'), tr = (b.closest('.vpc') || b).getBoundingClientRect();
    return { w: Math.round(r.width), bg: cs.backgroundColor, sh: cs.boxShadow, ic: cs.color, t: t && t.textContent, ts: t && getComputedStyle(t).fontSize, leftOfAmt: r.right <= amt.left + 1, right: r.left > row.getBoundingClientRect().width / 2, hit: Math.round(tr.width),
      sub: /ভয়েস/.test(row.querySelector('.txr-m').textContent) }; }, seed.q1.id);
  must(look.w === 40 && look.bg === 'rgb(238, 242, 246)' && /rgb\(220, 227, 236\) 0px 0px 0px 1.5px inset/.test(look.sh) && look.ic === 'rgb(30, 58, 95)', `the light round button: 40dp, #EEF2F6, 1.5dp #DCE3EC, navy ▶ (${JSON.stringify(look)})`);
  must(look.t === '০:০৭' && look.ts === '11.5px' && look.leftOfAmt && look.right && !look.sub, 'on the right, just left of the amount; "০:০৭" under it; no separate "ভয়েস …" line');
  await p.click(`#fdList [data-vplay="${seed.q1.id}"]`); await p.waitForTimeout(1600);
  let V = await vstate(seed.q1.id);
  must(V.played === 1 && V.on.includes(seed.q1.id) && !V.dlg, 'Home: a tap on the circle plays (the row\'s আদায় sheet does not open)');
  const pl = await p.evaluate((q1) => { const b = document.querySelector(`#fdList [data-vplay="${q1}"]`), cs = getComputedStyle(b); return { bg: cs.backgroundColor, ring: getComputedStyle(b.querySelector('.vp-ring')).display, arc: getComputedStyle(b.querySelector('.vp-arc')).stroke, trk: getComputedStyle(b.querySelector('.vp-trk')).stroke, pause: b.querySelector('.vp-ic').innerHTML.includes('13.300') }; }, seed.q1.id);
  must(V.prog > 0.1 && V.arc < 90 && pl.bg === 'rgb(245, 165, 36)' && pl.ring !== 'none' && pl.arc === 'rgb(245, 165, 36)' && pl.trk === 'rgb(255, 227, 168)' && pl.pause, `playing: amber #F5A524 with ⏸, the ring fills (${Math.round(V.prog * 100)}%, amber on #FFE3A8)`);
  await p.screenshot({ path: path.join(OUT, 'b081-3-playing.png') });
  await p.click(`#fdList [data-vplay="${seed.q2.id}"]`); await p.waitForTimeout(500);
  V = await vstate(seed.q2.id);
  must(V.on.length >= 1 && V.on.every((x) => x === seed.q2.id), 'starting another stops the first (one at a time)');
  await p.click(`#fdList [data-vplay="${seed.q2.id}"]`); await p.waitForTimeout(200);
  must((await vstate(seed.q2.id)).on.length === 0, 'a second tap stops it');
  // the row itself → the আদায় sheet, with the big player
  await p.click(`#fdList [data-fid="${seed.q1.entryId}"] .txr-m`); await p.waitForSelector('#dlg[open] #csFull');
  const sh = await p.evaluate(() => { const bar = document.querySelector('#dlg .vpbar'), b = bar && bar.querySelector('.vp'), nl = document.querySelector('#dlg .cs-nl'), who = document.querySelector('#dlg .cs-who');
    return { bar: !!bar, w: b && Math.round(b.getBoundingClientRect().width), wave: bar && bar.querySelectorAll('.vp-wave i').length, time: bar && bar.querySelector('.vp-time').textContent.replace(/\s+/g, ' '), nl: nl && nl.textContent.replace(/\s+/g, ' ').trim(), nlRight: nl && who.contains(nl) && nl.getBoundingClientRect().right > who.getBoundingClientRect().right - 4 }; });
  must(sh.bar && sh.w === 56 && sh.wave > 10 && sh.time === '০:০০ / ০:০৭' && /নাম যোগ · ছবি|নাম যোগ/.test(sh.nl) && sh.nlRight, `আদায় sheet: 56dp circle, waveform, "${sh.time}", "${sh.nl}" at the right of the title row`);
  await p.click('#dlg .vpbar [data-vplay]'); await p.waitForTimeout(1800);
  const sh2 = await p.evaluate(() => ({ cur: document.querySelector('#dlg .vp-time b').textContent, played: document.querySelectorAll('#dlg .vp-wave i.on').length, col: getComputedStyle(document.querySelector('#dlg .vp-wave i.on') || document.body).backgroundColor, rest: getComputedStyle(document.querySelector('#dlg .vp-wave i:last-child')).backgroundColor, dlg: document.querySelector('#dlg').open }));
  must(sh2.dlg && sh2.cur !== '০:০০' && sh2.played > 0 && sh2.col === 'rgb(30, 58, 95)' && sh2.rest === 'rgb(185, 198, 214)', `playing in the sheet: "${sh2.cur} / ০:০৭", the played part navy, the rest #B9C6D6`);
  await p.screenshot({ path: path.join(OUT, 'b081-4-sheet.png') });
  await p.click('#dlg [data-close]'); await p.waitForTimeout(700);
  must((await vstate(seed.q1.id)).on.length === 0, 'closing the sheet stops it');
  // History
  await p.click('#seeAllTx'); await p.waitForSelector(`#hvList [data-vplay="${seed.q1.id}"]`, { timeout: 20000 });
  const pv = (await vstate()).played;
  await p.click(`#hvList [data-vplay="${seed.q2.id}"]`); await p.waitForTimeout(600);
  V = await vstate(seed.q2.id);
  must(V.played === pv + 1 && V.on.includes(seed.q2.id) && !V.dlg, 'History: plays from its row (the row action does not run)');
  await p.screenshot({ path: path.join(OUT, 'b081-5-history.png') });
  await p.click('#crumbBack'); await home(); await p.waitForTimeout(500);
  must((await vstate()).on.length === 0, 'leaving the screen stops it');
  // the খাতা box
  await toTab('khata');
  if (!(await p.$eval('#khQuick', (e) => e.classList.contains('open')))) await p.click('#kqToggle');
  await p.click(`#khQuick [data-vplay="${seed.q3.id}"]`); await p.waitForTimeout(500);
  V = await vstate(seed.q3.id);
  must(V.on.includes(seed.q3.id) && !V.dlg, 'the খাতা nameless box: plays from its row');
  await p.screenshot({ path: path.join(OUT, 'b081-6-khata.png') });
  // the details (from the আদায় sheet's "বিস্তারিত ›")
  await toTab('counter'); await home();
  await p.click(`#fdList [data-fid="${seed.q2.entryId}"] .txr-m`); await p.waitForSelector('#dlg[open] #csDet'); await p.click('#csDet');
  await p.waitForSelector('#dlg[open] .ed-voice .vpbar'); await p.click('#dlg .ed-voice [data-vplay]'); await p.waitForTimeout(500);
  must((await vstate(seed.q2.id)).on.includes(seed.q2.id) && await p.$('#edVDel'), 'the details: the player and "ভয়েস মুছুন"');
  await p.screenshot({ path: path.join(OUT, 'b081-7-detail.png') });
  await p.click('#dlg [data-close]'); await p.waitForTimeout(500);

  // ================================================================================================
  step('4 · named, paid, undone, deleted; a note that cannot play; volume 0');
  await p.evaluate(async (s) => { await window.fl.call('svc.updateCustomer', { id: s.q2.id, name: 'Rahim' }); await window.fl.call('svc.createPayment', { entryId: s.q3.entryId, amount: 1500, method: 'cash' }); await window.fl.call('svc.voidEntry', { entryId: s.q4.entryId, reason: 'ফেরত' }); }, seed);
  await toTab('khata'); await toTab('counter'); await home(); await p.waitForTimeout(800);
  const after = await p.evaluate((s) => ({ q2: !!document.querySelector(`#fdList [data-fid="${s.q2.entryId}"] [data-vplay]`), q2name: (document.querySelector(`#fdList [data-fid="${s.q2.entryId}"] .txr-m b`) || {}).textContent,
    q3: !!document.querySelector(`#fdList [data-fid="${s.q3.entryId}"] [data-vplay]`), q3done: !!document.querySelector(`#fdList [data-fid="${s.q3.entryId}"] .bk-done`), q4: !!document.querySelector(`#fdList [data-vplay="${s.q4.id}"]`) }), seed);
  const v4 = await p.evaluate((id) => window.fl.call('svc.quickVoice', { id }), seed.q4.id);
  must(after.q2 && after.q2name === 'Rahim' && after.q3 && after.q3done, `named ("${after.q2name}") and paid off (✓ আদায় হয়েছে): both still have their voice`);
  must(!after.q4 && !v4.voice && !v4.ms, 'the baki undone → its voice is deleted');
  await p.click(`#fdList [data-fid="${seed.q3.entryId}"] [data-vplay]`); await p.waitForTimeout(500);
  must((await vstate(seed.q3.id)).on.includes(seed.q3.id), 'the paid-off one plays');
  // Rahim's khata (customer detail): the voice stays with that entry
  await p.click(`#fdList [data-fid="${seed.q2.entryId}"] .txr-m`); await p.waitForTimeout(800);
  if (await p.$('#dlg[open] #csDet')) { await p.click('#csDet'); await p.waitForSelector('#dlg[open] #edKhata'); await p.click('#edKhata'); }
  await p.waitForSelector(`.kh-sec [data-vplay="${seed.q2.id}"]`, { timeout: 15000 });
  await p.click(`.kh-sec [data-vplay="${seed.q2.id}"]`); await p.waitForTimeout(500);
  must((await vstate(seed.q2.id)).on.includes(seed.q2.id), 'the customer\'s khata: the named baki keeps its voice, and it plays');
  await p.screenshot({ path: path.join(OUT, 'b081-8-customer.png') });
  await toTab('counter'); await home();
  // ভয়েস মুছুন on the details
  await p.click(`#fdList [data-fid="${seed.q3.entryId}"] .txr-m`); await p.waitForSelector('#dlg[open] #edVDel'); await p.click('#edVDel'); await p.waitForTimeout(1200);
  const v3 = await p.evaluate((id) => window.fl.call('svc.quickVoice', { id }), seed.q3.id);
  must(!v3.voice && !(await p.$(`#fdList [data-vplay="${seed.q3.id}"]`)), '"ভয়েস মুছুন" (asks first): the voice is gone, the baki stays');
  // a broken note and volume 0
  const q5 = await p.evaluate(() => window.fl.call('svc.createQuickBaki', { amount: 700, amountSale: true, amountName: 'x', paid: 0, tag: 'broken', voice: 'data:audio/wav;base64,AAAAAAAA', voiceMs: 2000 }));
  await toTab('khata'); await toTab('counter'); await home(); await p.waitForTimeout(800);
  await p.click(`#fdList [data-vplay="${q5.id}"]`); await p.waitForTimeout(1200);
  must(/ভয়েস চালানো যায়নি/.test(await p.textContent('#toasts')) && !(await p.$(`[data-vplay="${q5.id}"]`)), '"ভয়েস চালানো যায়নি" and that button hides');
  await p.evaluate(() => { window.__flVolumeStub = () => ({ cur: 0, max: 15 }); });
  await p.click(`#fdList [data-vplay="${seed.q1.id}"]`); await p.waitForTimeout(800);
  must(/আওয়াজ বাড়ান/.test(await p.textContent('#toasts')), 'media volume 0 → "আওয়াজ বাড়ান"');
  await p.evaluate(() => { window.__flVolumeStub = null; });
  await p.click(`#fdList [data-vplay="${seed.q1.id}"]`);

  // ================================================================================================
  step('5 · phone file backup → restore on another phone: the voice still plays');
  await p.waitForTimeout(1500);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => window.fl.call('backup.export'))]);
  const FILE = path.join(TMP, 'b081.db'); await dl.saveAs(FILE);
  const B = await newPhone(412, 915);
  await B.p.goto('file://' + APP); await B.p.waitForSelector('.lang-card', { timeout: 60000 }); await B.p.click('.lang-card[data-pick="bn"]'); await B.p.click('#langGo');
  await B.p.evaluate(async () => { await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T2' }); await window.fl.call('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: '' }); });
  await home(B.p).catch(() => {});
  const [fc] = await Promise.all([B.p.waitForEvent('filechooser'), B.p.evaluate(() => { window.fl.call('backup.restore', {}).catch(() => {}); })]);
  await Promise.all([B.p.waitForEvent('load', { timeout: 60000 }), fc.setFiles(FILE)]);
  await unlock(B.p);
  await B.p.waitForSelector(`#fdList [data-vplay="${seed.q1.id}"]`, { timeout: 15000 });
  await B.p.click(`#fdList [data-vplay="${seed.q1.id}"]`); await B.p.waitForTimeout(1200);
  must(await B.p.evaluate((q1) => (window.__flVoicePlayed || 0) >= 1 && (window.__flVoiceProg || 0) > 0 && !!document.querySelector(`[data-vplay="${q1}"].on`), seed.q1.id), 'restored from the phone file on another phone: the voice plays');
  await B.ctx.close();

  // ================================================================================================
  step('6 · 412×915, night, English; no eye icon anywhere; day headers never truncate');
  const html = fs.readFileSync(APP, 'utf8');
  must(!/M2 12s3\.5|M1 12s4-7|M2 12s3\.600|eyeOff|eyeShut|eyeOpen/.test(html), 'no eye icon in the app (password fields say দেখান / লুকান)');
  for (const [w, h] of [[360, 780], [412, 915]]) for (const theme of ['light', 'dark']) for (const lang of ['bn', 'en']) {
    await p.setViewportSize({ width: w, height: h });
    await p.evaluate(async ([th, lg]) => { await window.fl.call('local.set', { theme: th, lang: lg }); }, [theme, lang]); await p.waitForTimeout(1500);
    await p.goto('file://' + APP); await unlock();
    const S = await firstScreen(p);
    const tag = `${w}x${h}-${theme === 'light' ? 'day' : 'night'}-${lang}`;
    await p.screenshot({ path: path.join(OUT, `b081-${tag}.png`) });
    const dayLabs = await p.evaluate(() => [...document.querySelectorAll('#fdList .fd-dlab')].map((l) => ({ t: l.textContent.trim(), cut: l.scrollWidth > l.clientWidth + 1 })));
    must(S.dh.b < S.nav && S.vis >= 2 && dayLabs.every((d) => !d.cut) && S.pill === (lang === 'bn' ? '৳ লুকান' : 'Hide ৳'), `${tag}: "${S.lab}" header + ${S.vis} rows on the first screen; day headers whole (${dayLabs.map((d) => d.t).join(' | ')})`);
    if (theme === 'dark') {
      const nb = await p.evaluate(() => { const b = document.querySelector('#fdList [data-vplay]'); const cs = getComputedStyle(b); return [cs.backgroundColor, cs.boxShadow, cs.color].join(' '); });
      must(nb === 'rgb(26, 38, 56) rgb(58, 76, 102) 0px 0px 0px 1.5px inset rgb(169, 200, 245)', `night: the circle #1A2638, border #3A4C66, icon #A9C8F5 (${nb})`);
    }
  }
  await p.evaluate(() => window.fl.call('local.set', { theme: 'light', lang: 'bn' }));
  must(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await browser.close();
}
main().then(() => { console.log('\nb081 passed'); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
