#!/usr/bin/env node
/* b040: adding products — chooser, type name + price, pick common products, scan many, add while selling. */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');
const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-ap-'));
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
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ['camera'],
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|rec_not_supported/.test(m.text())) errs.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  const shot = (n) => p.screenshot({ path: path.join(OUT, n + '.png') });
  const fl = (n, a) => p.evaluate(([x, y]) => window.fl.call(x, y), [n, a]);
  const dlgOpen = () => p.waitForFunction(() => { const d = document.querySelector('#dlg'); return d && d.open && !d.classList.contains('closing'); }, null, { timeout: 8000 });
  const dlgClosed = () => p.waitForFunction(() => !document.querySelector('#dlg').open, null, { timeout: 8000 });
  const toProducts = async () => { await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((x) => x.dataset.tab === 'settings').click(); }); await p.waitForSelector('#v-settings [data-st]'); await p.click('#v-settings [data-st="products"]'); await p.waitForSelector('#addProd'); await p.waitForTimeout(300); };
  await p.goto('file://' + APP);
  await p.waitForSelector('#obNew, .lang-card', { timeout: 60000 }); if (await p.$('.lang-card')) { await p.click('#langGo'); await p.waitForSelector('#obNew', { timeout: 20000 }); } // (a new phone: the language screen first)
  await p.evaluate(async () => {
    localStorage.setItem('fl.camWhy', '1');
    await window.fl.call('local.set', { lang: 'en' });
    await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await window.fl.call('auth.setupOwner', { name: 'Karim', pin: '1234', shopName: 'Karim Store' });
  });
  await p.waitForFunction(() => document.querySelector('#v-counter .home'), null, { timeout: 30000 });
  await p.waitForTimeout(800);

  step('A new shop with no products: "Add your products in 2 minutes" is one of the setting-up steps (the one small card on Home)');
  await p.waitForSelector('#setupGo', { timeout: 6000 });
  await p.click('#setupGo'); await dlgOpen();
  must(/Add your products in 2 minutes/.test(await p.textContent('#dlg')), 'step shown');
  await shot('ap-01-home-tip');

  step('Pick common products: search, chips, prices from the shared catalog, tick 10, add (under a minute)');
  // other shops confirmed the price of two starter items (the mock server plays the shared catalog)
  srv.catalog.set('8901', new Map([['x1', { name_en: 'Teer Soybean Oil', size: '1 L', mrp: 19000 }], ['x2', { name_en: 'Teer Soybean Oil', size: '1 L', mrp: 19000 }], ['x3', { name_en: 'Teer Soybean Oil', size: '1 L', mrp: 18500 }]]));
  srv.catalog.set('8902', new Map([['x1', { name_en: 'Lux Soap', size: '100 g', mrp: 6500 }]]));
  const t0 = Date.now();
  await p.click('#dlg [data-task="products"]'); await dlgOpen();
  await p.waitForFunction(() => document.querySelectorAll('#spList .sp-row').length > 250, null, { timeout: 8000 });
  ok('starter list: ' + await p.$$eval('#spList .sp-row', (r) => r.length) + ' products, bundled');
  await p.waitForFunction(() => [...document.querySelectorAll('#spList .sp-usual')].length >= 2, null, { timeout: 8000 });
  const usual = await p.evaluate(() => { const r = [...document.querySelectorAll('#spList .sp-row')].find((x) => /Teer Soybean Oil 1 L/.test(x.textContent)); return { price: r.querySelector('.spp').value, label: r.querySelector('.sp-usual').textContent }; });
  must(usual.price === '190' && /usual price/.test(usual.label), 'Teer Soybean Oil 1 L: usual price ৳190 (most shops), labelled');
  must(await p.evaluate(() => [...document.querySelectorAll('#spList .sp-row')].filter((r) => r.querySelector('.spp') && r.querySelector('.spp').value).length) === 2, 'no other prices invented');
  await shot('ap-02-starter');
  await p.fill('#spQ', 'teer'); await p.waitForTimeout(150);
  await p.click('#spList .sp-row:has-text("Teer Soybean Oil 1 L") input[type=checkbox]');
  await p.click('#spList .sp-row:has-text("Teer Atta 1 kg") .sp-nm');
  await p.fill('#spList .sp-row:has-text("Teer Atta 1 kg") .spp', '65');
  await p.fill('#spQ', 'chal'); await p.waitForTimeout(150);
  must(await p.$('#spList .sp-row:has-text("Miniket Rice")'), 'Banglish "chal" finds চাল');
  await p.fill('#spList .sp-row:has-text("Miniket Rice") .spp', '72');
  await p.fill('#spQ', '');
  await p.click('#spChips [data-c=toilet]'); await p.waitForTimeout(150);
  await p.click('#spList .sp-row:has-text("Lux Soap 100 g") input[type=checkbox]');
  for (const [n, v] of [['Lifebuoy Soap 100 g', '55'], ['Pepsodent Toothpaste 100 g', '95'], ['Sunsilk Shampoo 180 ml', '230']]) await p.fill(`#spList .sp-row:has-text("${n}") .spp`, v);
  await p.click('#spChips [data-c=drink]'); await p.waitForTimeout(150);
  for (const [n, v] of [['Coca-Cola 250 ml', '30'], ['Mojo 250 ml', '25']]) await p.fill(`#spList .sp-row:has-text("${n}") .spp`, v);
  await p.click('#spChips [data-c=all]'); await p.waitForTimeout(150);
  await p.click('#spList .sp-row:has-text("Radhuni Turmeric Powder 100 g") input[type=checkbox]');
  const btn = await p.textContent('#spAdd'); const ticked = await p.evaluate(() => [...document.querySelectorAll('#spList .sp-row.on .sp-nm b')].map((b) => b.textContent));
  must(btn.includes('Add 10 products'), 'sticky button: ' + btn + ' / visible ticked: ' + ticked.join(', '));
  await p.click('#spAdd'); await p.waitForTimeout(300);
  must(/Type the price of 1 ticked/.test(await p.textContent('#spErr')) && await p.$('#spList .sp-row.miss'), 'a ticked product without a price is marked, nothing invented');
  await p.fill('#spList .sp-row.miss .spp', '40');
  await p.click('#spAdd'); await dlgClosed();
  const secs = (Date.now() - t0) / 1000;
  const prods = await fl('svc.listProducts');
  must(prods.length === 10, '10 products added');
  must(secs < 60, `took ${secs.toFixed(1)} s (under a minute)`);
  const oil = prods.find((x) => x.name_en === 'Teer Soybean Oil 1 L'), rice = prods.find((x) => x.name_en === 'Miniket Rice');
  must(oil && oil.price === 19000 && oil.name_bn === 'তীর সয়াবিন তেল ১ লিটার' && oil.category === 'Oil & ghee', 'both names, price and category saved');
  must(rice && rice.loose === 1 && rice.unit === 'kg', 'rice is sold loose, priced per kg');
  await p.click('#setupGo', { timeout: 2000 }).then(() => p.click('#dlg [data-task="products"]', { timeout: 2000 })).catch(() => {});
  await p.waitForTimeout(300);
  if (!(await p.$('#dlg[open] #spList'))) { await toProducts(); await p.click('#addProd'); await dlgOpen(); await p.click('[data-way=pick]'); await dlgOpen(); }
  await p.waitForSelector('#spList .sp-row');
  await p.fill('#spQ', 'teer soybean oil 1');
  must(/Added ✓/.test(await p.textContent('#spList .sp-row:has-text("Teer Soybean Oil 1 L")')), 'products the shop has show "Added ✓"');
  await p.evaluate(() => document.querySelector('#dlg').close());

  await ctx.setOffline(true); // airplane mode from here on
  step('Products → + Add product: the chooser (three ways), the last one used marked');
  await toProducts(); await p.click('#addProd'); await dlgOpen();
  const cards = await p.$$eval('#dlg .ach', (c) => c.map((x) => x.dataset.way + (x.classList.contains('last') ? '*' : '')));
  must(cards.join() === 'scan,type,pick*,many', 'cards: ' + cards.join(', ') + ' (b115: scan-many is the smaller 4th card)');
  must(/Only name and price are needed/.test(await p.textContent('#dlg .ach-note')), 'footer note');
  await shot('ap-03-chooser');

  step('Type name + price: 10 products with "Save & add next", nothing but typing between them');
  await p.click('[data-way=type]'); await dlgOpen(); await p.waitForTimeout(300);
  const items = [['Matchbox', '2'], ['চানাচুর ১০০ গ্রাম', '30'], ['Egg', '13'], ['মোমবাতি', '10'], ['Candle big', '25'], ['Bread', '45'], ['আদা', '220'], ['Biscuit Tip', '10'], ['Pen', '10'], ['খাতা', '40']];
  for (let i = 0; i < items.length; i++) {
    const [n, v] = items[i];
    must(await p.evaluate(() => document.activeElement && document.activeElement.name === 'nm'), `#${i + 1}: the name box has the focus`);
    await p.keyboard.type(n);
    if (i === 1) { await p.waitForTimeout(100); must(/Bangla name/.test(await p.textContent('#qaHint')), 'Bangla letters → "✓ Bangla name · + add English name"'); }
    await p.keyboard.press('Enter'); await p.keyboard.type(v); await p.keyboard.press('Enter');
    await p.waitForFunction((k) => window.__flQuickAdded === k, i + 1, { timeout: 5000 });
  }
  must((await p.textContent('#qaCount')).includes('10 added'), '"10 added" badge');
  must((await p.$$('#qaJustL .qa-j')).length === 5, '"Just added" lists the last 5');
  const all = await fl('svc.listProducts');
  const ch = all.find((x) => x.name_bn === 'চানাচুর ১০০ গ্রাম'), mb = all.find((x) => x.name_en === 'Matchbox');
  must(ch && !ch.name_en && ch.price === 3000 && mb && !mb.name_bn && mb.price === 200, 'Bangla name → Bangla field, English → English field');
  await shot('ap-04-quick-add');
  step('Duplicate: "Already in your products" with Open it / Add anyway; price is required');
  await p.keyboard.type('matchbox'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter');
  must(/Type the price/.test(await p.textContent('#qaErr')), 'no price → "Type the price."');
  await p.keyboard.type('3'); await p.keyboard.press('Enter');
  await p.waitForSelector('#qaHost .dup-box');
  must(/Already in your products: Matchbox/.test(await p.textContent('#qaHost .dup-box')), '"Already in your products: Matchbox"');
  await shot('ap-05-dup');
  await p.click('#qaHost [data-d=open]'); await p.waitForTimeout(500);
  must(await p.$('dialog.pf-dlg[open]') && /Matchbox/.test(await p.inputValue('dialog.pf-dlg [name=name]')), 'Open it → the product opens (b115: the new form)');
  await p.evaluate(() => { const f = document.querySelector('dialog.pf-dlg'); if (f && f.__close) f.__close(); const d = document.querySelector('#dlg'); if (d.open) d.close(); });

  step('Scan many: 5 known barcodes added without touching the screen; an unknown one → "Needs name"');
  await ctx.setOffline(false);
  // known: two from this shop's barcode memory (deleted products), three from the shared catalog
  await p.evaluate(async () => {
    for (const [n, c, pr] of [['Fresh Sugar 1 kg', '8941100510018', 13500], ['ACI Pure Salt 1 kg', '8941100510025', 4200]]) { const r = await window.fl.call('svc.saveProduct', { nameEn: n, price: pr, barcode: c }); await window.fl.call('svc.deleteProduct', { id: r.id }); }
  });
  for (const [c, en, bn, mrp] of [['8941100510032', 'Pran Mango Juice', 'প্রাণ ম্যাঙ্গো জুস', 2500], ['8941100510049', 'Dano Milk Powder', 'ডানো গুঁড়া দুধ', 42000], ['8941100510056', 'Wheel Washing Powder', 'হুইল ওয়াশিং পাউডার', 6000]]) srv.catalog.set(c, new Map([['x', { barcode: c, name_en: en, name_bn: bn, size: '1 pcs', mrp }]]));
  await p.evaluate(() => { window.__flAddCode = ''; });
  await toProducts(); await p.click('#addProd'); await dlgOpen(); await p.click('[data-way=many]'); await dlgOpen(); // (b115: scan-many is its own card)
  await p.waitForSelector('#smCount');
  const codes = ['8941100510018', '8941100510025', '8941100510032', '8941100510049', '8941100510056'];
  for (const c of codes) { await p.evaluate((x) => { window.__flAddCode = x; }, c); await p.waitForTimeout(900); await p.evaluate(() => { window.__flAddCode = ''; }); await p.waitForTimeout(1700); } // (b106: 3 equal reads, then it stops on the pack until the box is empty for 1 s)
  await p.waitForFunction(() => window.__flScanMany && window.__flScanMany.added === 5, null, { timeout: 8000 });
  must(true, 'all 5 added, no taps');
  must(/found by barcode/.test(await p.textContent('#smList')), 'green rows "found by barcode"');
  // the same code held in view is not added twice
  await p.evaluate(() => { window.__flAddCode = '8941100510032'; }); await p.waitForTimeout(1200); await p.evaluate(() => { window.__flAddCode = ''; }); await p.waitForTimeout(1700);
  must((await p.evaluate(() => window.__flScanMany.added)) === 5, 'a product already added is not added again');
  // an unknown code, with a pack in view → Needs name (with its photo)
  await p.addScriptTag({ path: path.join(__dirname, 'fixtures', 'packs10.js') });
  await p.evaluate(() => { window.__flScanFrame = () => window.packSide('teer', 'front', 720); window.__flAddCode = '8941100519998'; });
  await p.waitForFunction(() => window.__flScanMany.card === 'new', null, { timeout: 8000 }); // (b106: a card "New product" — name now or later)
  await p.evaluate(() => { window.__flAddCode = ''; }); await p.click('#smLater2');
  await p.waitForFunction(() => window.__flScanMany.needs === 1, null, { timeout: 8000 });
  must(/Added 5/.test(await p.textContent('#smCount')) && /Needs name 1/.test(await p.textContent('#smCount')), 'counters: Added 5 · Needs name 1');
  must(await p.$('#smList .smr.need img'), 'the unknown one keeps its photo');
  await shot('ap-06-scan-many');
  // a picture of nothing is never kept
  await p.evaluate(() => { window.__flScanFrame = () => { const c = document.createElement('canvas'); c.width = c.height = 720; const g = c.getContext('2d'); g.fillStyle = '#8a7b66'; g.fillRect(0, 0, 720, 720); return c; }; });
  await p.click('#smShot'); await p.waitForTimeout(300);
  must((await p.evaluate(() => window.__flScanMany.needs)) === 1, '"No barcode? Take its photo" on a plain floor: nothing kept');
  await p.click('#smDone'); await p.waitForSelector('#smLater');
  must(/1 products still need a name/.test(await p.textContent('.lim-sheet')), 'Done asks: Finish now / Later');
  await p.click('#smLater'); await dlgClosed();
  await p.evaluate(() => { window.__flScanFrame = undefined; window.__flAddCode = undefined; });

  step('Products → "Needs name (1)" → name + price → saved');
  await toProducts();
  must(/Needs name \(1\)/.test(await p.textContent('#needsBtn')), 'filter chip on Products');
  await p.click('#needsBtn'); await p.waitForSelector('.nf #nfName', { timeout: 8000 });
  await p.fill('#nfName', 'Teer Soybean Oil 2 L'); await p.fill('#nfPrice', '370'); await p.click('#nfSave'); await p.waitForTimeout(600);
  const nn = (await fl('svc.listProducts')).find((x) => x.name_en === 'Teer Soybean Oil 2 L');
  must(nn && nn.barcode === '8941100519998' && nn.price === 37000 && (await fl('svc.needsList')).length === 0, 'saved with its barcode; the list is empty');
  await p.evaluate(() => document.querySelector('#dlg').close());

  step('Add while selling: "Not in list? Add" saves name + price and puts it on the bill');
  await p.evaluate(() => [...document.querySelectorAll('#nav button')].find((x) => x.dataset.tab === 'counter').click());
  await p.click('#nav [data-sell]'); await dlgOpen(); await p.waitForTimeout(400);
  await p.fill('#scan', 'Kerosene lamp'); await p.waitForTimeout(150);
  await p.click('#rsNew'); await p.waitForSelector('#nwPrice');
  await p.click('#nwOk');
  must(/Type the price/.test(await p.textContent('#nwErr')), 'price is needed');
  await p.fill('#nwPrice', '150'); await p.click('#nwOk'); await p.waitForTimeout(400);
  must((await p.evaluate(() => window.__flSell.cart())).some((l) => l.name === 'Kerosene lamp' && l.price === 15000), 'on the bill');
  await p.fill('#scan', 'Matchbox x'); await p.click('#rsNew'); await p.waitForSelector('#nwPrice');
  await p.evaluate(() => { document.querySelector('#scan').value = ''; });
  await p.evaluate(() => document.querySelector('#dlg').close());

  step('Bangla');
  await p.evaluate(() => window.fl.call('local.set', { lang: 'bn' }));
  await p.waitForFunction(() => /[ঀ-৿]/.test(document.querySelector('#nav').textContent));
  await toProducts(); await p.click('#addProd'); await dlgOpen(); await shot('ap-10-chooser-bn');
  await p.click('[data-way=pick]'); await dlgOpen(); await p.waitForSelector('#spList .sp-row'); await shot('ap-11-starter-bn');
  await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(200);
  await p.click('#addProd'); await dlgOpen(); await p.click('[data-way=type]'); await dlgOpen(); await p.waitForTimeout(250); await p.keyboard.type('সরিষার তেল'); await p.waitForTimeout(150); await shot('ap-12-quick-bn');
  await p.evaluate(() => window.fl.call('local.set', { lang: 'bn', theme: 'dark' })); await p.waitForTimeout(500); await shot('ap-13-quick-bn-dark');

  must(!errs.length, 'no page errors: ' + errs.slice(0, 4).join(' | '));
  await browser.close(); await srv.close();
  console.log('\nALL ADD-PRODUCT CHECKS PASSED');
}
main().catch((e) => { console.error(e); process.exit(1); });
