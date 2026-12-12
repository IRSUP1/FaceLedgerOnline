#!/usr/bin/env node
/*
 * b064 — easier to understand and use. On 360×780 and 412×915 phones, day and night, Bangla and English:
 *  - one way to sell: no sell card on Home, the centre ৳ button opens the Sell sheet; Home's order
 *  - the camera card: "ক্যামেরা যোগ করুন" with no camera, the on/off switch with one
 *  - Sell: the hint at ৳০ (a tap on the faded buttons shakes it), gone after the first item; × in the header;
 *    "পরে করব (বিলটা রেখে দিন)" holds the bill; closing with items asks first; chips and rows never "…"
 *  - খাতা: বাকি আছে · অনেক দিন বাকি (≥ 30 days, oldest first) · সবাই (N); search in Bangla, English, Banglish,
 *    Bangla digits; "টাকা দিয়েছে: …"; no "NaN"
 *  - আরও: no কাস্টমার, every row explained, the shop-name dot goes when the name is saved; সাহায্য opens help
 *  - header: no "?", the lock says "তালা"; the tour: ৳ not dimmed or covered, once, on Home
 *   node test/b064.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-64-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };
const DAY = 86400000;

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'মায়ের দোয়া স্টোর', ownerName: 'করিম', plan: 'basic', days: 200, maxDevices: 5 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'inherit', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(path.dirname(APP), 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka',
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  await ctx.addInitScript(() => { try { localStorage.setItem('fl.tourForce', '1'); } catch (e) {} });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|rec_not_supported|play\(\)|NotAllowedError|NotSupportedError/.test(m.text())) errs.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  const toTab = async (x) => { await p.evaluate((tb) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === tb).click(); }, x); await p.waitForTimeout(650); };
  const home = () => p.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && document.querySelector('#homeReceive'); }, null, { timeout: 30000 });
  const openSell = async () => {
    await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
    await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open] .sell2'); await p.waitForTimeout(450);
    if (await p.evaluate(() => document.querySelector('#dlg form').classList.contains('amt-mode'))) { await p.click('[data-smode="items"]'); await p.waitForTimeout(200); }
  };

  await p.goto('file://' + APP);
  await p.waitForSelector('.lang-card', { timeout: 60000 });
  await p.click('.lang-card[data-pick="bn"]'); await p.click('#langGo');
  await p.evaluate(async () => {
    await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await window.fl.call('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: '' });
  });
  await home();

  step('the tour: step 1 on the ৳ button, not dimmed, not covered');
  await p.waitForSelector('#tour .tour-card', { timeout: 8000 }); await p.waitForTimeout(400);
  const tourCheck = () => p.evaluate(() => {
    const T = document.querySelector('#tourRing').getBoundingClientRect(), C = document.querySelector('#tourCard').getBoundingClientRect();
    const sel = document.querySelector('#tourStep').textContent.match(/১\/৩|1\/3/) ? '#nav .sellfab .ni' : document.querySelector('#tourStep').textContent.match(/২\/৩|2\/3/) ? '#homeReceive' : '#nav [data-tab="khata"]';
    const tg = document.querySelector(sel).getBoundingClientRect();
    const overlap = !(C.right <= tg.left || C.left >= tg.right || C.bottom <= tg.top || C.top >= tg.bottom);
    const cx = tg.left + tg.width / 2, cy = tg.top + tg.height / 2;
    const atCenter = document.elementFromPoint(cx, cy);
    const ringCs = getComputedStyle(document.querySelector('#tourRing'));
    return { sel, h: document.querySelector('#tourH').textContent, b: document.querySelector('#tourB').textContent, around: T.left <= tg.left + 1 && T.right >= tg.right - 1 && T.top <= tg.top + 1 && T.bottom >= tg.bottom - 1,
      covered: overlap, clear: ringCs.backgroundColor === 'rgba(0, 0, 0, 0)' && atCenter && atCenter.id === 'tourRing', amber: /245, 165, 36/.test(ringCs.boxShadow), cardAbove: C.bottom <= tg.top + 1, bg: ringCs.backgroundColor, at: atCenter && (atCenter.id || atCenter.className) };
  });
  let TC = await tourCheck();
  must(TC.sel === '#nav .sellfab .ni' && TC.h === 'বিক্রি লিখতে এই + বোতাম চাপুন' && TC.b === 'শুধু টাকার অঙ্ক লিখে ক্যাশ বা বাকি চাপলেই হবে।', `১/৩: "${TC.h}" / "${TC.b}"`);
  must(TC.around && TC.clear && TC.amber && !TC.covered && TC.cardAbove, 'an amber ring around ৳, the button not dimmed (a clear cut-out), the bubble above the bar, not over ৳ ' + JSON.stringify(TC));
  await p.screenshot({ path: path.join(OUT, 'b64-tour1.png') });
  for (const k of [2, 3]) { await p.click('#tourNext'); await p.waitForTimeout(400); TC = await tourCheck(); if (!TC.around || TC.covered || !TC.clear) throw new Error(`FAILED: tour step ${k}: ${JSON.stringify(TC)}`); }
  ok('২/৩ on বাকি আদায়, ৩/৩ on the খাতা tab: ringed, clear, not covered');
  await p.click('#tourNext'); await p.waitForTimeout(300);
  await toTab('khata'); await toTab('counter'); await p.waitForTimeout(900);
  must(await p.evaluate(() => !document.querySelector('#tour')), 'runs once');

  step('Home: one way to sell; the order; the camera card');
  const H = await p.evaluate(() => {
    const top = (s) => { const e = document.querySelector(s); return e && e.getClientRects().length ? Math.round(e.getBoundingClientRect().top) : -1; };
    const fab = document.querySelector('#nav .sellfab .ni'), cs = getComputedStyle(fab), ic = document.querySelector('#nav .sellfab .taka-ic');
    return { sellCards: document.querySelectorAll('#homeSell, .home-big.sell').length, order: ['#todaySum', '#camDrawer', '#homeReceive', '#setupCard .setup-card, #setupCard > *', '#homeFeed'].map(top),
      taka: ic ? ic.textContent : (fab.querySelector('svg') ? '+' : ''), takaCs: ic && [getComputedStyle(ic).fontSize, getComputedStyle(ic).fontWeight, getComputedStyle(ic).color].join(' '), size: Math.round(fab.getBoundingClientRect().width), bg: cs.backgroundColor, ring: cs.boxShadow,
      label: document.querySelector('#nav .sellfab .nl').textContent, labelC: getComputedStyle(document.querySelector('#nav .sellfab .nl')).color, heading: document.querySelector('#homeFeed .fd-title').textContent,
      cam: { title: document.querySelector('#cdTitle').textContent, sub: document.querySelector('#cdSub').textContent, btn: document.querySelector('#cdSwitch').textContent, bg: getComputedStyle(document.querySelector('#cdSwitch')).backgroundColor } };
  });
  must(H.sellCards === 0 && H.taka === '+' && H.size === 54 && H.bg === 'rgb(245, 165, 36)', `no sell card; the centre button: b063's amber + (b066), ${H.size}px`);
  must(H.label === 'বিক্রি', 'label "বিক্রি"');
  const ord = H.order.filter((v) => v >= 0);
  must(ord.every((v, i) => !i || v > ord[i - 1]) && H.order[3] > 0 && H.heading === 'সব লেনদেন', `(b075) today's sales → camera → বাকি আদায় → setup banner → "${H.heading}"`);
  must(H.cam.title === 'ক্যামেরা যোগ করুন' && H.cam.btn === 'যোগ করুন' && H.cam.bg === 'rgb(245, 165, 36)', 'no camera: "ক্যামেরা যোগ করুন" + amber "যোগ করুন" (b081: one slim row)');
  await p.screenshot({ path: path.join(OUT, 'b64-home.png') });
  await p.click('#cdSwitch'); await p.waitForTimeout(700);
  must(await p.evaluate(() => !document.querySelector('#v-settings').classList.contains('hidden') && /ক্যামেরা ও মুখ চেনা/.test(document.querySelector('#crumbPage').textContent) && !!document.querySelector('#cfReco')), '"যোগ করুন" opens আরও › ক্যামেরা ও মুখ চেনা (cameras + recognition on one page)');
  await p.evaluate(async () => { const L = await window.fl.call('local.set', { cameras: [{ id: 'c1', name: 'ফোন', kind: 'webcam', deviceId: '', facing: 'environment', enabled: true }] }); window.__fl.S.app.local = L; });
  await toTab('counter'); await p.evaluate(() => { try { localStorage.setItem('fl.homeCam', 'off'); } catch (e) {} });
  await toTab('khata'); await toTab('counter');
  const C2 = await p.evaluate(() => ({ title: document.querySelector('#cdTitle').textContent, btn: document.querySelector('#cdSwitch').textContent, nocam: document.querySelector('#camDrawer').classList.contains('nocam') }));
  must(!C2.nocam && /ক্যামেরা বন্ধ|ক্যামেরা চালু/.test(C2.title) && await p.$('#cdSwitch.cd-sw'), `with a camera: the switch ("${C2.title}") (b081)`);

  step('Sell: the hint, the header ×, পরে করব, the discard question');
  const prods = await p.evaluate(async () => {
    const P = {};
    for (const [n, en, pr, u, l] of [['চাল (মিনিকেট)', '', 7800, 'kg', true], ['ডিম', 'Egg', 1300, 'pcs'], ['চিনি', '', 14000, 'kg', true], ['সয়াবিন তেল ১ লিটার', 'Soybean Oil 1L', 19000, 'pcs'], ['লাক্স সাবান ১০০ গ্রাম (বড় প্যাক)', 'Lux Soap', 6500, 'pcs'], ['আলু', 'Potato', 4000, 'kg', true]]) P[n] = (await window.fl.call('svc.saveProduct', { nameBn: n, nameEn: en || undefined, price: pr, unit: u, loose: !!l })).id;
    return P;
  });
  await openSell();
  const S0 = await p.evaluate(() => {
    const hint = document.querySelector('#sellHint'), x = document.querySelector('.sell2 .sh-x'), hold = document.querySelector('#holdBill');
    const head = document.querySelector('.sell2 .sheet-head').getBoundingClientRect(), xr = x.getBoundingClientRect(), cnt = document.querySelector('#sellCount').getBoundingClientRect();
    return { hint: hint && !hint.classList.contains('hidden') ? hint.innerText.trim() : '', op: getComputedStyle(document.querySelector('#sellCash')).opacity, x: [Math.round(xr.width), Math.round(xr.height), getComputedStyle(x).backgroundColor].join(' '),
      xInHead: xr.top >= head.top - 1 && xr.bottom <= head.bottom + 1 && xr.left > cnt.right, fab: !!document.querySelector('.sell-dock .sheet-x:not([style*="none"])') && getComputedStyle(document.querySelector('.sell-dock .sheet-x') || document.body).display !== 'none',
      hold: hold && hold.innerText.trim(), holdW: hold && Math.round(hold.getBoundingClientRect().width), dockW: Math.round(document.querySelector('.sell-dock').getBoundingClientRect().width),
      tabs: [...document.querySelectorAll('.sell-modes button')].map((b) => b.innerText.trim()) };
  });
  must(S0.hint === 'আগে পণ্য বাছুন বা টাকা লিখুন' /* b082: one short line */ && S0.op === '0.35', `৳০: the hint "${S0.hint}", ক্যাশ/বাকি at 35%`);
  must(S0.x.startsWith('44 44 rgb(238, 242, 246)') && S0.xInHead && !S0.fab, 'the × in the header (rounded square, next to "Nটি পণ্য"); no floating × over the footer');
  must(S0.hold === 'পরে করব (বিলটা রেখে দিন)' && S0.holdW >= S0.dockW - 30 && S0.tabs.join(' | ') === 'টাকা লিখুন | পণ্য বাছুন', `"${S0.hold}" full width; tabs ${S0.tabs.join(' | ')}`);
  await p.click('#sellCash', { force: true }); await p.waitForTimeout(60); // (a real tap reaches a faded button)
  must(await p.evaluate(() => document.querySelector('#sellHint').classList.contains('shake') && window.__flSell.cart().length === 0), 'a tap on faded ক্যাশ shakes the hint (and sells nothing)');
  await p.screenshot({ path: path.join(OUT, 'b64-sell0.png') });
  for (let k = 0; k < 4; k++) { await p.evaluate((kk) => (document.querySelectorAll('.sell2 .qp')[kk] || document.querySelectorAll('.sell2 .qc')[kk]).click(), k); await p.waitForTimeout(150); }
  const S1 = await p.evaluate(() => ({ hint: document.querySelector('#sellHint').classList.contains('hidden'), op: getComputedStyle(document.querySelector('#sellCash')).opacity, lab: (document.querySelector('.sell2 .qc-lab') || {}).textContent,
    cut: [...document.querySelectorAll('.sell2 .qc-nm, .sell2 .ci-nm')].filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1 || getComputedStyle(e).textOverflow === 'ellipsis').map((e) => e.textContent),
    each: [...document.querySelectorAll('.sell2 .ci-each')].map((e) => e.textContent.trim()), badges: [...document.querySelectorAll('.sell2 .qc .inq:not(.hidden)')].map((b) => b.textContent),
    rows: [...document.querySelectorAll('.sell2 .ci .ci-in')].map((r) => { const nm = r.querySelector('.ci-mid').getBoundingClientRect(), steps = [...r.querySelectorAll('.ci-step, .ci-qty')].map((e) => e.getBoundingClientRect()), t0 = r.querySelector('.ci-lt').getBoundingClientRect(); const sl = Math.min(...steps.map((x) => x.left)), sr = Math.max(...steps.map((x) => x.right)); return nm.right <= sl + 1 && sr <= t0.left + 1 && t0.right <= r.getBoundingClientRect().right + 1; }) }));
  must(S1.hint && S1.op === '1' && S1.lab === 'আরও যোগ করুন', 'the first item: the hint goes, ক্যাশ/বাকি light up; picks fold into "আরও যোগ করুন"');
  must(!S1.cut.length && S1.badges.length >= 1 && S1.badges.every((x) => /^×/.test(x)), 'chips and bill rows show whole names (no "…"), amber ×N badges');
  must(S1.each.some((x) => /^৳[০-৯]+ \/ কেজি$/.test(x)) && S1.rows.every(Boolean), `bill rows: "${S1.each.find((x) => /কেজি/.test(x))}", name · stepper · total side by side, no overlap`);
  const vis = await p.evaluate(async () => { const body = document.querySelector('#dlg .sell-body'); body.scrollTop = 1e6; await new Promise((z) => setTimeout(z, 80)); const dock = document.querySelector('#dlg .sell-dock').getBoundingClientRect(); const last = [...document.querySelectorAll('.sell2 .cart-wrap > *')].filter((e) => e.getClientRects().length && getComputedStyle(e).display !== 'none').pop(); return last.getBoundingClientRect().bottom <= dock.top + 1; });
  must(vis, 'scrolled down, nothing hides behind the footer');
  await p.screenshot({ path: path.join(OUT, 'b64-sell4.png') });
  // closing with items: asked first
  await p.click('.sell2 .sh-x'); await p.waitForSelector('.dc-wrap');
  const DQ = await p.evaluate(() => [...document.querySelectorAll('.dc-sheet button')].map((b) => b.textContent.trim()));
  must(DQ.join(' | ') === 'পরে করব (বিলটা রেখে দিন) | বাদ দিন | ‹ বিলে ফিরে যান', 'the × with items asks: ' + DQ.join(' | '));
  await p.click('#dcBack'); await p.waitForTimeout(200);
  must(await p.evaluate(() => document.querySelector('#dlg').open && window.__flSell.cart().length === 4), '"‹ বিলে ফিরে যান": the bill is still there');
  await p.evaluate(() => history.back()); await p.waitForSelector('.dc-wrap'); ok('Android back asks the same');
  await p.click('#dcBack');
  await p.click('#holdBill'); await p.waitForTimeout(500);
  must(await p.evaluate(() => !document.querySelector('#dlg').open && JSON.parse(localStorage.getItem('fl.held') || '[]').length === 1 && JSON.parse(localStorage.getItem('fl.held'))[0].items.length === 4), '"পরে করব" holds the bill (4 items) and closes');
  await p.evaluate(() => localStorage.setItem('fl.held', '[]'));

  step('খাতা: filters, search, "টাকা দিয়েছে: …"');
  await p.evaluate(async () => {
    const c = (n, ph) => window.fl.call('svc.createCustomer', { name: n, phone: ph }).then((r) => r.id);
    const a = await c('রহিমা বেগম', '01711000002'), b = await c('জামাল উদ্দিন', '01711000004'), d = await c('Sumon Mia', '01711000005'); await c('করিম শেখ', '01811000006');
    const sale = (id, amt) => window.fl.call('svc.createSale', { customerId: id, items: [{ name: 'x', qty: 1, price: amt }], paid: 0 });
    await sale(a, 46500); await sale(b, 30000); await sale(d, 12000);
    await window.fl.call('svc.createPayment', { customerId: a, amount: 5000 });
  });
  // two of them have not paid for a long time (their sale and payment dates moved back), one for 45 days, one for 90
  await p.evaluate(() => {
    const real = window.fl.call.bind(window.fl);
    window.fl.call = async (n, a) => {
      const r = await real(n, a);
      const back = { 'জামাল উদ্দিন': 45, 'Sumon Mia': 90 };
      if (n === 'svc.listCustomers' && Array.isArray(r)) for (const c of r) if (back[c.name]) { c.created_at = Date.now() - back[c.name] * 86400000; c.last_paid = 0; }
      return r;
    };
  });
  await toTab('khata');
  const K = await p.evaluate(() => ({ chips: [...document.querySelectorAll('.kh-sort .kchip')].map((c) => c.textContent + (c.classList.contains('on') ? '*' : '')), wrap: new Set([...document.querySelectorAll('.kh-sort .kchip')].map((c) => Math.round(c.getBoundingClientRect().top))).size,
    ph: document.querySelector('#khSearch').placeholder, rows: [...document.querySelectorAll('#khList .kp-row')].map((r) => r.querySelector('.kp-m b').textContent + ' | ' + r.querySelector('.kp-m small').textContent + ' | ' + r.querySelector('.kp-due').textContent.trim()) }));
  must(K.chips.join(' · ') === 'পাতা ১, ২, ৩…* · বাকি বেশি · অনেক দিন · নাম' && K.wrap === 1 && K.ph === 'নাম / ফোন / পাতা নম্বর', `(b090) chips (one row): ${K.chips.join(' · ')}; "${K.ph}"`);
  must(K.rows.length === 4 && K.rows.every((r) => /(আজ|গতকাল|[০-৯]+ দিন আগে) দিয়েছে|এখনো কিছু দেয়নি/.test(r)) && K.rows.some((r) => /রহিমা.*আজ দিয়েছে/.test(r)), '(b090) the page list: ' + K.rows.join(' / '));
  await p.click('[data-kps="long"]'); await p.waitForTimeout(200);
  const L = await p.evaluate(() => [...document.querySelectorAll('#khList .kp-row .kp-m b')].map((b) => b.textContent));
  must(L.slice(0, 2).join(',') === 'Sumon Mia,জামাল উদ্দিন', 'অনেক দিন (those who owe, longest unpaid first): ' + L.join(', '));
  await p.click('[data-kps="page"]'); await p.waitForTimeout(200);
  const A = await p.evaluate(() => [...document.querySelectorAll('#khList .kp-row')].map((r) => r.textContent));
  must(A.length === 4 && A.some((x) => /করিম শেখ[\s\S]*বাকি নেই/.test(x)), 'সবাই (৪): everyone, "বাকি নেই" in green');
  for (const [q, want] of [['রহিমা', 'রহিমা'], ['Sumon', 'Sumon'], ['jamal', 'জামাল'], ['০১৮১১', 'করিম'], ['01711000004', 'জামাল']]) {
    if (await p.$eval('.kh-search', (e) => e.classList.contains('hidden'))) await p.click('#khFind'); // (b090: 🔍 opens the search)
    await p.fill('#khSearch', q); await p.waitForTimeout(150);
    const got = await p.evaluate(() => [...document.querySelectorAll('#khList .kp-row .kp-m b')].map((b) => b.textContent));
    if (!got.some((x) => x.includes(want))) throw new Error(`FAILED: search "${q}" → ${got.join(', ')}`);
  }
  ok('search: Bangla, English, Banglish ("jamal"), Bangla digits ("০১৮১১"), phone digits');
  await p.fill('#khSearch', ''); await p.click('#khFind'); await p.click('[data-kps="due"]');
  must(!/NaN/.test(await p.evaluate(() => document.body.innerText)), 'no "NaN"');
  must(await p.evaluate(() => { const b = document.querySelector('#kpNew'); return b && /নতুন কাস্টমার/.test(b.textContent); }), '(b090) "+ নতুন কাস্টমার" beside পাতা … যান');
  await p.screenshot({ path: path.join(OUT, 'b64-khata.png') });

  step('আরও: no কাস্টমার; every row explained; real red dots; সাহায্য');
  await toTab('settings');
  const M = await p.evaluate(() => ({ heads: [...document.querySelectorAll('.snav-h')].map((h) => h.textContent), rows: [...document.querySelectorAll('.snav [data-st]')].map((b) => ({ k: b.dataset.st, t: b.querySelector('.sl').childNodes[0].textContent.trim(), sub: (b.querySelector('.row-sub, .row-why') || {}).textContent || '', dot: !!b.querySelector('.row-why') })),
    strip: (document.querySelector('#movedStrip') || {}).textContent || '' }));
  must(!M.rows.some((r) => r.k === 'customers') && M.rows.every((r) => r.sub), 'no কাস্টমার row; every row has a one-line explanation');
  must(M.heads.join(' | ') === 'দোকান | হিসাব | মানুষ | যন্ত্র | ডেটা | অ্যাপ' && M.rows.map((r) => r.k).join(' ') === 'shop voicenotes products suppliers reorder history remind summary sms staff activity account cameras recordings background printer backup privacy look see help about'.split(' ').filter((k) => M.rows.some((r) => r.k === k)).join(' '), `b080 groups: ${M.heads.join(' | ')} — ${M.rows.map((r) => r.t).join(' · ')}`);
  must(/কাস্টমারের তালিকা এখন শুধু খাতা ট্যাবে/.test(M.strip), 'the info strip: "কাস্টমারের তালিকা এখন শুধু খাতা ট্যাবে"');
  const shopDot = () => p.evaluate(() => { const b = document.querySelector('.snav [data-st="shop"]'); return !!(b && b.querySelector('.row-why')); });
  // the dot and the header read the same name: the account's shop name counts (no dot while the header shows a name)
  await toTab('counter'); const hdrName = await p.evaluate(() => document.querySelector('#crumbPage').textContent.trim()); await toTab('settings');
  must(!(await shopDot()) && hdrName === 'মায়ের দোয়া স্টোর', `the header shows "${hdrName}" — and দোকানের তথ্য has no red dot (they read the same name)`);
  // and a name saved through আরও › দোকানের তথ্য keeps it that way
  await p.click('.snav [data-st="shop"]'); await p.waitForSelector('#sbody input[name="name"]');
  await p.fill('#sbody input[name="name"]', 'মায়ের দোয়া স্টোর ২'); await p.evaluate(() => document.querySelector('#sbody form').requestSubmit()); await p.waitForTimeout(800);
  await p.evaluate(() => history.back()); await p.waitForTimeout(300); await toTab('counter');
  const hdr2 = await p.evaluate(() => document.querySelector('#crumbPage').textContent.trim()); await toTab('settings');
  must(!(await shopDot()) && hdr2 === 'মায়ের দোয়া স্টোর ২', `saved "${hdr2}": the header follows, still no dot`);
  await p.screenshot({ path: path.join(OUT, 'b64-more.png') });
  await p.click('.snav [data-st="help"]'); await p.waitForSelector('#dlg[open] #helpTour');
  ok('সাহায্য opens the help (with "আবার দেখান")');
  await p.click('#helpTour'); await p.waitForSelector('#tour .tour-card', { timeout: 5000 });
  must(await p.evaluate(() => !document.querySelector('#v-counter').classList.contains('hidden')), 'and the tour replays on Home');
  await p.click('#tourSkip');

  // ---------- 360×780 and 412×915 · day and night · Bangla and English ----------
  for (const [w, h] of [[360, 780], [412, 915]]) for (const theme of ['light', 'dark']) for (const lang of ['bn', 'en']) {
    const tag = `${w}x${h}-${theme === 'light' ? 'day' : 'night'}-${lang}`;
    await p.setViewportSize({ width: w, height: h });
    await p.evaluate(async ([th, lg]) => { await window.fl.call('local.set', { theme: th, lang: lg }); }, [theme, lang]); await p.waitForTimeout(800); // (let the setting reach storage)
    await p.reload();
    await p.waitForSelector('.pinpad, #homeReceive', { timeout: 30000 });
    if (await p.$('.pinpad')) { for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`); }
    await home(); await p.waitForTimeout(400);
    const hd = await p.evaluate(() => ({ q: !!document.querySelector('#helpBtn'), lock: (document.querySelector('#lockBtn small') || {}).textContent, lockSz: Math.round(document.querySelector('#lockBtn').getBoundingClientRect().height) }));
    if (hd.q || hd.lock !== (lang === 'bn' ? 'তালা' : 'Lock') || hd.lockSz < 44) throw new Error(`FAILED: ${tag}: header ${JSON.stringify(hd)}`);
    const small = await p.evaluate(() => [...document.querySelectorAll('#v-counter button, #nav button, #userBox button')].filter((b) => b.getClientRects().length && b.getBoundingClientRect().height < 40 && !b.closest('.hidden')).map((b) => b.id || b.className));
    await p.screenshot({ path: path.join(OUT, `b64-${tag}-home.png`) });
    await openSell(); await p.evaluate(() => { const c = document.querySelectorAll('.sell2 .qp, .sell2 .qc'); for (let k = 0; k < 3; k++) if (c[k]) c[k].click(); }); await p.waitForTimeout(700);
    const sv = await p.evaluate(() => { const body = document.querySelector('#dlg .sell-body'); body.scrollTop = 1e6; const dock = document.querySelector('#dlg .sell-dock').getBoundingClientRect(); const last = [...document.querySelectorAll('.sell2 .cart-wrap > *')].filter((e) => e.getClientRects().length && getComputedStyle(e).display !== 'none').pop(); return { free: last.getBoundingClientRect().bottom <= dock.top + 1, cut: [...document.querySelectorAll('.sell2 .qc-nm, .sell2 .ci-nm')].filter((e) => e.scrollWidth > e.clientWidth + 1).length }; });
    if (!sv.free || sv.cut) throw new Error(`FAILED: ${tag}: sell ${JSON.stringify(sv)}`);
    await p.waitForTimeout(250); await p.screenshot({ path: path.join(OUT, `b64-${tag}-sell.png`) });
    await p.click('.sell2 .sh-x'); await p.waitForSelector('.dc-wrap'); await p.click('#dcDrop'); await p.waitForTimeout(500);
    await toTab('khata'); if (/NaN/.test(await p.evaluate(() => document.body.innerText))) throw new Error(`FAILED: ${tag}: NaN in খাতা`);
    await p.screenshot({ path: path.join(OUT, `b64-${tag}-khata.png`) });
    await toTab('settings'); await p.screenshot({ path: path.join(OUT, `b64-${tag}-more.png`) });
    await toTab('counter');
    ok(`${tag}: no "?", the lock says "${hd.lock}", sell footer clear, no cut names, no NaN${small.length ? ' (small: ' + small.join(',') + ')' : ''}`);
  }
  must(!errs.length, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''));
  await browser.close(); srv.close && srv.close();
  console.log('\nb064: all passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
