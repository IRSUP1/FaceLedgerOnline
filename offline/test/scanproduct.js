#!/usr/bin/env node
/*
 * Scan product: one scan fills the Add product form (photo · barcode · name · size · MRP · category ·
 * 4 views for the product camera), on the phone. Three packs on a 720×1600 phone: English, Bangla, and
 * one with only a barcode (saved before). Duplicate barcodes, the Sell camera's unknown product, the
 * one-time camera question, English + Bangla, light + dark, and nothing leaves the phone.
 *
 *   node test/scanproduct.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-pscan-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'Karim Store', ownerName: 'Karim', plan: 'basic', days: 200, maxDevices: 5 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'inherit', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP);

  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ['camera'],
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  const p = await ctx.newPage();
  const errs = [], net = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|rec_not_supported/.test(m.text())) errs.push(m.text()); });
  p.on('request', (r) => { if (/^https?:/.test(r.url())) net.push(r.url()); });
  p.on('dialog', (d) => d.accept());
  const shot = (n) => p.screenshot({ path: path.join(OUT, n + '.png') });

  await p.goto('file://' + APP);
  await p.waitForSelector('#obNew', { timeout: 60000 });
  await p.addScriptTag({ path: path.join(__dirname, 'fixtures', 'packs.js') });
  await p.evaluate(async () => {
    const c = window.fl.call;
    await c('local.set', { lang: 'en' });
    await c('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await c('auth.setupOwner', { name: 'Karim', pin: '1234', shopName: 'Karim Store' });
    // a pack the shop saved once and later deleted: its barcode still remembers it
    const r = await c('svc.saveProduct', { name: 'Pran Mango Juice', price: 3000, unit: '250 ml', category: 'Drinks', barcode: '8941100500019' });
    await c('svc.deleteProduct', { id: r.id });
  });
  await p.waitForFunction(() => document.querySelector('#nav'), null, { timeout: 30000 });
  await p.evaluate(() => document.fonts.load("700 40px 'Noto Sans Bengali'", 'রাঁধুনী'));
  const openProducts = async () => { await p.click('#nav [data-tab=settings]'); await p.click('.snav [data-st=products]'); await p.waitForSelector('#addProd', { timeout: 10000 }); };
  const val = (n) => p.inputValue(`#dlg [name=${n}]`);
  const autoOf = () => p.evaluate(() => window.__flProdForm.auto().sort());
  const scanEnd = () => p.waitForFunction(() => !document.querySelector('dialog.pscan-dlg'), null, { timeout: 30000 });
  const rows = () => p.$$eval('.ps-list li', (l) => l.map((x) => x.className + ':' + x.textContent.trim()));
  const saved = (name) => p.evaluate(async (n) => { const L = await window.fl.call('svc.listProducts'); const x = L.find((y) => y.name === n); if (!x) return null; const ph = await window.fl.call('svc.productPhotos', { ids: [x.id] }); return { ...x, photoLen: ph[x.id] ? ph[x.id].photo.length : 0 }; }, name);
  const fits = async (label) => {
    const bad = await p.evaluate(() => [...document.querySelectorAll('#dlg[open] *, dialog.pscan-dlg *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).map((e) => e.className || e.tagName).slice(0, 4));
    must(!bad.length, `${label}: nothing runs off the 360px screen${bad.length ? ' — ' + bad.join(', ') : ''}`);
  };

  step('the one-time camera question (real camera path), and hand-fill without the camera');
  await openProducts();
  await p.click('#addProd');
  await p.waitForSelector('dialog.camwhy-dlg', { timeout: 5000 });
  must(/take the product's photo, read its barcode and the words on the pack/.test(await p.textContent('dialog.camwhy-dlg')), 'Products → + asks once, with the reason, before the camera opens');
  await shot('ps-00-camera-reason');
  await p.click('dialog.camwhy-dlg .cw-no');
  await p.waitForFunction(() => !document.querySelector('dialog.camwhy-dlg'));
  must(!(await p.$('dialog.pscan-dlg')) && !!(await p.$('#dlg[open] [name=name]')), '"Not now" → the hand-fill form, ready to type');
  const order = await p.$$eval('#dlg label input[name]', (i) => i.map((x) => x.name));
  must(order.join() === 'name,price,cost,unit,category,stock,reorder,barcode,expiry', 'fields in order: ' + order.join(', '));
  must(!(await p.$('#ppCam')) && !(await p.$('#barcodeCam')) && !(await p.$('#ptTeach')) && !(await p.$('.pphoto-btns')), 'no Take photo / From gallery buttons, no barcode Scan button, no "Show to camera" card');
  must(/Scan product/.test(await p.textContent('#psScan')) && /One scan does it all: photo · barcode \/ QR · name · unit · category · teaches the camera to recognise it/.test(await p.textContent('#psScan')), 'one big amber "Scan product" card with its subtitle');
  must((await p.$eval('#psScan', (b) => getComputedStyle(b).backgroundColor)) === 'rgb(245, 165, 36)', 'the card is amber');
  must(/or fill in by hand/.test(await p.textContent('.hand-line')), '"or fill in by hand" under it');
  await fits('Add product'); await shot('ps-01-add-product');
  // allow, then the real (Chrome stand-in) camera opens and Stop keeps what was found
  await p.click('#psScan');
  await p.waitForSelector('dialog.camwhy-dlg'); await p.click('dialog.camwhy-dlg .cw-ok');
  await p.waitForSelector('dialog.pscan-dlg .ps-stop');
  await p.waitForFunction(() => { const v = document.querySelector('dialog.pscan-dlg video'); return v && v.videoWidth > 0; }, null, { timeout: 15000 });
  must(true, '"Allow camera" → the camera opens (asked only this once)');
  await p.click('dialog.pscan-dlg .ps-stop'); await scanEnd();
  must(!!(await p.$('#dlg[open] [name=name]')), '"Stop & fill the rest myself" → back to the form');
  await p.click('#dlg [data-close]'); await p.waitForFunction(() => !document.querySelector('#dlg[open]'));

  const scanPack = async (kind, code, label) => {
    await p.evaluate(([k, c]) => { window.__flScanFrame = window.packCamera(k, c); }, [kind, code]);
    await p.click('#addProd');
    await p.waitForSelector('dialog.pscan-dlg .ps-list');
    must(!(await p.$('dialog.camwhy-dlg')), `${label}: Products → + goes straight to the scan (the question was asked once)`);
    const t0 = Date.now();
    await p.waitForFunction(() => document.querySelector('.ps-list li.busy, .ps-list li.ok'), null, { timeout: 8000 });
    await p.waitForTimeout(2500); await shot(`ps-${label}-scan-front`); await fits(`${label} scan screen`);
    await p.waitForFunction(() => document.querySelector('.ps-tip.turn'), null, { timeout: 15000 }).catch(() => {});
    await p.waitForTimeout(1200); await shot(`ps-${label}-scan-turn`);
    const lastRows = await rows();
    await scanEnd();
    const secs = (Date.now() - t0) / 1000;
    must(secs <= 17, `${label}: the scan finished by itself in ${secs.toFixed(1)} s (≤ ~15 s)`);
    console.log('    checklist: ' + lastRows.join(' | '));
    await p.waitForSelector('#psFound:not(.hidden)');
    return secs;
  };

  step('English pack: one scan → photo, name, 1 L, MRP, category, barcode, camera knows it');
  await scanPack('en', '8901234567890', 'en');
  console.log('    found: ' + JSON.stringify(await p.evaluate(() => window.__flLastScan)));
  must((await val('name')) === 'Teer Soybean Oil', `name "${await val('name')}" (brand + product line, no size)`);
  must((await val('unit')) === '1 L', `unit "${await val('unit')}"`);
  must((await val('price')) === '185' && /Price \(from MRP\)/.test(await p.textContent('#dlg label[data-f=price]')), 'price 185, labelled "Price (from MRP)"');
  must((await val('category')) === 'Oil & ghee', `category "${await val('category')}"`);
  must((await val('barcode')) === '8901234567890', 'barcode from the back of the pack');
  const au = await autoOf();
  must(['barcode', 'category', 'name', 'photo', 'price', 'unit'].every((k) => au.includes(k)), 'every filled field is marked: ' + au.join(', '));
  must(await p.$$eval('#dlg label.auto', (l) => l.every((x) => x.querySelector('.auto-tag') && getComputedStyle(x.querySelector('input')).borderColor !== 'rgb(0, 0, 0)')), 'green border + "auto" tag on each');
  must((await val('cost')) === '' && (await p.getAttribute('#dlg [name=cost]', 'placeholder')) === 'Type buying price' && await p.$eval('#dlg label[data-f=cost]', (l) => l.classList.contains('need')), 'cost is never filled: amber, "Type buying price"');
  must(await p.$eval('#ppBox img', (i) => i.src.startsWith('data:image/jpeg')), 'the photo thumbnail');
  must(!(await p.$eval('#psKnows', (e) => e.classList.contains('hidden'))) && /Camera knows it/.test(await p.textContent('#psKnows')), 'green "✓ Camera knows it"');
  must(/Rescan/.test(await p.textContent('#psFound')) && /Add more photos/.test(await p.textContent('#psFound')) && /Change photo · From gallery/.test(await p.textContent('#psFound')), '"Rescan", "Add more photos" and "Change photo · From gallery" links');
  await fits('filled form'); await shot('ps-en-result');
  await p.fill('#dlg [name=category]', 'Oil');
  must(!(await autoOf()).includes('category'), 'editing a field takes its "auto" tag away');
  await p.fill('#dlg [name=cost]', '160');
  await p.click('#dlg button.primary');
  await p.waitForFunction(() => !document.querySelector('#dlg[open]'), null, { timeout: 10000 });
  const teer = await saved('Teer Soybean Oil');
  must(teer && teer.price === 18500 && teer.cost === 16000 && teer.unit === '1 L' && teer.barcode === '8901234567890' && teer.photoLen > 1000 && teer.lk >= 4, `saved: ৳185, cost ৳160, 1 L, barcode, photo, ${teer && teer.lk} camera views`);

  step('Bangla pack (Bangla, dark)');
  await p.evaluate(async () => { await window.fl.call('local.set', { lang: 'bn' }); document.documentElement.dataset.theme = 'dark'; });
  await p.waitForFunction(() => document.documentElement.lang === 'bn', null, { timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(400); await openProducts();
  await scanPack('bn', '8941234500015', 'bn');
  console.log('    found: ' + JSON.stringify(await p.evaluate(() => window.__flLastScan)));
  const bnName = await val('name');
  must(/হলুদ গুঁড়া/.test(bnName), `name "${bnName}" (the brand may need a look: the reader is not perfect on stylised letters)`);
  must((await val('unit')) === '200 g', `unit "${await val('unit')}" (from নিট ওজন ২০০ গ্রাম)`);
  must(['85', '৮৫'].includes(await val('price')) && /MRP থেকে/.test(await p.textContent('#dlg label[data-f=price]')), 'price ৮৫ from সর্বোচ্চ খুচরা মূল্য, "দাম (MRP থেকে)"');
  must((await val('category')) === 'মসলা', `category "${await val('category')}"`);
  must(/অটো/.test(await p.textContent('#dlg label[data-f=name]')) && (await p.getAttribute('#dlg [name=cost]', 'placeholder')) === 'কেনা দাম লিখুন', 'Bangla tags: "অটো", "কেনা দাম লিখুন"');
  await fits('Bangla filled form'); await shot('ps-bn-result-dark');
  await p.fill('#dlg [name=cost]', '70');
  await p.click('#dlg button.primary'); await p.waitForFunction(() => !document.querySelector('#dlg[open]'), null, { timeout: 10000 });
  must(!!(await p.evaluate(async () => (await window.fl.call('svc.listProducts')).find((x) => /হলুদ/.test(x.name) && x.price === 8500 && x.unit === '200 g'))), 'saved');
  await p.evaluate(async () => { await window.fl.call('local.set', { lang: 'en' }); delete document.documentElement.dataset.theme; });
  await p.waitForTimeout(600); await openProducts();

  step('barcode-only pack, saved before → name / unit / category at once');
  await scanPack('code', '8941100500019', 'code');
  must((await val('name')) === 'Pran Mango Juice' && (await val('unit')) === '250 ml' && (await val('category')) === 'Drinks', `filled from what the shop saved before: ${await val('name')}, ${await val('unit')}, ${await val('category')}`);
  must((await autoOf()).includes('name') && (await val('barcode')) === '8941100500019', 'marked auto; barcode filled');
  await p.fill('#dlg [name=price]', '30'); await p.fill('#dlg [name=cost]', '25');
  await p.click('#dlg button.primary'); await p.waitForFunction(() => !document.querySelector('#dlg[open]'), null, { timeout: 10000 });
  must(!!(await saved('Pran Mango Juice')), 'saved');

  step('a barcode already in the shop\'s products → "Already in your products", Open it / Add anyway');
  await p.evaluate(() => { window.__flScanFrame = window.packCamera('code', '8901234567890'); });
  await p.click('#addProd');
  await p.waitForSelector('.ps-dup:not(.hidden)', { timeout: 10000 });
  must(/Already in your products: Teer Soybean Oil/.test(await p.textContent('.ps-dup')), 'shown while scanning');
  await shot('ps-dup');
  await p.click('.ps-dup .ps-open'); await scanEnd();
  await p.waitForFunction(() => document.querySelector('#dlg[open] [name=name]') && document.querySelector('#dlg[open] [name=name]').value === 'Teer Soybean Oil', null, { timeout: 5000 });
  must(/Edit product/.test(await p.textContent('#dlg h2')), '"Open it" → Teer Soybean Oil opens to edit (no duplicate)');
  await p.click('#dlg [data-close]'); await p.waitForFunction(() => !document.querySelector('#dlg[open]'));
  await p.click('#addProd');
  await p.waitForSelector('.ps-dup:not(.hidden)', { timeout: 10000 });
  await p.click('.ps-dup .ps-anyway'); await scanEnd();
  must((await val('barcode')) === '' && /stays with Teer Soybean Oil/.test(await p.textContent('#psDup')), '"Add anyway" → a new product, its barcode left with Teer (one barcode = one product)');
  await p.click('#dlg [data-close]'); await p.waitForFunction(() => !document.querySelector('#dlg[open]'));

  step('Edit product: the same card; "Add more photos" teaches more views');
  await p.click('.pcard:has-text("Teer Soybean Oil") [data-edit]');
  await p.waitForSelector('#dlg[open] #psScan');
  await p.waitForSelector('#psFound:not(.hidden) #ppBox img');
  must(!(await p.$eval('#psKnows', (e) => e.classList.contains('hidden'))), 'the saved product shows "✓ Camera knows it" with its photo');
  await p.evaluate(() => { window.__flScanFrame = window.packCamera('en', '8901234567890'); });
  const lk0 = teer.lk;
  await p.click('#psMore');
  await p.waitForSelector('dialog.pscan-dlg');
  must((await p.$$('.ps-list li')).length === 1, 'only the camera step');
  await p.waitForTimeout(4000); if (await p.$('dialog.pscan-dlg .ps-stop')) await p.click('.ps-stop'); await scanEnd();
  await p.click('#dlg button.primary'); await p.waitForFunction(() => !document.querySelector('#dlg[open]'), null, { timeout: 10000 });
  const teer2 = await saved('Teer Soybean Oil');
  must(teer2.lk > lk0, `more views saved (${lk0} → ${teer2.lk})`);

  step('Sell camera meets an unknown pack: "New product? Add it" → Scan it');
  await p.click('#nav [data-sell]'); await p.waitForSelector('#dlg[open] #camBtn');
  await p.evaluate(() => { window.__flSellCode = ''; });
  await p.click('#camBtn'); await p.waitForSelector('#sellCam:not(.hidden)');
  await p.evaluate(() => { window.__flSellCode = '8941234500015'; }); // the Bangla pack's code: saved above, so a known one first
  await p.waitForFunction(() => window.__flSell.cart().some((l) => /হলুদ/.test(l.name)), null, { timeout: 6000 });
  must(true, 'a pack saved by a scan is recognised in Sell by its barcode');
  await p.evaluate(() => { window.__flSellCode = '8906001234562'; });
  await p.waitForSelector('#nwBox #nwScan', { timeout: 6000 });
  must(/New product\? Add it/.test(await p.textContent('#nwBox')), '"New product? Add it" with a "Scan it" button');
  await p.evaluate(() => { window.__flSellCode = ''; window.__flScanFrame = window.packCamera('en', '8906001234562'); });
  await p.click('#nwScan');
  await p.waitForSelector('dialog.pscan-dlg'); await scanEnd();
  must((await p.inputValue('#nwName')) === 'Teer Soybean Oil' && /185/.test(M2(await p.inputValue('#nwPrice'))) && await p.$eval('#nwName', (e) => e.classList.contains('auto')), 'name and price filled (auto), the sale still open: ' + JSON.stringify([await p.$eval('#nwName', (e) => [e.value, e.className]).catch(() => 'no box'), await p.$eval('#nwPrice', (e) => e.value).catch(() => ''), await p.evaluate(() => window.__flLastScan)]));
  await p.fill('#nwName', 'Teer Soybean Oil 1L (new)');
  await p.click('#nwOk');
  await p.waitForFunction(() => window.__flSell.cart().some((l) => l.name === 'Teer Soybean Oil 1L (new)'), null, { timeout: 6000 });
  const nw = await saved('Teer Soybean Oil 1L (new)');
  must(nw && nw.barcode === '8906001234562' && nw.unit === '1 L' && nw.photoLen > 1000 && nw.lk >= 1, 'on the bill, and saved to Products with barcode, unit, photo and camera views');
  await p.evaluate(() => document.querySelector('#dlg .sheet-x').click());
  await p.waitForFunction(() => !document.querySelector('#dlg[open]'), null, { timeout: 6000 });

  step('privacy and errors');
  const hosts = [...new Set(net.map((u) => new URL(u).origin))];
  must(hosts.every((h) => h === srv.url), 'the page talked to the licence server only (' + (hosts.join(', ') || 'none') + ')');
  const sent = srv.requests.map((x) => x.raw).join('\n');
  must(!/Teer|Soybean|হলুদ|8901234567890|data:image/.test(sent), 'no product name, barcode or photo left the phone');
  must(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  console.log('\nALL SCAN PRODUCT CHECKS PASSED');
  await browser.close(); srv.close && srv.close();
}
const M2 = (s) => require('../../desktop/src/shared/money').bnToAsciiDigits(String(s));
main().catch((e) => { console.error(e); process.exit(1); });
