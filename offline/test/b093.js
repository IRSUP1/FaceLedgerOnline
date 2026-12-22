#!/usr/bin/env node
/*
 * b093 — মনে করান (WhatsApp with the page picture / SMS / call, "আমাকে মনে করিয়ে দিন"), the plan handed to
 * Android for the notifications, "আজ চাইতে হবে" (card + screen), আরও → বাকির রিমাইন্ডার, notification taps.
 * (Android itself — alarms, the notification buttons, restart — is checked on the emulators: ReminderTest.)
 *   node test/b093.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-93-'));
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
    const f = window.fl.call, real = Date.now, DAY = 86400000;
    const when = async (ts, fn) => { Date.now = () => ts; try { return await fn(); } finally { Date.now = real; } };
    const now = real();
    const c = async (name, page, phone, area) => (await f('svc.createCustomer', { name, phone: phone || '', pageNo: page, area: area || '' })).id;
    const rahim = await c('রহিম স্টোর', 10, '01811223344'), jamal = await c('জামাল ভাই', 11, '01912556677'), karim = await c('করিম উদ্দিন', 12, '01712345678', 'চরপাড়া'), shuvo = await c('শুভ মিয়া', 13, '01610000111'), monir = await c('মনির চাচা', 16, ''), nopage = await c('নতুন লোক', null, '01511111111');
    await f('svc.setOpeningBalance', { customerId: karim, amount: 95000, at: now - 13 * DAY, paperPage: '12', note: '' });
    const sale = (cid, items, paid, ts) => when(ts, () => f('svc.createSale', { customerId: cid, items, paid, method: 'cash' }));
    const s1 = await sale(karim, [{ name: 'চাল', qty: 10, price: 7800, unit: 'kg' }], 0, now - 11 * DAY);
    await when(now - 9 * DAY, () => f('svc.createPayment', { customerId: karim, amount: 50000 }));
    await sale(karim, [{ name: 'তেল', qty: 1, price: 18500 }, { name: 'চিনি', qty: 1, price: 14000 }, { name: 'ডাল', qty: 1, price: 14000 }], 0, now - 6 * DAY);
    await when(now - 2 * DAY, () => f('svc.createPayment', { customerId: karim, amount: 30000, method: 'bkash' }));
    await sale(karim, [{ name: 'সাবান', qty: 2, price: 5000 }, { name: 'ডিম', qty: 12, price: 1750 }], 0, now - 1 * DAY);
    await sale(rahim, [{ name: 'চাল', qty: 1, price: 136000 }], 50000, now - 3600000);
    await sale(shuvo, [{ name: 'চাল', qty: 25, price: 12400 }], 0, now - 20 * DAY);
    await sale(monir, [{ name: 'চা', qty: 1, price: 22000 }], 0, now - DAY);
    await f('svc.setPromise', { id: karim, at: now, amount: 50000 }).catch((e) => console.log('promise', e.message));
    return { rahim, jamal, karim, shuvo, monir, nopage, s1: s1.id };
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

  step('1 · খাতা: the amber "আজ চাইতে হবে" card; the screen lists who and why');
  await boot();
  const P0 = await waitPlan(0);
  must(P0 && P0.on === true && P0.labels.channel === 'বাকির রিমাইন্ডার' && P0.labels.call === 'কল করুন' && P0.labels.got === 'টাকা পেলাম' && P0.labels.later === 'পরে' && P0.labels.list === 'তালিকা দেখুন', 'at start the plan goes to the phone, with the channel "বাকির রিমাইন্ডার" and the buttons কল করুন · টাকা পেলাম · পরে · তালিকা দেখুন');
  await khata();
  await p.waitForSelector('#kpToday');
  const C0 = await p.evaluate(() => { const c = document.querySelector('#kpToday'), cs = getComputedStyle(c), h = document.querySelector('.kh-hero'); return { t: c.innerText.replace(/\s+/g, ' ').trim(), bg: cs.backgroundColor, after: !!(h.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING), h: c.getBoundingClientRect().height }; });
  // (b108: the count is a small badge after the title, no " · ")
  must(/^আজ চাইতে হবে ২ জন করিম উদ্দিন, শুভ মিয়া ৳৪,৮০৫ ›$/.test(C0.t) && C0.bg === 'rgb(255, 244, 217)' && C0.after && C0.h >= 56, `the amber card at the top: "${C0.t}"`);
  await p.screenshot({ path: path.join(OUT, 'b093-1-card.png') });
  await p.click('#kpToday'); await p.waitForSelector('#dlg[open] .rts'); await p.waitForTimeout(400);
  const T0 = await p.$$eval('.rt-row', (r) => r.map((e) => e.querySelector('.rt-open').innerText.replace(/\s+/g, ' ').trim()));
  must(T0.length === 2 && /করিম উদ্দিন আজ দেবে বলেছে ৳৫০০ ৳১,৭০৫$/.test(T0[0]) && /শুভ মিয়া ৳৩,০০০-এর বেশি কখনো দেয়নি · ২০ দিন ৳৩,১০০$/.test(T0[1]), `who and why: ${T0.join(' | ')}`);
  must((await p.$eval('.rts .fs-ht p', (e) => e.textContent)) === '২ জন · মোট ৳৪,৮০৫', 'the head: ২ জন · মোট ৳৪,৮০৫');
  await p.screenshot({ path: path.join(OUT, 'b093-2-today.png') });
  await p.click(`[data-rtk="${seed.shuvo}"]`); await p.waitForTimeout(600);
  must((await p.evaluate(() => window.__opened)).some((u) => /^tel:/.test(u)), 'কল opens the dialer');
  await p.click(`[data-rto="${seed.karim}"]`); await p.waitForSelector(`#kpg[data-kid="${seed.karim}"] .kpg-tbl`);
  must(true, 'a row opens that customer\'s page');

  step('2 · মনে করান: the message from the template; WhatsApp with the page picture, SMS (smsto:), call — each a grey line on the page');
  await boot(); await khata(); await openRemind(seed.karim);
  const M0 = await p.evaluate(() => { const f = document.querySelector('.rms'); return { h: f.querySelector('h2').textContent, msg: f.querySelector('#rmsText').value, due: f.querySelector('.rms-due').innerText.replace(/\s+/g, ' '), ways: [...f.querySelectorAll('.rms-ways button')].map((b) => b.textContent.trim()), chips: [...f.querySelectorAll('[data-rmc]')].map((b) => b.textContent), time: f.querySelector('#rmsTime').value, go: f.querySelector('#rmsGo').textContent.trim(), when: f.querySelector('#rmsWhen').innerText }; });
  must(M0.h === 'বাকির কথা মনে করান' && M0.msg === TPL('করিম উদ্দিন', '১,৭০৫', '১২'), `the message: "${M0.msg}"`);
  must(M0.ways.join('|') === 'WhatsApp|SMS|কল' && M0.chips.join('|') === 'কাল|৩ দিন পরে|সপ্তাহের দিন|তারিখ' && M0.time === '09:00' && M0.go === 'মনে করান ✓' && /^মনে করাব: কাল · /.test(M0.when), `three ways; "আমাকে মনে করিয়ে দিন" কাল · ৩ দিন পর · বার · তারিখ, 9:00 AM (${M0.when})`);
  await p.screenshot({ path: path.join(OUT, 'b093-3-remind.png') });
  await p.fill('#rmsText', M0.msg + ' 🙏');
  await p.click('#rmsWa'); await p.waitForTimeout(1500);
  const sh = ((await RM()).shares || []).slice(-1)[0];
  must(sh && sh.whatsapp && sh.phone === '01712345678' && sh.text === M0.msg + ' 🙏' && sh.size > 20000 && /^khata-p12-/.test(sh.name), 'WhatsApp: the page picture to his number, with the (edited) message');
  await p.click('#rmsSms'); await p.waitForTimeout(700);
  const url = ((await RM()).urls || []).slice(-1)[0];
  must(url === 'smsto:+8801712345678?body=' + encodeURIComponent(M0.msg + ' 🙏'), 'SMS: smsto: with the message written in (no SEND_SMS permission)');
  await p.click('#rmsCall'); await p.waitForTimeout(700);
  must((await p.evaluate(() => window.__opened)).some((u) => u === 'tel:+8801712345678' || /^tel:.*1712345678/.test(u)), 'কল: the dialer');
  await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(1200);
  const grey = await p.$$eval('.kpg-led .lr.kpg-note .kpg-rmsent', (r) => r.map((e) => e.textContent.trim()));
  must(grey.slice(-3).join('|') === 'মনে করানো হয়েছে · WhatsApp|মনে করানো হয়েছে · SMS|বাকির জন্য কল করা হয়েছে', `each reminder sent is a grey line on the page: ${grey.join(' | ')}`);
  const grc = await p.$eval('.kpg-led .lr.kpg-note .kpg-rmsent', (e) => getComputedStyle(e).color);
  must(grc === 'rgb(91, 104, 121)' && (await dueOf(seed.karim)) === 170500, 'grey; no money moves');

  step('3 · "আমাকে মনে করিয়ে দিন": কাল 10:30, দেবে বলেছে ৳৫০০ → the page says so; Android gets the exact time');
  await openRemind(seed.karim);
  await p.click('[data-rmc="wd"]'); await p.waitForTimeout(200);
  const wds = await p.$$eval('[data-wd]', (b) => b.map((x) => x.textContent));
  must(wds.join('|') === 'শনিবার|রবিবার|সোমবার|মঙ্গলবার|বুধবার|বৃহস্পতিবার|শুক্রবার', `বার বেছে নিন: ${wds.join(' ')}`);
  await p.click('[data-wd="5"]'); await p.waitForTimeout(200);
  must(/^মনে করাব: শুক্রবার, /.test(await p.$eval('#rmsWhen', (e) => e.innerText)), 'a weekday: the next শুক্রবার');
  await p.click('[data-rmc="1"]'); await p.selectOption('#rmsTime', '10:30'); await p.fill('#rmsAmt', '500'); await p.waitForTimeout(200);
  const n0 = await plansN();
  await p.click('#rmsGo'); await p.waitForTimeout(1500);
  // (b099) the sheet stays open with the green strip
  const OK = await p.evaluate(() => { const o = document.querySelector('#dlg[open] #rmsOk'); return o && !o.classList.contains('hidden') ? o.innerText.replace(/\s+/g, ' ').trim() : null; });
  must(OK && /^✓ মনে করানো ঠিক হলো: .+ · (সকাল )?১০:৩০( AM)? · ৳৫০০ বাদ দিন$/.test(OK), `set: the sheet stays open, "${OK}"`);
  await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(500);
  const tom = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(10, 30, 0, 0); return d.getTime(); });
  const P1 = await waitPlan(n0);
  const it = P1.items.find((x) => x.cid === seed.karim);
  must(it && it.at === tom && it.title === 'টাকা চাওয়ার সময়: করিম উদ্দিন' && it.body === 'খাতা ১২ · মোট বাকি ৳১,৭০৫ · দেবে বলেছে ৳৫০০' && it.tel === '+8801712345678', `Android gets it: ${it && it.title} · ${it && it.body} at tomorrow 10:30`);
  const HL = await p.$eval('#kpg .kpg-rmline', (e) => e.innerText.replace(/\s+/g, ' ').trim());
  must(/^(🔔 )?মনে করাবে: কাল · ১০:৩০ AM · দেবে বলেছে ৳৫০০ বদলান$/.test(HL) || /^(🔔 )?মনে করাবে: কাল · .*১০:৩০.* · দেবে বলেছে ৳৫০০ বদলান$/.test(HL), `the page head: "${HL}"`);
  const M1 = P1.morning;
  const nine = await p.evaluate(() => { const d = new Date(); d.setHours(9, 0, 0, 0); if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1); return d.getTime(); });
  must(M1.on && M1.at === nine && /^আজ চাইতে হবে: \S+ জন$/.test(M1.title) && M1.lines.some((l) => /^খাতা ১৩ · শুভ মিয়া — ৳৩,১০০ · /.test(l)), `the morning list at 9:00: "${M1.title}" ${M1.lines[0]}`);
  const au = P1.auto.find((x) => x.cid === seed.shuvo);
  must(au && /^শুভ মিয়া (২১|২০) দিন টাকা দেয়নি$/.test(au.title) && /^https:\/\/wa\.me\/8801610000111\?text=/.test(au.wa) && au.tel === '+8801610000111', `"অনেকদিন দেয়নি": "${au && au.title}", with কল and WhatsApp`);
  // the same customer again: one open reminder
  await openRemind(seed.karim);
  must(await p.evaluate(() => document.querySelector('#rmsTime').value === '10:30' && document.querySelector('#rmsAmt').value === '500' && !document.querySelector('#rmsOk').classList.contains('hidden') && /^✓ মনে করানো ঠিক হলো: .+ · (সকাল )?১০:৩০( AM)? · ৳৫০০$/.test(document.querySelector('#rmsOkT').innerText.trim())), 'opening it again shows the reminder that is set');
  await p.evaluate(() => document.querySelector('#dlg').close());

  step('4 · notification taps: টাকা পেলাম → the আদায় sheet; তালিকা দেখুন → আজ চাইতে হবে; পরে → moved');
  await p.evaluate((id) => window.__fl.rmOpen('pay:' + id), seed.karim); await p.waitForTimeout(1200);
  must(!!(await p.$(`#kpg[data-kid="${seed.karim}"]`)) && (await p.evaluate(() => document.querySelector('#dlg').open && /আদায়|বাকি জমা|টাকা নিন/.test(document.querySelector('#dlg').innerText))), 'টাকা পেলাম: his page, the আদায় sheet open');
  await p.evaluate(() => document.querySelector('#dlg').close());
  await p.evaluate(() => window.__fl.rmOpen('today')); await p.waitForSelector('#dlg[open] .rts');
  must(true, 'তালিকা দেখুন: আজ চাইতে হবে');
  await p.evaluate(() => document.querySelector('#dlg').close());
  // "পরে" pressed while the app was closed: taken at the next start
  const later = tom + 3 * 3600000;
  await p.evaluate(([id, to]) => { const s = JSON.parse(localStorage.getItem('fl.test.rm')); s.later = [{ id, to }]; localStorage.setItem('fl.test.rm', JSON.stringify(s)); }, [it.id, later]);
  const n1 = await plansN();
  await boot(); const P2 = await waitPlan(n1);
  must(P2.items.find((x) => x.cid === seed.karim).at === later, '"পরে" from the notification is kept: the reminder moves');

  step('5 · paid what he promised: the reminder closes by itself');
  const n2 = await plansN();
  await p.evaluate((id) => window.fl.call('svc.createPayment', { customerId: id, amount: 50000 }), seed.karim); await p.waitForTimeout(400);
  await boot(); const P3 = await waitPlan(n2);
  must(!P3.items.some((x) => x.cid === seed.karim), 'no reminder for him any more');
  await khata();
  must(!/করিম/.test(await p.$eval('#kpToday', (e) => e.innerText)), 'and he is off "আজ চাইতে হবে"');

  step('6 · আরও → বাকির রিমাইন্ডার: switches, days, limit, পরে, the message; this phone\'s state; the 10-second test');
  await toTab('settings'); await p.click('[data-st="remind"]'); await p.waitForSelector('#rmForm'); await p.waitForTimeout(500);
  const S0 = await p.evaluate(() => ({ h: document.querySelector('#sbody h2').textContent, rows: [...document.querySelectorAll('.rs-row')].map((r) => r.innerText.replace(/\s+/g, ' ').trim()), tpl: document.querySelector('#rmTpl').value, days: document.querySelector('#rmLongDays').value, lim: document.querySelector('#rmOverLimit').value, sn: document.querySelector('#rmSnooze .on').textContent }));
  must(S0.h === 'বাকির রিমাইন্ডার' && S0.days === '১৫' && S0.lim === '3000' && S0.sn === '১ ঘণ্টা পর' && S0.tpl.replace('\n{নম্বর}\n', ' ') /* b116: the payment numbers' own line */ === 'আসসালামু আলাইকুম {নাম} ভাই, {দোকান}-এ আপনার বাকি ৳{বাকি} (খাতা {খাতা})। সুবিধামতো দিয়ে দিবেন। ধন্যবাদ।', 'defaults: ১৫ দিন · ৳৩,০০০ · ১ ঘণ্টা পর · the message');
  must(/^✓ নোটিফিকেশন চালু আছে$/.test(S0.rows[0]) && /^! "অ্যালার্ম ও রিমাইন্ডার" বন্ধ.*চালু করুন$/.test(S0.rows[1]) && /^! ব্যাটারি সেভার .*চালু করুন$/.test(S0.rows[2]) && /^! Xiaomi ফোনে: .*অটো-স্টার্ট.*খুলুন$/.test(S0.rows[3]), `this phone: ${S0.rows.join(' | ')}`);
  await p.screenshot({ path: path.join(OUT, 'b093-4-settings.png') });
  await p.click('#rmTest'); await p.waitForTimeout(600);
  const T1 = ((await RM()).tests || []).slice(-1)[0];
  must(T1 && T1.title === 'পরীক্ষার রিমাইন্ডার' && /এই ফোনে বাকির রিমাইন্ডার কাজ করছে/.test(T1.body) && /১০ সেকেন্ড অপেক্ষা করুন/.test(await p.textContent('#rmTestMsg')), 'পরীক্ষা: a reminder in 10 seconds');
  await p.fill('#rmLongDays', '৩০'); await p.fill('#rmOverLimit', '5000'); await p.click('#rmSnooze [data-v="0"]');
  const n3 = await plansN();
  await p.click('#rmSave'); await p.waitForTimeout(1500);
  const P4 = await waitPlan(n3);
  const ta = await p.evaluate(() => window.fl.call('svc.todayAsk', {}));
  must(P4.snooze === 0 && P4.cfg === undefined && ta.cfg.longDays === 30 && ta.cfg.overLimit === 500000 && !ta.rows.some((r) => r.id === seed.shuvo), 'saved: ৩০ দিন, ৳৫,০০০, পরের সকালে — Android has it; শুভ is off today\'s list');
  await p.click('#rmOn'); const n4 = await plansN(); await p.click('#rmSave'); await p.waitForTimeout(1500);
  must((await waitPlan(n4)).on === false, 'off: Android cancels them all');
  await p.waitForSelector('#rmOn'); await p.click('#rmOn'); await p.fill('#rmLongDays', '15'); await p.fill('#rmOverLimit', '3000'); await p.click('#rmSave'); await p.waitForTimeout(1200);
  // notifications off on the phone: one sheet with the one button
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('fl.test.rm')); s.notif = false; localStorage.setItem('fl.test.rm', JSON.stringify(s)); });
  await khata(); await openRemind(seed.shuvo); await p.click('[data-rmc="3"]'); await p.click('#rmsGo'); await p.waitForTimeout(1500);
  must(!!(await p.$('#dlg[open] .rms')), 'notifications off: the remind sheet still stays open'); // (b099: asked once it closes)
  await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(800);
  must(/নোটিফিকেশন বন্ধ আছে/.test(await p.$eval('#dlg[open] .rmask', (e) => e.innerText)), 'notifications off: "নোটিফিকেশন বন্ধ আছে" with চালু করুন');
  const asks0 = (await RM()).asks; await p.click('#rmAskGo'); await p.waitForTimeout(500);
  must((await RM()).asks === asks0 + 1, 'চালু করুন asks Android (POST_NOTIFICATIONS)');
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('fl.test.rm')); s.notif = true; localStorage.setItem('fl.test.rm', JSON.stringify(s)); });
  const actTxt = await p.evaluate(async () => { [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'settings').click(); await new Promise((r) => setTimeout(r, 600)); document.querySelector('[data-st="activity"]').click(); await new Promise((r) => setTimeout(r, 1200)); return [...document.querySelectorAll('.actlog .act')].map((e) => e.innerText.replace(/\s+/g, ' ')).join(' ## '); });
  must(/মনে করানো হয়েছে: করিম উদ্দিন · WhatsApp-এ · মোট বাকি ৳১,৭০৫/.test(actTxt) && /রিমাইন্ডার দেওয়া হয়েছে: করিম উদ্দিন · কাল · .* · দেবে বলেছে ৳৫০০|রিমাইন্ডার দেওয়া হয়েছে: করিম উদ্দিন · .* · দেবে বলেছে ৳৫০০/.test(actTxt), 'কাজের ইতিহাস: reminders sent and set');

  step('7 · 360/412 · light/night · bn/en: the card, the মনে করান sheet, the today screen, the settings fit');
  for (const [vw, vh] of [[360, 780], [412, 915]]) for (const theme of ['light', 'dark']) for (const lang of ['bn', 'en']) {
    await p.setViewportSize({ width: vw, height: vh });
    await p.evaluate(async ([th, lg]) => { await window.fl.call('local.set', { theme: th, lang: lg }); }, [theme, lang]); await p.waitForTimeout(1200);
    await boot(); await khata(); await p.waitForSelector('#kpToday');
    const tag = `${vw}x${vh}-${theme === 'light' ? 'day' : 'night'}-${lang}`;
    const fits = (sel) => p.evaluate((s) => { const root = document.querySelector(s); if (!root) return 'missing ' + s; const bad = [...root.querySelectorAll('button, input, textarea, b, small, span')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1 || (b.tagName === 'SPAN' && b.scrollWidth > b.clientWidth + 1 && getComputedStyle(b).overflow === 'hidden')); }).map((b) => b.className || b.tagName); const tooSmall = [...root.querySelectorAll('button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height < 40 && !b.classList.contains('linkish') && !b.classList.contains('sx-x'); }).map((b) => (b.className || b.id) + ':' + Math.round(b.getBoundingClientRect().height)); return bad.length || tooSmall.length ? JSON.stringify({ bad: bad.slice(0, 4), tooSmall: tooSmall.slice(0, 4) }) : 'ok'; }, sel);
    const card = await p.evaluate(() => { const c = document.querySelector('#kpToday'); return { t: c.innerText.replace(/\s+/g, ' '), bg: getComputedStyle(c).backgroundColor, fit: c.scrollWidth <= c.clientWidth + 1 && c.getBoundingClientRect().right <= innerWidth }; });
    must(card.fit && (lang === 'bn' ? /^আজ চাইতে হবে [০-৯]+ জন/ : /^Ask today [0-9]+ (people|person)/).test(card.t), `${tag}: the card "${card.t}"`);
    if (theme === 'dark') must(card.bg === 'rgb(42, 36, 16)', `${tag}: night amber card #2A2410 (${card.bg})`);
    await p.screenshot({ path: path.join(OUT, `b093-${tag}-1.png`) });
    await p.click('#kpToday'); await p.waitForSelector('#dlg[open] .rts'); await p.waitForTimeout(300);
    const r1 = await fits('.rts'); must(r1 === 'ok', `${tag}: আজ চাইতে হবে fits (${r1})`);
    await p.screenshot({ path: path.join(OUT, `b093-${tag}-2.png`) });
    await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(300);
    await openRemind(seed.shuvo);
    const r2 = await fits('.rms'); const msg = await p.$eval('#rmsText', (e) => e.value);
    must(r2 === 'ok' && (lang === 'bn' ? /^আসসালামু আলাইকুম শুভ মিয়া ভাই/ : /^আসসালামু আলাইকুম শুভ মিয়া ভাই|^Assalamu alaikum/).test(msg), `${tag}: the মনে করান sheet fits (${r2})`);
    await p.screenshot({ path: path.join(OUT, `b093-${tag}-3.png`) });
    await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(300);
    await toTab('settings'); await p.click('[data-st="remind"]'); await p.waitForSelector('#rmForm'); await p.waitForTimeout(400);
    const r3 = await fits('#sbody'); must(r3 === 'ok', `${tag}: the settings page fits (${r3})`);
    await p.screenshot({ path: path.join(OUT, `b093-${tag}-4.png`), fullPage: true });
  }
  await p.evaluate(() => window.fl.call('local.set', { theme: 'light', lang: 'bn' }));
  must(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await browser.close();
}
main().then(() => { console.log('\nb093 passed'); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
