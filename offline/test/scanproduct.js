#!/usr/bin/env node
/*
 * Scan product (b036): two guided shots, Latin and Bangla read SEPARATELY, chips to pick from, two
 * product names, barcode memory, the shared FaceLedger catalog — at 720×1600, in airplane mode.
 * Ten drawn packs (Teer oil, ACI salt, Fresh atta, Pran juice, a biscuit, a soap, a Bangla-only pack,
 * MRP only on the back, a glossy pack, a small sachet). Real packs need a real phone; these are drawn.
 *
 * Targets (from the brief): both names right after at most 2 chip taps per row, size and MRP right on at
 * least 8 of 10, every miss shows the inline field (never a wrong value), Sell search finds either name.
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
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(path.dirname(APP), 'assets'), { recursive: true });

  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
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
  await p.waitForSelector('#obNew, .lang-card', { timeout: 60000 }); if (await p.$('.lang-card')) { await p.click('#langGo'); await p.waitForSelector('#obNew', { timeout: 20000 }); } // (a new phone: the language screen first)
  await p.addScriptTag({ path: path.join(__dirname, 'fixtures', 'packs10.js') });
  await p.evaluate(async () => {
    const c = window.fl.call;
    await c('local.set', { lang: 'en' });
    await c('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await c('auth.setupOwner', { name: 'Karim', pin: '1234', shopName: 'Karim Store' });
  });
  await p.waitForFunction(() => document.querySelector('#nav'), null, { timeout: 30000 });
  // an older product with one (Bangla) name, as saved before there were two name fields
  await p.evaluate(async () => { await window.fl.call('svc.saveProduct', { name: 'চিনি', price: 13000 }); });
  await p.evaluate(() => document.fonts.load("700 40px 'Noto Sans Bengali'", 'রাঁধুনী'));
  const openProducts = async () => { await p.click('#nav [data-tab=settings]'); await p.click('.snav [data-st=products]'); await p.waitForSelector('#addProd', { timeout: 10000 }); };
  const val = (n) => p.inputValue(`#dlg [name=${n}]`);
  // known packs skip the reading; the camera is still taught (turn the pack, or tap "Next")
  const nextUntilReview = async () => {
    for (let i = 0; i < 120 && !(await p.$('.ps-review:not(.hidden)')); i++) {
      if (await p.$('.ps-tip.turn')) { await p.waitForTimeout(1500); if (!(await p.$('.ps-review:not(.hidden)'))) await p.click('.ps-foot .ps-go').catch(() => {}); }
      await p.waitForTimeout(500);
    }
    await p.waitForSelector('.ps-review:not(.hidden)', { timeout: 5000 });
  };

  step('the one-time camera question (real camera path), the form with two names, hand-fill without the camera');
  await openProducts();
  await p.evaluate(() => window.__flNewProduct());
  await p.waitForSelector('dialog.camwhy-dlg', { timeout: 5000 });
  must(/take the product's photo, read its barcode and the words on the pack/.test(await p.textContent('dialog.camwhy-dlg')), 'Products → + asks once, with the reason, before the camera opens');
  await p.click('dialog.camwhy-dlg .cw-no');
  await p.waitForFunction(() => !document.querySelector('dialog.camwhy-dlg'));
  must(!(await p.$('dialog.pscan-dlg')) && !!(await p.$('#dlg[open] [name=nameEn]')), '"Not now" → the hand-fill form, ready to type');
  const order = await p.$$eval('#dlg label input[name]', (i) => i.map((x) => x.name));
  must(order.join() === 'nameEn,nameBn,price,cost,unit,category,stock,reorder,loose,pack,barcode,expiry', 'fields: ' + order.join(', '));
  must(/Name \(English\)/.test(await p.textContent('#dlg label[data-f=nameEn]')) && /নাম \(বাংলা\)/.test(await p.textContent('#dlg label[data-f=nameBn]')), '"Name (English)" and "নাম (বাংলা)"');
  await p.click('#dlg button.primary');
  must(/English or Bangla/.test(await p.textContent('#dlg .err')), 'at least one name is needed');
  await shot('ps2-00-add-product');
  await p.click('#psScan');
  await p.waitForSelector('dialog.camwhy-dlg'); await p.click('dialog.camwhy-dlg .cw-ok');
  await p.waitForSelector('dialog.pscan-dlg .ps-stop');
  await p.waitForFunction(() => { const v = document.querySelector('dialog.pscan-dlg video'); return v && v.videoWidth > 0; }, null, { timeout: 15000 });
  must(/Show the FRONT of the pack/.test(await p.textContent('.ps-tip')), '"Allow camera" → the camera opens: "Show the FRONT of the pack"');
  await p.click('dialog.pscan-dlg .ps-stop'); await p.waitForFunction(() => !document.querySelector('dialog.pscan-dlg'), null, { timeout: 15000 });
  must(!!(await p.$('#dlg[open] [name=nameEn]')), '"Stop & fill myself" → back to the form');
  await p.click('#dlg [data-close]'); await p.waitForFunction(() => !document.querySelector('#dlg[open]'));

  step('older products: the name moved to the field of its script; the sharing setting');
  must(await p.evaluate(async () => { const x = (await window.fl.call('svc.listProducts')).find((y) => y.name_key === 'চিনি' || y.name === 'চিনি'); return x && x.name_bn === 'চিনি' && !x.name_en; }), 'চিনি → নাম (বাংলা)');
  must(!(await p.$('#sbody .share-cat')), 'the Products list starts with its search box (no sharing box there)');
  await p.click('#nav [data-tab=settings]'); await p.click('[data-st=privacy]'); await p.waitForSelector('#sbody .share-cat');
  must(/Share product info to help other shops/.test(await p.textContent('.share-cat')) && await p.$eval('#shareCat', (b) => b.checked), '"Share product info to help other shops" in Privacy & data, on by default');
  await openProducts();

  // ---- the ten packs, all in airplane mode ----
  await ctx.setOffline(true);
  const results = [];
  for (const key of (process.env.PACKS ? process.env.PACKS.split(',') : ['teer', 'salt', 'atta', 'juice', 'biscuit', 'soap', 'bangla', 'backmrp', 'glossy', 'sachet'])) {
    step(`pack: ${key} (airplane mode)`);
    await p.evaluate((k) => window.usePack(k), key);
    const want = await p.evaluate((k) => window.PACKS10[k].want, key);
    const t0 = Date.now();
    await p.evaluate(() => window.__flNewProduct());
    await p.waitForSelector('dialog.pscan-dlg');
    if (key === 'teer') { await p.waitForTimeout(700); await shot('ps2-01-front'); }
    await p.waitForSelector('.ps-review:not(.hidden)', { timeout: 150000 }); // no auto-stop: it waits for "Use these"
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    const rv = await p.evaluate(() => {
      const row = (k) => { const r = document.querySelector(`.ps-review [data-r="${k}"]`); return { chips: [...r.querySelectorAll('.rv-chip')].map((b) => ({ v: b.dataset.v, on: b.classList.contains('on'), n: b.querySelector('i') ? b.querySelector('i').textContent : '' })), input: !!r.querySelector('.rv-in') }; };
      return { en: row('en'), bn: row('bn'), size: row('size'), mrp: row('mrp') };
    });
    // how many chip taps reach the right name (chips are whole lines as read)
    const fixName = async (k, target) => {
      const r = rv[k];
      if (!target) return { right: r.input || !r.chips.some((c) => c.on), taps: 0, how: r.input ? 'field (none on the pack)' : 'none picked' };
      if (r.input) return { right: false, taps: 0, how: 'field (not read)' };
      const picked = r.chips.filter((c) => c.on).sort((a, b) => +a.n - +b.n).map((c) => c.v).join(' ');
      if (picked.toLowerCase() === target.toLowerCase()) return { right: true, taps: 0, how: `picked "${picked}"` };
      const parts = []; let rest = target.toLowerCase();
      for (const c of r.chips.slice().sort((a, b) => b.v.length - a.v.length)) { const i = rest.indexOf(c.v.toLowerCase()); if (i >= 0) { parts.push({ v: c.v, at: target.toLowerCase().indexOf(c.v.toLowerCase()) }); rest = rest.slice(0, i) + rest.slice(i + c.v.length); } }
      if (rest.replace(/\s/g, '')) return { right: false, taps: 0, how: `picked "${picked}"; chips can't make "${target}" (${r.chips.map((c) => c.v).join(' | ')})` };
      const offs = r.chips.filter((c) => c.on), ons = parts.sort((a, b) => a.at - b.at);
      for (const c of offs) await p.click(`.ps-review [data-r="${k}"] .rv-chip[data-v="${c.v.replace(/"/g, '\\"')}"]`);
      for (const c of ons) await p.click(`.ps-review [data-r="${k}"] .rv-chip[data-v="${c.v.replace(/"/g, '\\"')}"]`);
      return { right: true, taps: offs.length + ons.length, how: `${offs.length + ons.length} taps (was "${picked}")` };
    };
    const one = (k, target, show) => {
      const r = rv[k], on = r.chips.find((c) => c.on);
      if (r.input) return { right: false, wrongShown: false, how: 'field (not found)' };
      if (on && String(on.v) === String(target)) return { right: true, wrongShown: false, how: show(on.v) };
      return { right: false, wrongShown: !!on, how: `picked ${on ? show(on.v) : 'none'}; chips ${r.chips.map((c) => show(c.v)).join(', ')}` };
    };
    const en = await fixName('en', want.en), bn = await fixName('bn', want.bn);
    const size = one('size', want.size, (v) => v), mrp = one('mrp', want.mrp, (v) => '৳' + Number(v) / 100);
    if (['teer', 'bangla', 'glossy'].includes(key)) await shot(`ps2-02-review-${key}`);
    await p.click('.ps-foot .ps-go'); // "Use these"
    await p.waitForFunction(() => !document.querySelector('dialog.pscan-dlg'), null, { timeout: 15000 });
    const form = { en: await val('nameEn'), bn: await val('nameBn'), unit: await val('unit'), price: await val('price'), cat: await val('category'), code: await val('barcode') };
    if (key === 'teer') await shot('ps2-03-form-teer');
    results.push({ key, secs, en, bn, size, mrp, form, want });
    console.log(`    ${secs}s  EN: ${en.how}  |  BN: ${bn.how}  |  size: ${size.how}  |  MRP: ${mrp.how}`);
    console.log(`    form: ${JSON.stringify(form)}`);
    if (process.env.LINES) console.log('    lines: ' + JSON.stringify(await p.evaluate(() => window.__flScanLines)));
    // the dokani checks the green fields, types what was not found and the cost, and saves
    if (want.en && !en.right) await p.fill('#dlg [name=nameEn]', want.en);
    if (want.bn && !bn.right) await p.fill('#dlg [name=nameBn]', want.bn);
    if (!want.en && (await val('nameEn'))) await p.fill('#dlg [name=nameEn]', '');
    if (!size.right) await p.fill('#dlg [name=unit]', want.size);
    if (!mrp.right) await p.fill('#dlg [name=price]', String(want.mrp / 100));
    if (key === 'teer') must((await p.getAttribute('#dlg [name=cost]', 'placeholder')) === 'Type buying price', 'cost is never filled: "Type buying price"');
    await p.fill('#dlg [name=cost]', String(Math.round(want.mrp / 100 * 0.85)));
    await p.click('#dlg button.primary');
    await p.waitForFunction(() => !document.querySelector('#dlg[open]'), null, { timeout: 10000 });
  }

  step('targets');
  const names = results.filter((r) => r.en.right && r.bn.right && r.en.taps <= 2 && r.bn.taps <= 2).length;
  const sizes = results.filter((r) => r.size.right).length, mrps = results.filter((r) => r.mrp.right).length;
  const wrongShown = results.filter((r) => r.size.wrongShown || r.mrp.wrongShown).map((r) => r.key);
  console.log(`    names right in ≤2 taps per row: ${names}/10 · size right: ${sizes}/10 · MRP right: ${mrps}/10 · a wrong size/MRP preselected: ${wrongShown.join(', ') || 'none'}`);
  fs.writeFileSync(path.join(OUT, 'scan10.json'), JSON.stringify(results, null, 1));
  must(!wrongShown.length, 'no wrong size or MRP was ever preselected (a miss shows the field instead)');
  if (!process.env.PACKS) { // (the targets need all ten)
    must(sizes >= 8 && mrps >= 8, `size and MRP right on at least 8 of 10 (${sizes}, ${mrps})`);
    must(names >= 8, `both names right after at most 2 chip taps per row on at least 8 of 10 (${names})`);
  }

  step('Sell search finds either name (English, Bangla, Banglish)');
  await ctx.setOffline(false);
  await p.click('#nav [data-sell]'); await p.waitForSelector('#dlg[open] #scan');
  const ran = new Set(results.map((r) => r.key).concat('old'));
  for (const [q, want, k] of [['teer', 'Teer Soybean Oil', 'teer'], ['সয়াবিন', 'Teer Soybean Oil', 'teer'], ['soyabin', 'Teer Soybean Oil', 'teer'], ['লাক্স', 'Lux Soft Touch Soap', 'soap'], ['holud', 'রাঁধুনী হলুদ গুঁড়া', 'bangla'], ['atta', 'Fresh Atta', 'atta'], ['আটা', 'Fresh Atta', 'atta'], ['chini', 'চিনি', 'old']]) {
    if (!ran.has(k)) continue;
    await p.fill('#scan', q); await p.waitForSelector('#pickArea .rs', { timeout: 4000 }).catch(() => {});
    const found = await p.$$eval('#pickArea .rs', (r) => r.map((x) => x.querySelector('.rs-nm').textContent + ' / ' + (x.querySelector('.rs-alt') ? x.querySelector('.rs-alt').textContent : '')));
    must(found.some((f) => f.toLowerCase().includes(want.toLowerCase())), `"${q}" finds ${want}`);
  }
  await p.fill('#scan', ran.has('teer') ? 'সয়াবিন' : 'chini'); await p.waitForSelector('#pickArea .rs');
  await shot('ps2-04-sell-search');
  await p.evaluate(() => document.querySelector('#dlg .sheet-x').click());
  await p.waitForFunction(() => !document.querySelector('#dlg[open]'), null, { timeout: 6000 });

  step('barcode memory: the same pack again → both names, size and MRP at once (no reading)');
  await openProducts();
  await p.evaluate(async () => { const x = (await window.fl.call('svc.listProducts')).find((y) => y.name_en === 'Fresh Atta'); await window.fl.call('svc.deleteProduct', { id: x.id }); });
  await p.evaluate(() => { window.usePack('atta'); window.__flScanFrame = () => window.packSide('atta', 'back', 720); window.__stillAsked = false; window.__flScanStill = () => { window.__stillAsked = true; return null; }; });
  await p.evaluate(() => window.__flNewProduct());
  await nextUntilReview();
  must(/From a pack you saved before/.test(await p.textContent('.ps-review')) && !(await p.evaluate(() => window.__stillAsked)), 'known barcode: filled from memory, nothing read from photos');
  must(await p.$eval('.ps-review [data-r="bn"] .rv-chip.on', (b) => b.dataset.v === 'ফ্রেশ আটা') && await p.$eval('.ps-review [data-r="mrp"] .rv-chip.on', (b) => b.dataset.v === '13000'), 'both names, size and MRP offered (the dokani still confirms)');
  await p.click('.ps-foot .ps-go'); await p.waitForFunction(() => !document.querySelector('dialog.pscan-dlg'));
  must((await val('nameEn')) === 'Fresh Atta' && (await val('nameBn')) === 'ফ্রেশ আটা' && (await val('unit')) === '2 kg', 'the form has them, marked auto');
  await p.click('#dlg [data-close]'); await p.waitForFunction(() => !document.querySelector('#dlg[open]'));

  step('shared catalog: a barcode other shops know → filled at once; sharing sends only product info');
  srv.catalog.set('8941100511992', new Map([['other', { barcode: '8941100511992', name_en: 'Fresh Super Salt', name_bn: 'ফ্রেশ সুপার লবণ', size: '1 kg', mrp: 4000, category: 'Sugar & salt' }]]));
  await p.evaluate(() => { window.PACKS10.salt.code = '8941100511992'; window.usePack('salt'); window.__flScanFrame = () => window.packSide('salt', 'back', 720); window.__flScanStill = () => null; });
  await p.evaluate(() => window.__flNewProduct());
  await nextUntilReview();
  must(/From the FaceLedger catalog/.test(await p.textContent('.ps-review')) && await p.$eval('.ps-review [data-r="en"] .rv-chip.on', (b) => b.dataset.v === 'Fresh Super Salt'), 'from the catalog: "Fresh Super Salt / ফ্রেশ সুপার লবণ"');
  await shot('ps2-05-catalog');
  await p.click('.ps-foot .ps-go'); await p.waitForFunction(() => !document.querySelector('dialog.pscan-dlg'));
  await p.fill('#dlg [name=cost]', '35'); await p.click('#dlg button.primary'); await p.waitForFunction(() => !document.querySelector('#dlg[open]'), null, { timeout: 10000 });
  await p.waitForTimeout(800);
  const shares = srv.requests.filter((r) => r.path === '/api/v1/catalog/share').map((r) => r.body);
  must(shares.length >= 1 && shares.every((b) => Object.keys(b).join() === 'item' && Object.keys(b.item).every((k) => ['barcode', 'name_en', 'name_bn', 'size', 'mrp', 'category'].includes(k))), `shared: only barcode, names, size, MRP, category (${shares.length} sent)`);
  must(results.every((r) => shares.some((b) => b.item.barcode === r.form.code || !r.form.code)), 'the packs saved in airplane mode were shared once back online');
  must(!/data:image|"cost"|Karim|customer/.test(JSON.stringify(shares)), 'no photo, cost, shop or customer data in what was shared');
  await p.click('#nav [data-tab=settings]'); await p.click('[data-st=privacy]'); await p.waitForSelector('#shareCat');
  await p.click('#shareCat'); await p.waitForTimeout(500);
  const before = srv.requests.length;
  await p.evaluate(async () => { await window.fl.call('catalog.share', { barcode: '8941100500019', nameEn: 'X' }); await window.fl.call('catalog.lookup', { code: '8941100500019' }); });
  must(!srv.requests.slice(before).some((r) => /catalog/.test(r.path)), 'sharing turned off → nothing goes to the catalog');

  step('privacy and errors');
  const hosts = [...new Set(net.map((u) => new URL(u).origin))];
  must(hosts.every((h) => h === srv.url), 'the page talked to the FaceLedger server only (' + (hosts.join(', ') || 'none') + ')');
  must(srv.requests.filter((r) => r.path === '/api/v1/sync').every((r) => JSON.stringify((r.body || {}).changes || []) === '[]'), 'check-ins still send "changes": []');
  must(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  console.log('\nALL SCAN PRODUCT CHECKS PASSED');
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
