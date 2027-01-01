#!/usr/bin/env node
/*
 * b100 — the reminder bell on baki rows (Home's list and "See all" / History), the pop-up's "এই বাকির কথা মনে করান",
 * a nameless baki's own reminder (only you get it), the list updating after a set, paid → gone.
 *   node test/b100.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-100-'));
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
    const karim = await c('করিম উদ্দিন', 12, '01712345678'), rahim = await c('রহিম স্টোর', 10, '01811223344'), jamal = await c('জামাল ভাই', 11, ''), sabbir = await c('সাব্বির', 14, '01912000000'), paid = await c('পরিশোধ', 15, '');
    const sale = (cid, price, ts, pd) => when(ts, () => f('svc.createSale', { customerId: cid, items: [{ name: 'চাল', qty: 1, price }], paid: pd || 0, method: 'cash' }));
    const k1 = await sale(karim, 50000, now - 5 * H), k2 = await sale(karim, 30000, now - 4 * H);
    const r1 = await sale(rahim, 80000, now - 3 * H), j1 = await sale(jamal, 2000000, now - 2 * H), s1 = await sale(sabbir, 40000, now - 90 * 60000);
    const cash = await when(now - 60 * 60000, () => f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'ডিম', qty: 1, price: 20000 }], paid: 20000, method: 'cash' }));
    const pd = await sale(paid, 50000, now - 50 * 60000); await when(now - 40 * 60000, () => f('svc.createPayment', { entryId: pd.id, amount: 50000, method: 'cash' }));
    const q = await when(now - 30 * 60000, () => f('svc.createQuickBaki', { amount: 60000, amountSale: true, tag: '' }));
    const q2 = await when(now - 20 * 60000, () => f('svc.createQuickBaki', { amount: 15000, amountSale: true, tag: '' }));
    // রহিম: tomorrow 9 AM; জামাল: missed (two days ago)
    const tom9 = (() => { const d = new Date(now); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d.getTime(); })();
    await f('svc.addReminder', { customerId: rahim, at: tom9 });
    const past = (() => { const d = new Date(now); d.setDate(d.getDate() - 2); d.setHours(9, 0, 0, 0); return d.getTime(); })();
    await when(past - DAY, () => f('svc.addReminder', { customerId: jamal, at: past }));
    return { karim, rahim, jamal, sabbir, paid, k1: k1.id, k2: k2.id, r1: r1.id, j1: j1.id, s1: s1.id, cash: cash.id, pd: pd.id, q: q.entryId, qc: q.id, q2: q2.entryId, tom9, past };
  });

  const stubOpen = () => p.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; }; });
  const boot = async () => { await p.goto('file://' + APP); await unlock(); await p.waitForTimeout(700); await stubOpen(); };
  const khata = async () => { await toTab('khata'); await p.waitForSelector('.kp-list'); await p.waitForTimeout(500); };
  const LIST = () => p.evaluate(() => [...document.querySelectorAll('#khList > *')].map((r) => r.classList.contains('kp-gap') ? { gap: r.textContent.trim(), from: +r.dataset.kgap } : r.classList.contains('kp-none-h') ? { head: r.textContent.trim() } : { id: r.dataset.open, pg: (r.querySelector('.kp-pg b') || {}).textContent, name: r.querySelector('.kp-m b').textContent, sub: r.querySelector('.kp-m small').textContent, rem: (r.querySelector('.kp-rem') || {}).textContent || '', due: r.querySelector('.kp-due').innerText.trim(), call: !!r.querySelector('.kp-call'), give: !!r.querySelector('.kp-give') }));
  const dueOf = (id) => p.evaluate(async (x) => (await window.fl.call('svc.listCustomers', {})).find((c) => c.id === x).due, id);
  const pageOpen = async (id) => { await p.click(`.kp-row[data-open="${id}"] .kp-l1`); await p.waitForSelector(`#kpg[data-kid="${id}"] .kpg-tbl`); await p.waitForTimeout(600); };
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


  const homeL = async () => { await toTab('counter'); await p.waitForSelector('#fdList .fdr'); await p.waitForTimeout(700); };
  const PILL = (id, scope = '#fdList') => p.evaluate(([i, sc]) => { const r = document.querySelector(`${sc} [data-${sc === '#fdList' ? 'fid' : 'he'}="${i}"]`); if (!r) return 'norow'; const b = r.querySelector('.rm-pill'); if (!b) return null;
    const rr = b.getBoundingClientRect(), sp = b.querySelector('span'), cs = getComputedStyle(b);
    return { t: sp.textContent, cls: b.className, h: Math.round(rr.height), one: sp.getBoundingClientRect().height < 20, cut: sp.getBoundingClientRect().right > rr.right - 4 || sp.getBoundingClientRect().left < rr.left + 4 || rr.right > innerWidth, bg: cs.backgroundColor, bd: cs.borderTopColor, c: cs.color, fs: cs.fontSize, under: (() => { const d = r.querySelector('.bk-due'); return d ? Math.round(d.getBoundingClientRect().bottom) <= Math.round(rr.top) + 1 : false; })(), tap: !!r.querySelector('.bk-tap') }; }, [id, scope]);
  const wdOf = (ts, lang) => p.evaluate(([x]) => window.I18N.t('wds_' + new Date(x).getDay()), [ts]);

  step('1 · Home: every baki row that is still due has the bell — Remind · the set time · missed; cash / collected none');
  for (const theme of ['light', 'dark']) for (const lang of ['bn', 'en']) {
    const tag = `360-${theme === 'light' ? 'day' : 'night'}-${lang}`, bn = lang === 'bn';
    await p.setViewportSize({ width: 360, height: 780 });
    await p.evaluate(async ([th, lg]) => { await window.fl.call('local.set', { theme: th, lang: lg }); }, [theme, lang]); await p.waitForTimeout(900);
    await boot(); await homeL();
    const wd = await wdOf(seed.past);
    const P = {}; for (const k of ['k1', 'k2', 'r1', 'j1', 's1', 'cash', 'pd', 'q', 'q2']) P[k] = await PILL(seed[k]);
    must(P.cash === null && P.pd === null, `${tag}: cash sale and collected baki: no bell`);
    must(['k1', 'k2', 's1', 'q', 'q2'].every((k) => P[k] && P[k].t === (bn ? 'মনে করান' : 'Remind') && !/set|miss/.test(P[k].cls) && !P[k].tap && P[k].under), `${tag}: no reminder → outline, under the due amount, no "Tap ›" ${JSON.stringify([P.k1, P.k2, P.s1, P.q, P.q2])}`);
    must(P.r1.t === (bn ? 'কাল সকাল ৯টা' : 'Tomorrow 9 AM') && / set/.test(P.r1.cls), `${tag}: set → "${P.r1.t}"`);
    must(P.j1.t === (bn ? `পার হয়েছে · ${wd}` : `Missed · ${wd}`) && / miss/.test(P.j1.cls), `${tag}: missed → "${P.j1.t}"`);
    const all = [P.k1, P.r1, P.j1];
    must(all.every((x) => x.h === 26 && x.one && !x.cut && (x.fs === '11.5px' || x.fs === '12px')), `${tag}: 26dp, one line, nothing cut (${all.map((x) => x.h + '/' + x.fs).join(' ')})`);
    if (theme === 'light') must(P.k1.bg === 'rgb(255, 247, 227)' && P.k1.bd === 'rgb(245, 165, 36)' && P.k1.c === 'rgb(122, 75, 0)' && P.r1.bg === 'rgb(245, 165, 36)' && P.r1.c === 'rgb(42, 26, 0)' && P.j1.bg === 'rgb(253, 236, 236)' && P.j1.bd === 'rgb(229, 83, 75)' && P.j1.c === 'rgb(179, 38, 30)', `${tag}: outline #FFF7E3/#F5A524/#7A4B00 · filled #F5A524/#2A1A00 · missed #FDECEC/#E5534B/#B3261E`);
    else must(P.k1.bg === 'rgb(42, 36, 16)' && P.k1.c === 'rgb(255, 185, 56)' && P.r1.bg === 'rgb(255, 185, 56)' && P.j1.bg === 'rgb(58, 31, 34)' && P.j1.c === 'rgb(255, 129, 120)', `${tag}: night pills`);
    const hit = await p.evaluate((i) => { const b = document.querySelector(`#fdList [data-fid="${i}"] .rm-pill`); const r = b.getBoundingClientRect(), a = getComputedStyle(b, '::after'); return { w: r.width + parseFloat(a.left === 'auto' ? 0 : -parseFloat(a.left)) * 2, h: r.height - 2 * parseFloat(a.top) }; }, seed.k1);
    must(hit.w >= 36 && hit.h >= 32, `${tag}: the bell's tap area ${Math.round(hit.w)}×${Math.round(hit.h)}`);
    await p.screenshot({ path: path.join(OUT, `b100-${tag}-home.png`) });
  }
  await p.evaluate(async () => { await window.fl.call('local.set', { theme: 'light', lang: 'bn' }); }); await p.waitForTimeout(800);

  step('2 · the bell opens the build-99 sheet straight away (not the pop-up); after set the row and the same customer\'s rows update, flash, toast');
  await boot(); await homeL();
  await p.click(`#fdList [data-fid="${seed.k1}"] .rm-pill`); await p.waitForTimeout(900);
  const S1 = await p.evaluate(() => ({ rms: !!document.querySelector('#dlg[open] .rms'), cs: !!document.querySelector('#dlg[open] .cs'), h: (document.querySelector('#dlg[open] .rms h2') || {}).textContent, due: (document.querySelector('#dlg[open] .rms-due') || {}).innerText, tell: !!document.querySelector('#dlg[open] .rms-tell') }));
  must(S1.rms && !S1.cs && S1.h === 'বাকির কথা মনে করান' && /মোট বাকি\s*৳৮০০/.test(S1.due) && S1.tell, `bell → the reminder sheet, no pop-up underneath ("${S1.due && S1.due.replace(/\s+/g, ' ')}", tell the customer)`);
  await p.click('#rmsGo'); await p.waitForTimeout(1200);
  must(await p.evaluate(() => !document.querySelector('#rmsOk').classList.contains('hidden')), 'set: the green strip (the sheet stays, as build 99)');
  await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(500);
  const A2 = await p.evaluate(([a, b]) => ({ p1: document.querySelector(`#fdList [data-fid="${a}"] .rm-pill`).textContent.trim(), p2: document.querySelector(`#fdList [data-fid="${b}"] .rm-pill`).textContent.trim(), flash: document.querySelector(`#fdList [data-fid="${a}"]`).classList.contains('rm-flash'), toast: [...document.querySelectorAll('#toasts .rm-toast')].map((x) => x.textContent.trim()), tst: (() => { const x = document.querySelector('#toasts .rm-toast'); return x ? getComputedStyle(x).backgroundColor : ''; })() }), [seed.k1, seed.k2]);
  must(A2.p1 === 'কাল সকাল ৯টা' && A2.p2 === 'কাল সকাল ৯টা' && A2.flash && A2.toast.some((x) => /^মনে করানো ঠিক হলো: .+ · সকাল ৯:০০$/.test(x)) && A2.tst === 'rgb(18, 38, 63)', `closed: both করিম rows "${A2.p1}", the row flashes, dark toast "${A2.toast.join(' | ')}"`);
  await p.screenshot({ path: path.join(OUT, 'b100-after-set.png') });
  await p.waitForTimeout(1700);
  must(await p.evaluate((a) => !document.querySelector(`#fdList [data-fid="${a}"]`).classList.contains('rm-flash'), seed.k1), 'the flash ends after 1.5 s');

  step('3 · the same reminder on the khata page, and the other way round');
  await khata(); await pageOpen(seed.karim);
  const HL = await p.$eval('#kpg .kpg-rmline', (e) => e.innerText.replace(/\s+/g, ' ').trim()).catch(() => '');
  must(/মনে করাবে: কাল/.test(HL), `করিম's page: "${HL}"`);
  await khata(); await pageOpen(seed.sabbir); await p.click('#kpg .kpg-rem'); await p.waitForSelector('#dlg[open] .rms'); await p.waitForTimeout(300);
  await p.click('[data-rmc="3"]'); await p.click('#rmsGo'); await p.waitForTimeout(1000); await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(400);
  await homeL();
  const d3 = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 3); return window.I18N.t('wds_' + d.getDay()); });
  const ps = await PILL(seed.s1);
  must(ps && ps.t === `${d3} সকাল ৯টা`, `set on সাব্বির's page → Home: "${ps && ps.t}"`);

  step('4 · tap a row: the pop-up has "এই বাকির কথা মনে করান" between "কিছু টাকা পেলাম" and "পুরো বিস্তারিত"');
  await p.click(`#fdList [data-fid="${seed.r1}"] .txr-m`); await p.waitForSelector('#dlg[open] .cs'); await p.waitForTimeout(300);
  const C4 = await p.evaluate(() => { const f = document.querySelector('#dlg[open] .cs'); const ids = [...f.querySelectorAll('#csFull, #csPart, #csRemind, #txFullGo')].map((e) => [e.id, Math.round(e.getBoundingClientRect().top)]); const r = f.querySelector('#csRemind'); const cs = r && getComputedStyle(r);
    return { ids, t: r && r.querySelector('.cs-rmt b').textContent, sub: r && r.querySelector('.cs-rmt small').textContent, act: r && r.querySelector('.cs-rma').textContent, bg: cs && cs.backgroundColor, bd: cs && cs.borderTopColor, rad: cs && cs.borderTopLeftRadius, icon: r && getComputedStyle(r.querySelector('.cs-rmi')).borderRadius }; });
  must(C4.ids.map((x) => x[0]).join(' ') === 'csFull csPart csRemind txFullGo' && C4.ids.every((x, i) => i === 0 || x[1] > C4.ids[i - 1][1]) && C4.t === 'এই বাকির কথা মনে করান' && /^সেট: কাল · সকাল ৯:০০$/.test(C4.sub) && C4.act === 'বদলান ›' && C4.bg === 'rgb(255, 247, 227)' && C4.bd === 'rgb(245, 165, 36)' && C4.rad === '12px' && C4.icon === '50%', `pop-up: ${C4.ids.map((x) => x[0]).join(' → ')} · "${C4.t}" · "${C4.sub}" · "${C4.act}"`);
  await p.screenshot({ path: path.join(OUT, 'b100-popup.png') });
  await p.click('#csRemind'); await p.waitForTimeout(900);
  const P4 = await p.evaluate(() => ({ ok: !document.querySelector('#rmsOk').classList.contains('hidden') && document.querySelector('#rmsOkT').innerText.trim(), rm: !!document.querySelector('#rmsDone'), cs: !!document.querySelector('#dlg[open] .cs') }));
  must(P4.ok && /^✓ মনে করানো ঠিক হলো: .+ · সকাল ৯:০০$/.test(P4.ok) && P4.rm && !P4.cs, `→ the sheet, pre-filled: "${P4.ok}" + বাদ দিন`);
  await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(400);
  await p.click(`#fdList [data-fid="${seed.k1}"] .txr-m`); await p.waitForSelector('#dlg[open] .cs'); await p.waitForTimeout(300);
  await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(300);

  step('5 · a nameless baki: only the Remind me box, "only you get it", the notification opens its pop-up');
  await p.click(`#fdList [data-fid="${seed.q}"] .rm-pill`); await p.waitForTimeout(900);
  const N5 = await p.evaluate(() => { const f = document.querySelector('#dlg[open] .rms'); return f && { sub: f.querySelector('.fs-ht p').textContent, due: f.querySelector('.rms-due').innerText.replace(/\s+/g, ' '), box: !!f.querySelector('#rmsBox'), tell: !!f.querySelector('.rms-tell'), ways: f.querySelectorAll('#rmsWa, #rmsSms, #rmsCall').length, anon: (f.querySelector('.rms-anon p') || {}).innerText, add: (f.querySelector('#rmsName') || {}).textContent }; });
  must(N5 && /^নাম ছাড়া বাকি · /.test(N5.sub) && N5.due === 'বাকি আছে ৳৬০০' && N5.box && !N5.tell && N5.ways === 0 && N5.anon === 'নাম বা নম্বর নেই, তাই শুধু আপনি মনে করানো পাবেন।' && N5.add === '+ নাম আর নম্বর দিন', `nameless: "${N5 && N5.sub}" · "${N5 && N5.due}" · "${N5 && N5.anon}" · "${N5 && N5.add}"; no WhatsApp/SMS/Call`);
  await p.screenshot({ path: path.join(OUT, 'b100-nameless.png') });
  const n0 = await plansN();
  await p.click('#rmsGo'); await p.waitForTimeout(1200);
  const P5 = await waitPlan(n0); const it = P5.items.find((x) => x.cid === 'e:' + seed.q);
  const qR = await p.evaluate((e) => window.fl.call('svc.openReminder', { entryId: e }), seed.q);
  must(it && it.at === seed.tom9 && it.title === 'বাকি চাইতে হবে · ৳৬০০' && /^নাম ছাড়া বাকি · .+ · .+$/.test(it.body) && !it.tel && qR && qR.entryId === seed.q, `Android: "${it && it.title}" / "${it && it.body}" tomorrow 9:00, kept against the entry`);
  await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(500);
  const pq = await PILL(seed.q), pq2 = await PILL(seed.q2);
  must(pq.t === 'কাল সকাল ৯টা' && pq2.t === 'মনে করান', `only that nameless row shows it ("${pq.t}" · the other "${pq2.t}")`);
  await p.evaluate((e) => window.__fl.rmOpen('cust:e:' + e), seed.q); await p.waitForTimeout(1200);
  must(await p.evaluate((e) => !!document.querySelector('#dlg[open] .cs') && window.__flCollect && window.__flCollect.entryId === e, seed.q), 'the notification tap → that baki\'s pop-up');
  await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(300);

  step('6 · See all (History): the same bells, on All and Baki');
  await p.evaluate(() => { const b = document.querySelector('#fdSeeAll'); if (b) b.click(); }); await p.waitForSelector('#hvList .hrow'); await p.waitForTimeout(800);
  const H6 = {}; for (const k of ['k1', 'r1', 'j1', 'q', 'cash', 'pd']) H6[k] = await PILL(seed[k], '#hvList');
  must(H6.k1.t === 'কাল সকাল ৯টা' && H6.r1.t === 'কাল সকাল ৯টা' && /পার হয়েছে/.test(H6.j1.t) && H6.q.t === 'কাল সকাল ৯টা' && H6.cash === null && H6.pd === null && [H6.k1, H6.j1].every((x) => x.h === 26 && !x.cut), `History: ${['k1', 'r1', 'j1', 'q'].map((k) => H6[k].t).join(' · ')}; cash / collected none`);
  await p.click('#hvTypes [data-ht="baki"]'); await p.waitForTimeout(900);
  const B6 = await PILL(seed.j1, '#hvList');
  must(B6 && /পার হয়েছে/.test(B6.t), 'the Baki tab too');
  await p.click(`#hvList [data-he="${seed.j1}"] .rm-pill`); await p.waitForTimeout(900);
  const J6 = await p.evaluate(() => ({ rms: !!document.querySelector('#dlg[open] .rms'), cs: !!document.querySelector('#dlg[open] .cs'), ok: !document.querySelector('#rmsOk').classList.contains('hidden') }));
  must(J6.rms && !J6.cs && J6.ok, 'a red pill opens the sheet with the reminder and its strip');
  await p.click('[data-rmc="1"]'); await p.click('#rmsGo'); await p.waitForTimeout(1000); await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(800);
  const J6b = await PILL(seed.j1, '#hvList');
  must(J6b.t === 'কাল সকাল ৯টা' && await p.evaluate((i) => document.querySelector(`#hvList [data-he="${i}"]`).classList.contains('rm-flash'), seed.j1), `History updates at once: "${J6b.t}", flashing`);
  await p.screenshot({ path: path.join(OUT, 'b100-history.png') });

  step('7 · paid: part keeps the bell; full payment removes it and the alarm; deleting a nameless baki cancels its reminder');
  await p.evaluate((e) => window.fl.call('svc.createPayment', { entryId: e, amount: 20000, method: 'cash' }), seed.q); await p.waitForTimeout(400);
  await boot(); await homeL();
  must((await PILL(seed.q)).t === 'কাল সকাল ৯টা', 'part paid: the bell stays');
  const n7 = await plansN();
  await p.evaluate((e) => window.fl.call('svc.createPayment', { entryId: e, amount: 40000, method: 'cash' }), seed.q);
  await p.evaluate((c) => window.fl.call('svc.createPayment', { customerId: c, amount: 80000, method: 'cash' }), seed.rahim);
  await p.waitForTimeout(800); await boot(); await homeL();
  const P7 = await waitPlan(n7);
  const g = await p.evaluate(([e, r]) => Promise.all([window.fl.call('svc.openReminder', { entryId: e }), window.fl.call('svc.openReminder', { customerId: r })]), [seed.q, seed.rahim]);
  must((await PILL(seed.q)) === null && (await PILL(seed.r1)) === null && !g[0] && !g[1] && !P7.items.some((x) => x.cid === 'e:' + seed.q || x.cid === seed.rahim), 'paid in full (nameless and রহিম): no bell, no reminder, no alarm');
  // delete a nameless baki that has a reminder
  await p.evaluate(async ([e, at]) => { await window.fl.call('svc.addReminder', { entryId: e, at }); }, [seed.q2, seed.tom9]);
  must(!!(await p.evaluate((e) => window.fl.call('svc.openReminder', { entryId: e }), seed.q2)), 'a reminder on the other nameless baki');
  await p.evaluate((e) => window.fl.call('svc.voidEntry', { entryId: e, reason: 'test' }), seed.q2); await p.waitForTimeout(400);
  await p.evaluate(() => window.fl.call('svc.remindMap'));
  must(!(await p.evaluate((e) => window.fl.call('svc.openReminder', { entryId: e }), seed.q2)), 'deleting it cancels its reminder');

  step('8 · a nameless baki given a customer: the reminder moves to that customer');
  const q3 = await p.evaluate(async ([at]) => { const r = await window.fl.call('svc.createQuickBaki', { amount: 30000, amountSale: true, tag: '' }); await window.fl.call('svc.addReminder', { entryId: r.entryId, at }); return r; }, [seed.tom9]);
  await p.evaluate(([f, t]) => window.fl.call('svc.mergeQuick', { fromId: f, toId: t }), [q3.id, seed.paid]);
  const m8 = await p.evaluate((c) => window.fl.call('svc.openReminder', { customerId: c }), seed.paid);
  must(m8 && m8.at === seed.tom9 && !m8.entryId, 'linked to "পরিশোধ": the reminder is now his');
  must(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await browser.close();
}
main().then(() => { console.log('\nb100 passed'); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
