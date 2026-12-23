#!/usr/bin/env node
/*
 * b097 — the khata page as one screen in three parts (head · ledger · bottom bar), the ledger table, the
 * compact new-line row, the mic button's place, "সবাইকে নম্বর দিন", the one-line subscription banner.
 *   node test/b097.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-97-'));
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
    await f('svc.saveSettings', { key: 'khata', value: { autoPage: 'false' } }); // (b101: some are added without a number)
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
  const rowTxt = (id) => p.$eval(`.kpg-led .lr[data-ke="${id}"]`, (e) => e.innerText.replace(/\s+/g, ' ').trim());
  const reopen = async (id) => { await boot(); await khata(); await pageOpen(id); };
  const tapLine = async (id) => { await p.$eval(`.kpg-led .lr[data-ke="${id}"] .c1`, (e) => e.click()); await p.waitForSelector('#dlg[open] .kle'); await p.waitForTimeout(350); };
  const lastId = async () => (await lines()).slice(-1)[0].id;
  const writeLine = async (kind, what, amount) => {
    await p.$eval(`#kpgNew [data-kn="${kind}"]`, (b) => { if (!b.classList.contains('on')) b.click(); }); await p.waitForTimeout(250);
    await p.fill('#kpnWhat', what || ''); if (kind !== 'note') await p.fill('#kpnAmt', String(amount));
  };



  const menu = async (label) => { await p.click('#hdrMenu'); await p.waitForTimeout(350); const ok = await p.evaluate((l) => { const b = [...document.querySelectorAll('#hdrMenuList button, .hdr-sheet button')].find((x) => x.textContent.trim() === l); if (b) b.click(); return !!b; }, label); await p.waitForTimeout(700); return ok; };
  // a long page (34 lines), a cut line, an overpaid customer, three more customers without a page number
  await boot();
  const X = await p.evaluate(async ([k, mo]) => {
    const f = (m, a) => window.fl.call(m, a);
    for (let i = 0; i < 30; i++) await f('svc.lineWrite', { customerId: k, kind: i % 3 === 2 ? 'got' : 'gave', amount: 1000 + i * 100, what: i % 3 === 2 ? '' : `লাইন ${i + 1} চাল ডাল তেল চিনি লবণ সাবান মুড়ি` });
    const cut = await f('svc.lineWrite', { customerId: k, kind: 'gave', amount: 4500, what: 'বিকাশে পেলাম ভুল' });
    await f('line.cut', { id: cut.id });
    await f('svc.createPayment', { customerId: mo, amount: 138400 }); // owes ৳২২০ → the shop owes ৳১,১৬৪
    for (const n of ['তানিয়া', 'আরিফ', 'বাবুল']) await f('svc.createCustomer', { name: n });
    return { cut: cut.id };
  }, [seed.karim, seed.monir]);

  step('1 · (b101) no banner, no chips in the list: "সবাইকে খাতা নম্বর দিন" is in খাতার নিয়ম');
  await khata();
  must(!(await p.$('#kpGiveAll, .kp-givechip')), 'the list has no banner and no "নম্বর দিন" chips');
  await p.evaluate(() => window.fl.call('svc.saveSettings', { key: 'khata', value: { autoPage: 'true' } }));
  await toTab('settings'); await p.click('[data-st="khrules"]'); await p.waitForSelector('#ksGive'); await p.waitForTimeout(300);
  must(/^সবাইকে খাতা নম্বর দিন \(৪\)$/.test((await p.$eval('#ksGive', (e) => e.innerText)).replace(/\s+/g, ' ').trim()), '"সবাইকে খাতা নম্বর দিন (৪)"');
  await p.screenshot({ path: path.join(OUT, 'b097-1-list.png') });
  await p.click('#ksGive'); await p.waitForSelector('#dlg[open] .ga'); await p.waitForTimeout(300);
  const GQ = await p.$eval('#gaQ', (e) => e.innerText);
  must(/^নাম অনুযায়ী খাতা নম্বর ১৪–১৫, ১৭–১৮ দেওয়া হবে\?$/.test(GQ), `the question: "${GQ}" (the free pages: the gap 14–15, then 17 on)`);
  await p.click('[data-ord="added"]'); await p.waitForTimeout(200);
  must(/^যোগ করার ক্রমে খাতা নম্বর ১৪–১৫, ১৭–১৮ দেওয়া হবে\?$/.test(await p.$eval('#gaQ', (e) => e.innerText)), 'or in the order they were added');
  await p.click('[data-ord="name"]'); await p.click('#gaGo'); await p.waitForTimeout(1500);
  const pages = await p.evaluate(async () => (await window.fl.call('svc.listCustomers', {})).filter((c) => !c.quick).map((c) => [c.name, c.page_no]));
  const nums = pages.map((x) => x[1]);
  must(nums.every(Boolean) && new Set(nums).size === nums.length && !(await p.$('#ksGive')), `everyone numbered, no duplicates (${pages.filter((x) => [14, 15, 17, 18].includes(x[1])).map((x) => x[1] + ' ' + x[0]).join(', ')})`);
  const byName = pages.filter((x) => [14, 15, 17, 18].includes(x[1])).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  must(byName.join(',') === ['আরিফ', 'তানিয়া', 'নতুন লোক', 'বাবুল'].join(','), `in name order: ${byName.join(', ')}`);

  for (const [vw, vh] of [[320, 640], [360, 780], [412, 915]]) for (const theme of ['light', 'dark']) for (const lang of ['bn', 'en']) {
    const tag = `${vw}-${theme === 'light' ? 'day' : 'night'}-${lang}`;
    step(tag);
    await p.setViewportSize({ width: vw, height: vh });
    await p.evaluate(async ([th, lg]) => { await window.fl.call('local.set', { theme: th, lang: lg }); }, [theme, lang]); await p.waitForTimeout(1000);
    await boot(); await khata(); await pageOpen(seed.karim); await p.waitForTimeout(500);
    const geo = () => p.evaluate(() => {
      const r = (q) => { const e = document.querySelector(q); if (!e) return null; const b = e.getBoundingClientRect(); return { t: Math.round(b.top), b: Math.round(b.bottom), l: Math.round(b.left), r: Math.round(b.right), h: Math.round(b.height) }; };
      const mid = document.querySelector('#kpgMid'), rows = [...document.querySelectorAll('.kpg-led > .lr:not(.lh)')];
      const bar = r('#kpgBar'), midR = r('#kpgMid'), nav = r('#nav');
      const below = rows.filter((x) => { const b = x.getBoundingClientRect(); return b.height && b.bottom > bar.t + 1 && b.top < bar.t && false; }).length;
      return { head: r('#kpgHead'), bar, mid: midR, nav, tb: r('.topbar'), st: mid.scrollTop, sh: mid.scrollHeight, ch: mid.clientHeight, mini: document.querySelector('#kpgHead').classList.contains('mini'), rows: rows.length, below,
        last: (() => { const l = document.querySelector('.kpg-led .lr.last').getBoundingClientRect(); return { t: Math.round(l.top), b: Math.round(l.bottom) }; })(), thb: (() => { const th = document.querySelector('.kpg-led .lr.lh > div'); return getComputedStyle(th).position === 'sticky' ? Math.round(th.getBoundingClientRect().bottom) : 0; })(), docOver: document.documentElement.scrollWidth > innerWidth };
    });
    let g = await geo();
    must(g.rows >= 5 /* (b124: a page is ten lines) */ && g.bar.b <= g.nav.t + 1 && g.mid.b <= g.bar.t + 1 && g.head.t >= g.tb.b - 1 && g.mid.t >= g.head.b - 1 && !g.docOver, `${tag}: head ${g.head.t}–${g.head.b} · ledger ${g.mid.t}–${g.mid.b} · bar ${g.bar.t}–${g.bar.b} · nav from ${g.nav.t}`);
    const nr = await p.evaluate(() => { const b = document.querySelector('#kpgNew').getBoundingClientRect(); return { t: Math.round(b.top), b: Math.round(b.bottom) }; });
    must(g.last.b <= g.mid.b + 1 && g.last.t >= Math.max(g.mid.t, g.thb) - 1 && nr.b <= g.mid.b + 1, `${tag}: opens at the newest line — it and the new-line row fully visible above the bar (last ${g.last.t}–${g.last.b}, row …${nr.b}, ledger ${g.mid.t}–${g.mid.b}${g.thb ? ', headers to ' + g.thb : ''})`);
    // scroll up: the head shrinks to one row, stays; the bar stays
    await p.evaluate(async () => { const m = document.querySelector('#kpgMid'); for (let i = 0; i < 8; i++) { m.scrollTop -= 120; await new Promise((r) => setTimeout(r, 40)); } });
    await p.waitForTimeout(400);
    const g2 = await geo();
    if (vw === 320) await p.screenshot({ path: path.join(OUT, `b097-${tag}-mini.png`) });
    must(g2.mini && g2.head.t === g.head.t && g2.head.h <= 62 && g2.bar.t === g.bar.t && g2.mid.b <= g2.bar.t + 1, `${tag}: scrolled — the head is one row (${g2.head.h}px), the bar did not move`);
    const M2 = await p.evaluate(() => { const bs = [...document.querySelectorAll('#kpgHead .kpg-acts3 button')]; const h = document.querySelector('#kpgHead'); return { n: bs.length, vis: bs.every((b) => { const r = b.getBoundingClientRect(); return r.width >= 34 && r.right <= innerWidth && r.top >= h.getBoundingClientRect().top; }), due: getComputedStyle(h.querySelector('.kpg-due b')).display !== 'none', badge: !!h.querySelector('.kpg-badge') }; });
    must(M2.n === 3 && M2.vis && M2.due && M2.badge, `${tag}: one row = badge · name · total · three small buttons`);
    await p.screenshot({ path: path.join(OUT, `b097-${tag}-2.png`) });
    // back to the bottom: the full head again
    await p.evaluate(async () => { const m = document.querySelector('#kpgMid'); for (let i = 0; i < 20; i++) { m.scrollTop += 200; await new Promise((r) => setTimeout(r, 40)); } });
    await p.waitForTimeout(500);
    const g3 = await geo();
    must(vw <= 340 || !g3.mini, `${tag}: at the newest line the head is full again (b124: 320dp keeps the one-row head, so the newest line has room)`);
    // headers: not cut, Date | Details apart with the red margin line
    const TH = await p.evaluate(() => [...document.querySelectorAll('.kpg-led .lr.lh > div')].map((th) => { const cs = getComputedStyle(th); return { t: th.innerText.replace(/\s+/g, ' ').trim(), cut: th.scrollWidth > th.clientWidth + 1, lines: Math.round(th.getBoundingClientRect().height / parseFloat(cs.lineHeight || 14)), w: Math.round(th.getBoundingClientRect().width), br: cs.borderRightStyle + ' ' + cs.borderRightColor }; }));
    if (TH.some((x) => x.cut)) console.log("TH", JSON.stringify(TH.map((x) => [x.t, x.w, x.cut])));
    must(TH.every((x) => !x.cut) && TH[0].br === (theme === 'dark' ? 'solid rgb(107, 58, 58)' : 'solid rgb(231, 179, 174)') && (lang === 'bn' ? TH.map((x) => x.t).join('|') === 'তারিখ|বিবরণ|বাকি দিলাম|পেলাম|বাকি থাকল' : true), `${tag}: headers ${TH.map((x) => x.t + '(' + x.w + ')').join(' · ')}`);
    if (vw === 360) must(TH[0].w === 38 && TH[2].w === 62 && TH[3].w === 56 && TH[4].w === 66 && TH[1].w >= 110, `${tag}: 38 · ${TH[1].w} · 62 · 56 · 66 (b098: the reference)`);
    // a cut line, cleanly
    const CT = await p.evaluate((id) => { const tr = document.querySelector(`.kpg-led .lr[data-ke="${id}"]`); if (!tr) return null; const w = tr.querySelector('.kw-t').getBoundingClientRect(), tg = tr.querySelector('.kpg-cutby'), tr2 = tg.getBoundingClientRect(); return { tag: tg.textContent, apart: tr2.top >= w.bottom - 1, dec: getComputedStyle(tr.querySelector('.kw-t')).textDecorationLine, amt: tr.querySelector('.c3').innerText.trim(), kb: tr.querySelector('.c5').textContent, inCol: tr.querySelector('.c3 s') && tr.querySelector('.c3 s').getBoundingClientRect().right <= tr.querySelector('.c3').getBoundingClientRect().right + 0.5 }; }, X.cut);
    must(CT && CT.apart && CT.dec === 'line-through' && CT.kb === '' && CT.inCol && (lang === 'bn' ? /^✂ কাটা হয়েছে · করিম$/ : /^✂ Cut · করিম$/).test(CT.tag), `${tag}: the cut line — "${CT && CT.tag}" on its own line, ${CT && CT.amt} struck in its column, Baki-left empty`);
    // no pictures in the ledger; names as text, at most two lines
    const IM = await p.evaluate(() => ({ img: document.querySelectorAll('.kpg-tbl img, .kpg-tbl .hitem').length, two: [...document.querySelectorAll('.kpg-tbl .kw-t:not(:has(.kq-n)), .kpg-tbl .kq-n')].every((e) => e.getBoundingClientRect().height <= (parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.7) * 2 + 2) }));
    must(IM.img === 0 && IM.two, `${tag}: no pictures in the ledger; details (each item name, b110) at most two lines`);
    must(!(await p.$('#kpg .kpg-usual')) && !(await p.evaluate(() => /সাধারণত কেনেন|Usually buys/.test(document.querySelector('#kpg').innerText))), `${tag}: no "সাধারণত কেনেন" on the page`);
    // the mic button: never over the bottom bar or the head
    const MIC = await p.evaluate(() => { const f = document.querySelector('#vnFab'); if (!f || f.classList.contains('hidden') || getComputedStyle(f).display === 'none') return 'none'; const r = f.querySelector('#vnfBtn, .vnf-tab') ? f.getBoundingClientRect() : f.getBoundingClientRect(), bar = document.querySelector('#kpgBar').getBoundingClientRect(), hd = document.querySelector('#kpgHead').getBoundingClientRect(); return { over: r.bottom > bar.top - 4 || r.top < hd.bottom, gap: Math.round(bar.top - r.bottom), side: Math.round(Math.min(r.left, innerWidth - r.right)) }; });
    must(MIC === 'none' || (!MIC.over && MIC.side <= 20 && MIC.gap >= 8 && MIC.gap <= 20), `${tag}: the mic button sits above the bar at the edge (${JSON.stringify(MIC)})`);
    await p.screenshot({ path: path.join(OUT, `b097-${tag}-1.png`) });
    // the new-line row: one compact line; tap → type → amount → write (3 taps)
    const N0 = await p.evaluate(() => { const n = document.querySelector('#kpgNew'); const r = n.getBoundingClientRect(); return { open: n.classList.contains('open'), h: Math.round(r.height), t: n.innerText.replace(/\s+/g, ' ').trim() }; });
    must(!N0.open && N0.h <= 52 && (lang === 'bn' ? /^\S+ ＋ নতুন লাইন লিখুন…$/ : /^\S+ ＋ Write a new line…$/).test(N0.t), `${tag}: the new-line row is one compact line "${N0.t}" (${N0.h}px)`);
    if (vw === 360 && theme === 'light') {
      const due0 = await dueOf(seed.karim);
      let taps = 0;
      await p.click('#kpnOpen'); taps++; await p.waitForTimeout(400);
      const N1 = await p.evaluate(() => { const n = document.querySelector('#kpgNew'); return { open: n.classList.contains('open'), focus: document.activeElement && document.activeElement.id, ph: document.querySelector('#kpnWhat').placeholder, chip: (n.querySelector('.kpn-chip.on') || {}).textContent, d: n.querySelector('.kpn-in .kpn-d').textContent }; });
      must(N1.open && N1.focus === 'kpnWhat' && N1.ph === (lang === 'bn' ? 'কী নিল?' : 'What did they take?') && /বাকি দিলাম|Baki given/.test(N1.chip) && N1.d === (lang === 'bn' ? String(new Date().getDate()).replace(/\d/g, (x) => '০১২৩৪৫৬৭৮৯'[x]) : String(new Date().getDate())), `${tag}: tap → today's date, "${N1.ph}" focused, "${N1.chip}" chosen`);
      await p.keyboard.type('ডাল ১ কেজি');
      await p.click('#kpnAmt'); taps++; await p.keyboard.type('140');
      must(/(বাকি থাকল হবে|Baki left will be): ৳/.test(await p.$eval('#kpnPrev', (e) => e.innerText)), `${tag}: "বাকি থাকল হবে: ৳…"`);
      await p.screenshot({ path: path.join(OUT, `b097-${tag}-3.png`) });
      await p.click('#kpnGo'); taps++; await p.waitForTimeout(1500);
      const L = await p.evaluate(() => window.__flKhata.lines.slice(-1)[0]);
      must(taps === 3 && (await dueOf(seed.karim)) === due0 + 14000 && L.cols[0] === 14000 && !(await p.evaluate(() => document.querySelector('#kpgNew').classList.contains('open'))), `${tag}: written in three taps; the row is compact again`);
      // leaving it empty folds it back
      await p.click('#kpnOpen'); await p.waitForTimeout(300); await p.click('#kpgHead .kpg-who'); await p.waitForTimeout(500);
      must(!(await p.evaluate(() => document.querySelector('#kpgNew').classList.contains('open'))), `${tag}: left empty, it folds back to one line`);
      // ⋮ কাস্টমারের তথ্য has "সাধারণত কেনেন"
      if (lang === 'bn') {
        must(await menu('কাস্টমারের তথ্য'), '⋮ কাস্টমারের তথ্য');
        const CI = await p.$eval('#dlg[open] .ci', (e) => e.innerText.replace(/\s+/g, ' '));
        must(/সাধারণত কেনেন/.test(CI) && /চাল/.test(CI) && /০১৭১২/.test(CI) && /খাতা নম্বর ১২/.test(CI), 'customer info: details and "সাধারণত কেনেন"');
        await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(300);
      }
    }
    // an overpaid customer: "দোকান দেবে ৳১,১৬৪" in blue, never −৳ in red
    await p.evaluate(() => { const b = document.querySelector('#crumbBack'); if (b) b.click(); }); await p.waitForTimeout(500);
    await boot(); await khata(); await pageOpen(seed.monir); await p.waitForTimeout(400);
    const SO = await p.evaluate(() => { const kb = document.querySelector('.kpg-led .lr.last .c5'), du = document.querySelector('#kpgHead .kpg-due'); return { kb: kb.innerText.replace(/\s+/g, ' ').trim(), kbc: getComputedStyle(kb).color, due: du.innerText.replace(/\s+/g, ' ').trim(), duc: getComputedStyle(du.querySelector('b')).color, minus: /−|-৳/.test(document.querySelector('#kpg').innerText) }; });
    const blue = theme === 'light' ? 'rgb(31, 95, 209)' : 'rgb(140, 184, 255)';
    must(SO.kb === (lang === 'bn' ? 'দোকান দেবে ৳১,১৬৪' : 'Shop owes ৳1,164') && (SO.due === SO.kb || (vw <= 340 && SO.kb.endsWith(SO.due) /* b124: the one-row head */)) && SO.kbc === blue && SO.duc === blue && !SO.minus, `${tag}: overpaid — "${SO.kb}" in blue, the page total the same`);
    await p.screenshot({ path: path.join(OUT, `b097-${tag}-4.png`) });
  }
  // the subscription line: Home only, one line, ✕ until tomorrow
  await p.setViewportSize({ width: 360, height: 780 });
  await p.evaluate(async () => { await window.fl.call('local.set', { theme: 'light', lang: 'bn' }); }); await p.waitForTimeout(800);
  await boot();
  const sub = async () => p.evaluate(() => { const S = window.__fl.S; S.app.online = true; S.app.licence = { ...(S.app.licence || {}), state: 'active', daysLeft: 4 }; window.__fl.renderBanners(); const b = document.querySelector('.banner.sub-line'); return b ? { t: b.innerText.replace(/\s+/g, ' ').trim(), h: Math.round(b.getBoundingClientRect().height) } : null; });
  const SB = await sub();
  must(SB && /^সাবস্ক্রিপশন ৪ দিনে শেষ নবায়ন করুন › ✕$/.test(SB.t) && SB.h <= 52, `Home: one line "${SB && SB.t}" (${SB && SB.h}px)`);
  await p.screenshot({ path: path.join(OUT, 'b097-5-sub.png') });
  await sub(); await p.evaluate(() => document.querySelector('#subGo').click()); await p.waitForSelector('#dlg[open] .sub-sheet');
  must(/০১৩৪৪-৪৭২৪৯৭/.test(await p.$eval('#dlg[open] .sub-sheet', (e) => e.innerText)), 'tap → the phone number to call');
  await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(300);
  await toTab('khata'); await p.waitForTimeout(300);
  must(!(await p.evaluate(() => { const S = window.__fl.S; S.app.online = true; S.app.licence = { ...(S.app.licence || {}), state: 'active', daysLeft: 4 }; window.__fl.renderBanners(); return !!document.querySelector('.banner.sub-line'); })), 'not on other screens');
  await toTab('counter'); await p.waitForTimeout(300); await sub();
  await p.evaluate(() => document.querySelector('#subX').click()); await p.waitForTimeout(300);
  must(!(await sub()), '✕ hides it until tomorrow');
  await p.evaluate(() => localStorage.removeItem('fl.subHide'));
  must(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await browser.close();
}
main().then(() => { console.log('\nb097 passed'); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
