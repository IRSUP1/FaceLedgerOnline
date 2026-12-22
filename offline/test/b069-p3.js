#!/usr/bin/env node
/*
 * b069 Phase 3 — page numbers (খাতা নং). 360×800, Bangla, camera off:
 *  - a shop's b068 database opened by this build keeps every customer and balance (FL_OLD_REPO = a b068 checkout,
 *    default /tmp/b068w; both builds run in one browser profile)
 *  - the new-customer box: খাতা নং (next free number filled in) + নাম / ডাকনাম, the helper line; a page someone
 *    has is named inline and blocked; the edit form too; the engine refuses a duplicate as well
 *  - the badge on who-cards (top-left), খাতা rows and the customer page ("খাতা ২৭")
 *  - "২৭" / "27" finds page 27 first in the who-sheet and in খাতা; night; no console errors
 *   node test/b069-p3.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-693-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };
const DAY = 86400000;

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'মায়ের দোয়া স্টোর', ownerName: 'করিম', plan: 'basic', days: 200, maxDevices: 5 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'inherit', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  // ---------- 1) a b068 shop, with customers and balances ----------
  const OLD = process.env.FL_OLD_REPO || '/tmp/b068w';
  execFileSync(process.execPath, [path.join(OLD, 'offline', 'build.js')], { stdio: 'inherit', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  fs.mkdirSync(path.join(TMP, 'old'));
  const APP0 = path.join(TMP, 'old', 'a.htm'); fs.copyFileSync(path.join(OLD, 'offline', 'dist', 'FaceLedgerOnline-test.htm'), APP0); fs.cpSync(path.join(OLD, 'offline', 'dist', 'assets-test'), path.join(TMP, 'old', 'assets'), { recursive: true });
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'inherit', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(path.dirname(APP), 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka',
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|rec_not_supported|play\(\)|NotAllowedError|NotSupportedError/.test(m.text())) errs.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  const toTab = async (x) => { await p.evaluate((tb) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === tb).click(); }, x); await p.waitForTimeout(650); };
  const home = () => p.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && document.querySelector('#homeReceive'); }, null, { timeout: 30000 });
  const pin = async () => { await p.waitForSelector('.pinpad, #homeReceive', { timeout: 30000 }); if (await p.$('.pinpad')) { for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`); } await home(); await p.waitForTimeout(400); };

  step('a b068 shop: customers and balances');
  await p.goto('file://' + APP0);
  await p.waitForSelector('.lang-card', { timeout: 60000 });
  await p.click('.lang-card[data-pick="bn"]'); await p.click('#langGo');
  await p.evaluate(async () => {
    await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await window.fl.call('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: '' });
  });
  await home(); await p.waitForTimeout(500);
  if (await p.$('#tourSkip')) await p.click('#tourSkip');
  const ver0 = await p.evaluate(() => (window.__fl && window.__fl.S.app && (window.__fl.S.app.version || window.__fl.S.app.appVersion)) || 'b068');
  const seed = await p.evaluate(async () => {
    const mk = async (name, phone, due, paid) => { const id = (await window.fl.call('svc.createCustomer', { name, phone })).id; if (due) await window.fl.call('svc.createSale', { customerId: id, items: [{ name: 'চাল', qty: 1, price: due }], paid: 0 }); if (paid) await window.fl.call('svc.createPayment', { customerId: id, amount: paid, method: 'cash' }); return id; };
    await mk('রহিমা বেগম', '01711000101', 120000, 20000); await mk('জামাল উদ্দিন', '01827000027', 30000, 0); await mk('সুমন মিয়া', '01911000303', 45000, 45000);
    await mk('কনা আক্তার', '', 8000, 0); await mk('আবুল কাশেম', '01611000505', 0, 0);
    await window.fl.call('svc.createQuickBaki', { amount: 5000, amountSale: true, amountName: 'x', paid: 0, tag: 'লাল জামা' });
    return (await window.fl.call('svc.listCustomers')).map((c) => [c.name || c.notes, c.due, c.phone || '']).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  });
  must(seed.length === 6 && !('page_no' in (await p.evaluate(async () => (await window.fl.call('svc.listCustomers'))[0]))), `b068 (${ver0}): ${seed.length} customers, no page numbers yet: ${seed.map((x) => x[0] + ' ৳' + x[1] / 100).join(', ')}`);

  step('the same phone opens b069: every customer and balance kept');
  await p.waitForTimeout(3000); // (the old build writes its database to storage a moment after a change, like the app going to the background)
  await p.goto('file://' + APP); await pin();
  const after = await p.evaluate(async () => (await window.fl.call('svc.listCustomers')).map((c) => [c.name || c.notes, c.due, c.phone || '']).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
  const cols = await p.evaluate(async () => (await window.fl.call('svc.listCustomers')).every((c) => 'page_no' in c && c.page_no == null));
  must(JSON.stringify(after) === JSON.stringify(seed) && cols, `b069: the same ${after.length} customers, names, phones and balances; page_no added (empty)`);
  await p.evaluate(async () => { try { await window.fl.call('local.set', { confirmAfterSave: false }); window.__fl.S.app.local.confirmAfterSave = false; } catch (e) {} });

  const openWhoNew = async () => {
    await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
    await p.click('#homeReceive'); await p.waitForSelector('#dlg .who-card');
    await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
    await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open] .sell2'); await p.waitForTimeout(400);
    if (!(await p.evaluate(() => document.querySelector('#dlg form').classList.contains('amt-mode')))) { await p.click('[data-smode="amt"]'); await p.waitForTimeout(200); }
    for (const ch of '10') await p.click(`#amtPane [data-ak="${ch}"]`);
    await p.click('#sellBaki'); await p.waitForSelector('#whoNew'); await p.click('#whoNew'); await p.waitForSelector('#whoNewBox:not(.hidden) #whoNewPage'); await p.waitForTimeout(400);
  };
  const box = () => p.evaluate(() => {
    const b = document.querySelector('#whoNewBox'), pg = b.querySelector('#whoNewPage'), nm = b.querySelector('#whoNewName'), cs = getComputedStyle(pg);
    return { head: b.querySelector('b').textContent, labs: [...b.querySelectorAll('.wn-two label span')].map((x) => x.textContent), page: pg.value, w: Math.round(pg.getBoundingClientRect().width), h: Math.round(pg.getBoundingClientRect().height),
      fs: cs.fontSize, fw: cs.fontWeight, ta: cs.textAlign, c: cs.color, bg: cs.backgroundColor, bw: cs.borderTopWidth, bc: cs.borderTopColor, nmPh: nm.placeholder, nmH: Math.round(nm.getBoundingClientRect().height),
      help: b.querySelector('.wn-help').textContent, hfs: getComputedStyle(b.querySelector('.wn-help')).fontSize, err: b.querySelector('#whoNewPErr').textContent,
      order: [...b.children].map((x) => x.id || x.className).join(' > '), photoLine: [...b.querySelectorAll('small')].map((x) => x.textContent).join(' | ') };
  });

  step('+ নতুন কাস্টমার: খাতা নং with the next free number');
  await openWhoNew();
  let B = await box();
  must(B.head === 'নতুন কাস্টমার' && B.labs.join(' | ') === 'খাতা নং | নাম / ডাকনাম' && B.page === '১', `"${B.head}": ${B.labs.join(' | ')}; the next free khata number "${B.page}"`);
  must(B.w === 96 && B.h === 52 && B.nmH === 52 && B.fs === '22px' && +B.fw >= 700 && B.ta === 'center' && B.c === 'rgb(30, 58, 95)' && B.bg === 'rgb(230, 237, 245)' && B.bw === '2px' && B.bc === 'rgb(30, 58, 95)', `খাতা নং: ${B.w}px wide, ${B.h}px tall, 22px bold centred navy on navy-tint, 2px navy border`);
  must(B.help === 'পরের খালি খাতা নম্বর নিজে থেকে বসে। কাগজের খাতায় যে নম্বর ছিল সেটাও দিতে পারেন — না দিলেও চলে।' && Math.abs(parseFloat(B.hfs) - 12.5 * 1.05) < 0.05 && /ছবি পরে তার খাতা থেকে তোলা যাবে/.test(B.photoLine), `the helper (12.5sp × text size = ${B.hfs}), then phone, the photo line and the buttons`);
  await p.screenshot({ path: path.join(OUT, 'b69-newbox.png') });
  await p.fill('#whoNewName', 'করিম শেখ'); await p.click('#whoNewOk');
  await p.waitForFunction(() => !document.querySelector('#whoNewBox')); await p.waitForTimeout(600);
  let L = await p.evaluate(async () => (await window.fl.call('svc.listCustomers')).find((c) => c.name === 'করিম শেখ'));
  must(L && L.page_no === 1, `saved: করিম শেখ on page ${L && L.page_no}`);

  step('a page someone already has: named inline, blocked');
  await openWhoNew(); B = await box();
  must(B.page === '২', `next free: "${B.page}"`);
  await p.fill('#whoNewPage', '১'); await p.waitForTimeout(500); B = await box();
  must(B.err === 'খাতা ১ আগেই করিম শেখের' && await p.evaluate(() => document.querySelector('#whoNewPage').classList.contains('bad')), `typing ১: "${B.err}"`);
  await p.fill('#whoNewName', 'নতুন একজন'); await p.click('#whoNewOk'); await p.waitForTimeout(700);
  must(await p.evaluate(() => !!document.querySelector('#whoNewBox:not(.hidden)')) && !(await p.evaluate(async () => (await window.fl.call('svc.listCustomers')).some((c) => c.name === 'নতুন একজন'))), 'save is blocked (no customer made)');
  const eng = await p.evaluate(async () => { try { await window.fl.call('svc.createCustomer', { name: 'x', pageNo: 1 }); return 'made'; } catch (e) { return e.code + ' / ' + e.message; } });
  must(/^page_taken/.test(eng), `the engine refuses it too: ${eng}`);
  await p.fill('#whoNewPage', '27'); await p.waitForTimeout(400); await p.fill('#whoNewName', 'সালমা খাতুন'); await p.click('#whoNewOk');
  await p.waitForFunction(() => !document.querySelector('#whoNewBox')); await p.waitForTimeout(600);
  L = await p.evaluate(async () => (await window.fl.call('svc.listCustomers')).find((c) => c.name === 'সালমা খাতুন'));
  must(L && L.page_no === 27, 'an old paper-khata number (27) is kept as typed');
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });

  step('search: "২৭" or "27" finds page 27 first (and "০২৭": page 27, then জামাল by phone)');
  const whoFirst = async (q) => {
    await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
    await p.click('#homeReceive'); await p.waitForSelector('#dlg #whoQ');
    const ph = await p.getAttribute('#whoQ', 'placeholder');
    await p.fill('#whoQ', q); await p.waitForTimeout(300);
    const r = await p.evaluate(() => [...document.querySelectorAll('#dlg .who-card')].map((b) => b.querySelector('.who-nm').textContent));
    return { ph, r };
  };
  // the payment picker lists people who owe: give সালমা a baki first
  await p.evaluate(async () => { const c = (await window.fl.call('svc.listCustomers')).find((x) => x.name === 'সালমা খাতুন'); await window.fl.call('svc.createSale', { customerId: c.id, items: [{ name: 'তেল', qty: 1, price: 19000 }], paid: 0 }); });
  await p.evaluate(() => window.__fl.S && 0); await toTab('khata'); await toTab('counter');
  for (const q of ['২৭', '27', '০২৭']) {
    const W = await whoFirst(q);
    must(W.ph === 'খাতা নম্বর, নাম বা ফোন' && W.r[0] === 'সালমা খাতুন' && (q !== '০২৭' || W.r[1] === 'জামাল উদ্দিন'), `who-sheet "${q}": ${W.r.join(', ')} (placeholder "${W.ph}")`);
  }
  await p.screenshot({ path: path.join(OUT, 'b69-who27.png') });
  const badge = await p.evaluate(() => { const b = [...document.querySelectorAll('#dlg .who-card')].find((x) => /সালমা/.test(x.textContent)); const g = b.querySelector('.pg-badge'), gr = g.getBoundingClientRect(), br = b.getBoundingClientRect(), cs = getComputedStyle(g);
    return { t: g.textContent, dx: Math.round(gr.left - br.left), dy: Math.round(gr.top - br.top), bg: cs.backgroundColor, c: cs.color, fs: cs.fontSize, fw: cs.fontWeight, pad: cs.padding, r: cs.borderRadius, first: b.firstElementChild === g }; });
  must(badge.t === '২৭' && badge.first && badge.dx <= 8 && badge.dy <= 8 && badge.bg === 'rgb(30, 58, 95)' && badge.c === 'rgb(255, 255, 255)' && badge.fs === '12px' && +badge.fw >= 700 && badge.pad === '1px 6px' && badge.r === '7px', `who-card badge "${badge.t}" at the top-left (${badge.dx},${badge.dy}): navy, white 12px bold, 1px 6px, 7px radius`);
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
  await toTab('khata'); await p.click('.kh-sort [data-kps="page"]'); await p.waitForTimeout(300); // (b101: the search box is always there)
  for (const q of ['২৭', '27', '০২৭']) {
    await p.fill('#khSearch', q); await p.waitForTimeout(300);
    const K = await p.evaluate(() => [...document.querySelectorAll('#khList .kp-hit-m b, #khList .kp-row .kp-l1 b')].map((b) => b.textContent)); // (b101: the page on top as a card)
    must(K[0] === 'সালমা খাতুন' && (q !== '০২৭' || /জামাল/.test(K[1] || '')), `খাতা "${q}": ${K.join(', ')}`);
  }
  const kb = await p.evaluate(() => { const r = document.querySelector('#khList .kp-hit'), b = r.querySelector('.kp-hit-pg b'); return { first: r === document.querySelector('#khList').firstElementChild, t: b.textContent }; });
  must(kb.first && kb.t === '২৭', 'খাতা: (b101) that page on top, its number in the navy box');
  await p.fill('#khSearch', ''); await p.waitForTimeout(200);
  await p.evaluate(() => [...document.querySelectorAll('.kp-row')].find((r) => /সালমা/.test(r.textContent)).querySelector('.kp-m').click());
  await p.waitForSelector('#kpg .kpg-badge'); await p.waitForTimeout(500);
  const H = await p.evaluate(() => ({ first: document.querySelector('#kpg .kpg-badge').innerText.replace(/\s+/g, ' ').trim(), all: document.querySelector('#crumbPage').textContent.replace(/\s+/g, ' ').trim() }));
  must(H.first === 'খাতা ২৭' && H.all === 'খাতা ২৭ সালমা খাতুন', `(b090) the khata page: badge "${H.first}", header "${H.all}"`);

  step('the edit form: খাতা নং, duplicate named inline');
  await p.evaluate(() => { const b = document.querySelector('#detail-customers [data-act="edit"]'); if (b) b.click(); });
  await p.waitForSelector('#dlg[open] input[name=pageno]');
  must((await p.inputValue('#dlg input[name=pageno]')) === '২৭', 'the form shows খাতা নং ২৭');
  await p.fill('#dlg input[name=pageno]', '1'); await p.waitForTimeout(500);
  must((await p.innerText('#edPErr')).replace(/\s+/g, ' ').trim() === 'খাতা ১ আগে থেকে “করিম শেখ”-এর। অন্য নম্বর দিন, অথবা দুজনের নম্বর বদলে দিন', `"${await p.textContent('#edPErr')}"`);
  await p.click('#dlg .dlg-foot button.primary'); await p.waitForTimeout(600);
  must(await p.evaluate(() => document.querySelector('#dlg').open), 'saving is blocked');
  await p.fill('#dlg input[name=pageno]', '৩০'); await p.waitForTimeout(300); await p.click('#dlg .dlg-foot button.primary');
  await p.waitForFunction(() => !document.querySelector('#dlg').open, null, { timeout: 5000 }); await p.waitForTimeout(500);
  L = await p.evaluate(async () => (await window.fl.call('svc.listCustomers')).find((c) => c.name === 'সালমা খাতুন'));
  must(L.page_no === 30, 'changed to ৩০ (Bangla digits accepted)');
  const freed = await p.evaluate(async () => (await window.fl.call('svc.pageCheck', { pageNo: 27 })).free);
  must(freed, 'page 27 is free again');

  step('night');
  await p.evaluate(async () => { await window.fl.call('local.set', { theme: 'dark' }); }); await p.waitForTimeout(800);
  await p.reload(); await pin();
  await openWhoNew(); await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(OUT, 'b69-newbox-night.png') });
  const fr = await p.evaluate(async () => window.I18N.digits ? (await window.fl.call('svc.freePage', { from: 1 })).pageNo : 0);
  B = await box(); must(B.page === fr.toLocaleString('bn-BD', { useGrouping: false }) && B.bc === 'rgb(245, 165, 36)', `night: (b101) the smallest free page "${B.page}", amber field border`);
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
  const errs2 = errs.filter((e) => !e.includes('svc.createCustomer Error: This khata number is already used')); // (the test's own refused call above)
  must(!errs2.length, 'no console errors' + (errs2.length ? ': ' + errs2.slice(0, 4).join(' | ') : ''));
  await browser.close(); srv.close && srv.close();
  console.log('\nb069 phase 3: all passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
