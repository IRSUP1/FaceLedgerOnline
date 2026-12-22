#!/usr/bin/env node
/*
 * b042: History — one list of every sale, baki, payment and return; the entry detail sheet (edit,
 * return by item, void); the customer khata as a running-balance table; the supplier dena table.
 * 720x1600 phone (360x800 @2x), English and Bangla, light and dark, airplane mode, 3 months of data.
 *
 *   node test/history.js          (NOBUILD=1 reuses dist/FaceLedgerOnline-test.htm; BIG=1 adds 9,000 more entries)
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-hs-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };
const tk = (n) => Math.round(n * 100);
const DAY = 86400000;

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'Karim Store', ownerName: 'Karim', plan: 'basic', days: 200, maxDevices: 5 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  if (!process.env.NOBUILD) execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'inherit', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(path.dirname(APP), 'assets'), { recursive: true });

  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka',
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|rec_not_supported/.test(m.text())) errs.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  const shot = (n) => p.screenshot({ path: path.join(OUT, n + '.png') });
  const fl = (name, args) => p.evaluate(([n, a]) => window.fl.call(n, a), [name, args]);
  const home = () => p.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && v.querySelector('.home'); }, null, { timeout: 30000 });
  const dlgOpen = () => p.waitForFunction(() => { const d = document.querySelector('#dlg'); return d && d.open && !d.classList.contains('closing'); }, null, { timeout: 8000 });
  const dlgSettled = () => p.waitForTimeout(450);
  // b073: an unpaid baki line opens the আদায় sheet first; "Details ›" is the entry's own sheet
  const viaDetails = async () => { if (await p.$('#dlg[open] .kle')) { await p.click('#kleMore'); await p.waitForSelector('#dlg[open] .ed, #dlg[open] .cs'); await dlgSettled(); } /* (b091: a khata line opens its edit box first) */ if (await p.$('#dlg[open] .cs #txFullGo')) { await p.evaluate(() => { const id = window.__flCollect.entryId; document.querySelector('#dlg').close(); window.__fl.entry(id); }); await p.waitForSelector('#dlg[open] .ed'); await dlgSettled(); } }; // (b088: an open baki's pop-up has পুরো বিস্তারিত; its compact sheet is opened directly)
  const toTab = async (tab) => { await p.evaluate((x) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === x).click(); }, tab); await p.waitForTimeout(400); };
  const hist = () => p.evaluate(() => window.__flHistory);
  const histReady = async () => { await p.waitForFunction(() => { const H = window.__flHistory; const l = document.querySelector('#hvList'); return H && l && !l.querySelector('.hv-skel'); }, null, { timeout: 10000 }); await p.waitForTimeout(150); };
  const search = async (q) => { await p.evaluate(() => { window.__flHistory = null; }); await p.fill('#hvQ', q); await p.waitForTimeout(350); await p.waitForFunction(() => !!window.__flHistory, null, { timeout: 8000 }); await p.waitForTimeout(100); return hist(); };
  const khata = () => p.waitForFunction(() => window.__flKhata && document.querySelector('.kh-sec .kpg-led'), null, { timeout: 8000 }).then(() => p.evaluate(() => window.__flKhata));
  const owesNow = async (id) => (await fl('svc.getCustomer', { id })).due;

  await p.goto('file://' + APP);
  await p.waitForSelector('#obNew, .lang-card', { timeout: 60000 }); if (await p.$('.lang-card')) { await p.click('#langGo'); await p.waitForSelector('#obNew', { timeout: 20000 }); } // (a new phone: the language screen first)
  await p.evaluate(async () => {
    await window.fl.call('local.set', { lang: 'en' });
    await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await window.fl.call('auth.setupOwner', { name: 'Karim', pin: '1234', shopName: 'Karim Store' });
    await window.fl.call('svc.saveSettings', { key: 'shop', value: { name: 'Karim Store', phone: '01711000001' } });
  });
  await home(); await p.waitForTimeout(400);
  await ctx.setOffline(true); // airplane mode from here on

  step('3 months of sample data (sales, baki, payments, a quick baki, a supplier)');
  const seed = await p.evaluate(async () => {
    const call = (n, a) => window.fl.call(n, a), real = Date.now.bind(Date), DAY = 86400000;
    let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    const P = {};
    for (const [en, bn, price] of [['Miniket Rice 5kg', 'মিনিকেট চাল ৫ কেজি', 40000], ['Soybean Oil 1L', 'সয়াবিন তেল ১ লিটার', 19000], ['Lux Soap', 'লাক্স সাবান', 6000], ['Sugar 1kg', 'চিনি ১ কেজি', 8500], ['Egg', 'ডিম', 1200], ['Tea 200g', 'চা পাতা ২০০ গ্রাম', 9000]]) {
      const id = (await call('svc.saveProduct', { nameEn: en, nameBn: bn, price, unit: 'pcs' })).id; P[en] = id;
      await call('svc.adjustStock', { productId: id, qty: 5000 });
    }
    const it = (en, qty) => ({ name: en, productId: P[en], qty, price: { 'Miniket Rice 5kg': 40000, 'Soybean Oil 1L': 19000, 'Lux Soap': 6000, 'Sugar 1kg': 8500, Egg: 1200, 'Tea 200g': 9000 }[en] });
    const names = Object.keys(P);
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    const start = d0.getTime() - 91 * DAY;
    Date.now = () => start + 8 * 3600e3;
    const rahima = (await call('svc.createCustomer', { name: 'Rahima Begum', phone: '01711000002', openingDue: 50000 })).id;
    const jamal = (await call('svc.createCustomer', { name: 'Jamal Uddin', phone: '01711000003' })).id;
    const sumon = (await call('svc.createCustomer', { name: 'Sumon', phone: '01711000004' })).id;
    const sup = (await call('svc.saveSupplier', { name: 'Rahim Traders', phone: '01711000009' })).id;
    let n = 0, dayTally = {};
    for (let d = 91; d >= 1; d--) {
      const base = d0.getTime() - d * DAY;
      const per = 4 + Math.floor(rnd() * 6);
      for (let k = 0; k < per; k++) {
        const ts = base + (9 + k * 1.3) * 3600e3; Date.now = () => ts;
        const lines = [it(names[Math.floor(rnd() * 6)], 1 + Math.floor(rnd() * 3))];
        if (rnd() < 0.5) lines.push(it(names[Math.floor(rnd() * 6)], 1));
        const who = rnd();
        if (who < 0.45) await call('svc.createSale', { customerId: 'cash-sale', items: lines, paid: 0 });
        else { const c = who < 0.7 ? rahima : who < 0.85 ? jamal : sumon; const tot = lines.reduce((s, l) => s + l.qty * l.price, 0); await call('svc.createSale', { customerId: c, items: lines, paid: rnd() < 0.5 ? 0 : Math.round(tot / 2 / 100) * 100, method: 'cash' }); }
        n++; dayTally[d] = (dayTally[d] || 0) + 1;
      }
      if (d % 6 === 0) { Date.now = () => base + 19 * 3600e3; await call('svc.createPayment', { customerId: rahima, amount: 30000, method: d % 12 ? 'bkash' : 'cash' }); n++; dayTally[d]++; }
      if (d % 15 === 0) { Date.now = () => base + 20 * 3600e3; await call('svc.createPurchase', { supplierId: sup, items: [it('Miniket Rice 5kg', 10)].map((x) => ({ ...x, cost: 36000 })), paid: 100000, method: 'cash' }); }
      if (d % 20 === 0) { Date.now = () => base + 20.5 * 3600e3; await call('svc.paySupplier', { supplierId: sup, amount: 50000, method: 'bkash' }); }
    }
    // a quick baki 3 days ago, and a quick baki that was later linked to Jamal
    Date.now = () => d0.getTime() - 3 * DAY + 17 * 3600e3;
    const q1 = await call('svc.createQuickBaki', { items: [it('Tea 200g', 1)], paid: 0, tag: 'blue lungi' });
    Date.now = () => d0.getTime() - 2 * DAY + 17 * 3600e3;
    const q2 = await call('svc.createQuickBaki', { items: [it('Egg', 6)], paid: 0, tag: 'tall man' });
    Date.now = () => d0.getTime() - 2 * DAY + 18 * 3600e3;
    await call('svc.mergeQuick', { fromId: q2.id, toId: jamal });
    Date.now = real;
    // today: Rahima takes oil x2 + sugar = ৳465 on baki, a cash sale, a bKash payment
    const s465 = await call('svc.createSale', { customerId: rahima, items: [it('Soybean Oil 1L', 2), it('Sugar 1kg', 1)], paid: 0 });
    await call('svc.createSale', { customerId: 'cash-sale', items: [it('Lux Soap', 2)], paid: 12000 });
    await call('svc.createPayment', { customerId: jamal, amount: 20000, method: 'bkash' });
    return { n: n + 5, rahima, jamal, sup, s465: s465.id, q1: q1.entryId, dayTally, d10: dayTally[10] };
  });
  must(seed.n > 400, `${seed.n} entries over 3 months`);
  const chk0 = await fl('svc.checkBalances', {});
  must(!chk0.bad.length, `balance check: ${chk0.checked} khatas, every running balance = Owes now`);

  step('History (আরও › History; b075: Home lists everything itself) opens with Today selected');
  await toTab('settings'); await p.click('.snav [data-st="history"]');
  await p.waitForSelector('#v-history:not(.hidden) .hv'); await histReady();
  let H = await hist();
  must(H.count === 3 && (await p.$eval('#hvRange .hchip.on', (b) => b.dataset.hr)) === 'today', 'Today: 3 entries, Today chip on');
  must((await p.textContent('#crumbPage')).trim() === 'History', 'title: History');
  const dh = await p.textContent('.hv-dh');
  must(/TODAY/.test(dh) && /Sales ৳\s?5[,]?(85|850)/.test(dh.replace(/\s+/g, ' ')) && /· 2/.test(dh), 'day header: ' + dh.replace(/\s+/g, ' ').trim());
  const rowTxt = await p.$$eval('.hrow', (r) => r.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
  must(rowTxt.some((x) => /Rahima Begum/.test(x) && /Soybean Oil 1L/.test(x) && /৳\s?465 due/.test(x) && /Remind/.test(x)), 'Rahima row: items, "৳465 due" and the bell (b100: in place of "Tap ›")');
  must(rowTxt.some((x) => /Cash sale/.test(x) && /Cash/.test(x)), 'cash sale row with a Cash tag');
  must(rowTxt.some((x) => /Baki collected · Jamal Uddin/.test(x) && /Money received · bKash/.test(x) && /\+৳\s?200/.test(x)), 'payment row (b073): "Baki collected · Jamal Uddin", "Money received · bKash", +৳200');
  const sum = (await p.textContent('#hvSum')).replace(/\s+/g, ' ');
  must(/585/.test(sum) && /Cash ৳\s?120/.test(sum) && /Baki ৳\s?465/.test(sum) && /Received ৳\s?200/.test(sum), 'summary card: ' + sum.trim());
  const sumBox = await p.$eval('#hvSum', (e) => { const r = e.getBoundingClientRect(), n = document.querySelector('#sidebar').getBoundingClientRect(); return { bottom: r.bottom, navTop: n.top, bg: getComputedStyle(e).backgroundColor }; });
  must(sumBox.bottom <= sumBox.navTop + 1 && sumBox.bg === 'rgb(30, 58, 95)', 'navy summary card sits just above the nav');
  await shot('hs-01-today-en');

  step('Search by item name (English, Bangla, Banglish), by amount, by sale number');
  await p.click('#hvRange [data-hr=month]'); await histReady();
  const monthCount = (await hist()).count;
  H = await search('soybean');
  must(H.count > 0 && H.ids.includes(seed.s465), `"soybean": ${H.count} entries this month, the ৳465 sale among them`);
  const nOil = H.count;
  H = await search('সয়াবিন'); must(H.count === nOil, 'Bangla "সয়াবিন" finds the same ' + nOil);
  H = await search('soyabin'); must(H.count === nOil, 'Banglish "soyabin" finds the same ' + nOil);
  H = await search('465'); must(H.ids[0] === seed.s465, '"465" finds the ৳465 sale first (' + H.count + ')');
  H = await search('৪৬৫'); must(H.ids[0] === seed.s465, 'Bangla digits "৪৬৫" too');
  H = await search('blue lungi'); must(H.ids.includes(seed.q1), 'quick baki tag "blue lungi"');
  const qtxt = await p.textContent('.hrow');
  must(/Quick baki · blue lungi/.test(qtxt) && (await p.$('.hrow .ht-quick')), 'shown as "Quick baki · blue lungi" with the amber ? tile');
  await shot('hs-02-search-en');
  H = await search('rahima'); must(H.count > 3, `customer "rahima": ${H.count}`);
  await p.click('#hvX'); await histReady();
  must((await hist()).count === monthCount, 'clearing the search shows the month again');

  step('Date range with 📅: one day, then a from–to range');
  await p.click('#hvRange [data-hr=custom]'); await dlgOpen(); await dlgSettled();
  const d10 = await p.evaluate(() => { const d = new Date(); d.setHours(0, 0, 0, 0); const x = new Date(d.getTime() - 10 * 86400000); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; });
  await p.click('#dlg [data-cm=one]'); await p.fill('#dlg [name=from]', d10); await shot('hs-03-calendar-en');
  await p.click('#dlg .dlg-foot .primary'); await p.waitForTimeout(300); await histReady();
  H = await hist();
  const tally10 = seed.dayTally[10];
  must(H.count === tally10, `one day (${d10}): ${H.count} entries = ${tally10} seeded`);
  must((await p.$$('.hv-dh')).length === 1, 'a single day header');
  await p.click('#hvRange [data-hr=custom]'); await dlgOpen(); await dlgSettled();
  await p.click('#dlg [data-cm=range]');
  const d60 = await p.evaluate(() => { const x = new Date(Date.now() - 60 * 86400000); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; });
  await p.fill('#dlg [name=from]', d60);
  const dToday = await p.evaluate(() => { const x = new Date(); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; });
  await p.fill('#dlg [name=to]', dToday);
  await p.click('#dlg .dlg-foot .primary'); await p.waitForTimeout(300); await histReady();
  H = await hist();
  must(H.count > 300 && H.shown >= 50 && H.shown < H.count, `60 days: ${H.count} entries, ${H.shown} loaded so far (50 at a time)`);
  const chipTxt = await p.textContent('#hvRange .hchip.on');
  must(/–/.test(chipTxt), 'the 📅 chip shows the range: ' + chipTxt.trim());
  // infinite scroll
  const before = H.shown;
  for (let i = 0; i < 4; i++) { await p.evaluate(() => { const v = document.querySelector('#v-history'); v.scrollTop = v.scrollHeight; }); await p.waitForTimeout(500); }
  H = await hist();
  must(H.shown > before, `scrolling loads more: ${before} → ${H.shown}`);
  const stick = await p.evaluate(() => { const v = document.querySelector('#v-history'); v.scrollTop = 1500; const top = document.querySelector('#hvTop').getBoundingClientRect(); const heads = [...document.querySelectorAll('.hv-dh')].map((h) => h.getBoundingClientRect().top); const vt = v.getBoundingClientRect().top; return { top: top.top - vt, bottom: top.bottom - vt, heads: heads.slice(0, 8).map((t) => Math.round(t - vt)), stuck: heads.some((t) => Math.abs(t - top.bottom) < 3) }; });
  await shot('hs-04-range-scroll-en');
  must(Math.abs(stick.top) < 2 && stick.stuck, 'search bar and a day header stay at the top while scrolling');
  await shot('hs-04-range-scroll-en');

  step('Type chips: Received / Baki / Cash / Returns; empty state');
  await p.click('#hvTypes [data-ht=received]'); await p.waitForTimeout(500); await histReady();
  H = await hist();
  must(H.count > 5 && (await p.$$eval('.hrow .htag', (t) => t.every((x) => x.classList.contains('received')))), `Received: ${H.count}, all blue Received tags`);
  await p.click('#hvTypes [data-ht=return]'); await p.waitForTimeout(500); await histReady();
  must((await hist()).count === 0 && /Nothing in this period/.test(await p.textContent('#hvList')), 'Returns: "Nothing in this period"');
  must(await p.$('#hvClear'), '"Clear filters" offered');
  await p.click('#hvClear'); await histReady();
  must((await p.$eval('#hvTypes .hchip.on', (b) => b.dataset.ht)) === 'all', 'Clear filters → All');

  step('Open the ৳465 sale: items, totals, customer box');
  await p.click('#hvRange [data-hr=today]'); await histReady();
  await p.click(`[data-he="${seed.s465}"]`); await dlgOpen(); await dlgSettled();
  // b073: an unpaid baki opens the আদায় sheet; "Details ›" is the entry itself
  must(/Still due\s*৳\s?465/.test(await p.textContent('#dlg .cs-due')), 'b073: the unpaid ৳465 opens the আদায় sheet first');
  await viaDetails();
  let E = await p.evaluate(() => window.__flEntry);
  const edTxt = (await p.textContent('#dlg .ed')).replace(/\s+/g, ' ');
  must(new RegExp('Sale #' + E.no).test(edTxt) && /^Due$/.test(await p.textContent('#dlg .ed-top .htag')), `"Sale #${E.no}" with (b088) a Due chip`);
  must(/by Karim/.test(edTxt), 'date · time · by Karim');
  must(/Rahima Begum/.test(edTxt) && /Now owes ৳/.test(edTxt) && /Open khata/.test(edTxt), 'customer box: name, Now owes (red), Open khata ›');
  must(/Soybean Oil 1L/.test(edTxt) && /2 \w* ?× ৳\s?190/.test(edTxt) && /৳\s?380/.test(edTxt), 'item line: Soybean Oil 1L, 2 × ৳190, ৳380');
  must(/Paid now · Cash\s?৳\s?0/.test(edTxt) && /Added to baki\s?৳\s?465/.test(edTxt), 'totals: (b088 compact: no Items total line without a discount) Paid now, Added to baki (red)');
  must(await p.$('#edPrint') && await p.$('#edShare') && await p.$('#edEdit') && await p.$('#edReturn') && await p.$('#edHide') && await p.$('#edDel') && !(await p.$('#edVoid')), 'Print · Share · Edit · Return; (b087) Hide from Home · Delete completely, no Void');
  await shot('hs-05-detail-en');
  const owes0 = await owesNow(seed.rahima);
  must(E.due === owes0, 'Now owes = the customer’s balance ' + owes0 / 100);

  step('Return one item (1 oil): stock up, baki down, running balance follows');
  const oilId = (await fl('svc.listProducts', {})).find((x) => x.name_en === 'Soybean Oil 1L').id;
  const oil0 = (await fl('svc.stockLevels', {}))[oilId];
  await p.click('#edReturn'); await dlgOpen(); await dlgSettled();
  await p.click('#dlg .rt-row:nth-child(1) [data-d="1"]'); await p.waitForTimeout(100);
  must(/190/.test(await p.textContent('#rtVal')), 'return value ৳190');
  must(await p.$('#dlg .rt-how [data-h=baki].on'), 'credit sale: "Off the baki" is chosen');
  await shot('hs-06-return-en');
  await p.click('#dlg .dlg-foot .primary'); await p.waitForTimeout(600); await dlgOpen(); await dlgSettled();
  E = await p.evaluate(() => window.__flEntry);
  must(E.returnable[0] === 1 && /1 returned/.test(await p.textContent('#dlg .ed')), 'the sale now shows "1 returned"; 1 more can come back');
  must((await fl('svc.stockLevels', {}))[oilId] === oil0 + 1, 'oil stock +1');
  const owes1 = await owesNow(seed.rahima);
  must(owes1 === owes0 - tk(190), `Rahima owes ৳${owes1 / 100} (৳190 less)`);
  must(!(await p.$('#edEdit')), 'a sale with a return cannot be edited (void the return first)');

  /** b124: turn the khata's pages back until this line is on view */
  const toLine = async (id) => {
    const here = () => p.$(`.kpg-led .lr[data-ke="${id}"]`), turn = async (d) => { const f = await p.evaluate(() => window.__flKhata); const n = f.page + d; if (n < 1 || n > f.pages) return false; await p.evaluate((k) => document.querySelectorAll('.kp-pbar button')[k < 0 ? 0 : 2].click(), d); await p.waitForFunction((k) => window.__flKhata.page === k, n); await p.waitForTimeout(260); return true; };
    while (!(await here()) && (await turn(1))) { /* to the last page */ }
    while (!(await here()) && (await turn(-1))) { /* …and back to the first */ }
  };
  step('Open khata from the sheet: running balance; the last line = Owes now');
  await p.click('#edKhata'); await p.waitForSelector('.kpg .kh-sec .kpg-led', { timeout: 8000 }); await p.waitForFunction(() => !document.querySelector('#dlg').open);
  let K = await khata();
  must(K.closing === owes1 && K.last === owes1 && K.owes === owes1, `(b090) the khata page: last balance ৳${K.last / 100} = Owes now`);
  const navy = await p.evaluate(() => ({ t: document.querySelector('.kpg-due').textContent.replace(/\s+/g, ' '), btn: !!document.querySelector('.kpg-got'), th: [...document.querySelectorAll('.kpg-led .lr.lh > div')].map((x) => x.textContent).join('|') }));
  must(/Total baki/.test(navy.t) && navy.btn && navy.th === 'Date|Details|Baki given|Got|Baki left', '(b090) paper card: Total baki; ✓ Got money; ' + navy.th);
  // (b124: the khata is in pages of ten lines — read them all, newest page first, then come back)
  const ret = []; let mons = 0;
  for (let i = 0; i < 60; i++) {
    const g = await p.evaluate(() => ({ r: [...document.querySelectorAll('.kpg-led > .lr:not(.lh)')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()), m: document.querySelectorAll('.kpg-led .kpg-mon').length, f: window.__flKhata.page }));
    ret.push(...g.r); mons += g.m; if (g.f <= 1) break;
    await p.evaluate(() => document.querySelector('.kp-pbar button').click()); await p.waitForFunction((n) => window.__flKhata.page === n, g.f - 1); await p.waitForTimeout(260);
  }
  must(ret.some((x) => /Return ·.*Soybean Oil 1L/.test(x) && /৳\s?190/.test(x)), 'the return line: ৳190 in "Got"');
  await p.evaluate(() => document.querySelector('.kh-sec').scrollIntoView());
  await shot('hs-07-khata-en');
  must(K.opening === 0 && K.last === owes1 && K.rows > 50, `the whole page: ${K.rows} lines, ends at Owes now`);
  let run = 0; must(K.lines.every((l, i) => { run = l.cols[0] || l.cols[1] || i > 0 ? run + l.cols[0] - l.cols[1] : l.balance; return run === l.balance; }), 'every line: before + Baki given − Got = Baki left');
  must(ret.some((x) => /Got money \(bKash\)/.test(x) && /৳\s?300/.test(x)) && mons >= 2, 'payment lines read "Got money (bKash) ৳300"; month dividers');

  step('Edit a sale from the khata: the running balance and Owes now follow');
  // the newest Rahima sale before today: change its quantity
  const lastSale = await p.evaluate((skip) => { const rows = [...document.querySelectorAll('.kpg-led .lr[data-ke]')]; const r = rows.reverse().find((x) => x.querySelector('.kg').textContent.trim() && !/^Return|Earlier|Baki added/.test(x.querySelector('.kw').textContent.trim()) && x.dataset.ke !== skip); return r && r.dataset.ke; }, seed.s465);
  await toLine(lastSale); await p.click(`.kpg-led .lr[data-ke="${lastSale}"]`); await dlgOpen(); await dlgSettled(); await viaDetails();
  const before2 = await p.evaluate(() => window.__flEntry);
  const d2 = await fl('svc.entryDetail', { id: lastSale });
  await p.click('#edEdit'); await dlgOpen(); await p.waitForTimeout(600);
  must(/Editing Sale #/.test(await p.textContent('#dlg .edit-ban')), 'the Sell sheet says "Editing Sale #' + before2.no + '"');
  await shot('hs-08-edit-en');
  await p.click('#rows .ci:nth-child(1) .plus'); await p.waitForTimeout(150);
  await p.click('#sellSave'); await p.waitForTimeout(900); await dlgOpen(); await dlgSettled();
  const E2 = await p.evaluate(() => window.__flEntry);
  const add = d2.entry.items[0].price;
  must(E2.no === before2.no && /Edited ·/.test(await p.textContent('#dlg .ed-foot')), `same number #${E2.no}, "Edited · time · by Karim"`);
  const owes2 = await owesNow(seed.rahima);
  const paidPart = d2.entry.paid;
  must(owes2 === owes1 + add || (paidPart > 0 && owes2 === owes1 + add), `Owes now +৳${add / 100} (one more ${d2.entry.items[0].name})`);
  await p.click('#dlg .ed-foot [data-he]'); await dlgOpen(); await dlgSettled();
  must(/earlier version/.test(await p.textContent('#dlg .ed-ban')), '"See earlier version" shows the old one, marked as the earlier version');
  await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(600);
  K = await khata();
  must(K.last === owes2 && K.closing === K.owes, `khata last balance ৳${K.last / 100} = Owes now after the edit`);

  step('(b087) Delete the ৳465 sale completely: its return goes too, stock and baki back');
  const owesBeforeVoid = await owesNow(seed.rahima);
  const oilBV = (await fl('svc.stockLevels', {}))[oilId];
  await toLine(seed.s465); await p.click(`.kpg-led .lr[data-ke="${seed.s465}"]`); await dlgOpen(); await dlgSettled(); await viaDetails();
  await p.click('#edDel'); await p.waitForSelector('#txdYes');
  must(/Delete it completely\?/.test(await p.textContent('#dlg h2')) && /What will change/.test(await p.textContent('#dlg')) && /return is deleted too/.test(await p.textContent('#dlg')), 'confirm: "Delete it completely?", what will change, its return goes too');
  await p.click('#txdYes'); await p.waitForSelector('.txv-pad');
  for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.txv-pad [data-k="${k}"]`);
  await p.waitForTimeout(900);
  must((await fl('svc.stockLevels', {}))[oilId] === oilBV + 1, 'oil stock +1 (sold 2, 1 already returned: deleting puts back the other one)');
  const owes3 = await owesNow(seed.rahima);
  must(owes3 === owesBeforeVoid - tk(465) + tk(190), `Owes now ৳${owes3 / 100} (৳465 sale and its ৳190 return both gone)`);
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); }); await p.waitForTimeout(600);
  K = await khata();
  must(K.last === owes3 && K.closing === K.owes, 'khata still ends at Owes now');
  // (b096: no "বাতিলগুলো দেখান" checkbox — ⋮ কাটা লাইন দেখান is on by default)
  must(!(await p.$(`.kpg-led .lr[data-ke="${seed.s465}"]`)), 'a deleted sale is not on the page at all (even with ⋮ কাটা লাইন দেখান on)');
  const chk1 = await fl('svc.checkBalances', {});
  must(!chk1.bad.length, 'balance check after edit, return and delete: every khata matches');

  step('History: voided entries under All only; Reports → All transactions; More → History');
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
  await toTab('counter'); await p.waitForTimeout(300);
  await toTab('settings'); await p.click('.snav [data-st="history"]'); await histReady();
  must(!(await p.$(`[data-he="${seed.s465}"]`)), '(b087) the deleted sale is not in History, not even under All');
  await p.click('#hvTypes [data-ht=baki]'); await p.waitForTimeout(500); await histReady();
  must(!(await hist()).ids.includes(seed.s465), '…and hidden under Baki');
  await shot('hs-09-voided-en');
  await toTab('reports'); await p.waitForTimeout(800);
  await p.click('#v-reports .rep-periods [data-p=month]'); await p.waitForTimeout(800);
  await p.click('#goHist'); await histReady();
  must((await p.$eval('#hvRange .hchip.on', (b) => b.dataset.hr)) === 'month', 'Reports (This month) → All transactions → History with Month');
  await toTab('settings'); await p.waitForSelector('#v-settings [data-st=history]');
  await p.click('#v-settings [data-st=history]'); await histReady();
  must(!(await p.$('#v-history.hidden')), 'More → History (Shop group)');
  await p.click('#crumbBack'); await p.waitForTimeout(400);
  must(!(await p.$('#v-settings.hidden')), 'back arrow returns to More');

  step('Supplier page: dena as a running balance (bought +, paid −)');
  await p.click('#v-settings [data-st=suppliers]'); await p.waitForTimeout(500);
  await p.click('#v-settings .sup-card, #v-settings [data-sup]').catch(() => {});
  await p.evaluate(() => { const b = document.querySelector('#v-settings [data-sup], #v-settings .sup-row, #v-settings .sup-card'); if (b) b.click(); });
  await p.waitForFunction(() => window.__flDena, null, { timeout: 8000 });
  const D = await p.evaluate(() => window.__flDena);
  must(D.closing === D.owed && D.rows > 5, `dena table: ${D.rows} lines, last balance ৳${D.closing / 100} = dena`);
  await p.evaluate(() => document.querySelector('#supKh').scrollIntoView());
  await shot('hs-10-supplier-en');
  await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(400);

  const disc = await fl('svc.createSale', { customerId: seed.jamal, items: [{ name: 'Miniket Rice 5kg', qty: 1, price: 40000 }, { name: 'Egg', qty: 12, price: 1200 }], discount: 1400, paid: 30000, method: 'nagad' });
  step('Bangla + dark: History, the detail sheet, the khata');
  await p.evaluate(async () => { await window.fl.call('local.set', { lang: 'bn', theme: 'dark' }); });
  await p.waitForTimeout(2500); // (the database is written a moment after the last change)
  await p.reload(); await p.waitForTimeout(2500);
  await p.evaluate(async () => { try { const st = await window.fl.call('auth.staff'); await window.fl.call('auth.login', { staffId: st.find((x) => x.role === 'owner').id, pin: '1234' }); } catch (e) {} });
  await home(); await p.waitForTimeout(600);
  await p.evaluate(() => document.querySelector('#v-counter').scrollTo(0, 99999)); await p.waitForTimeout(200);
  await toTab('settings'); await p.click('.snav [data-st="history"]'); await histReady();
  await p.waitForFunction(() => (document.querySelector('#crumbPage') || {}).textContent === 'সব হিসাব', null, { timeout: 5000 }).catch(() => {});
  must((await p.textContent('#crumbPage')).trim() === 'সব হিসাব' && /আজ/.test(await p.textContent('#hvRange')), 'Bangla: "সব হিসাব", chips আজ · গতকাল …');
  must(/[০-৯]/.test(await p.textContent('#hvSum')), 'Bangla digits in the summary');
  await shot('hs-11-today-bn-dark');
  await p.click(`[data-he="${disc.id}"]`); await dlgOpen(); await dlgSettled(); await viaDetails();
  const bnTxt = (await p.textContent('#dlg .ed')).replace(/\s+/g, ' ');
  must(/ছাড়\s?− ৳\s?১৪/.test(bnTxt) && /\sমোট\s?৳\s?৫৩০/.test(bnTxt) && /এখন দিলেন · নগদ \(মোবাইল\)\s?৳\s?৩০০/.test(bnTxt) && /বাকিতে যোগ\s?৳\s?২৩০/.test(bnTxt), 'a discounted sale: ছাড়, মোট ৳৫৩০, Nagad ৳৩০০, বাকিতে যোগ ৳২৩০');
  await shot('hs-12b-discount-bn-dark');
  await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(300);
  await p.click('#hvRange [data-hr=month]'); await histReady();
  H = await search('চিনি'); must(H.count > 0, `Bangla item search "চিনি": ${H.count}`);
  await p.click('.hrow'); await dlgOpen(); await dlgSettled();
  must(/বিক্রি #[০-৯]+|বাকি আদায়/.test(await p.textContent('#dlg .ed-top h2')), 'the sheet title in Bangla');
  await shot('hs-12-detail-bn-dark');
  await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(400);
  await p.click('#hvX'); await histReady();
  H = await search('রহিমা');
  await p.evaluate(async (id) => { window.__flKhata = null; }, seed.rahima);
  await p.click('.hrow'); await dlgOpen(); await dlgSettled(); await viaDetails(); // (b087: the first row is now an open baki)
  await p.click('#edKhata'); K = await khata(); await p.waitForFunction(() => !document.querySelector('#dlg').open);
  must(K.last === await owesNow(seed.rahima), 'Bangla: khata last balance = Owes now');
  must(/বাকি থাকল/.test(await p.textContent('.kpg-led')), '(b090) "বাকি থাকল"');
  await p.evaluate(() => document.querySelector('.kh-sec').scrollIntoView());
  await shot('hs-13-khata-bn-dark');
  await p.evaluate(async () => { await window.fl.call('local.set', { theme: 'light' }); }); await p.waitForTimeout(300);
  await shot('hs-14-khata-bn-light');

  step('Speed: History with 10,000+ entries (sql.js on the page)');
  if (process.env.BIG !== '0') {
    const tSeed = await p.evaluate(async () => {
      const t0 = performance.now(), real = Date.now.bind(Date), base = real() - 90 * 86400000;
      const pid = (await window.fl.call('svc.listProducts', {}))[0];
      for (let i = 0; i < 9600; i++) { Date.now = () => base + i * 800000; await window.fl.call('svc.createSale', { customerId: 'cash-sale', items: [{ name: pid.name, productId: pid.id, qty: 1, price: 5000 + (i % 9) * 100 }], paid: 0 }); }
      Date.now = real;
      return Math.round(performance.now() - t0);
    });
    const t = await p.evaluate(async () => {
      const call = (a) => window.fl.call('svc.history', a), tz = new Date().getTimezoneOffset();
      let t0 = performance.now(); const all = await call({ from: 0, limit: 50, tz }); const a = performance.now() - t0;
      t0 = performance.now(); await call({ from: 0, offset: 50, limit: 50, tz }); const b = performance.now() - t0;
      t0 = performance.now(); const sr = await call({ from: 0, q: 'sugar', limit: 50, tz }); const c = performance.now() - t0;
      const d0 = new Date(); d0.setHours(0, 0, 0, 0);
      t0 = performance.now(); await call({ from: d0.getTime(), to: d0.getTime() + 86400000, tz }); const d = performance.now() - t0;
      return { count: all.count, a: Math.round(a), b: Math.round(b), c: Math.round(c), d: Math.round(d), sr: sr.count };
    });
    must(t.count > 10000, `${t.count} entries (seeded in ${Math.round(tSeed / 1000)} s)`);
    must(t.a < 1500 && t.b < 1500 && t.c < 2500 && t.d < 300, `all dates: first page ${t.a} ms, next ${t.b} ms, search ${t.c} ms; today ${t.d} ms`);
  }
  const chk2 = await fl('svc.checkBalances', {});
  must(!chk2.bad.length, `final balance check: ${chk2.checked} khatas match`);
  must(!errs.length, 'no page errors: ' + errs.slice(0, 5).join(' | '));
  await browser.close(); await srv.close();
  console.log('\nALL HISTORY CHECKS PASSED');
}
main().catch((e) => { console.error(e); process.exit(1); });
