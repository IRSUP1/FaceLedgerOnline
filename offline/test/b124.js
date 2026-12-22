#!/usr/bin/env node
/*
 * b124 — each customer's khata is a notebook: pages of 10 lines, carried forward, swipe to turn, "সব পাতা", send /
 * print this page or all pages; the customer's number is "খাতা নং".
 *   node test/b124.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-124-'));
const FONTS = path.join(__dirname, '..', 'fonts');
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };
const STOP = process.env.STOP || '';

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'জয়তুন স্টোর', ownerName: 'করিম', plan: 'standard', days: 900, maxDevices: 9 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const errs = []; global.__errs = errs;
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
  // (the tablet part: the page as the Android app opens it — Capacitor native — at any width)
  await ctx.addInitScript(() => { try { if (localStorage.getItem('fl.test.cap') === '1' && !window.Capacitor) window.Capacitor = { isNativePlatform: () => true, Plugins: {} }; } catch (e) { /* */ } });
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
    await f('svc.createSale', { customerId: 'cash-sale', amount: 6500, paid: 6500, method: 'cash' });
    try { await f('local.set', { confirmAfterSave: false, speakAloud: false }); } catch (e) { /* */ }
  });
  await p.waitForTimeout(2500); await p.goto('file://' + APP);
  await unlock();

  const sleep = (ms) => p.waitForTimeout(ms);
  const setTS = async (ts, w, h, lang, theme) => { await p.setViewportSize({ width: w, height: h }); await p.evaluate(async ([a, l, th]) => { await window.fl.call('local.set', { textSize: a, lang: l, theme: th }); }, [ts, lang, theme]); await sleep(900); };
  const DAY = 86400000;
  const d0 = new Date(); d0.setHours(0, 0, 0, 0); const TODAY = d0.getTime();
  const bd = (n) => String(n).replace(/[0-9]/g, (c) => '০১২৩৪৫৬৭৮৯'[c]);
  const tk = (paisa) => '৳' + bd(Math.round(Math.abs(paisa) / 100).toLocaleString('en-IN'));
  const at = (ts, fn, a) => p.evaluate(async ([t0, m, x]) => { const real = Date.now; Date.now = () => t0; try { return await window.fl.call(m, x); } catch (e) { return { err: e.message || String(e) }; } finally { Date.now = real; } }, [ts, fn, a]).then((r) => { if (r && r.err) throw new Error(fn + ': ' + r.err); return r; });
  const lastMonth = new Date(d0.getFullYear(), d0.getMonth() - 1, 12, 11).getTime();
  // a customer of 23 lines: the opening balance (paper page ৭), 2 lines last month, 1 cut (voided) line, 1 payment taken back (hidden)
  const C = await p.evaluate(async () => { const f = window.fl.call; const c = await f('svc.createCustomer', { name: 'করিম উদ্দিন', phone: '01712000012', pageNo: 12 }); await f('svc.createCustomer', { name: 'আলম', pageNo: 11 }); await f('svc.createCustomer', { name: 'সুমি', pageNo: 13 }); return c.id; });
  await at(lastMonth - 20 * DAY, 'svc.setOpeningBalance', { customerId: C, amount: 150000, at: lastMonth - 20 * DAY, paperPage: '৭', note: '' });
  await at(lastMonth, 'svc.createSale', { customerId: C, items: [{ name: 'চাল', qty: 5, price: 7000, unit: 'kg' }], paid: 0 });
  await at(lastMonth + 2 * DAY, 'svc.createPayment', { customerId: C, amount: 20000, method: 'cash' });
  let voidId = null, undoId = null;
  for (let i = 0; i < 21; i++) {
    const ts = TODAY - (21 - i) * 3600e3 * 6;
    if (i === 6) { const r = await at(ts, 'svc.createSale', { customerId: C, amount: 99900, paid: 0 }); voidId = r.id; continue; }
    if (i === 9) { const r = await at(ts, 'svc.createPayment', { customerId: C, amount: 33300, method: 'cash' }); undoId = r.id; await at(ts + 60000, 'svc.undoPayment', { id: r.id }); continue; }
    if (i % 4 === 3) await at(ts, 'svc.createPayment', { customerId: C, amount: 10000 + i * 100, method: 'cash' });
    else await at(ts, 'svc.createSale', { customerId: C, items: [{ name: 'তেল ' + i, qty: 2, price: 9000 + i * 100, unit: 'L' }], paid: 0 });
  }
  const VE = await p.evaluate(async ([v, u]) => { const out = []; for (const [m, a] of [['svc.voidEntry', { entryId: v, reason: 'ভুল' }]]) { try { await window.fl.call(m, a); out.push('ok'); } catch (e) { out.push(m + ': ' + (e.message || JSON.stringify(e))); } } return out; }, [voidId, undoId]);
  console.log('    void / undo:', VE.join(' · '));
  const ST = await p.evaluate(async (id) => { const s = await window.fl.call('svc.khataStatement', { id, from: 0 }); const c = (await window.fl.call('svc.listCustomers')).find((x) => x.id === id); return { took: s.took, paid: s.paid, closing: s.closing, due: c.due }; }, C);
  await p.evaluate(() => { window.__lines = (k) => k.pageInfo.reduce((a, q) => a + q.lines, 0); });
  const openKhata = async (id) => { await toTab('khata'); await p.waitForSelector('.kp-list, #khList'); await p.evaluate((cid) => { const r = [...document.querySelectorAll('.kp-row')].find((x) => x.dataset.open === cid); r.querySelector('.kp-m').click(); }, id); await p.waitForSelector(`#kpg[data-kid="${id}"] .kp-page`); await sleep(700); };
  const K = () => p.evaluate(() => window.__flKhata);

  step('A · pages: 23 lines → 3 pages; a cut line keeps its place; a payment taken back takes none');
  await openKhata(C);
  let k = await K();
  console.log('   ', JSON.stringify(k.pageInfo.map((q) => [q.n, q.lines, q.carried, q.gave, q.got, q.end])));
  must(k.pages === 3 && k.pageInfo.map((q) => q.lines).join() === '10,10,3', `${k.pageInfo.reduce((a, q) => a + q.lines, 0)} lines → pages of ${k.pageInfo.map((q) => q.lines).join(' / ')}`);
  const allIds = k.pageInfo.flatMap((q) => q.ids);
  must(allIds.includes(voidId) && k.pageInfo.some((q) => q.struck.includes(voidId)) && !allIds.includes(undoId), 'the cut line has its own line (struck); the payment taken back has none');
  must(k.page === 3, 'opens on the last page');
  for (let i = 1; i < 3; i++) must(k.pageInfo[i].carried === k.pageInfo[i - 1].end, `page ${i + 1} starts with what page ${i} carried (${tk(k.pageInfo[i].carried)})`);
  for (const q of k.pageInfo) must(q.carried + q.gave - q.got === q.end, `page ${q.n}: ${tk(q.carried)} + ${tk(q.gave)} − ${tk(q.got)} = ${tk(q.end)}`);
  must(k.pageInfo[2].end === ST.due && ST.due === ST.closing, `the last page's "এখন বাকি" = the customer's due (${tk(ST.due)})`);
  const sg = k.pageInfo.reduce((a, q) => a + q.gave, 0), sp = k.pageInfo.reduce((a, q) => a + q.got, 0);
  must(sg === ST.took && sp === ST.paid, `the pages add up to the statement: given ${tk(sg)} = ${tk(ST.took)}, got ${tk(sp)} = ${tk(ST.paid)}`);
  const V = () => p.evaluate(() => {
    const pg = document.querySelector('.kp-page'), b = document.querySelector('#kpPbar');
    return { n: +pg.dataset.page, lines: pg.querySelectorAll('.lr[data-ke]').length, blank: pg.querySelectorAll('.lr.kp-blank').length, newRow: !!pg.querySelector('#kpgNew'), carry: (pg.querySelector('.kp-carry') || {}).textContent || '', foot: pg.querySelector('.kp-foot').innerText.replace(/\s+/g, ' ').trim(), bar: [...b.querySelectorAll('.kp-pb')].map((x) => x.textContent.trim() + (x.disabled ? '(off)' : '')).join(' | '), mon: [...pg.querySelectorAll('.mon')].map((x) => x.textContent), struck: pg.querySelectorAll('.lr.cutl').length, first: (pg.querySelector('.lr[data-ke] .c2') || {}).textContent || '' };
  });
  let v = await V();
  console.log('   ', JSON.stringify(v));
  must(v.lines === 3 && v.blank + (v.newRow ? 1 : 0) === 7, `the last page: 3 lines and 7 empty ruled lines (the first one is "＋ নতুন লাইন")`);
  must(v.carry.includes('পাতা ২ থেকে আনা') && v.carry.includes(tk(k.pageInfo[1].end)), `"${v.carry.trim()}"`);
  must(v.foot.includes(`এই পাতায়: বাকি দিলাম ${tk(k.pageInfo[2].gave)} · পেলাম ${tk(k.pageInfo[2].got)}`) && v.foot.includes(`এখন বাকি ${tk(ST.due)}`) && v.foot.includes('— ৩ —'), `the footer: "${v.foot}"`);
  must(v.bar === '‹ পাতা ২ | পাতা ৩ / ৩ ▾ | শেষ পাতা(off)', `the page bar: ${v.bar}`);
  await p.screenshot({ path: path.join(OUT, 'b124-last-page.png') });

  step('B · swipe ←/→ turns the pages; at the ends a bounce and the next / previous খাতা; never another customer');
  const swipe = async (dx) => { const r = await p.evaluate(() => { const b = document.querySelector('#kpgMid').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }); await p.mouse.move(r.x, r.y); await p.mouse.down(); await p.mouse.move(r.x + dx / 2, r.y + 4, { steps: 4 }); await p.mouse.move(r.x + dx, r.y + 6, { steps: 4 }); await p.mouse.up(); await sleep(450); };
  await swipe(160);
  v = await V(); must(v.n === 2 && (await K()).page === 2, '→ the previous page (2)');
  must(v.carry.includes('পাতা ১ থেকে আনা') && v.foot.includes(`পরের পাতায় নেওয়া হলো ${tk(k.pageInfo[1].end)}`) && v.foot.includes('— ২ —') && v.lines === 10 && v.blank === 0, `page 2: 10 lines, "${v.foot}"`);
  must(v.bar === '‹ পাতা ১ | পাতা ২ / ৩ ▾ | পাতা ৩ ›', `the bar: ${v.bar}`);
  await p.screenshot({ path: path.join(OUT, 'b124-page2.png') });
  await swipe(160);
  v = await V(); must(v.n === 1 && v.first.includes('পুরোনো খাতা থেকে ৳১,৫০০') && v.first.includes('কাগজের পাতা ৭') && v.mon.length === 3, `page 1: line 1 "${v.first.trim()}"; month bands ${v.mon.join(', ')}`);
  must(v.struck === 1 || (await K()).pageInfo[0].struck.length === 0, 'the cut line drawn struck through');
  await swipe(160);
  const pill = await p.evaluate(() => (document.querySelector('.kp-npill') || {}).textContent || '');
  v = await V(); must(v.n === 1 && pill === 'আগের খাতা ‹ আলম', `→ on page 1: a bounce, still page 1; the pill "${pill}"`);
  must((await p.evaluate(() => window.__fl.S.current)) === C, 'no swipe opened another customer');
  await sleep(2200); must(!(await p.$('.kp-npill')), 'the pill goes after 2 s');
  await swipe(-160); const n1 = (await V()).n; await swipe(-160);
  v = await V(); must(v.n === 3, `← ← back to page 3 (${n1} → ${v.n})`);
  await swipe(-160);
  const pill2 = await p.evaluate(() => (document.querySelector('.kp-npill') || {}).textContent || '');
  must(pill2 === 'পরের খাতা › সুমি', `← on the last page: "${pill2}"`);
  await p.evaluate(() => document.querySelector('.kp-npill').click()); await p.waitForFunction(() => document.querySelector('#kpg') && document.querySelector('#kpg').dataset.kid !== window.__flKhata.id || (window.__fl.S.current && document.querySelector('.kp-page')), null, { timeout: 5000 }); await sleep(800);
  const other = await p.evaluate(() => window.__fl.S.current);
  must(other !== C, 'a tap on the pill opens সুমি\'s khata');
  await openKhata(C);
  must((await K()).page === 3, 'back to করিম: the page last viewed (3)');
  await p.click('#kpPbar [data-kpp="prev"]'); await sleep(400);
  must((await K()).page === 2, 'the bar\'s "‹ পাতা ২" turns too');
  await toTab('khata'); await openKhata(C);
  must((await K()).page === 2, 'the same customer again in this session: page 2, as left');
  await p.click('#kpPbar [data-kpp="next"]'); await sleep(400);

  step('C · "সব পাতা"');
  await p.click('#kpPbar [data-kpp="all"]'); await p.waitForSelector('#dlg[open] .kpa-grid');
  const A = await p.evaluate(() => [...document.querySelectorAll('.kpa-card')].map((b) => b.innerText.replace(/\s+/g, ' ').trim() + (b.classList.contains('last') ? ' [last]' : '')));
  console.log('   ', JSON.stringify(A));
  must(A.length === 3 && A[0].startsWith('পাতা ১') && A[0].includes('১০/১০ লাইন') && A[0].includes(`শেষে ${tk(k.pageInfo[0].end)}`) && A[2].includes('৩/১০ লাইন') && A[2].includes(`এখন ${tk(ST.due)}`) && A[2].endsWith('[last]'), 'three cards: dates, lines, what each ends with; the last one amber "এখন ৳…"');
  await p.screenshot({ path: path.join(OUT, 'b124-all-pages.png') });
  await p.click('.kpa-card[data-kpa="1"]'); await sleep(600);
  must((await K()).page === 1, 'a tap on "পাতা ১" opens it');
  await p.click('#kpPbar [data-kpp="next"]'); await sleep(300); await p.click('#kpPbar [data-kpp="next"]'); await sleep(400);

  step('D · a new line: on the last page while it has room; the 11th line turns to a new page');
  const write = async (amt) => { await p.click('#kpnOpen'); await sleep(200); await p.fill('#kpnWhat', 'ডাল'); await p.fill('#kpnAmt', String(amt)); await p.click('#kpnGo'); await sleep(1300); };
  for (let i = 0; i < 7; i++) await write(10 + i);
  k = await K(); v = await V();
  must(k.pages === 3 && k.page === 3 && v.lines === 10 && v.blank === 0, `7 more lines: page 3 is full (${v.lines} lines), still 3 pages`);
  const toasts0 = await p.evaluate(() => [...document.querySelectorAll('.toast')].map((x) => x.textContent).join(' | '));
  await write(99);
  k = await K(); v = await V();
  const toastNew = await p.evaluate(() => [...document.querySelectorAll('.toast')].map((x) => x.textContent).join(' | '));
  must(k.pages === 4 && k.page === 4 && v.lines === 1 && v.carry.includes('পাতা ৩ থেকে আনা'), `the 11th line: page 4 by itself (1 line, carried from page 3)`);
  must(/নতুন পাতা শুরু · পাতা ৪/.test(toastNew), `the toast: "নতুন পাতা শুরু · পাতা ৪"`);
  await write(5);
  k = await K(); v = await V(); must(k.page === 4 && v.lines === 2, 'the next one goes on the new page too');
  await p.screenshot({ path: path.join(OUT, 'b124-new-page.png') });

  step('E · send / print: this page or all pages; the QR only on the last page, only with baki');
  await p.evaluate(async () => { window.__shared = []; window.__flShareImage = (o) => window.__shared.push(o); const S = window.__fl.S; S.settings.pay = { ...(S.settings.pay || {}), bkash: '01711223344' }; });
  await p.click('[data-act="sharekhata"]'); await p.waitForSelector('#dlg[open] .kps'); await p.waitForFunction(() => window.__flPageImg && window.__flPageImg.scope === 'this', null, { timeout: 15000 });
  let I = await p.evaluate(() => window.__flPageImg);
  must(I.pages.join() === '4', `এই পাতা: one picture (page ${I.pages.join()})`);
  await p.click('[data-kpm="all"]'); await p.waitForFunction(() => window.__flPageImg.scope === 'all', null, { timeout: 20000 });
  I = await p.evaluate(() => window.__flPageImg);
  must(I.pages.join() === '1,2,3,4', `সব পাতা: ${I.pages.length} pictures in order`);
  await p.click('#kpsOther'); await sleep(300);
  const sh = await p.evaluate(() => window.__shared.slice(-1)[0]);
  must(sh && sh.count === 4, `one share with ${sh && sh.count} pictures`);
  await p.screenshot({ path: path.join(OUT, 'b124-send.png') });
  for (const n of [2, 4]) fs.writeFileSync(path.join(OUT, `b124-picture-${n}.png`), Buffer.from(await p.evaluate(async ([id, k]) => { const b = await window.__flDraw.page(id, k); return new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(b); }); }, [C, n]), 'base64'));
  await p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; d.classList.remove('closing'); d.close(); });
  await p.evaluate(() => { window.__printed = []; });
  await p.click('[data-act="stmt"]'); await p.waitForSelector('#dlg[open] .kpr');
  await p.click('[data-kpr="this"]'); await p.waitForFunction(() => window.__flKpPrint, null, { timeout: 15000 });
  const P1 = await p.evaluate(() => window.__flKpPrint);
  await p.evaluate(() => { window.__flKpPrint = null; }); await sleep(400);
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) { d._beforeClose = null; d.classList.remove('closing'); d.close(); } });
  await p.click('[data-act="stmt"]'); await p.waitForSelector('#dlg[open] .kpr');
  await p.click('[data-kpr="all"]'); await p.waitForFunction(() => window.__flKpPrint, null, { timeout: 20000 });
  const P2 = await p.evaluate(() => window.__flKpPrint);
  must(P1.pages.join() === '4' && P2.pages.join() === '1,2,3,4', `print: এই পাতা → page ${P1.pages.join()}; সব পাতা → pages ${P2.pages.join(', ')}`);
  // the QR / pay box: drawn on the last page only, and only while baki is owed
  const Q = await p.evaluate(async (id) => { const r = []; for (const n of [1, 4]) { window.__flPayBox = null; await window.__flDraw.page(id, n); r.push(!!window.__flPayBox); } return r; }, C);
  must(!Q[0] && Q[1], `the pay box: page 1 ${Q[0] ? 'yes' : 'no'}, the last page ${Q[1] ? 'yes' : 'no'}`);

  step('F · the customer\'s number is "খাতা": the header, the list, search ("খাতা ১২", "পাতা ১২", "12")');
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) { d._beforeClose = null; d.classList.remove('closing'); d.close(); } });
  const H = await p.evaluate(() => ({ crumb: (document.querySelector('#crumbPage') || {}).textContent || '', badge: (document.querySelector('.kpg-badge') || {}).innerText || '' }));
  must(/^খাতা ১২/.test(H.crumb.trim()) && /খাতা\s*১২/.test(H.badge), `the header "${H.crumb.trim()}", the badge "${H.badge.replace(/\s+/g, ' ')}"`);
  await toTab('khata'); await p.waitForSelector('#khList');
  const L = await p.evaluate(() => document.querySelector('#v-khata').innerText);
  const bad = (L.match(/পাতা\s*[০-৯0-9]+/g) || []);
  must(!bad.length, `the khata list: no "পাতা <n>" left (${bad.join(', ') || 'none'})`);
  for (const q of ['খাতা ১২', 'পাতা ১২', '12', 'khata 12']) {
    await p.fill('#khSearch', q); await sleep(450);
    const hit = await p.evaluate(() => { const h = document.querySelector('.kp-hit[data-open]'); return h ? h.innerText.replace(/\s+/g, ' ') : ''; });
    must(/করিম উদ্দিন/.test(hit), `search "${q}" → ${hit.slice(0, 40)}`);
  }
  await p.fill('#khSearch', ''); await sleep(300);
  await toTab('counter'); await sleep(500);
  const homeTxt = await p.evaluate(() => document.querySelector('#v-counter').innerText);
  must(!(homeTxt.match(/পাতা\s*[০-৯0-9]+/g) || []).length, 'Home: no "পাতা <n>" for a customer');

  step('G · a customer with 500 lines: open ≤ 300 ms, a page turn\'s worst frame ≤ 50 ms (4× CPU)');
  const BIG = await p.evaluate(async () => { const f = window.fl.call; const c = await f('svc.createCustomer', { name: 'বড় খাতা', pageNo: 99 }); return c.id; });
  await p.evaluate(async ([id, t0]) => { const real = Date.now; try { for (let i = 0; i < 500; i++) { const ts = t0 - (500 - i) * 3600e3 * 3; Date.now = () => ts; if (i % 5 === 4) await window.fl.call('svc.createPayment', { customerId: id, amount: 5000, method: 'cash' }); else await window.fl.call('svc.createSale', { customerId: id, items: [{ name: 'পণ্য ' + i, qty: 1, price: 4000 }], paid: 0 }); } } finally { Date.now = real; } }, [BIG, TODAY]);
  await toTab('khata'); await sleep(1500);
  const cdp = await p.context().newCDPSession(p);
  const opens = [], turns = [];
  for (let run = 0; run < 5; run++) {
    await toTab('khata'); await sleep(1200);
    await p.evaluate(() => window.__flKpCold());
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const ms = await p.evaluate((cid) => new Promise((res) => { const t0 = performance.now(); const r = [...document.querySelectorAll('.kp-row')].find((x) => x.dataset.open === cid); r.querySelector('.kp-m').click(); const look = () => { const pg = document.querySelector(`#kpg[data-kid="${cid}"] .kp-page`); if (pg && +pg.dataset.page === window.__flKhata.pages && window.__flKhata.id === cid) requestAnimationFrame(() => res(performance.now() - t0)); else if (performance.now() - t0 > 15000) res(99999); else setTimeout(look, 4); }; look(); }), BIG);
    opens.push(Math.round(ms));
    await sleep(1500);
    const gap = await p.evaluate(() => new Promise((res) => { const ts = []; let t0 = 0; const f = (t) => { ts.push(t); if (t - t0 < 400) requestAnimationFrame(f); else res(Math.max(...ts.map((x, i) => x - (i ? ts[i - 1] : t0)))); }; requestAnimationFrame(() => { t0 = performance.now(); document.querySelector('#kpPbar [data-kpp="prev"]').click(); requestAnimationFrame(f); }); }));
    turns.push(Math.round(gap));
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  }
  const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
  console.log(`    open: ${opens.join(' / ')} ms · turn worst frame: ${turns.join(' / ')} ms`);
  must(med(opens) <= 300, `open to the last page drawn: ${med(opens)} ms (median of 5)`);
  must(med(turns) <= 50, `a page turn's worst frame: ${med(turns)} ms (median of 5)`);
  must((await K()).pages === 50, '500 lines = 50 pages');
  await p.click('#kpPbar [data-kpp="all"]'); await p.waitForSelector('#dlg[open] .kpa-grid');
  const big = await p.evaluate(() => ({ cards: document.querySelectorAll('.kpa-card').length, more: (document.querySelector('#kpaMore') || {}).textContent || '' }));
  must(big.cards === 30 && big.more.includes('আরও ২০টি পাতা'), `more than 30 pages: the newest 30, then "${big.more}"`);
  await p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; d.classList.remove('closing'); d.close(); });

  step('Layout tour: Bangla 360 light/dark, English 320, large text — the page bar always on screen, nothing cut, the mic on no amount');
  for (const [lang, theme, w, ts] of [['bn', 'light', 360, 'm'], ['bn', 'dark', 360, 'm'], ['en', 'light', 320, 'm'], ['bn', 'light', 360, 'l']]) {
    await setTS(ts, w, 780, lang, theme); await openKhata(C); await sleep(500);
    const T = await p.evaluate(() => {
      const out = [], W = innerWidth, H = innerHeight;
      const bar = document.querySelector('#kpPbar').getBoundingClientRect(), btn = document.querySelector('.kpg-give, .kpg-got').getBoundingClientRect();
      if (bar.bottom > H || bar.top < 0 || bar.height < 30) out.push(`page bar at ${Math.round(bar.top)}–${Math.round(bar.bottom)}`);
      if (btn.bottom > H) out.push('buttons off-screen');
      for (const e of document.querySelectorAll('#kpg *')) { const r = e.getBoundingClientRect(); if (!r.width || e.closest('svg')) continue; if (r.right > W + 1 || r.left < -1) out.push(`${e.className || e.tagName} ${Math.round(r.left)}–${Math.round(r.right)}`); if (!e.children.length && e.textContent.trim() && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow === 'hidden' && !getComputedStyle(e).textOverflow.includes('ellipsis') && !e.closest('.kw-t')) out.push(`${e.className} cut`); }
      const mic = document.querySelector('.vnfab:not(.hidden) .vnf-b'), m = mic && mic.getBoundingClientRect();
      if (m && m.width) for (const e of document.querySelectorAll('#kpg .c3, #kpg .c4, #kpg .c5, #kpg .kp-foot small, #kpg .kp-foot b, #kpg button')) { if (!e.textContent.trim()) continue; const r = e.getBoundingClientRect(); if (r.width && !(r.right <= m.left || r.left >= m.right || r.bottom <= m.top || r.top >= m.bottom)) out.push(`the mic over "${e.textContent.trim().slice(0, 20)}"`); }
      return out.slice(0, 6);
    });
    await p.screenshot({ path: path.join(OUT, `b124-tour-${lang}-${theme}-${w}-${ts}.png`) });
    await p.evaluate(() => { const m = document.querySelector('#kpgMid'); m.scrollTop = m.scrollHeight; }); await sleep(400);
    const over = await p.evaluate(() => { const mic = document.querySelector('.vnfab:not(.hidden) .vnf-b'), m = mic && mic.getBoundingClientRect(), out = []; if (m && m.width) for (const e of document.querySelectorAll('#kpg .kp-foot small, #kpg .kp-foot b, #kpg .kp-foot span, #kpg .kp-pb')) { const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(); if (r.width && !(r.right <= m.left || r.left >= m.right || r.bottom <= m.top || r.top >= m.bottom)) out.push(e.textContent.trim().slice(0, 24)); } return out; });
    await p.screenshot({ path: path.join(OUT, `b124-foot-${lang}-${theme}-${w}-${ts}.png`) });
    if (over.length) throw new Error(`FAILED: ${lang} ${w} ${ts}: the mic over the footer: ${over.join(' | ')}`);
    if (T.length) throw new Error(`FAILED: ${lang} ${theme} ${w} ${ts}: ${T.join(' | ')}`);
    ok(`${lang} ${theme} ${w}dp${ts === 'l' ? ' large text' : ''}: the page bar and buttons on screen, nothing cut, the mic on no amount`);
  }
  await setTS('m', 360, 780, 'bn', 'light');
  if (errs.length) throw new Error("FAILED: console errors: " + errs.slice(0, 4).join(" | "));
  console.log("\nb124 PASSED");
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error("page errors:", global.__errs.slice(0, 5)); process.exit(1); });
