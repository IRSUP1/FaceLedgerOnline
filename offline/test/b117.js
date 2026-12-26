#!/usr/bin/env node
/*
 * b117 — টাকা নেওয়া: a shared bKash / Nagad / Rocket message → "টাকা পেলাম" in one tap (matched by the number; the
 *   same TrxID refused; an unknown number picked and kept as a second number); "পেমেন্ট মেসেজ পেস্ট করুন"; the shop's
 *   Bangla QR from a gallery picture (a pink QR in a phone-screenshot layout, a one-time QR, a web address, no QR, two
 *   QRs) kept as text and drawn by the app in whole pixels; the pay box only with baki; Rocket's 12 digits; layout.
 *   node test/b117.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-117-'));
const FONTS = path.join(__dirname, '..', 'fonts');
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };
const STOP = process.env.STOP || '';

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
  const setTS = async (ts, w, h, lang, theme) => { await p.setViewportSize({ width: w, height: h }); await p.evaluate(async ([a, l, th]) => { await window.fl.call('local.set', { textSize: a, lang: l, theme: th }); }, [ts, lang, theme]); await sleep(900); };  const openPage = async (n) => { await p.evaluate((nm) => { const c = window.__fl.S.customers.find((x) => x.name === nm); window.__fl.rmOpen('cust:' + c.id); }, n); await p.waitForSelector('.kpg-tbl .lr:not(.lh)', { timeout: 8000 }); await sleep(600); };
  const { payload } = require('./fixtures/banglaqr.js');
  const QR = payload(), QR1 = payload({ once: true });
  const close = () => p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) { d._beforeClose = null; d.close(); } document.querySelectorAll('dialog.imp-dlg, dialog.pfb-dlg').forEach((x) => x.__close && x.__close(true)); });
  const C = await p.evaluate(async () => {
    const f = window.fl.call;
    const a = await f('svc.createCustomer', { name: 'করিম উদ্দিন', phone: '01712345678' });
    const b = await f('svc.createCustomer', { name: 'রহিম স্টোর', phone: '01912345678' });
    const s = await f('svc.createCustomer', { name: 'সালমা বেগম', phone: '' });
    await f('svc.adjustDue', { customerId: a.id, amount: 170500, note: 'চাল' });
    await f('svc.adjustDue', { customerId: b.id, amount: 50000, note: 'ডাল' });
    await f('svc.adjustDue', { customerId: s.id, amount: 22000, note: 'তেল' });
    await f('svc.saveSettings', { key: 'pay', value: { bkash: '01711223344', nagad: '01811556677' } });
    return { karim: a.id, rahim: b.id, salma: s.id };
  });
  await p.goto('file://' + APP); await unlock(); await sleep(800);
  const dueOf = (id) => p.evaluate(async (x) => (await window.fl.call('svc.listCustomers')).find((c) => c.id === x).due, id);
  const nEntries = () => p.evaluate(async () => (await window.fl.call('svc.history', { limit: 500 })).rows ? (await window.fl.call('svc.history', { limit: 500 })).rows.length : 0);
  const MSG1 = 'You have received Tk 500.00 from 01712345678. Ref 12. Fee Tk 0.00. Balance Tk 1,234.56. TrxID 9GH7A2B3C4 at 17/12/2026 14:30';
  const share = async (text) => { await p.evaluate((x) => { window.__flShared = () => ({ kind: 'text', text: x }); window.__flTakeShared(); }, text); };

  step('Share → FaceLedger: a bKash message from a customer\'s number — one tap');
  await share(MSG1);
  await p.waitForSelector('#dlg[open] .pm');
  const S1 = await p.evaluate(() => ({ t: document.querySelector('#dlg .pm').innerText.replace(/\s+/g, ' '), pm: window.__flPm }));
  console.log('   ', S1.t.slice(0, 260));
  must(/পেমেন্ট মেসেজ পড়া হলো/.test(S1.t) && /৳৫০০/.test(S1.t) && /বিকাশ/.test(S1.t) && /01712-345678/.test(S1.t) && /9GH7A2B3C4/.test(S1.t), 'the sheet: ৳৫০০ in green, বিকাশ, the sender, the time, the TrxID');
  must(S1.pm.mode === 'match' && S1.pm.sel === C.karim && /করিম উদ্দিন/.test(S1.t) && /বাকি ছিল ৳১,৭০৫ → থাকবে ৳১,২০৫/.test(S1.t) && /অন্য কেউ\?/.test(S1.t), 'matched: করিম উদ্দিন, “বাকি ছিল ৳১,৭০৫ → থাকবে ৳১,২০৫”, “অন্য কেউ?”');
  await p.screenshot({ path: path.join(OUT, 'b117-1-matched.png') });
  await p.click('#pmGo'); await p.waitForFunction(() => window.__flPmSaved, null, { timeout: 8000 }); await sleep(400);
  const pay1 = await p.evaluate(async () => { const st = await window.fl.call('svc.khataStatement', { id: window.__flPmSaved.customerId }); return st.rows.filter((r) => r.type === 'payment').map((r) => [r.amount, r.method]); });
  must((await dueOf(C.karim)) === 120500 && JSON.stringify(pay1) === JSON.stringify([[50000, 'bkash']]), 'one tap → a ৳৫০০ bKash payment; করিম\'s baki ৳১,২০৫');

  step('the same message again: “এই পেমেন্ট আগেই লেখা হয়েছে”, nothing saved');
  await share(MSG1); await p.waitForSelector('#dlg[open] .pm-dup');
  must(/এই পেমেন্ট আগেই লেখা হয়েছে/.test(await p.textContent('#dlg .pm-dup')) && /সেই লাইন দেখুন/.test(await p.textContent('#dlg .pm-dup')) && await p.evaluate(() => document.querySelector('#pmGo').classList.contains('hidden')), 'the red box with “সেই লাইন দেখুন”; no save button');
  const dupSvc = await p.evaluate(async (id) => { try { await window.fl.call('svc.createPayment', { customerId: id, amount: 50000, method: 'bkash', trxId: '9gh7a2b3c4' }); return 'saved'; } catch (e) { return e.message; } }, C.karim);
  must(dupSvc === 'dup_trx' && (await dueOf(C.karim)) === 120500, 'the service refuses the same TrxID too (any case)');
  await p.screenshot({ path: path.join(OUT, 'b117-2-dup.png') });
  await close();

  step('an unknown number: pick the customer (the same baki first), keep it as their second number → the next one matches');
  const MSG2 = 'Money Received.\nAmount: Tk 220.00\nSender: 01812345678\nRef: N/A\nTxnID: 71ABCD12\nBalance: Tk 2,500.00\n17/12/2026 15:10';
  await share(MSG2); await p.waitForSelector('#dlg[open] .pm-q');
  const S2 = await p.evaluate(() => ({ warn: document.querySelector('.pm-warn').textContent, first: document.querySelector('.pm-list .pm-c').innerText.replace(/\s+/g, ' '), eq: document.querySelector('.pm-list .pm-c').classList.contains('eq'), go: document.querySelector('#pmGo').disabled }));
  must(/01812-345678 নম্বরটা কারো সাথে মেলেনি/.test(S2.warn) && /সালমা বেগম/.test(S2.first) && S2.eq && S2.go, `amber “…মেলেনি”; first: ${S2.first} (its baki = the amount, highlighted); the button waits`);
  await p.fill('#pmQ', 'সাল'); await sleep(150);
  await p.click(`.pm-list [data-pc="${C.salma}"]`); await sleep(150);
  must(await p.evaluate(() => document.querySelector('#pmKeep').checked && /এই নম্বরটা সালমা বেগমের দ্বিতীয় নম্বর হিসেবে রাখুন/.test(document.querySelector('.pm-keep').textContent)), 'the tick, on: “এই নম্বরটা সালমা বেগমের দ্বিতীয় নম্বর হিসেবে রাখুন”');
  await p.screenshot({ path: path.join(OUT, 'b117-3-pick.png') });
  await p.evaluate(() => { window.__flPmSaved = null; }); await p.click('#pmGo'); await p.waitForFunction(() => window.__flPmSaved, null, { timeout: 8000 }); await sleep(400);
  const sal = await p.evaluate(async (id) => (await window.fl.call('svc.listCustomers')).find((c) => c.id === id), C.salma);
  must(sal.due === 0 && sal.phones2 === '01812345678', `saved: সালমা's baki ৳০, second number ${sal.phones2}`);
  await share(MSG2.replace('71ABCD12', '71ABCD99').replace('220.00', '100.00'));
  await p.waitForSelector('#dlg[open] .pm');
  must(await p.evaluate((id) => window.__flPm.mode === 'match' && window.__flPm.sel === id, C.salma), 'the next message from that number matches সালমা বেগম');
  await close();
  // nothing about money / no rights
  await share('Your bKash verification code is 123456.'); await sleep(300);
  must(await p.evaluate(() => /এই মেসেজে টাকা আসার তথ্য পাওয়া যায়নি/.test(document.body.innerText)), 'an OTP: “এই মেসেজে টাকা আসার তথ্য পাওয়া যায়নি”');

  step('টাকা পেলাম → “পেমেন্ট মেসেজ পেস্ট করুন”: amount, method, TrxID; another customer\'s number asks first');
  await p.evaluate((id) => { window.__flClipboard = async () => 'আপনি ০১৭১২৩৪৫৬৭৮ থেকে ৳১০০.০০ পেয়েছেন। ফি ৳০.০০। ব্যালেন্স ৳১,২৩৪.৫৬। TrxID 9GH7A2B3C5 সময় ১৭/১২/২০২৬ ১৬:০০'; window.__flPayDlg(id); }, C.rahim);
  await p.waitForSelector('#dlg[open] #payPaste');
  must(await p.evaluate(() => getComputedStyle(document.querySelector('#payPaste')).borderStyle.includes('dashed')), 'a dashed “পেমেন্ট মেসেজ পেস্ট করুন” button');
  await p.click('#payPaste'); await p.waitForSelector('#dlg .pm-ask');
  const P1 = await p.evaluate(() => ({ amt: document.querySelector('#payAmt').value, m: document.querySelector('#dlg [name=method]').value, ask: document.querySelector('.pm-ask').innerText.replace(/\s+/g, ' '), off: document.querySelector('#paySave').disabled }));
  must(P1.amt.replace(/[^0-9০-৯]/g, '') && P1.m === 'bkash' && /এটা করিম উদ্দিনের নম্বর থেকে এসেছে। তবুও রহিম স্টোরের খাতায় লিখবেন\?/.test(P1.ask) && P1.off, `filled ${P1.amt} · ${P1.m}; asks: ${P1.ask}`);
  await p.screenshot({ path: path.join(OUT, 'b117-4-paste.png') });
  await p.click('[data-pa="yes"]'); await sleep(150);
  await p.click('#paySave'); await sleep(900);
  must((await dueOf(C.rahim)) === 40000, 'yes → written on রহিম স্টোর\'s khata (৳৫০০ → ৳৪০০)');
  await close();
  await p.evaluate((id) => window.__flPayDlg(id), C.rahim); await p.waitForSelector('#dlg[open] #payPaste'); await p.click('#payPaste'); await p.waitForSelector('#dlg .pm-dup');
  must(/এই পেমেন্ট আগেই লেখা হয়েছে/.test(await p.textContent('#dlg .pm-dup')), 'the same message pasted again: the red box (mfs ৪)');
  await p.screenshot({ path: path.join(OUT, 'b117-4b-dup.png') });
  await close();

  step('Bangla QR from the gallery: a pink QR in a phone screenshot');
  // the pictures, drawn in the page with ZXing's encoder (synthetic payloads only)
  await p.evaluate(() => window.FLAssets.script('lib/zxing.js')); // (b131: the library is read when needed)
  const pic = (o) => p.evaluate((o) => {
    const Z = window.ZXing;
    const mx = (text) => { const h = new Map(); h.set(Z.EncodeHintType.ERROR_CORRECTION, Z.QRCodeDecoderErrorCorrectionLevel.M); return Z.QRCodeEncoder.encode(text, Z.QRCodeDecoderErrorCorrectionLevel.M, h).getMatrix(); };
    const c = document.createElement('canvas'); c.width = o.w || 1080; c.height = o.h || 2400; const g = c.getContext('2d');
    g.fillStyle = '#F4F4F6'; g.fillRect(0, 0, c.width, c.height);
    if (o.phone) { g.fillStyle = '#E2136E'; g.fillRect(0, 0, c.width, 210); g.fillStyle = '#fff'; g.font = 'bold 56px sans-serif'; g.fillText('My QR', 60, 140); g.fillStyle = '#222'; g.font = 'bold 64px sans-serif'; g.fillText('BANGLA QR', 330, 420); g.font = '44px sans-serif'; g.fillText('01700-000000', 380, 1580); }
    for (const q of o.qrs || []) {
      const m = mx(q.text), n = m.getWidth(), mod = q.mod || 10, x0 = q.x, y0 = q.y;
      g.fillStyle = '#fff'; g.fillRect(x0 - 4 * mod, y0 - 4 * mod, (n + 8) * mod, (n + 8) * mod); g.fillStyle = q.col || '#000';
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m.get(x, y) === 1) g.fillRect(x0 + x * mod, y0 + y * mod, mod, mod);
    }
    if (o.noise) for (let i = 0; i < 3000; i++) { g.fillStyle = `hsl(${(i * 37) % 360},60%,${30 + (i % 50)}%)`; g.fillRect((i * 97) % c.width, (i * 61) % c.height, 30, 18); }
    return c.toDataURL('image/png');
  }, o);
  const PINK = await pic({ phone: true, qrs: [{ text: QR, x: 210, y: 520, mod: 9, col: '#E2136E' }] });
  fs.writeFileSync(path.join(OUT, 'b117-qr-input.png'), Buffer.from(PINK.split(',')[1], 'base64'));
  await toTab('settings'); await p.click('#v-settings [data-st="shop"]'); await p.waitForSelector('#payOpen');
  must(!(await p.$('#v-settings [data-st="pay"]')) && !(await p.$('#sbody .pay-row')), 'More → দোকানের তথ্য: one row “টাকা নেওয়ার নম্বর ›” (its own page, not under the shop\'s Save)');
  await p.click('#payOpen'); await p.waitForSelector('#paySec [data-qrw="gal"]');
  const Q0 = await p.evaluate(() => ({ ways: [...document.querySelectorAll('[data-qrw]')].map((b) => [b.dataset.qrw, b.classList.contains('hot'), b.querySelector('b').textContent]), help: [...document.querySelectorAll('.qr-help b')].map((b) => b.textContent), save: !!document.querySelector('#paySec button[type=submit]'), crumb: (document.querySelector('.topbar .crumbs') || {}).textContent }));
  must(Q0.ways.map((w) => w[2]).join() === 'ক্যামেরায় স্ক্যান,গ্যালারি থেকে নিন' && Q0.ways[1][1] && Q0.help.join() === 'QR-এর ছবি কোথায় পাবেন?,QR নেই?' && !Q0.save, 'no QR yet: “ক্যামেরায় স্ক্যান” · “গ্যালারি থেকে নিন” (amber), the two help cards; no Save button');
  await p.screenshot({ path: path.join(OUT, 'b117-5-paypage.png') });
  const gallery = async (url) => { await p.evaluate((u) => { window.__flQrResult = null; window.__flPickImage = async () => u; }, url); await p.click('#paySec [data-qrw="gal"]'); await p.waitForFunction(() => window.__flQrResult, null, { timeout: 60000 }); return p.evaluate(() => window.__flQrResult); };
  const t0 = Date.now(); let R = await gallery(PINK);
  must(R.kind === 'bangla' && R.name === 'Test Shop Owner' && R.city === 'Dhaka', `found in ${Date.now() - t0} ms: Bangla QR · নাম “${R.name}” · শহর “${R.city}”`);
  const R1 = await p.evaluate(() => ({ t: document.querySelector('.qrr').innerText.replace(/\s+/g, ' '), box: !!document.querySelector('.qrr-box') }));
  must(R1.box && /Bangla QR পাওয়া গেছে/.test(R1.t) && /নাম/.test(R1.t) && !/দোকানের নাম/.test(R1.t) && /এই QR রাখুন ✓/.test(R1.t) && /ছবিটা রাখা হয় না/.test(R1.t), 'the photo with a green box; “নাম” (not দোকানের নাম), “শহর”; “এই QR রাখুন ✓” and the note');
  await p.screenshot({ path: path.join(OUT, 'b117-6-found.png') });
  await p.click('#qrrKeep'); await p.waitForFunction(() => window.__flQrSaved, null, { timeout: 8000 }); await sleep(400);
  const kept = await p.evaluate(async () => ({ s: window.__flQrSaved, pay: (await window.fl.call('svc.getSettings')).pay, t: document.body.innerText }));
  must(kept.pay.qrText === QR && kept.s.back === QR && kept.pay.qrKind === 'bangla' && kept.pay.qrName === 'Test Shop Owner' && !kept.pay.qr, 'saved as text, byte for byte; the drawn QR reads back exactly; no picture kept');
  must(/অন্য ফোনে স্ক্যান করে দেখুন আপনার নাম আসে কি না/.test(kept.t), 'the toast: “অন্য ফোনে স্ক্যান করে দেখুন আপনার নাম আসে কি না”');
  await p.waitForSelector('#paySec .qr-saved canvas');
  must(/✓ Bangla QR · Test Shop Owner/.test(await p.textContent('#paySec .qr-saved')) && /আবার আনুন/.test(await p.textContent('#paySec .qr-saved')) && /সরান/.test(await p.textContent('#paySec .qr-saved')), 'the page: the drawn QR, “✓ Bangla QR · Test Shop Owner”, আবার আনুন · সরান');
  await p.screenshot({ path: path.join(OUT, 'b117-7-saved.png') });

  step('refused: a one-time QR, a web address; none in a photo; two QRs → pick one');
  await p.click('#qrAgain'); await sleep(150);
  const galAgain = async (url) => { await p.evaluate((u) => { window.__flQrResult = null; window.__flPickImage = async () => u; }, url); await p.click('#qrWaysAgain [data-qrw="gal"]'); await p.waitForFunction(() => window.__flQrResult, null, { timeout: 60000 }); return p.evaluate(() => window.__flQrResult); };
  R = await galAgain(await pic({ phone: true, qrs: [{ text: QR1, x: 210, y: 520, mod: 9, col: '#E2136E' }] }));
  must(R.kind === 'onetime' && /এটা একবারের QR \(টাকা বসানো\)। দোকানের স্থায়ী QR দিন/.test(await p.textContent('.qrr')) && !(await p.$('#qrrKeep')), 'a one-time QR (01 = 12): refused');
  await close(); await p.evaluate(() => document.querySelector('#qrWaysAgain').classList.remove('hidden')); await sleep(150);
  R = await galAgain(await pic({ qrs: [{ text: 'https://example.com/pay?id=12345', x: 300, y: 700, mod: 12 }] }));
  must(R.kind === 'notpay' && /এটা টাকা নেওয়ার QR নয়/.test(await p.textContent('.qrr')), 'a website QR: red “এটা টাকা নেওয়ার QR নয়”');
  await p.screenshot({ path: path.join(OUT, 'b117-8-notpay.png') });
  await close(); await p.evaluate(() => document.querySelector('#qrWaysAgain').classList.remove('hidden')); await sleep(150);
  R = await galAgain(await pic({ noise: true }));
  must(R.kind === 'none' && /এই ছবিতে QR পাওয়া যায়নি/.test(await p.textContent('.qrr')) && (await p.$$('.qrr-v li')).length === 3 && (await p.$('#qrrAnother')) && (await p.$('#qrrCam')), 'no QR: “এই ছবিতে QR পাওয়া যায়নি”, three tips, আরেকটা ছবি / ক্যামেরা');
  await close(); await p.evaluate(() => document.querySelector('#qrWaysAgain').classList.remove('hidden')); await sleep(150);
  R = await galAgain(await pic({ qrs: [{ text: 'https://example.com/menu', x: 120, y: 300, mod: 9 }, { text: QR, x: 140, y: 1300, mod: 8 }] }));
  must(R.n === 2 && R.kind === 'pick' && /দোকানেরটায় চাপ দিন/.test(await p.textContent('.qrr')), 'two QRs: both boxed, “…দোকানেরটায় চাপ দিন”');
  await p.screenshot({ path: path.join(OUT, 'b117-9-two.png') });
  const which = await p.evaluate(() => [...document.querySelectorAll('.qrr-box')].map((b) => parseFloat(b.style.top)));
  await p.click(`.qrr-box[data-qi="${which[0] > which[1] ? 0 : 1}"]`); await sleep(200);
  must((await p.evaluate(() => window.__flQrResult.kind)) === 'bangla', 'the lower one tapped: the Bangla QR, ready to keep');
  await close();

  step('the sent page: the QR drawn in whole pixels (≥ 3 px), and it reads back from the page picture; ৳0 → no box');
  await openPage('করিম উদ্দিন');
  await p.click('[data-act="sharekhata"]'); await p.waitForSelector('#dlg[open] .kps'); await p.waitForFunction(() => window.__flPayBox, null, { timeout: 8000 }); await sleep(400);
  const PG = await p.evaluate(async () => {
    const at = window.__flPayQrAt, im = document.querySelector('#kpsPrev img');
    const b = await (await fetch(im.src)).blob(), bmp = await createImageBitmap(b);
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0);
    const side = (at.n + 8) * at.mod, cc = document.createElement('canvas'); cc.width = cc.height = side; cc.getContext('2d').drawImage(c, at.x, at.y, side, side, 0, 0, side, side);
    let text = ''; try { const Z = window.ZXing, h = new Map(); h.set(Z.DecodeHintType.TRY_HARDER, true); text = new Z.QRCodeReader().decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(cc))), h).getText(); } catch (e) { text = 'ERR ' + e; }
    // a module's pixels: whole and alike (the first dark module of the finder pattern, its corners)
    const g = c.getContext('2d').getImageData(at.x + 4 * at.mod, at.y + 4 * at.mod, at.mod, at.mod).data; let dark = true; for (let i = 0; i < g.length; i += 4) if (g[i] > 40) dark = false;
    return { at, text, dark, w: bmp.width, png: c.toDataURL('image/png') };
  });
  fs.writeFileSync(path.join(OUT, 'b117-10-page.png'), Buffer.from(PG.png.split(',')[1], 'base64'));
  must(Number.isInteger(PG.at.x) && Number.isInteger(PG.at.y) && Number.isInteger(PG.at.mod) && PG.at.mod >= 3 && PG.dark, `modules ${PG.at.mod} px, whole pixels at (${PG.at.x}, ${PG.at.y}), ${PG.at.n} modules`);
  must(PG.text === QR, 'the QR read back from the page picture: exactly the saved text');
  await close();
  must(await p.evaluate(() => window.__flQrDue(0) === false && window.__flQrDue(100) === true), 'the rule: no box at ৳0 (and no line in the message)');
  await openPage('সালমা বেগম');
  await p.click('[data-act="sharekhata"]'); await p.waitForSelector('#dlg[open] .kps'); await p.waitForFunction(() => window.__flPageImg, null, { timeout: 8000 }); await sleep(600);
  must(await p.evaluate(() => window.__flPayBox === null), 'সালমা বেগম (৳০ due): no pay box on her page');
  await close();
  // the print: the QR at 4 px a module
  await openPage('করিম উদ্দিন');
  await p.evaluate(() => { window.__printed = []; const ob = new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.tagName === 'IFRAME' && n.srcdoc) window.__printed.push(n.srcdoc); }); ob.observe(document.body, { childList: true }); window.print = () => {}; });
  await p.click('[data-act="stmt"]'); await p.click('#kprMonth'); /* (b124: the monthly statement is one tap away) */ await p.waitForSelector('#stPrint'); await sleep(800); await p.click('#stPrint'); await p.waitForFunction(() => window.__printed.length, null, { timeout: 8000 });
  const prQr = await p.evaluate(async () => { const h = window.__printed[0]; const m = /<img src="(data:image\/png[^"]+)"/.exec(h); if (!m) return null; const im = new Image(); im.src = m[1].replace(/&amp;/g, '&'); await im.decode(); return { w: im.naturalWidth, n: window.__flPayQrAt.n }; });
  must(prQr && prQr.w === (prQr.n + 8) * 4, `the print: the QR drawn at 4 px a module (${prQr && prQr.w} px)`);
  await close();

  step('numbers: saved quietly (“✓ রাখা হয়েছে” for 3 s, then ✓); Rocket keeps 12 digits');
  await toTab('settings'); await p.click('#v-settings [data-st="shop"]'); await p.waitForSelector('#payOpen'); await p.click('#payOpen'); await p.waitForSelector('[data-pn="rocket"]');
  await p.fill('[data-pn="rocket"]', '০১৭১২৩৪৫৬৭৮০'); await p.dispatchEvent('[data-pn="rocket"]', 'change'); await sleep(500);
  const RK = await p.evaluate(async () => ({ st: document.querySelector('[data-ps="rocket"]').textContent, v: document.querySelector('[data-pn="rocket"]').value, saved: (await window.fl.call('svc.getSettings')).pay.rocket }));
  must(RK.saved === '017123456780' && RK.v === '01712-3456780' && /✓ রাখা হয়েছে/.test(RK.st), `Rocket: ${RK.saved} kept whole, shown ${RK.v}; “${RK.st}” at the row's right`);
  await sleep(3200);
  must((await p.textContent('[data-ps="rocket"]')).trim() === '✓', 'after 3 s: a small ✓ stays');
  await p.fill('[data-pn="nagad"]', '01811'); await p.dispatchEvent('[data-pn="nagad"]', 'change'); await sleep(400);
  must(/১১ অঙ্কের মোবাইল নম্বর দিন/.test(await p.textContent('[data-pe="nagad"]')) && (await p.evaluate(async () => (await window.fl.call('svc.getSettings')).pay.nagad)) === '01811556677', 'a wrong number: the red line, not saved');

  step('Bangla 360 light / dark, English 320: nothing cut, nothing off-screen, the mic over nothing');
  const cutCheck = () => p.evaluate(() => {
    const out = [], W = innerWidth, root = document.querySelector('#paySec'); if (!root) return ['no page'];
    for (const e of root.querySelectorAll('*')) {
      const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
      const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none' || e.closest('.hidden')) continue;
      if (r.right > W + 1 || r.left < -1) out.push(`${e.className || e.tagName}: ${Math.round(r.left)}–${Math.round(r.right)}`);
      if (e.tagName === 'INPUT' && e.value && e.scrollWidth > e.clientWidth + 1) out.push(`input cut: ${e.value}`);
      if (e.children.length === 0 && e.textContent.trim() && e.scrollWidth > e.clientWidth + 1 && cs.overflow !== 'visible' && e.clientWidth) out.push(`${e.className || e.tagName} clipped: ${e.textContent.trim().slice(0, 30)}`);
    }
    // the mic: at the end of the page and with each number in focus, it covers nothing
    const mic = document.querySelector('.vnfab .vnf-b') || document.querySelector('.vnfab');
    if (mic && mic.getBoundingClientRect().width) {
      const m = mic.getBoundingClientRect(), hit = (r) => r.width && r.height && !(r.right <= m.left || r.left >= m.right || r.bottom <= m.top || r.top >= m.bottom);
      for (let e = root; e; e = e.parentElement) { const st = getComputedStyle(e); if (e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(st.overflowY)) e.scrollTop = e.scrollHeight; } document.scrollingElement.scrollTop = document.scrollingElement.scrollHeight;
      document.querySelectorAll('.toast').forEach((x) => x.remove());
      for (const e of root.querySelectorAll('.pay-note, .pay-pv, .pay-sw, .pay-row b, .pay-row input')) if (hit(e.getBoundingClientRect())) out.push(`mic over ${e.className || e.tagName} at the end`);
    } else out.push('no mic');
    return out.slice(0, 6);
  });
  for (const [lang, theme, w] of [['bn', 'light', 360], ['bn', 'dark', 360], ['en', 'light', 320]]) {
    await setTS('m', w, 740, lang, theme);
    await toTab('settings'); await p.click('#v-settings [data-st="shop"]'); await p.waitForSelector('#payOpen'); await p.click('#payOpen'); await p.waitForSelector('#paySec .pay-row'); await sleep(200);
    const bad = await cutCheck();
    if (await p.evaluate(() => { const c = document.querySelector('.topbar .crumbs'); const e = c && [...c.querySelectorAll('*')].concat([c]).find((x) => x.children.length === 0 && x.scrollWidth > x.clientWidth + 1); return !!e; })) bad.push('the title is cut');
    // with the keyboard up, the first number goes to the middle (above the mic)
    await p.focus('[data-pn="bkash"]'); await sleep(700);
    const over = await p.evaluate(() => { const mic = document.querySelector('.vnfab .vnf-b') || document.querySelector('.vnfab'); if (!mic) return false; const m = mic.getBoundingClientRect(), r = document.querySelector('[data-pk="bkash"]').getBoundingClientRect(); return !(r.right <= m.left || r.left >= m.right || r.bottom <= m.top || r.top >= m.bottom); });
    if (over) bad.push('mic over বিকাশ with the number in focus');
    await p.screenshot({ path: path.join(OUT, `b117-11-${lang}-${theme}-${w}.png`) });
    if (bad.length) throw new Error(`FAILED: ${lang} ${theme} ${w}: ${bad.join(' | ')}`);
    ok(`${lang} ${theme} ${w}dp: nothing cut, the mic over nothing`);
    await p.evaluate(() => document.activeElement && document.activeElement.blur());
  }
  await setTS('m', 360, 780, 'bn', 'light');

  step('a b116 shop with only the QR picture: read once, then kept as text');
  await p.evaluate(async (q) => {
    const Z = window.ZXing, h = new Map(); h.set(Z.EncodeHintType.ERROR_CORRECTION, Z.QRCodeDecoderErrorCorrectionLevel.M);
    const m = Z.QRCodeEncoder.encode(q, Z.QRCodeDecoderErrorCorrectionLevel.M, h).getMatrix(), n = m.getWidth(), mod = 4;
    const c = document.createElement('canvas'); c.width = c.height = (n + 8) * mod; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m.get(x, y) === 1) g.fillRect((x + 4) * mod, (y + 4) * mod, mod, mod);
    for (const k of Object.keys(localStorage)) if (k.startsWith('fl.qrOld.')) localStorage.removeItem(k);
    await window.fl.call('svc.saveSettings', { key: 'pay', value: { qr: c.toDataURL('image/png'), qrText: '', qrName: '', qrCity: '', qrKind: '' } });
  }, QR);
  await p.goto('file://' + APP); await unlock(); await sleep(500);
  await toTab('settings'); await p.click('#v-settings [data-st="shop"]'); await p.waitForSelector('#payOpen'); await p.click('#payOpen');
  await p.waitForFunction(async () => true); await sleep(2500);
  const mv = await p.evaluate(async () => (await window.fl.call('svc.getSettings')).pay);
  must(mv.qrText === QR && !mv.qr, 'moved over: the text kept, the picture gone');
  if (errs.length) throw new Error("FAILED: console errors: " + errs.slice(0, 4).join(" | "));
  console.log("\nb117 PASSED");
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error("page errors:", global.__errs.slice(0, 5)); process.exit(1); });
