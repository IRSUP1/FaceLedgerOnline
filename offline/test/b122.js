#!/usr/bin/env node
/*
 * b122 — an everyday save on this phone refreshes only what it changed (the customer it touched, today's group of
 * Home's list); full refreshes wait for a quiet moment; sync keeps the full refresh; "আজ" clear of the mic with large text.
 *   node test/b122.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-122-'));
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
    await f('svc.createSale', { customerId: 'cash-sale', amount: 6500, paid: 6500, method: 'cash' });
    // two customers with baki (রহিম has a promise: a reminder), a product with stock (the reorder badge)
    const r1 = await f('svc.createCustomer', { name: 'রহিম', phone: '01712000001' }), r2 = await f('svc.createCustomer', { name: 'সুমি', phone: '01712000002' });
    await f('svc.createSale', { customerId: r1.id, amount: 50000, paid: 0 }); await f('svc.createSale', { customerId: r2.id, amount: 30000, paid: 0 });
    await f('svc.setPromise', { id: r1.id, at: Date.now() + 3 * 86400000, amount: 20000, note: '' });
    const pr = await f('svc.saveProduct', { nameBn: 'চিনি', nameEn: 'Sugar', price: 13000, cost: 12000, unit: 'kg', reorder: 5 }); await f('svc.adjustStock', { productId: pr.id, qty: 7 });
    localStorage.setItem('fl.test.ids', JSON.stringify([r1.id, r2.id]));
    try { await f('local.set', { confirmAfterSave: false, speakAloud: false }); } catch (e) { /* */ }
  });
  await p.waitForTimeout(2500); await p.goto('file://' + APP);
  await unlock();

  const sleep = (ms) => p.waitForTimeout(ms);
  const setTS = async (ts, w, h, lang, theme) => { await p.setViewportSize({ width: w, height: h }); await p.evaluate(async ([a, l, th]) => { await window.fl.call('local.set', { textSize: a, lang: l, theme: th }); }, [ts, lang, theme]); await sleep(900); };
  const IDS = await p.evaluate(() => JSON.parse(localStorage.getItem('fl.test.ids')));
  // every fl.call the page makes, with its time
  const spyOn = () => p.evaluate(() => { if (window.__spyOn) { window.__calls = []; return; } window.__spyOn = 1; window.__calls = []; const f0 = window.fl.call; window.fl.call = function (m, a) { window.__calls.push({ m, a: a || {}, at: performance.now() }); return f0.apply(this, arguments); }; });
  const callsSince = (t0) => p.evaluate((t) => window.__calls.filter((c) => c.at >= t).map((c) => ({ m: c.m, days: c.a.days, id: c.a.id, dt: Math.round(c.at - t) })), t0);
  const now = () => p.evaluate(() => performance.now());
  const closeSheet = () => p.evaluate(() => { document.querySelectorAll('.feel-ov').forEach((x) => x.remove()); const d = document.querySelector('#dlg'); if (d.open) { d._beforeClose = null; d.classList.remove('closing'); d.close(); } });
  const openSell = async (mode) => {
    await closeSheet();
    await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open] .sell2'); await sleep(450);
    const amt = await p.evaluate(() => document.querySelector('#dlg form').classList.contains('amt-mode'));
    if ((mode === 'amt') !== amt) { await p.click(`[data-smode="${mode}"]`); await sleep(200); }
  };
  const typeAmt = async (n) => { for (const ch of String(n)) await p.click(`#amtPane [data-ak="${ch}"]`); };
  const cashSale = async (n) => { await openSell('amt'); await typeAmt(n); const t0 = await now(); await p.click('#sellCash'); await p.waitForSelector('.feel-ov.sale'); return t0; };
  const bakiSale = async (n, id) => { await openSell('amt'); await typeAmt(n); await p.click('#sellBaki'); await p.waitForSelector('.who-wrap .who-card'); const t0 = await now(); await p.click(`.who-card[data-wid="${id}"]`); await p.waitForSelector('.feel-ov.sale'); return t0; };
  const quiet = (ms) => sleep(ms); // (no taps: the page is left alone)
  await toTab('counter'); await sleep(2500);
  await spyOn();

  step('A · a cash sale: no reminders, no customers list, one one-day read of Home\'s list');
  const fd0 = await p.evaluate(() => ({ n: document.querySelectorAll('#fdList .fdr').length, days: document.querySelectorAll('#fdList .fd-day').length, older: [...document.querySelectorAll('#fdList .fd-day')].slice(1).map((d) => d.innerHTML).join('') }));
  let t0 = await cashSale(120);
  await quiet(2900);
  let C = await callsSince(t0);
  console.log('    calls:', C.map((c) => c.m.replace('svc.', '') + (c.days ? `(${c.days}d)` : '') + '@' + c.dt).join(' '));
  must(!C.some((c) => c.m === 'svc.reminderPlan' || c.m === 'svc.remindMap'), 'no svc.reminderPlan / remindMap within 3 s');
  must(!C.some((c) => c.m === 'svc.listCustomers' || c.m === 'svc.customerRow'), 'no customers read at all (a cash sale has no customer)');
  const feeds = C.filter((c) => c.m === 'svc.homeFeed');
  must(feeds.length === 1 && feeds[0].days === 1, `Home's list: exactly one one-day read (${feeds.map((c) => (c.days || 30) + 'd').join(', ')}), no paging`);
  must(!C.some((c) => c.m === 'svc.report' && c.dt < 1900), 'no svc.report at once (b121: today\'s bar moved itself; the 7 days are read after 2 s of quiet)');
  const fd1 = await p.evaluate(() => ({ n: document.querySelectorAll('#fdList .fdr').length, days: document.querySelectorAll('#fdList .fd-day').length, older: [...document.querySelectorAll('#fdList .fd-day')].slice(1).map((d) => d.innerHTML).join(''), top: document.querySelector('#fdList .fdr').textContent }));
  console.log('   ', JSON.stringify({ fd0: { n: fd0.n, days: fd0.days }, fd1: { n: fd1.n, days: fd1.days, same: fd1.older === fd0.older, top: fd1.top.slice(0, 60) } }));
  must(fd1.n === fd0.n + 1 && fd1.days === fd0.days && fd1.older === fd0.older && /৳১২০/.test(fd1.top), `today's group swapped in place (${fd1.n} rows; older days untouched)`);
  await quiet(1500);
  C = await callsSince(t0);
  must(C.filter((c) => c.m === 'svc.homeFeed' && !c.days).length === 1, 'after 3 s with no tap: the full list once');
  must((await p.evaluate(() => window.__fl.S.lightN)) >= 1, 'the light path ran');

  step('B · a baki sale to রহিম: his row only; reminders wait for 10 s of quiet');
  await closeSheet(); await quiet(500);
  t0 = await bakiSale(250, IDS[0]);
  await quiet(2500);
  C = await callsSince(t0);
  console.log('    calls:', C.map((c) => c.m.replace('svc.', '') + (c.days ? `(${c.days}d)` : '') + '@' + c.dt).join(' '));
  const rows = C.filter((c) => c.m === 'svc.customerRow');
  must(rows.length === 1 && rows[0].id === IDS[0], 'one svc.customerRow, for রহিম');
  must(!C.some((c) => c.m === 'svc.listCustomers'), 'no full customers reload');
  must(await p.evaluate((id) => window.__fl.S.byId.get(id).due === 75000, IDS[0]), 'রহিম\'s due in memory: ৳৭৫০');
  must(!C.some((c) => c.m === 'svc.reminderPlan'), 'no reminder plan yet');
  // a tap at 6 s moves the wait on
  await quiet(3500); await p.mouse.click(5, 400);
  await quiet(6000);
  C = await callsSince(t0);
  must(!C.some((c) => c.m === 'svc.reminderPlan'), `a tap at 6 s: still none at 12 s`);
  await quiet(4600);
  C = await callsSince(t0);
  must(C.filter((c) => c.m === 'svc.reminderPlan').length === 1 && C.filter((c) => c.m === 'svc.remindMap').length === 1, 'after 10 s with no tap: the plan once, the bells once');

  step('B2 · going to the background: the plan goes out at once');
  await closeSheet();
  t0 = await bakiSale(110, IDS[1]);
  await quiet(800);
  await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await quiet(400);
  C = await callsSince(t0);
  must(C.filter((c) => c.m === 'svc.reminderPlan').length === 1, 'visibility → hidden: svc.reminderPlan at once');
  await p.evaluate(() => { delete document.visibilityState; });

  step('C · sync (no change of this phone\'s): the full path');
  await closeSheet(); await quiet(3500);
  t0 = await now();
  await p.evaluate(async (id) => { await window.fl.call('svc.createPayment', { customerId: id, amount: 1000, method: 'cash' }); }, IDS[1]); // (an svc call with no markLocal: as a change from elsewhere)
  await quiet(2200);
  C = await callsSince(t0);
  must(C.some((c) => c.m === 'svc.listCustomers') && C.some((c) => c.m === 'svc.homeFeed' && !c.days), 'the whole customers list and the whole Home list are read');

  step('D · nothing goes stale: 5 quick sales (3 cash, 2 baki), 10 s quiet, then the same as a full reload');
  await closeSheet(); await quiet(11000);
  // one cash sale of 3 sugar (the stock: 7 → 4 = the reorder level 5 → the badge)
  await openSell('items');
  const pick = await p.evaluate(() => { const b = [...document.querySelectorAll('.sell2 .qp')].find((x) => /চিনি/.test(x.textContent)); if (b) b.setAttribute('data-t122', '1'); return !!b; });
  must(pick, 'চিনি is among the quick picks');
  await p.evaluate(() => [...document.querySelectorAll('.sell2 .qp')].find((x) => /চিনি/.test(x.textContent)).click()); await sleep(250);
  for (let i = 0; i < 2; i++) { await p.evaluate(() => document.querySelector('.sell2 .ci .stp.plus').click()); await sleep(150); }
  must(await p.evaluate(() => window.__flSell.cart().reduce((a, x) => a + (x.qty || 0), 0) === 3), '3 চিনি on the bill');
  await p.click('#sellCash'); await p.waitForSelector('.feel-ov.sale');
  await cashSale(45); await cashSale(60);
  await bakiSale(70, IDS[0]); await bakiSale(80, IDS[1]);
  await closeSheet();
  await quiet(10500);
  const snap = () => p.evaluate(async () => {
    const S = window.__fl.S, st = window.__rmState();
    const cust = (S.customers || []).slice().sort((a, b) => (a.id < b.id ? -1 : 1));
    return {
      customers: JSON.stringify(cust),
      list: [...document.querySelectorAll('#fdList .fd-day')].slice(0, 3).map((d) => d.innerText.replace(/\s+/g, ' ').trim()).join(' || '),
      plan: JSON.stringify(((st.plans || []).slice(-1)[0] || {}).items || []),
      planSvc: JSON.stringify((await window.fl.call('svc.reminderPlan')).items),
      remMap: JSON.stringify(S.remMap),
      reorder: S.reorderN,
      stock: JSON.stringify(S.stock),
      chart: JSON.stringify(S.weekCache && S.weekCache.days.map((d) => [d.billed, d.profit, d.part])) + ' ' + (document.querySelector('#tsWeek .wk-top') || {}).innerText,
      owe: (document.querySelector('#hbOwe') || {}).textContent,
      today: (document.querySelector('#todaySum .ts-hero') || {}).innerText,
    };
  });
  const L = await snap();
  await p.goto('file://' + APP); await unlock(); await sleep(4000);
  await p.evaluate(() => window.__fl.S.app && null);
  const F = await snap();
  for (const k of Object.keys(L)) must(L[k] === F[k], `${k}: the same as after a full reload${k === 'reorder' ? ` (${L[k]})` : ''}`);
  must(L.reorder === 1, 'the reorder badge counts চিনি (7 − 3 = 4 ≤ 5)');

  step('E · large text, 360×780: "আজ" clear of the mic (Bangla and English, light and dark)');
  for (const [lang, theme] of [['bn', 'light'], ['en', 'light'], ['bn', 'dark'], ['en', 'dark']]) {
    await setTS('l', 360, 780, lang, theme);
    await p.goto('file://' + APP); await unlock(); await sleep(1500);
    const M = await p.evaluate(() => {
      const lab = document.querySelector('#fdList .fd-day .fd-dlab'), mic = document.querySelector('.vnfab:not(.hidden) .vnf-b'), nav = document.querySelector('#nav').getBoundingClientRect();
      const r = lab.getBoundingClientRect(), m = mic && mic.getBoundingClientRect();
      const range = document.createRange(); range.selectNodeContents(lab); const tr = range.getBoundingClientRect();
      const hit = m && !(tr.right <= m.left || tr.left >= m.right || tr.bottom <= m.top || tr.top >= m.bottom);
      const j = document.querySelector('#homeReceive'), jt = j.querySelector('.hb-t'), js = jt.querySelector('small');
      return { lab: lab.textContent.trim(), b: Math.round(tr.bottom), nav: Math.round(nav.top), hit, mic: m && [Math.round(m.left), Math.round(m.top), Math.round(m.right), Math.round(m.bottom)], txt: [Math.round(tr.left), Math.round(tr.top), Math.round(tr.right), Math.round(tr.bottom)],
        jh: Math.round(j.getBoundingClientRect().height), jSmall: js && getComputedStyle(js).visibility !== 'hidden' && getComputedStyle(js).display !== 'none' ? js.textContent : '(left out: it does not fit beside the title)',
        oneLine: !js || getComputedStyle(js).visibility === 'hidden' || Math.abs(js.getBoundingClientRect().top - jt.querySelector('b').getBoundingClientRect().top) < 12 };
    });
    await p.screenshot({ path: path.join(OUT, `b122-large-${lang}-${theme}.png`) });
    must(M.oneLine && M.jh <= 64, `${lang} ${theme}: বাকি আদায় on one line (${M.jh}px)`);
    must(M.b <= M.nav && !M.hit, `${lang} ${theme}: "${M.lab}" fully visible (text ${M.txt}) and clear of the mic (${M.mic}); বাকি আদায় ${M.jh}px, its line: ${M.jSmall}`);
  }
  await setTS('m', 360, 780, 'bn', 'light');
  if (errs.length) throw new Error("FAILED: console errors: " + errs.slice(0, 4).join(" | "));
  console.log("\nb122 PASSED");
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error("page errors:", global.__errs.slice(0, 5)); process.exit(1); });
