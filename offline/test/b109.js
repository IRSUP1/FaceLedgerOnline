#!/usr/bin/env node
/*
 * b109 — Android 16 (target 36) edge to edge, large screens and two b108 leftovers, checked in the page:
 *   fake system-bar insets (top 24, bottom 48; 32 left/right in landscape) as Capacitor's SystemBars sets them
 *   (--safe-area-inset-*): the header, the nav, #kpgBar, sheets and dialogs, toasts, the save-failed bar and the mic keep
 *   clear of them; the strips behind the bars have the header / nav colours (light and night, Bangla and English,
 *   normal and large text, 320 and 360dp); tablets and an unfolded phone get the phone layout in a centred column;
 *   the "বাকি আদায়" sub-line wraps; See all keeps the time.
 *   node test/b109.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-109-'));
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

  const F = (name, a) => p.evaluate(([n, x]) => window.fl.call(n, x), [name, a || {}]);
  const shot = (n) => p.screenshot({ path: path.join(OUT, `b109-${n}.png`) });
  const sleep = (ms) => p.waitForTimeout(ms);
  const dlgOpen = () => p.waitForFunction(() => { const d = document.querySelector('#dlg'); return d && d.open && !d.classList.contains('closing'); }, null, { timeout: 8000 });
  const closeDlg = async () => { await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); }); await sleep(300); };
  const setTS = async (ts, w, h, lang, theme) => { await p.setViewportSize({ width: w, height: h }); await p.evaluate(async ([a, l, th]) => { await window.fl.call('local.set', { textSize: a, lang: l, theme: th }); }, [ts, lang, theme]); await sleep(900); };
  const insets = (t, r, b, l) => p.evaluate(([t, r, b, l]) => { const s = document.documentElement.style; s.setProperty('--safe-area-inset-top', t + 'px'); s.setProperty('--safe-area-inset-right', r + 'px'); s.setProperty('--safe-area-inset-bottom', b + 'px'); s.setProperty('--safe-area-inset-left', l + 'px'); window.dispatchEvent(new Event('resize')); }, [t, r, b, l]);

  step('A · the page asks to be drawn edge to edge');
  must(await p.evaluate(() => /viewport-fit=cover/.test(document.querySelector('meta[name=viewport]').content)), 'viewport meta has viewport-fit=cover');

  // ---- seed: 14 customers with baki, a sale with long item names (for the two leftovers)
  await p.evaluate(async () => {
    const f = window.fl.call, DAY = 86400000, real = Date.now;
    const names = ['রহিম স্টোর', 'সালমা বেগম', 'হাসান মিয়া', 'করিম উদ্দিন', 'জামাল হোসেন', 'আয়েশা আক্তার', 'রফিক মিয়া', 'মনির হোসেন', 'শফিকুল ইসলাম', 'নাসরিন সুলতানা', 'কামাল পাশা', 'জাহিদ হাসান', 'মিনা রানী', 'সুমন দাস'];
    for (let i = 0; i < names.length; i++) {
      const c = await f('svc.createCustomer', { name: names[i], phone: '0171' + String(2000000 + i), pageNo: 60 + i });
      Date.now = () => real() - (i + 2) * DAY; try { await f('svc.createSale', { customerId: c.id, items: [{ name: 'চাল', qty: 1, price: 123400 + i * 1000 }], paid: 0, method: 'cash' }); } finally { Date.now = real; }
    }
    await f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'লাক্স সাবান বড় প্যাক ১৫০ গ্রাম', qty: 2, price: 9500 }, { name: 'তীর সয়াবিন তেল ৫ লিটার বোতল', qty: 1, price: 92000 }, { name: 'ফ্রেশ চিনি ১ কেজি', qty: 1, price: 13500 }], paid: 124500, method: 'cash' });
  });

  const geo = () => p.evaluate(() => {
    const R = (e) => (e ? e.getBoundingClientRect() : null), cs = (e) => getComputedStyle(e);
    const top = document.querySelector('#sbTop'), bot = document.querySelector('#sbBot'), tb = document.querySelector('.topbar'), nav = document.querySelector('.sidebar');
    const kids = (e) => [...e.querySelectorAll('*')].filter((x) => x.offsetWidth && x.offsetHeight && !x.closest('svg')).map((x) => x.getBoundingClientRect());
    const tk = tb ? kids(tb) : [], nk = nav ? kids(nav).filter((r) => r.height > 10) : [];
    return { H: innerHeight, W: innerWidth, sbTop: R(top).height, sbBot: R(bot).height, sbTopBg: cs(top).backgroundColor, sbBotBg: cs(bot).backgroundColor,
      tbBg: tb && cs(tb).backgroundColor, tbTop: R(tb).top, tbKidsTop: Math.min(...tk.map((r) => r.top)), navBg: nav && cs(nav).backgroundColor, navBottom: R(nav).bottom,
      navKidsBottom: Math.max(...nk.map((r) => r.bottom)), toastsTop: R(document.querySelector('#toasts')).top };
  });
  /** the controls of the open dialog (scrolled to its end), each clipped to the parts its scrolling boxes show */
  const inDialog = () => p.evaluate(() => {
    const d = document.querySelector('#dlg'); const sc = [...d.querySelectorAll('*')].filter((e) => e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY));
    for (const e of sc) e.scrollTop = e.scrollHeight; d.scrollTop = d.scrollHeight;
    const clip = (e) => { let r = e.getBoundingClientRect(), t = r.top, b = r.bottom; for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { if (/auto|scroll|hidden/.test(getComputedStyle(a).overflowY)) { const q = a.getBoundingClientRect(); t = Math.max(t, q.top); b = Math.min(b, q.bottom); } } return { e, t, b }; };
    const vis = [...d.querySelectorAll('button, input, textarea, select')].filter((e) => e.offsetWidth && e.offsetHeight && getComputedStyle(e).visibility !== 'hidden').map(clip).filter((x) => x.b - x.t > 4 && x.b > 0 && x.t < innerHeight);
    const bad = vis.filter((x) => x.b > innerHeight - 47.5 || x.t < 23.5).map((x) => `${x.e.tagName}.${String(x.e.className).slice(0, 30)} ${Math.round(x.t)}-${Math.round(x.b)}`);
    return { bottom: Math.max(...vis.map((x) => x.b)), top: Math.min(...vis.map((x) => x.t)), n: vis.length, bad };
  });

  const NAVY = { light: 'rgb(30, 58, 95)', dark: 'rgb(30, 51, 84)' };
  for (const lang of ['bn', 'en']) for (const theme of ['light', 'dark']) for (const [w, h] of [[320, 640], [360, 780]]) for (const ts of ['m', 'l']) {
    const tag = `${lang} ${theme} ${w} ${ts}`;
    step(`B · insets 24 / 48 · ${tag}`);
    await setTS(ts, w, h, lang, theme); await insets(24, 0, 48, 0); await toTab('counter'); await sleep(400);
    let G = await geo();
    must(Math.abs(G.sbTop - 24) < 0.6 && Math.abs(G.sbBot - 48) < 0.6, `the strips are as tall as the bars (${G.sbTop.toFixed(1)} / ${G.sbBot.toFixed(1)})`);
    must(G.sbTopBg === NAVY[theme] && G.sbTopBg === G.tbBg && G.sbBotBg === G.navBg, `status-bar strip ${G.sbTopBg} = header; gesture-bar strip ${G.sbBotBg} = nav`);
    must(G.tbTop <= 0.5 && G.tbKidsTop >= 23.5, `header: navy from the top edge, its content below the status bar (${G.tbKidsTop.toFixed(1)})`);
    must(Math.abs(G.navBottom - G.H) < 1 && G.navKidsBottom <= G.H - 47.5, `nav: down to the edge, its buttons above the gesture bar (${G.navKidsBottom.toFixed(1)} ≤ ${G.H - 48})`);
    must(G.toastsTop >= 24 + 8, `toasts start below the status bar and the header (${G.toastsTop.toFixed(1)})`);
    const SF = await p.evaluate(() => { const d = document.createElement('div'); d.id = 'saveFail'; d.innerHTML = '<p>x</p>'; document.body.appendChild(d); const r = d.querySelector('p').getBoundingClientRect().top; d.remove(); return r; });
    must(SF >= 24 + 9.5, `the red save-failed bar's text below the status bar (${SF.toFixed(1)})`);
    const M = await p.evaluate(() => { const f = document.querySelector('#vnFab'); if (!f || f.classList.contains('hidden')) return null; const r = f.querySelector('.vnf-b').getBoundingClientRect(), n = document.querySelector('.sidebar').getBoundingClientRect(); return { b: r.bottom, nav: n.top }; });
    if (M) must(M.b <= M.nav + 0.5, `the mic stays above the nav (${M.b.toFixed(1)} ≤ ${M.nav.toFixed(1)})`);
    if (w === 360 && ts === 'm') await shot(`home-${lang}-${theme}`);
    // the Sell sheet (its total at the bottom)
    await p.evaluate(() => document.querySelector('#nav .sellfab').click()); await dlgOpen(); await sleep(500);
    let D = await inDialog();
    must(D.n && D.bottom <= G.H - 47.5 && D.top >= 23.5, `Sell sheet: everything between the bars (${D.top.toFixed(0)}–${D.bottom.toFixed(0)}) ${D.bad.join(' | ')}`);
    if (w === 360 && ts === 'm' && lang === 'bn') await shot(`sell-${theme}`);
    await closeDlg();
    // the khata: new customer sheet, a khata page (#kpgBar), the reminder sheet, the amount pad
    await toTab('khata'); await p.waitForSelector('.kp-list'); await sleep(400);
    await p.click('#kpNew'); await dlgOpen(); await sleep(400);
    D = await inDialog();
    must(D.n && D.bottom <= G.H - 47.5 && D.top >= 23.5, `new customer sheet between the bars (${D.top.toFixed(0)}–${D.bottom.toFixed(0)}) ${D.bad.join(' | ')}`);
    await closeDlg();
    await p.evaluate(() => document.querySelector('.kp-row.kr2').click()); await p.waitForSelector('#kpgBar'); await sleep(700);
    const K = await p.evaluate(() => { const b = [...document.querySelectorAll('#kpgBar button')].filter((e) => e.offsetWidth).map((e) => e.getBoundingClientRect()); return { bottom: Math.max(...b.map((r) => r.bottom)), headTop: document.querySelector('#kpg').getBoundingClientRect().top }; });
    must(K.bottom <= G.H - 47.5 && K.headTop >= 24, `#kpgBar: its buttons above the gesture bar (${K.bottom.toFixed(0)}); the page below the header`);
    if (w === 360 && ts === 'm' && lang === 'bn') await shot(`khata-page-${theme}`);
    const rmBtn = await p.$('#kpg [data-act="remind"], #kpg .ca[data-a="remind"], #kpg [data-kact="remind"]');
    if (rmBtn) { await rmBtn.click(); await dlgOpen(); await sleep(400); D = await inDialog(); must(D.n && D.bottom <= G.H - 47.5 && D.top >= 23.5, `reminder sheet between the bars (${D.top.toFixed(0)}–${D.bottom.toFixed(0)}) ${D.bad.join(' | ')}`); await closeDlg(); }
    await toTab('counter'); await sleep(300);
    await p.click('#homeReceive'); await dlgOpen(); await sleep(500);
    D = await inDialog();
    must(D.n && D.bottom <= G.H - 47.5 && D.top >= 23.5, `"বাকি আদায়" sheet / amount pad between the bars (${D.top.toFixed(0)}–${D.bottom.toFixed(0)}) ${D.bad.join(' | ')}`);
    await closeDlg();
  }

  step('B · landscape phone with a camera cut-out: 32 left and right');
  await setTS('m', 780, 360, 'bn', 'light'); await insets(0, 32, 21, 32); await toTab('counter'); await sleep(600);
  const L = await p.evaluate(() => { const n = document.querySelector('.sidebar'), v = document.querySelector('#v-counter'), btn = [...n.querySelectorAll('button')].filter((e) => e.offsetWidth).map((e) => e.getBoundingClientRect()); const f = document.querySelector('#vnFab'), fr = f && !f.classList.contains('hidden') ? f.querySelector('.vnf-b').getBoundingClientRect() : null;
    return { navLeft: Math.min(...btn.map((r) => r.left)), viewPadR: parseFloat(getComputedStyle(v).paddingRight), fabRight: fr && !f.classList.contains('rested') ? innerWidth - fr.right : null }; });
  must(L.navLeft >= 32 && L.viewPadR >= 42, `side rail clear of the left cut-out (${L.navLeft.toFixed(0)}); content clear of the right (${L.viewPadR})`);
  await shot('landscape');
  await insets(0, 0, 0, 0);

  // ---- 7 · leftovers at 320dp / large text
  step('C · b108 leftovers at 320dp, large text');
  for (const lang of ['bn', 'en']) {
    await setTS('l', 320, 640, lang, 'light'); await toTab('counter'); await sleep(500);
    const O = await p.evaluate(() => { const e = document.querySelector('#hbOwe'), lh = parseFloat(getComputedStyle(e).lineHeight) || 18; return { t: e.innerText, left: getComputedStyle(e).visibility === 'hidden', all: e.textContent, lines: Math.round(e.getBoundingClientRect().height / lh), cut: e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1, card: Math.round(document.querySelector('#homeReceive').getBoundingClientRect().height) }; });
    // (b122: with large text the card is one line — its line is left out, never cut, when it does not fit beside the title)
    if (O.left) must(/১৪ জন|14 (people|customers)/.test(O.all) && O.card <= 64, `${lang}: large text: the card on one line (${O.card}px); "${O.all}" left out, not cut`);
    else must(!O.cut && O.lines <= 2 && /১৪ জন|14 (people|customers)/.test(O.t), `${lang}: "${O.t}" in ${O.lines} line(s), not clipped`);
    await p.evaluate(() => document.querySelector('#fdSeeAll, #seeAllTx').click()); await p.waitForFunction(() => !document.querySelector('#v-history').classList.contains('hidden') && document.querySelector('#v-history .hrow')); await sleep(400);
    const S2 = await p.evaluate(() => { const r = [...document.querySelectorAll('#v-history .hrow')].find((x) => /লাক্স|Lux|সাবান/.test(x.textContent)); const tm = r.querySelector('.hr-tm'), x = r.querySelector('.hr-x'), m = r.querySelector('.hr-m').getBoundingClientRect(), tr = tm.getBoundingClientRect();
      return { time: tm.textContent, whole: tm.scrollWidth <= tm.clientWidth + 1 && tr.right <= m.right + 0.5 && tr.width > 20, ell: getComputedStyle(x).textOverflow, xs: x.scrollWidth > x.clientWidth }; });
    must(S2.whole && S2.ell === 'ellipsis' && S2.xs, `${lang} See all: the time "${S2.time}" whole on the right; the long item names end with "…"`);
    if (lang === 'bn') await shot('leftovers-see-all');
  }

  // ---- 5 · tablets and an unfolded phone (the page as the Android app opens it)
  step('D · large screens: the phone layout in a centred column');
  await setTS('m', 360, 780, 'bn', 'light');
  await p.evaluate(() => localStorage.setItem('fl.test.cap', '1')); await p.reload(); await unlock();
  must(await p.evaluate(() => document.documentElement.classList.contains('phone') && !!window.Capacitor), 'opened as the Android app');
  for (const [w, h, n] of [[800, 1280, 'tablet portrait'], [1280, 800, 'tablet landscape'], [673, 841, 'unfolded phone'], [884, 1104, 'unfolded large']]) for (const ts of ['m', 'l']) {
    await p.setViewportSize({ width: w, height: h }); await p.evaluate(async (a) => { await window.fl.call('local.set', { textSize: a }); }, ts); await sleep(800);
    await toTab('counter'); await sleep(400);
    const T = await p.evaluate(() => { const e = document.querySelector('.erp').getBoundingClientRect(), nav = document.querySelector('.sidebar').getBoundingClientRect(), tb = document.querySelector('.topbar').getBoundingClientRect();
      const over = [...document.querySelectorAll('#v-counter *')].filter((x) => x.offsetWidth && x.getBoundingClientRect().right > e.right + 1 && !x.closest('#vnFab')).length;
      return { w: e.width, l: e.left, r: innerWidth - e.right, hscroll: document.documentElement.scrollWidth > innerWidth + 1, navIn: nav.left >= e.left - 0.5 && nav.right <= e.right + 0.5, tbIn: tb.left >= e.left - 0.5 && tb.right <= e.right + 0.5, rail: nav.width < 200, over }; });
    must(T.w <= 600 * (ts === 'l' ? 1.15 : 1) + 1 && Math.abs(T.l - T.r) <= 1 && !T.hscroll && T.navIn && T.tbIn && !T.rail && !T.over, `${n} ${w}×${h} ${ts}: column ${Math.round(T.w)} wide, centred (${Math.round(T.l)} | ${Math.round(T.r)}), bottom nav, nothing out of it`);
    if (ts === 'm') {
      await toTab('khata'); await p.waitForSelector('.kp-list'); await p.evaluate(() => document.querySelector('.kp-row.kr2').click()); await p.waitForSelector('#kpgBar'); await sleep(600);
      const P = await p.evaluate(() => { const e = document.querySelector('.erp').getBoundingClientRect(), k = document.querySelector('#kpg').getBoundingClientRect(); return { inCol: k.left >= e.left - 0.5 && k.right <= e.right + 0.5, w: k.width }; });
      must(P.inCol, `${n}: the khata page keeps to the column (${Math.round(P.w)})`);
      await shot(`large-${n.replace(/ /g, '-')}`);
      await toTab('counter');
    }
  }
  await p.evaluate(() => localStorage.removeItem('fl.test.cap'));

  if (errs.length) throw new Error('FAILED: console errors: ' + errs.slice(0, 4).join(' | '));
  console.log('\nb109 PASSED');
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error('page errors:', global.__errs.slice(0, 5)); process.exit(1); });
