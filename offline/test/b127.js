#!/usr/bin/env node
/*
 * b127 — the customer on the sell sheet (both ways of selling), cash sales on a khata, + right after unlocking.
 * (how fast + opens after unlocking: b127-speed.js)
 *   node test/b127.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-127-'));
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
  await ctx.addInitScript({ path: path.join(__dirname, 'cloud-mock.js') });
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
    try { await f('local.set', { confirmAfterSave: false, speakAloud: false }); } catch (e) { /* */ }
  });
  await p.waitForTimeout(2500); await p.goto('file://' + APP);
  await unlock();

  const sleep = (ms) => p.waitForTimeout(ms);
  const setTS = async (ts, w, h, lang, theme) => { await p.setViewportSize({ width: w, height: h }); await p.evaluate(async ([a, l, th]) => { await window.fl.call('local.set', { textSize: a, lang: l, theme: th }); }, [ts, lang, theme]); await sleep(900); };
  const DAY = 86400000;
  const d0 = new Date(); d0.setHours(0, 0, 0, 0); const TODAY = d0.getTime();
  const bd = (n) => String(n).replace(/[0-9]/g, (c) => '০১২৩৪৫৬৭৮৯'[c]);
  const tk = (paisa) => '৳' + bd(Math.round(Math.abs(paisa) / 100).toLocaleString('en-IN'));
  const at = (ts, fn, a) => p.evaluate(async ([t0, m, x]) => { const real = Date.now; Date.now = () => t0; try { return await window.fl.call(m, x); } catch (e) { return { err: e.message || String(e) }; } finally { Date.now = real; } }, [ts, fn, a]).then((r) => { if (r && r.err) throw new Error(fn + ': ' + r.err); return r; });
  const F = (m, a) => p.evaluate(async ([x, y]) => { try { return await window.fl.call(x, y); } catch (e) { return { err: e.message || String(e), code: e.code }; } }, [m, a]);
  const dayT = () => p.evaluate(async () => { const d = new Date(); d.setHours(0, 0, 0, 0); return (await window.fl.call('svc.homeToday', { from: d.getTime(), to: d.getTime() + 86400000 })).totals; });
  const row = (id) => F('svc.customerRow', { id });
  const due = async (id) => (await row(id)).due;
  const stockOf = (id) => p.evaluate(async (x) => { const v = (await window.fl.call('svc.stockLevels'))[x]; return Number(v && v.qty != null ? v.qty : v); }, id);
  const sales = (id) => p.evaluate(async (cid) => { const d = new Date(); d.setHours(0, 0, 0, 0); const h = await window.fl.call('svc.history', { from: 0, to: Date.now() + 60000, limit: 500 }); return (h.rows || h.list).filter((x) => x.type === 'sale' && (x.customerId || 'cash-sale') === cid).map((x) => ({ id: x.id, total: x.total, paid: x.paid, kind: x.kind, voided: !!x.voided, name: x.name })); }, id);
  const count = () => p.evaluate(async () => { const h = await window.fl.call('svc.history', { from: 0, to: Date.now() + 60000, limit: 500 }); return (h.rows || h.list).length; });
  const T = (q) => p.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, q);
  const drop = () => p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; if (d.open) d.close(); });
  const pill = async () => (await T('#sellCust .ckp-m')) || (await T('#sellCust')); // (without the letter circle)
  const amtKeys = async (s) => { for (const k of s) await p.evaluate((x) => document.querySelector(`[data-ak="${x}"]`).click(), k); };
  const calm = async () => { await p.evaluate(() => document.dispatchEvent(new Event('pointerdown', { bubbles: true }))); await sleep(200); }; // (the ✓ card goes)
  const total = () => p.evaluate(() => document.querySelector('#sTotal').textContent);

  step('0 · the shop: মধু ৳155; সালমা with ৳620 baki, করিম, a long name, one with an advance');
  const seed = await p.evaluate(async () => {
    const f = window.fl.call; await f('usage.set', { on: false }).catch(() => {}); { const u = document.querySelector('#usageCard'); if (u) u.remove(); }
    const m = await f('svc.saveProduct', { name: 'মধু', nameBn: 'মধু', price: 15500, cost: 12000, unit: 'pcs' }); await f('svc.adjustStock', { productId: m.id, qty: 50 });
    const D = 86400000, real = Date.now, on = async (ago, fn) => { const t0 = real.call(Date) - ago * D; Date.now = () => t0; try { return await fn(); } finally { Date.now = real; } };
    const mk = (name, pageNo, extra) => f('svc.createCustomer', { name, pageNo, ...extra }).then((r) => r.id);
    const g = await on(40, () => mk('Greeen city Department Store', 1)), c = await on(40, () => mk('সালমা বেগম', 2, { phone: '01711223344' })), n = await on(40, () => mk('নাসিমা', 9)), r = await on(40, () => mk('রফিক', 7)), k = await on(40, () => mk('করিম উদ্দিন', 12)), a = await on(40, () => mk('Abdul', 5));
    await on(30, () => f('svc.createSale', { customerId: c, items: [{ name: 'চাল', qty: 10, price: 6200, unit: 'kg' }], paid: 0 }));
    await on(29, () => f('svc.createSale', { customerId: g, amount: 1234567800, paid: 0 }));
    await on(28, () => f('svc.createSale', { customerId: n, amount: 45000, paid: 0 }));
    await on(1, () => f('svc.createSale', { customerId: k, amount: 389500, paid: 0 }));
    await f('svc.createPayment', { customerId: a, amount: 5000, method: 'cash' });
    return { m: m.id, c, g, n, r, k, a };
  });
  await sleep(1500);
  const openSell = async (mode) => { await drop(); await toTab('counter'); await p.click('#nav .sellfab'); await p.waitForSelector('#sellCash'); await p.waitForFunction(() => document.querySelector('#sellCustBtn') && document.querySelector('#sellCustBtn').onclick); await sleep(450); await p.click(`[data-smode="${mode}"]`); await sleep(120); };
  const honey = async () => { await p.fill('#scan', 'মধু'); await p.waitForSelector('.rs'); await sleep(250); await p.evaluate(() => document.querySelector('.rs').click()); await sleep(200); };
  const bill = async (mode) => { if (mode === 'amt') await amtKeys(['1', '5', '5']); else await honey(); };
  const choose = async (n) => { await p.click('#sellCustBtn'); await p.waitForSelector('.ckw'); await sleep(150); await p.evaluate((x) => { [...document.querySelectorAll('.ckw-row')].find((b) => b.textContent.includes(x)).click(); }, n); await sleep(150); };
  const saved = async () => { await p.waitForSelector('.feel-ov', { timeout: 5000 }); await sleep(120); return T('.feel-line'); };
  const openKhata = async (id) => { await drop(); await toTab('khata'); await p.waitForSelector('.kp-row'); await p.evaluate((cid) => { [...document.querySelectorAll('.kp-row')].find((x) => x.dataset.open === cid).querySelector('.kp-m').click(); }, id); await p.waitForSelector(`#kpg[data-kid="${id}"] .kp-page`); await sleep(700); };

  step('1 · the button and the picker: only chooses, saves nothing; Back closes only the picker');
  await openSell('amt'); await amtKeys(['3', '0', '0']); await p.fill('#amtNote', 'চাল, ডাল');
  must((await pill()) === '+ কাস্টমার' && !(await p.$('#sellCount')) && !(await p.$('#saleCust')), '"+ কাস্টমার" in the header; no "১টি পণ্য", no strip');
  const n0 = await count();
  await p.click('#sellCustBtn'); await p.waitForSelector('.ckw'); await sleep(300);
  const W = await p.evaluate(() => ({ h: document.querySelector('#whoH').textContent, sub: !!document.querySelector('.ckw .who-ht small'), quick: !!document.querySelector('#whoQuick'), walk: document.querySelector('#whoWalk').innerText.replace(/\s+/g, ' '), tick: document.querySelectorAll('#whoWalk svg').length, heads: [...document.querySelectorAll('.ckw .who-h')].map((x) => x.textContent), lists: [...document.querySelectorAll('.ckw-list')].map((l) => [...l.querySelectorAll('.ckw-row')].map((r) => r.querySelector('b').textContent)), nw: document.querySelector('#whoNew').textContent.trim(), ph: document.querySelector('#whoQ').placeholder,
    order: [...document.querySelectorAll('#whoQ, #whoWalk, .ckw-list, #whoNew')].map((e) => e.id || 'list').join(), first: document.querySelector('.ckw-row').innerText.replace(/\s+/g, ' ') }));
  await p.screenshot({ path: path.join(OUT, 'b127-picker.png') });
  must(W.h === 'কার খাতায়?' && !W.sub && !W.quick && W.nw === '+ নতুন কাস্টমার', `"${W.h}", no subtitle, no nameless-baki card, "${W.nw}"`);
  must(W.walk === 'খুচরা কাস্টমার খাতা ছাড়া, শুধু ক্যাশ' && W.tick === 2, `"${W.walk}", ticked`);
  must(W.order === 'whoQ,whoWalk,list,list,whoNew' && W.heads.join() === 'সম্প্রতি,সব কাস্টমার', 'the order: search, খুচরা, সম্প্রতি, সব কাস্টমার, + নতুন কাস্টমার');
  must(W.lists[0].join() === 'করিম উদ্দিন,নাসিমা,Greeen city Department Store,সালমা বেগম' && W.lists[1].join() === 'রফিক,Abdul', `সম্প্রতি: the latest sales (${W.lists[0].join(' · ')}); then ${W.lists[1].join(' · ')}`);
  must(W.first.includes('খাতা ১২') && W.first.includes('৳৩,৮৯৫'), `a row: "${W.first}"`);
  await p.evaluate(() => { const S = window.__fl.S; S.lastVisit.set(S.customers.find((c) => c.name === 'রফিক').id, { visitId: 'x', at: Date.now() }); });
  await p.fill('#whoQ', '৯'); await sleep(200); must((await T('.ckw-row')).includes('নাসিমা'), 'search by the khata number'); await p.fill('#whoQ', 'salma'); await sleep(200); must((await T('.ckw-row')).includes('সালমা'), 'search by the name in Latin letters');
  await p.fill('#whoQ', ''); await sleep(200); must((await T('.ckw-row')).includes('রফিক'), 'somebody the camera just recognised is first');
  await p.evaluate(() => window.__fl.S.lastVisit.clear());
  await p.evaluate(() => history.back()); await sleep(400);
  must(await p.evaluate(() => !document.querySelector('.who-wrap') && document.querySelector('#dlg').open && document.querySelector('#amtNote').value === 'চাল, ডাল') && (await total()) === '৳৩০০', 'Back: only the picker closes; the amount and the note stay');
  await choose('সালমা');
  must((await pill()) === 'সালমা বেগম বাকি ৳৬২০' && (await count()) === n0, `chosen: "${await pill()}" — nothing was saved (${n0} entries)`);
  const texts = () => p.evaluate(() => ['#sellCash', '#sellBaki', '#sellPart'].map((q) => document.querySelector(q + ' small').textContent));
  let X = await texts(); must(X[0] === 'পেলাম · সালমার খাতায়' && X[1] === 'সালমার খাতায়' && X[2] === 'যতটা দিলেন ক্যাশ, বাকিটা সালমার খাতায়', X.join(' | '));
  await p.click('[data-smode="items"]'); must((await pill()).includes('সালমা'), 'টাকা → পণ্য: the customer stays'); await honey(); await p.click('[data-smode="amt"]'); must((await pill()).includes('সালমা') && (await total()) === '৳৩০০', 'পণ্য → টাকা: still there');
  await p.click('#sellCustX'); X = await texts(); must((await pill()) === '+ কাস্টমার' && (await total()) === '৳৩০০' && (await p.evaluate(() => document.querySelector('#dlg').open)) && X[0] === 'পুরো টাকা পেলাম' && X[1] === 'পরে দেবে', '✕ on the pill: nobody; the bill and the button texts as before');
  await choose('সালমা'); await p.click('#sellCustBtn'); await p.waitForSelector('.ckw'); must(await p.evaluate(() => document.querySelectorAll('#whoWalk svg').length === 1 && !!document.querySelector('.ckw-row.on')), 'the pill opens the picker again: খুচরা is not ticked now'); await p.click('#whoWalk'); must((await pill()) === '+ কাস্টমার', '"খুচরা কাস্টমার" takes the customer off');
  await choose('Abdul'); must((await pill()).includes('আগাম ৳৫০'), `an advance: "${await pill()}"`); await choose('রফিক'); must((await pill()).includes('বাকি নেই'), `"${await pill()}"`);
  await F('local.set', { hideAmounts: true }).then((l) => p.evaluate((x) => { window.__fl.S.app.local = x; }, l)); await choose('সালমা'); must((await pill()) === 'সালমা বেগম বাকি •••', 'amounts hidden: "•••"'); await F('local.set', { hideAmounts: false }).then((l) => p.evaluate((x) => { window.__fl.S.app.local = x; }, l));
  await p.click('#dlg .sheet-head .sh-x'); await sleep(200); if (await p.$('#dcDrop')) await p.click('#dcDrop'); await sleep(400); must(!(await p.evaluate(() => document.querySelector('#dlg').open)) && (await count()) === n0, '✕ on the sheet closes it; still nothing saved');

  for (const mode of ['amt', 'items']) {
    const nm = mode === 'amt' ? 'টাকা লিখুন' : 'পণ্য বাছুন';
    step(`2 · ${nm}: ক্যাশ, বাকি and কিছু টাকা দিলেন with সালমা chosen`);
    const d0 = await due(seed.c), t0 = await dayT(), s0 = (await sales(seed.c)).length, z0 = (await sales('cash-sale')).length, st0 = await stockOf(seed.m);
    await openSell(mode); await bill(mode); await choose('সালমা'); if (mode === 'items') await p.screenshot({ path: path.join(OUT, 'b127-items.png') });
    await p.click('#sellCash'); const line = await saved();
    let list = await sales(seed.c), t1 = await dayT();
    must(line === 'ক্যাশ · সালমার খাতায়', `the ✓ card: "${line}"`);
    must(list.length === s0 + 1 && list[0].total === 15500 && list[0].paid === 15500 && list[0].kind === 'cash' && (await due(seed.c)) === d0, `ক্যাশ ৳155: one sale on her khata, total = paid = 155, the baki stays ${d0 / 100}`);
    must(t1.billed - t0.billed === 15500 && t1.credit - t0.credit === 0 && t1.cashFromSales - t0.cashFromSales === 15500, 'the report: cash +155, credit +0');
    must((await pill()) === '+ কাস্টমার' && (await total()) === '৳০', 'after the save: nobody, an empty bill');
    // undo
    const cid = list[0].id;
    await p.click('.feel-undo'); await sleep(1200); list = await sales(seed.c); const t2 = await dayT();
    must((list.find((x) => x.id === cid) || { voided: true }).voided && t2.billed === t0.billed && t2.cashFromSales === t0.cashFromSales && (await stockOf(seed.m)) === st0 && (await due(seed.c)) === d0 && (await pill()) === '+ কাস্টমার', 'ফেরত নিন: the sale is void, the cash and the stock are back; the pill stays empty');
    // the next one is a walk-in sale
    await bill(mode); await p.click('#sellCash'); const l2 = await saved(); must((await sales('cash-sale')).length === z0 + 1 && (await sales(seed.c)).length === s0 + (list.some((x) => x.id === cid) ? 1 : 0) && !/খাতায়/.test(l2), `the next ক্যাশ goes to nobody's khata ("${l2}")`); await calm();
    // baki
    await bill(mode); await choose('সালমা'); await p.click('#sellBaki'); await sleep(60); must(!(await p.$('.who-wrap')), 'বাকি asks nothing'); await saved();
    must((await due(seed.c)) === d0 + 15500, `বাকি ৳155 → ৳${(d0 + 15500) / 100}`); must((await pill()) === '+ কাস্টমার', 'then nobody again'); await calm();
    // part
    if (mode === 'amt') await amtKeys(['3', '0', '0']); else { await p.fill('#scan', 'মধু'); await p.waitForSelector('.rs'); await sleep(250); await p.evaluate(() => document.querySelector('.rs').click()); await sleep(200); }
    const tot = mode === 'amt' ? 30000 : 15500, give = mode === 'amt' ? ['1', '00'] : ['5', '5'], left = mode === 'amt' ? 20000 : 10000;
    await choose('সালমা'); await p.click('#sellPart'); await p.waitForSelector('.gp-wrap'); await p.waitForFunction(() => (document.querySelector('#gpDue') || {}).textContent); must((await T('#gpCust')).includes('সালমা বেগম'), 'কিছু টাকা দিলেন: she is filled in');
    for (const k of give) await p.evaluate((x) => document.querySelector(`.gp-keys [data-pk="${x}"]`).click(), k);
    const d1 = await due(seed.c); await p.click('#gpGo'); await p.waitForSelector('.feel-ov.part'); must((await due(seed.c)) === d1 + left, `৳${tot / 100} with ৳${(tot - left) / 100} given: the baki +${left / 100}`); must((await pill()) === '+ কাস্টমার', 'then nobody again'); await calm();
    // part, the whole bill
    await bill(mode); await choose('সালমা'); await p.click('#sellPart'); await p.waitForSelector('.gp-wrap'); for (const k of ['1', '5', '5']) await p.evaluate((x) => document.querySelector(`.gp-keys [data-pk="${x}"]`).click(), k);
    const d2 = await due(seed.c), q2 = (await sales(seed.c)).length; await p.click('#gpGo'); must((await saved()) === 'ক্যাশ · সালমার খাতায়' && (await due(seed.c)) === d2 && (await sales(seed.c)).length === q2 + 1, 'the whole bill given there: a cash sale on her khata'); await calm();
    // the person changed on the part sheet is the sheet's customer
    await bill(mode); await choose('সালমা'); await p.click('#sellPart'); await p.waitForSelector('#gpChg'); await p.click('#gpChg'); await p.waitForSelector('.who-card'); await p.evaluate(() => [...document.querySelectorAll('.who-card')].find((b) => b.textContent.includes('নাসিমা')).click()); await p.click('#gpX'); must((await pill()).includes('নাসিমা'), 'changed on the part sheet: the pill says the same');
    // nobody: as before
    await p.click('#sellCustX'); const n1 = await count(); await p.click('#sellBaki'); await p.waitForSelector('.who-wrap'); must((await T('#whoH')) === 'কার বাকি?' && !!(await p.$('#whoQuick')) && (await count()) === n1, 'nobody chosen: বাকি asks "কার বাকি?" (with the nameless card)');
    await p.evaluate(() => [...document.querySelectorAll('.who-card')].find((b) => b.textContent.includes('করিম')).click()); await saved(); must((await count()) === n1 + 1 && (await pill()) === '+ কাস্টমার', '…saves on the tap, and he does not stay for the next bill'); await calm();
    // a new customer from the picker
    await bill(mode); const n2 = await count(); await p.click('#sellCustBtn'); await p.waitForSelector('#whoNew'); await p.click('#whoNew'); await sleep(200); must(!!(await p.$('#whoNewCam')), 'the small box, with the photo button'); await p.fill('#whoNewName', mode === 'amt' ? 'জামাল' : 'কামাল'); await p.click('#whoNewOk'); await p.waitForFunction(() => !document.querySelector('.who-wrap')); await sleep(200);
    must((await pill()).includes(mode === 'amt' ? 'জামাল' : 'কামাল') && (await total()) === '৳১৫৫' && (await count()) === n2, '+ নতুন কাস্টমার: chosen, the bill is still there, no sale');
    // opened from a customer's own page
    await openKhata(seed.c); await p.click('.kpg-give'); await p.waitForSelector('#sellCustX'); await sleep(450); await p.click(`[data-smode="${mode}"]`); must((await pill()).startsWith('সালমা বেগম'), "opened from her page: she is in the pill"); const d3 = await due(seed.c);
    await bill(mode); await p.click('#sellBaki'); await saved(); await sleep(900); must((await pill()) === `সালমা বেগম বাকি ${tk(d3 + 15500)}`, `after the save she stays, with the new baki ("${await pill()}")`); await calm();
    await bill(mode); await p.click('#sellCash'); must((await saved()) === 'ক্যাশ · সালমার খাতায়' && (await pill()).startsWith('সালমা বেগম') && (await due(seed.c)) === d3 + 15500, '…and ক্যাশ there too'); await calm();
  }

  step('3 · "পরে করব" keeps the customer');
  await openSell('items'); await honey(); await choose('নাসিমা'); await p.click('#holdBill'); await sleep(500);
  await p.evaluate(() => window.__flHeld()); await p.waitForSelector('[data-resume]'); await p.click('[data-resume]'); await p.waitForSelector('#sellCustX'); await sleep(450);
  must((await pill()).startsWith('নাসিমা') && (await total()) === '৳১৫৫', `opened again: "${await pill()}", the bill ৳155`);
  const nd = await due(seed.n); await p.click('#sellCash'); must((await saved()) === 'ক্যাশ · নাসিমার খাতায়' && (await due(seed.n)) === nd && (await pill()) === '+ কাস্টমার', 'saved on her khata; the next bill starts with nobody'); await calm();

  step('4 · the khata line, the page picture, the print, Home and history');
  const st = await F('svc.khataPage', { id: seed.n }).catch(() => null); void st;
  await openKhata(seed.n); const es = (await sales(seed.n)).find((x) => x.paid === 15500);
  const L = await p.evaluate((id) => { const r = document.querySelector(`.kpg-led .lr[data-ke="${id}"]`), c = (k) => r.querySelector(k).innerText.replace(/\s+/g, ' ').trim(); const K = window.__flKhata; return { g: c('.c3'), p: c('.c4'), b: c('.c5'), w: c('.c2'), col: getComputedStyle(r.querySelector('.kq-now')).color, lines: K.pageInfo[0].lines, took: K.took, paid: K.paid, pi: K.pageInfo[0], owes: K.owes }; }, es.id);
  await p.screenshot({ path: path.join(OUT, 'b127-khata.png') });
  must(L.g === '৳১৫৫' && L.p === '৳১৫৫' && L.b === '৳৪৫০' && L.w.endsWith('ক্যাশ · পুরো টাকা দিয়েছেন') && L.col === 'rgb(22, 131, 74)', `${L.g} | ${L.p} | ${L.b} · "${L.w}" (green)`);
  must(L.lines === 2, 'it is one of the 10 lines'); must(L.pi.gave === L.took && L.pi.got === L.paid && L.owes === 45000, `the page totals (${L.pi.gave / 100} / ${L.pi.got / 100}) = the statement's`);
  const pic = await p.evaluate(async (cid) => { const words = []; const o = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (x, ...a) { words.push(String(x)); return o.call(this, x, ...a); }; try { await window.__flDraw.page(cid, 1); } finally { CanvasRenderingContext2D.prototype.fillText = o; } return words; }, seed.n);
  must(['ক্যাশ · পুরো টাকা দিয়েছেন', '৳৪৫০'].every((x) => pic.includes(x)) && pic.filter((x) => x === '৳১৫৫').length >= 2, 'the page picture (sent and printed) says the same');
  await toTab('counter'); await sleep(500); const H = await p.evaluate((id) => { const r = document.querySelector(`#fdList [data-fid="${id}"]`); return { t: r.innerText.replace(/\s+/g, ' '), cash: !!r.querySelector('.k-cash') }; }, es.id);
  must(H.t.includes('নাসিমা') && H.t.includes('৳১৫৫') && H.cash, `Home: "${H.t}", as cash`);
  const hs = (await sales(seed.n)).find((x) => x.id === es.id); must(hs.kind === 'cash' && hs.name === 'নাসিমা', 'history: cash, with her name');

  step('5 · no reminder, no change of the plan');
  const plan = () => p.evaluate(async (id) => { const r = await window.fl.call('svc.reminderPlan'); const x = r.morning.list.find((y) => y.cid === id); return JSON.stringify([x && x.why.map((w) => [w.k, w.days, w.paidEver, w.amount]), r.items.filter((y) => y.cid === id).map((y) => [y.at, y.amount])]); }, seed.g);
  await F('svc.addReminder', { customerId: seed.g, at: Date.now() + 3 * DAY, amount: 10000 }); const p0 = await plan(); must(/long/.test(p0) && /10000/.test(p0), `before: ${p0}`);
  await F('svc.createSale', { customerId: seed.g, amount: 50000, paid: 50000, method: 'cash' }); const p1 = await plan(); const gc = await F('svc.getCustomer', { id: seed.g });
  must(p0 === p1 && gc.promise && gc.promise.amount === 10000, 'a ৳500 cash sale on his khata: the promise of ৳100, "অনেকদিন দেয়নি" and the reminder are as they were');
  await F('svc.createSale', { customerId: seed.g, amount: 50000, paid: 20000, method: 'cash' }); must((await plan()) !== p0, 'a part payment still counts as money, as before');
  must(await p.evaluate(() => !document.querySelector('.feel-ov.paidoff')), 'no "বাকি শোধ!" card');

  step('6 · an old sale being edited: the name is there, it cannot be changed');
  const old = (await sales(seed.c)).find((x) => !x.voided); await toTab('counter'); await p.evaluate(async (id) => { const d = await window.fl.call('svc.getEntry', { id }); window.__flEditSale(d); }, old.id); await p.waitForSelector('#dlgForm.editing'); await sleep(400);
  must((await pill()).startsWith('সালমা বেগম') && !(await p.$('#sellCustX')) && !(await p.$('#sellCustBtn')), `"${await pill()}", no ✕, no button`); await drop();

  step('7 · layout: both ways, nobody / a short name / a long one with a big baki');
  for (const [ts, w, h, lang, th] of [['m', 360, 780, 'bn', 'light'], ['m', 360, 780, 'bn', 'dark'], ['m', 360, 640, 'bn', 'light'], ['l', 360, 780, 'bn', 'light'], ['l', 360, 640, 'bn', 'dark'], ['m', 320, 640, 'en', 'light'], ['l', 320, 640, 'en', 'dark'], ['l', 320, 640, 'bn', 'light']]) {
    const tag = `${lang} ${w}×${h} ${th}${ts === 'l' ? ' large' : ''}`, fn = `${lang}-${th}-${w}-${h}-${ts}`;
    await drop(); await setTS(ts, w, h, lang, th); let bad = []; const seen = [];
    for (const who of ['', 'c', 'g', 'a']) for (const m of ['amt', 'items']) {
      await openSell(m); if (m === 'amt') await amtKeys(['1', '2', '5', '0']); else await p.evaluate(() => { const b = document.querySelector('#pickArea button'); if (b) b.click(); });
      if (who) { await p.click('#sellCustBtn'); await p.waitForSelector('.ckw'); await sleep(200); if (who === 'c' && m === 'amt') { await p.screenshot({ path: path.join(OUT, `b127-t-${fn}-pick.png`) });
        bad = bad.concat(await p.evaluate(() => [...document.querySelectorAll('.ckw button, .ckw b, .ckw small, .ckw h3, .ckw input')].filter((e) => e.offsetHeight && !e.closest('.hidden, .who-new-box')).flatMap((e) => { const r = e.getBoundingClientRect(), o = []; if (r.left < -1 || r.right > innerWidth + 1) o.push('picker off ' + e.innerText); if (e.tagName !== 'B' && e.scrollWidth > e.clientWidth + 2 && e.tagName !== 'INPUT' && e.tagName !== 'BUTTON') o.push('picker cut ' + e.innerText); if (e.tagName === 'BUTTON' && r.height < 43.5) o.push('picker small ' + e.innerText); return o; }))); }
        await p.evaluate((id) => document.querySelector(`.ckw-row[data-wid="${id}"]`).click(), seed[who]); }
      await sleep(260); await p.screenshot({ path: path.join(OUT, `b127-t-${fn}-${m}-${who || '0'}.png`) });
      const r = await p.evaluate((mm) => { const q = (s) => { const e = document.querySelector(s); return e && e.offsetHeight ? e.getBoundingClientRect() : null; }; const o = [], hd = q('#dlg .sheet-head'), x2 = q('#dlg .sheet-head .sh-x'), pl = q('#sellCust > *'), x1 = q('#sellCustX'), h2 = document.querySelector('#dlg .sheet-head h2');
        if (!x2 || x2.right > innerWidth + 0.5 || x2.width < 43.5) o.push('the sheet ✕'); if (pl.right > x2.left - 7.5) o.push('the pill touches ✕'); if (h2.offsetWidth && (h2.scrollWidth > h2.clientWidth + 1 || h2.getBoundingClientRect().right > pl.left)) o.push('the title is cut'); if (pl.left < 0 || pl.height < 43.5) o.push('the pill ' + Math.round(pl.left) + ' h' + Math.round(pl.height));
        if (x1) { const g = document.querySelector('#sellCustX svg').getBoundingClientRect(); if (x2.left - x1.right < 8) o.push('✕ to ✕ ' + (x2.left - x1.right).toFixed(1)); if (x1.width < 39.5 || x1.height < 39.5) o.push('small ✕'); if (x1.right > pl.right + 0.5 || g.width < 10) o.push('✕ cut'); const s = document.querySelector('.ckp-m small'), n = document.querySelector('.ckp-m b'); if (s.scrollWidth > s.clientWidth + 1 || s.getBoundingClientRect().right > x1.left + 0.5) o.push('the baki is cut'); if (n.clientWidth < 38) o.push('no name ' + n.clientWidth); }
        for (const s of ['#sellCash', '#sellBaki', '#sellPart', '#sTotal'].concat(mm === 'items' ? ['#holdBill'] : ['[data-ak="0"]', '[data-ak="C"]'])) { const e = q(s); if (!e || e.top < 0 || e.bottom > innerHeight + 1 || e.left < 0 || e.right > innerWidth + 1) o.push('off ' + s); }
        if (mm === 'amt') { const k = q('.amt-keys'), d = q('.sell-dock'); if (k.bottom > d.top + 1) o.push('the keypad is under the dock ' + Math.round(k.bottom - d.top)); }
        for (const s of ['#sellCash', '#sellBaki', '#sellPart']) { const e = document.querySelector(s + ' small'); if (e && e.offsetHeight && (e.scrollWidth > e.clientWidth + 1 || e.getClientRects().length > 1 || (e.classList.contains('one') && e.offsetHeight > 26))) o.push('text cut ' + s + ' ' + e.textContent); }
        return { o, t: h2.offsetWidth > 0, tx: document.querySelector('#sellCash small').textContent }; }, m);
      bad = bad.concat(r.o.map((x) => `${m}/${who || '0'}: ${x}`)); if (m === 'amt') seen.push(`${who || '0'}:${r.t ? 'title' : '—'}·${r.tx}`);
    }
    if (bad.length) { console.log('    ✗ ' + tag + ':', [...new Set(bad)].join(' | ')); global.__bad = (global.__bad || 0) + 1; } else ok(`${tag}  (${seen.join('  ')})`);
  }
  must(!global.__bad, 'every layout is whole');
  if (errs.length) throw new Error("FAILED: console errors: " + errs.slice(0, 4).join(" | "));
  console.log("\nb127 PASSED");
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error("page errors:", global.__errs.slice(0, 5)); process.exit(1); });
