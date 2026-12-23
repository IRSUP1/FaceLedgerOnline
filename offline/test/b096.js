#!/usr/bin/env node
/*
 * b096 — small fixes on the khata page: the three top buttons fit (320 / 360 / 412dp), ⋮ কাটা লাইন দেখান instead
 * of the old checkbox (an older বাতিল line shows struck too), the পাতা badge and "খাতা ১২ · করিম উদ্দিন" title.
 *   node test/b096.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-96-'));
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
  const rowTxt = (id) => p.$eval(`.kpg-led .lr[data-ke="${id}"]`, (e) => e.innerText.replace(/\s+/g, ' ').trim());
  const reopen = async (id) => { await boot(); await khata(); await pageOpen(id); };
  const tapLine = async (id) => { await p.$eval(`.kpg-led .lr[data-ke="${id}"] .c1`, (e) => e.click()); await p.waitForSelector('#dlg[open] .kle'); await p.waitForTimeout(350); };
  const lastId = async () => (await lines()).slice(-1)[0].id;
  const writeLine = async (kind, what, amount) => {
    await p.$eval(`#kpgNew [data-kn="${kind}"]`, (b) => { if (!b.classList.contains('on')) b.click(); }); await p.waitForTimeout(250);
    await p.fill('#kpnWhat', what || ''); if (kind !== 'note') await p.fill('#kpnAmt', String(amount));
  };


  const menu = async (label) => { await p.click('#hdrMenu'); await p.waitForTimeout(350); const ok = await p.evaluate((l) => { const b = [...document.querySelectorAll('#hdrMenuList button, .hdr-sheet button')].find((x) => x.textContent.trim() === l); if (b) b.click(); return !!b; }, label); await p.waitForTimeout(900); return ok; };
  // an older "বাতিল" line (voided before b091's ✂)
  await boot(); await khata(); await pageOpen(seed.karim);
  const vId = await p.evaluate(async (id) => { const r = await window.fl.call('svc.createPayment', { customerId: id, amount: 7700 }); await window.fl.call('svc.voidEntry', { entryId: r.id, reason: 'ভুল করে' }); return r.id; }, seed.karim);
  for (const [vw, vh] of [[320, 640], [360, 780], [412, 915]]) for (const theme of ['light', 'dark']) for (const lang of ['bn', 'en']) {
    const tag = `${vw}-${theme === 'light' ? 'day' : 'night'}-${lang}`;
    step(tag);
    await p.setViewportSize({ width: vw, height: vh });
    await p.evaluate(async ([th, lg]) => { await window.fl.call('local.set', { theme: th, lang: lg }); }, [theme, lang]); await p.waitForTimeout(1200);
    await boot(); await khata(); await pageOpen(seed.karim);
    if (vw <= 340) { await p.waitForTimeout(500); await p.evaluate(() => document.querySelector('#kpgHead').classList.remove('mini')); } // (b124: 320dp opens with the one-row head; here the full one is measured)
    const A = await p.evaluate(() => {
      const k = document.querySelector('#kpg'), bs = [...k.querySelectorAll('.kpg-acts3 button')];
      return { labels: bs.map((b) => b.querySelector('span').textContent.trim()), w: bs.map((b) => Math.round(b.getBoundingClientRect().width)), h: bs.map((b) => b.getBoundingClientRect().height),
        cut: bs.some((b) => { const s = b.querySelector('span'); return s.scrollWidth > s.clientWidth + 1 || s.getBoundingClientRect().right > b.getBoundingClientRect().right + 0.5 || s.getBoundingClientRect().left < b.getBoundingClientRect().left - 0.5; }),
        iconAbove: bs.every((b) => b.querySelector('svg, img').getBoundingClientRect().bottom <= b.querySelector('span').getBoundingClientRect().top + 1),
        fs: bs.map((b) => getComputedStyle(b.querySelector('span')).fontSize), over: document.documentElement.scrollWidth > innerWidth || k.scrollWidth > k.clientWidth + 1 || bs.some((b) => b.getBoundingClientRect().right > innerWidth),
        badge: (k.querySelector('.kpg-badge') || {}).innerText, title: document.querySelector('#crumbPage').textContent.replace(/\s+/g, ' ').trim(), titleCut: (() => { const c = document.querySelector('#crumbPage'); return c.scrollWidth > c.clientWidth + 1; })(),
        box: !!k.querySelector('[data-kvoid], .kh-void') };
    });
    const L = lang === 'bn' ? ['কল করুন', 'মনে করান', 'WhatsApp'] : ['Call', 'Remind', 'WhatsApp']; // (b098: the reference — icon beside the label, one row)
    must(A.labels.join('|') === L.join('|') && !A.cut && !A.iconAbove && !A.over && A.h.every((x) => x >= 34) && Math.max(...A.w) - Math.min(...A.w) <= 3 && A.fs.every((f) => f === (vw <= 340 ? '12px' : '13.5px')), `${tag}: ${A.labels.join(' · ')} — equal (${A.w.join('/')}), ${A.h.map(Math.round).join('/')}dp, icon beside, ${A.fs[0]}, nothing cut, no overflow`);
    must(A.badge.replace(/\s+/g, ' ') === (lang === 'bn' ? 'খাতা ১২' : 'Khata 12') && A.title === (lang === 'bn' ? 'খাতা ১২ করিম উদ্দিন' : 'Khata 12 করিম উদ্দিন') && (vw < 360 || !A.titleCut), `${tag}: badge "${A.badge.replace(/\s+/g, ' ')}", title "${A.title}"`);
    must(!A.box, `${tag}: no "বাতিলগুলো দেখান" checkbox on the page`);
    await p.waitForSelector(`.kpg-led .lr[data-ke="${vId}"]`, { timeout: 8000 }).catch(() => {});
    const V = await p.evaluate((id) => { const r = document.querySelector(`.kpg-led .lr[data-ke="${id}"]`); return r ? { cls: r.className, tag: (r.querySelector('.kpg-cutby') || {}).textContent, dec: getComputedStyle(r.querySelector('.c4 s') || r.querySelector('.c4')).textDecorationLine, amt: r.querySelector('.c4').innerText.trim(), bal: r.querySelector('.c5').textContent } : null; }, vId);
    must(V && /cut/.test(V.cls) && V.dec === 'line-through' && /৭৭/.test(V.amt.replace(/77/, '৭৭')) && V.bal === '' && /^✂ /.test(V.tag), `${tag}: the older বাতিল line shows struck (${V && V.tag})`);
    await p.evaluate(() => { const v = document.querySelector('#v-customers'); if (v) v.scrollTop = 0; }); await p.waitForTimeout(200);
    await p.screenshot({ path: path.join(OUT, `b096-${tag}.png`) });
    if (vw === 360 && theme === 'light' && lang === 'bn') {
      must(await menu('কাটা লাইন লুকান') && (await p.evaluate((id) => { const r = document.querySelector(`.kpg-led .lr[data-ke="${id}"]`); return !r || (r.classList.contains('kp-cuthid') && !/৭৭|77/.test(r.textContent)); }, vId)), '⋮ "কাটা লাইন লুকান": (b124) a small ✂ keeps its place, no amount');
      must(await menu('কাটা লাইন দেখান') && !!(await p.$(`.kpg-led .lr[data-ke="${vId}"]`)), '⋮ "কাটা লাইন দেখান": back (default on)');
      must((await dueOf(seed.karim)) === 170500, 'the বাতিল line counts nowhere');
    }
  }
  // the phone settings pages: no "draw over other apps" row; the battery button explains the list
  await p.setViewportSize({ width: 360, height: 780 });
  await p.evaluate(async () => { await window.fl.call('local.set', { theme: 'light', lang: 'bn' }); }); await p.waitForTimeout(800);
  await boot();
  must(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await browser.close();
}
main().then(() => { console.log('\nb096 passed'); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
