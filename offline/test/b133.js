#!/usr/bin/env node
/*
 * b133 — the money rules on the screen (the rules themselves: desktop/test/money133.test.js).
 *   1. an old sale opened and saved with no change: the profit in Reports, the product's price and buying price stay; "সেভ"
 *      is the whole width; "Edited · date · by name" ends without a loose dot; a kept bill sold later leaves the price alone
 *   2. bill 80, the customer gave 100, বাকি, then ফেরত নিন: the khata and the drawer are as before
 *   3. yesterday's payment to a supplier, its note changed today: it stays in yesterday's drawer; deleting a supplier says the amount
 *   4. Close the day (and Reports) after a day that was not closed: the opening cash has it, and a line says so
 *   Bangla / English · 320 and 360 wide · light / dark · with a 48px bar of the phone at the bottom.
 *   node test/b133.js   (SHOTS=1: every picture)
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');
const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-133-'));
const step = (m) => console.log(`\n▶ ${m}`), ok = (m) => console.log(`  ✓ ${m}`), J = JSON.stringify, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bad = []; const is = (what, got, want) => { if (J(got) !== J(want)) { bad.push(what); console.log(`  ✗ ${what}: ${J(got)}, want ${J(want)}`); } };
const DAY = 86400000, BAR = 48;

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'জয়তুন স্টোর', ownerName: 'করিম', plan: 'standard', days: 900, maxDevices: 9 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, J({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'ignore', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka', userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  await ctx.addInitScript(() => { const set = () => { const s = document.documentElement && document.documentElement.style; if (s) { s.setProperty('--safe-area-inset-top', '24px'); s.setProperty('--safe-area-inset-bottom', '48px'); } }; set(); document.addEventListener('DOMContentLoaded', set); });
  const p = await ctx.newPage(), errs = [], asked = []; p.on('pageerror', (e) => errs.push(e.message)); let yes = true;
  p.on('dialog', (d) => { asked.push(d.message()); if (yes) d.accept(); else d.dismiss(); });
  await p.goto('file://' + APP); await p.waitForSelector('.lang-card', { timeout: 60000 }); await p.click('.lang-card[data-pick="bn"]'); await p.click('#langGo');
  const X = await p.evaluate(async (DAY) => {
    const f = window.fl.call, real = Date.now, at = async (ago, n, a) => { Date.now = () => real() - ago; try { return await f(n, a); } finally { Date.now = real; } }, X = {};
    await f('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' }); await f('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: 'জয়তুন স্টোর' });
    await f('local.set', { confirmAfterSave: false, speakAloud: false }); await f('usage.set', { on: false }).catch(() => {});
    X.c = (await f('svc.createCustomer', { name: 'রহিম স্টোর', phone: '01712000001' })).id;
    X.p = (await f('svc.saveProduct', { name: 'সাবান', price: 6000, cost: 5000, unit: 'pcs' })).id;
    X.day2 = new Date(real() - 2 * DAY + 6 * 36e5).toISOString().slice(0, 10);
    await at(2 * DAY, 'svc.closeDay', { counted: 100000 }); // the day before yesterday: 1000 counted; yesterday is not closed
    X.sale = (await at(DAY, 'svc.createSale', { customerId: 'cash-sale', items: [{ name: 'সাবান', productId: X.p, qty: 10, price: 6000 }], paid: 60000, method: 'cash' })).id;
    X.more = (await at(DAY, 'svc.createSale', { customerId: 'cash-sale', amount: 60000, method: 'cash' })).id;
    X.sup = (await f('svc.saveSupplier', { name: 'আকিজ ডিলার', phone: '01812345678' })).id;
    X.buy = (await at(DAY, 'svc.createPurchase', { supplierId: X.sup, items: [{ name: 'বিস্কুট', qty: 100, cost: 1000 }], paid: 0 })).id;
    X.pay = (await at(DAY - 60000, 'svc.paySupplier', { supplierId: X.sup, amount: 50000, method: 'cash' })).id;
    await f('svc.saveProduct', { id: X.p, name: 'সাবান', price: 6500, cost: 5800 });
    X.today = (await f('svc.createSale', { customerId: 'cash-sale', amount: 20000, method: 'cash' })).id;
    return X;
  }, DAY);
  await sleep(2000); await p.goto('file://' + APP); await p.waitForFunction(() => document.querySelector('.pinpad') || document.querySelector('#homeReceive') || /কাউন্টারে কে আছেন/.test(document.body.innerText), null, { timeout: 60000 });
  if (!(await p.$('.pinpad')) && !(await p.$('#homeReceive'))) { await p.getByText('করিম', { exact: true }).first().click(); await p.waitForSelector('.pinpad'); }
  if (await p.$('.pinpad')) for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`);
  await p.waitForSelector('#homeReceive', { timeout: 30000 }); await sleep(1200);

  const call = (n, a) => p.evaluate(([x, y]) => window.fl.call(x, y || {}), [n, a]);
  const today = await p.evaluate(() => new Date(Date.now() + 6 * 36e5).toISOString().slice(0, 10)), yday = new Date(Date.parse(today) - DAY).toISOString().slice(0, 10);
  const net = async (day) => { const d = await call('svc.dayCash', { day }); return d.cashSales + d.bakiCash - d.expensesCash - d.supplierCash - d.otherCash; };
  const profit = async () => (await call('svc.report', { from: 0, to: Date.now() + DAY, lite: true })).totals.profit;
  const prod = async () => { const x = (await call('svc.listProducts', {})).find((y) => y.id === X.p); return [x.price, x.cost]; };
  const due = async (c) => (await call('svc.checkLimit', { customerId: c, add: 0 })).owes;
  const settle = () => p.evaluate(() => new Promise((r) => { const t = Date.now(), go = () => { const a = document.getAnimations().filter((x) => x.playState === 'running' && x.effect && x.effect.getComputedTiming().iterations !== Infinity); if (!a.length || Date.now() - t > 900) requestAnimationFrame(() => requestAnimationFrame(r)); else setTimeout(go, 40); }; setTimeout(go, 80); }));
  const look = async (w, h, lang, theme) => { await p.setViewportSize({ width: w, height: h }); await p.evaluate(async ([l, t]) => { await window.fl.call('local.set', { lang: l, theme: t, textSize: 'm' }); }, [lang, theme]); await sleep(900); };
  const shut = () => p.evaluate(() => { const d = document.querySelector('#dlg'); if (d && d.open) { d._beforeClose = null; d.close(); } });
  const shot = (n) => p.screenshot({ path: path.join(OUT, `b133-${n}.png`) });
  /** in the sheet that is open: what is not whole — cut text, an edge passed, or a button under the phone's bar */
  const whole = (qs) => p.evaluate(([list, bar]) => { const out = []; for (const q of list) for (const e of document.querySelectorAll(q)) {
    if (!e.offsetHeight) continue; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect();
    if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') out.push(`${q} is cut`);
    if (r.left < 0 || r.right > innerWidth + 0.5) out.push(`${q} passes the side`); if (e.tagName === 'BUTTON' && r.bottom > innerHeight - bar) out.push(`${q} is under the phone's bar`);
    if (r.height && getComputedStyle(e).textAlign !== 'x') { const g = document.createRange(); g.selectNodeContents(e); const b = e.closest('button'); if (b) { const t = g.getBoundingClientRect(), k = b.getBoundingClientRect(); if (t.right > k.right - 5 || t.left < k.left + 3 || t.bottom > k.bottom - 4 || t.top < k.top + 4) out.push(`${q}: the text runs to the button's edge`); } }
  } return out; }, [qs, BAR]);
  const openEntry = async (id) => { await shut(); await p.evaluate((i) => window.__fl.entry(i), id); await p.waitForSelector('#dlg[open] .ed2'); await settle(); };

  let first = true;
  for (const [lang, w, h, theme] of [['bn', 360, 800, 'light'], ['en', 320, 640, 'dark'], ['en', 360, 800, 'light'], ['bn', 320, 640, 'dark']]) {
    const tag = `${lang}-${w}-${theme}`, en = lang === 'en'; step(`${lang} · ${w}x${h} · ${theme} · ${BAR}px bar`);
    await look(w, h, lang, theme);

    // 1. an old sale, saved with no change
    const was = [await profit(), await prod(), await net(yday), await net(today)]; is(`${tag}: before the edit`, was.slice(0, 2), [10000, [6500, 5800]]);
    await openEntry(X.sale); await p.click('#edEdit'); await p.waitForSelector('#sellSave'); await settle(); await sleep(300);
    const sv = await p.evaluate(() => { const b = document.querySelector('#sellSave').getBoundingClientRect(), d = document.querySelector('.sell-dock').getBoundingClientRect(); return [Math.round(d.width - b.width), Math.round(innerHeight - b.bottom)]; });
    if (sv[0] > 32 || sv[1] < BAR + 8) { bad.push('save'); console.log(`  ✗ ${tag}: "সেভ" is not the whole width, or under the bar: ${sv}`); }
    if (first || process.env.SHOTS) await shot(`edit-${tag}`);
    await p.click('#sellSave'); await p.waitForSelector('#dlg[open] .ed2 .ed-foot'); await settle();
    X.sale = await p.evaluate((o) => window.fl.call('svc.history', { from: 0, to: Date.now() + 1e8, all: true, tz: -360 }).then((r) => r.rows.find((x) => x.type === 'sale' && x.edited).id), 0);
    is(`${tag}: profit, price, buying price, both drawers after it`, [await profit(), await prod(), await net(yday), await net(today)], was);
    const foot = await p.evaluate(() => { const e = document.querySelector('.ed2 .ed-foot'); return e.firstChild.textContent.trim(); });
    if (/[·•.]$/.test(foot)) { bad.push('dot'); console.log(`  ✗ ${tag}: "${foot}" ends with a loose dot`); } if (en && !/^Edited · .+ · by /.test(foot)) { bad.push('foot'); console.log('  ✗', foot); }
    await p.evaluate(() => { const b = document.querySelector('.ed2'); b.scrollTop = b.scrollHeight; }); await shot(`edited-${tag}`);
    await shut();

    // the kept bill: written at the old price, sold later
    if (first) {
      await p.evaluate((x) => localStorage.setItem('fl.held', JSON.stringify([{ id: 'h1', customer: { id: 'cash-sale' }, items: [{ name: 'সাবান', qty: 1, price: 6000, productId: x }], discount: 0, paid: 0, at: Date.now() }])), X.p);
      await p.evaluate(() => window.__flHeld()); await p.click('[data-resume]'); await p.waitForSelector('#sellCash:not(.off)'); await settle(); await sleep(300); await p.click('#sellCash');
      await p.waitForFunction(() => !window.__flSell.cart().length); const h1 = (await call('svc.homeFeed', {})).rows[0]; is('the kept bill is sold at its own price', h1.amount, 6000); is("…and the product's price stays", await prod(), [6500, 5800]);
      await call('svc.voidEntry', { entryId: h1.id, reason: 'x' }); await shut();
    }

    // 2. the ৳80 bill, ৳100 given, বাকি, then ফেরত নিন
    const d0 = await due(X.c), n0 = await net(today);
    await shut(); await p.evaluate(() => { document.querySelectorAll('#toasts > *, .feel-ov').forEach((e) => e.remove()); }); await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open] #sellCash'); await settle(); await sleep(400);
    { const b = await whole(['#sellCash small', '#sellBaki small', '#sellPart b']); for (const x of b) { bad.push(x); console.log(`  ✗ ${tag}: ${x}`); } await shot(`sell-${tag}`); }
    await shut(); await p.evaluate(() => window.__fl.saleDialog ? 0 : 0);
    await p.evaluate(([c]) => localStorage.setItem('fl.held', JSON.stringify([{ id: 'h2', customer: { id: c, name: 'রহিম স্টোর' }, items: [{ name: 'তেল', qty: 1, price: 8000 }], discount: 0, paid: 10000, method: 'cash', at: Date.now() }])), [X.c]);
    await p.evaluate(() => window.__flHeld()); await p.click('[data-resume]'); await p.waitForSelector('#sellBaki:not(.off)'); await settle(); await sleep(400);
    await p.click('#sellBaki'); await p.waitForFunction(() => !window.__flSell.cart().length); is(`${tag}: ৳20 is with the shop`, [await due(X.c), (await net(today)) - n0], [d0 - 2000, 10000]);
    await p.waitForSelector('#toasts button, .feel-ov button', { timeout: 8000 }); await p.evaluate(() => { const b = [...document.querySelectorAll('#toasts button, .feel-ov button')].pop(); b.click(); });
    await p.waitForFunction(async ([c, v]) => (await window.fl.call('svc.checkLimit', { customerId: c, add: 0 })).owes === v, [X.c, d0], { timeout: 8000 }).catch(() => {});
    await sleep(300); is(`${tag}: after ফেরত নিন the khata and the drawer are as before`, [await due(X.c), await net(today)], [d0, n0]); await shut();

    // 3. yesterday's payment to the supplier: a note, today
    const s0 = [await net(yday), await net(today)];
    await p.click('#nav [data-tab=settings]').catch(() => {}); await p.evaluate(() => { const S = window.__fl.S; S.settingsTab = 'suppliers'; S.settingsOpen = true; }); await p.click('#nav [data-tab=counter]').catch(() => {}); await p.click('#nav [data-tab=settings]').catch(() => {});
    if (!(await p.$('[data-sup]'))) await p.click('[data-st="suppliers"]'); await p.waitForSelector('[data-sup]'); await p.click('[data-sup]'); await p.waitForSelector('.sup-page'); await sleep(700); await settle();
    const rowQ = await p.evaluate((id) => { const e = document.querySelector(`.sup-page [data-ke="${id}"]`); if (e) { e.click(); return 'ok'; } return document.querySelector('#supKh').innerHTML.slice(0, 600); }, X.pay);
    if (rowQ !== 'ok') throw new Error('no row of the payment: ' + rowQ);
    await p.waitForSelector('#seEdit'); await p.click('#seEdit'); await p.waitForSelector('#dlg[open] input[name=note]'); await p.fill('#dlg input[name=note]', 'বিল ' + tag); await settle(); await p.click('#dlg .dlg-foot .primary'); await p.waitForSelector('.sup-page'); await sleep(500);
    X.pay = (await call('svc.getSupplier', { id: X.sup })).ledger.filter((e) => e.type === 'payment' && e.note === 'বিল ' + tag)[0].id;
    is(`${tag}: it stays in yesterday's drawer`, [await net(yday), await net(today)], s0);
    // deleting the supplier says what is owed (and is not done here)
    yes = false; asked.length = 0; await p.click('#editSup'); await p.waitForSelector('#delSup'); await settle(); await p.click('#delSup'); await sleep(400); yes = true;
    if (!asked.length || !asked[0].includes(en ? '৳500' : '৳৫০০')) { bad.push('supplier'); console.log(`  ✗ ${tag}: the question has no amount: ${asked}`); } else if (first || w === 320) ok(asked[0]);
    await shut();

    // 4. Close the day: yesterday was not closed (600 + 600 − 500 = 700); today 200
    await p.click('#nav [data-tab=reports]'); await p.waitForSelector('.rep-drawer'); await settle();
    const want = en ? ['৳1,900', '৳700'] : ['৳১,৯০০', '৳৭০০'];
    const rd = await p.evaluate(() => { const e = document.querySelector('.rep-drawer'); e.scrollIntoView({ block: 'center' }); return [e.querySelector('b').textContent, (e.querySelector('.cd-skip') || {}).textContent || '']; });
    is(`${tag}: Reports`, [rd[0], rd[1].includes(want[1])], [want[0], true]); for (const x of await whole(['.rep-drawer b', '.rep-drawer .cd-skip', '#repCloseDay'])) { bad.push(x); console.log(`  ✗ ${tag}: ${x}`); } await shot(`reports-${tag}`);
    await p.click('#repCloseDay'); await p.waitForSelector('.cd-sheet'); await settle();
    const cd = await p.evaluate(() => [document.querySelector('.cd-calc .cd-l b, .cd-calc .cd-l.open b').textContent, document.querySelector('#cdExp').textContent, (document.querySelector('.cd-sheet .cd-skip') || {}).textContent || '']);
    is(`${tag}: Close the day`, [cd[0], cd[1], cd[2].includes(want[1])], [en ? '৳1,700' : '৳১,৭০০', want[0], true]); for (const x of await whole(['.cd-sheet .cd-skip', '.cd-sheet .dlg-foot button'])) { bad.push(x); console.log(`  ✗ ${tag}: ${x}`); }
    await p.evaluate(() => { document.querySelector('.cd-sheet').scrollTop = 0; }); await shot(`close-${tag}`); if (first || (en && w === 360)) ok(cd[2]);
    await shut();
    if (!first && w === 320 && !en) { // below zero: said, not hidden
      const x = await call('svc.addExpense', { amount: 300000, category: 'Rent', method: 'cash' }); await p.evaluate(() => document.querySelector('#nav [data-tab=counter]').click()); await p.click('#nav [data-tab=reports]'); await p.waitForFunction(() => document.querySelectorAll('.rep-drawer .cd-skip').length === 2, null, { timeout: 8000 }).catch(() => { bad.push('below zero'); console.log('  ✗ below zero is not said'); });
      await p.evaluate(() => document.querySelector('.rep-drawer').scrollIntoView({ block: 'center' })); await shot('below-zero'); void x;
    }
    await p.click('#nav [data-tab=counter]'); first = false; ok('looked at');
  }
  if (errs.length) { bad.push('page errors'); console.log('page errors:', errs.slice(0, 4)); }
  await browser.close(); if (srv.close) srv.close();
  if (bad.length) throw new Error(`FAILED: ${bad.length}`);
  console.log('\nb133 PASSED');
}
main().then(() => process.exit(0), (e) => { console.error(e.message || e); process.exit(1); });
