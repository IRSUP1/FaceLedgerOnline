#!/usr/bin/env node
/*
 * b130 — a return comes off the profit (হিসাব, Home's chart, the months); an expense is corrected with the owner's PIN;
 * "1 product" / "2 products"; no amount is cut in the four tiles. Made-up data only.
 *   node test/b130.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-130-'));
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
  const T = (q) => p.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, q);
  const J = (x) => JSON.stringify(x);
  await p.evaluate(async () => { await window.fl.call('usage.set', { on: false }).catch(() => {}); const u = document.querySelector('#usageCard'); if (u) u.remove(); });
  const drop = () => p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; if (d.open) d.close(); });
  const exp = (ts, amount, category, note = '', method = 'cash') => at(ts, 'svc.addExpense', { amount: amount * 100, category, note, method });
  const toRep = async (k) => { await drop(); await toTab('reports'); await p.waitForSelector('#v-reports .rep-sales'); await sleep(450); if (k) { await p.click(`#v-reports .rep-periods [data-p="${k}"]`); await p.waitForFunction((x) => document.querySelector(`#v-reports .rep-periods [data-p="${x}"].on`), k); await sleep(400); } };
  const panel = () => p.evaluate(() => { const e = document.querySelector('#repExp'), tx = (x) => (x ? x.innerText.replace(/\s+/g, ' ').trim() : null); return { h: tx(e.querySelector('h3')), add: tx(e.querySelector('#addExp')), tot: tx(e.querySelector('.xp-tot')), rows: [...e.querySelectorAll('.xp-r')].map((r) => tx(r)), none: tx(e.querySelector('.xp-none')), all: tx(e.querySelector('#expAll')), h1: e.querySelector('#expAll') ? e.querySelector('#expAll').offsetHeight : 0, x: !!e.querySelector('[data-delexp], .x') }; });
  const page = () => p.evaluate(() => { const e = document.querySelector('#v-expenses'), tx = (x) => (x ? x.innerText.replace(/\s+/g, ' ').trim() : null); return { on: !e.classList.contains('hidden'), title: document.querySelector('#crumbPage').textContent, per: tx(e.querySelector('.xp-per4 .on')), range: tx(e.querySelector('#xpRange')), cats: [...e.querySelectorAll('[data-xpc]')].map(tx), cat: tx(e.querySelector('[data-xpc].on')), tot: tx(e.querySelector('.xp-tot')), days: [...e.querySelectorAll('.xp-d')].map(tx), rows: [...e.querySelectorAll('.xp-r')].map(tx), none: tx(e.querySelector('.xp-none')), nav: tx(document.querySelector('#nav .on')) }; });
  const num = (s) => Number(String(s).replace(/[০-৯]/g, (c) => '০১২৩৪৫৬৭৮৯'.indexOf(c)).replace(/[^0-9]/g, ''));
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const pinKeys = async (s) => { for (const k of [...s, 'ok']) await p.evaluate((x) => document.querySelector(`.txv-pad [data-k="${x}"]`).click(), k); };

  const N = (o) => Object.assign({}, o), hist = (id) => F('svc.entryDetail', { id });
  const rep = (from, to, lite) => F('svc.report', { from, to, ...(lite ? { lite: true } : {}) });
  const wipe = async () => { for (const x of await F('svc.listExpenses', { from: 0 })) await F('svc.deleteExpense', { id: x.id, pin: '1234' }); };
  const clear = async () => { await p.evaluate(async () => { const h = await window.fl.call('svc.history', { from: 0, to: Date.now() + 60000, limit: 500 }); for (const x of h.rows.filter((y) => y.type === 'sale' && !y.voided)) await window.fl.call('svc.voidEntry', { entryId: x.id, reason: 'test' }); for (const x of (await window.fl.call('svc.history', { from: 0, to: Date.now() + 60000, limit: 500 })).rows.filter((y) => y.type === 'return' && !y.voided)) await window.fl.call('svc.voidEntry', { entryId: x.id, reason: 'test' }); }); };
  const card = () => p.evaluate(() => { const c = document.querySelector('#repProfit'), tx = (x) => (x ? x.innerText.replace(/\s+/g, ' ').trim() : null), r = (k) => { const e = c.querySelector('.rpn.' + k); return e ? [tx(e.querySelector('.rpn-l > small')), tx(e.lastElementChild), e.lastElementChild.className.match(/good|bad|grey/)[0]] : null; }; return { cls: c.className, sp: r('sp'), net: r('net'), ret: tx(c.querySelector('.rpc-ret')), unk: tx(c.querySelector('.rpc-unk')), bar: (c.querySelector('.rpc-bar i') || { style: {} }).style.width || '', go: tx(c.querySelector('#repCost')), sales: tx(document.querySelector('.rep-salesbig')), srs: tx(document.querySelector('.rs-ret')), all: tx(c) }; });
  const fold = async (w) => { await p.evaluate(() => window.scrollTo(0, 0)); await sleep(350); const r = await p.evaluate(() => { const n = document.querySelector('#repProfit .rpn.net').getBoundingClientRect(), nv = document.querySelector('#nav').getBoundingClientRect(), m = document.querySelector('#vnfBtn'), mr = m && m.getBoundingClientRect(); return { h: innerHeight, w: innerWidth, b: Math.round(n.bottom), nav: Math.round(nv.top), mic: mr && mr.width ? Math.round(mr.top) : 9999 }; }); must(r.w === 360 && r.h === 780 && r.b <= r.nav && r.b <= r.mic, `first screen, ${w}: আসল লাভ ends at ${r.b}px (mic ${r.mic}, nav ${r.nav})`); };
  const shot = (n) => p.screenshot({ path: path.join(OUT, `b130-${n}.png`) });
  const mkP = (o) => p.evaluate(async (x) => { await window.fl.call('svc.saveProduct', { unit: 'pcs', ...x }); return (await window.fl.call('svc.listProducts')).find((y) => y.name_en === x.nameEn); }, o);
  const line = (pr, qty) => ({ productId: pr.id, name: pr.name_bn, qty, price: pr.price }), sell = (ts, items, x = {}) => at(ts, 'svc.createSale', { customerId: 'cash-sale', items, paid: null, method: 'cash', ...x });
  const back = (ts, saleId, lines, refund = true) => at(ts, 'svc.returnItems', { saleId, lines, refund });
  const days = () => p.evaluate(() => [...document.querySelectorAll('#repDays .rpd')].map((b) => [b.querySelector('.rpd-d').innerText.trim(), b.querySelector('.rpd-v').innerText.trim(), /bad/.test(b.querySelector('.rpd-v').className)]));

  step('A1 · a sale, then its return through the app: the card, "মোট বিক্রি", the months follow at once');
  await clear(); await wipe();
  const soap = await mkP({ nameBn: 'সাবান', nameEn: 'Soap', price: 40000, cost: 30000 }), salt = await mkP({ nameBn: 'লবণ', nameEn: 'Salt', price: 5000, cost: 0 });
  const s1 = await sell(TODAY + 60e3, [line(soap, 1)]); await toTab('counter'); await toRep('today'); let C = await card(); must(C.sp[1] === '৳১০০' && !C.ret && !C.srs, `1 sold at ৳400 (cost ৳300): ${C.sp[1]}, no return line`);
  // the return from the entry's own sheet
  await toTab('counter'); await p.waitForFunction(() => document.querySelector('.wk-top, .wk-need')); await p.evaluate((id) => document.querySelector(`#fdList [data-fid="${id}"]`).click(), s1.id || s1.entryId); await sleep(700);
  must(!!(await p.$('#edReturn, #txfRet')), 'the entry has "ফেরত"'); await p.evaluate(() => document.querySelector('#edReturn, #txfRet').click()); await p.waitForSelector('#dlg .rt-row'); await sleep(250); await p.click('#dlg .rt-row [data-d="1"]'); await p.click('#dlg button.primary'); await p.waitForFunction(() => !document.querySelector('#dlg .rt-row')); await sleep(500);
  await drop(); await p.evaluate(() => { const w = document.querySelector('.txf-wrap'); if (w && w.__close) w.__close(); });
  await toRep('today'); C = await card(); await shot('card'); await fold('with a return');
  must(C.sp[1] === '৳০' && C.ret === 'ফেরতের জন্য −৳১০০ বাদ দেওয়া হয়েছে' && C.net[1] === '৳০' && C.sales.startsWith('৳৪০০') && C.srs === 'ফেরত ৳৪০০' && /st-d/.test(C.cls), `returned: ${C.sp[1]}; "${C.ret}"; "${C.sales}", "${C.srs}"`);
  const rv = (await hist(s1.id || s1.entryId)).returns.find((x) => !x.voided); await F('svc.voidEntry', { entryId: rv.id, reason: 'ভুল' }); await sleep(900); C = await card(); must(C.sp[1] === '৳১০০' && !C.ret && !C.srs, `the return cancelled: ${C.sp[1]} again, on the open page`);

  step('A2 · other days: yesterday\'s and last month\'s sales, a day with only a return');
  await clear(); const y1 = await sell(TODAY - DAY + 36e5, [line(soap, 1)]); await sell(TODAY - 2 * DAY + 36e5, [line(soap, 2)]); await back(TODAY + 120e3, y1.id || y1.entryId, [{ line: 0, qty: 1 }]);
  await toTab('counter'); await toRep('yesterday'); C = await card(); must(C.sp[1] === '৳১০০' && !C.ret, `yesterday stays ${C.sp[1]}`);
  await toRep('today'); C = await card(); await shot('only-return'); must(/st-n/.test(C.cls) && C.sp[1] === '−৳১০০' && C.sp[2] === 'bad' && C.sp[0] === 'বিক্রি নেই' && C.net[1] === '−৳১০০', `today, no sales: ${C.sp.join(' · ')}, "${C.ret}"`); await fold('only a return');
  await toRep('7d'); C = await card(); const dl = await days(); await p.evaluate(() => document.querySelector('#repDays').scrollIntoView({ block: 'center' })); await sleep(250); await shot('days');
  must(C.sp[1] === '৳২০০' && dl.length === 3 && dl[0][1] === '−৳১০০' && dl[0][2] && dl[1][1] === '৳১০০' && dl[2][1] === '৳২০০', `7 days: ${C.sp[1]}; the days: ${dl.map((x) => x.slice(0, 2).join(' ')).join(' | ')}`);
  const wk = async () => { await p.evaluate(() => { window.__fl.S.weekCache = null; }); await toTab('khata'); await toTab('counter'); await p.waitForFunction(() => document.querySelector('.wk-top, .wk-need'), null, { timeout: 12000 }); await sleep(900); return p.evaluate(() => ({ top: (document.querySelector('.wk-top') || {}).innerText, rets: [...document.querySelectorAll('.wk-ret')].map((x) => [x.textContent, getComputedStyle(x).fill]), loss: !!document.querySelector('.wk-loss') })); };
  let W = await wk(); await p.evaluate(() => document.querySelector('#tsWeek').scrollIntoView({ block: 'center' })); await sleep(300); await shot('week'); must(W.rets.length === 1 && W.rets[0][0] === '−৳১০০' && W.rets[0][1] === 'rgb(201, 52, 43)' && W.loss && /বিক্রির লাভ ৳২০০/.test(W.top), `the Home chart: "${W.top.replace(/\s+/g, ' ')}", today ${W.rets[0]}`);
  // a return / a cancelled return by the app itself: the chart is read again
  const y2 = await sell(TODAY - 3 * DAY, [line(soap, 1)]); W = await wk(); const wt = () => p.evaluate(() => document.querySelector('.wk-p').textContent); must((await wt()) === '৳৩০০', 'one more sold 3 days ago: ৳৩০০');
  const openE = async (id) => { await toRep('month'); await p.evaluate(() => document.querySelector('#goHist').click()); await p.waitForSelector('#hvList [data-he]'); await sleep(400); await p.evaluate((x) => document.querySelector(`#hvList [data-he="${x}"]`).click(), id); await sleep(700); };
  await openE(y2.id || y2.entryId); await p.evaluate(() => document.querySelector('#edReturn, #txfRet').click()); await p.waitForSelector('#dlg .rt-row'); await p.click('#dlg .rt-row [data-d="1"]'); await p.click('#dlg button.primary'); await sleep(700); await drop(); await p.evaluate(() => { const w = document.querySelector('.txf-wrap'); if (w && w.__close) w.__close(); }); await toTab('counter');
  await p.waitForFunction(() => document.querySelector('.wk-p') && document.querySelector('.wk-p').textContent === '৳২০০', null, { timeout: 9000 }); ok('a return saved in the app: the chart says ৳২০০ by itself');
  const rv2 = (await hist(y2.id || y2.entryId)).returns.find((x) => !x.voided); await openE(rv2.id); await p.click('#edDel'); await sleep(600); await p.click('#txdYes'); await p.waitForSelector('.txv-pad'); await sleep(300); await pinKeys('1234'); await sleep(900); await drop(); await toTab('counter');
  await p.waitForFunction(() => document.querySelector('.wk-p') && document.querySelector('.wk-p').textContent === '৳৩০০', null, { timeout: 9000 }); ok('…and taken back in the app (PIN): ৳৩০০ again');
  // last month's sale, back this month
  await clear(); const mo = (i) => { const d = new Date(); return [new Date(d.getFullYear(), d.getMonth() - i, 1).getTime(), new Date(d.getFullYear(), d.getMonth() - i + 1, 1).getTime()]; }, m0 = mo(0), m1 = mo(1), m2 = mo(2);
  const lm = await sell(m1[0] + 5 * DAY, [line(soap, 2)]); await sell(m2[0] + 5 * DAY, [line(soap, 1)]); const b0 = J((await rep(...m1)).totals); await back(TODAY + 130e3, lm.id || lm.entryId, [{ line: 0, qty: 1 }]);
  must(J((await rep(...m1)).totals) === b0, 'last month unchanged'); await toTab('counter'); await toRep('month'); await p.waitForFunction(() => document.querySelectorAll('#repMon [data-rpm]').length === 3 && !document.querySelector('.rm-w'), null, { timeout: 15000 });
  const mt = await p.evaluate(() => [...document.querySelectorAll('#repMon [data-rpm]')].map((b) => [...b.children].map((x) => x.innerText.trim()))); await shot('months'); must(mt[0][1] === '−৳১০০' && mt[1][1] === '৳২০০' && mt[2][1] === '৳১০০' /* b136: ৳ on every amount */, `the months: ${mt.map((x) => x.slice(0, 2).join(' ')).join(' | ')}`);

  step('A3 · no buying price, an amount, a return with no items; print and share');
  await clear(); const a1 = await sell(TODAY + 140e3, [line(salt, 4)]); await sell(TODAY + 145e3, [line(soap, 1)]); await toTab('counter'); await toRep('today'); C = await card(); must(C.sp[1] === '৳১০০+' && C.sp[0] === '৳৪০০ বিক্রির হিসাব আছে, ৳২০০-এর কেনা দাম নেই', `${C.sp.slice(0, 2).join(' ')}`);
  await back(TODAY + 150e3, a1.id || a1.entryId, [{ line: 0, qty: 2 }]); await toTab('counter'); await toRep('today'); C = await card(); must(C.sp[1] === '৳১০০+' && !C.ret && C.sp[0] === '৳৪০০ বিক্রির হিসাব আছে, ৳১০০-এর কেনা দাম নেই' && C.bar === '80%' && C.srs === 'ফেরত ৳১০০', `half of it back: ${C.sp[0]}; the bar ${C.bar}`);
  await back(TODAY + 155e3, a1.id || a1.entryId, [{ line: 0, qty: 2 }]); await toTab('counter'); await toRep('today'); C = await card(); must(/st-d/.test(C.cls) && C.sp[1] === '৳১০০' && !C.go, 'all of it back: nothing is missing a price any more');
  await clear(); const a2 = await sell(TODAY + 156e3, [line(salt, 1)]); await back(TODAY + 157e3, a2.id || a2.entryId, [{ line: 0, qty: 1 }]); await toTab('counter'); await toRep('today'); C = await card(); must(C.sp[1] === '৳০' && C.net[1] === '৳০', `only that sold, and back: ${C.sp[1]}, not "জানা নেই"`);
  const cu = await F('svc.createCustomer', { name: 'রফিক' }); await F('svc.createSale', { customerId: cu.id, items: [line(soap, 1)], paid: 0 }); await F('svc.createReturn', { customerId: cu.id, amount: 39000, refunded: 0 }); await toTab('counter'); await toRep('today'); C = await card(); await shot('unknown'); must(C.unk === '৳৩৯০ ফেরতের পণ্য জানা নেই, লাভ থেকে বাদ যায়নি' && C.sp[1] === '৳১০০', `"${C.unk}"; the profit stays ${C.sp[1]}`); await fold('the amber line');
  const cs = await sell(TODAY + 160e3, [line(soap, 2)]); await back(TODAY + 161e3, cs.id || cs.entryId, [{ line: 0, qty: 1 }]); await toTab('counter'); await toRep('today'); C = await card(); must(C.sp[1] === '৳২০০' && C.ret && C.unk, 'both lines together'); await shot('both'); await fold('both lines');
  await sell(TODAY + 162e3, [line(salt, 4)]); await exp(TODAY + 163e3, 10, 'Tea/Snacks'); await toTab('counter'); await toRep('today'); C = await card(); must(/st-c/.test(C.cls) && C.ret && C.unk, 'some prices missing, a return, and the amber line'); await shot('worst'); await fold('everything at once'); await wipe();
  const ps = await p.evaluate(async () => { const out = {}, o = window.fl.call; window.fl.call = async (n, a) => { if (n === 'print.html') { out.print = a.html; return true; } return o.call(window.fl, n, a); }; Object.defineProperty(navigator, 'share', { value: async (x) => { out.share = x.text; }, configurable: true }); await window.__fl.S.rep.menu[0].run(); await window.__fl.S.rep.menu[1].run(); window.fl.call = o; return out; }); must(ps.share.includes('বিক্রির লাভ: ৳২০০') && ps.print.includes('৳২০০'), 'share and print say the same');
  await F('svc.saveProduct', { ...N(soap), nameBn: 'সাবান', nameEn: 'Soap', id: soap.id, price: 40000, cost: 30000, unit: 'pcs' }); await clear();

  step('B1 · "খরচ বদলান": the details, the form filled in');
  await setTS('m', 360, 780, 'bn', 'light'); await wipe();
  await exp(TODAY + 60e3 + 1234, 500, 'Rent', 'দোকান'); await exp(TODAY + 70e3, 90, 'গাড়ি মেরামত', '', 'nagad'); await exp(TODAY + 80e3, 30, 'tea'); const all = () => F('svc.listExpenses', { from: 0 }), one = async (a) => (await all()).find((x) => x.amount === a * 100);
  await toTab('counter'); await toRep('today'); await p.click('#expAll'); await p.waitForSelector('#xpList .xp-r'); await sleep(300);
  const openX = async (re) => { await p.evaluate((x) => [...document.querySelectorAll('#xpList .xp-r')].find((b) => b.innerText.replace(/\s+/g, ' ').includes(x)).click(), re); await p.waitForSelector('.xd #xpEdit'); await sleep(350); }, edit = async () => { await p.click('#xpEdit'); await p.waitForSelector('#dlg .xf [name=d]'); await sleep(400); };
  const fm = () => p.evaluate(() => { const f = document.querySelector('#dlg form'), tx = (x) => x.innerText.replace(/\s+/g, ' ').trim(); return { h: tx(f.querySelector('h2')), amount: f.amount.value, cat: tx(f.querySelector('.xf-cats .on')), own: f.querySelector('.xf-own').classList.contains('hidden') ? null : f.category.value, m: f.method.value, note: f.note.value, d: f.d.value, t: f.h.value, max: f.d.max, off: f.querySelector('.xf-go').disabled, err: tx(f.querySelector('.err')), foc: document.activeElement.name || '' }; });
  const iso = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  await openX('৳৫০০'); await shot('detail'); const bt = await p.evaluate(() => { const a = document.querySelector('#xpEdit').getBoundingClientRect(), b = document.querySelector('#xpDel').getBoundingClientRect(); return [document.querySelector('#xpEdit').innerText.trim(), document.querySelector('#xpDel').innerText.trim(), a.bottom <= b.top, a.height]; }); must(bt[0] === 'বদলান (পিন লাগবে)' && bt[1] === 'মুছুন (পিন লাগবে)' && bt[2] && bt[3] >= 48, `"${bt[0]}" above "${bt[1]}"`);
  await edit(); let E1 = await fm(); await shot('edit'); must(E1.h === 'খরচ বদলান' && E1.amount === '৫০০' && E1.cat === 'দোকান ভাড়া' && E1.own === null && E1.m === 'cash' && E1.note === 'দোকান' && E1.d === iso(TODAY) && E1.t === '00:01' && E1.max === iso(TODAY) && E1.off && !E1.err && E1.foc !== 'amount', `filled in: ${await T('#xfWhen')} · ${E1.amount} · ${E1.cat} · ${E1.note} · ${E1.d} ${E1.t}; "সেভ করুন" is off`);
  await p.fill('#dlg [name=amount]', '৬০০'); must(!(await fm()).off, 'on after a change'); await p.fill('#dlg [name=amount]', '500'); must((await fm()).off, 'off again when it is changed back'); await p.click('#dlg [data-xc="Rent"]'); must((await fm()).off, 'the same category tapped: still off');
  await p.fill('#dlg [name=d]', iso(TODAY + DAY)); let E2 = await fm(); must(E2.off && E2.err === 'সামনের তারিখ বা সময় দেওয়া যাবে না', `tomorrow: "${E2.err}", off`); await p.fill('#dlg [name=d]', iso(TODAY)); await drop();
  await openX('গাড়ি মেরামত'); await edit(); E1 = await fm(); await shot('edit-own'); must(E1.own === 'গাড়ি মেরামত' && E1.cat === '+ অন্য খাত' && E1.m === 'nagad' && E1.off, `a typed category in its box: "${E1.own}", ${E1.m}`); await drop();
  await openX('৳৩০'); await edit(); E1 = await fm(); must(E1.cat === 'চা-নাশতা' && E1.off, `an old "tea": "${E1.cat}"`); await drop();

  step('B2 · the PIN: cancelled, wrong, right; everything follows');
  await openX('৳৫০০'); await edit(); await p.fill('#dlg [name=amount]', '৮০০'); await p.click('#dlg [data-xc="Salary"]'); await p.fill('#dlg [name=note]', 'রাসেল'); await p.click('#dlg [data-m="bkash"]'); await p.fill('#dlg [name=d]', iso(TODAY - DAY)); await p.fill('#dlg [name=h]', '15:30');
  await p.click('#dlg .xf-go'); await p.waitForSelector('.txv-pad'); await sleep(350); await shot('edit-pin'); must((await T('.txv h2')) === 'খরচ বদলান' && (await T('.txv-sub')) === 'বেতন · ৳৮০০', `the PIN: "${await T('.txv h2')}" · "${await T('.txv-sub')}"`);
  await p.click('.txv-cancel'); await p.waitForSelector('#dlg .xf [name=d]'); await sleep(450); E1 = await fm(); must(num(E1.amount) === 800 && E1.cat === 'বেতন' && E1.note === 'রাসেল' && E1.m === 'bkash' && E1.d === iso(TODAY - DAY) && E1.t === '15:30' && !E1.off, 'cancelled: the form again, nothing lost');
  await p.click('#dlg .xf-go'); await p.waitForSelector('.txv-pad'); await sleep(300); await p.evaluate(() => history.back()); await p.waitForSelector('#dlg .xf [name=d]'); await sleep(450); must(num((await fm()).amount) === 800, 'Back on the PIN: the same');
  const bx0 = J(await all()); await p.click('#dlg .xf-go'); await p.waitForSelector('.txv-pad'); await sleep(300); await pinKeys('9999'); await sleep(400); must((await T('#txvErr')).length > 3 && J(await all()) === bx0, 'a wrong PIN changes nothing');
  const id5 = (await one(500)).id, raw0 = (await all()).find((x) => x.id === id5); let r1 = await F('svc.editExpense', { id: id5, amount: 100, category: '', note: '', method: 'cash' }); must(r1.err && r1.code === 'bad_pin' && J(await all()) === bx0, `svc.editExpense called directly: "${r1.err}"`);
  await pinKeys('1234'); await p.waitForFunction(() => !document.querySelector('#dlg').open); const toastT = await p.evaluate(() => [...document.querySelectorAll('.toast, #toast, .toasts > *')].map((x) => x.innerText).join(' ')); await sleep(700); let Pg = await page(); await shot('edited');
  const nw = (await all()).find((x) => x.id === id5); must(nw.amount === 80000 && nw.category === 'Salary' && nw.note === 'রাসেল' && nw.method === 'bkash' && nw.at === TODAY - DAY + 15.5 * 36e5 && nw.staff === raw0.staff, `the right PIN: ${nw.category} ৳800, yesterday 3:30, still by ${nw.staff}; "${toastT}"`); must(/খরচ বদলানো হয়েছে/.test(toastT), 'the toast');
  must(Pg.tot === 'মোট ২টি খরচ ৳১২০' && !Pg.cats.some((x) => /বেতন|ভাড়া/.test(x)), `it left today's list: "${Pg.tot}"`); await p.click('[data-xpp="7d"]'); await sleep(400); Pg = await page(); must(Pg.tot === 'মোট ৩টি খরচ ৳৯২০' && Pg.days.includes('গতকাল ৳৮০০') && Pg.days.includes('আজ ৳১২০') && Pg.cats.includes('বেতন ৳৮০০'), `৭ দিন: ${Pg.days.join(' | ')}; ${Pg.cats.join(' · ')}`);
  await toRep('yesterday'); C = await card(); const ry = await rep(TODAY - DAY, TODAY); must(ry.totals.expensesTotal === 80000 && ry.totals.netProfit === ry.totals.profit - 80000 && ry.cash.expenses === 0 && C.net[1] === '−৳৮০০', `yesterday's আসল লাভ: ${C.net[1]}; the drawer has no expense (bKash)`);
  const lg = JSON.parse((await F('svc.auditLog', { limit: 9 })).find((x) => x.action === 'expense.edit').detail); must(lg.o.amount === 50000 && lg.o.category === 'Rent' && lg.o.method === 'cash' && lg.o.at === raw0.at && lg.n.amount === 80000 && lg.n.at === nw.at && lg.approver === 'করিম', `the log: ${J(lg)}`);
  await p.evaluate(() => { const S = window.__fl.S; S.settingsTab = 'activity'; S.settingsOpen = true; [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'more' || b.dataset.tab === 'settings').click(); }); await sleep(900); const act = await p.evaluate(() => { const e = [...document.querySelectorAll('.act')].find((x) => /খরচ বদলানো/.test(x.innerText)); return e ? e.innerText.replace(/\s+/g, ' ') : ''; }); if (act) must(/৳৫০০ → ৳৮০০/.test(act) && /দোকান ভাড়া → বেতন/.test(act), `the activity log: "${act}"`); else console.log('  (activity page not reached)');
  // only the note; an untouched time keeps its seconds
  await toRep('today'); await p.click('#expAll'); await p.waitForSelector('#xpList .xp-r'); await sleep(300); const t0 = (await one(30)).at; await openX('৳৩০'); await edit(); await p.fill('#dlg [name=note]', 'দুধ চা'); await p.click('#dlg .xf-go'); await p.waitForSelector('.txv-pad'); await sleep(300); await pinKeys('1234'); await p.waitForFunction(() => !document.querySelector('#dlg').open); await sleep(500); const te = await one(30); must(te.note === 'দুধ চা' && te.at === t0 && te.category === 'tea', 'only the note changed: the time and the category as they were');
  // a closed day keeps its saved numbers
  const cd0 = await F('svc.dayCash', {}); await F('svc.closeDay', { counted: cd0.expected }); const cd1 = await F('svc.dayCash', {}); r1 = await F('svc.editExpense', { ...te, amount: 7000, pin: '1234' }); const cd2 = await F('svc.dayCash', {}); must(r1.ok && J(cd1.closed) === J(cd2.closed), 'a closed day keeps its saved numbers'); await F('svc.reopenDay', { day: cd1.day }); await wipe();

  step('C · "1 product" / "2 products"; the four tiles at ৳12,34,56,789');
  await clear(); await sell(TODAY + 200e3, [line(salt, 1), line(soap, 1)]); await setTS('m', 320, 640, 'en', 'light'); await toRep('today'); C = await card(); must(C.go === 'Buying price for 1 product ›', `"${C.go}"`);
  const oil = await mkP({ nameBn: 'তেল', nameEn: 'Oil', price: 9000, cost: 0 }); await sell(TODAY + 201e3, [line(oil, 1)]); await toTab('counter'); await toRep('today'); C = await card(); must(C.go === 'Buying prices for 2 products ›', `"${C.go}"`);
  await setTS('m', 360, 780, 'bn', 'light'); await toRep('today'); C = await card(); must(C.go === '২টি পণ্যের কেনা দাম দিন ›', `Bangla as before: "${C.go}"`);
  await clear(); const big = 12345678900, cb = await F('svc.createCustomer', { name: 'বড় বাকি' });
  await sell(TODAY + 210e3, [], { items: undefined, amount: big }); await at(TODAY + 211e3, 'svc.createSale', { customerId: cb.id, amount: big, paid: 0, overLimit: true }); await at(TODAY + 212e3, 'svc.createSale', { customerId: cb.id, amount: big, paid: 0, overLimit: true }); await at(TODAY + 213e3, 'svc.createPayment', { customerId: cb.id, amount: big, method: 'cash' });
  const tiles = () => p.evaluate(() => [...document.querySelectorAll('.rep-halves .rh-v, .rep-tiles .rt b')] /* b136: the two halves of the Sales card and the two tiles */.map((b) => { const r = b.getBoundingClientRect(), q = b.closest('.rh, .rt').getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(b); const w = g.getBoundingClientRect(); return { t: b.textContent, fs: parseFloat(getComputedStyle(b).fontSize), cut: b.scrollWidth > b.clientWidth + 0.5 || w.right > q.right + 0.5, dots: getComputedStyle(b).textOverflow, lines: g.getClientRects().length }; }));
  for (const [l, w, ts] of [['en', 320, 'm'], ['bn', 360, 'm'], ['en', 320, 'l'], ['bn', 320, 'l']]) { await setTS(ts, w, 700, l, 'light'); await toTab('counter'); await sleep(900); await toRep('today'); const V = await tiles(); await p.evaluate(() => document.querySelector('.rep-tiles').scrollIntoView({ block: 'center' })); await sleep(250); await shot(`tiles-${l}-${w}-${ts}`); must(V.length === 4 && V.every((x) => !x.cut && x.dots !== 'ellipsis' && x.fs >= 13 && !/…/.test(x.t)) && V.some((x) => num(x.t) === 123456789), `${l} ${w}dp ${ts}: ${V.map((x) => `${x.t} (${x.fs}px${x.lines > 1 ? ', 2 lines' : ''})`).join(' · ')}`); }
  // drawn ahead while Home is open, then shown: fitted too; a small amount keeps its size
  await clear(); await setTS('m', 320, 640, 'en', 'light'); await toTab('counter'); await toRep('today'); const V2 = await tiles(); must(V2.filter((x) => num(x.t) < 1e5).every((x) => x.fs === 20), `small amounts stay 20px: ${V2.map((x) => x.t + ' ' + x.fs).join(' · ')}`);
  await setTS('m', 360, 780, 'bn', 'light');

  step('layout: the card with a return, the details with two buttons, the edit form; big amounts');
  await clear(); await wipe(); const lux = await mkP({ nameBn: 'ফ্রিজ', nameEn: 'Fridge', price: 1234567800, cost: 200000000 });
  const lb = await sell(TODAY + 220e3, [line(lux, 1)]); await sell(TODAY + 221e3, [line(lux, 1), line(salt, 3)]); await back(TODAY + 222e3, lb.id || lb.entryId, [{ line: 0, qty: 1 }]); const cq = await F('svc.createCustomer', { name: 'ফেরত' }); await F('svc.createReturn', { customerId: cq.id, amount: 1234567800, refunded: 0 }); await exp(TODAY + 223e3, 12345678, 'গাড়ি মেরামত আর তেল ভরা', 'রাসেল আর জামাল, ডিসেম্বর মাসের পুরো বেতন আর ঈদের বোনাস', 'nagad');
  const yl = await sell(TODAY - 2 * DAY, [line(lux, 1)]); await back(TODAY - DAY + 5e3, yl.id || yl.entryId, [{ line: 0, qty: 1 }]);
  const cut = (root) => p.evaluate((q) => { const out = [], W = innerWidth, R = document.querySelector(q); for (const e of [R, ...R.querySelectorAll('*')]) { const r = e.getBoundingClientRect(); if (!r.width || !r.height || e.closest('svg') || e.closest('.hidden')) continue; if (r.right > W + 1 || r.left < -1) out.push(`${e.tagName}.${e.className}: ${Math.round(r.left)}–${Math.round(r.right)}`); if (e.children.length === 0 && e.textContent.trim() && e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') out.push(`"${e.textContent.slice(0, 20)}" cut`); }
    for (const x of R.querySelectorAll('.rpn')) { const [a, b] = [x.firstElementChild, x.lastElementChild].map((y) => y.getBoundingClientRect()); if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push('overlap ' + x.className); const c = R.getBoundingClientRect(); if (b.right > c.right - 6) out.push('out of the card'); } return [...new Set(out)].slice(0, 6); }, root);
  for (const [lang, theme, w, ts] of [['bn', 'light', 360, 'm'], ['bn', 'dark', 360, 'm'], ['en', 'light', 320, 'm'], ['bn', 'light', 360, 'l']]) {
    const nm = `${lang}-${theme}-${w}-${ts}`, bad = [], ck = async (x, q) => { for (const y of await cut(q)) bad.push(`${x}: ${y}`); };
    await setTS(ts, w, 780, lang, theme); await toTab('counter'); await sleep(900); await p.evaluate(() => document.querySelector('#tsWeek').scrollIntoView({ block: 'center' })); await sleep(200); await shot('t-home-' + nm); { const o = await p.evaluate(() => { const B = document.querySelector('#tsWeek').getBoundingClientRect(); return [...document.querySelectorAll('.wk-ret')].map((x) => { const r = x.getBoundingClientRect(); return [x.textContent, r.left >= B.left - 1 && r.right <= B.right + 1]; }); }); if (o.length !== 1 || !o[0][1]) bad.push('home ' + J(o)); }
    await toRep('today'); await shot('t-card-' + nm); await ck('card', '#repProfit'); await ck('sales', '.rep-sales'); const net = await p.evaluate(() => { const n = document.querySelector('#repProfit .rpn.net .rpn-v').getBoundingClientRect(), m = document.querySelector('#vnfBtn').getBoundingClientRect(), nv = document.querySelector('#nav').getBoundingClientRect(); return [Math.round(n.bottom), Math.round(m.top), Math.round(nv.top), n.left >= m.right || n.bottom <= m.top || n.top >= m.bottom]; }); if (ts === 'm' && w === 360 && net[0] > net[2]) bad.push('আসল লাভ below the fold ' + net); { const pl = await p.evaluate(() => { const n = document.querySelector('#repProfit .rpn.net .rpn-v').getBoundingClientRect(), b = document.querySelector('#nav .sellfab .ni').getBoundingClientRect(); return n.bottom > b.top && n.left < b.right && n.right > b.left; }); if (pl && w === 360 && ts === 'm') bad.push('the + is on আসল লাভ'); } if (!net[3]) bad.push('the mic is on আসল লাভ');
    await toRep('7d'); await p.evaluate(() => document.querySelector('#repDays').scrollIntoView({ block: 'center' })); await sleep(250); await shot('t-days-' + nm); await ck('days', '#repDays');
    await toRep('today'); await p.evaluate(() => document.querySelector('#expAll').click()); await p.waitForSelector('#v-expenses .xp-tot'); await sleep(400); await p.evaluate(() => document.querySelector('#v-expenses [data-xp]').click()); await p.waitForSelector('#xpEdit'); await sleep(500); await shot('t-det-' + nm); await ck('details', '#dlg');
    await p.click('#xpEdit'); await p.waitForSelector('#dlg [name=d]'); await sleep(500); await shot('t-edit-' + nm); await ck('edit', '#dlg'); await p.evaluate(() => document.querySelector('#dlg .xf-go').scrollIntoView({ block: 'end' })); await sleep(200); await shot('t-edit2-' + nm); if (!(await p.evaluate(() => { const r = document.querySelector('#dlg .xf-go').getBoundingClientRect(); return r.bottom <= innerHeight + 1 && r.top >= 0; }))) bad.push('save not reachable'); await drop();
    if (bad.length) global.__bad = (global.__bad || []).concat(nm + ": " + bad.join(" | "));
    if (!bad.length) ok(`${lang} ${theme} ${w}dp${ts === 'l' ? ' large text' : ''}: nothing cut or off-screen, আসল লাভ ends at ${net[0]} (nav ${net[2]}) ${bad.join(' | ')}`);
  }
  await setTS('m', 360, 780, 'bn', 'light');

  must(!global.__bad, "layout " + (global.__bad || []).join(" ## "));
  if (errs.length) throw new Error("FAILED: console errors: " + errs.slice(0, 4).join(" | "));
  console.log("\nb130 PASSED");
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error("page errors:", global.__errs.slice(0, 5)); process.exit(1); });
