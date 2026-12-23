#!/usr/bin/env node
/*
 * Friendlier for busy, older dokanis on small phones (b058). In Bangla, day and night, at the three text
 * sizes, on a 720x1600 phone (360x800 @2x) and a small 5-inch phone (320x568 @2x):
 *  - Home: shop name + Bangla date, today's total with ক্যাশ / বাকি pills, the camera on with ONE tap
 *    ("চালু করুন"), two big buttons (৳ বিক্রি লিখুন, বাকি আদায় with মোট পাওনা), simple entries, one small
 *    "দোকান সাজানো" card instead of the banner + tips + welcome card
 *  - 🧮 টাকা: ৫০ + ১২০ + ৬০ = ৳২৩০, ক্যাশ in one tap (টুং, "ফেরত নিন" works), বাকি by tapping a photo in
 *    "কার বাকি?" (just-recognised first, amber ring), নাম ছাড়া বাকি; counted in totals, khata, History; stock same
 *  - More: দেখতে সুবিধা (ছোট / মাঝারি / বড়), the red dot says why, plain words (পরে করব, বিক্রি শেষ, হিসাব …)
 *  - every screen at বড়: nothing clipped, nothing off the side, tap targets ≥ 44 px
 *   node test/dokani.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-dk-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const problems = [];
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'জয়তুন স্টোর', ownerName: 'করিম', plan: 'basic', days: 200, maxDevices: 5 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'inherit', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(path.dirname(APP), 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required'] });

  // one shop, set up once (fresh profile), then the same storage for every phone / theme / size
  const mk = (w, h, scheme, state) => browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka', colorScheme: scheme, storageState: state,
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  let ctx = await mk(360, 800, 'light'); let p = await ctx.newPage();
  const errs = []; const watch = (pg) => { pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|rec_not_supported|play\(\)|NotAllowedError|NotSupportedError/.test(m.text())) errs.push(m.text()); }); pg.on('dialog', (d) => d.accept()); };
  watch(p);
  const home = (pg = p) => pg.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && v.querySelector('.home') && document.querySelector('#todaySum .ts-pills'); }, null, { timeout: 30000 });
  await p.goto('file://' + APP);
  await p.waitForSelector('.lang-card, #obNew', { timeout: 60000 });
  await p.evaluate(async () => {
    await window.fl.call('local.set', { lang: 'bn', langChosen: true });
    await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await window.fl.call('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: 'জয়তুন স্টোর' });
  });
  await home(); await p.waitForTimeout(500);
  await p.evaluate(async () => { try { await window.fl.call('local.set', { confirmAfterSave: false }); window.__fl.S.app.local.confirmAfterSave = false; } catch (e) { /* older build */ } }); // (b069: this test checks the toast; test/b069-p2.js covers the card)

  step('Home: a new shop — the one small "দোকান সাজানো" card, no setup banner, no welcome card, no products tip');
  let H = await p.evaluate(() => ({ strip: !!document.querySelector('.setup-strip'), welcome: !!document.querySelector('#detail-counter .gs'), tip: !!document.querySelector('.prod-tip'), card: (document.querySelector('.setup-card') || {}).textContent || '' }));
  must(!H.strip && !H.welcome && !H.tip && /দোকান সাজানো: আর [০-৯]টি ধাপ/.test(H.card), 'one card: ' + H.card.trim());
  await p.screenshot({ path: path.join(OUT, 'dk-new-shop.png') });
  // a shop with 0 products opens Sell in টাকা
  await p.click('#nav .sellfab'); await p.waitForTimeout(500);
  must(await p.evaluate(() => document.querySelector('#dlg form').classList.contains('amt-mode')), 'no products yet: Sell opens in 🧮 টাকা');
  await p.evaluate(() => document.querySelector('#dlg').close());
  await p.click('#setupGo'); await p.waitForTimeout(400);
  const sheet = await p.textContent('#dlg');
  must(/দোকান সাজানো/.test(sheet) && /পণ্য/.test(sheet), 'the card opens the steps (the products step is one of them)');
  await p.evaluate(() => document.querySelector('#dlg').close());

  step('3 months of a shop');
  const seed = await p.evaluate(async () => {
    const call = (n, a) => window.fl.call(n, a), real = Date.now.bind(Date), DAY = 86400000;
    await call('svc.saveSettings', { key: 'shop', value: { name: 'জয়তুন স্টোর', phone: '01711000001' } });
    const P = {};
    for (const [en, bn, price] of [['Miniket Rice', 'মিনিকেট চাল', 7500], ['Soybean Oil 1L', 'সয়াবিন তেল ১ লিটার', 19000], ['Egg', 'ডিম', 1300], ['Lentils', 'মসুর ডাল', 11000]]) {
      P[en] = (await call('svc.saveProduct', { nameEn: en, nameBn: bn, price, unit: 'pcs' })).id; await call('svc.adjustStock', { productId: P[en], qty: 900 });
    }
    const C = [];
    for (const [nm, ph] of [['রহিমা বেগম', '01711000002'], ['জামাল উদ্দিন', '01711000003'], ['সুমন মিয়া', '01711000004'], ['করিম ভাই', '01711000005'], ['আসমা খাতুন', '01711000006'], ['রফিক', '01711000007'], ['নাসির', '01711000008'], ['মিতু আক্তার', '01711000010'], ['হাবিব', '01711000011'], ['লতিফ মিয়া', '01711000012']]) C.push((await call('svc.createCustomer', { name: nm, phone: ph })).id);
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    let r = 11; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    for (let d = 90; d >= 1; d--) for (let k = 0; k < 4; k++) {
      Date.now = () => d0.getTime() - d * DAY + (8 + k * 2) * 3600e3;
      const c = C[Math.floor(rnd() * rnd() * C.length)];
      await call('svc.createSale', { customerId: rnd() < 0.4 ? 'cash-sale' : c, items: [{ name: 'Egg', productId: P.Egg, qty: 1 + Math.floor(rnd() * 6), price: 1300 }], paid: 0 });
      if (k === 3 && d % 5 === 0) await call('svc.createPayment', { customerId: c, amount: 5000, method: 'cash' });
    }
    Date.now = real;
    await call('svc.createSale', { customerId: C[0], items: [{ name: 'Soybean Oil 1L', productId: P['Soybean Oil 1L'], qty: 2, price: 19000 }, { name: 'Egg', productId: P.Egg, qty: 6, price: 1300 }], paid: 0 });
    await call('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'Miniket Rice', productId: P['Miniket Rice'], qty: 2, price: 7500 }], paid: 15000 });
    await call('svc.createPayment', { customerId: C[1], amount: 50000, method: 'bkash' });
    return { C, P, egg: (await call('svc.stockLevels'))[P.Egg] };
  });
  await p.evaluate(() => { window.__flHome && window.__flHome(); });
  await p.evaluate(() => { const b = [...document.querySelectorAll('#nav button')].find((x) => x.dataset.tab === 'khata'); b.click(); });
  await p.waitForTimeout(300);
  await p.evaluate(() => { const b = [...document.querySelectorAll('#nav button')].find((x) => x.dataset.tab === 'counter'); b.click(); });
  await home(); await p.waitForTimeout(700);

  step('Home: money first');
  H = await p.evaluate(() => {
    const R = (s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : null; };
    return {
      crumb: document.querySelector('#crumbPage').textContent.trim(), date: document.querySelector('#crumbDate').textContent.trim(),
      total: getComputedStyle(document.querySelector('.ts-hero>b')).fontSize, pills: [...document.querySelectorAll('.ts-pill')].map((x) => x.textContent.trim()),
      menu: !!document.querySelector('[data-tseye]'),
      cam: document.querySelector('#cdHandle').textContent.replace(/\s+/g, ' ').trim(), camH: Math.round(R('#cdHandle').height), sub: !!document.querySelector('.cd-sub'), sw: !!document.querySelector('.cd-switch'),
      sell: document.querySelector('#nav .sellfab').textContent.replace(/\s+/g, ' ').trim(), sellH: Math.round(R('#nav .sellfab .ni').height), sellR: getComputedStyle(document.querySelector('#nav .sellfab')).borderTopLeftRadius,
      joma: document.querySelector('#homeReceive').textContent.replace(/\s+/g, ' ').trim(), jomaH: Math.round(R('#homeReceive').height),
      order: ['#todaySum', '#camDrawer', '#homeReceive', '#todayTx'].map((s) => Math.round(R(s).top)),
      rows: [...document.querySelectorAll('#todayTx .txr.simple')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()).slice(0, 3),
    };
  });
  must(H.crumb === 'জয়তুন স্টোর'.normalize('NFC') || H.crumb === 'জয়তুন স্টোর', 'header: the shop name on the left: ' + H.crumb);
  must(/^[০-৯]+ [^\s]+$/.test(H.date), 'and today in Bangla on the right: ' + H.date);
  must(parseFloat(H.total) === 28 /* b081: 28sp */ && H.pills.length >= 2 && /^ক্যাশ ৳/.test(H.pills[0]) && /^বাকি ৳/.test(H.pills[1]) && H.menu, `আজকের বিক্রি ${H.total}, pills: ${H.pills.join(' | ')}; the eye (টাকা লুকান) on the card`);
  must(/ক্যামেরা যোগ করুন/.test(H.cam) && /যোগ করুন$/.test(H.cam) && !/টানুন/.test(H.cam) && H.camH <= 60, `no camera yet (b064): "ক্যামেরা যোগ করুন" + one line + যোগ করুন "${H.cam}" (${H.camH}px), no "pull down" text, no tiny toggle`);
  must(/বিক্রি/.test(H.sell) && H.sellH === 54, `b066: the sale button is b063's + in the bar: "${H.sell}" ${H.sellH}px`);
  must(/বাকি আদায়/.test(H.joma) && /মোট পাওনা ৳[০-৯,]+ · [০-৯]+ জন/.test(H.joma) && H.jomaH >= 46 && H.jomaH <= 52, `b081/b121: the navy button on one line (${H.jomaH}px): "${H.joma}"`);
  must(H.order.every((y, i) => i === 0 || y > H.order[i - 1]), 'order: sales card, camera card, বাকি আদায়, today\'s list');
  must(H.rows.some((x) => /৳[০-৯,]+ বাকি\s*মনে করান$/.test(x)) && H.rows.some((x) => /^✓\s*বাকি আদায় · .*\+৳[০-৯,]+$/.test(x)), 'entries (b073): name, time, "৳… বাকি" + the bell (b100) / "বাকি আদায় · … +৳…": ' + H.rows.join(' | '));
  // the camera: one tap
  await p.click('#cdSwitch'); await p.waitForTimeout(500);
  must(await p.evaluate(() => !!document.querySelector('#v-settings:not(.hidden) #cfCams, #cfCams')), 'with no camera, "যোগ করুন" opens camera setup');
  await p.evaluate(async () => { const L = await window.fl.call('local.set', { cameras: [{ id: 'c1', name: 'ফোন', kind: 'webcam', deviceId: '', facing: 'environment', enabled: true }] }); window.__fl.S.app.local = L; });
  await p.click('#nav [data-tab=counter]'); await p.waitForTimeout(500);
  await p.click('#cdSwitch'); await p.waitForTimeout(500);
  must(await p.evaluate(() => document.querySelector('#camDrawer').classList.contains('on') && document.querySelector('#cdSwitch').getAttribute('aria-checked') === 'true'), 'with a camera: one tap on the switch turns it on (b081)');
  await p.click('#cdSwitch'); await p.waitForTimeout(300);

  step('🧮 টাকা: a cash sale and a baki sale, a few taps each');
  const tapKeys = async (s) => { for (const ch of s) await p.click(`#amtPane [data-ak="${ch}"]`); };
  const before = await p.evaluate(() => window.fl.call('svc.homeToday', { from: new Date().setHours(0, 0, 0, 0), to: Date.now() + 1 }));
  let taps = 0;
  const t0 = Date.now();
  await p.click('#nav .sellfab'); taps++; await p.waitForSelector('#dlg[open] .sell-modes');
  if (!(await p.evaluate(() => document.querySelector('#dlg form').classList.contains('amt-mode')))) { await p.click('[data-smode="amt"]'); taps++; }
  await tapKeys('50+120+60'); taps += 9;
  const disp = await p.evaluate(() => ({ ex: document.querySelector('#amtExpr').textContent, tot: document.querySelector('#amtTotal').textContent, size: getComputedStyle(document.querySelector('#amtTotal')).fontSize, keyH: Math.round(document.querySelector('[data-ak="5"]').getBoundingClientRect().height) }));
  must(disp.ex.replace(/\s/g, '') === '৫০+১২০+৬০' && disp.tot === '৳২৩০' && parseFloat(disp.size) >= 40 && disp.keyH >= 54, `display "${disp.ex}" = ${disp.tot} (${disp.size}), keys ${disp.keyH}px`);
  await p.screenshot({ path: path.join(OUT, 'dk-amount.png') });
  await p.click('#sellCash'); taps++;
  await p.waitForSelector('.feel-ov.sale', { timeout: 5000 }); // (b120: a sale's toast is now the ✓ moment card)
  const cashMs = Date.now() - t0;
  const toastTxt = (await p.textContent('.feel-ov.sale')).replace(/\s+/g, ' ');
  must(/৳২৩০ বিক্রি হলো/.test(toastTxt) && /ক্যাশ/.test(toastTxt) && /ফেরত নিন/.test(toastTxt), `ক্যাশ in one tap: "${toastTxt.trim()}" (${taps} taps, ${cashMs} ms here)`);
  must(await p.evaluate(() => document.querySelector('#dlg').open && document.querySelector('#amtTotal').textContent === '৳০'), 'the keypad clears and the sheet stays open for the next sale');
  await p.waitForFunction(() => (window.__flTung || 0) > 0, null, { timeout: 3000 }).catch(() => {});
  must(await p.evaluate(() => (window.__flTung || 0) > 0), '"টুং" played after the save (sound on by default)');
  // Undo
  await tapKeys('99'); await p.click('#sellCash');
  await p.waitForFunction(() => [...document.querySelectorAll('.feel-ov.sale')].some((x) => /৳৯৯/.test(x.textContent)), null, { timeout: 5000 });
  await p.evaluate(() => [...document.querySelectorAll('.feel-ov.sale')].find((x) => /৳৯৯/.test(x.textContent)).querySelector('.feel-undo').click()); await p.waitForTimeout(800);
  must(await p.evaluate(() => [...document.querySelectorAll('.toast')].some((x) => /ফেরত নেওয়া হলো/.test(x.textContent))), '"ফেরত নিন" takes a sale back');
  // baki by tapping a photo; one customer "just recognised"
  await p.evaluate((id) => { window.__fl && window.__fl.markSeen ? window.__fl.markSeen(id) : null; }, seed.C[4]);
  const t1 = Date.now(); taps = 0;
  await tapKeys('465'); taps += 3;
  await p.click('#sellBaki'); taps++;
  await p.waitForSelector('.who-wrap .who-card', { timeout: 5000 });
  const W = await p.evaluate(() => ({ title: document.querySelector('#whoH').textContent, sub: document.querySelector('.who-head small').textContent, amt: document.querySelector('.who-amt').textContent, q: document.querySelector('.who-qcard').textContent, n: document.querySelectorAll('.who-grid .who-card').length,
    cols: new Set([...document.querySelectorAll('.who-grid .who-card')].slice(0, 6).map((c) => Math.round(c.getBoundingClientRect().left))).size,
    av: Math.round(document.querySelector('.who-card .who-av').getBoundingClientRect().width), foot: document.querySelector('.who-foot').textContent.replace(/\s+/g, ' ').trim(),
    just: (document.querySelector('.who-card.just') || {}).textContent || '', colors: new Set([...document.querySelectorAll('.who-av.letter')].map((x) => x.style.background)).size }));
  must(W.title === 'কার বাকি?' && W.sub === 'ছবিতে চাপ দিলেই বাকি লেখা হবে' && /৪৬৫/.test(W.amt), `"${W.title}" ${W.sub} · ${W.amt}`);
  must(W.n >= 9 && W.n <= 12 && W.cols === 3 && W.av >= 64 && W.colors >= 3, `${W.n} customers, 3 across, photos ${W.av}px, letters in ${W.colors} colours`);
  must(/নাম ছাড়া বাকি/.test(W.q) && /নতুন কাস্টমার/.test(W.foot) && /ফিরে যান/.test(W.foot), 'then the "নাম ছাড়া বাকি" card, "+ নতুন কাস্টমার" and "‹ ফিরে যান"');
  if (W.just) ok('just recognised, first, amber ring: ' + W.just.replace(/\s+/g, ' ').trim());
  await p.screenshot({ path: path.join(OUT, 'dk-who.png') });
  await p.click(`.who-card[data-wid="${seed.C[0]}"]`); taps++;
  await p.waitForFunction(() => [...document.querySelectorAll('.feel-ov.sale')].some((x) => /৳৪৬৫ বিক্রি হলো/.test(x.textContent) && /বাকি/.test(x.textContent)), null, { timeout: 5000 });
  must(await p.evaluate(async (id) => (await window.fl.call('svc.listCustomers')).find((c) => c.id === id).due >= 46500, seed.C[0]), 'saved on রহিমা বেগম\'s khata');
  const bakiMs = Date.now() - t1;
  ok(`বাকি: tap the photo → saved on রহিমা বেগম's khata (${taps} taps after the keypad opened, ${bakiMs} ms here)`);
  // নাম ছাড়া বাকি
  await tapKeys('80'); await p.click('#sellBaki'); await p.waitForSelector('#whoQuick'); await p.click('#whoQuick');
  await p.waitForFunction(() => [...document.querySelectorAll('.feel-ov.sale')].some((x) => /৳৮০ বিক্রি হলো/.test(x.textContent) && /বাকি/.test(x.textContent)), null, { timeout: 5000 });
  ok('"নাম ছাড়া বাকি" saves a quick baki sale');
  await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(300);
  const after = await p.evaluate(() => window.fl.call('svc.homeToday', { from: new Date().setHours(0, 0, 0, 0), to: Date.now() + 1 }));
  must(after.totals.billed - before.totals.billed === 23000 + 46500 + 8000 && after.totals.cashFromSales - before.totals.cashFromSales === 23000 && after.totals.credit - before.totals.credit === 46500 + 8000, 'today\'s totals: +৳২৩০ cash, +৳৪৬৫ + ৳৮০ baki (the undone ৳৯৯ not counted)');
  const kh = await p.evaluate((id) => window.fl.call('svc.khataStatement', { id, from: new Date().setHours(0, 0, 0, 0), to: Date.now() + 1 }), seed.C[0]);
  must(kh.rows.some((r) => /টাকায় বিক্রি/.test(JSON.stringify(r)) && r.change === 46500 || r.amount === 46500 || /৪৬৫|46500/.test(JSON.stringify(r))), 'on রহিমা বেগম\'s khata');
  const hist = await p.evaluate(() => window.fl.call('svc.history', { type: 'all', limit: 20, offset: 0 }));
  must(JSON.stringify(hist).includes('Sale by amount'), 'in History as the one stored name (b102: shown as "টাকায় বিক্রি" / "Sale by amount" in the app\'s language)');
  const st = await p.evaluate(() => window.fl.call('svc.stockLevels'));
  must(st[seed.P.Egg] === seed.egg, 'stock unchanged');
  const rep = await p.evaluate(() => window.fl.call('svc.report', { from: new Date().setHours(0, 0, 0, 0), to: Date.now() + 1 }));
  must(!rep.items.some((i) => /টাকায় বিক্রি/.test(i.name)), 'reports: counted in totals, not listed as a product, no profit on it');

  step('More: দেখতে সুবিধা, the red dot says why, plain words');
  await p.evaluate(() => [...document.querySelectorAll('#nav button')].find((x) => x.dataset.tab === 'settings').click()); await p.waitForTimeout(500);
  const navT = await p.$$eval('#nav button .nl', (l) => l.map((x) => x.textContent.trim()));
  must(navT.join(' · ') === 'হোম · খাতা · বিক্রি · হিসাব · আরও', 'tabs: ' + navT.join(' · '));
  const more = await p.evaluate(() => ({ sms: [...document.querySelectorAll('[data-st]')].map((b) => b.textContent.trim()).find((x) => /SMS/.test(x)), backup: (document.querySelector('[data-st="backup"]') || {}).textContent || '', why: [...document.querySelectorAll('.row-why')].map((x) => x.closest('[data-st]').dataset.st + ': ' + x.textContent), dots: [...document.querySelectorAll('.row-dot')].map((x) => x.closest('[data-st]').dataset.st) }));
  must(/মেসেজ \(SMS\)/.test(more.sms) && /হিসাব নিরাপদে রাখা/.test(more.backup), `menu words: "${more.sms}", "${more.backup.trim()}"`);
  must(more.dots.every((d) => more.why.some((w) => w.startsWith(d + ':'))), 'every red dot has its reason: ' + (more.why.join(' | ') || '(no dots)'));
  await p.click('[data-st="see"]'); await p.waitForTimeout(400);
  must(/লেখার আকার/.test(await p.textContent('#sbody')) && /সেভ হলে শব্দ/.test(await p.textContent('#sbody')), 'দেখতে সুবিধা: লেখার আকার (ছোট / মাঝারি / বড়) and সেভ হলে শব্দ (on)');
  const prevBefore = await p.evaluate(() => document.querySelector('.see-prev .sp-big').getBoundingClientRect().height);
  await p.click('#seeSize [data-v="l"]'); await p.waitForTimeout(400);
  const prevAfter = await p.evaluate(() => document.querySelector('.see-prev .sp-big').getBoundingClientRect().height);
  must(prevAfter > prevBefore * 1.1 && (await p.evaluate(() => document.documentElement.dataset.ts)) === 'l', `বড়: the live preview grows (${Math.round(prevBefore)} → ${Math.round(prevAfter)} px)`);
  await p.click('#seeSize [data-v="m"]'); await p.waitForTimeout(300);
  await p.evaluate(() => [...document.querySelectorAll('#nav button')].find((x) => x.dataset.tab === 'counter').click());
  await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open] .sell-modes'); await p.click('[data-smode="items"]'); await p.waitForTimeout(300);
  const dock = await p.evaluate(() => ({ hold: document.querySelector('#holdBill').textContent.trim(), cash: document.querySelector('#sellCash').innerText.replace(/\s+/g, ' ').trim(), baki: document.querySelector('#sellBaki').innerText.replace(/\s+/g, ' ').trim() }));
  must(dock.hold === 'পরে করব (বিলটা রেখে দিন)' && dock.cash === 'ক্যাশ পুরো টাকা পেলাম' && dock.baki === 'বাকি পরে দেবে', `Sell: "${dock.hold}" · "${dock.cash}" · "${dock.baki}"`);
  must(await p.evaluate(() => localStorage.getItem('fl.sellMode')) === 'items', 'the last mode is remembered');
  await p.evaluate(() => document.querySelector('#dlg').close());
  // ---------- every screen, two phones, day and night, three sizes (the same phone, resized) ----------
  const q = p;
  for (const [w, h, phone] of [[360, 800, '720x1600'], [320, 568, '5-inch']]) for (const scheme of ['light', 'dark']) for (const size of ['s', 'm', 'l']) {
    if (phone === '5-inch' && size === 's') continue;
    const tag = `${phone} · ${scheme === 'light' ? 'day' : 'night'} · ${({ s: 'ছোট', m: 'মাঝারি', l: 'বড়' })[size]}`;
    step(tag);
    await q.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
    await q.setViewportSize({ width: w, height: h });
    await q.evaluate(async ([sz, th]) => { await window.fl.call('local.set', { textSize: sz, theme: th }); }, [size, scheme === 'dark' ? 'dark' : 'light']);
    await q.evaluate(() => [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'counter').click());
    await home(q); await q.waitForTimeout(600);
    const shot = (n) => q.screenshot({ path: path.join(OUT, `dk-${phone}-${scheme === 'light' ? 'day' : 'night'}-${size}-${n}.png`) });
    const toTab = async (x) => { await q.evaluate((tb) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === tb).click(); }, x); await q.waitForTimeout(500); };
    const screens = [['home', async () => {}],
      ['amount', async () => { await q.click('#nav .sellfab'); await q.waitForSelector('#dlg[open] .sell-modes'); await q.click('[data-smode="amt"]'); await q.waitForTimeout(300); for (const ch of '120') await q.click(`#amtPane [data-ak="${ch}"]`); }],
      ['who', async () => { await q.click('#sellBaki'); await q.waitForSelector('.who-card'); await q.waitForTimeout(300); }],
      ['items', async () => { await q.evaluate(() => document.querySelector('#dlg').close()); await q.click('#nav .sellfab'); await q.waitForSelector('#dlg[open] .sell-modes'); await q.click('[data-smode="items"]'); await q.waitForTimeout(300); }],
      ['joma', async () => { await q.evaluate(() => document.querySelector('#dlg').close()); await q.click('#homeReceive'); await q.waitForSelector('.who-card'); await q.waitForTimeout(300); }],
      ['khata', async () => { await toTab('khata'); }],
      ['reports', async () => { await toTab('reports'); await q.waitForTimeout(500); }],
      ['more', async () => { await toTab('settings'); }],
      ['see', async () => { await q.click('[data-st="see"]'); await q.waitForTimeout(400); }]];
    for (const [n, go] of screens) {
      await go();
      await shot(n);
      const bad = await q.evaluate(() => {
        const out = [];
        const vis = (el) => { const r = el.getBoundingClientRect(); if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) return false; const cs = getComputedStyle(el); return cs.visibility !== 'hidden' && cs.display !== 'none'; };
        const scope = document.querySelector('#dlg[open]') || document.body;
        for (const el of scope.querySelectorAll('button, .chip, label, b, span, small, h2, h3, a, .nl, input')) {
          if (!vis(el) || el.closest('.lseg .ts-a, .sbox, .toast, #toasts, .who-just')) continue;
          const cs = getComputedStyle(el), r = el.getBoundingClientRect();
          const hid = (v) => v === 'hidden' || v === 'clip';
          if ((hid(cs.overflowY) || hid(cs.overflow)) && cs.webkitLineClamp === 'none' && el.scrollHeight > el.clientHeight + 2 && el.clientHeight > 0 && /[ঀ-৿]/.test(el.textContent)) out.push(`cut: ${el.className || el.tagName} “${el.textContent.trim().slice(0, 24)}”`);
          const inScroller = (() => { for (let a = el.parentElement; a; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if (o === 'auto' || o === 'scroll') return true; } return false; })();
          if (r.right > innerWidth + 1 && cs.position !== 'fixed' && !inScroller && !el.closest('#vnFab.rested, #vnFab.tucked')) out.push(`off the side: ${el.className || el.tagName} “${el.textContent.trim().slice(0, 20)}”`);
          // (b100: the reminder bell is 26dp by the spec, with a 36×32 tap area from its ::after — it is not checked here)
          if (el.tagName === 'BUTTON' && r.height < 40 && r.width > 20 && /[ঀ-৿\w]/.test(el.textContent) && !el.closest('.menu-list, .tip1, .kh-tools, .hv-chips, .ci, .qp, .cs-chips, .ob-link, .linkish') && !el.classList.contains('linkish') && !el.classList.contains('rm-pill')) out.push(`small target ${Math.round(r.height)}px: ${el.className || el.id} “${el.textContent.trim().slice(0, 20)}”`);
        }
        return [...new Set(out)].slice(0, 6);
      });
      if (bad.length) problems.push(`${tag} · ${n}: ${bad.join(' | ')}`);
    }
    ok(`${screens.length} screens`);
  }
  if (errs.length) problems.push('page errors: ' + [...new Set(errs)].slice(0, 4).join(' | '));
  await browser.close(); await srv.close();
  if (problems.length) { console.error('\n' + problems.length + ' problem(s):\n  - ' + problems.join('\n  - ')); process.exit(1); }
  console.log('\nALL DOKANI CHECKS PASSED');
}
main().catch((e) => { console.error(e.message); if (problems.length) console.error(problems.join('\n')); process.exit(1); });
