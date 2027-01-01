#!/usr/bin/env node
/*
 * The 1.9.0 reorganisation in Chrome as a phone (390px): the Home | Khata | Sell | Reports | More bar,
 * the Home today-summary + entries + collapsible camera, the Sell Cash/Baki toggle (a partly-paid baki
 * sale leaves the right remaining baki), the Khata credit screen, the reorganised Reports, and More → Customers.
 *
 *   node test/homekhata.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-hk-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'Karim Store', ownerName: 'Karim', plan: 'basic', days: 200, maxDevices: 5 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'inherit', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(path.dirname(APP), 'assets'), { recursive: true });

  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ['camera'],
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|rec_not_supported/.test(m.text())) errs.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  const shot = (n) => p.screenshot({ path: path.join(OUT, n + '.png') });
  const home = () => p.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && v.querySelector('.home'); }, null, { timeout: 30000 });
  const fits = async (label, sel) => {
    const bad = await p.evaluate((s) => { const out = []; for (const el of document.querySelectorAll(s)) { const r = el.getBoundingClientRect(); if (r.width && r.height && (r.right > innerWidth + 1 || r.left < -1) && !el.closest('.kh-sort, .fd-chips, #hvRange, #hvTypes') /* b111: a chip row that does not fit scrolls sideways */) out.push(el.className || el.tagName); } return out.slice(0, 4); }, sel);
    must(bad.length === 0, `${label}: nothing cut off at 390px${bad.length ? ' — ' + bad.join(', ') : ''}`);
  };

  await p.goto('file://' + APP);
  await p.waitForSelector('#obNew, .lang-card', { timeout: 60000 }); if (await p.$('.lang-card')) { await p.click('#langGo'); await p.waitForSelector('#obNew', { timeout: 20000 }); } // (a new phone: the language screen first)
  await p.evaluate(async () => {
    await window.fl.call('local.set', { lang: 'en' });
    await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await window.fl.call('auth.setupOwner', { name: 'Karim', pin: '1234', shopName: 'Karim Store' });
    window.__a = (await window.fl.call('svc.createCustomer', { name: 'Shirin Akter', phone: '01822000002' })).id;
    await window.fl.call('svc.saveProduct', { name: 'Rice 1kg', price: 6000, unit: 'kg' });
    await window.fl.call('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'Rice 1kg', qty: 2, price: 6000 }], paid: 12000, method: 'cash' });
  });
  await home();
  await p.evaluate(async () => { try { await window.fl.call('local.set', { confirmAfterSave: false }); window.__fl.S.app.local.confirmAfterSave = false; } catch (e) { /* older build */ } }); // (b069: this test checks the toast; test/b069-p2.js covers the card)
  await p.waitForTimeout(400);

  step('the five-slot navigation with a raised Sell button');
  const nav = await p.$$eval('#nav button', (bs) => bs.map((b) => (b.dataset.tab || (b.classList.contains('sellfab') ? 'sell' : '?')) + ':' + b.querySelector('.nl').textContent.trim()));
  must(nav.join(' | ') === 'counter:Home | khata:Khata | sell:Sell | reports:Reports | settings:More', 'Home | Khata | Sell | Reports | More: ' + nav.join(' | '));
  must(await p.$('#nav .sellfab[data-sell]'), 'the centre Sell is a button, not a tab');

  step('Home: today summary with Cash / Baki pills, the two big buttons, entries, collapsed camera');
  must(/120/.test(await p.textContent('.ts-hero')) && /Today’s sales · 1/.test(await p.textContent('.ts-hero')), 'Today’s sales · 1 (b081: on one line)');
  const tiles = await p.$$eval('.ts-pill', (ts) => ts.map((t) => t.textContent.trim()));
  must(tiles.join() === 'Cash ৳120,Baki ৳0,Received ৳0', 'pills: ' + tiles.join(' | '));
  must(!!(await p.$('#nav .sellfab')) && !!(await p.$('#homeReceive')) && !!(await p.$('#nav .sellfab[data-sell]')), 'the two big buttons (Write a sale, Receive baki) and the centre + still');
  must((await p.$$eval('#todayTx .txr', (r) => r.length)) === 1 && !!(await p.$('#todayTx .txr-amt.k-cash')), 'Today’s entries shows the cash sale, in green');
  must(await p.$eval('#camDrawer', (e) => !e.classList.contains('on')) && /Add a camera|Camera is off/.test(await p.textContent('#cdTitle')), 'no camera yet: "Add a camera", drawer closed');
  await fits('Home', '.home *');
  await shot('hk-01-home');

  step('the camera drawer turns on from the switch and the choice is remembered');
  await p.evaluate(async () => { const L = await window.fl.call('local.set', { cameras: [{ id: 'c1', name: 'Phone', kind: 'webcam', deviceId: '', facing: 'environment', enabled: true }] }); window.__fl.S.app.local = L; window.dispatchEvent(new Event('resize')); });
  await p.click('#nav [data-tab=khata]'); await p.waitForTimeout(300); await p.click('#nav [data-tab=counter]'); await p.waitForTimeout(400); // (b064: with no camera the button opens camera setup)
  await p.click('#cdSwitch');
  await p.waitForFunction(() => { const e = document.querySelector('#camDrawer'); return e && e.classList.contains('on'); }, null, { timeout: 8000 });
  must(await p.evaluate(() => localStorage.getItem('fl.homeCam') === 'on'), 'turning it on is saved per device');
  must(/Camera on/.test(await p.textContent('#cdTitle')) && await p.$eval('#cdSwitch', (e) => e.getAttribute('aria-checked') === 'true' && e.classList.contains('on')), 'the row shows "Camera on" and its switch is on (b081)');
  await p.click('#cdSwitch'); // (b081: the switch turns it off)
  await p.waitForFunction(() => !document.querySelector('#camDrawer').classList.contains('on'));
  must(await p.evaluate(() => localStorage.getItem('fl.homeCam') === 'off'), 'and turning it off again is saved');

  step('Sell: one bill, then ক্যাশ or বাকি; a partly-paid baki sale leaves the right remaining baki');
  await p.click('#nav [data-sell]');
  await p.waitForSelector('#dlg[open] .sell2'); await p.waitForTimeout(300);
  if (await p.evaluate(() => document.querySelector('#dlg form').classList.contains('amt-mode'))) await p.click('[data-smode="items"]');
  must(!!(await p.$('#sellCustBtn.ckp-add')) && !(await p.$('#sellCustX')) && !!(await p.$('#sellCash')) && !!(await p.$('#sellBaki')), 'no customer shown; the dock has Cash and Baki');
  await fits('Sell', '#dlg .sell-modes *, #dlg .sell-top *, #dlg .d2-go *');
  await p.fill('#scan', 'Rice'); await p.waitForSelector('.rs .rs-add');
  for (let i = 0; i < 3; i++) await p.click('.rs .rs-add');
  await p.fill('#scan', '');
  await p.waitForFunction(() => /180/.test(document.querySelector('#sTotal').textContent));
  await p.click('[data-xp="paid"]'); await p.fill('#dlg input[name=paid]', '50');
  await p.waitForFunction(() => /130/.test(document.querySelector('#sDue').textContent));
  must(await p.$eval('#sDue', (e) => e.classList.contains('plus')) && (await p.textContent('#sDueL')) === 'Remaining baki', '"Remaining baki" ৳130 shown in red');
  await shot('hk-02-sell-baki');
  await p.click('#sellBaki');
  await p.waitForSelector('.who-wrap .who-card');
  must((await p.textContent('#whoH')) === 'Whose baki?' && /Baki without a name/.test(await p.textContent('.who-qcard')), '"Whose baki?" with pictures, and "Baki without a name"');
  await p.fill('#whoQ', 'Shirin'); await p.waitForTimeout(200);
  await p.click('.who-card[data-wid]');
  await p.waitForFunction(async () => true);
  await p.waitForFunction(() => [...document.querySelectorAll('.toast.undo, .feel-ov.sale')].some((x) => /Shirin/.test(x.textContent)), null, { timeout: 10000 });
  must((await p.evaluate(async () => (await window.fl.call('svc.listCustomers')).find((c) => c.name === 'Shirin Akter').due)) === 13000, 'the baki sale added ৳130 to Shirin’s account');
  await p.evaluate(() => document.querySelector('#dlg').close());

  step('Khata: total baki, the owing customer, Receive, and dues by age');
  await p.click('#nav [data-tab=khata]');
  await p.waitForSelector('.khata');
  await p.waitForFunction(() => /130/.test((document.querySelector('.kh-hero') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {}); // (b114: the header fills in a moment after the screen)
  must(/130/.test(await p.textContent('.kh-hero')) && /1 of \d+ customers? owe/.test((await p.textContent('.kh-hero')).replace(/\s+/g, ' ')), 'Total owed ৳130 · 1 of … customers owe (b136)');
  must((await p.$$eval('.kp-row', (c) => c.length)) === 1 && /Shirin Akter/.test(await p.textContent('.kp-row')) && /Paid Today/i.test(await p.textContent('.kp-row')), 'the owing customer row: name, (b090) "Paid Today" (৳50 paid at the sale), due');
  must(/Within 30 days/.test(await p.textContent('.kh-aging')) && /130/.test(await p.textContent('.kh-aging')), 'How long without a payment (b136): ৳130 within 30 days');
  await fits('Khata', '.khata .kh-hero *, .khata .kh-search *, .kh-sort *, .kp-row *');
  await shot('hk-03-khata');
  // receive a payment: tap the row → the customer's page → Receive
  await p.click('.kp-row .kp-l1 > b'); await p.waitForSelector('.kpg [data-act="pay"]'); // (b090: the khata page) await p.waitForTimeout(300);
  await p.evaluate(() => { const b = document.querySelector('.kpg [data-act="pay"]'); if (b) b.click(); });
  await p.waitForSelector('#dlg[open] input[name=amount]');
  await p.click('#dlg .p2-quick button:first-child'); // (b067: the amount starts empty — "Full ৳…" fills it)
  await p.click('#dlg button[type=submit]');
  await p.waitForFunction(() => !document.querySelector('#dlg[open]'), null, { timeout: 10000 });
  must((await p.evaluate(async () => (await window.fl.call('svc.listCustomers')).find((c) => c.name === 'Shirin Akter').due)) === 0, 'Receive cleared the baki');

  step('Reports: period chips, sales hero + split, tiles, Khata note, More details');
  await p.click('#nav [data-tab=reports]');
  await p.waitForSelector('.rep-sales');
  const chips = await p.$$eval('.rep-periods button', (b) => b.map((x) => x.textContent.trim()));
  must(chips.join() === 'Today,Yesterday,7 days,Month', 'period bar (b136): Today / Yesterday / 7 days / Month');
  must(!!(await p.$('.rep-sales .rep-split')) && /Cash/.test(await p.textContent('.rep-halves')) && /Baki given/.test(await p.textContent('.rep-halves')), 'sales hero with a cash/credit split bar');
  const cards = await p.$$eval('.rep-tiles .rt span', (s) => s.map((x) => x.textContent));
  must(cards.join() === 'Baki received,Total owed now' && /Customers/.test(await p.textContent('.rep-links')), 'tiles: ' + cards.join(', ') + '; customers further down');
  must(!!(await p.$('#goKhata')) && /Khata/.test(await p.textContent('#goKhata')) && /All transactions/.test(await p.textContent('#goHist')), 'note cards link to Khata and to All transactions (History)');
  const more = await p.$('details.rep-more');
  must(more && !(await p.$eval('details.rep-more', (e) => e.open)), 'a "More details" section, collapsed by default');
  await p.click('details.rep-more summary');
  must(await p.$eval('details.rep-more', (e) => e.open) && /Cash book/.test(await p.textContent('.rep-more')), 'it opens to reveal the cash book etc.');
  must(!(await p.$('.debtors')) && !(await p.$('.rep-grid .debt-row')), 'the who-owes lists are no longer duplicated in Reports');
  await fits('Reports', '.rep-sales *, .rep-tiles *, .rep-links *, .rep-more > summary');
  await shot('hk-04-reports');
  await p.click('#goKhata');
  await p.waitForSelector('.khata');
  ok('the Khata note jumps to the Khata tab');

  step('More holds the setup sections (b064: customers live only in Khata)');
  await p.click('#nav [data-tab=settings]');
  await p.waitForSelector('.snav [data-st=shop]');
  const sset = await p.$$eval('.snav [data-st]', (b) => b.map((x) => x.dataset.st));
  must(!sset.includes('customers') && ['products', 'staff', 'sms', 'backup', 'shop'].every((x) => sset.includes(x)), 'More lists the setup sections, no Customers row: ' + sset.join(', '));
  await p.click('#nav [data-tab=khata]');
  await p.waitForFunction(() => { const v = document.querySelector('#v-khata'); return v && !v.classList.contains('hidden'); }, null, { timeout: 8000 });
  await p.waitForTimeout(200); // (b090: the page list shows everyone)
  must(/Shirin Akter/.test(await p.textContent('#khList')), 'Khata is the one customer list (b090: every page, those with no baki too)');

  must(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await browser.close(); await srv.close();
  console.log('\nALL HOME / KHATA / REPORTS CHECKS PASSED');
}
main().catch((e) => { console.error('\n' + (e.stack || e)); process.exit(1); });
