#!/usr/bin/env node
/*
 * b098 — the khata page as khata_page_reference.html: the band (.topfix), the ledger (.scroll) with every line type,
 * the new-line row (.nl), the fixed bottom (.kfoot + .ksub); 320 / 360 / 412 · light / night · bn / en.
 *   node test/b098.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-98-'));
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
  await p.evaluate(() => { try { localStorage.setItem('fl.vnTipSeen', '1'); localStorage.setItem('fl.vnTip', '1'); localStorage.setItem('fl.kpSwipeHint2', '1'); /* (b126: the tips have their own test) */ } catch (e) { /* */ } });

  const lines = () => p.evaluate(() => window.__flKhata.lines);
  const rowTxt = (id) => p.$eval(`.kpg-tbl tr[data-ke="${id}"]`, (e) => e.innerText.replace(/\s+/g, ' ').trim());
  const reopen = async (id) => { await boot(); await khata(); await pageOpen(id); };
  const tapLine = async (id) => { await p.$eval(`.kpg-tbl tr[data-ke="${id}"] td.kd`, (e) => e.click()); await p.waitForSelector('#dlg[open] .kle'); await p.waitForTimeout(350); };
  const lastId = async () => (await lines()).slice(-1)[0].id;
  const writeLine = async (kind, what, amount) => {
    await p.$eval(`#kpgNew [data-kn="${kind}"]`, (b) => { if (!b.classList.contains('on')) b.click(); }); await p.waitForTimeout(250);
    await p.fill('#kpnWhat', what || ''); if (kind !== 'note') await p.fill('#kpnAmt', String(amount));
  };




  // the reference page's own lines, with real data (৳১,৯৯৬ at the end, as in the reference)
  await boot();
  const R = await p.evaluate(async () => {
    const f = window.fl.call, real = Date.now, DAY = 86400000;
    const when = async (ts, fn) => { Date.now = () => ts; try { return await fn(); } finally { Date.now = real; } };
    const now = real(), at = (d) => { const x = new Date(now); x.setDate(x.getDate() - d); x.setHours(11, 0, 0, 0); return x.getTime(); };
    const k = (await f('svc.createCustomer', { name: 'করিম আলী', phone: '01712345679', pageNo: 22, area: 'চরপাড়া' })).id;
    await f('svc.setOpeningBalance', { customerId: k, amount: 95000, at: at(14), paperPage: '22', note: '' });
    await when(at(12), () => f('svc.lineWrite', { customerId: k, kind: 'gave', amount: 78000, what: 'চাল ১০ কেজি' }));
    await when(at(10), () => f('svc.createPayment', { customerId: k, amount: 50000 }));
    const fx = await when(at(7), () => f('svc.lineWrite', { customerId: k, kind: 'gave', amount: 46500, what: 'তেল, চিনি, ডাল' }));
    await f('line.edit', { id: fx.id, amount: 45600, pin: '1234' });
    await when(at(4), () => f('svc.lineWrite', { customerId: k, kind: 'note', what: 'বৃহস্পতিবার দেবে বলেছে' }));
    const cut = await when(at(3), () => f('svc.lineWrite', { customerId: k, kind: 'got', amount: 30000, what: 'বিকাশে পেলাম' }));
    await f('line.cut', { id: cut.id, pin: '1234' });
    await when(at(2), () => f('svc.lineWrite', { customerId: k, kind: 'gave', amount: 31000, what: 'সাবান ২, ডিম ১২' }));
    await f('svc.setPromise', { id: k, at: now, amount: 50000 });
    // a 40-line page
    const long = (await f('svc.createCustomer', { name: 'লম্বা খাতা', pageNo: 23 })).id;
    for (let i = 0; i < 40; i++) await f('svc.lineWrite', { customerId: long, kind: i % 4 === 3 ? 'got' : 'gave', amount: 2000 + i * 100, what: `লাইন ${i + 1}` });
    // overpaid
    const o = (await f('svc.createCustomer', { name: 'বেশি দিয়েছে', pageNo: 24 })).id;
    await f('svc.lineWrite', { customerId: o, kind: 'gave', amount: 199600 }); await f('svc.lineWrite', { customerId: o, kind: 'got', amount: 210000, what: 'বেশি দিয়ে গেছে' });
    return { k, cut: cut.id, fx: fx.id, long, o };
  });
  const rows = () => p.evaluate(() => [...document.querySelectorAll('#kpg .kpg-led > .lr:not(.lh), #kpg .kpg-led > .mon')].map((r) => r.classList.contains('mon') ? 'mon:' + r.textContent : [r.className.replace(/\s+/g, '.'), ...[...r.children].map((c) => c.innerText.replace(/\s+/g, ' ').trim())].join(' | ')));
  for (const [vw, vh] of [[360, 780], [320, 640], [412, 915]]) for (const theme of ['light', 'dark']) for (const lang of ['bn', 'en']) {
    const tag = `${vw}-${theme === 'light' ? 'day' : 'night'}-${lang}`;
    step(tag);
    await p.setViewportSize({ width: vw, height: vh });
    await p.evaluate(async ([th, lg]) => { await window.fl.call('local.set', { theme: th, lang: lg }); }, [theme, lang]); await p.waitForTimeout(900);
    await boot(); await khata(); await pageOpen(R.k); await p.waitForTimeout(900);
    const Z = await p.evaluate(() => { const r = (q) => { const b = document.querySelector(q).getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom)]; }; return { top: r('#kpg .topfix'), mid: r('#kpg .scroll'), foot: r('#kpg .kfoot'), sub: r('#kpg .ksub'), nav: r('#nav'), docOver: document.documentElement.scrollWidth > innerWidth }; });
    must(Z.top[1] <= Z.mid[0] + 1 && Z.mid[1] <= Z.foot[0] + 1 && Z.foot[1] <= Z.sub[0] + 1 && Z.sub[1] <= Z.nav[0] + 1 && !Z.docOver, `${tag}: band ${Z.top} · ledger ${Z.mid} · buttons ${Z.foot} · actions ${Z.sub} · nav from ${Z.nav[0]}`);
    if (lang === 'bn') {
      const L = await rows();
      const want = [/^mon:\S+ ২০২৬$/, /^lr\.kp-openl \| [০-৯]+ \| পুরোনো খাতা থেকে ৳৯৫০ \(কাগজের পাতা ২২\) \| {2}\| {2}\| ৳৯৫০$/, /^lr \| [০-৯]+ \| চাল ১০ কেজি \| ৳৭৮০ \| {2}\| ৳১,৭৩০$/, /^mon:\S+ ২০২৬$/, /^lr \| [০-৯]+ \| টাকা পেলাম \(ক্যাশ\) \| {2}\| ৳৫০০ \| ৳১,২৩০$/,
        /^lr\.fixed \| [০-৯]+ \| তেল, চিনি, ডাল ✎ বদলানো · আজ .+ · করিম \| ৳৪৬৫ ৳৪৫৬ \| {2}\| ৳১,৬৮৬$/, /^lr\.nte\.kpg-note \| [০-৯]+ \| ✎ বৃহস্পতিবার দেবে বলেছে \| {2}\| {2}\| $/, /^lr\.cutl\.cut \| [০-৯]+ \| .+ ✂ কাটা হয়েছে · মালিক · PIN \| {2}\| ৳৩০০ \| $/, /^lr\.last \| [০-৯]+ \| সাবান ২, ডিম ১২ \| ৳৩১০ \| {2}\| ৳১,৯৯৬$/];
      const CR = await p.evaluate(() => { const n = document.querySelector('#crumbPage .kpg-cn'), c = document.querySelector('#crumbPage .kpg-cp'); return { t: document.querySelector('#crumbPage').innerText, cp: getComputedStyle(c).fontSize, cn: getComputedStyle(n).fontSize, ml: getComputedStyle(n).marginLeft }; });
      must(CR.t === 'খাতা ২২ করিম আলী' && CR.cp === '19px' && CR.cn === '14px' && CR.ml === '5px', `${tag}: the title as the reference: ${JSON.stringify(CR)}`);
      const Lr = L.filter((x) => !/^mon:|kp-blank/.test(x)), Wr = want.filter((w) => !/mon/.test(String(w))); must(L.some((x) => /^mon:/.test(x)) && Lr.length === Wr.length && Wr.every((w, i) => w.test(Lr[i])), `${tag}: the reference's lines with real data:\n      ${L.join('\n      ')}`);
    }
    const S = await p.evaluate(() => { const g = (q, prop) => getComputedStyle(document.querySelector(q))[prop]; const struck = (q) => getComputedStyle(document.querySelector(q)).textDecorationLine;
      return { cols: getComputedStyle(document.querySelector('#kpg .lr')).gridTemplateColumns, badge: g('#kpg .ptop>div:first-child', 'backgroundColor'), total: g('#kpg .pbig b', 'color'), call: g('#kpg .ca.call', 'backgroundColor'), rem: g('#kpg .ca.rem', 'backgroundColor'), wa: g('#kpg .ca.wa2', 'borderTopColor'), margin: g('#kpg .lr .c1', 'borderRightColor'), last: g('#kpg .lr.last .c5', 'backgroundColor'), lastc: g('#kpg .lr.last .c5', 'color'), lh: g('#kpg .lr.lh', 'backgroundColor'), mon: g('#kpg .mon', 'backgroundColor'), ob: g('#kpg .ob', 'backgroundColor'), cutS: struck('#kpg .cutl .c2 s'), cutA: struck('#kpg .cutl .c4 s'), fixS: struck('#kpg .lr.fixed .c3 s'), fx: g('#kpg .lr.fixed .fx', 'color'), cutfx: g('#kpg .cutl .fx', 'color'), pn: g('#kpg .pn', 'fontStyle'), red: g('#kpg .kfoot .kb.red', 'backgroundColor'), green: g('#kpg .kfoot .kb.green', 'backgroundColor'), sub: g('#kpg .ksub', 'height'), prom: g('#kpg .promise', 'backgroundColor'), noimg: document.querySelectorAll('#kpg .lr img').length === 0 }; });
    if (theme === 'light') must((vw <= 340 ? /^32px \S+px 58px 52px 62px$/ : /^38px \S+px 62px 56px 66px$/).test(S.cols) && S.badge === 'rgb(30, 58, 95)' && S.total === 'rgb(201, 52, 43)' && S.call === 'rgb(22, 131, 74)' && S.rem === 'rgb(255, 231, 184)' && S.wa === 'rgb(207, 233, 217)' && S.margin === 'rgb(231, 179, 174)' && S.last === 'rgb(253, 236, 234)' && S.lastc === 'rgb(201, 52, 43)' && S.lh === 'rgb(247, 239, 217)' && S.mon === 'rgb(242, 236, 221)' && S.ob === 'rgb(242, 236, 221)' && S.fx === 'rgb(31, 95, 209)' && S.cutfx === 'rgb(201, 52, 43)' && S.red === 'rgb(212, 59, 50)' && S.green === 'rgb(22, 131, 74)' && S.sub === '48px' && S.prom === 'rgb(255, 246, 227)', `${tag}: the reference's values ${JSON.stringify(S)}`);
    else must(S.last === 'rgb(58, 31, 34)' && S.lh === 'rgb(30, 51, 84)' && S.prom === 'rgb(42, 36, 16)' && S.lastc === 'rgb(255, 129, 120)', `${tag}: night tokens`);
    must(S.cutS === 'line-through' && S.cutA === 'line-through' && S.fixS === 'line-through' && S.pn === 'italic' && S.noimg, `${tag}: cut / changed struck, note italic, no pictures`);
    const B = await p.evaluate(() => [...document.querySelectorAll('#kpg .ca, #kpg .kfoot .kb, #kpg .ksub button, #kpg .nseg .kpn-chip')].filter((b) => b.offsetParent).map((b) => { const r = b.getBoundingClientRect(); return { t: b.innerText.trim(), cut: b.scrollWidth > b.clientWidth + 1 || [...b.querySelectorAll('span')].some((s) => s.scrollWidth > s.clientWidth + 1), out: r.right > innerWidth || r.left < 0, h: Math.round(r.height) }; }));
    must(B.every((b) => !b.cut && !b.out && (b.h <= 46 || !/^(কল|মনে|What|Call|Remind)/.test(b.t))), `${tag}: buttons whole: ${B.map((b) => b.t + '(' + b.h + (b.cut ? ' CUT' : '') + (b.out ? ' OUT' : '') + ')').join(' · ')}`);
    // reference view: the ledger from its top
    await p.evaluate(() => { const m = document.querySelector('#kpgMid'); m.scrollTop = 0; }); await p.waitForTimeout(400);
    await p.evaluate(() => document.querySelector('#kpgHead').classList.remove('mini')); await p.waitForTimeout(200);
    await p.screenshot({ path: path.join(OUT, `b098-${tag}-top.png`) });
    // the new-line row open
    await p.evaluate(() => { const m = document.querySelector('#kpgMid'); m.scrollTop = m.scrollHeight; }); await p.waitForTimeout(300);
    await p.click('#kpnOpen'); await p.waitForTimeout(400); await p.keyboard.type(lang === 'bn' ? 'ডাল' : 'Dal'); await p.click('#kpnAmt'); await p.keyboard.type('50');
    const NL = await p.evaluate(() => { const n = document.querySelector('#kpgNew'); const r = n.getBoundingClientRect(), bar = document.querySelector('#kpgBar').getBoundingClientRect(); return { bg: getComputedStyle(n).backgroundColor, bt: getComputedStyle(n).borderTopStyle, prev: n.querySelector('.nprev').innerText, save: n.querySelector('.nsave').innerText.trim(), on: (n.querySelector('.kpn-chip.on') || {}).textContent, onbg: getComputedStyle(n.querySelector('.kpn-chip.on')).backgroundColor, inBar: r.bottom > bar.top + 1 && bar.height > 0 }; });
    must((theme === 'light' ? NL.bg === 'rgb(255, 248, 225)' && NL.onbg === 'rgb(212, 59, 50)' : NL.bg === 'rgb(42, 36, 16)') && NL.bt === 'dashed' && (lang === 'bn' ? /^বাকি থাকল হবে: ৳২,০৪৬$/.test(NL.prev) && NL.save === 'লাইন লিখুন ✓' : /^Baki left will be: ৳2,046$/.test(NL.prev)), `${tag}: the new-line row — "${NL.on}" · "${NL.prev}" · "${NL.save}"`);
    await p.screenshot({ path: path.join(OUT, `b098-${tag}-nl.png`) });
    await p.click('#kpgHead .ptop .f'); await p.waitForTimeout(500);
  }
  step('a 40-line page: only the middle scrolls; the last line and the new-line row sit above the bar; the mic never covers the buttons');
  await p.setViewportSize({ width: 360, height: 780 });
  await p.evaluate(async () => { await window.fl.call('local.set', { theme: 'light', lang: 'bn' }); }); await p.waitForTimeout(800);
  await boot(); await khata(); await pageOpen(R.long); await p.waitForTimeout(1200);
  const G = await p.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(); const mid = document.querySelector('#kpgMid'); const last = r('#kpg .lr.last'), nl = r('#kpgNew'), sc = r('#kpgMid'), bar = r('#kpgBar'), top = r('#kpg .topfix'); const f = document.querySelector('#vnfBtn'); const fr = f && f.offsetParent ? f.getBoundingClientRect() : null;
    return { n: document.querySelectorAll('#kpg .lr[data-ke]').length, scrolls: mid.scrollHeight > mid.clientHeight, doc: document.scrollingElement.scrollHeight <= innerHeight + 1, last: [last.top, last.bottom], nl: [nl.top, nl.bottom], sc: [sc.top, sc.bottom], bar: [bar.top, bar.bottom], top: [top.top, top.bottom], fab: fr ? [fr.top, fr.bottom, fr.left] : null }; });
  must(G.n === 10 && /* b124: ten lines a page, the last page */ G.scrolls && G.last[0] >= G.sc[0] && G.nl[1] <= G.sc[1] && G.sc[1] <= G.bar[0] + 1, `the last page of 40 lines; opens with the last line and the new-line row in view (last ${G.last.map(Math.round)}, row …${Math.round(G.nl[1])}, ledger ${G.sc.map(Math.round)}, bar ${G.bar.map(Math.round)})`);
  must(!G.fab || (G.fab[1] <= G.bar[0] - 7 && G.fab[0] >= G.top[1] && G.nl[1] <= G.fab[0] + 1), `the mic sits above the bar, the new-line row scrolled clear above it (${G.fab && G.fab.map(Math.round)} · row ${G.nl.map(Math.round)} · bar ${G.bar.map(Math.round)} · band ${G.top.map(Math.round)})`);
  const t0 = G.top, b0 = G.bar;
  await p.evaluate(async () => { const m = document.querySelector('#kpgMid'); for (let i = 0; i < 10; i++) { m.scrollTop -= 150; await new Promise((r) => setTimeout(r, 40)); } }); await p.waitForTimeout(400);
  const G2 = await p.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(); return { top: r('#kpg .topfix').top, bar: r('#kpgBar').top, mini: document.querySelector('#kpgHead').classList.contains('mini'), h: r('#kpg .topfix').height }; });
  must(G2.top === t0[0] && G2.bar === b0[0] && G2.mini && G2.h < 70, `scrolled: the band is one row (${Math.round(G2.h)}px) and did not move; the bar did not move`);
  await p.screenshot({ path: path.join(OUT, 'b098-long-scrolled.png') });
  // overpaid
  await boot(); await khata(); await pageOpen(R.o); await p.waitForTimeout(800);
  const OW = await p.evaluate(() => { const c = document.querySelector('#kpg .lr.last .c5'); return { t: c.innerText.replace(/\s+/g, ' '), cls: c.className, col: getComputedStyle(c).color, bg: getComputedStyle(c).backgroundColor, tot: document.querySelector('#kpg .pbig').innerText.replace(/\s+/g, ' '), minus: /−/.test(document.querySelector('#kpg').innerText) }; });
  must(OW.t === 'দোকান দেবে ৳১০৪' && /owe/.test(OW.cls) && OW.col === 'rgb(31, 95, 209)' && OW.bg === 'rgb(229, 238, 253)' && OW.tot === 'দোকান দেবে ৳১০৪' && !OW.minus, `overpaid: "${OW.t}" blue on #E5EEFD; the total "${OW.tot}"`);
  await p.screenshot({ path: path.join(OUT, 'b098-overpaid.png') });
  must(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await browser.close();
}
main().then(() => { console.log('\nb098 passed'); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
