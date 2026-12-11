#!/usr/bin/env node
/*
 * b089 — ⇅ sort Home's সব লেনদেন: the pill beside the title, the sort sheet (6 orders), sorting inside each day
 * (headers and totals unchanged), the amber sorted pill with ✕, the 4 s "সাজানো হয়েছে" bar with ফেরত, filters and
 * search together, new rows in their place, back to নতুন আগে on the next start.
 *   node test/b089.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-89-'));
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
  const dueOf = (id, pg = p) => pg.evaluate(async (x) => (await window.fl.call('svc.listCustomers', {})).find((c) => c.id === x).due, id);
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

  step('1 · two days of transactions: cash, baki (open / part-paid / paid off), আদায়, a nameless baki; Bangla and English names');
  const seed = await p.evaluate(async () => {
    const f = window.fl.call, real = Date.now, DAY = 86400000;
    const when = async (ts, fn) => { Date.now = () => ts; try { return await fn(); } finally { Date.now = real; } };
    const now = real();
    const T = (k) => now - k * 4 * 60000, Y = (k) => now - DAY - k * 4 * 60000;
    const c = async (name) => (await f('svc.createCustomer', { name, phone: '0171' + String(Math.floor(1e7 + Math.random() * 8e7)) })).id;
    const karim = await c('করিম উদ্দিন'), rahim = await c('রহিম স্টোর'), abdul = await c('আবদুল হক'), babu = await c('Babu Mia'), zaman = await c('Zaman');
    const sale = (cid, total, paid, ts) => when(ts, () => f('svc.createSale', { customerId: cid, items: [{ name: 'চাল', qty: 1, price: total }], paid, method: 'cash' }));
    await sale('cash-sale', 12000, 12000, T(9));
    const ks = await sale(karim, 57500, 11000, T(8));
    await sale(rahim, 30000, 30000, T(7));
    await sale(abdul, 90000, 0, T(6));
    await when(T(5), () => f('svc.createPayment', { customerId: karim, amount: 5000, entryId: ks.id }));
    await when(T(4), () => f('svc.createQuickBaki', { amount: 60000, amountSale: true, amountName: 'x', paid: 0, tag: '' }));
    await sale('cash-sale', 200000, 200000, T(3));
    await sale(babu, 15000, 0, T(2));
    await sale(zaman, 45000, 10000, T(1));
    await sale('cash-sale', 70000, 70000, Y(5));
    await sale(rahim, 25000, 0, Y(4));
    await when(Y(3), () => f('svc.createPayment', { customerId: rahim, amount: 10000 }));
    await sale(babu, 5000, 5000, Y(2));
    await sale(karim, 80000, 0, Y(1));
    return { karim };
  });
  await p.goto('file://' + APP); await unlock();
  await p.waitForFunction(() => document.querySelectorAll('#fdList .fd-day').length >= 2 && document.querySelectorAll('#fdList [data-fid]').length >= 13, null, { timeout: 30000 }); await p.waitForTimeout(400);
  let D0 = await DAYS();
  must(D0.length >= 2 && D0[0].ids.length >= 8, `${D0.length} days on Home (${D0.map((d) => d.ids.length).join(' + ')} rows)`);

  step('2 · the pill: right after the title, before "সব দেখুন ›", one line');
  let P = await pill();
  must(P.txt === '⇅ নতুন আগে ▾' && !P.on && !P.x, `"${P.txt}"`);
  must(P.bg === 'rgb(255, 255, 255)' && /rgb\(214, 222, 232\) 0px 0px 0px 1.5px inset/.test(P.sh) && P.rad === '99px' && P.fs === '13px' && +P.fw >= 700 && P.col === 'rgb(30, 58, 95)' && P.h >= 40, 'white, 1.5dp #D6DEE8, 99px radius, 13sp bold navy, ≥ 40dp');
  must(P.order && P.line && P.fit, 'title · pill · সব দেখুন on one line, nothing wraps');

  step('3 · the sheet: title, sub, ✕, six options, the current one amber');
  await p.click('#fdSort'); await p.waitForSelector('#dlg[open] .fs-sheet'); await p.waitForTimeout(300);
  const SH = await p.evaluate(() => { const s = document.querySelector('.fs-sheet'); return { t: s.querySelector('h2').textContent, sub: s.querySelector('.fs-ht p').textContent, x: !!s.querySelector('.sx-x'), opts: [...s.querySelectorAll('.fs-opt')].map((o) => ({ k: o.dataset.sort, t: o.querySelector('b').textContent, s: o.querySelector('small').textContent, on: o.classList.contains('on'), bg: getComputedStyle(o).backgroundColor, radio: getComputedStyle(o.querySelector('.fs-radio')).backgroundColor, icon: !!o.querySelector('.fs-oi svg') })) }; });
  must(SH.t === 'লেনদেন সাজান' && SH.sub === 'দিন আলাদা থাকবে · প্রতিদিনের ভেতরে সাজানো হবে' && SH.x, 'title, sub, ✕');
  must(SH.opts.map((o) => o.t).join('|') === 'নতুন আগে|পুরোনো আগে|বড় অঙ্ক আগে|ছোট অঙ্ক আগে|বাকি আগে|নাম অনুযায়ী' && SH.opts.every((o) => o.icon && o.s), `options: ${SH.opts.map((o) => o.t + ' — ' + o.s).join(' · ')}`);
  must(SH.opts[0].on && SH.opts[0].bg === 'rgb(255, 246, 227)' && SH.opts[0].radio === 'rgb(245, 165, 36)' && SH.opts.slice(1).every((o) => !o.on), 'নতুন আগে selected: #FFF6E3 + an amber radio');
  await p.screenshot({ path: path.join(OUT, 'b089-1-sheet.png') });
  await p.click('#dlg .sx-x'); await p.waitForTimeout(400); must(await closed(), '✕ closes it');

  step('4 · each order, inside every day; the day headers and totals never change');
  const LBL = { new: 'নতুন আগে', old: 'পুরোনো আগে', big: 'বড় আগে', small: 'ছোট আগে', unpaid: 'বাকি আগে', name: 'নাম' };
  const BAR = { old: 'পুরোনো আগে', big: 'বড় অঙ্ক আগে', small: 'ছোট অঙ্ক আগে', unpaid: 'বাকি আগে', name: 'নাম অনুযায়ী' };
  const R = await ROWS();
  for (const k of ['big', 'small', 'old', 'unpaid', 'name', 'new']) {
    await choose(k);
    must(await closed(), `${k}: the sheet closes on the tap`);
    const D = await DAYS();
    must(D.length === D0.length && D.every((d, i) => d.day === D0[i].day && d.sum === D0[i].sum), `${k}: same days, same totals`);
    for (const d of D) must(JSON.stringify(d.ids) === JSON.stringify(exp(k, d.ids, R, 'bn')), `${k}: ${d.day} in order (${d.ids.length} rows)`);
    P = await pill();
    must(P.txt === `⇅ ${LBL[k]} ${k === 'new' ? '▾' : '✕'}` && P.on === (k !== 'new') && P.fit && P.line, `pill "${P.txt}"`);
    if (k !== 'new') must(P.bg === 'rgb(245, 165, 36)' && P.col === 'rgb(18, 38, 63)', 'sorted: amber pill, navy text');
    if (k === 'big') { must((await bar()) === `সাজানো হয়েছে: ${BAR.big} ফেরত`, `bar: "${await bar()}"`); await p.screenshot({ path: path.join(OUT, 'b089-2-sorted.png') }); }
  }
  const nm = (await DAYS())[0].ids;
  await choose('name');
  const named = (await DAYS())[0].ids.map((id) => R[id].name);
  const firstBlank = named.indexOf('');
  must(firstBlank > 0 && named.slice(firstBlank).every((n) => !n) && named.indexOf('আবদুল হক') < named.indexOf('করিম উদ্দিন') && named.indexOf('করিম উদ্দিন') < named.indexOf('রহিম স্টোর') && named.indexOf('Babu Mia') < named.indexOf('Zaman'), `by name: ${named.map((n) => n || '—').join(', ')} (Bangla অ…হ, A…Z, nameless last)`);
  void nm;

  step('5 · ✕ → নতুন আগে; ফেরত → the order before');
  await p.click('#fdSortX'); await p.waitForTimeout(500);
  P = await pill(); must(P.txt === '⇅ নতুন আগে ▾' && !P.on, '✕ resets to নতুন আগে');
  must(await closed(), '(the ✕ does not open the sheet)');
  await choose('small'); await choose('big');
  await p.click('.act-bar .t-undo'); await p.waitForTimeout(500);
  P = await pill(); must(P.txt === '⇅ ছোট আগে ✕', 'ফেরত: back to ছোট আগে');
  await p.click('#fdSort .fs-l'); await p.waitForTimeout(400);
  must(!(await closed()), 'a tap on the rest of the pill reopens the sheet'); await p.click('#dlg .sx-x'); await p.waitForTimeout(400);
  await choose('big'); await p.waitForTimeout(4300);
  must(!(await bar()), 'the bar goes after 4 s');

  step('6 · with the বাকি filter: বাকি আগে leads each day; search; a new sale lands in its place');
  await p.click('[data-ftype="baki"]'); await p.waitForTimeout(900);
  await choose('unpaid');
  const R2 = await ROWS();
  for (const d of await DAYS()) {
    must(JSON.stringify(d.ids) === JSON.stringify(exp('unpaid', d.ids, R2, 'bn')), `বাকি + বাকি আগে: ${d.day} in order`);
    const open = d.ids.map((id) => R2[id].left > 0); must(open.indexOf(false) === -1 || open.slice(open.indexOf(false)).every((x) => !x), `${d.day}: the unpaid rows lead`);
  }
  await p.click('[data-ftype="all"]'); await p.waitForTimeout(900);
  await choose('big');
  await p.click('#fdSearchBtn'); await p.fill('#fdQ', 'চাল'); await p.waitForTimeout(900);
  for (const d of await DAYS()) must(JSON.stringify(d.ids) === JSON.stringify(exp('big', d.ids, await ROWS(), 'bn')), `search "চাল" + বড় আগে: ${d.day} in order`);
  await p.click('#fdQx'); await p.waitForTimeout(900);
  const ns = await p.evaluate(() => window.fl.call('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'ডাল', qty: 1, price: 50000 }], paid: 50000, method: 'cash' }));
  await p.waitForFunction((id) => !!document.querySelector(`#fdList [data-fid="${id}"]`), ns.id, { timeout: 15000 }); await p.waitForTimeout(500);
  const T0 = (await DAYS())[0];
  must(JSON.stringify(T0.ids) === JSON.stringify(exp('big', T0.ids, await ROWS(), 'bn')) && T0.ids.indexOf(ns.id) > 0, `a new ৳৫০০ sale goes to its place under বড় আগে (row ${T0.ids.indexOf(ns.id) + 1}), not the top`);
  await p.screenshot({ path: path.join(OUT, 'b089-3-new.png') });

  step('7 · the next start: নতুন আগে; History is not sorted by it');
  await p.click('#seeAllTx'); await p.waitForSelector('#hvList [data-he]'); await p.waitForTimeout(500);
  const hv = await p.evaluate(() => [...document.querySelectorAll('#hvList [data-he]')].map((r) => r.dataset.he));
  const HR = await p.evaluate(async () => (await window.fl.call('svc.history', { from: Date.now() - 86400000 * 3 })).rows.map((r) => r.id));
  must(JSON.stringify(hv.slice(0, 6)) === JSON.stringify(HR.slice(0, 6)), 'History keeps its own order');
  await p.click('#crumbBack'); await home();
  await p.goto('file://' + APP); await unlock(); await p.waitForTimeout(900);
  P = await pill(); must(P.txt === '⇅ নতুন আগে ▾' && !P.on, 'after a restart: নতুন আগে');

  step('8 · 360/412 · light/night · bn/en (the longest label still fits)');
  for (const [vw, vh] of [[360, 780], [412, 915]]) for (const theme of ['light', 'dark']) for (const lang of ['bn', 'en']) {
    await p.setViewportSize({ width: vw, height: vh });
    await p.evaluate(async ([th, lg]) => { await window.fl.call('local.set', { theme: th, lang: lg }); }, [theme, lang]); await p.waitForTimeout(1500);
    await p.goto('file://' + APP); await unlock(); await p.waitForTimeout(900);
    const tag = `${vw}x${vh}-${theme === 'light' ? 'day' : 'night'}-${lang}`;
    P = await pill();
    must(P.txt === (lang === 'bn' ? '⇅ নতুন আগে ▾' : '⇅ Newest ▾') && P.fit && P.line, `${tag}: "${P.txt}"`);
    if (theme === 'dark') must(P.bg === 'rgb(26, 38, 56)' && /rgb\(58, 76, 102\) 0px 0px 0px 1.5px inset/.test(P.sh) && P.col === 'rgb(244, 247, 251)', `${tag}: night pill #1A2638, #3A4C66, #F4F7FB`);
    await choose('unpaid');
    P = await pill();
    must(P.txt === (lang === 'bn' ? '⇅ বাকি আগে ✕' : '⇅ Unpaid first ✕') && P.fit && P.line && P.order, `${tag}: "${P.txt}" fits`);
    if (theme === 'dark') must(P.bg === 'rgb(255, 185, 56)' && P.col === 'rgb(18, 38, 63)', `${tag}: night sorted pill #FFB938`);
    if (lang === 'en') must((await bar()) === 'Sorted: unpaid baki first Undo', `${tag}: "${await bar()}"`);
    for (const d of await DAYS()) must(JSON.stringify(d.ids) === JSON.stringify(exp('unpaid', d.ids, await ROWS(), lang)), `${tag}: ${d.day} in order`);
    await p.screenshot({ path: path.join(OUT, `b089-${tag}-1.png`) });
    await choose('name');
    for (const d of await DAYS()) must(JSON.stringify(d.ids) === JSON.stringify(exp('name', d.ids, await ROWS(), lang)), `${tag}: by name, ${d.day}`);
    await p.click('#fdSort'); await p.waitForSelector('#dlg[open] .fs-sheet'); await p.waitForTimeout(300);
    if (theme === 'dark') { const sel = await p.$eval('.fs-opt.on', (o) => getComputedStyle(o).backgroundColor); must(sel === 'rgb(74, 58, 26)', `${tag}: night selected row #4A3A1A`); }
    must(await p.$eval('.fs-sheet', (s) => [...s.querySelectorAll('.fs-opt')].every((o) => o.scrollWidth <= o.clientWidth + 1)), `${tag}: the options fit`);
    await p.screenshot({ path: path.join(OUT, `b089-${tag}-2.png`) });
    await p.click('#dlg .sx-x'); await p.waitForTimeout(300);
    await p.click('#fdSortX'); await p.waitForTimeout(300);
  }
  await p.evaluate(() => window.fl.call('local.set', { theme: 'light', lang: 'bn' }));
  must(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await browser.close();
}
main().then(() => { console.log('\nb089 passed'); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
