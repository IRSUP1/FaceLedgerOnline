#!/usr/bin/env node
/*
 * The redesigned line-item cards in the sale / cash-sale dialog, in Chrome as a phone (390px).
 * Checks, in English and Bangla, light and dark: the quantity number is always visible (typed and with
 * − / +), a thumbnail or first-letter tile always shows, nothing is cut off, several items stack with the
 * right line totals, and the ordinary flow (search, product buttons, totals, discount, save) still works.
 *
 *   node test/saleitems.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-items-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'Karim Store', ownerName: 'Karim', plan: 'basic', days: 200, maxDevices: 5 });

  step('build the page against the stand-in server');
  const cfg = path.join(TMP, 'config.json');
  fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'inherit', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'FaceLedgerOnline.htm');
  fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP);

  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|rec_not_supported/.test(m.text())) errs.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  const shot = (n) => p.screenshot({ path: path.join(OUT, n + '.png') });

  await p.goto('file://' + APP);
  await p.waitForSelector('#obNew', { timeout: 60000 });
  await p.evaluate(async () => {
    await window.fl.call('local.set', { lang: 'en' });
    await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'Test phone' });
    await window.fl.call('auth.setupOwner', { name: 'Karim', pin: '1234', shopName: 'Karim Store' });
    window.__cid = (await window.fl.call('svc.createCustomer', { name: 'Shirin', phone: '' })).id;
    // a product with a photo (a 4px green JPEG), a kg product, and a plain one
    const img = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    await window.fl.call('svc.saveProduct', { name: 'Taza Tea 200g', price: 12000, unit: 'pcs', photo: img });
    await window.fl.call('svc.saveProduct', { name: 'Loose Rice', price: 6000, unit: 'kg' });
    await window.fl.call('svc.saveProduct', { name: 'Lux Soap', price: 4500, unit: 'pcs' });
  });
  await p.waitForSelector('.home', { timeout: 60000 }); // setup logs the owner straight in — no reload needed

  const openSale = async () => { await p.click('#nav [data-sell]'); await p.waitForSelector('#dlg[open] #rows .it'); };
  const rowCount = () => p.$$eval('#rows .it', (r) => r.length);
  const qtyVal = (i) => p.$eval(`#rows .it:nth-child(${i}) .qt`, (e) => e.value);
  const lineTotals = () => p.$$eval('#rows .it .lt', (b) => b.map((x) => x.textContent.trim()));

  // the quantity input is genuinely on screen and wide enough to read — the bug was it hiding behind the unit
  const qtyVisible = async (label) => {
    const bad = await p.evaluate(() => {
      const out = [];
      for (const r of document.querySelectorAll('#rows .it')) {
        r.scrollIntoView({ block: 'center' }); // the sheet scrolls; bring this card into view before checking
        const qt = r.querySelector('.qt'), box = qt.getBoundingClientRect();
        if (box.width < 40 || box.height < 24) out.push('qty box ' + Math.round(box.width) + '×' + Math.round(box.height));
        // the number must not be covered by something OUTSIDE its own card (the old bug: hidden behind the unit)
        const el = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        if (el !== qt && !r.contains(el)) out.push('qty covered by ' + (el && (el.className || el.tagName)));
        const th = r.querySelector('.it-th'), img = th.querySelector('img[src]'), tile = th.querySelector('.pph');
        if (!img && !(tile && tile.textContent.trim())) out.push('empty thumbnail');
      }
      return out;
    });
    must(bad.length === 0, `${label}: every quantity number is visible and every line has a thumbnail or letter tile${bad.length ? ' — ' + bad.join(' | ') : ''}`);
  };
  const fits = async (label) => {
    const bad = await p.evaluate(() => {
      const w = innerWidth, out = [];
      for (const el of document.querySelectorAll('#dlg[open] .it *, #dlg[open] .qsp, #dlg[open] .psug-row')) {
        const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (r.right > w + 1 || r.left < -1) out.push((el.className || el.tagName) + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
      }
      return out.slice(0, 4);
    });
    must(bad.length === 0, `${label}: nothing in a card is cut off at 390px${bad.length ? ' — ' + bad.join(' | ') : ''}`);
  };

  for (const [lang, theme] of [['en', 'light'], ['en', 'dark'], ['bn', 'light'], ['bn', 'dark']]) {
    step(`line-item cards — ${lang}, ${theme}`);
    await p.evaluate(async (l) => { await window.fl.call('local.set', { lang: l }); window.I18N.setLang(l); }, lang);
    await p.evaluate((t) => { if (t === 'dark') document.documentElement.dataset.theme = 'dark'; else delete document.documentElement.dataset.theme; }, theme);
    await p.waitForTimeout(100);
    await openSale();

    // add three products: one by its button, two by search — several cards stacked
    await p.click('#dlg #qsToggle');
    await p.waitForSelector('.qsgrid .qsp');
    await p.evaluate(() => { const b = [...document.querySelectorAll('.qsgrid .qsp')].find((x) => x.textContent.includes('Taza Tea 200g')); if (b) b.click(); });
    const pickSug = (txt) => p.evaluate((t) => { const r = [...document.querySelectorAll('#scanSug .psug-row')].find((x) => x.textContent.includes(t)); if (r) r.click(); }, txt);
    await p.fill('#scan', 'Loose'); await p.waitForSelector('#scanSug .psug-row'); await pickSug('Loose Rice');
    await p.fill('#scan', 'Lux'); await p.waitForSelector('#scanSug .psug-row'); await pickSug('Lux Soap');
    must(await rowCount() === 3, 'three item cards stacked');

    // the tea product has a photo -> its card shows the image; the others a letter tile
    must(await p.$eval('#rows .it:nth-child(1) .it-th img', (e) => !!e.getAttribute('src')).catch(() => false), 'a product with a photo shows its thumbnail in the card');
    must(await p.$eval('#rows .it:nth-child(3) .it-th .pph', (e) => e.textContent.trim().length > 0).catch(() => false), 'a product without a photo shows a first-letter tile (never empty)');

    // the qty labels carry the friendly unit name, localized
    const lab1 = await p.textContent('#rows .it:nth-child(1) .it-lab');
    const lab2 = await p.textContent('#rows .it:nth-child(2) .it-lab');
    must(/piece|পিস/.test(lab1) && /kg|কেজি/.test(lab2), `the quantity label shows "Qty · <unit>" (${lab1.trim()}, ${lab2.trim()})`);

    await qtyVisible(`${lang}/${theme}`);
    await fits(`${lang}/${theme}`);

    // the stepper: + raises the quantity (shown), − never goes below 1
    await p.click('#rows .it:nth-child(1) .plus');
    await p.waitForTimeout(50);
    const q1 = await qtyVal(1);
    must(/^[2২]$/.test(q1.trim()), `+ raised the quantity 1 → 2 and it is shown (${q1})`);
    for (let i = 0; i < 4; i++) await p.click('#rows .it:nth-child(1) .minus');
    must(/^[1১]$/.test((await qtyVal(1)).trim()), '− stops at 1, never below');

    // tapping the number lets you type a decimal quantity for a kg item
    await p.click('#rows .it:nth-child(2) .qt');
    await p.fill('#rows .it:nth-child(2) .qt', '1.5');
    await p.waitForTimeout(50);

    // line totals are right and shown with ৳ on each card: tea 1×120, rice 1.5×60=90, soap 1×45
    const lts = await lineTotals();
    const num = (s) => Number(require('../../desktop/src/shared/money').bnToAsciiDigits(s).replace(/[^\d.]/g, ''));
    must(lts.every((x) => /[৳]/.test(x)) && num(lts[0]) === 120 && num(lts[1]) === 90 && num(lts[2]) === 45, `each card shows the right line total (${lts.join(', ')})`);
    const tot = await p.textContent('#sTotal');
    must(num(tot) === 255, `items total adds up across the cards (${tot.trim()})`);

    if (lang === 'bn') must(/[০-৯]/.test(lts[0]) && /^[১]$/.test((await qtyVal(1)).trim()), 'Bangla mode shows Bangla digits in the quantity (stepper) and line totals');

    await shot(`items-${lang}-${theme}`);
    // save works end to end
    await p.click('#dlg button[type=submit]');
    await p.waitForFunction(() => !document.querySelector('#dlg[open]'), null, { timeout: 10000 });
    ok('the sale saved from the new cards');
  }

  // a real customer sale (baki) uses the same cards and still adds to due
  step('a customer sale on baki uses the same cards');
  await p.evaluate(async () => { await window.fl.call('local.set', { lang: 'en' }); window.I18N.setLang('en'); delete document.documentElement.dataset.theme; });
  await p.waitForTimeout(100);
  await p.evaluate(() => window.__fl.showCustomer(window.__cid));
  await p.click('#detail-customers [data-act=sale]');
  await p.waitForSelector('#dlg[open] #rows .it .stepper');
  await p.fill('#rows .nm', 'Loose Rice'); await p.dispatchEvent('#rows .nm', 'change');
  await p.click('#rows .it:nth-child(1) .plus');
  await p.fill('#dlg input[name=paid]', '0');
  await p.click('#dlg button[type=submit]');
  await p.waitForFunction(() => !document.querySelector('#dlg[open]'), null, { timeout: 10000 });
  const due = await p.evaluate(async () => (await window.fl.call('svc.listCustomers'))[0].due);
  must(due === 12000, 'baki sale from the cards added 2 × ৳60 = ৳120 to due');

  must(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await browser.close(); await srv.close();
  console.log('\nALL SALE-ITEM CARD CHECKS PASSED');
}
main().catch((e) => { console.error('\n' + (e.stack || e)); process.exit(1); });
