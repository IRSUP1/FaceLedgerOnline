#!/usr/bin/env node
/*
 * b101 — page numbers as a quiet tag: the khata list (names first, no gap rows, no go-to row, বাকি বেশি first),
 * search by number (that page on top / "পাতা N খালি"), the page field with the swap, খাতার নিয়ম.
 *   node test/b101.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-101-'));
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
    const c = async (name, page, phone, area) => (await f('svc.createCustomer', { name, phone: phone || '', pageNo: page, area: area || '' })).id;
    const karim = await c('করিম উদ্দিন', 12, '01711223344', 'চরপাড়া'), rahim = await c('রহিম স্টোর', 11, '01811223344'), salma = await c('সালমা বেগম', 13, ''), joynal = await c('জয়নাল আবেদীন', 10, ''), rafiq = await c('রফিক ১২ নং গলি', 4, '01912000000');
    const sale = (cid, price, ts) => when(ts, () => f('svc.createSale', { customerId: cid, items: [{ name: 'চাল', qty: 1, price }], paid: 0, method: 'cash' }));
    await sale(karim, 170500, now - 20 * DAY); await when(now - 12 * DAY, () => f('svc.createPayment', { customerId: karim, amount: 500, method: 'cash' })); await sale(karim, 500, now - 12 * DAY);
    await sale(rahim, 86000, now - 6 * DAY); await when(now - 5 * DAY, () => f('svc.createPayment', { customerId: rahim, amount: 0 + 100, method: 'cash' })).catch(() => {}); await sale(rahim, 100, now - 5 * DAY);
    await sale(salma, 50000, now - 60000);
    await sale(rafiq, 22000, now - 7 * DAY);
    await when(now - 3 * H, () => f('svc.createQuickBaki', { amount: 30000, amountSale: true, tag: '' }));
    await when(now - 2 * H, () => f('svc.createQuickBaki', { amount: 23000, amountSale: true, tag: '' }));
    const mon9 = (() => { const d = new Date(now); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d.getTime(); })();
    await f('svc.addReminder', { customerId: karim, at: mon9 });
    return { karim, rahim, salma, joynal, rafiq, mon9 };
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



  const L = () => p.evaluate(() => {
    const el = document.querySelector('#v-khata');
    const rows = [...el.querySelectorAll('#khList .kp-row')].map((r) => ({ id: r.dataset.open, name: r.querySelector('.kp-l1 b').textContent, tag: (r.querySelector('.kp-tag') || {}).textContent || '', when: r.querySelector('.kp-when').textContent, r: r.querySelector('.kp-r').innerText.replace(/\s+/g, ' ').trim(), rem: ((r.querySelector('.kp-rem') || {}).innerText || '').replace(/\s+/g, ' ').trim(), nameCut: (() => { const b = r.querySelector('.kp-l1 b'); return b.scrollWidth > b.clientWidth + 1 && getComputedStyle(b).textOverflow !== 'ellipsis'; })() }));
    const tag = el.querySelector('.kp-tag'), tcs = tag && getComputedStyle(tag);
    const s = el.querySelector('.kp-find .kh-search'), nb = el.querySelector('#kpNew');
    return { hero: el.querySelector('.kh-hero-n').innerText.replace(/\s+/g, ' ').trim(), rows, chips: [...el.querySelectorAll('[data-kps]')].map((b) => b.textContent + (b.classList.contains('on') ? '*' : '')),
      gaps: el.querySelectorAll('.kp-gap, .kp-jump, .kp-giveall, .kp-none-h, #kpGo').length, ph: el.querySelector('#khSearch').placeholder, sH: s && Math.round(s.getBoundingClientRect().height), nH: nb && Math.round(nb.getBoundingClientRect().height), nT: nb && nb.textContent,
      tag: tcs && { bg: tcs.backgroundColor, c: tcs.color, fs: tcs.fontSize, r: tcs.borderTopLeftRadius, ws: tcs.whiteSpace },
      quick: (() => { const q = el.querySelector('#khQuick'); return q && { open: q.classList.contains('open'), t: q.querySelector('#kqToggle').innerText.replace(/\s+/g, ' ').trim(), h: Math.round(q.getBoundingClientRect().height), bd: getComputedStyle(q).borderTopStyle }; })(),
      order: [...el.querySelectorAll('.kh-hero, .kp-find, .kh-sort, #khQuick, #khList')].map((e) => e.className.split(' ')[0] || e.id),
      over: document.documentElement.scrollWidth > innerWidth, find: !!document.querySelector('#khFind') && getComputedStyle(document.querySelector('#khFind')).display !== 'none' };
  });
  step('1 · the khata list: names first, a small পাতা tag, no gap / go-to rows, বাকি বেশি first');
  for (const [vw, vh] of [[360, 780], [320, 640]]) for (const theme of ['light', 'dark']) for (const lang of ['bn', 'en']) {
    if (vw === 320 && theme === 'dark') continue;
    const tag = `${vw}-${theme === 'light' ? 'day' : 'night'}-${lang}`, bn = lang === 'bn';
    await p.setViewportSize({ width: vw, height: vh });
    await p.evaluate(async ([th, lg]) => { await window.fl.call('local.set', { theme: th, lang: lg }); }, [theme, lang]); await p.waitForTimeout(900);
    await boot(); await khata();
    const A = await L();
    must(A.hero === (bn ? '৫ জনের মধ্যে ৪ জনের কাছে বাকি + ২টি নাম ছাড়া' : '4 of 5 customers owe + 2 nameless') /* b136: one sentence, the nameless under it */, `${tag}: summary "${A.hero}"`);
    must(A.gaps === 0 && !A.find && A.ph === (vw < 340 ? (bn ? 'নাম, ফোন, খাতা নং' : 'Name, phone, khata') : (bn ? 'নাম, ফোন বা খাতা নম্বর' : 'Name, phone or khata no.')) && A.sH === 48 /* b111: the search field is 48 */ && A.nH === 48 /* b136: as high as the field */ && A.nT === (bn ? '+ নতুন' : '+ New'), `${tag}: no go-to / gap / banner rows, no header 🔍; search + "${A.nT}" both ${A.sH}/${A.nH}`);
    must(A.chips.join('|') === (bn ? 'খাতা নং|বাকি*|সাম্প্রতিক|নাম' : 'Khata no.|Baki*|Recent|Name') /* b136: the bar's order and names */, `${tag}: chips ${A.chips.join(' · ')}`);
    must(A.order.join(' ') === 'kh-hero kp-find kh-sort kh-quick kh-list', `${tag}: order ${A.order.join(' → ')}`);
    must(A.quick && !A.quick.open && A.quick.bd === 'dashed' && A.quick.h <= 80 && (bn ? /^\? নাম ছাড়া বাকি · ২টি চাপ দিয়ে নাম যোগ করুন ৳৫৩০ ›$/ : /^\? Nameless baki · 2 Tap to add a name ৳530 ›$/).test(A.quick.t), `${tag}: nameless in one line "${A.quick && A.quick.t}" (${A.quick && A.quick.h}px)`);
    must(A.rows.map((r) => r.id).join() === [seed.karim, seed.rahim, seed.salma, seed.rafiq, seed.joynal].join(), `${tag}: বাকি বেশি: ${A.rows.map((r) => r.name).join(', ')}`);
    const k = A.rows[0], j = A.rows[4], sa = A.rows[2];
    must(k.tag === (bn ? 'খাতা ১২' : 'Khata 12') && k.r === (bn ? '৳১,৭০৫ কল' : '৳1,705 Call') && (bn ? /^\S+ ৯টা$/ : /^\S+ 9 AM$/).test(k.rem) /* b136: its own line */ && (bn ? /^১২ দিন আগে দিয়েছে$/ : /^Paid 12 days ago$/).test(k.when), `${tag}: করিম: "${k.tag}" · "${k.when}" · "${k.r}" · "${k.rem}"`);
    must(sa.when === (bn ? 'আজ নিয়েছে' : 'Took today') && j.when === (bn ? 'কিছু দেয়নি' : 'Never paid') && j.r === (bn ? 'বাকি নেই' : 'No baki') && A.rows.every((r) => !r.nameCut) && !A.over, `${tag}: "${sa.when}" · "${j.when}" "${j.r}"; nothing spills`);
    must(A.tag.bg === 'rgba(0, 0, 0, 0)' && parseFloat(A.tag.fs) >= 14, `${tag}: the page number is plain text, ${A.tag.fs} (b136)`);
    await p.screenshot({ path: path.join(OUT, `b101-${tag}-list.png`) });
  }
  await p.setViewportSize({ width: 360, height: 780 });
  await p.evaluate(async () => { await window.fl.call('local.set', { theme: 'light', lang: 'bn' }); }); await p.waitForTimeout(800);
  await boot(); await khata();
  await p.click('[data-kps="name"]'); await p.waitForTimeout(300);
  await boot(); await khata();
  must((await L()).chips.find((x) => x.endsWith('*')) === 'নাম*', 'the chosen sort is remembered');
  await p.click('[data-kps="due"]'); await p.waitForTimeout(300);
  await p.click('#kqToggle'); await p.waitForTimeout(300);
  must(await p.evaluate(() => document.querySelector('#khQuick').classList.contains('open') && document.querySelectorAll('#khQuick .kq-row').length === 2), 'tapping the nameless line opens its list');

  step('2 · search: ১২ / 12 → page 12 on top, then name / phone matches; an unused number → "খাতা ৯৯ খালি"');
  for (const q of ['১২', '12']) {
    await p.fill('#khSearch', q); await p.waitForTimeout(400);
    const S2 = await p.evaluate(() => { const h = document.querySelector('#khList .kp-hit'); return { hit: h && h.innerText.replace(/\s+/g, ' ').trim(), first: document.querySelector('#khList').firstElementChild.className, label: (document.querySelector('.kp-mlabel') || {}).textContent, rows: [...document.querySelectorAll('#khList .kp-row')].map((r) => r.querySelector('.kp-l1 b').textContent + '|' + ((r.querySelector('.kp-tag') || {}).textContent || '')), bg: h && getComputedStyle(h).backgroundColor, pg: h && getComputedStyle(h.querySelector('.kp-hit-pg')).backgroundColor }; });
    must(/^kp-hit/.test(S2.first) && /^খাতা ১২ করিম উদ্দিন ০১৭১১-?২২৩৩৪৪ · চরপাড়া ৳১,৭০৫ খুলুন ›$/.test(S2.hit) && S2.bg === 'rgb(255, 247, 227)' && S2.pg === 'rgb(30, 58, 95)' && S2.label === 'নাম বা ফোনে মিল' && S2.rows.join() === 'রফিক ১২ নং গলি|খাতা ৪', `"${q}": "${S2.hit}"; then "${S2.label}": ${S2.rows.join(', ')}`);
  }
  await p.screenshot({ path: path.join(OUT, 'b101-search12.png') });
  await p.click('#khList .kp-hit'); await p.waitForSelector(`#kpg[data-kid="${seed.karim}"]`); await p.waitForTimeout(500);
  must(true, 'the card opens page 12');
  await khata(); await p.fill('#khSearch', '৯৯'); await p.waitForTimeout(400);
  const E2 = await p.evaluate(() => { const e = document.querySelector('#khList .kp-hit.empty'); return e && e.innerText.replace(/\s+/g, ' ').trim(); });
  must(E2 === 'খাতা ৯৯ খালি — নতুন কাস্টমার লিখবেন? + নতুন', `an unused number: "${E2}"`);
  await p.click('#khList [data-knew]'); await p.waitForSelector('#dlg[open] .kn'); await p.waitForTimeout(300);
  must(await p.$eval('.kn [name=pageno]', (e) => e.value) === '৯৯', '"+ নতুন" opens the new customer sheet with page ৯৯');
  await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(200);
  await p.fill('#khSearch', 'সালমা'); await p.waitForTimeout(400);
  must(await p.evaluate(() => !document.querySelector('#khList .kp-hit') && [...document.querySelectorAll('#khList .kp-row')].length === 1), 'a name searches names as before (no page card)');
  await p.fill('#khSearch', ''); await p.waitForTimeout(300);

  step('3 · the page field: taken → the red box with the swap link; save blocked; swap on save, logged');
  await khata(); await pageOpen(seed.karim); await p.click('#kpg [data-act="edit"]'); await p.waitForSelector('#dlg[open] [name=pageno]'); await p.waitForTimeout(300);
  const F3 = await p.evaluate(() => [...document.querySelectorAll('#dlg[open] form label > span:first-child')].slice(0, 4).map((x) => x.textContent.replace(' *', '')));
  const help = await p.$eval('#dlg[open] .pg-help', (e) => e.textContent);
  must(F3.join('|') === 'নাম|মোবাইল|গ্রাম / এলাকা|খাতা নং' || (F3[0] === 'নাম' && F3[3] === 'খাতা নং'), `fields: ${F3.join(' · ')}`);
  must(help === 'কাগজের খাতা থেকে আনলে সেই পাতার নম্বরটাই খাতা নং হিসেবে দিন। না দিলে অ্যাপ নিজেই পরের নম্বর দেবে।', 'the help text');
  await p.fill('#dlg[open] [name=pageno]', '৪'); await p.waitForTimeout(600);
  const B3 = await p.evaluate(() => { const b = document.querySelector('#edPErr'); return { t: b.innerText.replace(/\s+/g, ' ').trim(), cls: b.className, bg: getComputedStyle(b).backgroundColor, link: !!b.querySelector('.pg-swap') }; });
  must(B3.t === 'খাতা ৪ আগে থেকে “রফিক ১২ নং গলি”-এর। অন্য নম্বর দিন, অথবা দুজনের নম্বর বদলে দিন' && B3.bg === 'rgb(253, 236, 236)' && B3.link, `taken: "${B3.t}"`);
  await p.click('#dlg[open] button[type=submit], #dlg[open] .dlg-foot .primary'); await p.waitForTimeout(700);
  const still = await p.evaluate((id) => window.fl.call('svc.listCustomers').then((l) => l.find((c) => c.id === id).page_no), seed.karim);
  must(await p.evaluate(() => !!document.querySelector('#dlg[open] [name=pageno]')) && still === 12, 'save is blocked while it is taken');
  await p.click('#edPErr .pg-swap'); await p.waitForTimeout(600);
  const W3 = await p.$eval('#edPErr', (e) => e.innerText.replace(/\s+/g, ' ').trim());
  must(W3 === 'রাখলে দুজনের নম্বর বদলাবে: “রফিক ১২ নং গলি” পাবেন খাতা ১২।', `swap chosen: "${W3}"`);
  await p.click('#dlg[open] button[type=submit], #dlg[open] .dlg-foot .primary'); await p.waitForTimeout(900);
  const P3 = await p.evaluate(([a, b]) => window.fl.call('svc.listCustomers').then((l) => [l.find((c) => c.id === a).page_no, l.find((c) => c.id === b).page_no]), [seed.karim, seed.rafiq]);
  const AU = await p.evaluate(() => window.fl.call('svc.auditLog', { limit: 20 }).then((r) => r.filter((x) => x.action === 'page.swap').map((x) => x.detail)));
  must(P3[0] === 4 && P3[1] === 12 && AU.length === 1 && /"page":4/.test(AU[0]) && /"otherPage":12/.test(AU[0]), `swapped: করিম ${P3[0]}, রফিক ${P3[1]}; logged ${AU[0]}`);
  await p.evaluate(() => { if (document.querySelector('#dlg').open) document.querySelector('#dlg').close(); }); await p.waitForTimeout(300);
  // new customer: page taken → swap: the other gets the smallest free page
  await khata(); await p.click('#kpNew'); await p.waitForSelector('#dlg[open] .kn'); await p.waitForTimeout(300);
  const pre = await p.$eval('.kn [name=pageno]', (e) => e.value);
  must(pre === '১', `a new customer: the smallest free page filled in (${pre})`);
  await p.fill('.kn [name=name]', 'নতুন ভাই'); await p.fill('.kn [name=pageno]', '১১'); await p.waitForTimeout(500);
  await p.click('#knGo'); await p.waitForTimeout(600);
  must(await p.evaluate(() => !!document.querySelector('#dlg[open] .kn') && /রহিম স্টোর/.test(document.querySelector('#knHint').innerText)), 'new customer: taken page blocks "খাতা খুলুন"');
  await p.click('#knHint .pg-swap'); await p.waitForTimeout(500); await p.click('#knGo'); await p.waitForTimeout(1200);
  const P3b = await p.evaluate((r) => window.fl.call('svc.listCustomers').then((l) => [l.find((c) => c.name === 'নতুন ভাই').page_no, l.find((c) => c.id === r).page_no]), seed.rahim);
  must(P3b[0] === 11 && P3b[1] === 1, `new customer took 11; রহিম moved to the smallest free page (${P3b.join(', ')})`);

  step('4 · খাতার নিয়ম: hide the tags (numbers kept), auto-number off / on; from the list ⋮ too');
  await toTab('settings'); await p.click('[data-st="khrules"]'); await p.waitForSelector('#ksShow'); await p.waitForTimeout(400);
  const K4 = await p.evaluate(() => ({ t: [...document.querySelectorAll('.ks-t')].map((x) => x.innerText.replace(/\s+/g, ' ').trim()), on: [document.querySelector('#ksShow').checked, document.querySelector('#ksAuto').checked], prev: document.querySelectorAll('.ks-prev .kp-row').length, ph: (document.querySelector('.ks-ph') || {}).textContent }));
  must(K4.t[0] === 'খাতা নম্বর দেখান বন্ধ করলে তালিকায় খাতা নম্বর দেখাবে না। নম্বর মুছে যাবে না।' && /^নতুন কাস্টমারে নিজে নম্বর দিন পরের খালি নম্বর: খাতা ২$/.test(K4.t[1]) && K4.on.join() === 'true,true' && K4.prev === 4 && K4.ph === 'চালু থাকলে তালিকা এমন দেখাবে', `rules: ${K4.t.join(' / ')} · preview ${K4.prev} rows`);
  await p.click('#ksShow'); await p.waitForTimeout(900);
  const K4b = await p.evaluate(() => ({ ph: document.querySelector('.ks-ph').textContent, tags: document.querySelectorAll('.ks-prev .kp-tag').length }));
  must(K4b.ph === 'বন্ধ থাকলে তালিকা এমন দেখাবে' && K4b.tags === 0, 'off: the preview has no tags');
  await p.screenshot({ path: path.join(OUT, 'b101-rules.png') });
  await boot(); await khata();
  const A4 = await L();
  const nums = await p.evaluate(() => window.fl.call('svc.listCustomers').then((l) => l.filter((c) => c.page_no).length));
  must(A4.rows.every((r) => !r.tag) && !A4.chips.some((x) => /পাতা/.test(x)) && nums === 6, `off: no tags, no পাতা chip; numbers kept (${nums})`);
  await p.fill('#khSearch', '১২'); await p.waitForTimeout(400);
  must(await p.evaluate(() => /রফিক/.test((document.querySelector('#khList .kp-hit') || {}).innerText || '')), 'number search still works');
  await p.fill('#khSearch', ''); await p.waitForTimeout(200);
  await pageOpen(seed.rafiq);
  must(/^খাতা ১২/.test(await p.$eval('#crumbPage', (e) => e.textContent.trim())), 'the khata page still shows খাতা ১২');
  await khata();
  await p.evaluate(() => window.fl.call('svc.saveSettings', { key: 'khata', value: { autoPage: 'false' } })); await boot(); await khata();
  await p.click('#kpNew'); await p.waitForSelector('#dlg[open] .kn'); await p.waitForTimeout(300);
  must(await p.$eval('.kn [name=pageno]', (e) => e.value) === '', 'auto off: no number filled in');
  await p.fill('.kn [name=name]', 'নম্বরহীন'); await p.click('#knGo'); await p.waitForTimeout(1200);
  must((await p.evaluate(() => window.fl.call('svc.listCustomers').then((l) => l.find((c) => c.name === 'নম্বরহীন').page_no))) == null, 'auto off: saved without a page');
  await p.evaluate(() => window.fl.call('svc.saveSettings', { key: 'khata', value: { autoPage: 'true', showPages: 'true' } })); await boot(); await khata();
  must((await L()).rows.some((r) => r.tag), 'on again: the tags are back');
  const menu = await p.evaluate(() => (window.__fl.S.hdrItems || []).map((x) => x.label));
  must(menu.includes('খাতার নিয়ম'), `the list ⋮ has খাতার নিয়ম (${menu.join(' · ')})`);
  must(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await browser.close();
}
main().then(() => { console.log('\nb101 passed'); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
