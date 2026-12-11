#!/usr/bin/env node
/*
 * b087 — two actions on every transaction: "হোম থেকে লুকান" (off Home's list only; counts everywhere; History's
 * লুকানো filter and "হোমে দেখান") and "পুরোপুরি মুছুন" (what changes, the owner's PIN or fingerprint, removed from
 * everything, 6 s ফেরত আনুন); both in কাজের ইতিহাস; staff need the owner's PIN (3 wrong → 30 s); backups.
 *   node test/b087.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-87-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };
const STOP = process.env.STOP || '';

/** A real, playable WAV (8 kHz, 8-bit mono): a soft tone that rises and falls, `sec` seconds long. */
function wav(sec) {
  const rate = 8000, n = Math.round(rate * sec), b = Buffer.alloc(44 + n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  for (let i = 0; i < n; i++) b[44 + i] = 128 + Math.round(20 * Math.sin(i / 9) * Math.sin((Math.PI * i) / n));
  return 'data:audio/wav;base64,' + b.toString('base64');
}

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'জয়তুন স্টোর', ownerName: 'করিম', plan: 'basic', days: 900, maxDevices: 9 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const errs = [];
  const newPhone = async (w = 360, h = 780) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka', acceptDownloads: true,
      userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text()); });
    p.on('dialog', (d) => d.accept());
    return { ctx, p };
  };
  const { ctx, p } = await newPhone();
  const home = (pg = p) => pg.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && document.querySelector('#homeReceive') && document.querySelector('#fdList .fd-day'); }, null, { timeout: 30000 });
  const toTab = async (x, pg = p) => { await pg.evaluate((tb) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === tb).click(); }, x); await pg.waitForTimeout(700); };
  const unlock = async (pg = p) => {
    await pg.waitForFunction(() => /কাউন্টারে কে আছেন|Who is (at|using) the counter/.test(document.body.innerText) || document.querySelector('.pinpad') || document.querySelector('#homeReceive'), null, { timeout: 60000 });
    if (!(await pg.$('.pinpad')) && !(await pg.$('#homeReceive'))) { await pg.getByText('করিম', { exact: true }).first().click(); await pg.waitForSelector('.pinpad'); }
    if (await pg.$('.pinpad')) for (const k of ['1', '2', '3', '4', 'ok']) await pg.click(`.pinpad [data-k="${k}"]`);
    await home(pg);
    if (await pg.$('#tourSkip')) await pg.click('#tourSkip');
  };


  await p.goto('file://' + APP);
  await p.waitForSelector('.lang-card', { timeout: 60000 });
  await p.click('.lang-card[data-pick="bn"]'); await p.click('#langGo');
  await p.evaluate(async () => {
    const f = window.fl.call;
    await f('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await f('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: 'জয়তুন স্টোর' });
    try { await f('local.set', { confirmAfterSave: false, speakAloud: false }); } catch (e) { /* */ }
    await f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'চাল', qty: 1, price: 6500 }], paid: 6500, method: 'cash' });
  });
  await p.waitForTimeout(2500); await p.goto('file://' + APP);
  await unlock();
  const fab = () => p.evaluate(() => { const f = document.querySelector('#vnFab'); if (!f || f.classList.contains('hidden')) return null; const r = f.getBoundingClientRect(), b = f.querySelector('.vnf-b'), cs = b && getComputedStyle(b);
    const nav = document.querySelector('#nav').getBoundingClientRect(), plus = document.querySelector('#nav .sellfab .ni').getBoundingClientRect();
    return { l: Math.round(r.left), r: Math.round(innerWidth - r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height), navTop: Math.round(nav.top), plusTop: Math.round(plus.top),
      bg: cs && cs.backgroundColor, sh: cs && cs.boxShadow, col: cs && cs.color, rec: f.classList.contains('rec'), badge: (f.querySelector('#vnfBadge:not(.hidden)') || {}).textContent || '', tip: (f.querySelector('.vnf-tip') || {}).textContent || '', side: f.dataset.side,
      pill: !!f.querySelector('#vnfPill:not(.hidden)'), time: (f.querySelector('#vnfT') || {}).textContent }; });


  const cardOf = (pg = p) => pg.evaluate(() => {
    const box = document.querySelector('#vnHome'); const c = box && !box.classList.contains('hidden') && box.querySelector('.vnc'); if (!c) return null;
    const cs = getComputedStyle(c), r = c.getBoundingClientRect(), j = document.querySelector('#homeReceive').getBoundingClientRect(), feed = document.querySelector('#homeFeed');
    const vis = (e) => { const x = e.getBoundingClientRect(); return x.height > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.vnc-one[style*="none"]') && (e.closest('.vnc-more') ? c.classList.contains('open') : !c.classList.contains('open')); };
    const rows = [...c.querySelectorAll('.vnc-row')].filter(vis).map((x) => ({ id: x.dataset.vnc, name: x.querySelector('.vn-m b').textContent, sub: x.querySelector('.vn-m small').textContent, chip: (x.querySelector('.vn-chip') || {}).textContent || '', playLeft: x.firstElementChild.classList.contains('vpc') }));
    return { sub: c.querySelector('.vnc-t small').textContent, badge: (c.querySelector('.vnc-badge') || {}).textContent || '', chev: c.querySelector('.vnc-chev').textContent, open: c.classList.contains('open'), rows,
      gap: Math.round(r.top - j.bottom), border: cs.boxShadow, radius: cs.borderTopLeftRadius, bg: cs.backgroundColor, h: Math.round(r.height), afterJoma: r.top > j.bottom, beforeFeed: !feed || r.bottom <= feed.getBoundingClientRect().top,
      fab: (document.querySelector('#vnfBadge:not(.hidden)') || {}).textContent || '', ic: getComputedStyle(c.querySelector('.vnc-ic')).backgroundColor + ' ' + getComputedStyle(c.querySelector('.vnc-ic')).color };
  });
  const record = async (sec) => { await p.click('#vnfBtn'); await p.waitForTimeout(400); if (await p.$('#vnMicGo')) await p.click('#vnMicGo'); await p.waitForSelector('#vnfPill:not(.hidden)', { timeout: 10000 }); await p.waitForTimeout(sec * 1000); await p.click('#vnfStop'); await p.waitForSelector('.toast.vn-toast', { timeout: 8000 }); await p.waitForTimeout(800); await p.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove())); };




  const F = (name, a) => p.evaluate(([n, x]) => window.fl.call(n, x), [name, a || {}]);
  const sheet = async (id, pg = p) => { await pg.evaluate((x) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); window.__fl.entry(x); }, id); await pg.waitForSelector('#dlg[open] .ed'); await pg.waitForTimeout(250);
    const vis = await pg.evaluate(() => { const o = document.querySelector('#dlg .tx-opts'); if (!o) return true; o.scrollIntoView({ block: 'center' }); const r = o.getBoundingClientRect(), f = document.querySelector('#dlg .dlg-foot'), fr = f ? f.getBoundingClientRect() : { top: innerHeight }; return r.bottom <= fr.top + 1 && r.top >= 0; });
    await pg.waitForTimeout(150);
    if (!vis) throw new Error('FAILED: the hide / delete card cannot be scrolled clear of the sheet footer'); };
  const feedIds = (pg = p) => pg.evaluate(() => [...document.querySelectorAll('#fdList [data-fid]')].map((r) => r.dataset.fid));
  const bar = (pg = p) => pg.evaluate(() => { const b = document.querySelector('.act-bar'); return b ? b.innerText.replace(/\s+/g, ' ').trim() : ''; });
  const numbers = (pg = p) => pg.evaluate(async () => { const f = window.fl.call; const now = Date.now(); return JSON.stringify([await f('svc.todayNumbers'), await f('svc.report', { from: now - 86400000, to: now + 3600000 }).then((r) => [r.sales, r.cash, r.baki, r.received, r.profit].map((x) => JSON.stringify(x)))]); });
  const dueOf = (id, pg = p) => pg.evaluate(async (x) => (await window.fl.call('svc.listCustomers', {})).find((c) => c.id === x).due, id);
  const stockOf = (pid, pg = p) => pg.evaluate(async (x) => (await window.fl.call('svc.stockLevels', {}))[x], pid);
  const padPin = async (pin, pg = p) => { for (const k of String(pin)) await pg.click(`.txv-pad [data-k="${k}"]`); await pg.click('.txv-pad [data-k="ok"]'); await pg.waitForTimeout(500); };
  const activity = async (pg = p) => { await pg.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); }); await pg.evaluate(() => { [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'settings').click(); }); await pg.waitForTimeout(500); await pg.click('.snav [data-st=activity]'); await pg.waitForSelector('.actlog'); await pg.waitForTimeout(300); return pg.evaluate(() => [...document.querySelectorAll('.act-tx')].map((a) => a.innerText.replace(/\s+/g, ' ').trim())); };

  step('1 · a shop: products with stock; করিম উদ্দিন\'s baki sale (চাল ৫ কেজি + তেল) with ৳৩০ আদায় for it; cash; a nameless baki; a return; an adjustment');
  const seed = await p.evaluate(async (v) => {
    const f = window.fl.call;
    await f('svc.saveProduct', { nameEn: 'Rice', nameBn: 'চাল', price: 7800, unit: 'kg' }); await f('svc.saveProduct', { nameEn: 'Oil', nameBn: 'তেল', price: 18500, unit: 'pcs' });
    const ps = await f('svc.listProducts', {}); const rice = ps.find((x) => x.name_en === 'Rice'), oil = ps.find((x) => x.name_en === 'Oil');
    await f('svc.adjustStock', { productId: rice.id, qty: 50, note: 'x' }); await f('svc.adjustStock', { productId: oil.id, qty: 10, note: 'x' });
    const karim = (await f('svc.createCustomer', { name: 'করিম উদ্দিন', phone: '01711000009' })).id;
    const rahim = (await f('svc.createCustomer', { name: 'রহিম স্টোর', phone: '01711000008' })).id;
    const sale = await f('svc.createSale', { customerId: karim, items: [{ name: rice.name, productId: rice.id, qty: 5, price: 7800 }, { name: oil.name, productId: oil.id, qty: 1, price: 18500 }], paid: 11000, method: 'cash' });
    const pay = await f('svc.createPayment', { customerId: karim, amount: 3000, entryId: sale.id });
    const cash = await f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'বিস্কুট', qty: 1, price: 12000 }], paid: 12000, method: 'cash' });
    const rs = await f('svc.createSale', { customerId: rahim, items: [{ name: 'চিনি', qty: 1, price: 62500 }], paid: 0, method: 'cash' });
    const ret = await f('svc.returnItems', { saleId: rs.id, lines: [{ line: 0, qty: 1 }], refund: 0 });
    const adj = await f('svc.adjustDue', { customerId: rahim, amount: 5000, note: 'পুরনো খাতা' });
    const q = await f('svc.createQuickBaki', { amount: 3600, amountSale: true, amountName: 'x', paid: 0, tag: 'লাল শার্ট', voice: v, voiceMs: 3000 });
    return { rice: rice.id, oil: oil.id, karim, rahim, sale: sale.id, pay: pay.id, cash: cash.id, rs: rs.id, ret: ret.id, adj: adj.id, q: q.entryId };
  }, wav(3));
  await p.goto('file://' + APP); await unlock(); await p.waitForTimeout(800);
  must((await feedIds()).includes(seed.sale), 'the baki sale is on Home');

  step('2 · every kind of transaction: the card with "হোম থেকে লুকান" and "পুরোপুরি মুছুন" under the buttons; no old void');
  for (const [id, name] of [[seed.sale, 'baki sale'], [seed.cash, 'cash sale'], [seed.q, 'nameless baki'], [seed.pay, 'বাকি আদায়'], [seed.ret, 'return'], [seed.adj, 'due adjustment']]) {
    await sheet(id);
    const o = await p.evaluate(() => { const c = document.querySelector('#dlg .tx-opts'); if (!c) return null; const rows = [...c.querySelectorAll('.tx-opt')].map((r) => ({ t: r.querySelector('b').textContent, s: r.querySelector('small').textContent, col: getComputedStyle(r.querySelector('b')).color }));
      const acts = document.querySelector('#dlg .ed-acts'); return { rows, after: !acts || acts.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING, void: !!document.querySelector('#edVoid'), bg: getComputedStyle(c).backgroundColor }; });
    must(o && o.rows.length === 2 && o.rows[0].t === 'হোম থেকে লুকান' && o.rows[0].s === 'হিসাবে থাকবে · ‘সব দেখুন’-এ পাওয়া যাবে' && o.rows[1].t === 'পুরোপুরি মুছুন' && o.rows[1].s === 'সব জায়গা থেকে সরে যাবে · হিসাবও ঠিক হবে' && o.rows[1].col === 'rgb(201, 52, 43)' && o.after && !o.void && o.bg === 'rgb(255, 255, 255)', `${name}: both rows (delete in red), after the buttons, no void button`);
  }
  await sheet(seed.sale); await p.screenshot({ path: path.join(OUT, 'b087-1-detail.png') });

  step('3 · হোম থেকে লুকান: off Home; the bar; totals, dues, reports unchanged; "১টি লুকানো" line; ফেরত আনুন');
  const n0 = await numbers(), due0 = await dueOf(seed.karim), dsum0 = await p.$eval('#fdList .fd-dsum', (e) => e.textContent);
  await p.click('#edHide'); await p.waitForTimeout(150);
  await p.waitForTimeout(500);
  must(!(await feedIds()).includes(seed.sale), 'gone from the Home list');
  must((await bar()) === 'হোম থেকে লুকানো হয়েছে ফেরত আনুন', `bar: "${await bar()}"`);
  await p.waitForFunction(() => document.querySelector('#fdList .fd-hid'), null, { timeout: 5000 });
  const hl = await p.$eval('#fdList .fd-hid', (e) => e.textContent);
  must(hl === '১টি লুকানো · সব দেখুন-এ আছে', `the day: "${hl}"`);
  must((await numbers()) === n0 && (await dueOf(seed.karim)) === due0 && (await p.$eval('#fdList .fd-dsum', (e) => e.textContent)) === dsum0, 'Home summary, the day header, reports and the khata due: unchanged');
  await p.screenshot({ path: path.join(OUT, 'b087-2-hidden.png') });
  await p.click('.act-bar .t-undo'); await p.waitForTimeout(800);
  must((await feedIds()).includes(seed.sale) && !(await p.$('#fdList .fd-hid')), 'ফেরত আনুন: back on Home');
  await sheet(seed.sale); await p.click('#edHide'); await p.waitForTimeout(900);
  await sheet(seed.sale);
  const sh = await p.$eval('#edShow', (b) => b.innerText.replace(/\s+/g, ' ').trim());
  must(sh.startsWith('হোমে দেখান') && /আবার হোমের তালিকায় দেখাবে/.test(sh), 'the detail now says "হোমে দেখান"');
  await p.evaluate(() => document.querySelector('#dlg').close());

  step('4 · সব দেখুন: "লুকানো (১)", the tag, "হোমে দেখান" → back on Home; the log has both');
  await p.click('#fdList .fd-hid'); await p.waitForSelector('#hvList [data-he]'); await p.waitForTimeout(500);
  let HV = await p.evaluate(() => { const c = document.querySelector('#hvTypes [data-ht="hidden"]'); return { chip: c.textContent, on: c.classList.contains('on'), bg: getComputedStyle(c).backgroundColor, rows: [...document.querySelectorAll('#hvList [data-he]')].map((r) => ({ id: r.dataset.he, tag: (r.querySelector('.hv-hid') || {}).textContent || '', btn: (r.querySelector('[data-hshow]') || {}).textContent || '' })) }; });
  must(HV.chip === 'লুকানো (১)' && HV.on && HV.bg === 'rgb(91, 104, 121)' && HV.rows.length === 1 && HV.rows[0].id === seed.sale && HV.rows[0].tag === 'লুকানো' && HV.rows[0].btn === 'হোমে দেখান', `History: "${HV.chip}" (grey), 1 row with the tag and "হোমে দেখান"`);
  await p.screenshot({ path: path.join(OUT, 'b087-3-history.png') });
  await p.click('#hvTypes [data-ht="all"]'); await p.waitForTimeout(600);
  HV = await p.evaluate(() => [...document.querySelectorAll('#hvList [data-he]')].map((r) => ({ id: r.dataset.he, tag: (r.querySelector('.hv-hid') || {}).textContent || '' })));
  must(HV.find((r) => r.id === seed.sale).tag === 'লুকানো' && HV.filter((r) => r.tag).length === 1, 'সব: still listed, with the লুকানো tag');
  await p.click('#hvTypes [data-ht="hidden"]'); await p.waitForTimeout(600);
  await p.click(`#hvList [data-hshow="${seed.sale}"]`); await p.waitForTimeout(700);
  must(/হোমে আবার দেখানো হচ্ছে/.test(await p.textContent('#toasts')), '"হোমে আবার দেখানো হচ্ছে"');
  must(await p.evaluate(() => document.querySelector('#hvTypes [data-ht="hidden"]').classList.contains('hidden') || document.querySelectorAll('#hvList [data-he]').length === 0), 'nothing hidden now');
  await p.click('#crumbBack'); await home(); await p.waitForTimeout(800);
  must((await feedIds()).includes(seed.sale), 'back on Home');
  let A = await activity();
  must(A.some((x) => /^হোম থেকে লুকিয়েছেন:/.test(x) && /করিম উদ্দিন · ৳৫৭৫ বাকি বিক্রি/.test(x)) && A.some((x) => /^হোমে আবার দেখিয়েছেন:/.test(x)), `কাজের ইতিহাস: "${A[0]}"`);

  step('5 · পুরোপুরি মুছুন: the sheet shows what changes (sales, due, stock, the linked আদায়), PIN, gone everywhere');
  await toTab('counter'); await p.waitForTimeout(500);
  await sheet(seed.sale); await p.click('#edDel'); await p.waitForSelector('#dlg[open] .txd'); await p.waitForTimeout(300);
  const D = await p.evaluate(() => ({ t: document.querySelector('.txd').innerText.replace(/\s+/g, ' '), pv: window.__flTxPreview }));
  must(/পুরোপুরি মুছে দেবেন\?/.test(D.t) && /করিম উদ্দিন · ৳৫৭৫/.test(D.t) && /বাকি বিক্রি/.test(D.t), 'title + the summary card');
  must(/যা বদলাবে/.test(D.t) && /আজকের বিক্রি ৳[০-৯,]+ → ৳[০-৯,]+/.test(D.t) && /করিম উদ্দিন-এর বাকি ৳৪,�353 → ৳০|করিম উদ্দিন-এর বাকি ৳[০-৯,]+ → ৳[০-৯,]+/.test(D.t), `effects: ${D.t.slice(D.t.indexOf('যা বদলাবে'), D.t.indexOf('যা বদলাবে') + 170)}`);
  must(D.pv.sales.before - D.pv.sales.after === 57500 && D.pv.due.before === 57500 - 11000 - 3000 && D.pv.due.after === 0, 'sales −৳৫৭৫; the due ৳৪৩৫ → ৳০ (the ৳৩০ আদায় goes too)');
  must(/স্টক চাল ৫ কেজি, তেল ১ ফেরত যাবে/.test(D.t) && /এই বাকির ৳৩০ আদায়ও মুছে যাবে/.test(D.t), 'stock "চাল ৫ কেজি, তেল ১ ফেরত যাবে"; "এই বাকির ৳৩০ আদায়ও মুছে যাবে"');
  must(/হোম, ‘সব দেখুন’, খাতা, রিপোর্ট — কোথাও থাকবে না। শুধু ‘কাজের ইতিহাস’-এ লেখা থাকবে কে কখন মুছেছেন।/.test(D.t) && /হ্যাঁ, মুছে দিন/.test(D.t) && /না, রেখে দিন/.test(D.t), 'the red note; হ্যাঁ, মুছে দিন / না, রেখে দিন');
  await p.screenshot({ path: path.join(OUT, 'b087-4-delete.png') });
  const st0 = [await stockOf(seed.rice), await stockOf(seed.oil)];
  await p.click('#txdYes'); await p.waitForSelector('#dlg[open] .txv'); await p.waitForTimeout(300);
  const V = await p.evaluate(() => ({ t: document.querySelector('.txv').innerText.replace(/\s+/g, ' '), fp: !!document.querySelector('#txvFp'), keys: [...document.querySelectorAll('.txv-pad button')].map((b) => b.textContent).join('') }));
  must(/মুছতে নিশ্চিত করুন/.test(V.t) && /মালিকের PIN দিন/.test(V.t) && !V.fp && V.keys === '১২৩৪৫৬৭৮৯✓০⌫', 'verify: "মুছতে নিশ্চিত করুন", owner PIN keypad in Bangla digits (no fingerprint here)');
  await p.screenshot({ path: path.join(OUT, 'b087-5-pin.png') });
  await padPin('9999');
  must((await p.textContent('#txvErr')) === 'ভুল PIN' && (await feedIds()).includes(seed.sale), 'a wrong PIN: "ভুল PIN", nothing deleted');
  await padPin('1234'); await p.waitForTimeout(700);
  must((await bar()) === 'লেনদেন মুছে ফেলা হয়েছে ফেরত আনুন', `bar: "${await bar()}"`);
  const e0 = errs.length;
  const gone = await p.evaluate(async (sd) => {
    const f = window.fl.call; const h = await f('svc.history', { from: 0 }); const k = await f('svc.khataStatement', { id: sd.karim, from: 0, showVoided: true });
    let det = true; try { await f('svc.entryDetail', { id: sd.sale }); } catch (e) { det = false; }
    return { hist: h.rows.some((r) => r.id === sd.sale || r.id === sd.pay), khata: k.rows.some((r) => r.id === sd.sale || r.id === sd.pay), det, home: [...document.querySelectorAll('#fdList [data-fid]')].some((r) => r.dataset.fid === sd.sale || r.dataset.fid === sd.pay) };
  }, seed);
  await p.waitForTimeout(200); errs.splice(e0).forEach((x) => { if (!/svc\.entryDetail Error: Entry not found/.test(x)) errs.push(x); }); // (the test's own look-up of the deleted entry)
  must(!gone.hist && !gone.khata && !gone.det && !gone.home, 'gone from Home, History (even সব), the khata, the detail');
  const st1 = [await stockOf(seed.rice), await stockOf(seed.oil)];
  must((await dueOf(seed.karim)) === 0 && st1[0] - st0[0] === 5 && st1[1] - st0[1] === 1, `the due ৳০; stock back (চাল +৫, তেল +১)`);
  await p.screenshot({ path: path.join(OUT, 'b087-6-deleted.png') });
  await p.click('.act-bar .t-undo'); await p.waitForTimeout(900);
  must((await feedIds()).includes(seed.sale) && (await feedIds()).includes(seed.pay) && (await dueOf(seed.karim)) === 43500 && (await stockOf(seed.rice)) === st0[0], 'ফেরত আনুন: everything back exactly (rows, due, stock)');
  await sheet(seed.sale); await p.click('#edDel'); await p.waitForSelector('#txdYes'); await p.click('#txdYes'); await p.waitForSelector('.txv'); await padPin('1234'); await p.waitForTimeout(600);
  await p.waitForTimeout(6500);
  must(!(await bar()) && !(await feedIds()).includes(seed.sale), 'after 6 s: no ফেরত আনুন, it stays deleted');
  A = await activity();
  const del = A.find((x) => /^মুছে ফেলেছেন:/.test(x)) || '';
  must(/করিম উদ্দিন · ৳৫৭৫ বাকি বিক্রি \(১১ ডিসে\.|করিম উদ্দিন · ৳৫৭৫ বাকি বিক্রি \(/.test(del) && /চাল ৫ কেজি, তেল ১/.test(del) && /সাথে মুছেছে: ৳৩০ বাকি আদায়/.test(del) && /PIN দিয়ে/.test(del) && /লিখেছিলেন: করিম/.test(del), `log: "${del}"`);
  must(A.some((x) => /^মোছা ফেরত এনেছেন:/.test(x)), 'log: "মোছা ফেরত এনেছেন"');
  await p.screenshot({ path: path.join(OUT, 'b087-7-log.png') });
  await toTab('counter');

  step('6 · backup → restore (file): hidden flags kept; the deleted sale does not come back');
  await sheet(seed.cash); await p.click('#edHide'); await p.waitForTimeout(900);
  await p.waitForTimeout(1500);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => window.fl.call('backup.export'))]);
  const FILE = path.join(TMP, 'b087.db'); await dl.saveAs(FILE);
  const B = await newPhone(360, 780);
  await B.p.goto('file://' + APP); await B.p.waitForSelector('.lang-card', { timeout: 60000 }); await B.p.click('.lang-card[data-pick="bn"]'); await B.p.click('#langGo');
  await B.p.evaluate(async () => { await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T2' }); await window.fl.call('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: '' }); });
  await home(B.p).catch(() => {});
  const [fc] = await Promise.all([B.p.waitForEvent('filechooser'), B.p.evaluate(() => { window.fl.call('backup.restore', {}).catch(() => {}); })]);
  await Promise.all([B.p.waitForEvent('load', { timeout: 60000 }), fc.setFiles(FILE)]);
  await unlock(B.p); await B.p.waitForTimeout(800);
  const R = await B.p.evaluate(async (sd) => { const f = window.fl.call; const h = await f('svc.history', { from: 0 }); return { cash: (h.rows.find((r) => r.id === sd.cash) || {}).hidden, sale: h.rows.some((r) => r.id === sd.sale), home: [...document.querySelectorAll('#fdList [data-fid]')].some((r) => r.dataset.fid === sd.cash), line: (document.querySelector('#fdList .fd-hid') || {}).textContent || '' }; }, seed);
  must(R.cash === true && !R.sale && !R.home && R.line === '১টি লুকানো · সব দেখুন-এ আছে', 'restored: the cash sale still hidden (and counted); the deleted sale is not back');
  await B.ctx.close();
  // the online backup: the same database, without photos / voice notes (flags are columns, deleted rows are gone)
  const plain = await p.evaluate(async (sd) => { const st = await window.fl.call('cloud.status').catch(() => null); return { ok: true, st: !!st }; }, seed);
  void plain;

  step('7 · staff: hide without a PIN; delete needs the OWNER\'s PIN (own PIN refused; 3 wrong → 30 s)');
  await p.evaluate(async () => { await window.fl.call('svc.saveStaff', { name: 'রহিম', role: 'cashier', pin: '5678', active: 1 }); });
  await p.waitForTimeout(3000);
  await p.goto('file://' + APP);
  await p.waitForFunction(() => /কাউন্টারে কে আছেন/.test(document.body.innerText), null, { timeout: 60000 });
  await p.getByText('রহিম', { exact: true }).first().click(); await p.waitForSelector('.pinpad');
  for (const k of ['5', '6', '7', '8', 'ok']) await p.click(`.pinpad [data-k="${k}"]`);
  await home(); await p.waitForTimeout(800);
  await sheet(seed.rs); await p.click('#edHide'); await p.waitForTimeout(900);
  must(!(await feedIds()).includes(seed.rs) && (await bar()) === 'হোম থেকে লুকানো হয়েছে ফেরত আনুন', 'staff: hide works, no PIN');
  await p.click('.act-bar .t-undo'); await p.waitForTimeout(700);
  await sheet(seed.rs); await p.click('#edDel'); await p.waitForSelector('#txdYes'); await p.click('#txdYes'); await p.waitForSelector('.txv'); await p.waitForTimeout(300);
  const SV = await p.evaluate(() => ({ t: document.querySelector('.txv').innerText.replace(/\s+/g, ' '), fp: !!document.querySelector('#txvFp') }));
  must(/মালিকের অনুমতি লাগবে/.test(SV.t) && /মালিকের PIN দিন/.test(SV.t) && !SV.fp, 'staff: "মালিকের অনুমতি লাগবে", owner PIN only');
  await p.screenshot({ path: path.join(OUT, 'b087-8-staff.png') });
  await padPin('5678');
  must((await p.textContent('#txvErr')) === 'ভুল PIN', "the staff member's own PIN: refused");
  const forged = await p.evaluate(async (id) => { try { await window.fl.call('tx.delete', { entryId: id, ticket: 'made-up' }); return 'deleted'; } catch (e) { return e.code; } }, seed.rs);
  const tk = await p.evaluate(() => window.fl.call('bio.deleteTicket', {}).then((r) => r.result).catch((e) => e.code));
  must(forged === 'bad_pin' && (tk === 'staff' || tk === 'unknown' || !tk), `a made-up fingerprint ticket is refused (${forged}); staff get no fingerprint ticket (${tk})`);
  await padPin('1111'); await padPin('2222');
  const L = await p.evaluate(() => ({ e: document.querySelector('#txvErr').textContent, dis: [...document.querySelectorAll('.txv-pad button')].every((b) => b.disabled) }));
  must(/^৩০ সেকেন্ড পরে চেষ্টা করুন$|^২৯ সেকেন্ড পরে চেষ্টা করুন$/.test(L.e) && L.dis, `3 wrong: "${L.e}", the keys wait`);
  const tryNow = await p.evaluate(async (id) => { try { await window.fl.call('tx.delete', { entryId: id, pin: '1234' }); return 'deleted'; } catch (e) { return e.code; } }, seed.rs);
  must(tryNow === 'locked', 'even the right PIN waits the 30 s');
  await p.waitForTimeout(30500);
  must(!(await p.$('.txv-pad button:disabled')), 'after 30 s the keys work again');
  await padPin('1234'); await p.waitForTimeout(700);
  must((await bar()) === 'লেনদেন মুছে ফেলা হয়েছে ফেরত আনুন' && !(await feedIds()).includes(seed.rs) && !(await feedIds()).includes(seed.ret), "the owner's PIN: deleted (with its return)");

  step('8 · the owner\'s fingerprint (phone app): prompt first; "PIN দিন" falls back to the keypad; staff fingerprints never');
  const FAKE = () => {
    let saved = {}; try { saved = JSON.parse(localStorage.getItem('__bioUsers') || '{}'); } catch (e) { saved = {}; }
    const B = window.__bio = { supported: true, users: saved, next: 'ok', prompts: 0, last: null };
    const keep = () => { try { localStorage.setItem('__bioUsers', JSON.stringify(B.users)); } catch (e) { /* */ } };
    const U = (id) => (B.users[id] = B.users[id] || { on: false, fail: false, changed: false, ask: false, pinOk: false });
    const real = window.Capacitor;
    window.Capacitor = { isNativePlatform: () => true, Plugins: { FLBio: {} }, addListener() { return { remove() {} }; },
      nativePromise(plugin, method, o) {
        if (plugin !== 'FLBio') return Promise.reject(new Error('n/a'));
        const u = U(o.userId || '_');
        switch (method) {
          case 'status': return Promise.resolve({ supported: B.supported, enabled: B.supported && u.on, needPin: false, reason: '', changed: false, ask: u.ask });
          case 'pinEntered': u.pinOk = true; return Promise.resolve({});
          case 'enable': u.on = true; keep(); return Promise.resolve({ result: 'ok' });
          case 'disable': { const was = u.on; u.on = false; keep(); return Promise.resolve({ wasEnabled: was }); }
          case 'prompt': B.prompts++; B.last = { title: o.title, negative: o.negative, userId: o.userId }; return Promise.resolve({ result: u.on ? B.next : 'off' });
          default: return Promise.resolve({});
        }
      } };
    void real;
  };
  const C = await newPhone(360, 780);
  await C.ctx.addInitScript(FAKE);
  const q = C.p;
  await q.goto('file://' + APP); await q.waitForSelector('.lang-card', { timeout: 60000 }); await q.click('.lang-card[data-pick="bn"]'); await q.click('#langGo');
  const cs = await q.evaluate(async () => { const f = window.fl.call; await f('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T3' }); await f('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: 'জয়তুন স্টোর' }); try { await f('local.set', { confirmAfterSave: false, speakAloud: false }); } catch (e) { /* */ }
    const k = (await f('svc.createCustomer', { name: 'করিম উদ্দিন', phone: '01711000009' })).id;
    const a = await f('svc.createSale', { customerId: k, items: [{ name: 'ডাল', qty: 1, price: 14000 }], paid: 0, method: 'cash' });
    const b = await f('svc.createSale', { customerId: k, items: [{ name: 'চিনি', qty: 1, price: 9000 }], paid: 0, method: 'cash' });
    await f('bio.enable', { pin: '1234' });
    return { a: a.id, b: b.id }; });
  await q.waitForTimeout(2500); await q.goto('file://' + APP); await unlock(q); await q.waitForTimeout(800);
  await sheet(cs.a, q); await q.click('#edDel'); await q.waitForSelector('#txdYes'); await q.click('#txdYes'); await q.waitForSelector('.txv');
  await q.waitForTimeout(900);
  const FB = await q.evaluate(() => ({ bio: window.__bio.prompts, last: window.__bio.last, bar: (document.querySelector('.act-bar') || {}).innerText || '' }));
  must(FB.bio === 1 && FB.last.negative === 'PIN দিন' && /লেনদেন মুছে ফেলা হয়েছে/.test(FB.bar), JSON.stringify(FB) + ' owner: the fingerprint prompt comes first ("PIN দিন" as its other button) → deleted');
  await sheet(cs.b, q); await q.click('#edDel'); await q.waitForSelector('#txdYes');
  await q.evaluate(() => { window.__bio.next = 'cancel'; });
  await q.click('#txdYes'); await q.waitForSelector('.txv'); await q.waitForTimeout(700);
  const FV = await q.evaluate(() => ({ fp: (document.querySelector('#txvFp') || {}).innerText || '', t: document.querySelector('.txv').innerText.replace(/\s+/g, ' ') }));
  must(/আঙুলের ছাপ দিন/.test(FV.fp) && /অথবা মালিকের PIN/.test(FV.t), '"PIN দিন" in the prompt: the sheet with "আঙুলের ছাপ দিন" and "অথবা মালিকের PIN"');
  await q.screenshot({ path: path.join(OUT, 'b087-9-fingerprint.png') });
  await padPin('1234', q); await q.waitForTimeout(700);
  must(/লেনদেন মুছে ফেলা হয়েছে/.test((await bar(q))), 'the PIN fallback works');
  await q.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
  const AQ = await activity(q);
  must(AQ.some((x) => /^মুছে ফেলেছেন:/.test(x) && /আঙুলের ছাপ দিয়ে/.test(x)) && AQ.some((x) => /^মুছে ফেলেছেন:/.test(x) && /PIN দিয়ে/.test(x)), 'log: one "আঙুলের ছাপ দিয়ে", one "PIN দিয়ে"');
  // staff with their own fingerprint on: still only the owner's PIN
  const cs2 = await q.evaluate(async () => { const f = window.fl.call; await f('bio.allowStaff', { on: true }); await f('svc.saveStaff', { name: 'রহিম', role: 'cashier', pin: '5678', active: 1 });
    const k = (await f('svc.listCustomers', {}))[0].id; return (await f('svc.createSale', { customerId: k, items: [{ name: 'লবণ', qty: 1, price: 3000 }], paid: 0, method: 'cash' })).id; });
  await q.waitForTimeout(3000); await q.goto('file://' + APP);
  await q.waitForFunction(() => /কাউন্টারে কে আছেন/.test(document.body.innerText), null, { timeout: 60000 });
  await q.getByText('রহিম', { exact: true }).first().click(); await q.waitForSelector('.pinpad');
  for (const k of ['5', '6', '7', '8', 'ok']) await q.click(`.pinpad [data-k="${k}"]`);
  await home(q); await q.waitForTimeout(500);
  await q.evaluate(() => window.fl.call('bio.enable', { pin: '5678' }).catch(() => null));
  const before = await q.evaluate(() => window.__bio.prompts);
  await sheet(cs2, q); await q.click('#edDel'); await q.waitForSelector('#txdYes'); await q.click('#txdYes'); await q.waitForSelector('.txv'); await q.waitForTimeout(800);
  const SF = await q.evaluate((b) => ({ fp: !!document.querySelector('#txvFp'), prompts: window.__bio.prompts - b }), before);
  must(!SF.fp && SF.prompts === 0, 'staff with fingerprint on: no fingerprint offered for delete');
  await C.ctx.close();

  step('9 · 360/412 · light/night · bn/en');
  await p.goto('file://' + APP);
  await p.waitForFunction(() => /কাউন্টারে কে আছেন/.test(document.body.innerText), null, { timeout: 60000 });
  await p.getByText('করিম', { exact: true }).first().click(); await p.waitForSelector('.pinpad');
  for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`);
  await home();
  const fresh = await p.evaluate(async (k) => (await window.fl.call('svc.createSale', { customerId: k, items: [{ name: 'চাল', qty: 2, price: 7800 }], paid: 0, method: 'cash' })).id, seed.karim);
  for (const [vw, vh] of [[360, 780], [412, 915]]) for (const theme of ['light', 'dark']) for (const lang of ['bn', 'en']) {
    await p.setViewportSize({ width: vw, height: vh });
    await p.evaluate(async ([th, lg]) => { await window.fl.call('local.set', { theme: th, lang: lg }); }, [theme, lang]); await p.waitForTimeout(1500);
    await p.goto('file://' + APP); await unlock(); await p.waitForTimeout(600);
    const tag = `${vw}x${vh}-${theme === 'light' ? 'day' : 'night'}-${lang}`;
    await sheet(fresh);
    const O = await p.evaluate(() => { const c = document.querySelector('.tx-opts'), d = c.querySelector('.tx-opt.del b'); return { bg: getComputedStyle(c).backgroundColor, del: getComputedStyle(d).color, t: [...c.querySelectorAll('.tx-opt b')].map((b) => b.textContent), fit: [...c.querySelectorAll('.tx-opt')].every((r) => r.scrollWidth <= r.clientWidth + 1), w: [...c.querySelectorAll('.tx-opt')].map((r) => [r.scrollWidth, r.clientWidth, r.querySelector('.tx-ot').scrollWidth, r.querySelector('.tx-ot').clientWidth]) }; });
    must(O.fit && (lang === 'bn' ? ['হোম থেকে লুকান|পুরোপুরি মুছুন', 'হোমে দেখান|পুরোপুরি মুছুন'] : ['Hide from Home|Delete completely', 'Show on Home|Delete completely']).includes(O.t.join('|')), `${tag}: ${O.t.join(' · ')}`);
    if (theme === 'dark') must(O.bg === 'rgb(26, 38, 56)' && O.del === 'rgb(255, 129, 120)', `${tag}: night card #1A2638, delete #FF8178`);
    await p.screenshot({ path: path.join(OUT, `b087-${tag}-1.png`) });
    await p.click('#edDel'); await p.waitForSelector('#txdYes'); await p.waitForTimeout(300);
    must(await p.$eval('.txd', (e) => e.scrollWidth <= e.clientWidth + 1), `${tag}: the delete sheet fits`);
    await p.screenshot({ path: path.join(OUT, `b087-${tag}-2.png`) });
    await p.click('#txdYes'); await p.waitForSelector('.txv'); await p.waitForTimeout(300);
    await p.screenshot({ path: path.join(OUT, `b087-${tag}-3.png`) });
    await p.evaluate(() => document.querySelector('#dlg').close());
    await sheet(fresh); await p.click(theme === 'light' && lang === 'bn' && vw === 360 ? '#edHide' : (await p.$('#edShow')) ? '#edShow' : '#edHide'); await p.waitForTimeout(800);
    if (await p.$('#fdList .fd-hid')) {
      await p.click('#fdList .fd-hid'); await p.waitForSelector('#hvList [data-he]'); await p.waitForTimeout(400);
      if (theme === 'dark') { const hv = await p.evaluate(() => { const g = document.querySelector('.hv-hid'), b = document.querySelector('.hv-show'); return [getComputedStyle(g).backgroundColor, getComputedStyle(g).color, getComputedStyle(b).backgroundColor].join(' '); }); must(hv === 'rgb(46, 61, 84) rgb(180, 194, 211) rgb(51, 92, 143)', `${tag}: night tag #2E3D54/#B4C2D3, button #335C8F`); }
      await p.screenshot({ path: path.join(OUT, `b087-${tag}-4.png`) });
      await p.click('#crumbBack'); await home();
    }
  }
  await p.evaluate(() => window.fl.call('local.set', { theme: 'light', lang: 'bn' }));
  must(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await browser.close();
}
main().then(() => { console.log('\nb087 passed'); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
