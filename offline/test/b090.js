#!/usr/bin/env node
/*
 * b090 — খাতা as the paper khata: the page list (page numbers in the margin, jump, gaps, sort, 🔍, call on every row),
 * the khata page (তারিখ | বিবরণ | বাকি দিলাম | পেলাম | বাকি থাকল, balancing line by line), page turning by swipe,
 * "পাতা পাঠান" (the page as a picture), "নতুন কাস্টমার" (free page, ফোনবুক), the opening balance, the dialer.
 *   node test/b090.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-90-'));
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
    await f('svc.saveSettings', { key: 'khata', value: { autoPage: 'false' } }); // (b101: "নতুন লোক" is added without a number)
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
    await f('svc.saveSettings', { key: 'khata', value: { autoPage: 'true' } });
    return { rahim, jamal, karim, shuvo, monir, nopage, s1: s1.id };
  });

  const stubOpen = () => p.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; }; });
  const boot = async () => { await p.goto('file://' + APP); await unlock(); await p.waitForTimeout(700); await stubOpen(); };
  const khata = async () => { await toTab('khata'); await p.waitForSelector('.kp-list'); await p.waitForTimeout(500); };
  const LIST = () => p.evaluate(() => [...document.querySelectorAll('#khList > *:not(.kp-giveall)')].map((r) => r.classList.contains('kp-gap') ? { gap: r.textContent.trim(), from: +r.dataset.kgap } : r.classList.contains('kp-none-h') ? { head: r.textContent.trim() } : { id: r.dataset.open, pg: (r.querySelector('.kp-pg b') || {}).textContent, name: r.querySelector('.kp-m b').textContent, sub: r.querySelector('.kp-m small').textContent, rem: (r.querySelector('.kp-rem') || {}).textContent || '', due: r.querySelector('.kp-due').innerText.trim(), call: !!r.querySelector('.kp-call'), give: !!r.querySelector('.kp-give') }));
  const dueOf = (id) => p.evaluate(async (x) => (await window.fl.call('svc.listCustomers', {})).find((c) => c.id === x).due, id);
  const pageOpen = async (id) => { await p.click(`.kp-row[data-open="${id}"] .kp-m`); await p.waitForSelector(`#kpg[data-kid="${id}"] .kpg-tbl`); await p.waitForTimeout(600); };
  const crumb = () => p.$eval('#crumbPage', (e) => e.textContent.replace(/\s+/g, ' ').trim());
  const cdp = await ctx.newCDPSession(p);
  const swipe = async (x0, y0, x1, y1) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] }); for (let i = 1; i <= 8; i++) { await p.waitForTimeout(14); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * i) / 8, y: y0 + ((y1 - y0) * i) / 8 }] }); } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(900); };
  await p.evaluate(() => { try { localStorage.setItem('fl.vnTipSeen', '1'); } catch (e) { /* */ } });

  step('1 · (b101) the খাতা list: names first, the page number a small tag, no gap / go-to rows');
  await boot(); await khata();
  const RW = () => p.evaluate(() => [...document.querySelectorAll('#khList .kp-hit, #khList .kp-row')].map((r) => r.classList.contains('kp-hit') ? { hit: true, name: (r.querySelector('.kp-hit-m b') || {}).textContent, pg: (r.querySelector('.kp-hit-pg b') || {}).textContent }
    : { id: r.dataset.open, name: r.querySelector('.kp-l1 b').textContent, tag: (r.querySelector('.kp-tag') || {}).textContent || '', due: r.querySelector('.kp-r').innerText.replace(/\s+/g, ' ').trim(), call: !!r.querySelector('.kp-call') }));
  const hero = await p.$eval('.kh-hero', (e) => e.innerText.replace(/\s+/g, ' '));
  must(/মোট পাওনা ৳৫,৮৮৫/.test(hero) && /৬\sজনের মধ্যে ৪\sজনের কাছে বাকি/.test(hero) /* b136 */ && !/পাতা/.test(hero), `hero: "${hero}"`);
  const chips = await p.evaluate(() => [...document.querySelectorAll('.kh-sort [data-kps]')].map((b) => (b.classList.contains('on') ? '*' : '') + b.textContent));
  must(chips.join('|') === 'খাতা নং|*বাকি|সাম্প্রতিক|নাম' /* b136 */, `sort chips: ${chips.join(' · ')}`);
  let L = await RW();
  must(!(await p.$('.kp-gap, .kp-jump, .kp-giveall, .kp-none-h')), 'no gap rows, no পাতা [ ] যান row, no banner');
  const karimRow = L.find((x) => x.id === seed.karim), jamalRow = L.find((x) => x.id === seed.jamal), noRow = L.find((x) => x.id === seed.nopage);
  must(karimRow.tag === 'খাতা ১২' && /^৳১,৭০৫/.test(karimRow.due) && noRow.tag === '', `করিম: ${karimRow.tag} · ${karimRow.due}; no number → no tag`);
  must(/^বাকি নেই/.test(jamalRow.due) && L.every((x) => x.call === /^৳/.test(x.due)), '"বাকি নেই" at 0; a call button for everyone who owes (b136), no one else');
  await p.screenshot({ path: path.join(OUT, 'b090-1-list.png') });

  step('2 · (b101) search: a number puts that page on top; an empty page asks; phone; sort (remembered)');
  await p.fill('#khSearch', '১৩'); await p.waitForTimeout(400);
  L = await RW(); must(L[0].hit && L[0].name === 'শুভ মিয়া' && L[0].pg === '১৩', '"১৩" → page 13 on top');
  await p.fill('#khSearch', '15'); await p.waitForTimeout(400);
  must(/খাতা ১৫ খালি — নতুন কাস্টমার লিখবেন\?/.test(await p.textContent('#khList .kp-hit.empty')), '"খাতা ১৫ খালি — নতুন কাস্টমার লিখবেন?"');
  await p.click('#khList [data-knew]'); await p.waitForSelector('.kn [name=pageno]'); await p.waitForTimeout(300);
  must((await p.inputValue('.kn [name=pageno]')) === '১৫', '→ the new-customer sheet with page ১৫');
  await p.click('#dlg .sx-x'); await p.waitForTimeout(400);
  await p.fill('#khSearch', '0181122'); await p.waitForTimeout(400);
  L = await RW(); must(L.length === 1 && L[0].name === 'রহিম স্টোর', 'by phone');
  await p.fill('#khSearch', ''); await p.waitForTimeout(300);
  L = await RW(); must(L.map((x) => x.name).slice(0, 3).join(',') === 'শুভ মিয়া,করিম উদ্দিন,রহিম স্টোর', 'বাকি বেশি: biggest due first');
  await p.click('[data-kps="name"]'); await p.waitForTimeout(300);
  L = await RW(); must(L[0].name === 'করিম উদ্দিন' && L[L.length - 1].name === 'শুভ মিয়া', `নাম: ${L.map((x) => x.name).join(', ')}`);
  await boot(); await khata();
  must(await p.$eval('[data-kps="name"]', (b) => b.classList.contains('on')), 'the sort is remembered after a restart');
  await p.click('[data-kps="page"]'); await p.waitForTimeout(300);
  await p.evaluate((id) => window.fl.call('svc.updateCustomer', { id, pageNo: '14' }), seed.nopage); await boot(); await khata();
  L = await RW(); must(L.find((x) => x.id === seed.nopage).tag === 'খাতা ১৪', 'a number given later shows as its tag');

  step('3 · + নতুন কাস্টমার: the free page fills itself, duplicates are caught, ফোনবুক, the page opens');
  await p.click('#kpNew'); await p.waitForSelector('.kn [name=pageno]'); await p.waitForTimeout(400);
  const N = await p.evaluate(() => ({ pg: document.querySelector('.kn [name=pageno]').value, hint: document.querySelector('#knHint').textContent, hc: getComputedStyle(document.querySelector('#knHint')).color, t: document.querySelector('.kn').innerText.replace(/\s+/g, ' ') }));
  must(N.pg === '১', `(b101) the smallest free page fills itself: ${N.pg}`);
  must(/নতুন কাস্টমার/.test(N.t) && /খাতা নং/.test(N.t) && /নাম/.test(N.t) && /মোবাইল/.test(N.t) && /ফোনবুক/.test(N.t) && /গ্রাম \/ ঠিকানা/.test(N.t) && /কাগজের খাতায় আগের বাকি আছে\? যোগ করুন ›/.test(N.t) && /খাতা খুলুন ✓/.test(N.t), 'all the fields and the old-baki link');
  await p.screenshot({ path: path.join(OUT, 'b090-2-new.png') });
  await p.fill('.kn [name=pageno]', '12'); await p.waitForTimeout(600);
  must(/খাতা ১২.*করিম উদ্দিন/.test(await p.textContent('#knHint')), `a used page: "${await p.textContent('#knHint')}"`);
  await p.fill('.kn [name=pageno]', '15'); await p.waitForTimeout(500);
  await p.click('#knGo'); must(/নাম/.test(await p.textContent('#knErr')), 'the name is required');
  await p.evaluate(() => { window.__flPickContact = async () => ({ name: 'জাকির হোসেন', phone: '+880 1877-445566' }); });
  await p.click('#knBook'); await p.waitForTimeout(300);
  must((await p.inputValue('.kn [name=phone]')) === '01877445566' && (await p.inputValue('.kn [name=name]')) === 'জাকির হোসেন', 'ফোনবুক fills the number (and the empty name)');
  await p.fill('.kn [name=area]', 'চরপাড়া');
  const sales0 = await p.evaluate(async () => JSON.stringify((await window.fl.call('svc.todayNumbers')).sales));
  await p.click('#knOld'); await p.waitForSelector('.ko [name=amount]'); await p.waitForTimeout(400);
  const zakir = await p.evaluate(async () => (await window.fl.call('svc.listCustomers', {})).find((c) => c.name === 'জাকির হোসেন'));
  must(zakir && zakir.page_no === 15 && zakir.area === 'চরপাড়া', 'the link creates the customer (page ১৫) and opens "পুরোনো খাতা থেকে আনুন"');
  const O = await p.evaluate(() => document.querySelector('.ko').innerText.replace(/\s+/g, ' '));
  must(/পুরোনো খাতা থেকে আনুন/.test(O) && /কাগজের খাতার পাতা/.test(O) && /কত বাকি ছিল/.test(O) && /কোন তারিখ পর্যন্ত/.test(O) && /নোট \(ইচ্ছা হলে\)/.test(O) && /খাতা শুরু করুন ✓/.test(O), 'the opening-balance sheet');
  await p.fill('.ko [name=amount]', '1730'); await p.fill('.ko [name=note]', 'পুরোনো লাল খাতা থেকে'); await p.waitForTimeout(200);
  must(/আগের হিসাব/.test(await p.textContent('#koPrev')) && /পুরোনো খাতা/.test(await p.textContent('#koPrev')) && /৳১,৭৩০/.test(await p.textContent('#koPrev')), 'preview of the first line: আগের হিসাব · পুরোনো খাতা · ৳১,৭৩০');
  await p.screenshot({ path: path.join(OUT, 'b090-3-opening.png') });
  await p.click('#koGo'); await p.waitForSelector(`#kpg[data-kid="${zakir.id}"] .kpg-tbl`); await p.waitForTimeout(700);
  const Z = await p.evaluate(() => ({ t: document.querySelector('.kpg-led').innerText.replace(/\s+/g, ' '), due: document.querySelector('.kpg-due').innerText.replace(/\s+/g, ' ') }));
  must((await crumb()) === 'খাতা ১৫ জাকির হোসেন' && /পুরোনো খাতা থেকে ৳১,৭৩০/.test(Z.t) && Z.due === 'মোট বাকি ৳১,৭৩০', 'the new page opens: first line "আগের হিসাব · পুরোনো খাতা", মোট বাকি ৳১,৭৩০');
  must((await dueOf(zakir.id)) === 173000 && (await p.evaluate(async () => JSON.stringify((await window.fl.call('svc.todayNumbers')).sales))) === sales0, 'it counts in the due, not in today\'s sales');
  must(!(await p.evaluate(async (id) => (await window.fl.call('svc.homeFeed', {})).rows.some((r) => r.customerId === id || r.name === 'জাকির হোসেন'), zakir.id)), '… and is not a transaction on Home');

  step('4 · the khata page: columns, line by line, the last বাকি থাকল = the due everywhere');
  await p.click('#crumbBack'); await p.waitForSelector('.kp-list'); await p.waitForTimeout(400);
  must(/৳৭,৬১৫/.test(await p.$eval('.kh-hero', (e) => e.innerText)), 'মোট পাওনা includes the opening balance');
  await pageOpen(seed.karim);
  const PG = await p.evaluate(() => { const k = document.querySelector('#kpg'), tb = k.querySelector('.kpg-tbl');
    const top = k.querySelector('.kpg-top').innerText.replace(/\s+/g, ' ');
    return { top, th: [...tb.querySelectorAll('.lr.lh > div')].map((x) => x.textContent), mons: [...tb.querySelectorAll('.kpg-mon')].length, rows: [...tb.querySelectorAll('.lr[data-ke]')].map((r) => [...r.children].map((c) => c.innerText.replace(/\s+/g, ' ').trim())),
      acts: [...k.querySelectorAll('.kpg-acts3 button')].map((b) => b.innerText.trim()), callBg: getComputedStyle(k.querySelector('.kpg-call')).backgroundColor, prom: (k.querySelector('.kpg-prom') || {}).innerText || '',
      main: [...k.querySelectorAll('.kpg-main button')].map((b) => b.innerText.trim() + '|' + getComputedStyle(b).backgroundColor), small: [...k.querySelectorAll('.kpg-small button')].map((b) => b.innerText.replace(/\s+/g, ' ').trim()), nav: [...k.querySelectorAll('.kp-pbar button')].map((b) => b.innerText.replace(/\s+/g, ' ').trim()),
      lastBg: getComputedStyle(tb.querySelector('.lr.last .c5')).backgroundColor, marg: getComputedStyle(tb.querySelector('.c1')).borderRightColor, paper: getComputedStyle(k.querySelector('.paper')).backgroundColor,
      bottom: (() => { const v = document.querySelector('#kpgMid').getBoundingClientRect(), l = document.querySelector('#kpg .lr.last').getBoundingClientRect(), n = document.querySelector('#kpgNew').getBoundingClientRect(); return l.top >= v.top && n.bottom <= v.bottom + 1; })(), barVis: k.querySelector('.kpg-bar').getBoundingClientRect().bottom <= innerHeight + 1, f: window.__flKhata }; });
  must(/খাতা ১২ (ক )?করিম উদ্দিন/.test(PG.top) /* (b126: the photo / letter circle beside the name) */ && /০১৭১২-৩৪৫৬৭৮ · গ্রাম: চরপাড়া/.test(PG.top) && /মোট বাকি ৳১,৭০৫/.test(PG.top), `paper card: "${PG.top}"`);
  must(PG.th.join('|') === 'তারিখ|বিবরণ|বাকি দিলাম|পেলাম|বাকি থাকল' && PG.mons >= 1, `columns ${PG.th.join(' | ')}; month dividers`);
  must(PG.rows.length === 6 && /পুরোনো খাতা থেকে ৳৯৫০/.test(PG.rows[0][1]) && PG.rows[0][4] === '৳৯৫০' && /^চাল/.test(PG.rows[1][1]) && PG.rows[1].slice(2).join('|') === '৳৭৮০||৳১,৭৩০' && PG.rows[2].slice(1).join('|') === 'টাকা পেলাম (ক্যাশ)||৳৫০০|৳১,২৩০' && /^তেল ১ × ৳১৮৫ = ৳১৮৫ চিনি .*ডাল/.test(PG.rows[3][1]) /* b110: quantity × price under each item */ && PG.rows[3].slice(2).join('|') === '৳৪৬৫||৳১,৬৯৫' && PG.rows[4].slice(1).join('|') === 'টাকা পেলাম (বিকাশ)||৳৩০০|৳১,৩৯৫' && /^সাবান .*ডিম /.test(PG.rows[5][1]) && PG.rows[5].slice(2).join('|') === '৳৩১০||৳১,৭০৫', `lines: ${PG.rows.map((r) => r.slice(1).join(' ')).join(' ‖ ')}`);
  let bal = 0, okLines = true; PG.f.lines.forEach((l, i) => { bal = i === 0 ? l.balance : bal + l.cols[0] - l.cols[1]; if (bal !== l.balance) okLines = false; });
  must(okLines && PG.f.last === 170500 && PG.f.closing === PG.f.owes && (await dueOf(seed.karim)) === 170500, 'each line: before + বাকি দিলাম − পেলাম = বাকি থাকল; the last = the due everywhere (৳১,৭০৫)');
  must(PG.acts.join('|') === 'কল করুন|মনে করান|WhatsApp' && PG.callBg === 'rgb(22, 131, 74)' && /দেবে বলেছে: আজ, .*বার · ৳৫০০/.test(PG.prom.replace(/\s+/g, ' ')) && /বদলান/.test(PG.prom), `top buttons ${PG.acts.join(' · ')}; strip "${PG.prom.replace(/\s+/g, ' ').trim()}"`);
  must(PG.main.join(' ') === '+ বাকি দিলাম|rgb(212, 59, 50) ✓ টাকা পেলাম|rgb(22, 131, 74)' && PG.small.join('|') === 'পাতা পাঠান|প্রিন্ট|বদলান' && PG.barVis, `bottom: ${JSON.stringify([PG.main, PG.small, PG.barVis])}`);
  must(PG.nav.length === 3 && /পাতা ১ \/ ১/.test(PG.nav[1]) && /শেষ পাতা/.test(PG.nav[2]), `(b124) the page bar: ${PG.nav.join(' | ')}`);
  must(PG.lastBg === 'rgb(253, 236, 234)' && PG.marg === 'rgb(231, 179, 174)' && PG.paper === 'rgb(255, 253, 246)' && PG.bottom, 'paper look; opened scrolled to the newest line');
  await p.screenshot({ path: path.join(OUT, 'b090-4-page.png') });
  await p.click('.kpg-got'); await p.waitForSelector('#dlg[open]'); await p.waitForTimeout(400);
  must(await p.$('#dlg[open] input'), '✓ টাকা পেলাম opens the payment sheet'); await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(300);

  // (b124: a swipe turns the pages of ONE khata; at its end a pill leads to the next / previous customer)
  const nextKhata = async () => { await p.waitForSelector('.kp-npill', { timeout: 3000 }); await p.evaluate(() => document.querySelector('.kp-npill').click()); await p.waitForTimeout(900); };
  step('5 · at the end of a khata: swipe → the pill to the next / previous customer; a vertical scroll never turns');
  await p.evaluate(() => { const h = document.querySelector('#kpHint'); if (h) h.remove(); });
  await swipe(300, 420, 60, 430); await nextKhata();
  must((await crumb()) === 'খাতা ১৩ শুভ মিয়া', `swipe left → "${await crumb()}"`);
  await swipe(60, 420, 300, 415); await nextKhata();
  must((await crumb()) === 'খাতা ১২ করিম উদ্দিন', 'swipe right → back to খাতা ১২');
  await swipe(200, 560, 240, 260);
  must((await crumb()) === 'খাতা ১২ করিম উদ্দিন', 'a vertical scroll (with some drift) does not turn the page');
  await swipe(60, 420, 300, 415); await nextKhata();
  must((await crumb()) === 'খাতা ১১ জামাল ভাই', 'the "‹ আগের খাতা" pill');
  for (let i = 0; i < 3; i++) { await swipe(300, 420, 60, 425); await nextKhata(); }
  must((await crumb()) === 'খাতা ১৪ নতুন লোক', `empty numbers are skipped in order (… → "${await crumb()}")`);
  await p.click('#crumbBack'); await p.waitForSelector('.kp-list'); await p.waitForTimeout(400);
  must(true, 'back returns to the list');

  step('6 · পাতা পাঠান: the page as a picture; (b124) এই পাতা · সব পাতা');
  await pageOpen(seed.karim);
  await p.click('.kpg-small [data-act="sharekhata"]'); await p.waitForSelector('#kpsPrev img'); await p.waitForTimeout(500);
  const S1 = await p.evaluate(() => ({ t: document.querySelector('.kps').innerText.replace(/\s+/g, ' '), img: window.__flPageImg, nat: [document.querySelector('#kpsPrev img').naturalWidth, document.querySelector('#kpsPrev img').naturalHeight] }));
  must(/পাতা পাঠান/.test(S1.t) && /এই পাতা সব পাতা/.test(S1.t) && /WhatsApp অন্য অ্যাপ ছবি রাখুন/.test(S1.t) && /কোথাও আপলোড হয় না/.test(S1.t), 'sheet: the two choices and the three buttons');
  must(S1.img.scope === 'this' && S1.img.size > 20000 && S1.nat[0] === 1080 && S1.img.due === 170500, `picture ${S1.nat.join('×')}, ${Math.round(S1.img.size / 1024)} KB`);
  await p.click('[data-kpm="all"]'); await p.waitForFunction(() => window.__flPageImg.scope === 'all', null, { timeout: 8000 });
  { const I = await p.evaluate(() => [window.__flPageImg.pages.join(), document.querySelectorAll('#kpsPrev img').length, window.__flKhata.pages]); must(I[0].split(',').length === I[2] && I[1] === I[2], `সব পাতা: ${I[1]} picture(s) for ${I[2]} page(s)`); }
  await p.screenshot({ path: path.join(OUT, 'b090-5-send.png') });
  await p.click('#dlg .sx-x'); await p.waitForTimeout(400);
  await p.click('.kpg-wa'); await p.waitForSelector('#kpsPrev img'); must(true, 'the top "WhatsApp" opens the same sheet'); await p.click('#dlg .sx-x'); await p.waitForTimeout(400);

  step('7 · 📞: the dialer with the number; no number → "মোবাইল নম্বর নেই" → add it');
  await stubOpen();
  await p.click('.kpg-call'); await p.waitForTimeout(600);
  must((await p.evaluate(() => window.__opened)).some((u) => u === 'tel:+8801712345678'), `কল করুন opens the dialer (${await p.evaluate(() => window.__opened.join(','))})`);
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); try { localStorage.removeItem('fl.lastCall'); } catch (e) { /* */ } });
  await p.click('#crumbBack'); await p.waitForSelector('.kp-list'); await p.waitForTimeout(400);
  await stubOpen();
  await p.click(`[data-kcall="${seed.rahim}"]`); await p.waitForTimeout(500);
  must((await p.evaluate(() => window.__opened)).some((u) => u === 'tel:+8801811223344') && (await p.evaluate(() => document.documentElement.dataset.tab)) === 'khata', 'the list\'s 📞 dials without opening the page');
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
  await p.click(`[data-kcall="${seed.monir}"]`); await p.waitForSelector('#dlg[open] .kp-ask');
  must(/মোবাইল নম্বর নেই/.test(await p.textContent('.kp-ask')) && /নম্বর যোগ করুন/.test(await p.textContent('.kp-ask')), '"মোবাইল নম্বর নেই" + "নম্বর যোগ করুন"');
  await p.click('#kpAddPhone'); await p.waitForSelector('#dlg[open] [name=phone]'); must(true, '→ the customer edit'); await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(300);

  step('8 · 360/412 · light/night · bn/en');
  for (const [vw, vh] of [[360, 780], [412, 915]]) for (const theme of ['light', 'dark']) for (const lang of ['bn', 'en']) {
    await p.setViewportSize({ width: vw, height: vh });
    await p.evaluate(async ([th, lg]) => { await window.fl.call('local.set', { theme: th, lang: lg }); }, [theme, lang]); await p.waitForTimeout(1500);
    await boot(); await khata();
    const tag = `${vw}x${vh}-${theme === 'light' ? 'day' : 'night'}-${lang}`;
    const A = await p.evaluate(() => { const j = document.querySelector('.kp-find'); return { fit: j.scrollWidth <= j.clientWidth + 1 && [...document.querySelectorAll('.kp-row')].every((r) => r.scrollWidth <= r.clientWidth + 1), nw: document.querySelector('#kpNew').innerText.trim(), tag: getComputedStyle(document.querySelector('.kp-tag')).backgroundColor }; });
    must(A.fit && A.nw === (lang === 'bn' ? '+ নতুন' : '+ New'), `${tag}: (b101) the list fits; "${A.nw}"`);
    if (theme === 'dark') must(A.tag === 'rgba(0, 0, 0, 0)', `${tag}: the page number is plain text (b136)`);
    await p.screenshot({ path: path.join(OUT, `b090-${tag}-1.png`) });
    await pageOpen(seed.karim);
    const B = await p.evaluate(() => { const k = document.querySelector('#kpg'), tb = k.querySelector('.kpg-tbl'); return { th: [...tb.querySelectorAll('.lr.lh > div')].map((x) => x.textContent).join('|'), fit: tb.getBoundingClientRect().right <= innerWidth && k.scrollWidth <= k.clientWidth + 1 && [...k.querySelectorAll('.kpg-acts3 button, .kpg-main button')].every((b) => b.scrollWidth <= b.clientWidth + 1), paper: getComputedStyle(k.querySelector('.paper')).backgroundColor, band: getComputedStyle(k.querySelector('.kpg-top')).backgroundColor, red: getComputedStyle(tb.querySelector('.lr[data-ke] .c3')).color, green: getComputedStyle(tb.querySelector('.lr[data-ke] .c4')).color, rule: getComputedStyle(tb.querySelector('.lr[data-ke]')).borderBottomColor, last: window.__flKhata.last }; });
    must(B.fit && B.last === 170500 && B.th === (lang === 'bn' ? 'তারিখ|বিবরণ|বাকি দিলাম|পেলাম|বাকি থাকল' : 'Date|Details|Baki given|Got|Baki left'), `${tag}: the page fits; ${B.th}`);
    if (theme === 'dark') must(B.paper === 'rgb(26, 38, 56)' && B.band === 'rgb(30, 51, 84)' && B.red === 'rgb(255, 129, 120)' && B.green === 'rgb(79, 224, 143)' && B.rule === 'rgb(46, 61, 84)', `${tag}: night page #1A2638, band #1E3354, rules #2E3D54, red #FF8178, green #4FE08F ${JSON.stringify(B)}`);
    await p.screenshot({ path: path.join(OUT, `b090-${tag}-2.png`) });
    await p.click('#crumbBack'); await p.waitForSelector('.kp-list'); await p.waitForTimeout(300);
    await p.click('#kpNew'); await p.waitForSelector('.kn'); await p.waitForTimeout(400);
    must(await p.evaluate(() => { const d = document.querySelector('#dlg'); return d.getBoundingClientRect().top >= 0 && d.scrollHeight <= d.clientHeight + 1; }), `${tag}: the new-customer sheet fits`);
    await p.screenshot({ path: path.join(OUT, `b090-${tag}-3.png`) });
    await p.click('#dlg .sx-x'); await p.waitForTimeout(300);
  }
  await p.evaluate(() => window.fl.call('local.set', { theme: 'light', lang: 'bn' }));
  must(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await browser.close();
}
main().then(() => { console.log('\nb090 passed'); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
