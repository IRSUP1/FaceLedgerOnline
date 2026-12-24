#!/usr/bin/env node
/*
 * b121 — the compact 7-day chart (one scale, profit inside the bar), a light sale save, today's list on the first screen, the sell sheet's first frame, রহিমের.
 *   node test/b121.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-121-'));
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
  const WKBN = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহ', 'শুক্র', 'শনি'], MON = ['জানু', 'ফেব্রু', 'মার্চ', 'এপ্রি', 'মে', 'জুন', 'জুলাই', 'আগ', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'];
  const bdDate = (ts) => new Date(ts + 18 * 3600e3); // (the Bangladesh date of a local day)

  step('E · bnPossessive: "-এর" the way a name is said');
  const POS = await p.evaluate(() => ['রহিম', 'রহিমা', 'সুমি', 'বাবু', 'মা', 'দোকানী', 'মৌ', 'অনু', 'শংকর', 'তানভীর', 'হাসান', 'রাজ্', 'Rahim', 'Shop 2', '৫', 'রুবিনা আপা'].map((n) => [n, window.I18N.bnPossessive(n)]));
  const WANT = { 'রহিম': 'রহিমের', 'রহিমা': 'রহিমার', 'সুমি': 'সুমির', 'বাবু': 'বাবুর', 'মা': 'মার', 'দোকানী': 'দোকানীর', 'মৌ': 'মৌর', 'অনু': 'অনুর', 'শংকর': 'শংকরের', 'তানভীর': 'তানভীরের', 'হাসান': 'হাসানের', 'রাজ্': 'রাজের', 'Rahim': 'Rahim-এর', 'Shop 2': 'Shop 2-এর', '৫': '৫-এর', 'রুবিনা আপা': 'রুবিনা আপার' };
  for (const [n, got] of POS) must(got === WANT[n], `${n} → ${got}`);
  const TT = await p.evaluate(() => { const I = window.I18N; const out = [I.t('fl_paidoff_t', { name: 'রহিম' }), I.t('confirm_remove_face', { name: 'সুমি' }), I.t('pm_ask', { other: 'Karim', name: 'হাসান' })]; I.setLang('en'); out.push(I.t('fl_paidoff_t', { name: 'Rahim' })); I.setLang('bn'); return out; });
  must(TT[0] === 'রহিমের বাকি শোধ!' && TT[1].startsWith('সুমির সব মুখের তথ্য') && TT[2] === 'এটা Karim-এর নম্বর থেকে এসেছে। তবুও হাসানের খাতায় লিখবেন?' && TT[3] === "Rahim's baki is paid off!", `in the texts: "${TT[0]}" · "${TT[1].slice(0, 22)}…" · "${TT[2]}" · English unchanged`);

  step('A · the chart: one scale — the bar is the day\'s sales, its green foot the day\'s profit');
  await p.evaluate(async () => { const f = window.fl.call; await f('svc.saveProduct', { nameBn: 'চাল', nameEn: 'Rice', price: 8000, cost: 7000, unit: 'kg' }); await f('svc.saveProduct', { nameBn: 'তেল', nameEn: 'Oil', price: 18500, cost: 0, unit: 'L' }); await f('svc.saveProduct', { nameBn: 'ডাল', nameEn: 'Lentil', price: 10000, cost: 12000, unit: 'kg' }); });
  const P = await p.evaluate(async () => { const l = await window.fl.call('svc.listProducts'); return { rice: l.find((x) => x.name_en === 'Rice'), oil: l.find((x) => x.name_en === 'Oil'), dal: l.find((x) => x.name_en === 'Lentil') }; });
  const line = (pr, q) => ({ productId: pr.id, name: pr.name_bn, qty: q, price: pr.price });
  for (const d of [6, 5, 3, 1]) await sellAt(TODAY - d * DAY + 11 * 3600e3, { customerId: 'cash-sale', items: [line(P.rice, d * 3), ...(d === 3 ? [line(P.oil, 1)] : [])], paid: null, method: 'cash' });
  await sellAt(TODAY - 2 * DAY + 11 * 3600e3, { customerId: 'cash-sale', items: [line(P.dal, 4)], paid: null, method: 'cash' }); // (a loss day)
  await sellAt(TODAY + 60e3, { customerId: 'cash-sale', items: [line(P.rice, 10)], paid: null, method: 'cash' }); // (today: one costed sale beside the typed ৳৬,৫০০)
  await p.evaluate(() => { window.__fl.S.weekCache = null; window.__fl.S.weekGrown = false; });
  await toTab('khata'); await toTab('counter'); await p.waitForSelector('#tsWeek svg', { timeout: 8000 }); await sleep(400);
  const geo = () => p.evaluate(async () => {
    const d = new Date(); d.setHours(0, 0, 0, 0); const rep = await window.fl.call('svc.report', { from: d.getTime() - 6 * 86400000, to: d.getTime() + 86400000 });
    const box = document.querySelector('#tsWeek'), svg = box.querySelector('svg'), G = window.__fl.S.weekGeo;
    const subs = (el) => (el ? (el.getAttribute('d').match(/M[^M]+/g) || []) : []);
    const xs = (sp) => parseFloat(sp.slice(1));
    const slot = (x) => Math.round((x + G.bw / 2) / G.slot - 0.5);
    const bars = Array(7).fill(0), prof = Array(7).fill(0), part = Array(7).fill(false), loss = Array(7).fill(false);
    for (const sp of subs(svg.querySelector('path.wk-b'))) { const m = sp.match(/V([\d.]+)a([\d.]+)/); bars[slot(xs(sp))] = G.base - (parseFloat(m[1]) - parseFloat(m[2])); }
    const nb = svg.querySelector('rect.wk-b.now'); bars[6] = +nb.getAttribute('height');
    for (const cls of ['path.wk-pf:not(.part)', 'path.wk-pf.part']) for (const sp of subs(svg.querySelector(cls))) { const i = slot(xs(sp)); prof[i] = G.base - parseFloat(sp.match(/V([\d.]+)/)[1]); part[i] = cls === 'path.wk-pf.part'; }
    const np = svg.querySelector('rect.wk-pf.now'); prof[6] = np ? +np.getAttribute('height') : 0; part[6] = !!np && np.classList.contains('part');
    for (const sp of subs(svg.querySelector('.wk-loss'))) loss[slot(xs(sp))] = true;
    const by = new Map(rep.days.map((x) => [x.day, x]));
    const days = Array.from({ length: 7 }, (_, i) => { const k = new Date(d.getTime() - (6 - i) * 86400000 + 18 * 3600e3).toISOString().slice(0, 10), x = by.get(k) || {}; return { billed: x.billed || 0, profit: x.profit || 0, unc: (x.uncosted || 0) > 0 }; });
    const pat = svg.querySelector('pattern#wkStripe'), sr = svg.getBoundingClientRect();
    return { G, bars, prof, part, loss, days, tot: rep.totals, top: box.querySelector('.wk-top').innerText.replace(/\s+/g, ' ').trim(), go: box.querySelector('.wk-top').dataset.go,
      pcol: getComputedStyle(box.querySelector('.wk-top b.wk-p')).color, nowFill: getComputedStyle(nb).fill, pfFill: getComputedStyle(svg.querySelector('path.wk-pf:not(.part)')).fill,
      pat: pat ? { rot: pat.getAttribute('patternTransform'), fills: [...pat.querySelectorAll('rect')].map((r) => r.getAttribute('fill')) } : null,
      labels: [...svg.querySelectorAll('.wk-t')].map((x) => ({ t: x.textContent, bold: getComputedStyle(x).fontWeight })), h: Math.round(sr.height), legend: !!box.querySelector('.wk-leg'), boxText: box.innerText };
  });
  let A = await geo();
  console.log('   ', JSON.stringify({ bars: A.bars.map(Math.round), prof: A.prof.map(Math.round), part: A.part, loss: A.loss, days: A.days }));
  must(A.top === `৭ দিনে ${tk(A.tot.billed)} · বিক্রির লাভ ${tk(A.tot.profit)}+` && A.go === 'হিসাব ›' && A.pcol === 'rgb(26, 138, 74)', `one top line: "${A.top}" (profit in green) · "${A.go}" right`);
  must(!A.legend && !/বার চাপলে/.test(A.boxText), 'no legend row, no "বার চাপলে…" line');
  must(A.h === 78, `64px of bars + 14px of day names (${A.h}px)`);
  const maxB = Math.max(...A.days.map((x) => x.billed));
  for (let i = 0; i < 7; i++) {
    const d = A.days[i], hb = A.G.hb - 2, wantBar = d.billed > 0 ? Math.max(3, (d.billed / maxB) * hb) : 2;
    must(Math.abs(A.bars[i] - wantBar) <= 1, `day ${i}: bar ${A.bars[i].toFixed(1)}px = sales ${tk(d.billed)} on one scale (${wantBar.toFixed(1)})`);
    must(A.prof[i] <= A.bars[i] + 0.01, `day ${i}: green ${A.prof[i].toFixed(1)} ≤ bar`);
    if (d.profit > 0) must(Math.abs(A.prof[i] / A.bars[i] * A.bars[i] - d.profit / d.billed * A.bars[i]) <= 1, `day ${i}: green/bar = profit/sales (${(A.prof[i] / A.bars[i]).toFixed(3)} vs ${(d.profit / d.billed).toFixed(3)})`);
    else must(A.prof[i] === 0, `day ${i}: profit ${tk(d.profit)} → no green`);
    must(A.part[i] === (d.unc && d.profit > 0), `day ${i}: ${A.part[i] ? 'striped (missing buying prices)' : 'solid'}`);
    must(A.loss[i] === (d.billed > 0 && d.profit < 0), `day ${i}: ${A.loss[i] ? 'a thin red line under the foot (a loss)' : 'no red line'}`);
  }
  must(A.pat && /rotate\(45\)/.test(A.pat.rot) && A.pat.fills.join() === '#9ED7B5,#22A060', 'the "+" stripes: a 45° pattern, #22A060 on #9ED7B5');
  must(A.nowFill === 'rgb(245, 194, 94)' && A.pfFill === 'rgb(34, 160, 96)', `today's bar #F5C25E, profit #22A060`);
  const wantLab = Array.from({ length: 7 }, (_, i) => (i === 6 ? 'আজ' : WKBN[bdDate(TODAY - (6 - i) * DAY).getUTCDay()]));
  must(A.labels.map((x) => x.t).join() === wantLab.join() && +A.labels[6].bold >= 700, `day names from the dates: ${A.labels.map((x) => x.t).join(' ')} ("আজ" bold)`);
  await p.screenshot({ path: path.join(OUT, 'b121-chart.png') });

  step('B · a tap on a bar: a small label for 2 s, inside the card; again → that day\'s হিসাব');
  must(!(await p.evaluate(() => window.__fl.S.app.local.chartHint)), 'no hint seen yet on this phone');
  const tapBar = (i) => p.evaluate((k) => { const b = document.querySelector('#tsWeek svg').getBoundingClientRect(); return { x: b.left + (b.width / 7) * (k + 0.5), y: b.top + b.height * 0.6 }; }, i).then((r) => p.mouse.click(r.x, r.y));
  const lab = () => p.evaluate(() => { const l = document.querySelector('#tsWeek .wk-lab'); if (!l) return null; const r = l.getBoundingClientRect(), c = document.querySelector('#todaySum').getBoundingClientRect(), bg = getComputedStyle(l).backgroundColor; return { t: l.innerText.replace(/\s+/g, ' ').trim(), l: r.left, r: r.right, top: r.top, cl: c.left, cr: c.right, ct: c.top, bg, hint: (document.querySelector('#tsWeek .wk-hint') || {}).textContent || '' }; });
  for (const i of [0, 6, 3]) {
    await tapBar(i); await sleep(150);
    const L = await lab(), d = A.days[i], dt = bdDate(TODAY - (6 - i) * DAY);
    const want = `${WKBN[dt.getUTCDay()]} ${bd(dt.getUTCDate())} ${MON[dt.getUTCMonth()]} বিক্রি ${tk(d.billed)} · বিক্রির লাভ ${tk(d.profit)}${d.unc && d.billed > 0 ? '+' : ''}`;
    must(L && L.t === want, `bar ${i}: "${L && L.t}"`);
    must(L.l >= L.cl - 0.5 && L.r <= L.cr + 0.5 && L.top >= L.ct && L.bg === 'rgb(30, 58, 95)', `… a navy label inside the card (${Math.round(L.l)}–${Math.round(L.r)} in ${Math.round(L.cl)}–${Math.round(L.cr)})`);
    if (i === 0) { must(L.hint === 'পুরো বার = বিক্রি · নিচের সবুজ = বিক্রির লাভ', `the first tap ever: "${L.hint}" under the chart`); await p.screenshot({ path: path.join(OUT, 'b121-tap-first.png') }); }
    if (i === 6) await p.screenshot({ path: path.join(OUT, 'b121-tap-today.png') });
  }
  await sleep(2150);
  must(!(await lab()), 'the label goes by itself after 2 s');
  await sleep(1900);
  must(!(await p.$('#tsWeek .wk-hint')) && (await p.evaluate(() => window.__fl.S.app.local.chartHint)) === true, 'the hint goes after 4 s and is kept as seen (local)');
  await tapBar(2); await sleep(150);
  must(!(await p.$('#tsWeek .wk-hint')), 'no hint on later taps');
  await tapBar(2); await p.waitForSelector('.rp-range.on', { timeout: 5000 }); await sleep(500);
  let one = await p.evaluate(() => ({ n: window.__fl.S.rep.to - window.__fl.S.rep.from, from: window.__fl.S.rep.from, tab: window.__fl.S.tab }));
  must(one.tab === 'reports' && one.n === DAY && one.from === TODAY - 4 * DAY, 'the same bar again → হিসাব for that one day');
  await toTab('counter'); await p.waitForSelector('#tsWeek svg'); await sleep(300);
  await tapBar(5); await sleep(150);
  await p.click('#tsWeek .wk-lab'); await p.waitForSelector('.rp-range.on', { timeout: 5000 }); await sleep(400);
  one = await p.evaluate(() => ({ n: window.__fl.S.rep.to - window.__fl.S.rep.from, from: window.__fl.S.rep.from }));
  must(one.n === DAY && one.from === TODAY - DAY, 'a tap on the label → that day\'s হিসাব');
  await toTab('counter'); await p.waitForSelector('#tsWeek svg'); await sleep(300);
  await p.click('#tsWeek .wk-top'); await sleep(700);
  must(await p.evaluate(() => document.querySelector('#v-reports .rep-periods [data-p="7d"]').classList.contains('on')), '"হিসাব ›" opens হিসাব with ৭ দিন');

  step('C · saving a sale stays light: today\'s bar and the top line move, no report until 2 s of quiet');
  await toTab('counter'); await p.waitForSelector('#tsWeek svg'); await sleep(2600);
  A = await geo();
  const feed0 = await p.evaluate(() => ({ days: [...document.querySelectorAll('#fdList .fd-day')].map((d) => d.querySelector('.fd-dlab').textContent.trim()), n: document.querySelectorAll('#fdList .fdr').length }));
  await p.evaluate(() => { window.__feedCalls = []; window.__rep = []; const f0 = window.fl.call; window.fl.call = function (m, a) { if (m === 'svc.homeFeed') window.__feedCalls.push(a || {}); return f0.apply(this, arguments); }; });
  await p.evaluate(() => { const f0 = window.fl.call; window.fl.call = function (m, a) { if (m === 'svc.report') window.__rep.push(performance.now()); return f0.apply(this, arguments); }; });
  const svgBefore = await p.evaluate(() => { window.__svg0 = document.querySelector('#tsWeek svg'); return true; });
  await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open] .sell2'); await sleep(400);
  if (!(await p.evaluate(() => document.querySelector('#dlg form').classList.contains('amt-mode')))) { await p.click('[data-smode="amt"]'); await sleep(150); }
  for (const ch of '900') await p.click(`#amtPane [data-ak="${ch}"]`);
  const tSave = await p.evaluate(() => performance.now());
  await p.click('#sellCash'); await p.waitForSelector('.feel-ov.sale');
  await p.evaluate(() => { document.querySelectorAll('.feel-ov').forEach((x) => x.remove()); const d = document.querySelector('#dlg'); if (d.open) { d._beforeClose = null; d.classList.remove('closing'); d.close(); } });
  await sleep(700);
  const C1 = await p.evaluate(() => ({ rep: window.__rep.length, same: window.__svg0 === document.querySelector('#tsWeek svg') && document.contains(window.__svg0), h: +document.querySelector('#tsWeek rect.wk-b.now').getAttribute('height'), top: document.querySelector('#tsWeek .wk-top').innerText.replace(/\s+/g, ' ').trim() }));
  must(C1.rep === 0, `no svc.report after the sale (${C1.rep})`);
  const FD = await p.evaluate(() => ({ calls: window.__feedCalls.map((a) => a.days || 30), days: [...document.querySelectorAll('#fdList .fd-day')].map((d) => d.querySelector('.fd-dlab').textContent.trim()), n: document.querySelectorAll('#fdList .fdr').length, top: (document.querySelector('#fdList .fdr') || {}).innerText || '' }));
  must(FD.calls.length >= 1 && FD.calls.every((d) => d === 1), `Home's list read only today again (${FD.calls.map((d) => d + ' day').join(', ')})`);
  must(FD.n === feed0.n + 1 && FD.days.join('|') === feed0.days.join('|') && /৳৯০০/.test(FD.top), `… the new sale on top (${FD.n} rows, ${FD.days.length} days as before)`);
  must(C1.same, 'the chart SVG is the same node (not rebuilt)');
  must(C1.h > A.bars[6] && C1.top.startsWith(`৭ দিনে ${tk(A.tot.billed + 90000)} · বিক্রির লাভ`), `today's bar went up (${A.bars[6].toFixed(1)} → ${C1.h.toFixed(1)}px) and the top line: "${C1.top}"`);
  // taps keep it waiting; then 2 s of quiet → one report, the same numbers
  await p.mouse.click(5, 300); await sleep(1500); await p.mouse.click(5, 300); await sleep(1500);
  must((await p.evaluate(() => window.__rep.length)) === 0, 'each tap moves the wait on (still no report)');
  await sleep(1200);
  const C2 = await p.evaluate(() => window.__rep.length);
  must(C2 === 1, `after 2 s with no tap: one svc.report (${C2})`);
  await sleep(500);
  const A2 = await geo();
  must(A2.top === `৭ দিনে ${tk(A2.tot.billed)} · বিক্রির লাভ ${tk(A2.tot.profit)}+` && A2.tot.billed === A.tot.billed + 90000 && Math.abs(A2.bars[6] - C1.h) <= 1, `the redraw matches: "${A2.top}"`);
  await p.evaluate(() => { delete window.__rep; });

  step('F · the sell sheet and the date-range sheet are built ahead at idle');
  await toTab('counter'); await sleep(2500);
  const pre = await p.evaluate(() => !!(window.__fl.S.sellPre && window.__fl.S.sellPre.f));
  must(pre, 'after Home: the sell sheet is built (hidden) at idle');
  await p.evaluate(() => { window.__pre = window.__fl.S.sellPre.f; });
  await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open] .sell2');
  const used = await p.evaluate(() => document.querySelector('#dlg form') === window.__pre);
  must(used, 'opening it uses that very sheet (no building in the tap)');
  if (!(await p.evaluate(() => document.querySelector('#dlg form').classList.contains('amt-mode')))) await p.click('[data-smode="amt"]');
  await p.click('#amtPane [data-ak="7"]');
  must(/৭/.test(await p.textContent('#amtTotal')), 'the keypad works at once');
  await p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; d.classList.remove('closing'); d.close(); });
  await toTab('reports'); await sleep(300);
  const rb = await p.evaluate(() => window.__fl.S.rgBody && window.__fl.S.rgBody.el);
  must(rb, 'the date-range sheet\'s month grid is built ahead');
  await p.evaluate(() => { window.__rg = window.__fl.S.rgBody.el; });
  await p.click('#repRange'); await p.waitForSelector('#dlg[open] .rg-grid');
  const RG1 = await p.evaluate(() => ({ same: document.querySelector('#rsBody') === window.__rg, days: document.querySelectorAll('.rg-d').length, mt: document.querySelector('.rg-mt').textContent }));
  await p.click('#rsPrev'); await sleep(100);
  const RG2 = await p.evaluate(() => ({ same: document.querySelector('#rsBody') === window.__rg, days: document.querySelectorAll('.rg-d').length, mt: document.querySelector('.rg-mt').textContent, cells: document.querySelectorAll('.rg-grid > button').length }));
  must(RG1.same && RG2.same && RG2.cells === 42 && RG1.mt !== RG2.mt && RG2.days >= 28, `the same grid, re-labelled for ${RG2.mt} (${RG2.days} days)`);
  await p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; d.classList.remove('closing'); d.close(); });

  step('D · Home at 360×780: the "আজ" header and 2 rows above the nav, with the chart; the mic over none of their text (it sits over the photo column, b114)');
  const firstScreen = () => p.evaluate(() => {
    const nav = document.querySelector('#nav').getBoundingClientRect().top;
    const day = document.querySelector('#fdList .fd-day'), dh = day.querySelector('.fd-dh').getBoundingClientRect(), rows = [...day.querySelectorAll('.fdr')];
    const vis = rows.filter((r) => r.getBoundingClientRect().bottom <= nav + 1);
    const mic = document.querySelector('.vnfab:not(.hidden) .vnf-b'), m = mic && mic.getBoundingClientRect();
    const under = !m ? [] : [day.querySelector('.fd-dlab'), ...vis.flatMap((r) => [...r.querySelectorAll('*')].filter((e) => !e.children.length && e.textContent.trim() && !e.closest('.av')))].filter((e) => { const q = e.getBoundingClientRect(); return q.width && !(q.right <= m.left || q.left >= m.right || q.bottom <= m.top || q.top >= m.bottom); }).map((e) => e.textContent.trim());
    return { nav: Math.round(nav), dhb: Math.round(dh.bottom), vis: vis.length, under, chart: !!document.querySelector('#tsWeek svg'), lab: day.querySelector('.fd-dlab').textContent.trim() };
  });
  for (const [lang, ts] of [['bn', 'm'], ['en', 'm'], ['bn', 'l']]) {
    await setTS(ts, 360, 780, lang, 'light');
    await p.goto('file://' + APP); await unlock(); await p.waitForSelector('#tsWeek svg', { timeout: 8000 }); await sleep(900);
    const F = await firstScreen();
    await p.screenshot({ path: path.join(OUT, `b121-first-${lang}-${ts}.png`) });
    if (ts === 'm') must(F.chart && F.dhb < F.nav && F.vis >= 2 && !F.under.length, `${lang}: "${F.lab}" header (bottom ${F.dhb}) + ${F.vis} rows above the nav (${F.nav}), with the chart; the mic over none` + (F.under.length ? ': ' + F.under.join(', ') : ''));
    else must(F.chart && F.dhb < F.nav, `large text: the "${F.lab}" header is on the first screen (bottom ${F.dhb} < ${F.nav}); chart ${await p.evaluate(() => Math.round(document.querySelector('#tsWeek svg').getBoundingClientRect().height))}px`);
  }
  must((await p.evaluate(() => document.querySelector('#tsWeek svg').getAttribute('height'))) === '94', 'large text: 78px of bars + 16px of day names (in the page\'s own px; the screen zooms large text 1.15×)');

  step('Layout tour: Bangla 360 light/dark, English 320, large text — nothing cut or off-screen');
  const cut = () => p.evaluate(() => {
    const out = [], W = innerWidth;
    for (const e of [...document.querySelectorAll('#todaySum, #todaySum *')]) {
      const r = e.getBoundingClientRect(); if (!r.width || !r.height || e.closest('.hidden')) continue;
      if (!e.closest('svg') && (r.right > W + 1 || r.left < -1)) out.push(`${e.className}: ${Math.round(r.left)}–${Math.round(r.right)}`);
      if (!e.closest('svg') && e.children.length === 0 && e.textContent.trim() && e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).overflow !== 'visible') out.push(`${e.className} cut`);
    }
    const j = document.querySelector('#homeReceive'), jt = j && j.querySelector('.hb-t small');
    if (j && document.documentElement.dataset.ts !== 'l' && innerWidth >= 360 && j.offsetHeight > 52) out.push(`বাকি আদায় ${j.offsetHeight}px`);
    if (jt && document.documentElement.dataset.ts !== 'l' && innerWidth >= 360 && (Math.round(jt.getBoundingClientRect().top) !== Math.round(j.querySelector('.hb-t b').getBoundingClientRect().top) && Math.abs(jt.getBoundingClientRect().bottom - j.querySelector('.hb-t b').getBoundingClientRect().bottom) > 6)) out.push('বাকি আদায় on two lines');
    const cd = document.querySelector('#cdHandle'); if (cd && cd.offsetHeight > 52) out.push(`camera row ${cd.offsetHeight}px`);
    const t = document.querySelector('#tsWeek .wk-top').getBoundingClientRect();
    if (t.height > 46) out.push(`top line on ${Math.round(t.height)}px`);
    return out.slice(0, 6);
  });
  for (const [lang, theme, w, ts] of [['bn', 'light', 360, 'm'], ['bn', 'dark', 360, 'm'], ['en', 'light', 320, 'm'], ['bn', 'light', 360, 'l']]) {
    await setTS(ts, w, 780, lang, theme); await toTab('counter'); await p.waitForSelector('#tsWeek svg', { timeout: 8000 }); await sleep(500);
    await tapBar(6); await sleep(200);
    const bad = await cut();
    await p.screenshot({ path: path.join(OUT, `b121-home-${lang}-${theme}-${w}-${ts}.png`) });
    if (bad.length) throw new Error(`FAILED: ${lang} ${theme} ${w} ${ts}: ${bad.join(' | ')}`);
    ok(`${lang} ${theme} ${w}dp ${ts === 'l' ? 'large text ' : ''}— the card, chart and tap label: nothing cut or off-screen${w >= 360 && ts !== 'l' ? '; the camera and বাকি আদায় cards one line each' : ''}`);
    await sleep(2100);
  }
  await setTS('m', 360, 780, 'bn', 'light');
  if (errs.length) throw new Error("FAILED: console errors: " + errs.slice(0, 4).join(" | "));
  console.log("\nb121 PASSED");
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error("page errors:", global.__errs.slice(0, 5)); process.exit(1); });
