#!/usr/bin/env node
/*
 * Sell sheet: items go in from one search box (quick picks / instant results / "add as new item") or the
 * camera inside the sheet (barcodes; auto-add with Undo, no double add), into a compact cart
 * (−/+, tap qty or price, swipe/− to remove with Undo). 720×1600 phone, English and Bangla, light and dark.
 *
 *   node test/sellsheet.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-sell-'));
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
  const home = () => p.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && v.querySelector('.home'); }, null, { timeout: 30000 });
  const cart = () => p.evaluate(() => window.__flSell.cart());
  const qtyOf = async (name) => { const c = await cart(); const l = c.find((x) => x.name === name); return l ? l.qty : 0; };
  const open = async () => { await p.click('#nav [data-sell]'); await p.waitForSelector('#dlg[open] #scan'); await p.waitForTimeout(450); };
  const close = async () => { await p.evaluate(() => document.querySelector('#dlg .sh-x').click()); await p.waitForTimeout(200); if (await p.$('.dc-wrap')) await p.click('#dcDrop'); await p.waitForFunction(() => !document.querySelector('#dlg[open]'), null, { timeout: 5000 }); };
  // nothing the dokani must tap is under the dock or off screen
  const clearOfDock = (sel) => p.evaluate((s) => {
    const dock = document.querySelector('#dlg .sell-dock'), vh = window.visualViewport ? window.visualViewport.height : innerHeight;
    const lim = dock && getComputedStyle(dock).display !== 'none' ? dock.getBoundingClientRect().top : vh;
    return [...document.querySelectorAll(s)].filter((e) => e.getBoundingClientRect().height).map((e) => ({ t: e.className, b: Math.round(e.getBoundingClientRect().bottom), lim: Math.round(lim) })).filter((x) => x.b > x.lim + 1);
  }, sel);

  await p.goto('file://' + APP);
  await p.waitForSelector('#obNew, .lang-card', { timeout: 60000 }); if (await p.$('.lang-card')) { await p.click('#langGo'); await p.waitForSelector('#obNew', { timeout: 20000 }); } // (a new phone: the language screen first)
  await p.evaluate(async () => {
    const c = window.fl.call;
    await c('local.set', { lang: 'en' });
    await c('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await c('auth.setupOwner', { name: 'Karim', pin: '1234', shopName: 'Karim Store' });
    const P = [['Rice 1kg', 6000, 'kg', '8901234500019'], ['Red lentils', 11000, 'kg', ''], ['Sugar 1kg', 13000, 'kg', '8901234500026'], ['Soybean oil 1L', 18500, '', '8901234500033'],
      ['Lux soap', 6500, '', '8901234500040'], ['চা পাতা', 9000, '', ''], ['Egg', 1300, '', ''], ['Biscuit', 2000, '', ''], ['Noodles', 2500, '', '8901234500057']];
    for (const [name, price, unit, barcode] of P) await c('svc.saveProduct', { name, price, unit, barcode });
    const L = await c('svc.listProducts'), id = (n) => L.find((x) => x.name === n).id;
    // stock kept for three of them: plenty, low, none
    await c('svc.saveProduct', { id: id('Sugar 1kg'), name: 'Sugar 1kg', reorder: 5 });
    await c('svc.adjustStock', { productId: id('Rice 1kg'), qty: 40 });
    await c('svc.adjustStock', { productId: id('Sugar 1kg'), qty: 3 });
    await c('svc.adjustStock', { productId: id('Red lentils'), qty: 2 }); await c('svc.adjustStock', { productId: id('Red lentils'), qty: 0 });
    // what the shop sells most (last 30 days): Egg, then Noodles, Biscuit, চা পাতা, Lux, Soybean oil
    const sell = async (n, times) => { for (let i = 0; i < times; i++) await c('svc.createSale', { customerId: 'cash-sale', items: [{ name: n, qty: 1, price: L.find((x) => x.name === n).price, productId: id(n) }], paid: 0 }); };
    await sell('Egg', 6); await sell('Noodles', 5); await sell('Biscuit', 4); await sell('চা পাতা', 3); await sell('Lux soap', 2); await sell('Soybean oil 1L', 1);
  });
  await home(); await p.waitForTimeout(300);

  step('the sheet opens with one search box + a camera button, quick picks, and no empty item card');
  await open();
  must(!(await p.$('#dlg .it')) && !(await p.$('#addRow')) && !(await p.$('#dlg .sell-chips')), 'no "? Item" card, no "+ Add item", no Scan/Camera/Products chips');
  must(!!(await p.$('#dlg .sbox #scan')) && !!(await p.$('#dlg #camBtn')), 'search box with a camera button on its right');
  must((await p.getAttribute('#scan', 'placeholder')) === 'Type or say a product', 'placeholder: "Type or say a product"');
  const camBg = await p.$eval('#camBtn', (b) => getComputedStyle(b).backgroundColor);
  must(camBg === 'rgb(30, 58, 95)', 'the camera button is navy (' + camBg + ')');
  must(await p.evaluate(() => document.activeElement && document.activeElement.id !== 'scan'), 'no keyboard on open (the picks stay visible)');
  const tiles = await p.$$eval('.qp', (b) => b.map((x) => x.querySelector('.qp-nm').textContent));
  must(tiles.length === 6 && tiles[0] === 'Egg' && tiles[1] === 'Noodles' && tiles.includes('চা পাতা'), 'quick picks: the 6 most-sold, most first (' + tiles.join(', ') + ')');
  const grid = await p.$eval('.qp-grid', (g) => getComputedStyle(g).gridTemplateColumns.split(' ').length);
  must(grid === 3, '3 × 2 grid');
  await shot('sell-01-open');

  step('quick picks: one tap = +1, again = +1, with a pulse');
  for (const n of ['Egg', 'Noodles', 'Biscuit', 'চা পাতা', 'Lux soap']) await p.tap(`:is(.qp:has(.qp-nm:text-is("${n}")), .qc:has(.qc-nm:text-is("${n}")))`);
  await p.tap('.qc:has(.qc-nm:text-is("Egg"))');
  must((await cart()).length === 5 && (await qtyOf('Egg')) === 2, '5 items by 6 taps (Egg twice → qty 2)');
  must(/5 items/.test(await p.textContent('#sellCount')), 'the header counts "5 items"');
  must((await p.$$('#rows .ci.hl')).length >= 1, 'the row just added is highlighted');
  await p.waitForTimeout(1150);
  must((await p.$$('#rows .ci.hl')).length === 0, 'and the highlight is gone after ~1 s');
  must(await p.$eval('.qc:has(.qc-nm:text-is("Egg")) .inq', (e) => e.textContent === '×2' && !e.classList.contains('hidden')), 'the Egg chip shows ×2');
  const tot = await p.textContent('#sTotal');
  must(/226/.test(tot), 'total ৳226 = 2×13 + 25 + 20 + 90 + 65 (' + tot.trim() + ')');
  must((await clearOfDock('#rows .ci')).length === 0 || await p.$eval('#dlg .sell-body', (w) => w.scrollHeight > w.clientHeight), 'cart rows are above the dock (or the sheet scrolls)');
  await p.$eval('#dlg .sell-body', (w) => { w.scrollTop = w.scrollHeight; }); await p.waitForTimeout(100);
  must((await clearOfDock('#rows .ci:last-child')).length === 0, 'scrolled to the end, the last row is clear of the dock');
  await shot('sell-02-picks');

  step('typing: results as you type with price + stock, "+" adds, the text stays');
  await p.tap('#scan'); await p.keyboard.type('r');
  await p.waitForSelector('.rs');
  const rs = await p.$$eval('.rs', (r) => r.map((x) => x.querySelector('.rs-nm').textContent));
  must(rs.length <= 5 && rs.includes('Rice 1kg') && rs.includes('Red lentils'), 'up to 5 rows from one letter (' + rs.join(', ') + ')');
  must(/^\+ Add “r” as a new product$/.test(await p.textContent('#rsNew')), 'last row: + Add "r" as a new product');
  await p.keyboard.type('i');
  await p.waitForFunction(() => document.querySelectorAll('.rs').length === 1 && /Rice/.test(document.querySelector('.rs').textContent));
  must(await p.$eval('.rs .stk', (e) => e.classList.contains('ok') && /40/.test(e.textContent)), 'stock 40 shown in green');
  await p.tap('.rs .rs-add'); await p.tap('.rs .rs-nm');
  must((await qtyOf('Rice 1kg')) === 2 && (await p.inputValue('#scan')) === 'ri', 'row and its "+" each add 1; the search text stays ("ri")');
  must(await p.evaluate(() => document.activeElement.id === 'scan'), 'the keyboard stays on the search box');
  await p.fill('#scan', 'sug'); await p.waitForSelector('.rs .stk.low');
  must(/3/.test(await p.textContent('.rs .stk.low')), 'low stock (3, reorder 5) in amber');
  await p.fill('#scan', 'lent'); await p.waitForSelector('.rs .stk.out');
  must(true, 'no stock (0) in red');
  await p.fill('#scan', 'চা'); await p.waitForSelector('.rs');
  must(/চা পাতা/.test(await p.textContent('.rs')), 'a Bangla name is found by Bangla letters');
  await p.fill('#scan', '450005'); await p.waitForSelector('.rs');
  must(/Noodles/.test(await p.textContent('.rs')), 'part of a barcode finds the product');
  await p.fill('#scan', '৪৫০০০৫'); await p.waitForSelector('.rs');
  must(/Noodles/.test(await p.textContent('.rs')), 'the same in Bangla digits');
  await p.fill('#scan', 'lux'); await p.waitForSelector('.rs');
  must((await clearOfDock('.rs, #rsNew')).length === 0, 'results are not under the dock / keyboard');
  await shot('sell-03-typing');
  await p.tap('#scanClear');
  must((await p.inputValue('#scan')) === '' && !!(await p.$('.qp, .qc')), 'the clear (×) empties the box and the picks come back');

  step('"Not in list": a price box (number pad), Enter → into the bill and into Products');
  await p.fill('#scan', 'Mystery soap'); await p.waitForSelector('#rsNew');
  await p.tap('#rsNew');
  await p.waitForSelector('#nwPrice');
  must((await p.getAttribute('#nwPrice', 'inputmode')) === 'decimal' && await p.evaluate(() => document.activeElement.id === 'nwPrice'), 'the price box takes focus with a numeric keypad');
  await p.keyboard.type('25'); await p.keyboard.press('Enter');
  await p.waitForFunction(() => window.__flSell.cart().some((l) => l.name === 'Mystery soap'));
  const ms = (await cart()).find((l) => l.name === 'Mystery soap');
  must(ms.price === 2500 && ms.qty === 1, 'Mystery soap ৳25 × 1 is on the bill');
  must(await p.evaluate(async () => (await window.fl.call('svc.listProducts')).some((x) => x.name === 'Mystery soap' && x.price === 2500)), 'and is now in Products (name + price)');
  must(!!(await p.$('#dlg[open] #scan')), 'still on the Sell sheet (never sent to Products)');

  step('cart: tap the quantity / the price, − at 1 and swipe remove with Undo');
  await p.evaluate(() => document.activeElement && document.activeElement.blur()); await p.waitForTimeout(150);
  const row = (n) => `#rows .ci:has(.ci-nm:text-is("${n}"))`;
  await p.tap(`${row('Egg')} .ci-qty`);
  await p.waitForSelector(`${row('Egg')} .ci-edit.qty`);
  must((await p.getAttribute(`${row('Egg')} .ci-edit.qty`, 'inputmode')) === 'decimal', 'quantity box: numeric keypad');
  await p.fill(`${row('Egg')} .ci-edit.qty`, '2.5'); await p.press(`${row('Egg')} .ci-edit.qty`, 'Enter');
  must((await qtyOf('Egg')) === 2.5, 'quantity typed exactly: 2.5');
  await p.tap(`${row('Biscuit')} .ci-each`);
  await p.fill(`${row('Biscuit')} .ci-edit.price`, '18'); await p.press(`${row('Biscuit')} .ci-edit.price`, 'Enter');
  const bis = (await cart()).find((l) => l.name === 'Biscuit');
  must(bis.price === 1800 && bis.oneOff, 'Biscuit price changed for this sale only (৳18)');
  await p.tap(`${row('Lux soap')} .minus`);
  await p.waitForSelector('#sellBar.gray .sb-undo');
  must(!(await qtyOf('Lux soap')) && /Removed Lux soap/.test(await p.textContent('#sellBar')), '− at qty 1 removes, with an Undo bar');
  await p.tap('#sellBar .sb-undo');
  must((await qtyOf('Lux soap')) === 1, 'Undo puts it back');
  // swipe Noodles to the left
  const box = await p.$eval(row('Noodles'), (e) => { const r = e.getBoundingClientRect(); return { x: r.right - 30, y: r.top + r.height / 2 }; });
  await p.evaluate(({ x, y, sel }) => {
    const el = [...document.querySelectorAll('#rows .ci')].find((r) => r.querySelector('.ci-nm').textContent === sel).querySelector('.ci-in'); const id = 7;
    const ev = (type, cx) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: id, pointerType: 'touch', clientX: cx, clientY: y, isPrimary: true }));
    ev('pointerdown', x); for (let i = 1; i <= 8; i++) ev('pointermove', x - i * 22); ev('pointerup', x - 176);
  }, { ...box, sel: 'Noodles' });
  await p.waitForFunction(() => !window.__flSell.cart().some((l) => l.name === 'Noodles'));
  must(/Removed Noodles/.test(await p.textContent('#sellBar')), 'a left swipe removes the row, with Undo');
  await p.tap('#sellBar .sb-undo');
  must((await qtyOf('Noodles')) === 1, 'Undo after the swipe brings it back');
  await shot('sell-04-cart');

  step('camera: inside the sheet, point → +1 with "✓ Added … · Undo", no double add');
  await p.evaluate(() => { window.__flSellCode = ''; });
  await p.tap('#camBtn');
  await p.waitForSelector('#sellCam:not(.hidden) .sc-done');
  await p.waitForFunction(() => !document.querySelector('#sellCam .sc-busy'), null, { timeout: 8000 });
  const camH = await p.$eval('#sellCam', (e) => e.getBoundingClientRect().height / innerHeight);
  must(camH > 0.18 && camH <= 0.325, 'viewfinder in the sheet (max 32%), ' + Math.round(camH * 100) + '% of the height');
  must(!(await p.$('dialog.scan-dlg')) && !(await p.$('dialog.see-dlg')), 'no separate full-screen camera');
  must(await p.evaluate(() => window.__flSell.camOn()) && (await p.$eval('#camBtn', (b) => b.classList.contains('on'))), 'the camera button shows it is on');
  const lux0 = await qtyOf('Lux soap');
  await p.evaluate(() => { window.__flSellCode = '8901234500040'; }); // a Lux soap held up
  await p.waitForFunction((n) => window.__flSell.cart().find((l) => l.name === 'Lux soap').qty === n + 1, lux0, { timeout: 4000 });
  await p.waitForSelector('#sellBar.ok');
  must(/✓ Added Lux soap ৳\s?65/.test(await p.textContent('#sellBar')) && !!(await p.$('#sellBar .sb-undo')), 'green bar: ✓ Added Lux soap ৳65 · Undo');
  must(!!(await p.$('#sellCam #sellBar')), 'the bar sits at the foot of the viewfinder (the cart stays visible)');
  await shot('sell-05-camera');
  await p.waitForTimeout(1900); // still in view after 1.5 s: no second add
  must((await qtyOf('Lux soap')) === lux0 + 1, 'the same pack still in view is not added again');
  await p.evaluate(() => { window.__flSellCode = ''; }); await p.waitForTimeout(1200); // (b106: a pack counts again after the box is empty for 1 s)
  await p.evaluate(() => { window.__flSellCode = '8901234500040'; });
  await p.waitForFunction((n) => window.__flSell.cart().find((l) => l.name === 'Lux soap').qty === n + 2, lux0, { timeout: 4000 });
  must(true, 'shown again after a moment → +1 more');
  await p.evaluate(() => { window.__flSellCode = '8901234500026'; }); // then Sugar, straight away
  await p.waitForFunction(() => window.__flSell.cart().some((l) => l.name === 'Sugar 1kg'), null, { timeout: 4000 });
  must(true, 'another product right after → added (keeps scanning)');
  await p.evaluate(() => { window.__flSellCode = ''; });
  await p.tap('#sellBar .sb-undo');
  must(!(await qtyOf('Sugar 1kg')), 'Undo takes back just that one add');
  must((await clearOfDock('#sellCam .sc-done, #camBtn, #scan')).length === 0, 'camera controls are clear of the dock');

  step('camera layout at 720×1600: shorter viewfinder, crisp chips clear of the dock, 2+ cart rows visible');
  const layout = () => p.evaluate(() => {
    const R = (e) => e.getBoundingClientRect(), dock = R(document.querySelector('#dlg .sell-dock'));
    const camR = R(document.querySelector('#sellCam')), sug = document.querySelector('#camSug');
    const rowEl = document.querySelector('#camSug .cs-chips'), rowR = rowEl ? R(rowEl).right : innerWidth;
    const chips = [...document.querySelectorAll('#camSug .cs-chip')].map((c) => { const r = R(c), cs = getComputedStyle(c), x = Math.min(r.right - 6, innerWidth - 8), ys = [r.top + 4, r.top + r.height / 2, r.bottom - 4];
      return { h: Math.round(r.height), bottom: r.bottom, bg: cs.backgroundColor, op: cs.opacity, lines: Math.round(c.querySelector('.cs-nm').getBoundingClientRect().height / parseFloat(getComputedStyle(c).lineHeight || 18)), covered: ys.some((y) => [r.left + r.height / 2, (r.left + Math.min(r.right, rowR)) / 2].filter((x) => x < rowR - 44).some((x) => { const e = document.elementFromPoint(x, y); return !(e && c.contains(e)); })) }; });
    const w = document.querySelector('#dlg .sell-body'); const wr = R(w), clear = dock.top;
    const last = document.querySelector('#rows .ci:last-child'); if (last) w.scrollTop = Math.max(0, w.scrollTop + R(last).bottom - clear + 4); // the newest row just above the dock, as after an add
    const rows = [...document.querySelectorAll('#rows .ci')].filter((r) => { const b = R(r); return b.top >= wr.top - 1 && b.bottom <= clear + 1; }).length;
    const ancestorsOpaque = (() => { let e = document.querySelector('#camSug'), o = 1; while (e && e !== document.body) { o *= +getComputedStyle(e).opacity; e = e.parentElement; } return o; })();
    return { vh: innerHeight, camH: Math.round(camR.height), camFrac: camR.height / innerHeight, done: R(document.querySelector('#sellCam .sc-done')).bottom <= camR.bottom, hint: R(document.querySelector('#sellCam .sc-hint')).bottom <= camR.bottom + 1, sugShown: getComputedStyle(sug).display !== 'none', chips, gapToDock: chips.length ? Math.round(dock.top - Math.max(...chips.map((c) => c.bottom))) : null, rowsVisible: rows, more: sug.classList.contains('more'), ancestorsOpaque, dockBefore: getComputedStyle(document.querySelector('#dlg .sell-dock'), '::before').content };
  });
  let L0 = await layout();
  must(L0.camFrac <= 0.325 && L0.camH >= 150, `viewfinder ${L0.camH}px = ${Math.round(L0.camFrac * 100)}% of the screen (max 32%)`);
  must(L0.done && L0.hint, '"Done" and the hint stay inside the viewfinder');
  must(!L0.sugShown, 'no suggestions → no suggestion row (no gap)');
  must(L0.rowsVisible >= 2, `${L0.rowsVisible} cart rows fully visible above the dock`);
  await p.evaluate(() => window.__flSell.chips(['Biscuit', 'Egg']));
  let L1 = await layout();
  must(L1.sugShown && L1.chips.length === 2 && L1.chips.every((c) => c.h === 48 && c.bg === 'rgb(255, 255, 255)' && c.op === '1' && !c.covered), 'chips: 48px, solid white, full opacity, nothing over them');
  must(L1.ancestorsOpaque === 1 && L1.dockBefore === 'none', 'no fade or transparency on or over the chip row');
  must(L1.gapToDock >= 12, `${L1.gapToDock}px clear between the chips and the dock`);
  must(!L1.more, 'two short chips fit without scrolling');
  must(L1.rowsVisible >= 2, `with chips showing, ${L1.rowsVisible} cart rows still fully visible above the dock`);
  must(/Not sure\? Tap the right one/.test(await p.textContent('#sellCam .sc-hint')), '"Not sure? Tap the right one" shows in the viewfinder');
  await shot('sell-05b-camera-chips');
  await p.evaluate(() => window.__flSell.chips(['Egg', 'Red lentils', 'চা পাতা']));
  L1 = await layout();
  must(L1.chips.length === 3 && (L1.more || await p.$eval('#camSug .cs-chips', (r) => r.scrollWidth <= r.clientWidth)), 'three chips: all whole, or a "›" cue for the cut-off one' + (L1.more ? ' (cue shown)' : ' (all fit)'));
  must(await p.$$eval('#camSug .cs-nm', (n) => n.every((e) => e.scrollWidth <= e.clientWidth)), 'no chip name is cut');
  await p.evaluate(() => window.__flSell.chips(['Soybean oil 1L', 'Red lentils', 'চা পাতা']));
  L1 = await layout();
  must(L1.more, 'chips that cannot all fit: a "›" fade at the right edge says "scroll for more"');
  must(L1.chips.every((c) => c.h === 48 && !c.covered), 'all chips still 48px and uncovered');
  await shot('sell-05c-camera-chips-more');
  await p.$eval('#camSug .cs-chips', (r) => { r.scrollLeft = r.scrollWidth; }); await p.waitForTimeout(100);
  must(!(await layout()).more, 'scrolled to the end → the cue goes away');
  await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await p.waitForTimeout(100);
  await shot('sell-05d-camera-chips-dark');
  await p.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await p.tap('#camSug .cs-chip');
  must(!(await layout()).sugShown, 'after a tap the suggestion row goes away');

  step('camera: an unknown barcode → the Add product form (b115), the code filled, saved with the code');
  await p.evaluate(() => { window.__flSellCode = '7770001112226'; });
  await p.waitForSelector('dialog.pf-dlg[open]', { timeout: 4000 });
  must(await p.inputValue('dialog.pf-dlg [name=barcode]') === '7770001112226' && await p.evaluate(() => document.querySelector('#dlg').open), 'the form over Sell, with the code');
  await p.fill('dialog.pf-dlg [name=name]', 'Mango juice'); await p.fill('dialog.pf-dlg [name=price]', '30'); await p.tap('#pfSave');
  await p.waitForFunction(() => window.__flSell.cart().some((l) => l.name === 'Mango juice'));
  must(await p.evaluate(async () => (await window.fl.call('svc.listProducts')).some((x) => x.name === 'Mango juice' && x.barcode === '7770001112226')), 'saved to Products with that barcode');
  await p.waitForTimeout(1600);
  must((await qtyOf('Mango juice')) === 1, 'and not added twice while the code is still in view');
  await p.evaluate(() => { window.__flSellCode = ''; }); await p.waitForTimeout(1200); // (b106: a pack counts again after the box is empty for 1 s)
  await p.evaluate(() => { window.__flSellCode = '7770001112226'; });
  await p.waitForFunction(() => window.__flSell.cart().find((l) => l.name === 'Mango juice').qty === 2, null, { timeout: 4000 });
  must(true, 'next time the code is recognised');
  await p.evaluate(() => { window.__flSellCode = ''; });
  await p.tap('#sellCam .sc-done');
  await p.waitForFunction(() => !window.__flSell.camOn() && document.querySelector('#sellCam').classList.contains('hidden'));
  must(await p.evaluate(() => !!document.querySelector('.qp, .qc')), '"Done" closes the viewfinder; the picks come back');

  step('Cash or Baki: one tap at the end');
  await p.tap('#sellBaki');
  await p.waitForSelector('.who-wrap'); // "Whose baki?"; going back leaves the bill as it was
  await p.tap('#whoBack');
  must((await cart()).length >= 8, '"‹ Go back" keeps the bill');
  await p.tap('#sellCash');
  await p.waitForFunction(() => window.__flSell.cart().length === 0, null, { timeout: 10000 });
  await close();
  const last = await p.evaluate(async () => { const r = await window.fl.call('svc.cashSales', { from: 0, limit: 1 }); return r.list[0]; });
  must(last && last.items.some((i) => i.name === 'Mango juice' && i.qty === 2) && last.items.some((i) => i.name === 'Egg' && i.qty === 2.5), 'saved as one cash sale with every line');
  must(await p.evaluate(async () => (await window.fl.call('svc.listProducts')).find((x) => x.name === 'Biscuit').price === 2000), 'the one-off Biscuit price did not change the product');

  step('the camera stops when the sheet closes');
  await open();
  await p.evaluate(() => { window.__flSellCode = ''; });
  await p.tap('#camBtn'); await p.waitForSelector('#sellCam:not(.hidden)');
  await close();
  must(await p.evaluate(() => !window.__flSell.camOn()), 'closing the sheet stops the camera');

  step('Bangla, light and dark, keyboard open');
  await p.evaluate(async () => { await window.fl.call('local.set', { lang: 'bn' }); });
  await p.waitForFunction(() => /বিক্রি/.test((document.querySelector('#nav [data-sell]') || {}).textContent || ''), null, { timeout: 15000 });
  await p.waitForTimeout(600);
  await open();
  must((await p.getAttribute('#scan', 'placeholder')) === 'পণ্যের নাম লিখুন বা বলুন', 'Bangla placeholder');
  must(/[০-৯]/.test(await p.textContent('.qp .qp-pr')), 'prices in Bangla digits');
  for (const n of ['Egg', 'Noodles', 'Biscuit', 'চা পাতা', 'Lux soap']) await p.tap(`:is(.qp:has(.qp-nm:text-is("${n}")), .qc:has(.qc-nm:text-is("${n}")))`);
  must(/৫টি পণ্য/.test(await p.textContent('#sellCount')) && /[০-৯]/.test(await p.textContent('#rows .ci-qty')), '৫টি পণ্য, quantities in Bangla digits');
  await shot('sell-06-bn-light');
  await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await p.waitForTimeout(150);
  await shot('sell-07-bn-dark');
  await p.tap('#scan'); await p.keyboard.type('রাইস'); await p.waitForSelector('#rsNew');
  must(/নামে নতুন পণ্য যোগ করুন/.test(await p.textContent('#rsNew')), 'Bangla "add as a new product" row');
  await p.setViewportSize({ width: 360, height: 480 }); await p.waitForTimeout(400); // the keyboard takes the bottom
  must(await p.evaluate(() => document.documentElement.classList.contains('kb-open')), 'keyboard open → the dock is hidden');
  must((await clearOfDock('#rsNew, .sbox')).length === 0, 'the search box and results stay visible above the keyboard');
  await shot('sell-08-bn-dark-keyboard');
  await p.setViewportSize({ width: 360, height: 800 }); await p.waitForTimeout(300);
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  await p.evaluate(() => { window.__flSellCode = ''; });
  await p.fill('#scan', ''); await p.dispatchEvent('#scan', 'input');
  await p.tap('#camBtn'); await p.waitForSelector('#sellCam:not(.hidden)'); await p.waitForTimeout(300);
  await shot('sell-09-bn-dark-camera');
  await p.tap('#sellCam .sc-done');
  await p.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await close();

  must(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  console.log('\nALL SELL SHEET CHECKS PASSED');
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
