#!/usr/bin/env node
/*
 * b091 — write, correct and cut on the khata page: the amber last row (বাকি দিলাম / পেলাম / শুধু নোট), tap a line →
 * the edit box, the old amount struck with the new one, "✂ কাটা হয়েছে", কাটা লাইন দেখান, বদলের ইতিহাস, who needs a PIN.
 *   node test/b091.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-91-'));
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

  step('1 · the last row is always an empty amber line: + বাকি দিলাম · ✓ পেলাম · ✎ শুধু নোট');
  await boot(); await khata(); await pageOpen(seed.karim);
  const N0 = await p.evaluate(() => { const n = document.querySelector('#kpgNew'), c = getComputedStyle(n), tb = document.querySelector('.kpg-tbl'); return { bg: c.backgroundColor, bt: c.borderTopStyle + ' ' + c.borderTopColor, chips: [...n.querySelectorAll('.kpn-chip')].map((b) => b.textContent.trim()), after: !!(tb.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING), open: n.classList.contains('open'), h: [...n.querySelectorAll('.kpn-chip')].every((b) => b.getBoundingClientRect().height >= 34) }; }); // (b098: the reference chip — padding 8px 4px, ~36dp)
  must(/dashed rgb\(245, 165, 36\)/.test(N0.bt) && N0.after && !N0.open && /নতুন লাইন লিখুন…/.test(await p.$eval('#kpnOpen', (e) => e.textContent)), `(b097) one compact line "＋ নতুন লাইন লিখুন…" with a dashed amber top, under the last line`);
  await p.click('#kpnOpen'); await p.waitForTimeout(300);
  const N0o = await p.evaluate(() => { const n = document.querySelector('#kpgNew'); return { bg: getComputedStyle(n).backgroundColor, h: [...n.querySelectorAll('.kpn-chip')].every((b) => b.getBoundingClientRect().height >= 34) }; }); // (b098: the reference chip — padding 8px 4px, ~36dp)
  must(N0o.bg === 'rgb(255, 248, 225)' && N0o.h, `tapped: the amber #FFF8E1 line, chips as the reference (${N0o.bg})`);
  await p.click('#kpgHead .kpg-who'); await p.waitForTimeout(400);
  must(N0.chips.join('|') === '+ বাকি দিলাম|✓ পেলাম|✎ শুধু নোট', `chips: ${N0.chips.join(' · ')}`);
  const due0 = await dueOf(seed.karim);
  await writeLine('gave', 'চাল ২ কেজি', 250);
  const pv = await p.$eval('#kpnPrev', (e) => e.innerText.replace(/\s+/g, ' '));
  must(pv === 'বাকি থাকল হবে: ৳১,৯৫৫' && (await p.textContent('#kpnGo')).trim() === 'লাইন লিখুন ✓', `the preview: "${pv}"; "লাইন লিখুন ✓"`);
  await p.screenshot({ path: path.join(OUT, 'b091-1-write.png') });
  await p.click('#kpnGo'); await p.waitForTimeout(1200);
  let L1 = await lines(); const gaveId = L1[L1.length - 1].id;
  must((await dueOf(seed.karim)) === due0 + 25000 && L1[L1.length - 1].balance === due0 + 25000 && L1[L1.length - 1].cols[0] === 25000 && /চাল ২ কেজি/.test(await rowTxt(gaveId)), 'বাকি দিলাম ৳২৫০ "চাল ২ কেজি": a new last line, the due goes up, no PIN');
  must(await p.evaluate(() => !document.querySelector('#kpgNew').classList.contains('open') && document.querySelector('#kpnAmt').value === ''), 'the amber line is empty again');
  await writeLine('got', '', 100);
  must((await p.$eval('#kpnPrev', (e) => e.innerText.replace(/\s+/g, ' '))) === 'বাকি থাকল হবে: ৳১,৮৫৫', 'পেলাম: the preview goes down');
  await p.click('#kpnGo'); await p.waitForTimeout(1200);
  L1 = await lines(); const gotId = L1[L1.length - 1].id;
  must((await dueOf(seed.karim)) === due0 + 15000 && L1[L1.length - 1].cols[1] === 10000, 'পেলাম ৳১০০: in the পেলাম column, the due goes down');
  await writeLine('note', 'শুক্রবার দেবে বলেছে');
  must(await p.evaluate(() => document.querySelector('#kpnAmt').classList.contains('hidden') && document.querySelector('#kpnPrev').textContent === ''), 'শুধু নোট: no amount, no preview');
  await p.click('#kpnGo'); await p.waitForTimeout(1200);
  L1 = await lines(); const noteId = L1[L1.length - 1].id;
  const NT = await p.evaluate((id) => { const r = document.querySelector(`.kpg-led .lr[data-ke="${id}"]`); return { t: r.innerText.replace(/\s+/g, ' ').trim(), cls: r.className, col: getComputedStyle(r.querySelector('.c2')).color }; }, noteId);
  must(/✎ শুক্রবার দেবে বলেছে/.test(NT.t) && /kpg-note/.test(NT.cls) && NT.col === 'rgb(138, 129, 112)' && (await dueOf(seed.karim)) === due0 + 15000 && L1[L1.length - 1].balance === due0 + 15000, `the note is a grey line; no money moves ("${NT.t}")`);
  await p.$eval('#kpgNew [data-kn="gave"]', (b) => b.click()); await p.waitForTimeout(200); await p.fill('#kpnAmt', ''); await p.click('#kpnGo'); await p.waitForTimeout(300);
  must((await p.textContent('#kpnErr')) === 'টাকার অঙ্ক লিখুন', 'no amount: "টাকার অঙ্ক লিখুন"');
  await p.$eval('#kpgNew [data-kn="gave"]', (b) => b.click());
  const homeHas = await p.evaluate(async (ids) => { const h = await window.fl.call('svc.homeFeed', {}); return ids.map((i) => h.rows.some((r) => r.id === i)); }, [gaveId, gotId, noteId]);
  must(homeHas[0] && homeHas[1] && !homeHas[2], "the two money lines are in Home's list like any baki / আদায়; the note is not");

  step('2 · tap a line → the edit box; today\'s line, the owner: no PIN; the old amount stays, struck');
  await tapLine(gaveId);
  const E0 = await p.evaluate(() => { const f = document.querySelector('.kle'); return { h: f.querySelector('h2').textContent, what: f.querySelector('[name=what]').value, amt: f.querySelector('[name=amount]').value, date: f.querySelector('[name=at]').type, kind: [...f.querySelectorAll('[data-klk]')].map((b) => (b.classList.contains('on') ? '*' : '') + b.textContent), cut: f.querySelector('#kleCut').textContent.trim(), go: f.querySelector('#kleGo').textContent.trim(), pin: !!f.querySelector('.kle-pin') }; });
  must(E0.h === 'লাইন ঠিক করুন' && E0.what === 'চাল ২ কেজি' && E0.amt === '250' && E0.date === 'date' && E0.kind.join('|') === '*বাকি দিলাম|পেলাম' && E0.cut === '✂ লাইন কাটুন' && E0.go === 'ঠিক আছে ✓' && !E0.pin, `the edit box: বিবরণ, টাকা, তারিখ, বাকি দিলাম / পেলাম, "${E0.cut}", "${E0.go}"`);
  await p.screenshot({ path: path.join(OUT, 'b091-2-edit.png') });
  await p.fill('.kle [name=amount]', '200'); await p.fill('.kle [name=what]', 'চাল ২ কেজি (মিনিকেট)'); await p.click('#kleGo'); await p.waitForTimeout(1300);
  must(await closed() && (await dueOf(seed.karim)) === due0 + 10000, 'saved with no PIN; the due follows (৳২৫০ → ৳২০০)');
  const ED = await p.evaluate((id) => { const r = document.querySelector(`.kpg-led .lr[data-ke="${id}"]`), s = r.querySelector('.c3 s.kpg-old'), tag = r.querySelector('.kpg-ed'); return { old: s && s.textContent, oldDec: s && getComputedStyle(s).textDecorationLine, cell: r.querySelector('.c3').innerText.replace(/\s+/g, ' ').trim(), tag: tag && tag.textContent, col: tag && getComputedStyle(tag).color, what: r.querySelector('.kw-t').textContent }; }, gaveId);
  must(ED.old === '৳২৫০' && ED.oldDec === 'line-through' && ED.cell === '৳২৫০ ৳২০০' && /^✎ বদলানো · .+ · করিম$/.test(ED.tag) && ED.col === 'rgb(31, 95, 209)' && ED.what === 'চাল ২ কেজি (মিনিকেট)', `like ink: ${JSON.stringify(ED)}`);
  await p.screenshot({ path: path.join(OUT, 'b091-3-edited.png') });
  // the switch
  await tapLine(gotId); await p.click('.kle [data-klk="gave"]'); await p.click('#kleGo'); await p.waitForTimeout(1300);
  must((await dueOf(seed.karim)) === due0 + 30000 && (await lines()).find((l) => l.id === gotId).cols[0] === 10000, 'পেলাম → বাকি দিলাম: the line moves to the other column, the due follows');
  await tapLine(gotId); await p.click('.kle [data-klk="got"]'); await p.click('#kleGo'); await p.waitForTimeout(1300);
  must((await dueOf(seed.karim)) === due0 + 10000, '… and back');
  // a bill with goods
  await tapLine(seed.s1);
  const EG = await p.evaluate(() => { const f = document.querySelector('.kle'); return { amt: f.querySelector('[name=amount]').disabled, kind: [...f.querySelectorAll('[data-klk]')].every((b) => b.disabled), hint: (f.querySelector('.kle-hint') || {}).textContent || '', pin: (f.querySelector('.kle-pin') || {}).innerText || '', more: !!f.querySelector('#kleMore'), pay: !!f.querySelector('#klePay') }; });
  must(EG.amt && EG.kind && /এই বিলে মাল আছে/.test(EG.hint) && /আগের দিনের লাইন বদলাতে মালিকের PIN বা আঙুলের ছাপ লাগবে/.test(EG.pin) && EG.more, 'a bill with goods (an earlier day): amount locked, "বিস্তারিত দেখুন", the PIN notice');
  await p.click('#kleMore'); await p.waitForSelector('#dlg[open] .ed, #dlg[open] .tx1'); must(true, '"বিস্তারিত দেখুন" → the entry\'s own sheet'); await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(300);

  step('3 · an earlier day\'s line: the owner\'s PIN (wrong PIN refused); the date moves the line');
  const pay9 = (await p.evaluate(() => window.__flKhata.lines)).find((l) => l.cols[1] === 5000000 / 100);
  await tapLine(pay9.id);
  await p.fill('.kle [name=amount]', '450'); await p.click('#kleGo'); await p.waitForSelector('.txv'); await p.waitForTimeout(300);
  const V0 = await p.$eval('.txv', (e) => e.innerText.replace(/\s+/g, ' '));
  must(/লাইন ঠিক করুন/.test(V0) && /আগের দিনের লাইন বদলাতে মালিকের PIN বা আঙুলের ছাপ লাগবে/.test(V0), 'the PIN pad, with why');
  await padPin('9999'); must((await p.textContent('#txvErr')) === 'ভুল PIN' && (await dueOf(seed.karim)) === due0 + 10000, 'a wrong PIN: refused, nothing changed');
  const direct = await p.evaluate(async (id) => { try { await window.fl.call('line.edit', { id, amount: 1 }); return 'changed'; } catch (e) { return e.code; } }, pay9.id);
  const viaSvc = await p.evaluate(async (id) => { try { await window.fl.call('svc.lineEdit', { id, amount: 1 }); return 'changed'; } catch (e) { return e.code || 'refused'; } }, pay9.id);
  must(direct === 'bad_pin' && viaSvc !== 'changed', `without the PIN the backend refuses (${direct}); there is no svc.lineEdit (${viaSvc})`);
  await padPin('1234'); await p.waitForTimeout(1200);
  must(await closed() && (await dueOf(seed.karim)) === due0 + 15000 && /৳৫০০ ৳৪৫০/.test(await rowTxt(pay9.id)), 'the owner\'s PIN: ৳৫০০ → ৳৪৫০, both on the page');

  step('4 · ✂ লাইন কাটুন: today\'s own line — no PIN (two taps); an earlier day — the owner\'s PIN; it stays, struck; it counts nowhere');
  const nums0 = await numbers();
  await tapLine(gaveId); await p.click('#kleCut'); await p.waitForTimeout(300);
  must(!(await p.$('.txv')) && (await p.textContent('#kleCut')).trim() === '✂ কাটতে আবার চাপুন' && (await dueOf(seed.karim)) === due0 + 15000, "today's own line: no PIN pad; the first tap only asks \"কাটতে আবার চাপুন\"");
  await p.click('#kleCut'); await p.waitForTimeout(1300);
  const CT = await p.evaluate((id) => { const r = document.querySelector(`.kpg-led .lr[data-ke="${id}"]`); if (!r) return null; const tag = r.querySelector('.kpg-cutby'); return { cls: r.className, tag: tag && tag.textContent, what: getComputedStyle(r.querySelector('.kw-t')).textDecorationLine, amt: r.querySelector('.c3').innerText.trim(), amtDec: getComputedStyle(r.querySelector('.c3 s') || r.querySelector('.c3')).textDecorationLine, bal: r.querySelector('.c5').textContent.trim() }; }, gaveId);
  must(CT && /cut/.test(CT.cls) && /^✂ কাটা হয়েছে · করিম$/.test(CT.tag) && CT.what === 'line-through' && CT.amtDec === 'line-through' && /৳২০০/.test(CT.amt) && CT.bal === '', `the cut line stays, struck: "${CT && CT.tag}"`);
  const nums1 = await numbers();
  must((await dueOf(seed.karim)) === due0 - 5000 && nums1 !== nums0 && (await p.evaluate(() => window.__flKhata.closing === window.__flKhata.owes)), 'it counts nowhere: the due, today\'s numbers, the page\'s last line all agree');
  await p.screenshot({ path: path.join(OUT, 'b091-4-cut.png') });
  await tapLine(gaveId);
  must(await p.evaluate(() => { const f = document.querySelector('.kle'); return /এই লাইন কাটা হয়েছে/.test(f.innerText) && !f.querySelector('#kleCut') && !f.querySelector('#kleGo') && f.querySelector('[name=what]').disabled; }), 'a cut line cannot be changed again');
  await p.click('#dlg .sx-x'); await p.waitForTimeout(300);
  await tapLine(noteId); await p.click('#kleCut'); await p.waitForTimeout(200); await p.click('#kleCut'); await p.waitForTimeout(1200);
  must(/kpg-note/.test(await p.$eval(`.kpg-led .lr[data-ke="${noteId}"]`, (e) => e.className)) && /✂ কাটা হয়েছে/.test(await rowTxt(noteId)), 'a note can be cut too; it stays struck');
  // an earlier day's line: the owner's PIN
  const oldLine = (await lines()).find((l) => l.id !== pay9.id && l.id !== seed.s1 && l.cols[1] > 0 && l.id !== gotId);
  const dueC = await dueOf(seed.karim);
  await tapLine(oldLine.id); await p.click('#kleCut'); await p.waitForSelector('.txv'); await p.waitForTimeout(300);
  must(/লাইন কাটতে মালিকের PIN বা আঙুলের ছাপ লাগবে/.test(await p.$eval('.txv', (e) => e.innerText)), 'an earlier day: the PIN pad');
  const cutDirect = await p.evaluate(async (id) => { try { await window.fl.call('line.cut', { id }); return 'cut'; } catch (e) { return e.code; } }, oldLine.id);
  must(cutDirect === 'bad_pin', `without the PIN the backend refuses (${cutDirect})`);
  await padPin('1234'); await p.waitForTimeout(1300);
  must((await dueOf(seed.karim)) === dueC + oldLine.cols[1] && /✂ কাটা হয়েছে · মালিক · PIN/.test(await rowTxt(oldLine.id)), 'cut with the PIN: "✂ কাটা হয়েছে · মালিক · PIN"');
  // ⋮ কাটা লাইন দেখান (on by default)
  const menu = async (label) => { await p.click('#hdrMenu'); await p.waitForTimeout(350); await p.evaluate((l) => { [...document.querySelectorAll('#hdrMenuList button, .hdr-sheet button')].find((b) => b.textContent.trim() === l).click(); }, label); await p.waitForTimeout(900); };
  await menu('কাটা লাইন লুকান');
  must((await p.evaluate((ids) => ids.every((id) => { const r = document.querySelector(`.kpg-led .lr[data-ke="${id}"]`); return !r || (r.classList.contains('kp-cuthid') && r.textContent.length < 40); }), [gaveId, noteId])), '⋮ "কাটা লাইন লুকান": (b124) only a small ✂ keeps the place of a cut line');
  await menu('কাটা লাইন দেখান');
  must(!!(await p.$(`.kpg-led .lr[data-ke="${gaveId}"]`)), '⋮ "কাটা লাইন দেখান": back (on by default)');

  step('5 · ⋮ বদলের ইতিহাস; কাজের ইতিহাস with the old and new values');
  await menu('বদলের ইতিহাস'); await p.waitForSelector('#dlg[open] .klh');
  const H = await p.$$eval('.klh-r', (r) => r.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
  must(H.length === 7 && H.filter((x) => /^✂ কাটা হয়েছে/.test(x)).length === 3 && H.some((x) => /টাকা: ৳২৫০ → ৳২০০/.test(x) && /বিবরণ: চাল ২ কেজি → চাল ২ কেজি \(মিনিকেট\)/.test(x)) && H.some((x) => /টাকা: ৳৫০০ → ৳৪৫০/.test(x) && /PIN/.test(x)) && H.some((x) => /ধরন: পেলাম → বাকি দিলাম/.test(x)), `every change is listed (${H.length}): ${H[0]}`);
  await p.screenshot({ path: path.join(OUT, 'b091-5-history.png') });
  await p.click('#dlg .sx-x'); await p.waitForTimeout(300);
  const acts = await p.evaluate(async () => (await window.fl.call('svc.auditLog', { limit: 40 })).filter((x) => /^line\./.test(x.action)).map((x) => [x.action, x.detail]));
  must(acts.filter((a) => a[0] === 'line.edit').length === 4 && acts.filter((a) => a[0] === 'line.cut').length === 3 && acts.some((a) => a[0] === 'line.note') && acts.some((a) => a[0] === 'line.edit' && /"o":\{[^}]*"amount":50000/.test(a[1]) && /"n":\{[^}]*"amount":45000/.test(a[1]) && /"via":"pin"/.test(a[1])), 'কাজের ইতিহাস: every change and cut, with the old and the new value and how it was allowed');
  await p.evaluate(() => { [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'settings').click(); }); await p.waitForTimeout(600);
  const actTxt = await p.evaluate(async () => { const b = [...document.querySelectorAll('.snav button, #v-settings button')].find((x) => /কাজের ইতিহাস/.test(x.textContent)); if (b) b.click(); await new Promise((r) => setTimeout(r, 1200)); return [...document.querySelectorAll('.actlog .act-tx')].map((e) => e.innerText.replace(/\s+/g, ' ')).join(' ## '); });
  must(/লাইন বদলানো হয়েছে: করিম উদ্দিন · .*টাকা: ৳৫০০ → ৳৪৫০ · PIN দিয়ে/.test(actTxt) && /লাইন কাটা হয়েছে: করিম উদ্দিন/.test(actTxt) && /নোট লেখা হয়েছে: করিম উদ্দিন · ✎ শুক্রবার দেবে বলেছে/.test(actTxt), 'কাজের ইতিহাস reads in words');

  step('6 · a cashier: sees the খাতা list and pages, writes new lines; changing or cutting any line needs the OWNER\'s PIN');
  await p.evaluate(async () => { await window.fl.call('svc.saveStaff', { name: 'রহিম', role: 'cashier', pin: '5678', active: 1 }); });
  await p.waitForTimeout(3000);
  await p.goto('file://' + APP);
  await p.waitForFunction(() => /কাউন্টারে কে আছেন/.test(document.body.innerText), null, { timeout: 60000 });
  await p.getByText('রহিম', { exact: true }).first().click(); await p.waitForSelector('.pinpad');
  for (const k of ['5', '6', '7', '8', 'ok']) await p.click(`.pinpad [data-k="${k}"]`);
  await home(); await p.waitForTimeout(800); if (await p.$('#tourSkip')) await p.click('#tourSkip'); await stubOpen();
  const e0 = errs.length;
  await khata();
  const KL = await p.evaluate(() => ({ rows: document.querySelectorAll('.kp-row').length, aging: !!document.querySelector('.kh-aging'), slow: !!document.querySelector('.kh-slow'), txt: document.querySelector('#v-khata').innerText }));
  must(KL.rows >= 5 && !KL.aging && !KL.slow && !/অনুমতি নেই/.test(KL.txt) && errs.length === e0, `the cashier sees the খাতা list (${KL.rows} pages), without the report panels`);
  await pageOpen(seed.karim);
  const dueS = await dueOf(seed.karim);
  await writeLine('gave', 'ডাল', 80); await p.click('#kpnGo'); await p.waitForTimeout(1200);
  const mine = await lastId();
  must((await dueOf(seed.karim)) === dueS + 8000, 'the cashier writes a new line with no PIN');
  await tapLine(mine);
  must(/লাইন বদলাতে বা কাটতে মালিকের PIN লাগবে/.test((await p.$eval('.kle-pin', (e) => e.innerText))), 'own line, today: "লাইন বদলাতে বা কাটতে মালিকের PIN লাগবে"');
  await p.fill('.kle [name=amount]', '90'); await p.click('#kleGo'); await p.waitForSelector('.txv'); await p.waitForTimeout(300);
  const SV = await p.evaluate(() => ({ t: document.querySelector('.txv').innerText.replace(/\s+/g, ' '), fp: !!document.querySelector('#txvFp') }));
  must(/মালিকের অনুমতি লাগবে/.test(SV.t) && /মালিকের PIN দিন/.test(SV.t) && !SV.fp, '"মালিকের অনুমতি লাগবে", the owner\'s PIN only (no fingerprint for staff)');
  await padPin('5678'); must((await p.textContent('#txvErr')) === 'ভুল PIN' && (await dueOf(seed.karim)) === dueS + 8000, "the cashier's own PIN: refused");
  const cdir = await p.evaluate(async (id) => { const out = []; for (const c of ['line.cut']) { try { await window.fl.call(c, { id, amount: 1 }); out.push('done'); } catch (e) { out.push(e.code); } } return out.join(','); }, mine);
  must(cdir === 'bad_pin', `the backend refuses a cashier without the owner's PIN (${cdir})`);
  await padPin('1234'); await p.waitForTimeout(1200);
  must(await closed() && (await dueOf(seed.karim)) === dueS + 9000, "the owner's PIN: changed (৳৮০ → ৳৯০)");
  await tapLine(mine); await p.click('#kleCut'); await p.waitForSelector('.txv'); await padPin('5678');
  must((await p.textContent('#txvErr')) === 'ভুল PIN', "cut: the cashier's own PIN is refused, even for their own line");
  await padPin('1234'); await p.waitForTimeout(1200);
  must((await dueOf(seed.karim)) === dueS && /✂ কাটা হয়েছে · মালিক · PIN/.test(await rowTxt(mine)), "cut with the owner's PIN");
  const bal = await p.evaluate(async () => (await window.fl.call('svc.checkBalances', {})).bad.length);
  must(bal === 0, 'every khata still balances line by line');

  step('7 · the পাতা পাঠান picture and the old flows still work; 360/412 · light/night · bn/en');
  await p.goto('file://' + APP);
  await p.waitForFunction(() => /কাউন্টারে কে আছেন/.test(document.body.innerText), null, { timeout: 60000 });
  await p.getByText('করিম', { exact: true }).first().click(); await p.waitForSelector('.pinpad');
  for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`);
  await home(); await p.waitForTimeout(600); await stubOpen(); await khata(); await pageOpen(seed.karim);
  await p.$eval('.kpg-bar [data-act=sharekhata]', (b) => b.click()); await p.waitForSelector('#dlg[open] .kps'); await p.waitForFunction(() => window.__flPageImg && document.querySelector('#kpsPrev img'), null, { timeout: 15000 });
  must(true, 'পাতা পাঠান still draws the page'); await p.click('#dlg .sx-x'); await p.waitForTimeout(300);
  const bkRow = await p.evaluate(() => { const r = [...document.querySelectorAll('.kpg-led .lr[data-ke] .kh-bk .bk-due')][0]; if (!r) return false; r.click(); return true; });
  if (bkRow) { await p.waitForSelector('#dlg[open]'); await p.waitForTimeout(400); must(!(await p.$('#dlg[open] .kle')), 'the "৳X বাকি" tag on a line still takes money for that line'); await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(300); }
  for (const [vw, vh] of [[360, 780], [412, 915]]) for (const theme of ['light', 'dark']) for (const lang of ['bn', 'en']) {
    await p.setViewportSize({ width: vw, height: vh });
    await p.evaluate(async ([th, lg]) => { await window.fl.call('local.set', { theme: th, lang: lg }); }, [theme, lang]); await p.waitForTimeout(1500);
    await boot(); await khata(); await pageOpen(seed.karim);
    const tag = `${vw}x${vh}-${theme === 'light' ? 'day' : 'night'}-${lang}`;
    await p.$eval('#kpgNew [data-kn="gave"]', (b) => b.click()); await p.waitForTimeout(300); await p.fill('#kpnAmt', '75');
    const A = await p.evaluate(() => { const n = document.querySelector('#kpgNew'), k = document.querySelector('#kpg'); const c = getComputedStyle(n); return { fit: k.scrollWidth <= k.clientWidth + 1 && n.getBoundingClientRect().right <= innerWidth && [...n.querySelectorAll('button, input')].every((b) => { const r = b.getBoundingClientRect(); return r.width === 0 || (r.right <= innerWidth && r.left >= 0); }) && [...n.querySelectorAll('.kpn-chip')].every((b) => b.scrollWidth <= b.clientWidth + 1), bg: c.backgroundColor, chip: getComputedStyle(n.querySelector('.kpn-chip.note')).color, go: n.querySelector('#kpnGo').textContent.trim(), pv: n.querySelector('#kpnPrev').innerText.replace(/\s+/g, ' '), cutTag: (document.querySelector('.kpg-cutby') || {}).textContent, edTag: (document.querySelector('.kpg-ed') || {}).textContent }; });
    must(A.fit && A.go === (lang === 'bn' ? 'লাইন লিখুন ✓' : 'Write the line ✓') && (lang === 'bn' ? /^বাকি থাকল হবে: ৳/ : /^Baki left will be: ৳/).test(A.pv), `${tag}: the amber line fits; "${A.go}"; "${A.pv}"`);
    must(lang === 'bn' ? /^✂ কাটা হয়েছে · মালিক · PIN$/.test(A.cutTag) && /^✎ বদলানো · /.test(A.edTag) : /^✂ Cut · Owner · PIN$/.test(A.cutTag) && /^✎ Changed · /.test(A.edTag), `${tag}: "${A.cutTag}" · "${A.edTag}"`);
    if (theme === "dark") must(A.bg === "rgb(42, 36, 16)" && A.chip === "rgb(255, 185, 56)", `${tag}: night amber strip #2A2410 with #FFB938 text (${A.bg} / ${A.chip})`);
    await p.screenshot({ path: path.join(OUT, `b091-${tag}-1.png`) });
    await p.$eval('#kpgNew [data-kn="gave"]', (b) => b.click());
    const anyLine = (await lines()).find((l) => l.id === gotId).id; await tapLine(anyLine);
    must(await p.evaluate(() => { const d = document.querySelector('#dlg'), f = d.querySelector('.kle'); return d.getBoundingClientRect().top >= 0 && d.scrollHeight <= d.clientHeight + 1 && [...f.querySelectorAll('button, input')].every((b) => { const r = b.getBoundingClientRect(); return r.width === 0 || (r.right <= innerWidth + 1 && r.left >= -1); }) && [...f.querySelectorAll('.kle-btns button, .kle-kind button')].every((b) => b.scrollWidth <= b.clientWidth + 1 && b.getBoundingClientRect().height >= 44); }), `${tag}: the edit box fits; buttons ≥ 44dp`);
    await p.screenshot({ path: path.join(OUT, `b091-${tag}-2.png`) });
    await p.click('#dlg .sx-x'); await p.waitForTimeout(300);
  }
  await p.evaluate(() => window.fl.call('local.set', { theme: 'light', lang: 'bn' }));
  must(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await browser.close();
}
main().then(() => { console.log('\nb091 passed'); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
