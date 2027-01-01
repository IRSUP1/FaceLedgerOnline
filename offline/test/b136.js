#!/usr/bin/env node
/*
 * b136 — roomier Khata and Reports, the fair count of days without a payment (the count itself: desktop/test/unpaid136.test.js).
 *  1. both pages at 320 / 360 / 412, Bangla and English, dark and light, normal and the largest text: no sideways scroll, no cut text,
 *     text at least 12px from a card's edge, 14px between all cards, 44px to tap, nothing under 14px, every amount with ৳
 *  2. the khata rows: what they say, কল only for who owes (and the number it dials), the reminder, hidden amounts, long names, big sums
 *  3. the sort bar: four equal parts, its saved choice, three without page numbers      4. the ages, the slow payers, "সব দেখুন"
 *  5. Reports: every state of the Profit card, no sale, only expenses, picked dates, a closed day, days not closed, the links; every
 *     amount is the one the records engine gives       6. a cashier; features switched off      7. no customer, one customer, 300 customers
 *  8. the computer's page at 1280
 *   node test/b136.js      ONLY=2,3 runs those parts · SHOTS=1 every picture
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');
const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-136-'));
const J = JSON.stringify, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), DAY = 86400000;
const step = (m) => console.log(`\n▶ ${m}`), ok = (m) => console.log(`  ✓ ${m}`);
const bad = []; const no = (m) => { bad.push(m); console.log(`  ✗ ${m}`); };
const is = (what, got, want = true) => { if (J(got) === J(want)) ok(what); else no(`${what}: ${J(got)}, want ${J(want)}`); };
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean), run = (k) => !ONLY.length || ONLY.includes(String(k));
const LONG = 'মেসার্স আলহাজ্ব মোহাম্মদ রফিকুল ইসলাম এন্টারপ্রাইজ অ্যান্ড সন্স';

/** The shop (made-up names). at(days, hour) — an earlier time; everything goes in through the app's own calls. */
async function seed(DAY) {
  const f = window.fl.call, real = Date.now, T0 = real(), X = { c: {}, p: {} };
  const noon = (d) => { const x = new Date(T0 - d * DAY); x.setHours(12, 0, 0, 0); return Math.min(x.getTime(), T0 - 60000); };
  let k = 0; const at = async (d, n, a) => { const ts = d === 0 ? T0 - 60000 + (k += 50) : noon(d) + (k += 50); Date.now = () => ts; try { return await f(n, a || {}); } finally { Date.now = real; } };
  await f('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' }); await f('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: 'জয়তুন স্টোর' });
  await f('local.set', { confirmAfterSave: false, speakAloud: false, vnFab: true }); await f('usage.set', { on: false }).catch(() => {});
  const C = async (key, name, o = {}) => { X.c[key] = (await at(100, 'svc.createCustomer', { name, ...o })).id; };
  await C('big', 'Green Valley Department Store', { phone: '01712000001', pageNo: 1 }); await C('part', 'Shafiq Bhai Honey Maker', { phone: '01712000002', pageNo: 2 }); await C('clear', 'Baitul Aman Mosque Canteen', { phone: '01712000003', pageNo: 3 });
  await C('nophone', 'Ibrahim', { pageNo: 8 }); await C('daily', 'Sumon Enterprise', { phone: '01712000005', pageNo: 5 }); await C('back', 'Monir', { phone: '01712000006', pageNo: 6 }); await C('own', 'রহিমা বেগম', { phone: '01712000007', pageNo: 7 });
  await C('open', window.__LONG, { phone: '01712000004', openingDue: 30000, pageNo: 4 }); await C('old2', 'কামাল', { phone: '01712000009', openingDue: 45000 }); await C('old3', 'শাহানা', { phone: '01712000010' });
  const baki = (d, c, a, paid = 0) => at(d, 'svc.createSale', { customerId: X.c[c], amount: a * 100, paid: paid * 100, method: 'cash' }), pay = (d, c, a) => at(d, 'svc.createPayment', { customerId: X.c[c], amount: a * 100, method: 'cash' });
  await baki(12, 'big', 1234567); await baki(40, 'part', 500); await pay(10, 'part', 200); await baki(20, 'clear', 90); await pay(10, 'clear', 90); await baki(3, 'nophone', 1100);
  for (let d = 9; d >= 1; d--) await baki(d, 'daily', 5); await baki(90, 'back', 700); await pay(60, 'back', 700); await baki(1, 'back', 80); await pay(4, 'own', 150); await baki(45, 'old3', 260);
  X.quick = (await at(2, 'svc.createQuickBaki', { amount: 7000, tag: 'লাল শার্ট' })).id; await at(1, 'svc.createQuickBaki', { amount: 2500 });
  for (const [n, p, c] of [['Dry fruit', 240, 190], ['Sundarban honey 100gm special winter jar', 155, 115], ['Mini mix', 20, null], ['Loss item', 50, 70]]) X.p[n] = (await at(30, 'svc.saveProduct', { name: n, price: p * 100, ...(c ? { cost: c * 100 } : {}), unit: 'pcs' })).id;
  const it = (n, q, p) => ({ name: n, productId: X.p[n], qty: q, price: p * 100 }), cash = (d, items) => at(d, 'svc.createSale', { customerId: 'cash-sale', items, paid: null, method: 'cash' });
  // days 21–30 ago: one state of the Profit card each
  await cash(30, [it('Mini mix', 5, 20)]); await cash(29, [it('Dry fruit', 2, 240), it('Mini mix', 3, 20)]); await cash(28, [it('Loss item', 4, 50)]); await at(27, 'svc.addExpense', { amount: 9000, category: 'Transport' });
  await cash(26, [it('Dry fruit', 1, 240)]); await at(26, 'svc.addExpense', { amount: 900000, category: 'Rent' }); await cash(25, [it('Dry fruit', 3, 240)]); await baki(24, 'clear', 240); await at(23, 'svc.createReturn', { customerId: X.c.clear, amount: 24000 });
  // today
  await cash(0, [it('Dry fruit', 5, 240), it('Sundarban honey 100gm special winter jar', 1, 155)]); await at(0, 'svc.createSale', { customerId: X.c.nophone, items: [it('Sundarban honey 100gm special winter jar', 2, 155)], paid: 0 }); await pay(0, 'nophone', 300);
  await at(0, 'svc.addExpense', { amount: 12000, category: 'Transport', note: 'Van fare' }); await at(0, 'svc.addExpense', { amount: 3500, category: 'Tea/Snacks' });
  X.v = (await at(0, 'svc.createSale', { customerId: 'cash-sale', amount: 1000, method: 'cash' })).id; await at(0, 'svc.voidEntry', { entryId: X.v, reason: 'x' });
  await f('svc.addReminder', { customerId: X.c.big, at: T0 + 2 * 3600e3 });
  return X;
}

/** What is wrong on the page that is open: see the head of this file. sel: the container (.khata / .rep). */
const AUDIT = (sel) => {
  const out = new Set(), root = document.querySelector(sel), view = root.closest('.view'), z = +getComputedStyle(document.body).zoom || 1, vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const who = (e) => { const o = e.closest('[id]'); return `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0] || (o ? '#' + o.id : '')} "${(e.textContent || '').trim().slice(0, 24)}"`; };
  if (view.scrollWidth > view.clientWidth + 1) out.add(`the page scrolls sideways (${view.scrollWidth} > ${view.clientWidth})`);
  // 14px between everything that stands on the page
  const kids = []; const flat = (e) => { for (const c of e.children) { if (getComputedStyle(c).display === 'contents') flat(c); else if (vis(c) && getComputedStyle(c).position !== 'absolute') kids.push(c); } }; flat(root);
  for (let i = 1; i < kids.length; i++) { const g = (kids[i].getBoundingClientRect().top - kids[i - 1].getBoundingClientRect().bottom) / z; if (Math.abs(g - 14) > 1) out.add(`gap ${g.toFixed(1)} between ${who(kids[i - 1])} and ${who(kids[i])}`); }
  const tiles = root.querySelector('.rep-tiles'); if (tiles) { const [a, b] = [...tiles.children].map((x) => x.getBoundingClientRect()); if (Math.abs((b.left - a.right) / z - 14) > 1) out.add('the gap between the two tiles'); }
  const CARD = '.panel,.rep-profit,.rt,.rep-links,.rep-more>summary,.kh-hero,.kp-today,.kp-list,.kh-quick,.rh';
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const n = w.currentNode, e = n.parentElement; if (!n.data.trim() || !vis(e) || e.closest('.hidden,script,style,svg')) continue;
    if (e.checkVisibility && !e.checkVisibility()) continue;
    const g = document.createRange(); g.selectNodeContents(n); const cs = getComputedStyle(e), fs = parseFloat(cs.fontSize), rs = [...g.getClientRects()].filter((r) => r.width > 1); if (!rs.length) continue;
    const L = Math.min(...rs.map((r) => r.left)), R = Math.max(...rs.map((r) => r.right)), T = Math.min(...rs.map((r) => r.top)), B = Math.max(...rs.map((r) => r.bottom));
    if (L < 0 || R > innerWidth + 0.5) out.add(`${who(e)} passes the side`);
    for (let p = e; p && p !== root; p = p.parentElement) { const c = getComputedStyle(p); if (/hidden|clip/.test(c.overflowX) && c.display !== 'inline') { const r = p.getBoundingClientRect(); if (R > r.right + 1 || L < r.left - 1 || B > r.bottom + 2 || T < r.top - 2) { out.add(`${who(e)} is cut`); break; } } }
    const card = e.closest(CARD); if (card) { const r = card.getBoundingClientRect(); if ((L - r.left) / z < 11.5 || (r.right - R) / z < 11.5) out.add(`${who(e)} is ${Math.min((L - r.left) / z, (r.right - R) / z).toFixed(1)}px from its card's edge`); }
    const min = e.closest('.kh-sort,.rep-periods') ? 12.4 : 13.9; if (fs < min) out.add(`${who(e)} is ${fs}px`);
    if (e.closest('.kh-sort,.rep-periods,.kp-amt,.rep-salesbig,.rpn-v,.rpc-v,.ri-a,.rd-v') && rs.some((r) => Math.abs(r.top - rs[0].top) > 4)) out.add(`${who(e)} breaks over two lines`);
    if (/^[−+\s]*[\d০-৯][\d০-৯]{0,2}(,[\d০-৯]{2,3})+$/.test(n.data.trim())) out.add(`${who(e)}: an amount without ৳`);
    if (/৳/.test(n.data) && /^[^a-zA-Zঀ-৥]*$/.test(n.data) && !/tabular-nums/.test(cs.fontVariantNumeric)) out.add(`${who(e)}: digits of unequal width`);
  }
  for (const b of root.querySelectorAll('button,[role="button"],summary,select')) { if (!vis(b) || b.closest('.hidden')) continue; const r = b.getBoundingClientRect(); if (r.height / z < 43.5 || r.width / z < 43.5) out.add(`${who(b)}: ${Math.round(r.width / z)}x${Math.round(r.height / z)} to tap`); }
  return [...out];
};

async function main() {
  const srv = await startMockServer(), SH = (phone, name) => srv.addShop({ phone, password: 'start-1234', name, ownerName: 'করিম', plan: 'standard', days: 900, maxDevices: 9 }); SH('01711000001', 'জয়তুন স্টোর');
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, J({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'ignore', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const PHONE = { viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka', userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' };
  /** a new phone (or computer), signed in with `fill` as its shop */
  const device = async (fill, o = PHONE) => {
    const ctx = await browser.newContext(o), p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
    await ctx.addInitScript((l) => { window.__LONG = l; window.__dialled = []; document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[href^="tel:"]'); if (a) { window.__dialled.push(a.getAttribute('href')); e.preventDefault(); } }, true); }, LONG);
    await p.goto('file://' + APP); await p.waitForSelector('.lang-card', { timeout: 60000 }); await p.click('.lang-card[data-pick="bn"]'); await p.click('#langGo');
    const X = await p.evaluate(`(${fill})(${DAY})`);
    const unlock = async (name = 'করিম', pin = '1234') => {
      await p.waitForFunction(() => document.querySelector('.pinpad') || document.querySelector('#nav') || /কাউন্টারে কে আছেন/.test(document.body.innerText), null, { timeout: 60000 });
      if (!(await p.$('.pinpad')) && !(await p.$('#nav'))) { await p.getByText(name, { exact: true }).first().click(); await p.waitForSelector('.pinpad'); }
      if (await p.$('.pinpad')) for (const k of [...pin, 'ok']) await p.click(`.pinpad [data-k="${k}"]`);
      await p.waitForFunction(() => document.querySelector('#nav') && !document.querySelector('.pinpad'), null, { timeout: 30000 }); await sleep(1000); };
    await sleep(1500); await p.goto('file://' + APP); await unlock();
    const f = (n, a) => p.evaluate(([x, y]) => window.fl.call(x, y || {}), [n, a]);
    const tab = async (t) => { await p.evaluate((x) => [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === x).click(), t); await sleep(500); await p.waitForFunction((x) => document.querySelector(x === 'khata' ? '#khList > *' : '.rep-sales'), t, { timeout: 15000 }); await sleep(900); };
    const look = async (w, h, lang, theme, textSize = 'm') => { await p.setViewportSize({ width: w, height: h }); await p.evaluate((a) => window.fl.call('local.set', a), { lang, theme, textSize }); await sleep(700); };
    const rep = async (from, to, preset = 'custom') => { await p.evaluate(([a, b, c]) => { const R = window.__fl.S.rep; R.preset = c; if (c === 'custom') { R.from = a; R.to = b; } }, [from, to, preset]); await tab('counter').catch(() => {}); await tab('reports'); };
    const shot = async (n, t) => { const v = p.viewportSize(), h = await p.evaluate((x) => { const e = document.querySelector('#v-' + x), s = e.scrollTop; e.scrollTop = 0; return Math.ceil((e.scrollHeight - e.clientHeight) * (+getComputedStyle(document.body).zoom || 1)) + s * 0; }, t); await p.setViewportSize({ width: v.width, height: Math.min(5000, v.height + h) }); await sleep(450); await p.screenshot({ path: path.join(OUT, n + '.png') }); await p.setViewportSize(v); await sleep(250); };
    return { ctx, p, errs, X, f, tab, look, rep, shot, unlock };
  };
  const txt = (p, q) => p.evaluate((x) => [...document.querySelectorAll(x)].map((e) => e.innerText.replace(/\s+/g, ' ').trim()), q);
  const dayStart = (d) => { const x = new Date(); x.setHours(0, 0, 0, 0); return x.getTime() - d * DAY; };
  const M = (await (async () => { const s = fs.readFileSync(path.join(__dirname, '..', '..', 'desktop', 'src', 'shared', 'money.js'), 'utf8'); const m = { exports: {} }; new Function('module', 'exports', 'window', s)(m, m.exports, {}); return m.exports; })());
  const tk = (v, lang = 'en') => M.format(Math.round(v / 100) * 100, { lang, symbol: '৳' });

  let D = null; const main1 = async () => (D = D || await device(seed));

  if (run(1)) {
    const d = await main1(), { p } = d; let n = 0;
    for (const [w, h] of [[320, 640], [360, 800], [412, 900]]) for (const lang of ['bn', 'en']) for (const theme of ['dark', 'light']) for (const ts of ['m', 'l']) {
      const tag = `${lang}-${w}-${theme}-${ts}`; await d.look(w, h, lang, theme, ts);
      for (const t of ['khata', 'reports']) {
        await d.tab(t); if (t === 'khata') await p.waitForSelector('.kh-slow', { timeout: 8000 }).catch(() => no(`${tag}: no slow payers`)); else await p.evaluate(() => { document.querySelector('details.rep-more').open = true; });
        await p.evaluate((x) => { const e = document.querySelector('#v-' + x); e.scrollTop = e.scrollHeight; }, t); await sleep(250);
        // the last row clear of the mic and the bar at the bottom
        const end = await p.evaluate((x) => { const v = document.querySelector('#v-' + x), k = [...v.firstElementChild.querySelectorAll('.panel,summary')].filter((e) => e.offsetHeight).pop().getBoundingClientRect(), m = document.querySelector('.vnfab'), r = m && m.offsetHeight ? m.getBoundingClientRect() : document.querySelector('#nav').getBoundingClientRect(); return [Math.round(k.bottom), Math.round(r.top)]; }, t);
        if (end[0] > end[1]) no(`${tag} ${t}: the last row (to ${end[0]}) is under the mic or the bar (from ${end[1]})`);
        await p.evaluate((x) => { document.querySelector('#v-' + x).scrollTop = 0; }, t); await sleep(120);
        for (const x of await p.evaluate(AUDIT, t === 'khata' ? '.khata' : '.rep')) no(`${tag} ${t}: ${x}`); n++;
        if (t === 'reports') await p.evaluate(() => { document.querySelector('details.rep-more').open = false; });
        if (process.env.SHOTS || (w === 360 && ts === 'm') || (w === 320 && ts === 'l' && lang === 'bn')) await d.shot(`b136-${t}-${tag}`, t);
      }
      if (w === 360 && ts === 'm') { const y = await p.evaluate(() => { document.querySelector('#v-reports').scrollTop = 0; return [document.querySelector('.rpn.net .rpn-v').getBoundingClientRect().bottom, document.querySelector('#nav').getBoundingClientRect().top]; }); if (y[0] > y[1] - 4) no(`${tag}: "আসল লাভ" is not on the first screen (${y})`); }
    }
    ok(`${n} pages looked through`);
  }

  if (run(2)) {
    step('2 · the khata rows'); const d = await main1(), { p, X } = d; await d.look(360, 800, 'en', 'light'); await d.tab('khata');
    const row = (k) => p.evaluate((id) => { const r = document.querySelector(`#khList [data-open="${id}"]`); return r ? { name: r.querySelector('.kp-l1').innerText.trim(), sub: r.querySelector('.kp-sub').innerText.replace(/\s+/g, ' ').trim(), rem: (r.querySelector('.kp-rem') || { innerText: '' }).innerText.trim() !== '', amt: (r.querySelector('.kp-amt,.kp-clear2,.kp-own') || { innerText: '' }).innerText.replace(/\s+/g, ' ').trim(), call: !!r.querySelector('.kp-call') } : null; }, X.c[k]);
    is('took a lot', await row('big'), { name: 'Green Valley Department Store', sub: 'Khata 1 · Never paid', rem: true, amt: '৳12,34,567', call: true });
    is('paid a part 10 days ago', await row('part'), { name: 'Shafiq Bhai Honey Maker', sub: 'Khata 2 · Paid 10 days ago', rem: false, amt: '৳300', call: true });
    is('no baki: no Call', await row('clear'), { name: 'Baitul Aman Mosque Canteen', sub: 'Khata 3 · Paid 10 days ago', rem: false, amt: 'No baki', call: false });
    is('paid today', (await row('nophone')).sub, 'Khata 8 · Paid today'); is('the shop owes: its label, no Call', [(await row('own')).amt, (await row('own')).call], ['Shop owes ৳150', false]);
    is('a long name is whole', await p.evaluate((id) => { const b = document.querySelector(`#khList [data-open="${id}"] .kp-l1 b`); return [b.textContent, b.scrollWidth <= b.clientWidth + 1, getComputedStyle(b).textOverflow]; }, X.c.open), [LONG, true, 'clip']);
    is('level with the first line of the name', await p.evaluate((id) => { const r = document.querySelector(`#khList [data-open="${id}"]`), a = document.createRange(); a.selectNodeContents(r.querySelector('.kp-l1 b')); return Math.abs(a.getClientRects()[0].top - r.querySelector('.kp-amt').getBoundingClientRect().top) < 6; }, X.c.big));
    is('the hero', (await txt(p, '.kh-hero')).map((x) => x.replace(/ ?৳[\d,]+/, '')), ['Total owed 8 of 10 customers owe + 2 nameless']);
    await p.evaluate(() => { const o = window.fl.call; window.fl.call = (n, a) => { if (n === 'open.url') { window.__dialled.push(a.url); return Promise.resolve({}); } return o(n, a); }; }); await p.click(`#khList [data-kcall="${X.c.part}"]`); await sleep(500); is('কল dials the right number', (await p.evaluate(() => window.__dialled.map((x) => x.replace(/\D/g, '').slice(-10)))).slice(0, 1), ['1712000002']);
    await p.evaluate(() => { const g = document.querySelector('#dlg'); if (g && g.open) g.close(); }); await sleep(300); await p.evaluate(() => { const g = document.querySelector('#v-khata'); g.scrollTop = 0; });
    await p.click(`#khList [data-kcall="${X.c.nophone}"]`); await p.waitForSelector('#kpAddPhone', { timeout: 4000 }).then(() => ok('no number: "add number"'), () => no('no number: the sheet did not open')); await p.evaluate(() => document.querySelector('#dlg').close()); await sleep(300);
    await p.evaluate((id) => document.querySelector(`#khList [data-open="${id}"]`).click(), X.c.clear); await p.waitForSelector('#kpg .kpg-call', { timeout: 6000 }).then(() => ok('the page of a customer with no baki can call'), () => no("no call on the customer's page"));
    await p.goBack().catch(() => {}); await sleep(500); await d.tab('counter').catch(() => {}); await d.tab('khata');
    await p.evaluate(() => { const S = window.__fl.S; S.app.local.hideAmounts = true; }); await d.f('local.set', { hideAmounts: true }); await d.tab('counter').catch(() => {}); await d.tab('khata'); const h = await p.evaluate(() => [window.__fl.S.app.local.hideAmounts, document.querySelector('.khata').innerText]);
    is('hidden amounts: ••• and no sum anywhere', [/•••/.test(h[1]), /৳\s?\d/.test(h[1])], [true, false]); await d.f('local.set', { hideAmounts: false }); await p.evaluate(() => { window.__fl.S.app.local.hideAmounts = false; }); await d.tab('counter').catch(() => {}); await d.tab('khata');
  }

  if (run(3)) {
    step('3 · the sort bar'); const d = await main1(), { p } = d; await d.look(360, 800, 'bn', 'light'); await d.tab('khata');
    const bar = () => p.evaluate(() => [...document.querySelectorAll('.kh-sort [data-kps]')].map((b) => [b.dataset.kps, b.textContent, Math.round(b.getBoundingClientRect().width), b.classList.contains('on')]));
    let b = await bar(); is('four parts', b.map((x) => x.slice(0, 2)), [['page', 'খাতা নং'], ['due', 'বাকি'], ['recent', 'সাম্প্রতিক'], ['name', 'নাম']]); is('of one width', new Set(b.map((x) => x[2])).size <= 2);
    const first = () => p.evaluate(() => [...document.querySelectorAll('#khList .kp-row')].slice(0, 3).map((r) => r.querySelector('.kp-l1').textContent.trim()));
    await p.click('[data-kps="page"]'); await sleep(300); is('by khata number', await first(), ['Green Valley Department Store', 'Shafiq Bhai Honey Maker', 'Baitul Aman Mosque Canteen']);
    await p.reload(); await d.unlock(); await d.tab('khata'); b = await bar(); is('the choice is kept', b.filter((x) => x[3]).map((x) => x[0]), ['page']);
    await d.f('svc.saveSettings', { key: 'khata', value: { showPages: 'false' } }); await p.reload(); await d.unlock(); await d.tab('khata'); b = await bar(); is('page numbers off: three parts, by baki', [b.map((x) => x[0]), b.filter((x) => x[3]).map((x) => x[0])], [['due', 'recent', 'name'], ['due']]);
    is('and no number on the rows', (await txt(p, '.kp-sub')).some((x) => /খাতা|·/.test(x)), false); for (const x of await p.evaluate(AUDIT, '.khata')) no(`three parts: ${x}`);
    await d.f('svc.saveSettings', { key: 'khata', value: { showPages: 'true' } }); await p.evaluate(() => localStorage.setItem('fl.khSort2', 'due')); await p.reload(); await d.unlock();
  }

  if (run(4)) {
    step('4 · how long without a payment, slow payers'); const d = await main1(), { p, X } = d; await d.look(360, 800, 'en', 'light'); await d.tab('khata'); await p.waitForSelector('.kh-slow');
    const a = await d.f('svc.report', { from: dayStart(0), to: dayStart(-1) }), g = a.dueAging;
    is('the age rows', await txt(p, '.kag'), [`Within 30 days ${g.n0} people ${tk(g.d0)}`, `31–60 days 1 person ${tk(g.d30)}`, ...(g.d60 ? [`61–90 days ${g.n60} people ${tk(g.d60)}`] : []), `90+ days ${g.n90} people ${tk(g.d90)}`]);
    is('they add up to the total owed', g.d0 + g.d30 + g.d60 + g.d90, a.outstanding); is('the bar has a part for each', await p.evaluate(() => document.querySelectorAll('.kag-bar i').length), [g.d0, g.d30, g.d60, g.d90].filter(Boolean).length);
    const all = [['কামাল', 'Never paid · baki for 100 days'], [LONG, 'Never paid · baki for 100 days'], ['শাহানা', 'Never paid · baki for 45 days'], ['Green Valley Department Store', 'Never paid · baki for 12 days'], ['Shafiq Bhai Honey Maker', 'No payment for 10 days'], ['Sumon Enterprise', 'Never paid · baki for 9 days']];
    const rows = (q) => p.evaluate((x) => [...document.querySelectorAll(x + ' .ksl')].map((r) => [r.querySelector('b').textContent, r.querySelector('small').textContent]), q);
    is('three of them, most days first', await rows('.kh-slow'), all.slice(0, 3)); await p.click('#khSlowAll'); await p.waitForSelector('#dlg[open] .ksl'); await sleep(400); is('"See all": everyone with 7 days or more (not who took new baki yesterday)', await rows('#dlg'), all); await p.screenshot({ path: path.join(OUT, 'b136-slow-sheet.png') });
    await p.evaluate((id) => document.querySelector(`#dlg [data-open="${id}"]`).click(), X.c.part); await sleep(900); is('a tap opens the customer', await p.evaluate(() => window.__fl.S.current), X.c.part); await d.tab('counter').catch(() => {});
  }

  if (run(5)) {
    step('5 · Reports'); const d = await main1(), { p } = d; await d.look(360, 800, 'en', 'light');
    /** every amount on the page against svc.report */
    const check = async (what, from, to) => {
      const r = await d.f('svc.report', { from, to }), T = r.totals, sg = (v) => (v < 0 ? '−' : '') + tk(Math.abs(v)), unk = T.sales > 0 && !T.costedLines && T.uncostedRevenue > 0, part = !unk && T.uncostedRevenue > 0;
      const got = await p.evaluate(() => { const q = (x) => { const e = document.querySelector('.rep ' + x); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }; return { sales: q('.rep-salesbig'), n: q('.rs-h span'), half: [...document.querySelectorAll('.rep .rh-v')].map((e) => e.innerText), tiles: [...document.querySelectorAll('.rep .rt b')].map((e) => e.innerText), sp: q('.rpn.sp .rpc-v'), ex: q('.rpn.ex .rpn-v'), net: q('.rpn.net .rpn-v'), items: [...document.querySelectorAll('.rep .ri-a')].map((e) => e.innerText), card: !!document.querySelector('#repProfit'), exp: q('.xp-tot b') }; });
      const card = !!(T.sales || T.expensesTotal || T.returnsProfit || T.returnsUnknown);
      is(`${what}: every amount is the engine's`, got, { sales: tk(T.billed), n: T.sales ? (T.sales === 1 ? '1 sale' : `${T.sales} sales`) : null, half: T.sales ? [tk(T.billed - T.credit), tk(T.credit)] : [], tiles: [tk(T.payments), tk(r.outstanding)],
        sp: !card ? null : unk ? 'Not known' : sg(T.profit) + (part ? '+' : ''), ex: !card ? null : T.expensesTotal ? '− ' + tk(T.expensesTotal) : tk(0), net: !card ? null : unk ? 'Not known' : sg(T.netProfit) + (part && T.netProfit >= 0 ? '+' : ''), items: T.sales ? r.items.map((i) => tk(i.amount)) : [], card, exp: T.expensesTotal ? tk(T.expensesTotal) : null });
      for (const x of await p.evaluate(AUDIT, '.rep')) no(`${what}: ${x}`);
      return { r, T };
    };
    for (const [what, ago, cls] of [['no buying price', 30, 'st-b'], ['partly known', 29, 'st-c'], ['a loss', 28, 'st-d'], ['only expenses', 27, 'st-n'], ['a big expense', 26, 'st-d'], ['a plain day', 25, 'st-d'], ['only a return', 23, 'st-n'], ['nothing at all', 22, null]]) {
      await d.rep(dayStart(ago), dayStart(ago - 1)); await check(what, dayStart(ago), dayStart(ago - 1)); is(`${what}: the card`, await p.evaluate(() => { const e = document.querySelector('#repProfit'); return e ? (e.className.match(/st-\w/) || [])[0] : null; }), cls);
      if (!['st-b', 'st-c', 'st-d'].includes(cls)) is(`${what}: ৳0 and its words, no bar, halves or top items`, [await txt(p, '.rs-none'), await p.$$eval('.rep-split,.rep-halves,.rep-top', (x) => x.length)], [['No sales in this time.'], 0]);
      await d.shot(`b136-rep-${what.replace(/ /g, '-')}`, 'reports');
    }
    is('picked dates: the range, the ✕, no part of the bar', [await p.$$eval('.rep-periods .on', (x) => x.length), !!(await p.$('#repRangeX'))], [0, true]); await p.click('#repRangeX'); await sleep(900);
    const now = new Date(), wd = new Intl.DateTimeFormat('en-GB', { weekday: 'long' }).format(now), dm = (x) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' }).format(x);
    is('back to today', [await p.$eval('.rep-periods .on', (b) => b.dataset.p), (await txt(p, '.rd-day'))[0]], ['today', `${wd}, ${dm(now)}`]); is('the bar', await txt(p, '.rep-periods button'), ['Today', 'Yesterday', '7 days', 'Month']);
    await check('today', dayStart(0), dayStart(-1)); is('the order', await p.evaluate(() => [...document.querySelector('.rep').children].map((e) => e.id || e.className.split(' ').pop()).filter((x) => !/void/.test(x))), ['four', 'rep-date', 'rep-sales', 'repProfit', 'rep-tiles', 'rep-drawer', 'repExp', 'rep-top', 'rep-lk']);
    await p.click('[data-p="7d"]'); await sleep(900); const w0 = new Date(dayStart(6)); is('7 days', (await txt(p, '.rd-day'))[0], w0.getMonth() === now.getMonth() ? `${w0.getDate()} – ${dm(now)}` : `${dm(w0)} – ${dm(now)}`); await check('7 days', dayStart(6), dayStart(-1));
    is('the chart is first under More details, its bars on one line', await p.evaluate(() => { document.querySelector('details.rep-more').open = true; const g = document.querySelector('.rep-grid').firstElementChild, b = [...g.querySelectorAll('.spd-b i')].map((e) => Math.round(e.getBoundingClientRect().bottom)); return [g.classList.contains('rep-chart'), new Set(b).size]; }), [true, 1]);
    await p.click('#repRange'); await p.waitForSelector('#dlg[open] .rg-grid').then(() => ok('"Pick dates" opens the same sheet'), () => no('no range sheet')); await p.evaluate(() => document.querySelector('#dlg').close());
    await p.click('[data-p="today"]'); await sleep(900);
    is('the links', await txt(p, '.rep-links .rl, .rep-more>summary'), ['All transactions ›', 'Who owes and slow payers Opens Khata ›', 'Customers 0 recognised · 10 new ›'.replace('10', String((await d.f('svc.report', { from: dayStart(0), to: dayStart(-1) })).newCustomers)).replace(/ ›$/, ''), 'More details Profit by product, best customers, stock ›']);
    await p.click('#goKhata'); await sleep(700); is('"Who owes" opens the khata', await p.evaluate(() => window.__fl.S.tab), 'khata'); await d.tab('reports');
    await d.f('svc.recordVisit', { id: d.X.c.part }); await p.evaluate(() => { window.__fl.S.rep.cache = null; window.__fl.S.rep.drawnK = ''; }); await d.tab('counter').catch(() => {}); await d.tab('reports');
    if (await p.$('#goVisits')) { await p.evaluate(() => { document.querySelector('details.rep-more').open = false; document.querySelector('#goVisits').click(); }); await sleep(900); is('Customers opens its visits', await p.evaluate(() => { const r = document.querySelector('#repVisits').getBoundingClientRect(); return document.querySelector('details.rep-more').open && r.top > 0 && r.top < innerHeight - 100; })); } else no('no visit was counted');
    const d0 = await d.f('svc.dayCash', {}); is('the drawer', [await txt(p, '.rep-drawer .rd-v'), (await txt(p, '.rep-drawer p'))[0], (await txt(p, '#repCloseDay'))[0]], [[tk(d0.expected)], 'This much cash should be there now.', 'Close the day']);
    is('its button is the whole width', await p.evaluate(() => { const c = document.querySelector('.rep-drawer').getBoundingClientRect(), b = document.querySelector('#repCloseDay').getBoundingClientRect(); return Math.round(c.width - b.width); }), 34);
    const day = (n) => new Date(Date.now() + 6 * 36e5 - n * DAY).toISOString().slice(0, 10); await d.p.evaluate(async ([c, t]) => { const r = Date.now; Date.now = () => t; try { await window.fl.call('svc.closeDay', { counted: c }); } finally { Date.now = r; } }, [50000, dayStart(3) + 20 * 36e5]); await p.evaluate(() => { window.__fl.S.rep.drawnK = ''; }); await d.tab('counter').catch(() => {}); await d.tab('reports');
    is('days not closed: said at full width', [(await txt(p, '.rep-drawer .cd-skip')).length, /were not closed/.test((await txt(p, '.rep-drawer .cd-skip')).join())], [1, true]); for (const x of await p.evaluate(AUDIT, '.rep')) no(`not closed: ${x}`); await d.shot('b136-rep-notclosed', 'reports');
    await d.f('svc.closeDay', { counted: 100000 }); await p.evaluate(() => { window.__fl.S.rep.drawnK = ''; }); await d.tab('counter').catch(() => {}); await d.tab('reports'); is('a closed day', (await txt(p, '#repCloseDay'))[0], 'Day closed ✓'); await d.f('svc.reopenDay', { day: day(0) }).catch(() => {});
    is('errors on the page', d.errs, []);
  }

  if (run(6)) {
    step('6 · a cashier, features off'); const d = await main1(), { p } = d; await d.look(360, 800, 'bn', 'light');
    const keep = await p.evaluate(() => { const L = window.__fl.S.app.licence, k = L.features; L.features = { ...k, profit: false, analytics: false }; return k; });
    await d.rep(0, 0, 'today'); is('no profit, no analytics: no Profit card, no profit by product, no visits', [await p.$$eval('#repProfit,#repPbpPanel,#repVisits,#goVisits,#repMon,#repDays', (x) => x.length), (await txt(p, '.rep-more>summary small'))[0]], [0, 'সেরা কাস্টমার, স্টক']); for (const x of await p.evaluate(AUDIT, '.rep')) no(`features off: ${x}`); await d.shot('b136-rep-features-off', 'reports');
    await p.evaluate((k) => { window.__fl.S.app.licence.features = k; }, keep);
    await d.f('svc.saveStaff', { name: 'রিনা', role: 'cashier', pin: '5555' }); await p.reload(); await sleep(800);
    await p.waitForFunction(() => document.querySelector('.pinpad') || /কাউন্টারে কে আছেন/.test(document.body.innerText), null, { timeout: 30000 }); if (await p.$('.pinpad') && !/রিনা/.test(await p.evaluate(() => document.body.innerText))) { await p.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /অন্য|বদল|কে আছেন|পেছনে/.test(x.textContent)); if (b) b.click(); }); await sleep(600); }
    await p.getByText('রিনা', { exact: true }).first().click(); await p.waitForSelector('.pinpad'); await d.unlock('রিনা', '5555'); await d.tab('khata');
    is('a cashier: the list, without the two panels; no reports', await p.evaluate(() => [document.querySelectorAll('#khList .kp-row').length > 5, !!document.querySelector('.kh-aging,.kh-slow'), !![...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'reports' && b.offsetHeight)]), [true, false, false]); for (const x of await p.evaluate(AUDIT, '.khata')) no(`cashier: ${x}`); await d.shot('b136-khata-cashier', 'khata');
  }

  if (run(7)) {
    step('7 · no customer, one customer, nothing ever sold');
    const d = await device(async () => { const f = window.fl.call; await f('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T2' }); await f('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: 'জয়তুন স্টোর' }); await f('usage.set', { on: false }).catch(() => {}); await f('local.set', { lang: 'en' }); return {}; }), { p } = d;
    await d.look(320, 640, 'en', 'dark'); await d.tab('khata'); is('nobody yet', [(await txt(p, '.kh-hero-n'))[0], await p.$$eval('.kh-aging,.kh-slow', (x) => x.length)], ['0 customers', 0]); for (const x of await p.evaluate(AUDIT, '.khata')) no(`empty khata: ${x}`); await d.shot('b136-khata-empty', 'khata');
    await d.tab('reports'); is('no sale today', [(await txt(p, '.rep-salesbig'))[0], (await txt(p, '.rs-none'))[0], !!(await p.$('#repProfit'))], ['৳0', 'No sales yet today. Cash, baki and profit show here as soon as you sell.', false]); for (const x of await p.evaluate(AUDIT, '.rep')) no(`empty reports: ${x}`); await d.shot('b136-rep-empty', 'reports');
    const c = await d.f('svc.createCustomer', { name: 'রহিম', phone: '01712000001' }); await d.f('svc.createSale', { customerId: c.id, amount: 5000, paid: 0 }); await d.tab('counter').catch(() => {}); await d.tab('khata'); await sleep(900);
    is('one customer', [(await txt(p, '.kh-hero-n'))[0], await txt(p, '.kag')], ['1 of 1 customer owes', ['Within 30 days 1 person ৳50', 'Older than 30 days None']]); is('1 person on the screen, never "1 people" or "1 days"', /\b1 (people|days)\b/.test(await p.evaluate(() => document.body.innerText)), false); for (const x of await p.evaluate(AUDIT, '.khata')) no(`one customer: ${x}`);
    is('1 day / 1 person in every text', await p.evaluate(() => { const I = window.I18N, out = []; for (const l of ['en', 'bn']) { I.setLang(l); for (const k of Object.keys(I.dict.en)) { if (k === 'cd_skip' || k === 'kh_owe_1of') continue; /* (one has its own text, cd_skip1; the other is only for 2 or more) */ const s = I.t(k, { n: l === 'bn' ? '১' : '1', name: 'X', parts: '1', a: '1', t: '1' }); if (/\b1 (people|days|customers)\b/.test(s)) out.push(k); } } I.setLang('en'); return out; }), []);
    is('errors on the page', d.errs, []); await d.ctx.close();
  }

  if (run(8)) {
    step('8 · the computer, 1280'); const d = await device(seed, { viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Dhaka' }), { p } = d;
    for (const [lang, theme] of [['bn', 'light'], ['en', 'light']]) { await d.look(1280, 900, lang, theme); for (const t of ['khata', 'reports']) { await d.tab(t); for (const x of (await p.evaluate(AUDIT, t === 'khata' ? '.khata' : '.rep')).filter((x) => t === 'reports' || /sideways|cut|edge|passes/.test(x))) no(`PC ${lang} ${t}: ${x}`); await d.shot(`b136-pc-${t}-${lang}`, t); } }
    is('the panels are wired', await p.evaluate(async () => { [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'khata').click(); await new Promise((r) => setTimeout(r, 900)); document.querySelector('#khSlowAll').click(); await new Promise((r) => setTimeout(r, 500)); return document.querySelectorAll('#dlg[open] .ksl').length; }), 6); is('errors on the page', d.errs, []); await d.ctx.close();
  }

  if (D && run(1)) is('errors on the phone page', D.errs, []);
  await browser.close(); if (srv.close) srv.close();
  if (run(7)) { // 300 customers, with their photos
    step('7b · 300 customers'); const s = await require('./perf-seed').openShop(), { p } = s; await s.toTab('khata'); await p.waitForSelector('#khList .kp-row'); await sleep(1500);
    is('the first part of the list, then more', await p.evaluate(async () => { const n = () => document.querySelectorAll('#khList .kp-row').length, a = n(), v = document.querySelector('#v-khata'); for (let i = 0; i < 60; i++) { v.scrollTop = v.scrollHeight; await new Promise((r) => setTimeout(r, 120)); } await new Promise((r) => setTimeout(r, 1500)); return [a < 120, n(), !!document.querySelector('.kh-slow'), document.querySelectorAll('.kh-slow .ksl').length]; }), [true, 300, true, 3]);
    for (const x of await p.evaluate(AUDIT, '.khata')) no(`300 customers: ${x}`); const n = (await p.evaluate(() => window.fl.call('svc.analytics', {}))).slow.filter((c) => c.days >= 7).length; await p.click('#khSlowAll'); await sleep(500); await p.evaluate(async () => { const b = document.querySelector('#kslList').parentElement; for (let i = 0; i < 30; i++) { b.scrollTop = b.scrollHeight; await new Promise((r) => setTimeout(r, 80)); } }); is(`"See all" has all ${n}, not 15`, await p.evaluate(() => document.querySelectorAll('#kslList .ksl').length), n); await s.close();
  }
  console.log(bad.length ? `\nFAILED (${bad.length})` : '\nb136 passed'); process.exit(bad.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
