#!/usr/bin/env node
/*
 * b119 — হিসাব polish: the profit card above the tiles (first screen), no double total, "আগের বিক্রিতে কেনা দাম ধরুন", month rows inside the range, one-day wording, "−" percentages.
 *   node test/b119.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-119-'));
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
  const toReports = async () => { await toTab('reports'); await p.waitForSelector('#v-reports .rep-sales'); await sleep(300); };
  const chip = async (k) => { await p.click(`#v-reports .rep-periods [data-p="${k}"]`); await p.waitForFunction((x) => { const b = document.querySelector(`#v-reports .rep-periods [data-p="${x}"]`); return b && b.classList.contains('on'); }, k); await sleep(400); };
  const sellAt = (ts, a) => p.evaluate(async ([t0, x]) => { const real = Date.now; Date.now = () => t0; try { return await window.fl.call('svc.createSale', x); } finally { Date.now = real; } }, [ts, a]);
  const card = () => p.evaluate(() => { const c = document.querySelector('#repProfit'); if (!c) return null; return { cls: c.className, t: c.innerText.replace(/\s+/g, ' ').trim(), v: (c.querySelector('.rpc-v') || {}).textContent, go: (c.querySelector('#repCost') || {}).textContent || '', guess: (c.querySelector('#repGuess') || {}).textContent || '' }; });
  const d0 = new Date(); d0.setHours(0, 0, 0, 0); const TODAY = d0.getTime();
  const dayAt = (y, mo, d) => new Date(y, mo - 1, d).getTime();
  const Y = d0.getFullYear();
  /** picks a range in our calendar: from → to (local midnights) */
  async function pickRange(from, to) {
    await p.click('#repRange'); await p.waitForSelector('#dlg[open] .rg-grid');
    const go = async (ts) => {
      for (let i = 0; i < 30 && !(await sel(`.rg-d[data-d="${ts}"]`)); i++) {
        const cur = await p.evaluate(() => { const b = document.querySelector('.rg-d[data-d]'); return +b.dataset.d; });
        await p.click(ts < cur ? '#rsPrev' : '#rsNext'); await sleep(60);
      }
      await p.click(`.rg-d[data-d="${ts}"]`); await sleep(80);
    };
    await go(from); await go(to);
    await p.click('#rsGo'); await p.waitForSelector('.rep-date.on'); await sleep(600);
  }
  const ON = (ts) => new Date(ts).toISOString();
  void ON;

  step('seed: চাল (no price), ডাল (priced), sales from the middle of September to today, typed amounts too');
  const P = await p.evaluate(async () => {
    const f = window.fl.call;
    await f('svc.saveProduct', { nameBn: 'চাল', nameEn: 'Rice', price: 8000, cost: 0, unit: 'kg' });
    await f('svc.saveProduct', { nameBn: 'ডাল', nameEn: 'Lentils', price: 13000, cost: 11000, unit: 'kg' });
    const l = await f('svc.listProducts');
    return { rice: l.find((x) => x.name_en === 'Rice'), dal: l.find((x) => x.name_en === 'Lentils') };
  });
  const line = (pr, qty) => ({ productId: pr.id, name: pr.name_bn, qty, price: pr.price });
  const start = dayAt(Y, 9, 10);
  for (let ts = start; ts < TODAY; ts += 3 * DAY) await sellAt(ts + 11 * 3600e3, { customerId: 'cash-sale', items: [line(P.rice, 2), line(P.dal, 1)], paid: null, method: 'cash' });
  await sellAt(TODAY + 60e3, { customerId: 'cash-sale', items: [line(P.rice, 3), line(P.dal, 1)], paid: null, method: 'cash' });
  ok('seeded');

  step('1 · the card under "মোট বিক্রি", on the first screen at 360dp, the mic over none of it');
  const firstScreen = (all) => p.evaluate((whole) => {
    const c = document.querySelector('#repProfit'); if (!c) return { err: 'no card' };
    const nav = document.querySelector('#nav');
    const bottom = nav && nav.getBoundingClientRect().top > 0 ? nav.getBoundingClientRect().top : innerHeight;
    const parts = whole ? [c] : [c.querySelector('.rpc-h')];
    const lastPart = whole ? (c.querySelector('.rpc-k') || c.querySelector('.rpc-bar') || c.querySelector('.rpc-t')) : c.querySelector('.rpc-h');
    const cr = c.getBoundingClientRect(), lr = lastPart.getBoundingClientRect();
    const mic = document.querySelector('.vnfab:not(.hidden) .vnf-b') || document.querySelector('.vnfab:not(.hidden)');
    const m = mic && mic.getBoundingClientRect();
    const r = { top: cr.top, left: cr.left, right: cr.right, bottom: lr.bottom };
    const over = m && m.width ? !(r.right <= m.left || r.left >= m.right || r.bottom <= m.top || r.top >= m.bottom) : false;
    void parts;
    return { prev: c.previousElementSibling.className, next: c.nextElementSibling.className, top: Math.round(cr.top), partBottom: Math.round(lr.bottom), screen: Math.round(bottom), micTop: m ? Math.round(m.top) : null, over, fits: cr.top >= 0 && lr.bottom <= bottom };
  }, all);
  await setTS('m', 360, 740, 'bn', 'light');
  await toReports(); await chip('today');
  let F = await firstScreen(true);
  must(/rep-sales/.test(F.prev) && /rep-tiles/.test(F.next), `order: মোট বিক্রি → the card → the tiles (${F.prev} → ${F.next})`);
  must(F.fits && !F.over, `আজ 360×740 light: the card ${F.top}–${F.partBottom}px (title, amount, first line, bar), the screen ends at ${F.screen}, the mic from ${F.micTop}: ${F.fits ? 'all on the first screen' : 'NOT'}${F.over ? ', mic OVER it' : ''}`);
  await p.screenshot({ path: path.join(OUT, 'b119-reports-today-bn-360.png') });
  await setTS('m', 360, 740, 'bn', 'dark');
  await toReports(); await chip('today');
  F = await firstScreen(true);
  must(F.fits && !F.over, `আজ 360×740 dark: ${F.top}–${F.partBottom}px, the mic from ${F.micTop}`);
  await setTS('l', 360, 740, 'bn', 'light');
  await toReports(); await chip('today');
  F = await firstScreen(false);
  must(F.fits && !F.over, `large text: the title and the amount on the first screen (${F.top}–${F.partBottom}px of ${F.screen})`);
  await setTS('m', 360, 740, 'bn', 'light');
  await toReports();

  step('2 · a 30-day range: "ক্যাশে বিক্রি" first (no double total); the card on the first screen; the day list after the tiles');
  await p.click('#repRange'); await p.waitForSelector('#dlg[open] .rg-grid');
  await p.click('.rg-quick [data-q="last_30"]'); await sleep(150);
  await p.click('#rsGo'); await p.waitForSelector('.rep-date.on'); await sleep(600);
  const R = await p.evaluate(() => ({ tile: document.querySelector('.rep-halves .rh > span').textContent, lab: document.querySelector('#repProfit').innerText.split('\n')[0], h3: document.querySelector('.rep-sales h3').textContent, daysAfterTiles: !!document.querySelector('.rep-tiles ~ #repDays'), daysBeforeDrawer: true }));
  must(R.tile === 'ক্যাশ' && R.h3 === 'বিক্রি' && R.lab === 'লাভ · ৩০ দিন', `(b136) first half "${R.tile}"; "${R.h3}", "${R.lab}"`);
  must(R.daysAfterTiles, '"দিন অনুযায়ী লাভ" after the tiles');
  F = await firstScreen(true);
  must(F.fits && !F.over, `30 days 360×740: ${F.top}–${F.partBottom}px, the mic from ${F.micTop}`);
  await p.screenshot({ path: path.join(OUT, 'b119-reports-30days-bn-360.png') });

  step('3 · a price given with the tick off → "আগের বিক্রিতে কেনা দাম ধরুন" → save → d');
  await p.click('#repRangeX'); await sleep(500); await chip('7d');
  let C = await card();
  must(C.go === '১টি পণ্যের কেনা দাম দিন ›', `before: "${C.go}"`);
  await p.click('#repCost'); await p.waitForSelector('#dlg[open] .kd-row');
  await (await p.$$('#dlg .kd-in'))[0].fill('70');
  await p.click('#csApply'); // the tick off
  await p.click('#csSave'); await p.waitForFunction(() => !document.querySelector('#dlg[open]')); await sleep(800);
  C = await card();
  must(/st-c/.test(C.cls) && C.go === 'আগের বিক্রিতে কেনা দাম ধরুন ›', `tick off: the past sales still lack it → "${C.go}"`);
  await p.click('#repCost'); await p.waitForSelector('#dlg[open] .kd-row');
  const S3 = await p.evaluate(() => ({ ph: (document.querySelector('#dlg .kd-ph') || {}).textContent, v: document.querySelector('#dlg .kd-in').value, tick: !!document.querySelector('#csApply'), firstIsPh: document.querySelector('#csRows').firstElementChild.classList.contains('kd-ph') }));
  must(S3.ph === 'দাম আছে, কিন্তু ৭ দিনের আগের বিক্রিতে ধরা হয়নি' && S3.firstIsPh && S3.v === '70', `the sheet: "${S3.ph}", the price filled in (${S3.v})`);
  must(!S3.tick, 'every row priced: no tick (always put on the period\'s sales)');
  await p.screenshot({ path: path.join(OUT, 'b119-sheet-priced.png') });
  await p.click('#csSave'); await p.waitForFunction(() => !document.querySelector('#dlg[open]')); await sleep(800);
  C = await card();
  must(/st-c/.test(C.cls) && C.go === 'আন্দাজে লাভ ধরুন ›' && /৳৬৫-এর কেনা দাম নেই/.test(C.t), `saved → c (today's ৳৬৫ typed as an amount remains): "${C.go}"`);


  step('5a · a guess set → "আন্দাজ বদলান (১০%) ›"; in c, a second small link');
  await sellAt(TODAY + 120e3, { customerId: 'cash-sale', amount: 20000, paid: 20000, method: 'cash' });
  await toReports(); await chip('today');
  const salt = await p.evaluate(async () => { await window.fl.call('svc.saveProduct', { nameBn: 'লবণ', nameEn: 'Salt', price: 4000, cost: 0, unit: 'pcs' }); return (await window.fl.call('svc.listProducts')).find((x) => x.name_en === 'Salt'); });
  await sellAt(TODAY + 180e3, { customerId: 'cash-sale', items: [line(salt, 1)], paid: null, method: 'cash' });
  await toReports(); await chip('7d'); await chip('today');
  C = await card();
  must(/st-c/.test(C.cls) && C.go === '১টি পণ্যের কেনা দাম দিন ›' && C.guess === 'আন্দাজে লাভ ধরুন ›', `c: "${C.go}" + the small link "${C.guess}"`);
  await p.click('#repGuess'); await p.waitForSelector('#dlg[open] [data-gp]');
  await p.click('#dlg [data-gp="10"]'); await p.click('#csSave'); await p.waitForFunction(() => !document.querySelector('#dlg[open]')); await sleep(800);
  C = await card();
  must(C.guess === 'আন্দাজ বদলান (১০%) ›', `then: "${C.guess}"`);
  await p.click('#repCost'); await p.waitForSelector('#dlg[open] .kd-row');
  await (await p.$$('#dlg .kd-in'))[0].fill('30');
  await p.click('#csSave'); await p.waitForFunction(() => !document.querySelector('#dlg[open]')); await sleep(800);
  C = await card();
  must(/st-c/.test(C.cls) && C.go === 'আন্দাজ বদলান (১০%) ›' && !C.guess, `only typed amounts left: the button "${C.go}", no second link`);

  step('4 · month rows stay inside the range; 5b one day; 5c "−"');
  await pickRange(dayAt(Y, 9, 15), TODAY);
  const MR = await p.evaluate(() => ({ h: document.querySelector('#repDays h3').textContent, rows: [...document.querySelectorAll('#repDays .rpd')].map((b) => ({ d: b.dataset.rpd.split('|').map(Number), l: b.querySelector('.rpd-d').innerText.replace(/\s+/g, ' ') })) }));
  const sep = MR.rows[MR.rows.length - 1], dec = MR.rows[0];
  must(MR.h === 'মাস অনুযায়ী বিক্রির লাভ' && sep.d[0] === dayAt(Y, 9, 15) && sep.d[1] === dayAt(Y, 10, 1), `"${MR.h}": September from ১৫ Sep to 1 Oct ("${sep.l}")`);
  must(/১৫–৩০ সেপ্টে/.test(sep.l) && dec.d[1] === TODAY + DAY, `the part month's days in small text; December ends tomorrow 00:00 ("${dec.l}")`);
  const full = MR.rows.find((r) => r.d[0] === dayAt(Y, 10, 1));
  must(full && full.d[1] === dayAt(Y, 11, 1) && !/–/.test(full.l), `a whole month: no days line ("${full && full.l}")`);
  await p.screenshot({ path: path.join(OUT, 'b119-months.png') });
  await p.click(`#repDays .rpd[data-rpd="${sep.d[0]}|${sep.d[1]}"]`); await sleep(700);
  must(await p.evaluate(() => document.querySelector('#repProfit').innerText.split('\n')[0] === 'লাভ · ১৬ দিন'), 'tap September → only its 16 days in the range');
  // one day
  await pickRange(TODAY - DAY, TODAY - DAY);
  const OD = await p.evaluate(() => ({ lab: document.querySelector('.rep-date.on b').textContent, card: !!document.querySelector('#repProfit'), sales: document.querySelector('.rep-sales').innerText.replace(/\s+/g, ' ').trim() }));
  const yd = new Date(TODAY - DAY), bnMon = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'][yd.getMonth()];
  const bd = (n) => String(n).replace(/[0-9]/g, (c) => '০১২৩৪৫৬৭৮৯'[c]);
  must(OD.lab === `${bd(yd.getDate())} ${bnMon} ${bd(yd.getFullYear())}`, `the range button: "${OD.lab}"`);
  must(!OD.card && OD.sales === 'বিক্রি ৳০ এই সময়ে কোনো বিক্রি নেই।', `(b136) nothing sold that day: "${OD.sales}", no profit card`);
  // 5c: a loss → "−২০%"
  await sellAt(TODAY - DAY + 22 * 3600e3, { customerId: 'cash-sale', items: [{ ...line(P.dal, 10), price: 5000 }], paid: null, method: 'cash' });
  await pickRange(TODAY - DAY, TODAY - DAY);
  const LS = await card();
  must(/^লাভ · [০-৯]+ [^\s]+ /.test(LS.t) && !/দিনে গড়ে/.test(LS.t) && OD.lab.startsWith(LS.t.split(' ').slice(2, 4).join(' ')), `the card "${LS.t.slice(0, 22)}…", no "দিনে গড়ে"`);
  must(/−[০-৯]+%/.test(LS.t) && !/·\s*-[০-৯]/.test(LS.t), `a negative percentage with "−": "${(LS.t.match(/−[০-৯]+%/) || [''])[0]}"`);

  step('Layout: English 320 nothing cut; scrolled to the end, the mic over no button ("সব হিসাব ›" too)');
  const endMic = () => p.evaluate(() => {
    for (let e = document.querySelector('#repProfit'); e; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollTop = e.scrollHeight;
    document.scrollingElement.scrollTop = document.scrollingElement.scrollHeight;
    const mic = document.querySelector('.vnfab:not(.hidden) .vnf-b'); if (!mic) return ['no mic'];
    const m = mic.getBoundingClientRect(), out = [];
    document.querySelectorAll('.toast').forEach((x) => x.remove());
    for (const e of document.querySelectorAll('#v-reports button, #v-reports summary, #v-reports a')) { const r = e.getBoundingClientRect(); if (r.width && r.height && !(r.right <= m.left || r.left >= m.right || r.bottom <= m.top || r.top >= m.bottom)) out.push(e.id || e.textContent.trim().slice(0, 20)); }
    const all = [...document.querySelectorAll('#v-reports button, #v-reports a')].find((b) => /সব হিসাব|All records|All transactions/.test(b.textContent));
    return { out, all: all ? all.textContent.trim() : null };
  });
  for (const [lang, w, ts] of [['bn', 360, 'm'], ['en', 320, 'm'], ['bn', 360, 'l']]) {
    await setTS(ts, w, 740, lang, 'light'); await toReports(); await chip('7d');
    await p.evaluate(() => { const d = document.querySelector('details.rep-more'); if (d) d.open = true; });
    const cutL = await p.evaluate(() => { const out = []; for (const e of document.querySelectorAll('#v-reports *')) { const r = e.getBoundingClientRect(); if (!r.width || e.closest('.hidden') || e.closest('.scroll')) continue; if (r.right > innerWidth + 1 || r.left < -1) out.push(e.className || e.tagName); } return out.slice(0, 4); });
    const E = await endMic();
    must(!cutL.length, `${lang} ${w} ${ts}: nothing off-screen` + (cutL.length ? ': ' + cutL.join(', ') : ''));
    must(!E.out.length && E.all, `${lang} ${w} ${ts}: at the end the mic is over no button ("${E.all}" seen)` + (E.out.length ? ': ' + E.out.join(', ') : ''));
    await p.screenshot({ path: path.join(OUT, `b119-end-${lang}-${w}-${ts}.png`) });
  }
  await setTS('m', 360, 780, 'bn', 'light');
  if (errs.length) throw new Error("FAILED: console errors: " + errs.slice(0, 4).join(" | "));
  console.log("\nb119 PASSED");
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error("page errors:", global.__errs.slice(0, 5)); process.exit(1); });
