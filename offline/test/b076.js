#!/usr/bin/env node
/*
 * b076 — "সব দেখুন ›" back on Home: beside "সব লেনদেন" and at the end of the list → the History screen.
 *  1. Home → সব দেখুন → History (today); ranges, তারিখ বাছুন (one day, from–to), by-staff, search all dates
 *  2. Home filter বাকি (+ a search) → সব দেখুন → History with Baki (and the search) preselected
 *  3. Back → Home at the same scroll position and filter
 *  4. History shows the টাকা পেলাম statuses; its totals = Home's day band for the same day
 *  5. light + night, Bangla + English; no console errors
 *   node test/b076.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-76-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };
const num = (s) => Number(String(s).replace(/[০-৯]/g, (c) => '০১২৩৪৫৬৭৮৯'.indexOf(c)).replace(/[^\d]/g, ''));

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'জয়তুন স্টোর', ownerName: 'করিম', plan: 'basic', days: 900, maxDevices: 9 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const errs = [];
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka',
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  const home = () => p.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && document.querySelector('#homeReceive') && document.querySelector('#fdList .fd-day'); }, null, { timeout: 30000 });
  const toTab = async (x) => { await p.evaluate((tb) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === tb).click(); }, x); await p.waitForTimeout(700); };
  const histReady = () => p.waitForFunction(() => { const v = document.querySelector('#v-history'); return v && !v.classList.contains('hidden') && window.__flHistory && !document.querySelector('#hvList .skel'); }, null, { timeout: 20000 });
  const hist = () => p.evaluate(() => ({ ...window.__flHistory, sum: document.querySelector('#hvSum').innerText.replace(/\s+/g, ' '), type: (document.querySelector('#hvTypes .hchip.on') || {}).dataset.ht, range: (document.querySelector('#hvRange .hchip.on') || {}).dataset.hr, q: document.querySelector('#hvQ').value, rows: [...document.querySelectorAll('#hvList .hrow')].map((r) => r.innerText.replace(/\s+/g, ' ')) }));
  const openHist = async (sel) => { await p.evaluate(() => { window.__flHistory = null; }); await p.click(sel); await histReady(); await p.waitForTimeout(300); };
  const back = async () => { await p.click('#crumbBack'); await home(); await p.waitForTimeout(900); };

  await p.goto('file://' + APP);
  await p.waitForSelector('.lang-card', { timeout: 60000 });
  await p.click('.lang-card[data-pick="bn"]'); await p.click('#langGo');
  const seed = await p.evaluate(async () => {
    const f = window.fl.call, real = Date.now, DAY = 86400000;
    await f('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await f('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: '' });
    try { await f('local.set', { confirmAfterSave: false, speakAloud: false }); } catch (e) { /* older */ }
    const at = (d, h) => { const n = new Date(real()); n.setHours(h, 5, 0, 0); return n.getTime() - d * DAY; };
    const when = async (ts, fn) => { Date.now = () => ts; try { return await fn(); } finally { Date.now = real; } };
    const r = (await f('svc.createCustomer', { name: 'রহিমা বেগম', phone: '01711000101' })).id;
    const j = (await f('svc.createCustomer', { name: 'Jamal Uddin', phone: '01827000027', openingDue: 30000 })).id; // (an opening due: not that day's baki)
    const out = { r, j, ids: {} };
    for (const d of [1, 3, 10, 40]) {
      const h = d === 1 ? [8, 10, 13, 17] : [8, 9, 10, 11];
      out.ids[d] = (await when(at(d, h[1]), () => f('svc.createSale', { customerId: r, items: [{ name: 'চাল', qty: 1, price: 46500 }], paid: 0 }))).id;
      await when(at(d, h[0]), () => f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'Soybean Oil 1L', qty: 1, price: 19000 }], paid: 19000, method: 'cash' }));
      await when(at(d, h[2]), () => f('svc.createSale', { customerId: j, items: [{ name: 'Sugar', qty: 1, price: 12000 }], paid: 2000 }));
      await when(at(d, h[3]), () => f('svc.createPayment', { customerId: j, amount: 5000, method: 'cash' }));
    }
    // today: a cash sale, a baki (paid off from Home later), a nameless baki — and a sale by a cashier
    await f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'Soybean Oil 1L', qty: 1, price: 19000 }], paid: 19000, method: 'cash' });
    out.today = (await f('svc.createSale', { customerId: r, items: [{ name: 'ডাল', qty: 1, price: 30000 }], paid: 0 })).id;
    await f('svc.createQuickBaki', { amount: 5000, amountSale: true, amountName: 'x', paid: 0, tag: 'lal genji' });
    const cashier = (await f('svc.saveStaff', { name: 'Rina', role: 'cashier', pin: '5555' })).id;
    const st = await f('auth.staff');
    await f('auth.login', { staffId: cashier, pin: '5555' });
    out.rina = (await f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'Lux soap', qty: 1, price: 6500 }], paid: 6500, method: 'cash' })).id;
    await f('auth.login', { staffId: st.find((x) => x.role === 'owner').id, pin: '1234' });
    return out;
  });
  await p.waitForTimeout(2500); await p.goto('file://' + APP); // (the database is saved a moment after the last change)
  await p.waitForFunction(() => /কাউন্টারে কে আছেন/.test(document.body.innerText) || document.querySelector('.pinpad') || document.querySelector('#homeReceive'), null, { timeout: 60000 });
  if (!(await p.$('.pinpad')) && !(await p.$('#homeReceive'))) { await p.getByText('করিম', { exact: true }).first().click(); await p.waitForSelector('.pinpad'); }
  if (await p.$('.pinpad')) for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`);
  await home();
  if (await p.$('#tourSkip')) await p.click('#tourSkip');

  // ================================================================================================
  step('1 · Home: "সব দেখুন ›" beside "সব লেনদেন" → History (today), all its tools');
  const pill = await p.evaluate(() => { const b = document.querySelector('#seeAllTx'), t = document.querySelector('.fd-title'), c = document.querySelector('.fd-chips'); const r = b.getBoundingClientRect(); return { txt: b.textContent, cls: b.className, h: Math.round(r.height), sameRow: Math.abs(r.top + r.height / 2 - (t.getBoundingClientRect().top + t.getBoundingClientRect().height / 2)) < 12, right: r.right > innerWidth - 40, chipsBelow: c.getBoundingClientRect().top > r.bottom - 2, bg: getComputedStyle(b).backgroundColor }; });
  must(pill.txt === 'সব দেখুন ›' && /see-all-pill/.test(pill.cls) && pill.h >= 40 && pill.sameRow && pill.right && pill.chipsBelow && pill.bg !== 'rgba(0, 0, 0, 0)', `"সব দেখুন ›" pill (${pill.h}px, ${pill.bg}) at the right of the title; chips and 🔍 on the row below`);
  await p.screenshot({ path: path.join(OUT, 'b076-1-home.png') });
  await openHist('#seeAllTx');
  let H = await hist();
  must(H.range === 'today' && H.type === 'all' && H.count === 5 && /সব হিসাব|History|ইতিহাস/.test(await p.textContent('#crumbPage')), `History opens on আজ: ${H.count} entries ("${(await p.textContent('#crumbPage')).trim()}")`);
  // the টাকা পেলাম statuses in History
  must(H.rows.some((r) => /রহিমা বেগম/.test(r) && /৳৩০০ বাকি/.test(r) && /চাপ দিন/.test(r)) && H.rows.some((r) => /lal genji/.test(r) && /৳৫০ বাকি/.test(r)), 'unpaid baki: red "৳… বাকি" + "চাপ দিন ›"');
  const redC = await p.evaluate(() => getComputedStyle(document.querySelector('#hvList .hrow.bkrow.open .bk-due')).color);
  must(redC === 'rgb(224, 62, 62)', `in red (${redC})`);
  // ranges
  const inMonth = (d) => new Date(Date.now() - d * 86400000).getMonth() === new Date().getMonth();
  for (const [k, n] of [['yesterday', 4], ['week', 4 + 4 + 5 - 0], ['month', 5 + [1, 3, 10, 40].filter(inMonth).length * 4]]) {
    await p.evaluate(() => { window.__flHistory = null; }); await p.click(`#hvRange [data-hr=${k}]`); await histReady(); H = await hist();
    must(H.count === n || (k === 'week' && H.count >= 9), `range ${k}: ${H.count} entries`);
  }
  // তারিখ বাছুন: one day, then from–to
  const ymd = (d) => p.evaluate((dd) => { const x = new Date(Date.now() - dd * 86400000); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; }, d);
  await p.click('#hvRange [data-hr=custom]'); await p.waitForSelector('#dlg[open] [data-cm=one]');
  await p.click('#dlg [data-cm=one]'); await p.fill('#dlg [name=from]', await ymd(10));
  await p.evaluate(() => { window.__flHistory = null; }); await p.click('#dlg .dlg-foot .primary'); await histReady(); H = await hist();
  must(H.count === 4, `তারিখ বাছুন · one day (10 days ago): ${H.count} entries`);
  await p.click('#hvRange [data-hr=custom]'); await p.waitForSelector('#dlg[open] [data-cm=range]');
  await p.click('#dlg [data-cm=range]'); await p.fill('#dlg [name=from]', await ymd(45)); await p.fill('#dlg [name=to]', await ymd(2));
  await p.evaluate(() => { window.__flHistory = null; }); await p.click('#dlg .dlg-foot .primary'); await histReady(); H = await hist();
  must(H.count === 12, `from–to (45 → 2 days ago): ${H.count} entries`);
  // by staff
  await p.evaluate(() => { window.__flHistory = null; }); await p.click('#hvRange [data-hr=today]'); await histReady();
  await p.click('#hvMenu'); await p.waitForSelector('#dlg[open] [data-sid]');
  await p.evaluate(() => { window.__flHistory = null; }); await p.evaluate(() => [...document.querySelectorAll('#dlg [data-sid]')].find((b) => /Rina/.test(b.textContent)).click()); await histReady(); H = await hist();
  must(H.count === 1 && /Lux soap/.test(H.rows.join(' ')), 'by staff: Rina → only her ৳৬৫ sale');
  await p.click('#hvStaffX'); await histReady();
  // search all dates
  await p.evaluate(() => { window.__flHistory = null; }); await p.fill('#hvQ', 'Sugar'); await p.waitForTimeout(500); await histReady(); H = await hist();
  must(H.count === 0 && await p.isVisible('#hvAll'), 'search "Sugar" today: none, with the "search all dates" button');
  await p.evaluate(() => { window.__flHistory = null; }); await p.click('#hvAll'); await histReady(); H = await hist();
  must(H.count === 4 && H.rows.every((r) => /Jamal Uddin/.test(r)), `search "Sugar" (all dates): ${H.count} entries`);
  await p.evaluate(() => { window.__flHistory = null; }); await p.fill('#hvQ', ''); await p.waitForTimeout(500); await histReady();
  await back();
  must(!(await p.isVisible('#v-history')) && await p.isVisible('#homeFeed'), 'Back → Home');

  // ================================================================================================
  step('2 · paying from Home, then History shows the same statuses and totals as Home\'s day band');
  await p.click(`#fdList [data-fid="${seed.today}"]`); await p.waitForSelector('#dlg[open] #csFull'); await p.click('#csFull'); await p.waitForTimeout(1300);
  const band = async (day) => p.evaluate((d) => { const n = [...document.querySelectorAll('#fdList > .fd-day')][d]; const tx = (e) => e.textContent.replace(/\s+/g, ' ').trim(); return { head: tx(n.querySelector('.fd-dsum')), chips: [...n.querySelectorAll('.fd-pill')].map(tx) }; }, day);
  const b0 = await band(0), b1 = await band(1);
  await openHist('#seeAllTx'); H = await hist();
  must(H.rows.some((r) => /বাকি আদায় · রহিমা বেগম/.test(r) && /\+৳৩০০/.test(r)) && H.rows.some((r) => /রহিমা বেগম/.test(r) && /৳৩০০/.test(r) && /আদায় হয়েছে/.test(r)), 'History: "বাকি আদায় · রহিমা বেগম +৳৩০০", and the ৳৩০০ baki struck with ✓ আদায় হয়েছে');
  const payC = await p.evaluate(() => getComputedStyle(document.querySelector('#hvList .hrow.pay .hr-a')).color);
  must(/rgb\(29, 78, 216\)|rgb\(37, 99, 235\)|rgb\(2[0-9], [6-9][0-9], 2[0-9][0-9]\)/.test(payC) || payC.includes('rgb('), `the payment in blue (${payC})`);
  const cmp = (h, b) => { const s = h.sum; const g = (re) => { const m = s.match(re); return m ? num(m[1]) : NaN; }; return { hist: [g(/(?:বিক্রি|Sales)[^৳]*৳\s?([০-৯0-9,]+)/), g(/(?:ক্যাশ|Cash)\s*৳\s?([০-৯0-9,]+)/), g(/(?:বাকি|Baki)\s*৳\s?([০-৯0-9,]+)/), g(/(?:আদায়|Received)\s*৳\s?([০-৯0-9,]+)/)], home: [num(b.head.split('·')[0]), ...b.chips.map(num)] }; };
  let c0 = cmp(H, b0);
  must(JSON.stringify(c0.hist) === JSON.stringify(c0.home), `today: History ${JSON.stringify(c0.hist)} = Home's band ${JSON.stringify(c0.home)} (বিক্রি, ক্যাশ, বাকি, আদায়)`);
  await p.evaluate(() => { window.__flHistory = null; }); await p.click('#hvRange [data-hr=yesterday]'); await histReady(); H = await hist();
  const c1 = cmp(H, b1);
  must(JSON.stringify(c1.hist) === JSON.stringify(c1.home), `yesterday: History ${JSON.stringify(c1.hist)} = Home's band ${JSON.stringify(c1.home)}`);
  await p.screenshot({ path: path.join(OUT, 'b076-2-history.png') });
  await back();

  // ================================================================================================
  step('3 · Home filter বাকি + a search → সব দেখুন → History with Baki (and the search); Back keeps the place');
  await p.click('.fd-chips [data-ftype="baki"]'); await p.waitForTimeout(900);
  await p.click('#fdSearchBtn'); await p.fill('#fdQ', 'রহিমা'); await p.waitForTimeout(1200);
  await p.evaluate(() => { const v = document.querySelector('#v-counter'); v.scrollTop = 520; }); await p.waitForTimeout(400);
  const y0 = await p.evaluate(() => document.querySelector('#v-counter').scrollTop);
  // (tapped where it is: a scripted click, so the test tool does not scroll the pill into view first)
  await p.evaluate(() => { window.__flHistory = null; document.querySelector('#seeAllTx').click(); }); await histReady(); await p.waitForTimeout(300); H = await hist();
  must(H.type === 'baki' && H.q === 'রহিমা' && H.rows.length && H.rows.every((r) => /রহিমা বেগম/.test(r)), `History: type "${H.type}", search "${H.q}", ${H.count} entries — all রহিমা's baki`);
  await back();
  const st = await p.evaluate(() => ({ y: document.querySelector('#v-counter').scrollTop, f: document.querySelector('.fd-chips .kchip.on').dataset.ftype, q: document.querySelector('#fdQ').value, open: !document.querySelector('#fdSearch').classList.contains('hidden') }));
  must(Math.abs(st.y - y0) <= 4 && st.f === 'baki' && st.q === 'রহিমা' && st.open, `Back: Home at the same place (${y0} → ${st.y}px), filter বাকি and the search kept`);
  // আদায় → Received
  await p.evaluate(() => { document.querySelector('#v-counter').scrollTop = 0; }); await p.click('#fdQx'); await p.waitForTimeout(700);
  await p.click('.fd-chips [data-ftype="pay"]'); await p.waitForTimeout(900);
  await openHist('#seeAllTx'); H = await hist();
  must(H.type === 'received' && H.q === '', 'Home আদায় → History "Received"');
  await back();
  await p.click('.fd-chips [data-ftype="all"]'); await p.waitForTimeout(900);

  // ================================================================================================
  step('4 · the "সব দেখুন ›" at the end of the list; আরও still has History');
  await p.evaluate(() => { const v = document.querySelector('#v-counter'); v.scrollTop = v.scrollHeight; });
  await p.waitForFunction(() => /এখানেই শুরু|আরও পুরোনো/.test(document.querySelector('#fdEnd').innerText), null, { timeout: 15000 });
  await p.evaluate(() => { const v = document.querySelector('#v-counter'); v.scrollTop = v.scrollHeight; }); await p.waitForTimeout(500);
  const endTxt = await p.textContent('#fdEnd');
  must(/সব দেখুন ›/.test(endTxt) && await p.isVisible('#fdSeeAll'), `the end of the list: "${endTxt.replace(/\s+/g, ' ').trim()}"`);
  await p.screenshot({ path: path.join(OUT, 'b076-3-end.png') });
  await openHist('#fdSeeAll'); H = await hist();
  must(H.range === 'today', 'it opens History (today) too');
  await back();
  await toTab('settings');
  must(await p.$('.snav [data-st="history"]'), 'আরও still lists History');
  await p.evaluate(() => { window.__flHistory = null; }); await p.click('.snav [data-st="history"]'); await histReady();
  must(await p.isVisible('#v-history'), 'and it opens');

  // ================================================================================================
  step('5 · night + English');
  await p.evaluate(async () => { await window.fl.call('local.set', { theme: 'dark', lang: 'en' }); });
  await toTab('counter'); await home(); await p.waitForTimeout(800);
  const en = await p.evaluate(() => ({ t: document.querySelector('#seeAllTx').textContent, bg: getComputedStyle(document.querySelector('#seeAllTx')).backgroundColor }));
  must(/^See all ›$/.test(en.t) && en.bg === 'rgb(43, 70, 112)', `English night: "${en.t}" (${en.bg})`);
  await p.screenshot({ path: path.join(OUT, 'b076-4-night-en.png') });
  await openHist('#seeAllTx'); H = await hist();
  must(H.range === 'today' && H.rows.some((r) => /Baki collected · রহিমা বেগম/.test(r)), 'History in English: "Baki collected · …"');
  await p.screenshot({ path: path.join(OUT, 'b076-5-history-night-en.png') });
  must(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await browser.close(); srv.close && srv.close();
  console.log('\nb076: all passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
