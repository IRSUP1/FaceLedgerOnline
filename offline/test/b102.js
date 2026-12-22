#!/usr/bin/env node
/*
 * b102 — data safety and the review's screen bugs:
 *   A1 a save that cannot reach storage (QuotaExceededError): the red bar, export, the dialog after 3, low space;
 *   A2 both saved copies damaged: the recovery screen, nothing overwritten, copies kept under *_bad_<time>;
 *   B 1–13: the mic never on the nav (s / m / l, 360 / 320), …, amount sales in the app's language, …
 *   node test/b102.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-102-'));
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
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'জয়তুন স্টোর', ownerName: 'করিম', plan: 'basic', days: 900, maxDevices: 9 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const errs = [];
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
  const fab = () => p.evaluate(() => { const f = document.querySelector('#vnFab'); if (!f || f.classList.contains('hidden')) return null; const r = f.getBoundingClientRect(), b = f.querySelector('.vnf-b'), cs = b && getComputedStyle(b);
    const nav = document.querySelector('#nav').getBoundingClientRect(), plus = document.querySelector('#nav .sellfab .ni').getBoundingClientRect();
    return { l: Math.round(r.left), r: Math.round(innerWidth - r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height), navTop: Math.round(nav.top), plusTop: Math.round(plus.top),
      bg: cs && cs.backgroundColor, sh: cs && cs.boxShadow, col: cs && cs.color, rec: f.classList.contains('rec'), badge: (f.querySelector('#vnfBadge:not(.hidden)') || {}).textContent || '', tip: (f.querySelector('.vnf-tip') || {}).textContent || '', side: f.dataset.side,
      pill: !!f.querySelector('#vnfPill:not(.hidden)'), time: (f.querySelector('#vnfT') || {}).textContent }; });


  const cardOf = (pg = p) => pg.evaluate(() => {
    const box = document.querySelector('#vnHome'); const c = box && !box.classList.contains('hidden') && box.querySelector('.vnc'); if (!c) return null;
    const cs = getComputedStyle(c), r = c.getBoundingClientRect(), j = document.querySelector('#homeReceive').getBoundingClientRect(), feed = document.querySelector('#homeFeed');
    const vis = (e) => { const x = e.getBoundingClientRect(); return x.height > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.vnc-one[style*="none"]') && (e.closest('.vnc-more') ? c.classList.contains('open') : !c.classList.contains('open')); };
    const rows = [...c.querySelectorAll('.vnc-row')].filter(vis).map((x) => ({ id: x.dataset.vnc, name: x.querySelector('.vn-m b').textContent, sub: x.querySelector('.vn-m small').textContent, chip: (x.querySelector('.vn-chip') || {}).textContent || '', playLeft: x.firstElementChild.classList.contains('vpc') }));
    return { sub: c.querySelector('.vnc-t small').textContent, badge: (c.querySelector('.vnc-badge') || {}).textContent || '', chev: c.querySelector('.vnc-chev').textContent, open: c.classList.contains('open'), rows,
      gap: Math.round(r.top - j.bottom), border: cs.boxShadow, radius: cs.borderTopLeftRadius, bg: cs.backgroundColor, h: Math.round(r.height), afterJoma: r.top > j.bottom, beforeFeed: !feed || r.bottom <= feed.getBoundingClientRect().top,
      fab: (document.querySelector('#vnfBadge:not(.hidden)') || {}).textContent || '', ic: getComputedStyle(c.querySelector('.vnc-ic')).backgroundColor + ' ' + getComputedStyle(c.querySelector('.vnc-ic')).color };
  });
  const record = async (sec) => { await p.click('#vnfBtn'); await p.waitForTimeout(400); if (await p.$('#vnMicGo')) await p.click('#vnMicGo'); await p.waitForSelector('#vnfPill:not(.hidden)', { timeout: 10000 }); await p.waitForTimeout(sec * 1000); await p.click('#vnfStop'); await p.waitForSelector('.toast.vn-toast', { timeout: 8000 }); await p.waitForTimeout(800); await p.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove())); };




  const F = (name, a) => p.evaluate(([n, x]) => window.fl.call(n, x), [name, a || {}]);
  const sheet = async (id, pg = p) => { await pg.evaluate((x) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); window.__fl.entry(x); }, id); await pg.waitForSelector('#dlg[open] .ed'); await pg.waitForTimeout(250);
    const vis = await pg.evaluate(() => { const o = document.querySelector('#dlg .tx-hd'); if (!o) return true; o.scrollIntoView({ block: 'center' }); const r = o.getBoundingClientRect(), f = null, fr = { top: innerHeight }; return r.bottom <= fr.top + 1 && r.top >= 0; });
    await pg.waitForTimeout(150);
    if (!vis) throw new Error('FAILED: the hide / delete card cannot be scrolled clear of the sheet footer'); };
  const feedIds = (pg = p) => pg.evaluate(() => [...document.querySelectorAll('#fdList [data-fid]')].map((r) => r.dataset.fid));
  const bar = (pg = p) => pg.evaluate(() => { const b = document.querySelector('.act-bar'); return b ? b.innerText.replace(/\s+/g, ' ').trim() : ''; });
  const numbers = (pg = p) => pg.evaluate(async () => { const f = window.fl.call; const now = Date.now(); return JSON.stringify([await f('svc.todayNumbers'), await f('svc.report', { from: now - 86400000, to: now + 3600000 }).then((r) => [r.sales, r.cash, r.baki, r.received, r.profit].map((x) => JSON.stringify(x)))]); });
  const _old_dueOf = (id, pg = p) => pg.evaluate(async (x) => (await window.fl.call('svc.listCustomers', {})).find((c) => c.id === x).due, id);
  const stockOf = (pid, pg = p) => pg.evaluate(async (x) => (await window.fl.call('svc.stockLevels', {}))[x], pid);
  const padPin = async (pin, pg = p) => { for (const k of String(pin)) await pg.click(`.txv-pad [data-k="${k}"]`); await pg.click('.txv-pad [data-k="ok"]'); await pg.waitForTimeout(500); };
  const activity = async (pg = p) => { await pg.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); }); await pg.evaluate(() => { [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'settings').click(); }); await pg.waitForTimeout(500); await pg.click('.snav [data-st=activity]'); await pg.waitForSelector('.actlog'); await pg.waitForTimeout(300); return pg.evaluate(() => [...document.querySelectorAll('.act-tx')].map((a) => a.innerText.replace(/\s+/g, ' ').trim())); };


  const box = (sel) => p.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, b: r.bottom, r: r.right }; });
  const closed = () => p.evaluate(() => !document.querySelector('#dlg').open);


  const DAYS = () => p.evaluate(() => [...document.querySelectorAll('#fdList .fd-day')].map((d) => ({ day: d.dataset.day, sum: d.querySelector('.fd-dsum').textContent, ids: [...d.querySelectorAll('[data-fid]')].map((r) => r.dataset.fid) })));
  const ROWS = () => p.evaluate(() => { const o = {}; for (const [id, x] of window.__fl.S.feed.rows) o[id] = { at: x.at, type: x.type, total: x.total, amount: x.amount, left: x.bk && !x.voided ? x.bk.left : 0, name: x.cash || (x.quick && !x.name) ? '' : x.name || '' }; return o; });
  const pill = () => p.evaluate(() => { const b = document.querySelector('#fdSort'), cs = getComputedStyle(b), th = b.closest('.fd-th'), t = th.querySelector('.fd-title').getBoundingClientRect(), r = b.getBoundingClientRect(), sa = th.querySelector('#seeAllTx').getBoundingClientRect();
    return { txt: b.innerText.replace(/\s+/g, ' ').trim(), on: b.classList.contains('on'), bg: cs.backgroundColor, col: cs.color, sh: cs.boxShadow, rad: cs.borderTopLeftRadius, fs: cs.fontSize, fw: cs.fontWeight, h: Math.round(r.height), order: t.right <= r.left + 1 && r.right <= sa.left + 1,
      line: Math.abs((t.top + t.height / 2) - (r.top + r.height / 2)) < 4 && Math.abs((sa.top + sa.height / 2) - (r.top + r.height / 2)) < 4, fit: th.scrollWidth <= th.clientWidth + 1 && b.scrollWidth <= b.clientWidth + 1, x: !!b.querySelector('#fdSortX') }; });
  // the rules, worked out here on their own
  const amt = (x) => (x.type === 'sale' ? x.total || 0 : Math.abs(x.amount || 0));
  const exp = (k, ids, R, lang) => {
    const L = ids.map((id) => ({ id, ...R[id] }));
    const newest = (a, b) => b.at - a.at || (a.id < b.id ? 1 : -1);
    const coll = new Intl.Collator(lang === 'bn' ? ['bn', 'en'] : ['en', 'bn'], { sensitivity: 'base', numeric: true });
    const f = { new: newest, old: (a, b) => a.at - b.at || (a.id < b.id ? -1 : 1), big: (a, b) => amt(b) - amt(a) || newest(a, b), small: (a, b) => amt(a) - amt(b) || newest(a, b),
      unpaid: (a, b) => ((b.left > 0) - (a.left > 0)) || (a.left > 0 ? b.left - a.left : 0) || newest(a, b),
      name: (a, b) => (!a.name !== !b.name ? (a.name ? -1 : 1) : (a.name && b.name ? coll.compare(a.name, b.name) : 0) || newest(a, b)) }[k];
    return L.sort(f).map((x) => x.id);
  };
  const choose = async (k) => { await p.click('#fdSort'); await p.waitForSelector('#dlg[open] .fs-sheet'); await p.waitForTimeout(300); await p.click(`.fs-opt[data-sort="${k}"]`); await p.waitForTimeout(500); };


  const seed = await p.evaluate(async () => {
    const f = window.fl.call, real = Date.now, DAY = 86400000, H = 3600000;
    const when = async (ts, fn) => { Date.now = () => ts; try { return await fn(); } finally { Date.now = real; } };
    const now = real();
    const c = async (name, page, phone) => (await f('svc.createCustomer', { name, phone: phone || '', pageNo: page })).id;
    const karim = await c('করিম উদ্দিন', 12, '01711223344'), rahim = await c('রহিম স্টোর', 11, '01811223344');
    const long1 = await c('আয়েশা আক্তার আব্দুর রহমান চৌধুরী (বড় বাজার)', 20), long2 = await c('মোহাম্মদ আব্দুল্লাহ আল মামুন তালুকদার', 21), long3 = await c('রফিকুল ইসলাম মাস্টার সাহেব', 22);
    const sale = (cid, price, ts) => when(ts, () => f('svc.createSale', { customerId: cid, items: [{ name: 'চাল', qty: 1, price }], paid: 0, method: 'cash' }));
    for (const [cid, pr] of [[karim, 170500], [rahim, 86000], [long1, 14000], [long2, 500], [long3, 89000]]) await sale(cid, pr, now - 3 * H);
    for (let i = 0; i < 3; i++) await when(now - (i + 1) * H, () => f('svc.createQuickBaki', { amount: 20000 + i * 1000, amountSale: true, tag: '' }));
    // an amount-only sale written from the Bangla screen
    const amt = await f('svc.createSale', { customerId: 'cash-sale', amount: 30000, amountName: 'টাকায় বিক্রি', paid: 30000, method: 'cash' });
    // products: one never counted (sales only), one counted
    const p1 = (await f('svc.saveProduct', { name: 'লবণ', price: 4000, unit: 'kg', reorder: 2 })).id, p2 = (await f('svc.saveProduct', { name: 'চিনি', price: 13000, unit: 'kg', reorder: 5 })).id;
    await f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'লবণ', product_id: p1, qty: 85, price: 4000 }], paid: 340000, method: 'cash' });
    await f('svc.adjustStock', { productId: p2, qty: 3 });
    await f('svc.saveSettings', { key: 'shop', value: { name: 'জয়তুন স্টোর' } });
    return { karim, rahim, long1, p1, p2, amtId: amt.id };
  });

  const stubOpen = () => p.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; }; });
  const boot = async () => { await p.goto('file://' + APP); await unlock(); await p.waitForTimeout(700); await stubOpen(); };
  const khata = async () => { await toTab('khata'); await p.waitForSelector('.kp-list'); await p.waitForTimeout(500); };
  const LIST = () => p.evaluate(() => [...document.querySelectorAll('#khList > *')].map((r) => r.classList.contains('kp-gap') ? { gap: r.textContent.trim(), from: +r.dataset.kgap } : r.classList.contains('kp-none-h') ? { head: r.textContent.trim() } : { id: r.dataset.open, pg: (r.querySelector('.kp-pg b') || {}).textContent, name: r.querySelector('.kp-m b').textContent, sub: r.querySelector('.kp-m small').textContent, rem: (r.querySelector('.kp-rem') || {}).textContent || '', due: r.querySelector('.kp-due').innerText.trim(), call: !!r.querySelector('.kp-call'), give: !!r.querySelector('.kp-give') }));
  const dueOf = (id) => p.evaluate(async (x) => (await window.fl.call('svc.listCustomers', {})).find((c) => c.id === x).due, id);
  const pageOpen = async (id) => { await p.click(`.kp-row[data-open="${id}"] .kp-m`); await p.waitForSelector(`#kpg[data-kid="${id}"] .kpg-tbl`); await p.waitForTimeout(600); };
  const crumb = () => p.$eval('#crumbPage', (e) => e.textContent.replace(/\s+/g, ' ').trim());
  const cdp = await ctx.newCDPSession(p);
  const swipe = async (x0, y0, x1, y1) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] }); for (let i = 1; i <= 8; i++) { await p.waitForTimeout(14); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * i) / 8, y: y0 + ((y1 - y0) * i) / 8 }] }); } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(900); };
  await p.evaluate(() => { try { localStorage.setItem('fl.vnTipSeen', '1'); } catch (e) { /* */ } });

  const lines = () => p.evaluate(() => window.__flKhata.lines);
  const rowTxt = (id) => p.$eval(`.kpg-led .lr[data-ke="${id}"]`, (e) => e.innerText.replace(/\s+/g, ' ').trim());
  const reopen = async (id) => { await boot(); await khata(); await pageOpen(id); };
  const tapLine = async (id) => { await p.$eval(`.kpg-led .lr[data-ke="${id}"] .c1`, (e) => e.click()); await p.waitForSelector('#dlg[open] .kle'); await p.waitForTimeout(350); };
  const lastId = async () => (await lines()).slice(-1)[0].id;
  const writeLine = async (kind, what, amount) => {
    await p.$eval(`#kpgNew [data-kn="${kind}"]`, (b) => { if (!b.classList.contains('on')) b.click(); }); await p.waitForTimeout(250);
    await p.fill('#kpnWhat', what || ''); if (kind !== 'note') await p.fill('#kpnAmt', String(amount));
  };

  const RM = () => p.evaluate(() => window.__rmState());
  const lastPlan = async () => { const s = await RM(); return (s.plans || []).slice(-1)[0]; };
  const waitPlan = async (n0) => { for (let i = 0; i < 30; i++) { const s = await RM(); if ((s.plans || []).length > n0 || i > 25) return s.plans.slice(-1)[0]; await p.waitForTimeout(200); } return null; };
  const plansN = async () => ((await RM()).plans || []).length;
  const openRemind = async (id) => { if (!(await p.$(`#kpg[data-kid="${id}"] .kpg-tbl`))) { if (!(await p.$('.kp-list'))) await khata(); await pageOpen(id); } await p.click('#kpg .kpg-rem'); await p.waitForSelector('#dlg[open] .rms'); await p.waitForTimeout(400); };
  const TPL = (name, due, page) => `আসসালামু আলাইকুম ${name} ভাই, জয়তুন স্টোর-এ আপনার বাকি ৳${due} (খাতা ${page})। সুবিধামতো দিয়ে দিবেন। ধন্যবাদ।`;



  const OVER = (a, b) => a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const MIC = () => p.evaluate(() => { const f = document.querySelector('#vnFab'); if (!f || f.classList.contains('hidden')) return null; const b = f.querySelector('#vnfBtn:not(.hidden), #vnfPill:not(.hidden)') || f; const r = b.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; });
  const setTS = async (ts, w, h, lang = 'bn', theme = 'light') => { await p.setViewportSize({ width: w, height: h }); await p.evaluate(async ([a, l, th]) => { await window.fl.call('local.set', { textSize: a, lang: l, theme: th }); }, [ts, lang, theme]); await p.waitForTimeout(900); };

  step('B1 · the mic never on the nav: every nav button answers its own centre — text s / m / l, 360 and 320, every tab');
  for (const [w, hh] of [[360, 780], [320, 640]]) for (const ts of ['s', 'm', 'l']) for (const [lang, theme] of [['bn', 'light'], ['en', 'dark']]) {
    const tag = `${w}-${ts}-${lang}-${theme}`;
    await setTS(ts, w, hh, lang, theme);
    for (const tab of ['counter', 'khata', 'reports', 'settings']) {
      await toTab(tab); await p.waitForTimeout(500);
      const R = await p.evaluate(() => { const nav = document.querySelector('#nav'), nr = nav.getBoundingClientRect(); return { nav: { left: nr.left, right: nr.right, top: nr.top, bottom: nr.bottom }, btns: [...nav.querySelectorAll('[data-tab]')].map((b) => { const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, e = document.elementFromPoint(x, y); return { t: b.dataset.tab, ok: !!(e && nav.contains(e)), on: e ? (e.id || e.className || e.tagName) : null }; }) }; });
      const m = await MIC();
      must(m, `${tag} ${tab}: the mic is shown`);
      must(R.btns.every((b) => b.ok) && !OVER(m, R.nav), `${tag} ${tab}: nav buttons answer (${R.btns.filter((b) => !b.ok).map((b) => b.t + '→' + b.on).join(', ') || 'all'}); mic ${Math.round(m.top)}–${Math.round(m.bottom)} above the nav at ${Math.round(R.nav.top)}`);
    }
  }
  await p.screenshot({ path: path.join(OUT, 'b102-1-nav.png') });

  step('B2 · large text, khata page: the mic fully above the bar; B12: "মনে করান" / "WhatsApp" whole');
  for (const [lang, theme] of [['bn', 'light'], ['en', 'dark']]) {
    await setTS('l', 360, 780, lang, theme); await khata(); await pageOpen(seed.karim); await p.waitForTimeout(800);
    const K = await p.evaluate(() => { const bar = document.querySelector('#kpgBar').getBoundingClientRect(); return { barTop: bar.top, ca: [...document.querySelectorAll('#kpg .cact .ca span')].map((s) => ({ t: s.textContent, cut: s.scrollWidth > s.clientWidth + 1 || s.getBoundingClientRect().right > s.closest('.ca').getBoundingClientRect().right + 1 })) }; });
    const m = await MIC();
    must(m && m.bottom <= K.barTop, `${lang}: the mic ends at ${m && Math.round(m.bottom)}, the bar starts at ${Math.round(K.barTop)}`);
    must(K.ca.every((x) => !x.cut), `${lang}: ${K.ca.map((x) => x.t + (x.cut ? ' CUT' : '')).join(' · ')}`);
    await p.screenshot({ path: path.join(OUT, `b102-2-kpg-${lang}.png`) });
  }

  step('B5 · the mic stays off the day total (See all) and "দিন শেষ"');
  await setTS('m', 360, 780);
  for (const ts of ['m', 'l']) {
    await setTS(ts, 360, 780);
    await toTab('counter'); await p.evaluate(() => { const b = document.querySelector('#fdSeeAll'); if (b) b.click(); }); await p.waitForSelector('#hvList .hrow'); await p.waitForTimeout(900);
    const sum = await p.evaluate(() => { const r = document.querySelector('#v-history .hv-sum').getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; });
    const m = await MIC();
    must(m && !OVER(m, sum), `${ts}: See all — mic ${Math.round(m.top)}–${Math.round(m.bottom)}, the day total from ${Math.round(sum.top)}`);
    await toTab('reports'); await p.waitForTimeout(700);
    const cb = await p.evaluate(async () => { const b = document.querySelector('#repCloseDay'); if (!b) return null; b.scrollIntoView({ block: 'end' }); await new Promise((r) => setTimeout(r, 400)); const r = b.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; });
    await p.waitForTimeout(300);
    const m2 = await MIC();
    must(cb && m2 && !OVER(m2, cb), `${ts}: Reports — "দিন শেষ" ${cb ? Math.round(cb.top) + '–' + Math.round(cb.bottom) : '(none)'} clear of the mic ${m2 && Math.round(m2.top)}–${m2 && Math.round(m2.bottom)}`);
  }

  step('B3 / B8 · the khata list: no glued badge; 320dp titles give way; Home chips scroll clear; shorter search text');
  await setTS('m', 320, 640);
  await toTab('counter'); await p.waitForTimeout(400); await khata();
  const Q = await p.evaluate(() => { const t = document.querySelector('#kqToggle .kq-ttl b'), a = document.querySelector('#kqToggle .kq-amt'); const tr = t.getBoundingClientRect(), ar = a.getBoundingClientRect(); return { t: t.textContent, badge: !!document.querySelector('#kqToggle .kq-badge'), clear: tr.right <= ar.left + 1, ph: document.querySelector('#khSearch').placeholder,
    kt: (() => { const c = document.querySelector('.kp-today'); if (!c) return null; const m = c.querySelector('.kt-m b').getBoundingClientRect(), x = c.querySelector('.kt-a').getBoundingClientRect(); return { clear: m.right <= x.left + 1, ell: getComputedStyle(c.querySelector('.kt-m b')).textOverflow }; })() }; });
  must(/^নাম ছাড়া বাকি · [০-৯]+টি$/.test(Q.t) && !Q.badge && Q.clear, `nameless line "${Q.t}" — no badge, clear of the amount`);
  must(Q.ph === 'নাম, ফোন, খাতা নং', `320dp placeholder "${Q.ph}"`);
  must(!Q.kt || (Q.kt.clear && Q.kt.ell === 'ellipsis'), '"আজ চাইতে হবে": the title ends before the amount');
  await toTab('counter'); await p.waitForTimeout(500);
  const C8 = await p.evaluate(async () => { const row = document.querySelector('.fd-chips'); row.scrollLeft = row.scrollWidth; await new Promise((r) => setTimeout(r, 200)); const last = [...row.querySelectorAll('.kchip')].pop().getBoundingClientRect(), btn = document.querySelector('#fdSearchBtn').getBoundingClientRect(), rr = row.getBoundingClientRect(); return { scrolls: row.scrollWidth > row.clientWidth, clear: last.right <= rr.right + 1 && last.right <= btn.left + 1 }; });
  must(C8.clear, `Home chips: the last chip scrolls fully clear of 🔍 (scrolls: ${C8.scrolls})`);

  step('B4 · "কে বাকি শোধ করছেন?": long names stay in their cards');
  await setTS('m', 360, 780);
  await toTab('counter'); await p.click('#homeReceive'); await p.waitForSelector('#dlg[open] .who-grid .who-card'); await p.waitForTimeout(400);
  const W4 = await p.evaluate(() => [...document.querySelectorAll('#dlg .who-grid .who-card')].map((c) => { const r = c.getBoundingClientRect(), n = c.querySelector('.who-nm'), nr = n.getBoundingClientRect(); const lh = parseFloat(getComputedStyle(n).lineHeight) || 21; return { n: n.textContent, inside: nr.left >= r.left - 0.5 && nr.right <= r.right + 0.5, lines: Math.round(nr.height / lh) }; }));
  must(W4.length >= 3 && W4.every((x) => x.inside && x.lines <= 2), `${W4.length} cards: every name inside its card, at most 2 lines (${W4.filter((x) => !x.inside || x.lines > 2).map((x) => x.n).join(', ') || 'all fine'})`);
  await p.screenshot({ path: path.join(OUT, 'b102-4-who.png') });
  await p.evaluate(() => document.querySelector('#dlg').close());

  step('B6 · the activity log: every action and detail in the shop\'s language');
  for (const lang of ['bn', 'en']) {
    await setTS('m', 360, 780, lang);
    await toTab('settings'); await p.click('[data-st="activity"]'); await p.waitForSelector('.actlog .act'); await p.waitForTimeout(300);
    const A6 = await p.evaluate(() => document.querySelector('.actlog').innerText);
    const raw = A6.match(/\b(login|sale create|payment create|customer quick create|settings update|staff owner setup|roundoff|discount ৳0|staff_owner|quick_create)\b/g);
    if (lang === 'bn') {
      must(!/[a-z]{3,}/.test(A6.replace(/WhatsApp|SMS|PIN/g, '')), 'Bangla: no English word');
      for (const w of ['লগ ইন', 'বিক্রি লেখা হয়েছে', 'মোট ৳', 'পেলাম ৳', 'নাম ছাড়া বাকি', 'নতুন কাস্টমার', 'সেটিংস বদল', 'স্টক গোনা', 'এখন ৩']) must(A6.includes(w), `Bangla: "${w}"`);
      must(!/ছাড় ৳০|রাউন্ড ৳০|পুরোনো বাকি ০/.test(A6), 'no zero discount / round-off / old baki');
    }
    else must(!raw && /Logged in/i.test(A6) && /Sale written/i.test(A6) && /total ৳/.test(A6) && /Nameless baki/i.test(A6), `English: readable (${raw ? raw.join(", ") : "no raw keys"}) ` + A6.replace(/\s+/g, " ").slice(0, 600));
  }
  await p.screenshot({ path: path.join(OUT, 'b102-6-activity.png') });

  step('B7 · stock is "kept" only after a count of its own');
  const S7 = await p.evaluate(async ([a, b]) => { const lv = await window.fl.call('svc.stockLevels'); const ro = await window.fl.call('svc.reorderList'); const rows = (ro.groups || []).flatMap((g) => g.rows || g.items || []); return { lv1: a in lv, lv2: lv[b], inList: rows.map((x) => x.id) }; }, [seed.p1, seed.p2]);
  must(!S7.lv1 && S7.lv2 === 3 && !S7.inList.includes(seed.p1) && S7.inList.includes(seed.p2), `never counted: no stock, not in the order list; counted (৩ < ৫): in it (${JSON.stringify(S7)})`);

  step('B9 / B10 / B11 · the header after opening; the day-summary preview; amount sales in the app\'s language');
  await setTS('m', 360, 780, 'bn');
  await p.goto('file://' + APP); await unlock(); await p.waitForTimeout(1500);
  must((await p.textContent('#crumbPage')).trim() === 'জয়তুন স্টোর', `Home's header after opening: "${(await p.textContent('#crumbPage')).trim()}"`);
  await toTab('settings'); await p.click('[data-st="summary"]'); await p.waitForSelector('#nsPrev'); await p.waitForTimeout(300);
  const ns = await p.textContent('#nsPrev');
  must(!/বিক্রি ৳০ /.test(ns) && /বিক্রি ৳[১-৯]/.test(ns), `"আজকের হিসাব" preview with today's numbers: "${ns}"`);
  const stored = await p.evaluate((id) => window.fl.call('svc.entryRow', { id }).then((x) => x && (x.items || []).map((i) => i.n || i.name).join()), seed.amtId);
  await setTS('m', 360, 780, 'en'); await toTab('counter'); await p.waitForTimeout(800);
  await p.evaluate((x) => window.__fl.entry(x), seed.amtId); await p.waitForSelector('#dlg[open] .ed'); await p.waitForTimeout(300);
  const t11 = (await p.textContent('#dlg .ed')).match(/Sale by amount|টাকায় বিক্রি/g); await p.evaluate(() => document.querySelector('#dlg').close());
  must(stored === 'Sale by amount' && t11 && t11.every((x) => x === 'Sale by amount'), `stored once as "${stored}"; its English sheet shows ${JSON.stringify(t11)}`);
  await setTS('m', 360, 780, 'bn'); await toTab('counter'); await p.waitForTimeout(800);
  await p.evaluate((x) => window.__fl.entry(x), seed.amtId); await p.waitForSelector('#dlg[open] .ed'); await p.waitForTimeout(300);
  const t11b = (await p.textContent('#dlg .ed')).match(/Sale by amount|টাকায় বিক্রি/g); await p.evaluate(() => document.querySelector('#dlg').close());
  must(t11b && t11b.every((x) => x === 'টাকায় বিক্রি'), `its Bangla sheet shows ${JSON.stringify(t11b)}`);

  step('B12 · 320dp: the pop-up\'s "এই বাকির কথা মনে করান" wraps, never cut');
  await setTS('m', 320, 640, 'bn');
  await toTab('counter'); await p.waitForTimeout(600);
  const fid = await p.evaluate(() => { const r = [...document.querySelectorAll('#fdList [data-fid]')].find((x) => x.querySelector('.rm-pill')); return r && r.dataset.fid; });
  await p.click(`#fdList [data-fid="${fid}"] .txr-m`); await p.waitForSelector('#dlg[open] #csRemind'); await p.waitForTimeout(300);
  const P12 = await p.evaluate(() => { const b = document.querySelector('#csRemind .cs-rmt b'); return { t: b.textContent, cut: b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1, h: Math.round(b.getBoundingClientRect().height) }; });
  must(!P12.cut, `"${P12.t}" whole (${P12.h}px)`);
  await p.evaluate(() => document.querySelector('#dlg').close());

  step('B13 · the screen is kept on only while camera watching is on (Android source)');
  const ma = fs.readFileSync(path.join(__dirname, '..', '..', 'mobile', 'android', 'app', 'src', 'main', 'java', 'com', 'faceledger', 'app', 'MainActivity.java'), 'utf8');
  const pl = fs.readFileSync(path.join(__dirname, '..', '..', 'mobile', 'android', 'app', 'src', 'main', 'java', 'com', 'faceledger', 'app', 'FLDevicePlugin.java'), 'utf8');
  must(!/addFlags\(WindowManager\.LayoutParams\.FLAG_KEEP_SCREEN_ON\)/.test(ma) && /keepScreenOn\(on\)/.test(pl) && /clearFlags\(android\.view\.WindowManager\.LayoutParams\.FLAG_KEEP_SCREEN_ON\)/.test(pl), 'MainActivity no longer sets it; keepRunning(on) sets / clears it');

  step('A1 · storage full: the red bar, the money still in memory, a backup file, the dialog after 3, low space');
  await setTS('m', 360, 780, 'bn'); await toTab('counter');
  await p.evaluate(() => { window.__realPut = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v, k) { if (k === 'A' || k === 'B' || String(k).startsWith('j:')) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); /* (b104: a full phone fails the journal too) */ return window.__realPut.call(this, v, k); }; });
  const sid = await p.evaluate(async () => (await window.fl.call('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'ডিম', qty: 1, price: 1200 }], paid: 1200, method: 'cash' })).id);
  await p.waitForSelector('#saveFail', { timeout: 5000 });
  const SB = await p.evaluate(() => { const b = document.querySelector('#saveFail'), r = b.getBoundingClientRect(); return { t: b.querySelector('p').textContent, bg: getComputedStyle(b).backgroundColor, top: Math.round(r.top), btns: [...b.querySelectorAll('button')].map((x) => x.textContent) }; });
  must(SB.t === 'হিসাব ফোনে জমা হচ্ছে না। ফোনের জায়গা খালি করুন। অ্যাপ বন্ধ করবেন না।' && SB.bg === 'rgb(179, 38, 30)' && SB.btns.join('|') === 'আবার চেষ্টা|ব্যাকআপ ফাইল নিন', `red bar: "${SB.t}" · ${SB.btns.join(' · ')}`);
  must(!!(await p.evaluate((id) => window.fl.call('svc.entryRow', { id }), sid)), 'the sale is still in memory');
  await toTab('khata'); await p.waitForTimeout(300);
  must(!!(await p.$('#saveFail')), 'the bar stays on every screen');
  await p.screenshot({ path: path.join(OUT, 'b102-a1-bar.png') });
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), p.click('#sfExport')]);
  const file = path.join(TMP, 'rescue.db'); await dl.saveAs(file);
  const head16 = fs.readFileSync(file).subarray(0, 15).toString();
  must(head16 === "SQLite format 3", `"ব্যাকআপ ফাইল নিন" gives ${dl.suggestedFilename()} (${fs.statSync(file).size} bytes) while saving fails`);
  await p.waitForSelector('#dlg[open] #sfDlg', { timeout: 15000 });
  must(/হিসাব ফোনে জমা হচ্ছে না/.test(await p.textContent('#sfDlg')), 'after 3 failures in a row: one dialog with the same text');
  await p.evaluate(() => document.querySelector('#dlg').close());
  await p.evaluate(() => { IDBObjectStore.prototype.put = window.__realPut; });
  await p.click('#sfRetry'); await p.waitForTimeout(1200);
  must(!(await p.$('#saveFail')), '"আবার চেষ্টা" with space again: saved, the bar goes');
  // low space
  await p.evaluate(() => { localStorage.removeItem('fl.spaceCheck'); navigator.storage.estimate = async () => ({ quota: 100 * 1024 * 1024, usage: 80 * 1024 * 1024 }); document.dispatchEvent(new Event('visibilitychange')); });
  await toTab('counter'); await p.waitForTimeout(900);
  must(/ফোনের জায়গা কম/.test(await p.textContent('#banners')), 'under 50 MB free: the amber "ফোনের জায়গা কম"');

  step('A2 · both copies damaged: the recovery screen; A and B untouched; a backup file brings the shop back');
  const IDBX = (op, k, v) => p.evaluate(([op, k, v]) => new Promise((ok, no) => { const r = indexedDB.open('faceledger-online', 1); r.onsuccess = () => { const db = r.result; const tx = db.transaction('files', op === 'get' || op === 'keys' ? 'readonly' : 'readwrite'); const st = tx.objectStore('files');
    if (op === 'keys') { const q = st.getAllKeys(); q.onsuccess = () => ok(q.result.map(String)); } else if (op === 'get') { const q = st.get(k); q.onsuccess = () => { const x = q.result; ok(x && x.bytes ? Array.from(x.bytes.slice(0, 8)) : x); }; } else { st.put(v, k); tx.oncomplete = () => ok(true); } tx.onerror = () => no(tx.error); }; r.onerror = () => no(r.error); }), [op, k, v]);
  await p.evaluate(() => window.fl.flush());
  const junk = { bytes: Array.from({ length: 64 }, (_, i) => (i * 37) % 251), seq: 99999, savedAt: Date.now(), version: 'x' };
  await p.evaluate(async (j) => { await new Promise((ok) => { const r = indexedDB.open('faceledger-online', 1); r.onsuccess = () => { const tx = r.result.transaction('files', 'readwrite'); const st = tx.objectStore('files'); st.put({ ...j, bytes: new Uint8Array(j.bytes) }, 'A'); st.put({ ...j, bytes: new Uint8Array(j.bytes) }, 'B'); tx.oncomplete = ok; }; }); }, junk);
  await p.evaluate(() => { window.onbeforeunload = null; }); await p.goto('file://' + APP); await p.waitForSelector('#flRecover', { timeout: 30000 }); await p.waitForTimeout(1500);
  const R2 = await p.evaluate(() => ({ h: document.querySelector('#flRecover h2').textContent, b: [...document.querySelectorAll('#flRecover button, #flRecover summary')].map((x) => x.textContent.split(' / ')[0]), main: !!document.querySelector('#nav'), lang: !!document.querySelector('.lang-card') }));
  must(R2.h === 'হিসাব খোলা যাচ্ছে না' && R2.b.join('|') === 'আবার চেষ্টা|ফোনের ব্যাকআপ ফাইল থেকে ফেরান|অনলাইন ব্যাকআপ থেকে ফেরান|নতুন করে শুরু|নতুন করে শুরু' && !R2.main && !R2.lang, `recovery screen: "${R2.h}" — ${R2.b.join(' · ')}; no language screen, no app`);
  await p.screenshot({ path: path.join(OUT, 'b102-a2-recover.png') });
  must(JSON.stringify(await IDBX('get', 'A')) === JSON.stringify(junk.bytes.slice(0, 8)) && JSON.stringify(await IDBX('get', 'B')) === JSON.stringify(junk.bytes.slice(0, 8)), 'A and B untouched (nothing created, nothing saved)');
  await p.click('#rvRetry'); await p.waitForSelector('#flRecover', { timeout: 30000 }); await p.waitForTimeout(800);
  must(JSON.stringify(await IDBX('get', 'A')) === JSON.stringify(junk.bytes.slice(0, 8)), '"আবার চেষ্টা": the same screen, still untouched');
  // "নতুন করে শুরু" needs the shop's number
  await p.click('#rvFreshD summary'); await p.fill('#rvPhone', '01999999999'); await p.click('#rvFresh'); await p.waitForTimeout(300);
  must(/নম্বর মেলেনি/.test(await p.textContent('#rvErr')) && !!(await p.$('#flRecover')), 'a wrong shop number is refused');
  // a backup file brings the shop back (the old copies are kept first)
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#rvFile')]);
  await fc.setFiles(file);
  await p.waitForTimeout(4000);
  const keys = await IDBX('keys');
  must(keys.some((k) => /^A_bad_\d+$/.test(k)) && keys.some((k) => /^B_bad_\d+$/.test(k)), `the damaged copies kept: ${keys.filter((k) => /_bad_/.test(k)).join(', ')}`);
  const bad = keys.find((k) => /^A_bad_/.test(k));
  must(JSON.stringify(await IDBX('get', bad)) === JSON.stringify(junk.bytes.slice(0, 8)), `${bad} holds the old bytes`);
  await p.waitForFunction(() => !document.querySelector('#flRecover'), null, { timeout: 30000 });
  must(!(await p.$('#flRecover')), 'restored: the app opens again (it asks for the login, as on a new phone)');
  await p.screenshot({ path: path.join(OUT, 'b102-a2-restored.png') });
  must(errs.filter((e) => !/\[save\] failed|QuotaExceeded|quota has been exceeded|\[load\]/.test(e)).length === 0, 'no console errors' + (errs.length ? ': ' + errs.filter((e) => !/\[save\] failed|QuotaExceeded|quota|\[load\]/.test(e)).slice(0, 3).join(' | ') : ''));
  await browser.close();
}
main().then(() => { console.log('\nb102 passed'); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
