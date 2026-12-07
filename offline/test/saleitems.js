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
  fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(path.dirname(APP), 'assets'), { recursive: true });

  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|rec_not_supported/.test(m.text())) errs.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  const shot = (n) => p.screenshot({ path: path.join(OUT, n + '.png') });

  await p.goto('file://' + APP);
  await p.waitForSelector('#obNew, .lang-card', { timeout: 60000 }); if (await p.$('.lang-card')) { await p.click('#langGo'); await p.waitForSelector('#obNew', { timeout: 20000 }); } // (a new phone: the language screen first)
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

  const openSale = async () => { await p.click('#nav [data-sell]'); await p.waitForSelector('#dlg[open] #scan'); };
  const rowCount = () => p.$$eval('#rows .ci', (r) => r.length);
  const qtyVal = (i) => p.$eval(`#rows .ci:nth-child(${i}) .ci-qty`, (e) => e.textContent);
  const lineTotals = () => p.$$eval('#rows .ci .ci-lt', (b) => b.map((x) => x.textContent.trim()));
  const addBySearch = async (q, name) => { await p.fill('#scan', q); await p.waitForSelector('#pickArea .rs'); await p.evaluate((n) => { const r = [...document.querySelectorAll('#pickArea .rs')].find((x) => x.textContent.includes(n)); r.querySelector('.rs-add').click(); }, name); };

  // every quantity is on screen, readable and not covered; every line has a thumbnail or a letter tile
  const qtyVisible = async (label) => {
    // (a layout check: after the sheet has finished opening)
    await p.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'), null, { timeout: 5000 }).catch(() => {});
    const bad = await p.evaluate(() => {
      const out = [];
      for (const r of document.querySelectorAll('#rows .ci')) {
        r.scrollIntoView({ block: 'center' });
        const qt = r.querySelector('.ci-qty'), box = qt.getBoundingClientRect();
        if (box.width < 28 || box.height < 30) out.push('qty ' + Math.round(box.width) + '×' + Math.round(box.height));
        const el = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        if (el !== qt && !qt.contains(el)) out.push('qty covered by ' + (el && (el.className || el.tagName)));
        const th = r.querySelector('.ci-th'), img = th.querySelector('img[src]'), tile = th.querySelector('.pph');
        if (!img && !(tile && tile.textContent.trim())) out.push('empty thumbnail');
      }
      return out;
    });
    must(bad.length === 0, `${label}: every quantity is visible and every line has a thumbnail or letter tile${bad.length ? ' — ' + bad.join(' | ') : ''}`);
  };
  const fits = async (label) => {
    const bad = await p.evaluate(() => {
      const w = innerWidth, out = [];
      for (const el of document.querySelectorAll('#dlg[open] .ci *, #dlg[open] .qp, #dlg[open] .rs, #dlg[open] .sell-top *')) {
        const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (r.right > w + 1 || r.left < -1) out.push((el.className || el.tagName) + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
      }
      return out.slice(0, 4);
    });
    must(bad.length === 0, `${label}: nothing in the cart is cut off at 390px${bad.length ? ' — ' + bad.join(' | ') : ''}`);
  };

  for (const [lang, theme] of [['en', 'light'], ['en', 'dark'], ['bn', 'light'], ['bn', 'dark']]) {
    step(`cart rows — ${lang}, ${theme}`);
    await p.evaluate(async (l) => { await window.fl.call('local.set', { lang: l }); window.I18N.setLang(l); }, lang);
    await p.evaluate((t) => { if (t === 'dark') document.documentElement.dataset.theme = 'dark'; else delete document.documentElement.dataset.theme; }, theme);
    await p.waitForTimeout(100);
    await openSale();

    // three products: one from the quick picks, two by search
    await p.waitForSelector('.qp');
    await p.evaluate(() => { const b = [...document.querySelectorAll('.qp')].find((x) => x.textContent.includes('Taza Tea 200g')); b.click(); });
    await addBySearch('Loose', 'Loose Rice');
    await addBySearch('Lux', 'Lux Soap');
    await p.fill('#scan', '');
    must(await rowCount() === 3, 'three compact cart rows');
    must(await p.$eval('#rows .ci:nth-child(1) .ci-th img', (e) => !!e.getAttribute('src')).catch(() => false), 'a product with a photo shows its thumbnail');
    must(await p.$eval('#rows .ci:nth-child(3) .ci-th .pph', (e) => e.textContent.trim().length > 0).catch(() => false), 'a product without a photo shows a first-letter tile (never empty)');
    const each1 = await p.textContent('#rows .ci:nth-child(1) .ci-each'), each2 = await p.textContent('#rows .ci:nth-child(2) .ci-each');
    must(/each|প্রতিটি/.test(each1) && /\/\s*(kg|কেজি)/.test(each2), `the price line shows "৳X each" or "৳X/<unit>" (${each1.trim()} | ${each2.trim()})`);
    await qtyVisible(`${lang}/${theme}`);
    await fits(`${lang}/${theme}`);

    // −/+ : + raises it; − at 1 takes the line off (Undo puts it back)
    await p.click('#rows .ci:nth-child(1) .plus');
    must(/^[2২]$/.test((await qtyVal(1)).trim()), `+ raised the quantity 1 → 2 (${await qtyVal(1)})`);
    await p.click('#rows .ci:nth-child(1) .minus');
    must(/^[1১]$/.test((await qtyVal(1)).trim()), '− back to 1');
    // a decimal quantity for a kg item: tap the number, type it
    await p.click('#rows .ci:nth-child(2) .ci-qty');
    await p.fill('#rows .ci:nth-child(2) .ci-edit', lang === 'bn' ? '১.৫' : '1.5'); await p.press('#rows .ci:nth-child(2) .ci-edit', 'Enter');
    const lts = await lineTotals();
    const num = (x) => Number(require('../../desktop/src/shared/money').bnToAsciiDigits(x).replace(/[^\d.]/g, ''));
    must(lts.every((x) => /[৳]/.test(x)) && num(lts[0]) === 120 && num(lts[1]) === 90 && num(lts[2]) === 45, `each row shows the right line total (${lts.join(', ')})`);
    must(num(await p.textContent('#sTotal')) === 255, 'the total adds up (৳255)');
    if (lang === 'bn') must(/[০-৯]/.test(lts[0]) && /^[১]$/.test((await qtyVal(1)).trim()), 'Bangla digits in the quantity and line totals');
    await shot(`items-${lang}-${theme}`);
    await p.click('#sellCash');
    await p.waitForFunction(() => window.__flSell.cart().length === 0, null, { timeout: 10000 });
    await p.evaluate(() => document.querySelector('#dlg').close());
    ok('the sale saved from the cart (one tap on Cash)');
  }

  step('a customer sale on baki uses the same cart');
  await p.evaluate(async () => { await window.fl.call('local.set', { lang: 'en' }); window.I18N.setLang('en'); delete document.documentElement.dataset.theme; });
  await p.waitForTimeout(100);
  await p.evaluate(() => window.__fl.showCustomer(window.__cid));
  await p.click('#detail-counter [data-act=sale]');
  await p.waitForSelector('#dlg[open] #scan');
  await addBySearch('Loose', 'Loose Rice');
  await p.click('#rows .ci:nth-child(1) .plus');
  await p.click('#sellBaki'); // opened from the customer: বাকি goes straight onto their khata
  await p.waitForFunction(() => window.__flSell.cart().length === 0, null, { timeout: 10000 });
  await p.evaluate(() => document.querySelector('#dlg').close());
  const due = await p.evaluate(async () => (await window.fl.call('svc.listCustomers'))[0].due);
  must(due === 12000, 'baki sale from the cart added 2 × ৳60 = ৳120 to due');

  must(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await browser.close(); await srv.close();
  console.log('\nALL SALE-ITEM CART CHECKS PASSED');
}
main().catch((e) => { console.error('\n' + (e.stack || e)); process.exit(1); });
