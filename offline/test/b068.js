#!/usr/bin/env node
/*
 * b068 — two fixes to the receive-payment sheet (360×800, Bangla):
 *  - svc.clearPromise is called only for a customer with an active promise whose due the payment clears:
 *    a full payment with no promise writes no promise record; with a promise, the promise is cleared (one record)
 *  - the save button says "কত দিলেন লিখুন" (disabled) until an amount above 0 is typed; then "৳৫০০ আদায় সেভ করুন"
 *   node test/b068.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-68-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };
const DAY = 86400000;

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'মায়ের দোয়া স্টোর', ownerName: 'করিম', plan: 'basic', days: 200, maxDevices: 5 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'inherit', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(path.dirname(APP), 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka',
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  await ctx.addInitScript(() => { try { localStorage.setItem('fl.tourForce', '1'); } catch (e) {} });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|rec_not_supported|play\(\)|NotAllowedError|NotSupportedError/.test(m.text())) errs.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  const toTab = async (x) => { await p.evaluate((tb) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === tb).click(); }, x); await p.waitForTimeout(650); };
  const home = () => p.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && document.querySelector('#homeReceive'); }, null, { timeout: 30000 });
  const openSell = async () => {
    await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
    await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open] .sell2'); await p.waitForTimeout(450);
    if (await p.evaluate(() => document.querySelector('#dlg form').classList.contains('amt-mode'))) { await p.click('[data-smode="items"]'); await p.waitForTimeout(200); }
  };

  await p.goto('file://' + APP);
  await p.waitForSelector('.lang-card', { timeout: 60000 });
  await p.click('.lang-card[data-pick="bn"]'); await p.click('#langGo');
  await p.evaluate(async () => {
    await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await window.fl.call('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: '' });
  });
  await home();




  await p.waitForSelector('#tour .tour-card', { timeout: 8000 }).catch(() => {}); if (await p.$('#tourSkip')) { await p.click('#tourSkip'); await p.waitForTimeout(300); }
  await p.setViewportSize({ width: 360, height: 800 });

  const ids = await p.evaluate(async () => {
    const mk = async (name, phone, due) => { const id = (await window.fl.call('svc.createCustomer', { name, phone })).id; await window.fl.call('svc.createSale', { customerId: id, items: [{ name: 'চাল', qty: 1, price: due }], paid: 0 }); return id; };
    const r = { rahima: await mk('রহিমা বেগম', '01711000001', 120000), jamal: await mk('জামাল উদ্দিন', '01711000002', 30000) };
    await window.fl.call('svc.setPromise', { id: r.rahima, at: Date.now() + 3 * 86400000, amount: 120000, note: '' });
    return r;
  });
  await p.reload(); await p.waitForSelector('.pinpad, #homeReceive', { timeout: 30000 });
  if (await p.$('.pinpad')) { for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`); }
  await home(); await p.waitForTimeout(400);
  // record every clearPromise the app sends
  await p.evaluate(() => { const real = window.fl.call.bind(window.fl); window.__clears = []; window.fl.call = (n, a) => { if (n === 'svc.clearPromise') window.__clears.push(a); return real(n, a); }; });
  const promiseRows = () => p.evaluate(async () => (await window.fl.call('svc.auditLog', { limit: 1000 })).filter((a) => /^promise\./.test(a.action)).map((a) => a.action + ':' + a.target_id));
  const cust = (id) => p.evaluate(async (i) => (await window.fl.call('svc.getCustomer', { id: i })), id);
  const openPay = async (name) => {
    await p.click('#homeReceive'); await p.waitForSelector('#dlg[open] .who-card');
    await p.evaluate((n) => [...document.querySelectorAll('#dlg .who-card')].find((b) => b.textContent.includes(n)).click(), name);
    await p.waitForSelector('#dlg[open] #payAmt'); await p.waitForTimeout(250);
  };
  const btn = () => p.evaluate(() => { const b = document.querySelector('#paySave'); return { t: b.textContent, dis: b.disabled, aria: b.getAttribute('aria-disabled') }; });

  step('the save button asks for the amount until one is typed');
  await openPay('জামাল');
  let B = await btn();
  must(B.t === 'কত দিলেন লিখুন' && B.dis && B.aria === 'true', `opens with "${B.t}" on a disabled button`);
  const html = await p.evaluate(() => document.querySelector('#paySave').outerHTML);
  await p.type('#payAmt', '0'); B = await btn(); must(B.t === 'কত দিলেন লিখুন' && B.dis, '"0" → still "কত দিলেন লিখুন", disabled');
  await p.fill('#payAmt', ''); await p.type('#payAmt', '500'); B = await btn();
  must(B.t === '৳৫০০ আদায় সেভ করুন' && !B.dis && B.aria === 'false', `"500" → "${B.t}", enabled`);
  await p.fill('#payAmt', ''); await p.dispatchEvent('#payAmt', 'input'); B = await btn(); must(B.t === 'কত দিলেন লিখুন' && B.dis, 'cleared again → back to "কত দিলেন লিখুন", disabled');

  step('a full payment with no promise: no clearPromise, no promise record');
  const before = await promiseRows();
  await p.click('#dlg .p2-quick button:first-child'); await p.click('#paySave');
  await p.waitForFunction(() => !document.querySelector('#dlg').open, null, { timeout: 5000 }); await p.waitForTimeout(400);
  let J = await cust(ids.jamal); const after1 = await promiseRows(), cl1 = await p.evaluate(() => window.__clears.slice());
  must(J.due === 0 && !J.customer.promise_at && cl1.length === 0 && after1.length === before.length, `জামাল paid ৳৩০০ in full: due ৳০, clearPromise calls ${cl1.length}, promise records ${before.length} → ${after1.length}`);

  step('a full payment with a promise: the promise is cleared');
  await openPay('রহিমা');
  await p.click('#dlg .p2-quick button:first-child'); await p.click('#paySave');
  await p.waitForFunction(() => !document.querySelector('#dlg').open, null, { timeout: 5000 }); await p.waitForTimeout(400);
  const R = await cust(ids.rahima), after2 = await promiseRows();
  const kept = after2.filter((x) => x === 'promise.kept:' + ids.rahima).length;
  must(R.due === 0 && !R.customer.promise_at && kept === 1 && after2.length === after1.length + 1, `রহিমা paid ৳১,২০০ in full: promise cleared, one "promise.kept" record (${after2.length - after1.length} new)`);

  step('English');
  await p.evaluate(async () => { await window.fl.call('local.set', { lang: 'en' }); }); await p.waitForTimeout(800);
  await p.reload(); await p.waitForSelector('.pinpad, #homeReceive', { timeout: 30000 });
  if (await p.$('.pinpad')) { for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`); }
  await home(); await p.waitForTimeout(400);
  await p.evaluate(async (id) => { await window.fl.call('svc.createSale', { customerId: id, items: [{ name: 'ডাল', qty: 1, price: 20000 }], paid: 0 }); }, ids.jamal);
  await openPay('জামাল'); B = await btn(); must(B.t === 'Enter amount received' && B.dis, `English: "${B.t}" (disabled)`);
  await p.type('#payAmt', '50'); B = await btn(); must(B.t === 'Save ৳50 received' && !B.dis, `→ "${B.t}"`);
  await p.click('#dlg .pf-cancel'); await p.waitForTimeout(300);
  must(/>কত দিলেন লিখুন</.test(html), 'the text is in the sheet\'s first HTML, not only set by typing');
  must(!errs.length, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''));
  await browser.close(); srv.close && srv.close();
  console.log('\nb068: all passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
