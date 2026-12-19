#!/usr/bin/env node
/*
 * b120 — animation & graphics: no drawn faces, empty-screen drawings, the sale / payment / paid-off moments, the Home 7-day chart, কম নড়াচড়া and কাঁপুনি.
 *   node test/b120.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-120-'));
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
    try { await f('local.set', { confirmAfterSave: false, speakAloud: false }); } catch (e) { /* */ }
  });
  await p.waitForTimeout(2500); await p.goto('file://' + APP);
  await unlock();

  const sleep = (ms) => p.waitForTimeout(ms);
  const setTS = async (ts, w, h, lang, theme) => { await p.setViewportSize({ width: w, height: h }); await p.evaluate(async ([a, l, th]) => { await window.fl.call('local.set', { textSize: a, lang: l, theme: th }); }, [ts, lang, theme]); await sleep(900); };
  const DAY = 86400000;
  const d0 = new Date(); d0.setHours(0, 0, 0, 0); const TODAY = d0.getTime();
  const bd = (n) => String(n).replace(/[0-9]/g, (c) => '০১২৩৪৫৬৭৮৯'[c]);
  const tk = (paisa) => '৳' + bd(Math.round(paisa / 100).toLocaleString('en-IN'));
  const sellAt = (ts, a) => p.evaluate(async ([t0, x]) => { const real = Date.now; Date.now = () => t0; try { return await window.fl.call('svc.createSale', x); } finally { Date.now = real; } }, [ts, a]);
  const closeDlg = () => p.evaluate(() => { document.querySelectorAll('.feel-ov').forEach((x) => x.remove()); const d = document.querySelector('#dlg'); if (d.open) { d._beforeClose = null; d.classList.remove('closing'); d.close(); } });
  const micOver = (root) => p.evaluate((r) => {
    const mic = document.querySelector('.vnfab:not(.hidden) .vnf-b'); if (!mic) return [];
    const m = mic.getBoundingClientRect(), out = [];
    for (const e of document.querySelectorAll(r + ' button, ' + r + ' .es-t, ' + r + ' b')) { const q = e.getBoundingClientRect(); if (q.width && q.height && getComputedStyle(e).visibility !== 'hidden' && !(q.right <= m.left || q.left >= m.right || q.bottom <= m.top || q.top >= m.bottom)) out.push(e.id || e.className || e.textContent.trim().slice(0, 16)); }
    return out;
  }, root);

  step('D · a new shop (one day of sales): "চার্ট দেখাবে ২ দিনের বিক্রির পর"');
  await toTab('counter'); await p.waitForSelector('#tsWeek .wk-need, #tsWeek svg', { timeout: 8000 });
  must((await p.textContent('#tsWeek')).trim() === 'চার্ট দেখাবে ২ দিনের বিক্রির পর', 'one grey line instead of the chart');

  step('B · empty-screen drawings: খাতা, পণ্য, সাপ্লায়ার, a search with no results (light and dark)');
  const es = (sel) => p.evaluate((q) => { const e = document.querySelector(q); if (!e) return null; return { art: e.dataset.es, svg: e.querySelector('.es-art svg') ? e.querySelector('.es-art svg').getBoundingClientRect().width : 0, t: (e.querySelector('.es-t') || {}).textContent, p: (e.querySelector('.es-p') || {}).textContent || '', btn: (e.querySelector('.es-btn') || {}).textContent || '', link: (e.querySelector('.es-link') || {}).textContent || '' }; }, sel);
  for (const theme of ['light', 'dark']) {
    await setTS('m', 360, 780, 'bn', theme);
    await toTab('khata'); await p.waitForSelector('#v-khata .empty[data-es]', { timeout: 8000 });
    let E = await es('#v-khata .empty[data-es]');
    must(E.art === 'khata' && E.svg === 150 && E.t === 'খাতা এখনো খালি' && E.p === 'প্রথম কাস্টমারের নাম লিখুন — কাগজের খাতার মতোই পাতা নম্বর পাবে।' && E.btn === '+ প্রথম কাস্টমার যোগ করুন' && E.link === 'অন্য অ্যাপ থেকে খাতা আনুন ›', `${theme} · খাতা: "${E.t}", "${E.btn}", "${E.link}"`);
    let mo = await micOver('#v-khata .empty[data-es]');
    must(!mo.length, `${theme} · the mic covers nothing of it` + (mo.length ? ': ' + mo.join(', ') : ''));
    await p.screenshot({ path: path.join(OUT, `b120-empty-khata-${theme}.png`) });
    await toTab('settings'); await p.click('.snav [data-st=products]'); await p.waitForSelector('#sbody .empty[data-es]', { timeout: 8000 });
    E = await es('#sbody .empty[data-es]');
    must(E.art === 'shelf' && E.t === 'এখনো কোনো পণ্য নেই' && E.btn === '+ পণ্য যোগ করুন', `${theme} · পণ্য: "${E.t}", "${E.btn}"`);
    await p.screenshot({ path: path.join(OUT, `b120-empty-products-${theme}.png`) });
    await p.evaluate(() => history.back()); await sleep(400);
    await p.click('.snav [data-st=suppliers]'); await p.waitForSelector('#sbody .empty[data-es]', { timeout: 8000 });
    E = await es('#sbody .empty[data-es]');
    must(E.art === 'truck' && E.t === 'এখনো কোনো সাপ্লায়ার নেই', `${theme} · সাপ্লায়ার: "${E.t}"`);
    await p.screenshot({ path: path.join(OUT, `b120-empty-suppliers-${theme}.png`) });
    await p.evaluate(() => history.back()); await sleep(400);
  }
  await setTS('m', 360, 780, 'bn', 'light');
  // the button opens "add a customer"
  await toTab('khata'); await p.waitForSelector('#v-khata .es-btn');
  await p.click('#v-khata .es-btn'); await p.waitForSelector('#dlg[open]', { timeout: 5000 });
  must(true, '"+ প্রথম কাস্টমার যোগ করুন" opens the new customer form');
  await closeDlg();
  // a few customers; a search that finds nothing
  await p.evaluate(async () => { const f = window.fl.call; for (const [n, ph] of [['সালমা বেগম', '01711223344'], ['রফিক', '01811000000']]) await f('svc.createCustomer', { name: n, phone: ph }); });
  await toTab('counter'); await toTab('khata'); await sleep(800);
  const khq = await p.$('#khSearch');
  must(!!khq, 'the khata search box');
  await khq.fill('zzzxq'); await sleep(900);
  const ES = await es('#v-khata .empty[data-es="search"]');
  must(ES && ES.t === 'কিছু পাওয়া যায়নি' && ES.p === 'বানান বদলে বা পাতা নম্বর দিয়ে খুঁজুন', `no results: "${ES && ES.t}" · "${ES && ES.p}"`);
  await p.screenshot({ path: path.join(OUT, 'b120-empty-search.png') });
  await khq.fill(''); await sleep(500);

  step('C · ৫ক the sale moment: five sales in a row, as fast as the UI allows');
  await toTab('counter'); await sleep(600);
  const R0 = await p.evaluate(async () => (await window.fl.call('svc.todayNumbers')).sales);
  await p.evaluate(() => { const o = []; window.__feelSeen = o; new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.classList && n.classList.contains('feel-ov')) o.push({ cls: n.className, t: n.innerText.replace(/\s+/g, ' ').trim(), at: performance.now() }); }))).observe(document.body, { childList: true, subtree: true }); });
  await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open] .sell2'); await sleep(500);
  if (!(await p.evaluate(() => document.querySelector('#dlg form').classList.contains('amt-mode')))) { await p.click('[data-smode="amt"]'); await sleep(200); }
  const amts = [120, 45, 300, 75, 210];
  const t0 = Date.now();
  for (const a of amts) { for (const ch of String(a)) await p.click(`#amtPane [data-ak="${ch}"]`); await p.click('#sellCash'); }
  await p.waitForFunction((n) => window.__feelSeen.length >= n, amts.length, { timeout: 8000 });
  const tookMs = Date.now() - t0;
  const R1 = await p.evaluate(async () => (await window.fl.call('svc.todayNumbers')).sales);
  must(R1 - R0 === amts.reduce((x, y) => x + y, 0) * 100, `all 5 saved: +${tk(R1 - R0)} in ${tookMs} ms (no tap waited for a card)`);
  const FS = await p.evaluate(() => window.__feelSeen);
  must(FS.length === 5 && FS.every((x) => /sale/.test(x.cls) && /বিক্রি হলো/.test(x.t) && /ক্যাশ/.test(x.t) && /ফেরত নিন/.test(x.t)), `a ✓ card for each: "${FS[0].t}"`);
  await sleep(1300);
  must(!(await p.$('.feel-ov')), 'each card closed by itself (1.1 s) or at the next tap');
  // the card lets taps through, and closes at a tap
  for (const ch of '50') await p.click(`#amtPane [data-ak="${ch}"]`);
  await p.click('#sellCash'); await p.waitForSelector('.feel-ov.sale');
  const box = await p.evaluate(() => { const c = document.querySelector('.feel-card').getBoundingClientRect(), k = document.querySelector('#sellCash').getBoundingClientRect(); return { cardBottom: c.bottom, keyTop: Math.min(k.top, document.querySelector('#amtPane').getBoundingClientRect().top), pe: getComputedStyle(document.querySelector('.feel-ov')).pointerEvents }; });
  must(box.pe === 'none', 'the card never takes a tap (pointer-events: none): the keys and the sell buttons under it work');
  await p.screenshot({ path: path.join(OUT, 'b120-sale-card.png') });
  const k1 = await p.evaluate(() => { const c = document.querySelector('.feel-card').getBoundingClientRect(); const k = [...document.querySelectorAll('#amtPane [data-ak]')].find((b) => { const r = b.getBoundingClientRect(); return r.top < c.bottom && r.bottom > c.top; }); return k ? k.dataset.ak : null; });
  await p.click(`#amtPane [data-ak="${k1 || '1'}"]`); await sleep(150);
  const shown = await p.evaluate(() => (document.querySelector('#amtPane .amt-big, #amtPane [class*="amt"] b, #amtShow') || {}).textContent || '');
  must(!(await p.$('.feel-ov')), `a tap anywhere closes it — and the tap counts (key "${k1}" under the card went in: ${shown.trim()})`);
  // Home: the total counts up, "+৳…" floats, Bangla digits on every step
  await closeDlg();
  await toTab('counter'); await sleep(900);
  const before = await p.evaluate(() => document.querySelector('.ts-hero b').textContent);
  await p.evaluate(() => window.__fl.S.feelSale = null);
  await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open] .sell2'); await sleep(400);
  for (const ch of '450') await p.click(`#amtPane [data-ak="${ch}"]`);
  await p.click('#sellBaki'); await p.waitForSelector('#dlg .who-card, #whoQ', { timeout: 5000 });
  await p.click('#dlg .who-card:not(.qk)'); await sleep(300);
  await closeDlg();
  const steps = await p.evaluate(() => new Promise((res) => { const seen = []; const t0 = performance.now(); const f = () => { const b = document.querySelector('.ts-hero b'), pl = document.querySelector('.ts-plusp'), bk = document.querySelector('.ts-pill.baki.pulse'); seen.push([Math.round(performance.now() - t0), b ? b.textContent : '', pl ? pl.textContent : '', !!bk]); if (performance.now() - t0 < 1500) requestAnimationFrame(f); else res(seen); }; f(); }));
  const nums = [...new Set(steps.map((x) => x[1]))];
  must(nums.length >= 3 && nums.every((x) => /^৳[০-৯,]+$/.test(x)), `the total counts up from ${before}: ${nums.slice(0, 3).join(' → ')} … ${nums[nums.length - 1]} (Bangla digits on every step)`);
  must(steps.some((x) => x[2] === '+৳৪৫০') && steps.some((x) => x[3]), 'a green "+৳৪৫০" floats up; the red বাকি chip pulses once');
  const after = await p.evaluate(async () => (await window.fl.call('svc.todayNumbers')).sales);
  must(nums[nums.length - 1] === tk(after), `the Home total ends at the right sum (${tk(after)})`);

  step('C · ৫খ/৫গ a payment: due ১,২০০ → pay ৫০০ (count-down to ৭০০) → pay ৭০০ (paid off, once)');
  const cid = await p.evaluate(async () => { const f = window.fl.call; const c = await f('svc.createCustomer', { name: 'সালমা', phone: '01911223344' }); await f('svc.createSale', { customerId: c.id, amount: 120000, paid: 0 }); return c.id; });
  await p.evaluate(() => window.__feelSeen.length = 0);
  await toTab('khata'); await p.waitForFunction((id) => window.__fl.S.byId.has(id), cid, { timeout: 8000 });
  await p.evaluate((id) => window.__fl.rmOpen('cust:' + id), cid); await p.waitForSelector('#kpg .kpg-due b'); await sleep(900);
  await p.evaluate((id) => window.__flPayDlg(id), cid); await p.waitForSelector('#payAmt');
  await p.fill('#payAmt', '500'); await sleep(200); await p.click('#paySave');
  const cd = await p.evaluate(() => new Promise((res) => { const seen = []; const t0 = performance.now(); const f = () => { const b = document.querySelector('#kpg .kpg-due b'), o = document.querySelector('#kpg .pay-old'), bar = document.querySelector('#kpg .pay-bar i'), toast = [...document.querySelectorAll('.toast.pay-ok')].map((x) => x.textContent).join(''), row = document.querySelector('#kpg .row-new'); seen.push([Math.round(performance.now() - t0), b ? b.textContent : '', o ? o.textContent : '', bar ? bar.style.transform : '', toast, !!row]); if (performance.now() - t0 < 1400) requestAnimationFrame(f); else res(seen); }; f(); }));
  const cds = [...new Set(cd.map((x) => x[1]).filter(Boolean))]; cds.push(cd[cd.length - 1][1]);
  must(cds.length >= 4 && cds[cds.length - 1] === '৳৭০০', `the due counts down: ${cds.slice(0, 3).join(' → ')} … ${cds[cds.length - 1]}` + (cds[cds.length - 1] === '৳৭০০' ? '' : ' ' + JSON.stringify(cd.slice(-6).map((x) => x.slice(0, 2)))));
  must(cd.some((x) => x[2] === '৳১,২০০') && cd.some((x) => /scaleX\(0\.58/.test(x[3])), 'the old ৳১,২০০ struck through; the red bar shrinks to 700/1200');
  must(cd.some((x) => /৳৫০০ পেলাম লেখা হলো/.test(x[4]) && /ফেরত নিন/.test(x[4])), 'the green toast "৳৫০০ পেলাম লেখা হলো" with ফেরত নিন');
  must(cd.some((x) => x[5]), 'the new row slides in with a green tint');
  await p.screenshot({ path: path.join(OUT, 'b120-pay.png') });
  await sleep(2200);
  await p.evaluate((id) => window.__flPayDlg(id), cid); await p.waitForSelector('#payAmt');
  await p.fill('#payAmt', '700'); await sleep(200); await p.click('#paySave');
  await p.waitForSelector('.feel-ov.paidoff', { timeout: 5000 });
  const PO = await p.evaluate(() => ({ t: document.querySelector('.feel-ov.paidoff').innerText.replace(/\s+/g, ' '), dots: document.querySelectorAll('.feel-ov.paidoff .fd').length }));
  must(/সালমা-এর বাকি শোধ!/.test(PO.t) && /শেষ ৳৭০০ পাওয়া গেল · খাতা এখন ৳০/.test(PO.t) && PO.dots === 8, `paid off: "${PO.t.slice(0, 60)}" with 8 dots`);
  await p.screenshot({ path: path.join(OUT, 'b120-paidoff.png') });
  await sleep(1900);
  const seenPO = await p.evaluate(() => window.__feelSeen.filter((x) => /paidoff/.test(x.cls)).length);
  must(seenPO === 1 && !(await p.$('.feel-ov')), 'the paid-off card showed exactly once and closed by itself (1.6 s)');
  must(!(await p.evaluate(() => [...document.querySelectorAll('.toast.pay-ok')].some((x) => /৳৭০০/.test(x.textContent)))), '… in place of the payment toast');

  step('D · Home: 7 days of sales and profit');
  await p.evaluate(async () => { const f = window.fl.call; await f('svc.saveProduct', { nameBn: 'চাল', nameEn: 'Rice', price: 8000, cost: 7000, unit: 'kg' }); await f('svc.saveProduct', { nameBn: 'তেল', nameEn: 'Oil', price: 18500, cost: 0, unit: 'L' }); });
  const P = await p.evaluate(async () => { const l = await window.fl.call('svc.listProducts'); return { rice: l.find((x) => x.name_en === 'Rice'), oil: l.find((x) => x.name_en === 'Oil') }; });
  const line = (pr, q) => ({ productId: pr.id, name: pr.name_bn, qty: q, price: pr.price });
  for (const d of [6, 5, 3, 2, 1]) await sellAt(TODAY - d * DAY + 11 * 3600e3, { customerId: 'cash-sale', items: [line(P.rice, d), ...(d === 3 ? [line(P.oil, 1)] : [])], paid: null, method: 'cash' });
  await p.evaluate(() => { window.__fl.S.weekCache = null; window.__fl.S.weekGrown = false; window.__grew = 0; new MutationObserver(() => { if (document.querySelector('#tsWeek svg.wk-grow')) window.__grew++; }).observe(document.body, { childList: true, subtree: true }); });
  await toTab('khata'); await toTab('counter'); await p.waitForSelector('#tsWeek svg', { timeout: 8000 });
  const W = await p.evaluate(async () => {
    const d = new Date(); d.setHours(0, 0, 0, 0); const rep = await window.fl.call('svc.report', { from: d.getTime() - 6 * 86400000, to: d.getTime() + 86400000 });
    const box = document.querySelector('#tsWeek');
    return { top: box.querySelector('.wk-top').innerText.replace(/\s+/g, ' ').trim() + ' ' + box.querySelector('.wk-go').innerText.trim(), billed: rep.totals.billed, profit: rep.totals.profit, bars: (box.querySelector('.wk-b:not(.now)').getAttribute('d').match(/M/g) || []).length + 1, now: box.querySelectorAll('.wk-b.now').length, part: box.querySelector('.wk-d.part') ? (box.querySelector('.wk-d.part').getAttribute('d').match(/M/g) || []).length : 0, dots: box.querySelectorAll('.wk-d').length, labels: [...box.querySelectorAll('.wk-t')].map((x) => x.textContent), grow: window.__grew > 0, leg: box.querySelector('.wk-leg').innerText.replace(/\s+/g, ' ') + ' ' + box.querySelector('.wk-leg').dataset.tap, h: box.querySelector('svg').getBoundingClientRect().height };
  });
  must(W.top.startsWith(`৭ দিনে ${tk(W.billed)} বিক্রি · লাভ ${tk(W.profit)}+`) && /হিসাব ›$/.test(W.top), `"${W.top}" = svc.report's 7 days (partial → "+")`);
  must(W.bars === 7 && W.now === 1 && W.h === 120 && W.labels[6] === 'আজ' && W.part === 2 && W.grow, `7 bars (today amber), 120px, day names ${W.labels.join(' ')}; a hollow amber dot for each day with sales lacking a buying price (${W.part}); the bars grow the first time` + ` ${JSON.stringify({ b: W.bars, n: W.now, h: W.h, part: W.part, g: W.grow })}`);
  must(/বিক্রি/.test(W.leg) && /লাভ/.test(W.leg) && /বার চাপলে সেই দিনের হিসাব/.test(W.leg), 'the legend: বিক্রি / লাভ · "বার চাপলে সেই দিনের হিসাব"');
  await p.screenshot({ path: path.join(OUT, 'b120-home-chart.png') });
  // a tap on the bar of 3 days ago → হিসাব for that one day
  { const r = await p.evaluate(() => { const b = document.querySelector('#tsWeek svg').getBoundingClientRect(); return { x: b.left + (b.width / 7) * 3.5, y: b.top + b.height / 2 }; }); await p.mouse.click(r.x, r.y); }
  await p.waitForSelector('.rp-range.on', { timeout: 5000 }); await sleep(600);
  const one = await p.evaluate(() => ({ h3: document.querySelector('.rep-sales h3').textContent, n: window.__fl.S.rep.to - window.__fl.S.rep.from }));
  must(one.n === DAY && /^মোট বিক্রি · [০-৯]+ /.test(one.h3), `a bar → হিসাব for that one day ("${one.h3}")`);
  await toTab('counter'); await p.waitForSelector('#tsWeek svg');
  must(!(await p.evaluate(() => document.querySelector('#tsWeek svg').classList.contains('wk-grow'))), 'the bars grow only the first time per app open');
  await p.click('#tsWeek [data-wkgo]'); await sleep(700);
  must(await p.evaluate(() => document.querySelector('#v-reports .rep-periods [data-p="7d"]').classList.contains('on')), '"হিসাব ›" opens হিসাব with ৭ দিন');

  step('G · More › দেখতে-শুনতে: কম নড়াচড়া and কাঁপুনি');
  await toTab('settings'); await p.click('.snav [data-st=feel]'); await p.waitForSelector('#feelLess');
  const G = await p.evaluate(() => ({ h: document.querySelector('#sbody h2').textContent, t: document.querySelector('#sbody .feel-set').innerText.replace(/\s+/g, ' '), less: document.querySelector('#feelLess').checked, hap: document.querySelector('#feelHap').checked }));
  must(G.h === 'দেখতে-শুনতে' && /কম নড়াচড়া পুরোনো ফোনে অ্যাপ দ্রুত চলবে।/.test(G.t) && /কাঁপুনি \(ভাইব্রেশন\) বিক্রি বা টাকা পেলে ছোট্ট কাঁপুনি/.test(G.t) && !G.less && G.hap, `"${G.h}": ${G.t}`);
  await p.screenshot({ path: path.join(OUT, 'b120-settings.png') });
  await p.click('#feelLess'); await sleep(400);
  must(await p.evaluate(() => document.documentElement.classList.contains('less-motion')), 'কম নড়াচড়া on → <html class="less-motion">');
  await p.click('#feelLess'); await sleep(300);
  await p.click('#feelHap'); await sleep(300);
  const vib = await p.evaluate(() => { const n = []; navigator.vibrate = (x) => { n.push(x); return true; }; window.__flFeel('sale', { amount: 100, method: 'cash', noCard: true }); return n.length; });
  must(vib === 0, 'কাঁপুনি off → no vibration');
  await p.click('#feelHap'); await sleep(300);
  const vib2 = await p.evaluate(() => { const n = []; navigator.vibrate = (x) => { n.push(x); return true; }; window.__flFeel('sale', { amount: 100, method: 'cash', noCard: true }); return n; });
  must(vib2.length === 1 && vib2[0] === 25, 'on → haptic(25)');
  const local = await p.evaluate(async () => (await window.fl.call('local.get')).ui);
  must(local.lessMotion === 'off' && local.haptics === true, `saved on this phone only: ui ${JSON.stringify(local)}`);
  // auto, with 2 GB RAM
  await p.evaluate(async () => { Object.defineProperty(navigator, 'deviceMemory', { value: 2, configurable: true }); window.__fl.S.app.local = await window.fl.call('local.set', { ui: { lessMotion: 'auto', haptics: true } }); });
  await p.evaluate(() => history.back()); await sleep(300); await p.click('.snav [data-st=feel]'); await p.waitForSelector('#feelLess');
  const G2 = await p.evaluate(() => ({ t: document.querySelector('#sbody .feel-set').innerText.replace(/\s+/g, ' '), on: document.querySelector('#feelLess').checked }));
  must(G2.on && /এই ফোনে নিজে চালু হয়েছে \(২ GB RAM\)।/.test(G2.t), 'auto with 2 GB RAM: on, "এই ফোনে নিজে চালু হয়েছে (২ GB RAM)।"');
  await p.evaluate(async () => { Object.defineProperty(navigator, 'deviceMemory', { value: 8, configurable: true }); window.__fl.S.app.local = await window.fl.call('local.set', { ui: { lessMotion: 'auto', haptics: true } }); document.documentElement.classList.remove('less-motion'); });

  step('D · the chart is hidden for staff');
  await p.evaluate(() => window.fl.call('svc.saveStaff', { name: 'রহিম', role: 'cashier', pin: '5678', active: 1 }));
  await p.goto('file://' + APP);
  await p.waitForFunction(() => /কাউন্টারে কে আছেন/.test(document.body.innerText) || document.querySelector('.pinpad'), null, { timeout: 30000 });
  if (!(await p.$('.pinpad'))) { await p.getByText('রহিম', { exact: true }).first().click(); await p.waitForSelector('.pinpad'); }
  else { await p.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /রহিম/.test(x.textContent)); if (b) b.click(); }); await sleep(400); }
  for (const k of ['5', '6', '7', '8', 'ok']) await p.click(`.pinpad [data-k="${k}"]`);
  await p.waitForSelector('#homeReceive', { timeout: 30000 }); if (await p.$('#tourSkip')) await p.click('#tourSkip');
  await sleep(1500);
  must(!(await p.$('#tsWeek')), 'a cashier sees no chart');
  await p.goto('file://' + APP); await unlock();

  step('Layout tour: Bangla 360 light/dark, English 320, large text — nothing cut or off-screen, the mic over no button or amount');
  const cut = () => p.evaluate(() => {
    const out = [], W = innerWidth;
    for (const root of [document.querySelector('#todaySum'), document.querySelector('#dlg[open]'), document.querySelector('.feel-ov')].filter(Boolean)) for (const e of [root, ...root.querySelectorAll('*')]) {
      const r = e.getBoundingClientRect(); if (!r.width || !r.height || e.closest('.hidden')) continue;
      if (e.tagName !== 'svg' && !e.closest('svg') && (r.right > W + 1 || r.left < -1)) out.push(`${e.className && e.className.baseVal == null ? e.className : e.tagName}: ${Math.round(r.left)}–${Math.round(r.right)}`);
      if (!e.closest('svg') && e.children.length === 0 && e.textContent.trim() && e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).overflow !== 'visible') out.push(`${e.className} cut`);
    }
    const mic = document.querySelector('.vnfab:not(.hidden) .vnf-b');
    if (mic) { const m = mic.getBoundingClientRect(); for (const e of document.querySelectorAll('#todaySum button, #todaySum b, #tsWeek .wk-go')) { const q = e.getBoundingClientRect(); if (q.width && !(q.right <= m.left || q.left >= m.right || q.bottom <= m.top || q.top >= m.bottom)) out.push('mic over ' + (e.className || e.textContent.trim().slice(0, 12))); } }
    return out.slice(0, 6);
  });
  for (const [lang, theme, w, ts] of [['bn', 'light', 360, 'm'], ['bn', 'dark', 360, 'm'], ['en', 'light', 320, 'm'], ['bn', 'light', 360, 'l'], ['en', 'dark', 320, 'l']]) {
    await setTS(ts, w, 780, lang, theme); await toTab('counter'); await p.waitForSelector('#tsWeek svg', { timeout: 8000 }); await sleep(500);
    let bad = await cut();
    await p.screenshot({ path: path.join(OUT, `b120-home-${lang}-${theme}-${w}-${ts}.png`) });
    await p.evaluate(() => window.__flFeel('paidoff', { customer: { name: 'সালমা বেগম' }, amount: 70000 })); await sleep(250);
    bad = bad.concat(await cut());
    await p.screenshot({ path: path.join(OUT, `b120-paidoff-${lang}-${theme}-${w}-${ts}.png`) });
    await p.evaluate(() => document.querySelectorAll('.feel-ov').forEach((x) => x.remove()));
    if (bad.length) throw new Error(`FAILED: ${lang} ${theme} ${w} ${ts}: ${bad.join(' | ')}`);
    ok(`${lang} ${theme} ${w}dp ${ts === 'l' ? 'large text ' : ''}— the Home card and chart, a moment card: nothing cut or off-screen, the mic over nothing`);
  }
  await setTS('m', 360, 780, 'bn', 'light');

  step('the six drawings and the new icons: under 8 KB');
  const kb = require('fs').statSync(require('path').join(__dirname, '..', '..', 'desktop', 'src', 'renderer', 'illus.js')).size;
  const icons = await p.evaluate(() => Object.values(window.FL_ILLUS).reduce((a, s) => a + s.length, 0));
  must(kb < 8192 && icons < 6 * 1024, `illus.js ${kb} bytes (the six drawings ${icons} characters; each under 1 KB)`);
  must(await p.evaluate(() => Object.values(window.FL_ILLUS).every((s) => new Blob([s]).size < 1024)), 'each drawing under 1 KB');
  if (errs.length) throw new Error("FAILED: console errors: " + errs.slice(0, 4).join(" | "));
  console.log("\nb120 PASSED");
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error("page errors:", global.__errs.slice(0, 5)); process.exit(1); });
