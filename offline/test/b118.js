#!/usr/bin/env node
/*
 * b118 — লাভ: the profit card (a–d), "কেনা দাম দিন" (late costs; sales untouched), the guess %, date ranges, by day.
 *   node test/b118.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-118-'));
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
  const sel = (s) => p.$(s);
  const txt = (s) => p.evaluate((x) => { const e = document.querySelector(x); return e ? e.innerText.replace(/\s+/g, ' ').trim() : ''; }, s);
  const toReports = async () => { await toTab('reports'); await p.waitForSelector('#v-reports .rep-sales'); await sleep(300); };
  const chip = async (k) => { await p.click(`#v-reports .rep-periods [data-p="${k}"]`); await p.waitForFunction((x) => { const b = document.querySelector(`#v-reports .rep-periods [data-p="${x}"]`); return b && b.classList.contains('on'); }, k); await sleep(400); };
  /** sells in the page with the clock at ts (the service runs in the page) */
  const sellAt = (ts, a) => p.evaluate(async ([t0, x]) => { const real = Date.now; Date.now = () => t0; try { return await window.fl.call('svc.createSale', x); } finally { Date.now = real; } }, [ts, a]);
  const hashEntries = () => p.evaluate(async () => { const rows = await window.fl.call('svc.history', { from: 0 }); return JSON.stringify(rows.rows.map((r) => [r.id, r.total, r.at, JSON.stringify(r.items || '')])); });
  const card = () => p.evaluate(() => { const c = document.querySelector('#repProfit'); if (!c) return null; return { cls: c.className, t: c.innerText.replace(/\s+/g, ' ').trim(), v: (c.querySelector('.rpc-v') || {}).textContent, vc: (c.querySelector('.rpc-v') || { className: '' }).className, go: (c.querySelector('#repCost') || {}).textContent || '', pbp: !!c.querySelector('#repPbp'), afterTiles: c.previousElementSibling && c.previousElementSibling.classList.contains('rep-sales') && c.nextElementSibling.classList.contains('rep-tiles'), bar: (c.querySelector('.rpc-bar i') || { style: {} }).style.width || '' }; });
  const d0 = new Date(); d0.setHours(0, 0, 0, 0); const TODAY = d0.getTime();

  step('A · the card is always there, between "মোট বিক্রি" and the four tiles (b119)');
  await toReports();
  let C = await card();
  must(C && C.afterTiles, 'one card #repProfit, under "মোট বিক্রি", above the tiles');
  must(/st-b/.test(C.cls) && /amber/.test(C.cls) && C.v === 'জানা নেই' && /৳৬৫ বিক্রির কোনোটারই কেনা দাম দেওয়া নেই/.test(C.t) && /লাভ · আজ/.test(C.t), `b · a sale typed as an amount only: "${C.t}"`);
  must(!(await sel('#repAddCost')), 'the old "add a buying price" link is gone');
  await chip('yesterday');
  const none = await p.evaluate(() => ({ t: document.querySelector('.rep-sales').innerText.replace(/\s+/g, ' ').trim(), on: document.querySelector('.rep-periods .on').textContent.trim() }));
  must(!(await card()) && none.t === 'বিক্রি ৳০ এই সময়ে কোনো বিক্রি নেই।' && none.on === 'গতকাল', `a · no sales yesterday (b136: said in the Sales card): "${none.t}"`);

  step('seed: চাল, তেল with no buying price; ডাল with one; sales over 12 days');
  const P = await p.evaluate(async () => {
    const f = window.fl.call;
    await f('svc.saveProduct', { nameBn: 'চাল', nameEn: 'Rice', price: 8000, cost: 0, unit: 'kg' });
    await f('svc.saveProduct', { nameBn: 'সয়াবিন তেল', nameEn: 'Soybean oil', price: 18500, cost: 0, unit: 'L' });
    await f('svc.saveProduct', { nameBn: 'ডাল', nameEn: 'Lentils', price: 13000, cost: 11000, unit: 'kg' });
    const l = await f('svc.listProducts');
    const by = (n) => l.find((x) => x.name_en === n);
    return { rice: by('Rice'), oil: by('Soybean oil'), dal: by('Lentils') };
  });
  const line = (pr, qty) => ({ productId: pr.id, name: pr.name_bn, qty, price: pr.price });
  for (let d = 11; d >= 1; d--) await sellAt(TODAY - d * DAY + 10 * 3600e3, { customerId: 'cash-sale', items: [line(P.rice, 2), ...(d % 3 ? [] : [line(P.oil, 1)]), ...(d % 2 ? [line(P.dal, 1)] : [])], paid: null, method: 'cash' });
  await sellAt(TODAY + 60e3, { customerId: 'cash-sale', items: [line(P.rice, 5), line(P.dal, 2)], paid: null, method: 'cash' });
  await toReports(); await chip('today');
  C = await card();
  must(/st-c/.test(C.cls) && C.v === '৳৪০+' && /আসল লাভ কমপক্ষে এত, খরচ বাদ দিয়ে ৳৪০\+/.test(C.t), `c · some known: ${C.v} "${C.t.slice(0, 80)}"`);
  must(/৳২৬০ বিক্রির হিসাব আছে, ৳৪৬৫-এর কেনা দাম নেই/.test(C.t) && C.go === '১টি পণ্যের কেনা দাম দিন ›' && C.pbp, `the bar (${C.bar}): "৳২৬০ বিক্রির হিসাব আছে, ৳৪৬৫-এর কেনা দাম নেই"; "${C.go}"; "পণ্যভিত্তিক লাভ ›"`);
  await p.screenshot({ path: path.join(OUT, 'b118-1-card-c.png') });

  step('"পণ্যভিত্তিক লাভ ›" → আরও তথ্য, scrolled to the panel (now at its top)');
  await p.click('#repPbp'); await sleep(900);
  const PB = await p.evaluate(() => { const d = document.querySelector('details.rep-more'), pn = document.querySelector('#repPbpPanel'); const r = pn && pn.getBoundingClientRect(); return { open: d && d.open, vis: r && r.top >= -2 && r.top < innerHeight - 80, first: pn && d && [...d.querySelectorAll('section.panel')].filter((x) => !x.classList.contains('rep-chart'))[0] === pn, part: d && /আংশিক/.test(d.innerText) }; });
  must(PB.open && PB.vis && PB.first, 'opened; the panel in view, first in আরও তথ্য after the sales chart (b136)');
  must(PB.part, '"আংশিক" stays inside the আরও তথ্য tables');

  step('B · "কেনা দাম দিন": rows, the live profit, a price above the selling price, the guess %, the tick');
  await sellAt(TODAY + 120e3, { customerId: 'cash-sale', amount: 20000, paid: 20000, method: 'cash' });
  await toReports(); await chip('7d');
  C = await card();
  must(/লাভ · ৭ দিন/.test(C.t) && /^২টি পণ্যের কেনা দাম দিন ›$/.test(C.go), `৭ দিন: "${C.go}"`);
  const H0 = await hashEntries();
  await p.click('#repCost'); await p.waitForSelector('#dlg[open] .kd-row');
  const S1 = await p.evaluate(() => ({ h: document.querySelector('#dlg h2').textContent, sub: document.querySelector('#dlg .fs-ht p').textContent, rows: [...document.querySelectorAll('#dlg .kd-row')].map((r) => r.querySelector('b').textContent + ' | ' + r.querySelector('small').textContent), amt: (document.querySelector('#dlg .kd-amt') || {}).innerText || '', chips: [...document.querySelectorAll('#dlg [data-gp]')].map((b) => b.textContent + (b.classList.contains('on') ? '*' : '')).join(' '), tick: (document.querySelector('#csApply') || {}).checked, tickT: (document.querySelector('.kd-apply') || {}).textContent || '', save: document.querySelector('#csSave').textContent, mode: document.querySelector('#dlg .kd-in').getAttribute('inputmode') }));
  must(S1.h === 'কেনা দাম দিন' && S1.sub === '৭ দিন বিক্রি হয়েছে, কিন্তু কেনা দাম নেই · বেশি বিক্রি আগে', `"${S1.h}" / "${S1.sub}"`);
  must(S1.rows.length === 2 && /^চাল \| বিক্রি ৳৮০\/কেজি · ৭ দিন ১৭ কেজি$/.test(S1.rows[0]) && /^সয়াবিন তেল \| বিক্রি ৳১৮৫\/লিটার · ৭ দিন ২ লিটার$/.test(S1.rows[1]), 'most sold first: ' + S1.rows.join(' ‖ '));
  must(S1.mode === 'decimal' && S1.save === 'রাখুন ✓', 'a decimal keypad; "রাখুন ✓"');
  must(/শুধু টাকায় লেখা বিক্রি · ৳২৬৫/.test(S1.amt) && /এগুলোতে পণ্য নেই, তাই আন্দাজে লাভ ধরুন/.test(S1.amt) && S1.chips === '৫% ৮% ১০% ১৫% না*', `the typed-amount card; chips ${S1.chips}`);
  must(S1.tick === true && /৭ দিনের এই বিক্রিগুলোতেও এই কেনা দাম ধরুন/.test(S1.tickT), 'the tick, on: ' + S1.tickT.trim());
  const ins = await p.$$('#dlg .kd-in');
  await ins[0].fill('৯০'); await sleep(200);
  let W = await p.evaluate(() => ({ bad: document.querySelector('#dlg .kd-in').classList.contains('bad'), w: [...document.querySelectorAll('#dlg .kd-warn')].filter((x) => !x.classList.contains('hidden')).map((x) => x.textContent) }));
  must(W.bad && W.w[0] === 'কেনা দাম বিক্রির দামের চেয়ে বেশি। ঠিক আছে তো?', 'above the selling price: a red box + "কেনা দাম বিক্রির দামের চেয়ে বেশি। ঠিক আছে তো?"');
  await ins[0].fill('70'); await sleep(200);
  W = await p.evaluate(() => ({ bad: document.querySelector('#dlg .kd-in').classList.contains('bad'), res: document.querySelector('#dlg .kd-res').textContent }));
  must(!W.bad && W.res === 'লাভ ৳১০/কেজি · ১৩%', `while typing: "${W.res}"`);
  await p.click('#dlg [data-gp="10"]');
  // Back closes the sheet; nothing saved
  await p.evaluate(() => history.back()); await sleep(600);
  must(!(await sel('#dlg[open]')) && (await p.evaluate(() => !document.querySelector('#v-reports').classList.contains('hidden'))), 'Back closes the sheet (still on হিসাব), nothing saved');
  must((await p.evaluate(async () => (await window.fl.call('svc.listProducts')).find((x) => x.name_en === 'Rice').cost)) === 0, '… nothing saved');
  await p.click('#repCost'); await p.waitForSelector('#dlg[open] .kd-row');
  // the mic: at the sheet's end it covers nothing
  // the mic: over a sheet the app puts it away (every sheet, as before); on the page it covers nothing at the end
  const micOver = (page) => p.evaluate((pg) => {
    const mic = document.querySelector('.vnfab:not(.hidden) .vnf-b') || document.querySelector('.vnfab:not(.hidden)');
    const dl = document.querySelector('#dlg[open]');
    if (dl) { for (const e of [dl, ...dl.querySelectorAll('*')]) if (e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollTop = e.scrollHeight; }
    else { for (let e = document.querySelector('#repProfit'); e; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollTop = e.scrollHeight; document.scrollingElement.scrollTop = document.scrollingElement.scrollHeight; }
    if (!mic || !mic.getBoundingClientRect().width) return pg ? ['no mic on the page'] : [];
    const root = dl || document.querySelector('#v-reports'), m = mic.getBoundingClientRect(), out = [];
    document.querySelectorAll('.toast').forEach((x) => x.remove());
    for (const e of root.querySelectorAll('button, input, label, b, small, p, summary')) { const r = e.getBoundingClientRect(); if (r.width && r.height && !(r.right <= m.left || r.left >= m.right || r.bottom <= m.top || r.top >= m.bottom)) out.push(e.id || e.className || e.tagName); }
    return out;
  }, !!page);
  const MO = await micOver();
  must(!MO.length, 'the mic covers nothing at the sheet\'s end' + (MO.length ? ': ' + MO.join(', ') : ''));
  await (await p.$$('#dlg .kd-in'))[0].fill('70');
  await (await p.$$('#dlg .kd-in'))[1].fill('170');
  await p.click('#dlg [data-gp="10"]');
  await p.click('#csSave');
  await p.waitForFunction(() => !document.querySelector('#dlg[open]')); await sleep(900);
  const toastT = await p.evaluate(() => [...document.querySelectorAll('.toast')].map((x) => x.textContent).join(' '));
  must(/২টি পণ্যের কেনা দাম রাখা হলো/.test(toastT), `toast: "${toastT.trim()}"`);
  must((await hashEntries()) === H0, 'the sales are unchanged (append-only)');
  C = await card();
  must(/st-c/.test(C.cls) && C.go === 'আন্দাজ বদলান (১০%) ›', `only the typed-amount sales lack a price, a guess set: "${C.go}"`);
  must(/আন্দাজে মোট লাভ প্রায় ৳[০-৯,]+ \(বাকি ৳২৬৫-এ ১০% ধরে\)/.test(C.t), 'the guess line: ' + (C.t.match(/আন্দাজে মোট লাভ[^)]*\)/) || [''])[0]);
  const R7 = await p.evaluate(async () => { const n = Date.now(); const s = new Date(n); s.setHours(0, 0, 0, 0); return window.fl.call('svc.report', { from: s.getTime() - 6 * 86400000, to: s.getTime() + 86400000 }); });
  must(R7.guessProfit === 2650 && R7.totals.uncostedRevenue === 26500, `guessProfit ৳${R7.guessProfit / 100}, not in the profit`);
  const lc = await p.evaluate(async () => (await window.fl.call('svc.auditLog', { limit: 20 })).filter((x) => x.action === 'product.late_cost').length);
  must(lc === 2, 'the audit notes 2 late costs');
  await p.screenshot({ path: path.join(OUT, 'b118-2-after.png') });

  step('d · all known: green, %, a full bar, "সব বিক্রির হিসাব আছে ✓"');
  await chip('yesterday');
  C = await card();
  must(/st-d/.test(C.cls) && /good/.test(C.vc) && !C.bar && !/কেনা দাম নেই|কমপক্ষে/.test(C.t) && /বিক্রিতে · [০-৯]+%/.test(C.t) && C.pbp, `d: ${C.v} "${C.t}"`);
  // a loss: red, "ক্ষতি"
  await sellAt(TODAY - DAY + 20 * 3600e3, { customerId: 'cash-sale', items: [{ ...line(P.dal, 10), price: 5000 }], paid: null, method: 'cash' });
  await toReports(); await chip('today'); await chip('yesterday');
  C = await card();
  must(/bad/.test(C.vc) && /^−/.test(C.v) && /ক্ষতি/.test(C.t), `a loss: ${C.v} "${C.t.slice(0, 60)}"`);

  step('C · four chips + "তারিখ বাছুন ›"; the range sheet');
  const CH = await p.evaluate(() => ({ chips: [...document.querySelectorAll('#v-reports .rep-periods button')].map((b) => b.textContent.trim()), btn: document.querySelector('#repRange').innerText.replace(/\s+/g, ' ').trim(), dashed: getComputedStyle(document.querySelector('#repRange')).borderStyle }));
  must(CH.chips.join(' · ') === 'আজ · গতকাল · ৭ দিন · এই মাস', 'chips: ' + CH.chips.join(' · '));
  must(CH.btn === 'তারিখ বাছুন ›', `"${CH.btn}" (b136: on the date line)`);
  await p.click('#repRange'); await p.waitForSelector('#dlg[open] .rg-grid');
  const RS = await p.evaluate(() => ({ h: document.querySelector('#dlg h2').textContent, sub: document.querySelector('#dlg .fs-ht p').textContent, boxes: [...document.querySelectorAll('.rg-box small')].map((x) => x.textContent), on: document.querySelector('.rg-box.on small').textContent, q: [...document.querySelectorAll('.rg-quick button')].map((x) => x.textContent), wk: [...document.querySelectorAll('.rg-wk span')].map((x) => x.textContent)[0], mh: document.querySelector('.rg-mh b').textContent, fut: [...document.querySelectorAll('.rg-d')].filter((b) => +b.dataset.d > Date.now()).every((b) => b.disabled), go: document.querySelector('#rsGo').disabled }));
  must(RS.h === 'তারিখ থেকে তারিখ' && RS.sub === 'শুরুর দিন চাপুন, তারপর শেষের দিন' && RS.boxes.join() === 'থেকে,পর্যন্ত' && RS.on === 'থেকে', 'the title, the boxes (থেকে active)');
  must(RS.q.join(' · ') === 'গত মাস · গত ৩০ দিন · এই বছর · গত বছর' && RS.wk === 'রবি' && /[০-৯]{4}/.test(RS.mh) && RS.fut && RS.go, `quick chips; weeks start রবি; "${RS.mh}"; future days disabled`);
  // first tap = start, second (earlier) = end → swapped
  const dd = await p.evaluate(() => [...document.querySelectorAll('.rg-d:not([disabled])')].map((b) => +b.dataset.d));
  await p.click(`.rg-d[data-d="${dd[Math.min(dd.length - 1, 9)]}"]`); await sleep(150);
  must(await p.evaluate(() => document.querySelector('.rg-box.on small').textContent === 'পর্যন্ত'), 'after the start: "পর্যন্ত" is active');
  await p.click(`.rg-d[data-d="${dd[0]}"]`); await sleep(150);
  let FR = await p.evaluate(() => ({ ...window.__flRange, go: document.querySelector('#rsGo').textContent, ends: document.querySelectorAll('.rg-d.end').length, mid: document.querySelectorAll('.rg-d.mid').length }));
  const nExp = Math.min(dd.length, 10);
  must(FR.a === dd[0] && FR.n === nExp && FR.ends === 2 && FR.mid === nExp - 2, `swapped: ${FR.n} days; ends navy, between amber`);
  must(FR.go === `${String(nExp).replace(/[0-9]/g, (c) => '০১২৩৪৫৬৭৮৯'[c])} দিনের হিসাব দেখুন ›`, `"${FR.go}"`);
  // the same day twice = one day
  await p.click(`.rg-d[data-d="${dd[0]}"]`); await p.click(`.rg-d[data-d="${dd[0]}"]`); await sleep(150);
  FR = await p.evaluate(() => window.__flRange);
  must(FR.n === 1, 'the same day twice = one day');
  // গত বছর, then the end moved to this month → over a year: the message, the button off
  await p.click('.rg-quick [data-q="last_year"]'); await sleep(150);
  must((await p.evaluate(() => window.__flRange.n)) === 365, 'গত বছর = ৩৬৫ দিন');
  await p.click('.rg-box[data-pick="to"]');
  for (let i = 0; i < 12; i++) { await p.click('#rsNext'); await sleep(60); }
  const today1 = await p.evaluate(() => { const x = [...document.querySelectorAll('.rg-d:not([disabled])')]; return +x[x.length - 1].dataset.d; });
  await p.click(`.rg-d[data-d="${today1}"]`); await sleep(150);
  const TL = await p.evaluate(() => ({ n: window.__flRange.n, err: (document.querySelector('.rg-err') || {}).textContent, dis: document.querySelector('#rsGo').disabled }));
  must(TL.n > 366 && TL.err === 'সর্বোচ্চ ১ বছর বাছা যায়' && TL.dis, `${TL.n} days: "${TL.err}", the button off`);
  await p.evaluate(() => history.back()); await sleep(500);
  must(!(await sel('#dlg[open]')), 'Back closes the range sheet');

  step('a range: the label + ✕, no chip, "মোট বিক্রি" first, the day panel, the average, share text');
  await p.click('#repRange'); await p.waitForSelector('#dlg[open] .rg-grid');
  await p.click('.rg-quick [data-q="last_30"]'); await sleep(150);
  await p.click('#rsGo'); await p.waitForSelector('.rep-date.on'); await sleep(500);
  const RG = await p.evaluate(() => ({ lab: document.querySelector('.rep-date.on b').textContent, x: !!document.querySelector('#repRangeX'), on: document.querySelectorAll('#v-reports .rep-periods .on').length, tile: document.querySelector('.rep-halves .rh > span').textContent, h3: document.querySelector('.rep-sales h3').textContent, days: [...document.querySelectorAll('#repDays .rpd')].map((b) => b.innerText.replace(/\s+/g, ' ')), dh: (document.querySelector('#repDays h3') || {}).textContent, card: document.querySelector('#repProfit').innerText.replace(/\s+/g, ' ') }));
  must(/^[০-৯]+ [^\s]+ – [০-৯]+ [^\s]+ [০-৯]{4}$/.test(RG.lab) && RG.x && RG.on === 0, `"${RG.lab}" ✕; no chip selected`);
  must(RG.tile === 'ক্যাশ' && RG.h3 === 'বিক্রি', `(b136) first half "${RG.tile}" (b119: no double total); "${RG.h3}"`);
  must(/লাভ · ৩০ দিন/.test(RG.card) && /দিনে গড়ে −?৳/.test(RG.card), 'the card: "লাভ · ৩০ দিন" … "দিনে গড়ে ৳…"' + RG.card);
  must(RG.dh === 'দিন অনুযায়ী বিক্রির লাভ' && RG.days.length >= 10, `"${RG.dh}": ${RG.days.length} days; ${RG.days.slice(0, 2).join(' ‖ ')}`);
  const DP = await p.evaluate(() => { const r = [...document.querySelectorAll('#repDays .rpd')]; return { firstNewest: +r[0].dataset.rpd.split('|')[0] > +r[1].dataset.rpd.split('|')[0], amber: r.some((x) => x.querySelector('.rpd-b i.amber') && /\+$/.test(x.querySelector('.rpd-v').textContent)), loss: r.some((x) => x.querySelector('.rpd-v.bad') && !x.querySelector('.rpd-b i')) }; });
  must(DP.firstNewest && DP.amber && DP.loss, 'newest first; an amber bar + "৳P+" with costs missing; a loss red, no bar');
  await p.click('#repDays .rpd >> nth=1'); await sleep(700);
  const one = await p.evaluate(() => ({ card: document.querySelector('#repProfit').innerText.replace(/\s+/g, ' '), lab: document.querySelector('.rep-date.on b').textContent, h3: document.querySelector('.rep-sales h3').textContent, days: !!document.querySelector('#repDays .rpd') }));
  must(one.h3 === 'বিক্রি' && /^[০-৯]+ [^\s]+ [০-৯]{4}$/.test(one.lab) && !/–/.test(one.lab), `tap a day → that day: "${one.lab}" · "${one.h3}"`);
  must(((m) => m && one.lab.startsWith(m[1]))(one.card.match(/^লাভ · ([০-৯]+ [^\s]+)/)) && !/দিনে গড়ে/.test(one.card), `one day: "${one.card.slice(0, 40)}", no "দিনে গড়ে"`);
  await p.click('#repRangeX'); await sleep(600);
  must(await p.evaluate(() => document.querySelector('#v-reports .rep-periods [data-p="today"]').classList.contains('on') && !document.querySelector('.rep-date.on')), '✕ → আজ');

  step('Layout: Bangla 360 light/dark, English 320, large text — four chips fit, nothing cut, the mic covers nothing');
  const cut = () => p.evaluate(() => {
    const out = [], W = innerWidth;
    const roots = [document.querySelector('#v-reports .rep-tools'), document.querySelector('#repProfit'), document.querySelector('#repDays'), document.querySelector('#dlg[open]')].filter(Boolean);
    for (const root of roots) for (const e of [root, ...root.querySelectorAll('*')]) {
      const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
      const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none' || e.closest('.hidden')) continue;
      if (r.right > W + 1 || r.left < -1) out.push(`${e.className || e.tagName}: ${Math.round(r.left)}–${Math.round(r.right)}`);
      if (e.children.length === 0 && e.textContent.trim() && e.scrollWidth > e.clientWidth + 1 && e.clientWidth && cs.overflow !== 'visible') out.push(`${e.className || e.tagName} cut: ${e.textContent.trim().slice(0, 24)}`);
    }
    const bs = [...document.querySelectorAll('#v-reports .rep-periods button')];
    if (bs.length !== 4 || new Set(bs.map((b) => Math.round(b.getBoundingClientRect().top))).size !== 1) out.push('chips not in one row');
    for (const b of bs) if (b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1) out.push('chip cut: ' + b.textContent);
    return out.slice(0, 6);
  });
  for (const [lang, theme, w, ts] of [['bn', 'light', 360, 'm'], ['bn', 'dark', 360, 'm'], ['en', 'light', 320, 'm'], ['bn', 'light', 360, 'l'], ['en', 'light', 320, 'l']]) {
    await setTS(ts, w, 740, lang, theme);
    await toReports(); await chip('7d');
    let bad = await cut();
    bad = bad.concat((await micOver(true)).map((x) => 'mic over ' + x));
    await p.evaluate(() => { document.scrollingElement.scrollTop = 0; document.querySelectorAll('#v-reports, .main, main').forEach((e) => { e.scrollTop = 0; }); });
    await p.screenshot({ path: path.join(OUT, `b118-3-${lang}-${theme}-${w}-${ts}.png`), fullPage: false });
    await p.click('#repCost').catch(() => 0);
    if (await p.waitForSelector('#dlg[open] .kd', { timeout: 3000 }).catch(() => null)) {
      bad = bad.concat(await cut()).concat((await micOver()).map((x) => 'mic over ' + x));
      await p.screenshot({ path: path.join(OUT, `b118-4-sheet-${lang}-${theme}-${w}-${ts}.png`) });
      await p.evaluate(() => history.back()); await sleep(400);
    }
    await p.click('#repRange'); await p.waitForSelector('#dlg[open] .rg-grid'); await sleep(200);
    bad = bad.concat(await cut()).concat((await micOver()).map((x) => 'mic over ' + x));
    await p.screenshot({ path: path.join(OUT, `b118-5-range-${lang}-${theme}-${w}-${ts}.png`) });
    await p.evaluate(() => history.back()); await sleep(400);
    if (bad.length) throw new Error(`FAILED: ${lang} ${theme} ${w} ${ts}: ${bad.join(' | ')}`);
    ok(`${lang} ${theme} ${w}dp ${ts === 'l' ? 'large text' : ''}: four chips fit, nothing cut, the mic over nothing`);
  }
  must((await p.evaluate(() => [...document.querySelectorAll('#v-reports .rep-periods button')].map((b) => b.textContent.trim()).join(','))) === 'Today,Yesterday,7 days,Month', 'English (b136): Today, Yesterday, 7 days, Month');
  await setTS('m', 360, 780, 'bn', 'light');
  if (errs.length) throw new Error("FAILED: console errors: " + errs.slice(0, 4).join(" | "));
  console.log("\nb118 PASSED");
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error("page errors:", global.__errs.slice(0, 5)); process.exit(1); });
