#!/usr/bin/env node
/*
 * b111 — the mic never hides (no tuck on scroll, no resting tucked, a tap records); the khata search field with a plain
 *   magnifier (the settings rows keep their own icon box); one chip style on the khata list, Home and See all (same size,
 *   one line, sideways scroll with a fade); "Subscription ends in 1 day". English / Bangla, light / night, 320 / 360dp,
 *   normal / large text.
 *   node test/b111.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-111-'));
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
  const setTS = async (ts, w, h, lang, theme) => { await p.setViewportSize({ width: w, height: h }); await p.evaluate(async ([a, l, th]) => { await window.fl.call('local.set', { textSize: a, lang: l, theme: th }); }, [ts, lang, theme]); await sleep(900); };

  step('seed: customers with pages and baki, a few sales');
  await p.evaluate(async () => {
    const f = window.fl.call;
    for (let i = 0; i < 14; i++) {
      const c = await f('svc.createCustomer', { name: ['Rahim', 'Karim', 'Greeen city Department', 'Shakil vai Provision', 'Abul', 'Hasan'][i % 6] + ' ' + (i + 1), phone: '0187855' + String(2400 + i), pageNo: i + 1 });
      await f('svc.createSale', { customerId: c.id, items: [{ name: 'chal', qty: 2, price: 8400 + i * 100, unit: 'kg' }], paid: 0, method: 'cash' });
    }
    await f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'tel', qty: 1, price: 18500 }], paid: 18500, method: 'cash' });
  });
  try { await p.evaluate(() => localStorage.setItem('fl.vnTip', '1')); } catch (e) { /* */ }

  const mic = () => p.evaluate(() => { const f = document.querySelector('#vnFab'), b = f && f.querySelector('.vnf-b'); if (!f || f.classList.contains('hidden') || !b) return null; const r = b.getBoundingClientRect(); return { cls: f.className, tucked: /\b(tucked|rested)\b/.test(f.className), shown: Math.round((Math.max(0, Math.min(innerWidth, r.right) - Math.max(0, r.left)) / r.width) * 100) / 100, op: +getComputedStyle(b).opacity, tf: getComputedStyle(b).transform, top: Math.round(r.top), left: Math.round(r.left), rec: f.classList.contains('rec') }; });
  const openSeeAll = async () => { await toTab('counter'); await p.evaluate(() => document.querySelector('#fdSeeAll, #seeAllTx').click()); await p.waitForFunction(() => !document.querySelector('#v-history').classList.contains('hidden')); await sleep(700); };
  const scrollAll = async () => { for (let i = 0; i < 6; i++) { await p.evaluate((d) => { for (const e of [document.scrollingElement, ...document.querySelectorAll('.view:not(.hidden), .kp-list, .hv-list, #khList')]) { if (e) { e.scrollTop += d; e.dispatchEvent(new Event('scroll')); } } document.dispatchEvent(new Event('scroll')); }, i % 2 ? -60 : 60); await sleep(70); } };

  step('1 · the mic never hides');
  for (const c of [{ lang: 'bn', theme: 'light', w: 360, h: 780, ts: 'm' }, { lang: 'en', theme: 'dark', w: 320, h: 640, ts: 'l' }]) {
    const tag = `${c.lang} ${c.theme} ${c.w} ${c.ts}`;
    await setTS(c.ts, c.w, c.h, c.lang, c.theme);
    for (const tb of ['counter', 'khata', 'history', 'reports']) {
      if (tb === 'history') await openSeeAll(); else { await toTab(tb); await sleep(700); }
      let m = await mic();
      must(m && !m.tucked && m.shown > 0.99 && m.op === 1 && (m.tf === 'none' || /matrix\(1, 0, 0, 1, 0, 0\)/.test(m.tf)), `${tag} ${tb}: whole, opacity 1, not moved (${m && m.cls})`);
      await scrollAll(); await sleep(120);
      const s1 = await mic();
      must(s1 && !s1.tucked && s1.shown > 0.99 && s1.op === 1 && s1.left === m.left, `${tag} ${tb}: still whole while scrolling`);
    }
    await toTab('khata'); await sleep(4600);
    const m = await mic();
    must(m && !m.tucked && m.shown > 0.99, `${tag} khata: still whole after 4.5 s (no re-tuck)`);
    await p.screenshot({ path: path.join(OUT, `b111-khata-${c.lang}-${c.theme}-${c.w}.png`) });
  }
  step('1 · one tap records; a drag still moves it and the place is kept');
  await setTS('m', 360, 780, 'bn', 'light'); await toTab('khata'); await sleep(700);
  await p.click('#vnfBtn'); await sleep(500);
  if (await p.$('#vnMicGo')) await p.click('#vnMicGo');
  await p.waitForSelector('#vnfPill:not(.hidden)', { timeout: 10000 });
  must((await mic()).rec, 'one tap on the list screen starts recording at once');
  await sleep(1200); await p.click('#vnfStop'); await p.waitForSelector('.toast.vn-toast', { timeout: 8000 }); await sleep(600);
  const d0 = await mic();
  await p.evaluate(() => { const b = document.querySelector('#vnfBtn'), r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, pointerId: 8, isPrimary: true, button: 0 }));
    for (let i = 1; i <= 6; i++) b.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: y - i * 25, pointerId: 8, isPrimary: true }));
    b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x, clientY: y - 150, pointerId: 8, isPrimary: true, button: 0 })); });
  await sleep(700);
  const d1 = await mic();
  must(d1.top < d0.top - 100 && !d1.rec && !d1.tucked, `a drag moves it (${d0.top} → ${d1.top}), no recording`);
  await toTab('counter'); await sleep(500); await toTab('khata'); await sleep(700); await scrollAll(); await sleep(200);
  const d2 = await mic();
  must(Math.abs(d2.top - d1.top) <= 2 && d2.shown > 0.99, `it stays exactly where it was put (${d2.top})`);
  must(await p.evaluate(() => { const r = document.querySelector('#vnFab .vnf-b').getBoundingClientRect(), n = document.querySelector('.bnav, .tabbar, nav.bottom, #bnav'); return !n || r.bottom <= n.getBoundingClientRect().top + 1; }), 'never over the bottom nav');

  const SRCH = () => p.evaluate(() => {
    const f = document.querySelector('.kp-find .kh-search'), ic = f.querySelector('.ks-ic'), inp = f.querySelector('input'), fr = f.getBoundingClientRect(), ir = ic.getBoundingClientRect(), nr = inp.getBoundingClientRect(), cs = getComputedStyle(f), is = getComputedStyle(ic);
    const cv = document.createElement('canvas').getContext('2d'), ics = getComputedStyle(inp); cv.font = `${ics.fontWeight} ${ics.fontSize} ${ics.fontFamily}`;
    return { h: Math.round(fr.height * 10) / 10, rad: cs.borderTopLeftRadius, bw: cs.borderTopWidth, sh: cs.boxShadow, bc: cs.borderTopColor, bg: cs.backgroundColor, icBg: is.backgroundColor, icW: Math.round(ir.width), icL: Math.round((ir.left - fr.left) * 10) / 10, gap: Math.round((nr.left - ir.right) * 10) / 10, vc: Math.abs((ir.top + ir.bottom) / 2 - (fr.top + fr.bottom) / 2), ph: inp.placeholder, phFits: cv.measureText(inp.placeholder).width <= nr.width - parseFloat(ics.paddingLeft) - parseFloat(ics.paddingRight) + 0.5, k: fr.height / f.offsetHeight };
  });
  step('2 · the khata search field');
  for (const lang of ['en', 'bn']) for (const theme of ['light', 'dark']) for (const [w, h] of [[320, 640], [360, 780]]) for (const ts of ['m', 'l']) {
    const tag = `${lang} ${theme} ${w} ${ts}`;
    await setTS(ts, w, h, lang, theme); await toTab('counter'); await sleep(200); await toTab('khata'); await p.waitForSelector('.kp-find .kh-search'); await sleep(500);
    const S = await SRCH(), k = S.k;
    must(S.icBg === 'rgba(0, 0, 0, 0)' && Math.abs(S.icW - 20 * k) <= 1.5, `${tag}: a plain magnifier, no grey box (${S.icBg}, ${S.icW}px)`);
    must(Math.abs(S.icL - 15.5 * k) <= 1.5 && Math.abs(S.gap - 8 * k) <= 1.5 && S.vc <= 1.5, `${tag}: 14px in from the edge (${S.icL}), 8px to the text (${S.gap}), centred`);
    must(Math.abs(S.h - 48 * k) <= 1.5 && S.rad === '14px' && Math.abs(parseFloat(S.bw) - 1) < 0.2 && /0px 0px 0px 0\.\d+px$/.test(S.sh) && (theme === 'dark' || (S.bc === 'rgb(220, 225, 232)' && S.bg === 'rgb(255, 255, 255)')), `${tag}: 48 high, radius 14, 1.5px line (${S.h} ${S.rad} ${S.bw} + ${S.sh}, ${S.bg})`);
    const want = w < 340 ? (lang === 'en' ? 'Name, phone, page' : 'নাম, ফোন, পাতা') : (lang === 'en' ? 'Name, phone or page no.' : 'নাম, ফোন বা পাতা নম্বর');
    must(S.ph === want && (S.phFits || ts === 'l'), `${tag}: placeholder "${S.ph}" ${S.phFits ? 'fully visible' : 'cut'}`);
    if (ts === 'm' && w === 360) must(S.phFits, `${tag}: the whole placeholder shows at 360dp`);
  }
  {
    await setTS('m', 360, 780, 'en', 'light'); await toTab('khata'); await p.waitForSelector('#khSearch'); await p.focus('#khSearch'); await sleep(200);
    must((await SRCH()).bc === 'rgb(245, 165, 36)', 'focus: amber border');
    await p.evaluate(() => document.activeElement.blur());
  }
  step('2 · the settings rows keep their own 44px icon box');
  await setTS('m', 360, 780, 'en', 'light'); await toTab('counter'); await sleep(300); await p.evaluate(() => { window.__fl.S.khata.key = ''; }); await toTab('khata'); await p.waitForSelector('.kp-list'); await sleep(600); // (a fresh draw: the 60 s reuse keeps no Options button)
  await p.click('#hdrMenuBtn'); await p.waitForSelector('#hmWrap .hm-row');
  await p.evaluate(() => [...document.querySelectorAll('#hmWrap .hm-row')].find((r) => /Khata rules/.test(r.textContent)).click());
  await p.waitForSelector('.ks-row .ksr-ic', { timeout: 8000 });
  must(await p.evaluate(() => { const e = document.querySelector('.ks-row .ksr-ic'), r = e.getBoundingClientRect(), c = getComputedStyle(e); return Math.round(r.width / (r.width / e.offsetWidth)) === 44 && c.backgroundColor === 'rgb(238, 242, 247)' && !document.querySelector('.ks-row .ks-ic'); }), 'the settings icon is .ksr-ic: 44×44, grey');

  const CHIPS = (sel) => p.evaluate((q) => {
    const row = document.querySelector(q); if (!row || !row.offsetWidth) return null;
    const ch = [...row.children].filter((e) => e.offsetWidth), k = row.getBoundingClientRect().height ? ch[0].getBoundingClientRect().height / ch[0].offsetHeight : 1;
    const rr = ch.map((e) => e.getBoundingClientRect());
    const overlap = rr.some((r, i) => i && r.left < rr[i - 1].right - 0.5);
    const oneLine = ch.every((e) => { const cs = getComputedStyle(e); return e.scrollWidth <= e.clientWidth + 1 && cs.whiteSpace === 'nowrap'; });
    const on = ch.find((e) => e.classList.contains('on')), off = ch.find((e) => !e.classList.contains('on'));
    const st = (e) => { const c = getComputedStyle(e); return { bg: c.backgroundColor, bc: c.borderTopColor, bw: c.borderTopWidth, sh: c.boxShadow, col: c.color, fs: c.fontSize, fw: c.fontWeight, pl: c.paddingLeft, flex: c.flex }; };
    return { n: ch.length, hs: [...new Set(ch.map((e) => Math.round(e.offsetHeight)))], overlap, oneLine, gap: getComputedStyle(row).columnGap, scrolls: row.scrollWidth > row.clientWidth + 1, ox: getComputedStyle(row).overflowX, fade: row.classList.contains('fade-r'), on: on && st(on), off: off && st(off), k };
  }, sel);
  const chipOk = (C, tag, theme) => {
    must(C && C.hs.length === 1 && C.hs[0] === 40 && !C.overlap && C.oneLine && C.gap === '8px', `${tag}: ${C && C.n} chips, all 40 high (${C && C.hs}), one line, gap 8, no overlap`);
    must(C.off.fs === '14px' && C.off.fw === '600' && C.off.pl === '14px' && /^0 0 auto|none/.test(C.off.flex), `${tag}: 14px semibold, padding 14, flex none (${C.off.fs} ${C.off.fw} ${C.off.pl} ${C.off.flex})`);
    if (theme === 'light') must(C.on.bg === 'rgb(227, 234, 244)' && C.on.col === 'rgb(30, 58, 95)' && C.on.bc === 'rgb(30, 58, 95)' && Math.abs(parseFloat(C.on.bw) - 1) < 0.2 && /rgb\(30, 58, 95\) 0px 0px 0px 0\.\d+px inset/.test(C.on.sh) && C.off.bg === 'rgb(255, 255, 255)' && C.off.bc === 'rgb(225, 230, 237)', `${tag}: selected light navy with a navy border; others white`);
    else must(C.on.bg !== C.off.bg && C.on.bc !== C.off.bc, `${tag}: selected stands out at night`);
    must(!C.scrolls || (C.ox === 'auto' && C.fade), `${tag}: ${C.scrolls ? 'scrolls sideways with a fade' : 'fits'}`);
  };
  step('3 · one chip style: khata, Home, See all');
  for (const lang of ['en', 'bn']) for (const theme of ['light', 'dark']) for (const [w, h] of [[320, 640], [360, 780]]) for (const ts of ['m', 'l']) {
    const tag = `${lang} ${theme} ${w} ${ts}`;
    await setTS(ts, w, h, lang, theme);
    await toTab('khata'); await p.waitForSelector('.kp-list'); await sleep(500);
    const K = await CHIPS('.khata.kp .kh-sort'); chipOk(K, `${tag} khata`, theme);
    if (K.scrolls) { await p.evaluate(() => { const r = document.querySelector('.khata.kp .kh-sort'); r.scrollLeft = r.scrollWidth; r.dispatchEvent(new Event('scroll')); }); await sleep(150); must(!(await CHIPS('.khata.kp .kh-sort')).fade, `${tag} khata: no fade once at the end`); await p.evaluate(() => { document.querySelector('.khata.kp .kh-sort').scrollLeft = 0; }); }
    if (w === 360 && ts === 'm') await p.screenshot({ path: path.join(OUT, `b111-chips-khata-${lang}-${theme}.png`) });
    await toTab('counter'); await sleep(600);
    chipOk(await CHIPS('.fd-chips'), `${tag} Home`, theme);
    if (w === 360 && ts === 'm') await p.screenshot({ path: path.join(OUT, `b111-chips-home-${lang}-${theme}.png`) });
    await openSeeAll();
    chipOk(await CHIPS('#hvTypes'), `${tag} See all types`, theme);
    chipOk(await CHIPS('#hvRange'), `${tag} See all dates`, theme);
  }
  { // a tap on a chip still sorts / filters
    await setTS('m', 360, 780, 'en', 'light'); await toTab('khata'); await p.waitForSelector('[data-kps="name"]'); await p.click('[data-kps="name"]'); await sleep(300);
    must(await p.evaluate(() => document.querySelector('[data-kps="name"]').classList.contains('on')), 'khata: a tap on Name selects it');
    await p.click('[data-kps="due"]'); await sleep(200);
  }

  step('4 · "Subscription ends in 1 day"');
  for (const [lang, n, want] of [['en', 1, /^Subscription ends in 1 day\b(?! s)/], ['en', 2, /^Subscription ends in 2 days/], ['bn', 1, /^সাবস্ক্রিপশন ১ দিনে শেষ/]]) {
    await setTS('m', 360, 780, lang, 'light'); await toTab('counter'); await sleep(400);
    const txt = await p.evaluate((d) => { const S = window.__fl.S; S.app.online = true; S.app.licence = { ...(S.app.licence || {}), state: 'active', daysLeft: d }; window.__fl.renderBanners(); const b = document.querySelector('.banner.sub-line'); return b ? b.innerText.replace(/\s+/g, ' ').trim() : ''; }, n);
    must(want.test(txt) && !/1 days/.test(txt), `${lang} ${n}: "${txt}"`);
  }
  { const tx = await p.evaluate(() => { const S = window.__fl.S; S.app.licence.daysLeft = 1; window.__fl.renderBanners(); const g = document.querySelector('#subGo'); if (!g) return null; g.click(); return new Promise((r) => setTimeout(() => { const d = document.querySelector('#dlg[open] .sub-sheet p'); r(d ? d.textContent : ''); const x = document.querySelector('#dlg'); if (x.open) x.close(); }, 600)); });
    must(tx === null || (/1 দিনে|1 day\b/.test(tx) && !/1 days/.test(tx)) || /১ দিনে/.test(tx), `the renew sheet: "${tx}"`); }

  if (errs.length) throw new Error('FAILED: console errors: ' + errs.slice(0, 4).join(' | '));
  console.log('\nb111 PASSED');
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error('page errors:', global.__errs.slice(0, 5)); process.exit(1); });
