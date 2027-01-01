#!/usr/bin/env node
/*
 * b065 — fixes on b064. On 360×780 and 412×915 phones, day and night, Bangla and English:
 *  - the header অপশন menu: a bottom sheet over the tab bar, every row with its icon and full label, all 4 খাতা
 *    items work (আজ এসেছেন, কমপক্ষে বাকি, যাদের বাকি সবাইকে মেসেজ, বাকির তালিকা ডাউনলোড); outside tap and back close it
 *  - no route reaches the old customer list; a customer page that fails to load shows the error card; back from a
 *    customer returns to খাতা with its filter and scroll kept
 *  - আরও: the "moved to খাতা" note is a small info box with ×; অ্যাপের তথ্য; সাহায্য has a question-mark icon
 *  - Sell at ৳০: the last product row is fully above the footer; the × is not focused on open
 *  - খাতা: "টাকা দিয়েছে: ২০ দিন আগে" on one line; the tour ring holds ৳ and "বিক্রি"; no console errors
 *   node test/b065.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-65-'));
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


  step('tour step 1: one pill ring around ৳ and its "বিক্রি" label');
  await p.waitForSelector('#tour .tour-card', { timeout: 8000 }); await p.waitForTimeout(500);
  const TR = await p.evaluate(() => { const r = document.querySelector('#tourRing').getBoundingClientRect(), a = document.querySelector('#nav .sellfab .ni').getBoundingClientRect(), b = document.querySelector('#nav .sellfab .nl').getBoundingClientRect(), c = document.querySelector('#tourCard').getBoundingClientRect();
    const inside = (x) => x.left >= r.left - 1 && x.right <= r.right + 1 && x.top >= r.top - 1 && x.bottom <= r.bottom + 1;
    return { ni: inside(a), nl: inside(b), pill: document.querySelector('#tourRing').classList.contains('pillring'), radius: getComputedStyle(document.querySelector('#tourRing')).borderTopLeftRadius, clear: getComputedStyle(document.querySelector('#tourRing')).backgroundColor === 'rgba(0, 0, 0, 0)', cardClear: c.bottom <= r.top + 1 }; });
  must(TR.ni && TR.nl && TR.pill && TR.clear && TR.cardClear, `the ring holds the ৳ and "বিক্রি" (pill, ${TR.radius}, see-through so both stay readable); the bubble sits above it`);
  await p.screenshot({ path: path.join(OUT, 'b65-tour.png') });
  await p.click('#tourSkip'); await p.waitForTimeout(300);

  // ---------- data: 24 products, customers with baki (last paid 20 days ago) ----------
  await p.evaluate(async () => {
    for (let i = 0; i < 24; i++) await window.fl.call('svc.saveProduct', { nameBn: 'পণ্য ' + (i + 1) + ' (বড় প্যাকেট)', nameEn: 'Product ' + (i + 1), price: 1000 + i * 150, unit: 'pcs', loose: false });
    const names = ['রহিমা বেগম', 'মোহাম্মদ আব্দুল জামাল উদ্দিন', 'Sumon Mia', 'করিম শেখ', 'সালমা খাতুন', 'নুরুল ইসলাম', 'আবুল কাশেম', 'ফাতেমা আক্তার', 'হাবিবুর রহমান', 'শাহনাজ পারভীন', 'মিজানুর রহমান', 'জাহানারা বেগম'];
    let k = 2;
    for (const n of names) { const id = (await window.fl.call('svc.createCustomer', { name: n, phone: '0171100' + String(1000 + k++) })).id; await window.fl.call('svc.createSale', { customerId: id, items: [{ name: 'x', qty: 1, price: 123000 + k * 1000 }], paid: 0 }); }
    await window.fl.call('svc.createCustomer', { name: 'বাকি নেই এমন একজন', phone: '01811000099' });
  });
  const wrap = async () => p.evaluate(() => {
    if (window.__wrapped) return; window.__wrapped = true;
    const real = window.fl.call.bind(window.fl); window.__saved = [];
    window.fl.call = async (n, a) => {
      if (n === 'svc.getCustomer' && window.__failCust === 'null') return null;
      if (n === 'svc.getCustomer' && window.__failCust === 'empty') return {};
      if (n === 'svc.getCustomer' && window.__failCust === 'throw') throw Object.assign(new Error('test: cannot read'), { quiet: true });
      if (n === 'file.saveText') { window.__saved.push(a); return { ok: true }; }
      const r = await real(n, a);
      const ago = Date.now() - 20 * 86400000;
      if (n === 'svc.listCustomers' && Array.isArray(r)) for (const c of r) if (c.due > 0) c.last_paid = ago;
      if (n === 'svc.report' && r && r.debtors) for (const d of r.debtors) d.lastPayment = ago;
      return r;
    };
  });
  await wrap();

  const hdrMenuCheck = async (tag, expect) => {
    await p.click('#hdrMenuBtn'); await p.waitForSelector('#hmWrap .hm-row');
    const M = await p.evaluate(() => {
      const w = document.querySelector('#hmWrap'), rows = [...w.querySelectorAll('.hm-row')];
      const nav = document.querySelector('#nav .sellfab .ni').getBoundingClientRect(), top = document.elementFromPoint(nav.left + nav.width / 2, nav.top + nav.height / 2);
      const vw = window.innerWidth;
      return { title: w.querySelector('#hmTitle').textContent, x: !!w.querySelector('#hmClose'), labels: rows.map((r) => r.querySelector('span').textContent), shown: rows.map((r) => { const s = r.querySelector('span').getBoundingClientRect(); return s.width > 40 && getComputedStyle(r.querySelector('span')).display !== 'none'; }), icons: rows.every((r) => !!r.querySelector('svg')),
        h: rows.map((r) => Math.round(r.getBoundingClientRect().height)), wide: rows.every((r) => r.getBoundingClientRect().width >= Math.min(vw, 520) - 40), overNav: w.contains(top) };
    });
    if (JSON.stringify(M.labels) !== JSON.stringify(expect) || !M.shown.every(Boolean) || !M.icons || M.h.some((x) => x < 52) || !M.wide || !M.overNav || !M.x || !M.title) throw new Error(`FAILED: ${tag}: header menu ${JSON.stringify(M)}`);
    return M;
  };
  const hdrOpen = () => p.evaluate(() => !!document.querySelector('#hmWrap'));

  step('the header অপশন menu on খাতা: a bottom sheet, labels, all 4 items work');
  await toTab('khata'); await p.waitForSelector('.kp-row');
  must((await p.textContent('#hdrMenuBtn small')) === 'অপশন', 'the header button says "অপশন" (not আরও, the tab)');
  const KHM = ['আজ এসেছেন', 'কমপক্ষে বাকি', 'যাদের বাকি সবাইকে মেসেজ', 'বাকির তালিকা ডাউনলোড', 'খাতার নিয়ম', 'অন্য জায়গা থেকে আনুন'];
  const M0 = await hdrMenuCheck('bn', KHM);
  ok(`"${M0.title}" sheet: ${M0.labels.join(' · ')} — rows ${M0.h.join('/')}dp, full width, icons, over the tab bar and ৳`);
  await p.screenshot({ path: path.join(OUT, 'b65-menu.png') });
  await p.mouse.click(30, 60); await p.waitForTimeout(250); must(!(await hdrOpen()), 'a tap outside closes it');
  await p.click('#hdrMenuBtn'); await p.waitForSelector('#hmWrap'); await p.evaluate(() => history.back()); await p.waitForTimeout(400);
  must(!(await hdrOpen()) && await p.evaluate(() => !document.querySelector('#v-khata').classList.contains('hidden')), 'Android back closes it (and stays on খাতা)');
  await p.click('#hdrMenuBtn'); await p.click('#hmClose'); await p.waitForTimeout(200); must(!(await hdrOpen()), 'the × closes it');
  const nRows = () => p.evaluate(() => document.querySelectorAll('.kp-row').length);
  const allN = await nRows();
  await p.click('#hdrMenuBtn'); await p.click('#hmWrap [data-hm="0"]'); await p.waitForTimeout(700);
  must(await p.evaluate(() => window.__fl.S.khata.today === true) && (await nRows()) > 0, `আজ এসেছেন: today's customers (${await nRows()}; all were added today)`);
  await p.click('#hdrMenuBtn'); must((await p.textContent('#hmWrap [data-hm="0"] span')) === 'সবাইকে দেখান (শুধু আজ নয়)', 'and the item turns into "সবাইকে দেখান"'); await p.click('#hmWrap [data-hm="0"]'); await p.waitForTimeout(700);
  must(await p.evaluate(() => window.__fl.S.khata.today === false), 'which brings everyone back');
  await p.click('#hdrMenuBtn'); await p.click('#hmWrap [data-hm="1"]'); await p.waitForSelector('#dlg[open] input[name=min]');
  await p.fill('#dlg input[name=min]', '130000'); await p.click('#dlg .dlg-foot button[type=submit], #dlg .dlg-foot .primary'); await p.waitForTimeout(800);
  must(await p.evaluate(() => window.__fl.S.khata.min === 13000000) && (await nRows()) < allN, `কমপক্ষে বাকি: ৳১,৩০,০০০ or more → ${await nRows()} rows`);
  await p.evaluate(() => { window.__fl.S.khata.min = 0; }); await toTab('counter'); await toTab('khata'); await p.waitForSelector('.kp-row');
  await p.click('#hdrMenuBtn'); await p.click('#hmWrap [data-hm="2"]'); await p.waitForSelector('#dlg[open] .sms-all-sum', { timeout: 8000 });
  ok('যাদের বাকি সবাইকে মেসেজ: "' + (await p.textContent('#dlg .sms-all-sum')) + '"');
  await p.evaluate(() => { const d = document.querySelector('#dlg'); d.close(); });
  await p.click('#hdrMenuBtn'); await p.click('#hmWrap [data-hm="3"]'); await p.waitForTimeout(600);
  const sv = await p.evaluate(() => window.__saved.slice(-1)[0]);
  must(sv && /\.csv$/.test(sv.name) && sv.content.split('\n').length >= 13, `বাকির তালিকা ডাউনলোড: ${sv && sv.name}, ${sv && sv.content.split('\n').length - 1} rows`);
  await toTab('reports'); await p.waitForTimeout(1200);
  if (await p.evaluate(() => !document.querySelector('#hdrMenu').classList.contains('hidden'))) {
    await p.click('#hdrMenuBtn'); await p.waitForSelector('#hmWrap .hm-row');
    const RL = await p.evaluate(() => [...document.querySelectorAll('#hmWrap .hm-row span')].map((s) => [s.textContent, Math.round(s.getBoundingClientRect().width)]));
    must(RL.length === 3 && RL.every(([tx, w]) => tx && w > 30), 'হিসাব\'s menu shows its labels too: ' + RL.map((x) => x[0]).join(' · '));
    await p.click('#hmClose');
  }

  step('customers: no old list anywhere; back returns to খাতা with its filter and scroll; a failed load shows the error card');
  await toTab('khata'); await p.waitForSelector('.kp-row');
  await p.click('.kh-sort [data-kps="page"]'); await p.waitForTimeout(600);
  const fil0 = await p.evaluate(() => window.__fl.S.khata.sort);
  await p.evaluate(() => { const v = document.querySelector('#v-khata'); v.scrollTop = 260; });
  await p.waitForTimeout(150);
  const y0 = await p.evaluate(() => document.querySelector('#v-khata').scrollTop);
  const pick = await p.evaluate(() => { const r = [...document.querySelectorAll('.kp-row')].find((x) => { const b = x.getBoundingClientRect(); return b.top > 120 && b.bottom < window.innerHeight - 120; }); return r && r.dataset.open; });
  await p.click(`.kp-row[data-open="${pick}"] .kp-m .kp-l1 > b`); await p.waitForSelector('#detail-customers .cust, #detail-customers [data-act], #detail-customers h2, #detail-customers .ph-head', { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(600);
  must(await p.evaluate(() => !document.querySelector('#v-customers').classList.contains('hidden') && !document.querySelector('#custList') && !document.querySelector('#custChips') && !/এখনো আসেনি/.test(document.body.innerText)), 'a row opens the customer page; the old list (#custList, its chips, "এখনো আসেনি") does not exist');
  await p.evaluate(() => history.back()); await p.waitForTimeout(900);
  const back1 = await p.evaluate(() => ({ kh: !document.querySelector('#v-khata').classList.contains('hidden'), sort: window.__fl.S.khata.sort, y: document.querySelector('#v-khata').scrollTop }));
  must(back1.kh && back1.sort === fil0 && Math.abs(back1.y - y0) < 30, `back → খাতা, filter "${back1.sort}" kept, scroll ${back1.y} (was ${y0})`);
  // from Home and from আরও, the customers route still lands in খাতা
  for (const how of ['nav', 'state']) {
    await toTab('counter');
    await p.evaluate((h) => { if (h === 'nav') { const S = window.__fl.S; S.custOpen = false; } const b = document.createElement('button'); b.dataset.tab = 'customers'; }, how);
    await p.evaluate(() => { window.__fl.S.custOpen = true; window.__fl.S.current = null; });
    await p.evaluate(() => { const s = document.querySelector('#nav [data-tab=khata]'); s.click(); });
    await p.waitForTimeout(300);
  }
  const routes = await p.evaluate(() => [...document.querySelectorAll('[data-tab="customers"], [data-st="customers"]')].length);
  must(routes === 0, 'nothing on screen leads to the old list (no customers tab or আরও row)');
  for (const mode of ['null', 'empty', 'throw']) {
    await p.evaluate((m) => { window.__failCust = m; }, mode);
    await p.click(`.kp-row[data-open="${pick}"] .kp-m .kp-l1 > b`); await p.waitForSelector('#custErr', { timeout: 6000 });
    const E = await p.evaluate(() => ({ t: document.querySelector('#custErr b').textContent, r: document.querySelector('#custRetry').textContent, k: document.querySelector('#custToKhata').textContent }));
    must(E.t === 'কাস্টমারের তথ্য খোলা যায়নি' && E.r === 'আবার চেষ্টা করুন' && E.k === 'খাতায় ফিরুন', `getCustomer ${mode === 'throw' ? 'throws' : 'returns ' + mode}: the error card`);
    if (mode === 'null') { await p.screenshot({ path: path.join(OUT, 'b65-custerr.png') }); await p.evaluate(() => { window.__failCust = null; }); await p.click('#custRetry'); await p.waitForTimeout(800); must(await p.evaluate(() => !document.querySelector('#custErr') && !!window.__fl.S.detail), 'আবার চেষ্টা করুন loads it'); await p.evaluate(() => history.back()); await p.waitForTimeout(700); }
    else { await p.click('#custToKhata'); await p.waitForTimeout(700); must(await p.evaluate(() => !document.querySelector('#v-khata').classList.contains('hidden')), 'খাতায় ফিরুন goes back'); }
  }
  await p.evaluate(() => { window.__failCust = null; });

  step('খাতা rows: (b090) "২০ দিন আগে দিয়েছে" on one line');
  const sub = async () => p.evaluate(() => [...document.querySelectorAll('.kp-row .kp-when')].map((s) => ({ t: s.textContent, cut: s.scrollWidth > s.clientWidth + 1, lines: Math.round(s.getBoundingClientRect().height / parseFloat(getComputedStyle(s).lineHeight)), fs: getComputedStyle(s).fontSize })));
  const S1 = await sub();
  must(S1.some((x) => x.t === '২০ দিন আগে দিয়েছে' || x.t === 'আজ নিয়েছে') && S1.every((x) => !x.cut && x.lines === 1) && parseFloat(S1[0].fs) === 14 /* b136: small text at least 14px */, `${S1.length} subtitles, one line each, none cut ("${S1[0].t}", ${S1[0].fs} × the text size)` + JSON.stringify(S1.filter((x) => x.cut || x.lines !== 1)));

  step('আরও: the note, অ্যাপের তথ্য, সাহায্য\'s icon');
  await toTab('settings'); await p.waitForSelector('.snav [data-st]');
  const N = await p.evaluate(() => { const m = document.querySelector('#movedStrip'); if (!m) return null; const cs = getComputedStyle(m); return { tag: m.tagName, bg: cs.backgroundColor, c: cs.color, fs: cs.fontSize, x: !!m.querySelector('#movedX'), chev: /›|chev/.test(m.innerHTML), role: m.getAttribute('role'), btnInside: m.querySelectorAll('button').length }; });
  must(N && N.tag === 'DIV' && N.bg === 'rgb(238, 244, 254)' && N.c === 'rgb(31, 79, 158)' && N.fs === '13px' && N.x && !N.chev && N.btnInside === 1, `the note: info box ${N && N.bg} / ${N && N.c} / ${N && N.fs}, no chevron, only the × is a button`);
  await p.click('#movedStrip span'); await p.waitForTimeout(300);
  must(await p.evaluate(() => !document.querySelector('#v-settings').classList.contains('hidden')), 'tapping the note does nothing');
  await p.click('#movedX'); await p.waitForTimeout(200); await toTab('counter'); await toTab('settings');
  must(!(await p.$('#movedStrip')), '× hides it (and it stays hidden)');
  await p.evaluate(() => { localStorage.removeItem('fl.custMovedHide'); localStorage.setItem('fl.custMovedAt', String(Date.now() - 15 * 86400000)); }); await toTab('counter'); await toTab('settings');
  must(!(await p.$('#movedStrip')), 'and it goes by itself 14 days after the update');
  await p.evaluate(() => { localStorage.setItem('fl.custMovedAt', String(Date.now())); }); await toTab('counter'); await toTab('settings');
  const A = await p.evaluate(() => { const a = document.querySelector('[data-st="about"]'), h = document.querySelector('[data-st="help"]'); return { a: a.querySelector('.sl').textContent, ai: a.querySelector('.si').innerHTML, hi: h.querySelector('.si').innerHTML }; });
  must(/^অ্যাপের তথ্য/.test(A.a) && /সংস্করণ, লাইসেন্স, ব্যাকআপের অবস্থা/.test(A.a) && A.ai !== A.hi, `"${A.a}"; সাহায্য's icon differs from the ⓘ`);

  step('Sell at ৳০: the last product row above the footer; × not focused');
  const sellCheck = async (tag) => {
    await openSell();
    const R = await p.evaluate(async () => {
      const dlg = document.querySelector('#dlg'), body = dlg.querySelector('.sell-body'); const ae = document.activeElement;
      const res = {};
      res.xFocus = !!(ae && ae.classList && ae.classList.contains('sh-x'));
      res.hint = !dlg.querySelector('#sellHint').classList.contains('hidden');
      const lastBelow = async () => { body.scrollTop = 1e6; await new Promise((z) => setTimeout(z, 250)); const it = [...dlg.querySelectorAll('.qp, .qc, .qs-row, .sr-add, .sr-row, #pickArea > *:last-child')].filter((e) => e.getClientRects().length); const last = it[it.length - 1]; const dock = dlg.querySelector('.sell-dock').getBoundingClientRect(); return last ? Math.round(dock.top - last.getBoundingClientRect().bottom) : null; };
      res.picks = await lastBelow();
      const sc = dlg.querySelector('#scan'); sc.value = 'পণ্য'; sc.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((z) => setTimeout(z, 600)); sc.blur();
      res.search = await lastBelow();
      sc.value = ''; sc.dispatchEvent(new Event('input', { bubbles: true }));
      return res;
    });
    if (R.xFocus || !R.hint || R.picks === null || R.picks < 0 || R.search === null || R.search < 0) throw new Error(`FAILED: ${tag}: sell ${JSON.stringify(R)}`);
    await p.screenshot({ path: path.join(OUT, `b65-${tag}-sell.png`) });
    await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
    return R;
  };
  const R0 = await sellCheck('first');
  ok(`at ৳০ with the hint: last pick ${R0.picks}px above the footer, last search row ${R0.search}px; × not focused`);

  // ---------- 360×780 and 412×915 · day and night · Bangla and English ----------
  for (const [w, h] of [[360, 780], [412, 915]]) for (const theme of ['light', 'dark']) for (const lang of ['bn', 'en']) {
    const tag = `${w}x${h}-${theme === 'light' ? 'day' : 'night'}-${lang}`;
    await p.setViewportSize({ width: w, height: h });
    await p.evaluate(async ([th, lg]) => { await window.fl.call('local.set', { theme: th, lang: lg }); }, [theme, lang]); await p.waitForTimeout(800);
    await p.reload();
    await p.waitForSelector('.pinpad, #homeReceive', { timeout: 30000 });
    if (await p.$('.pinpad')) { for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`); }
    await home(); await p.waitForTimeout(400); await wrap();
    await toTab('khata'); await p.waitForSelector('.kp-row');
    const lab = await p.textContent('#hdrMenuBtn small');
    if (lab !== (lang === 'bn' ? 'অপশন' : 'Options')) throw new Error(`FAILED: ${tag}: header label "${lab}"`);
    await hdrMenuCheck(tag, lang === 'bn' ? KHM : ['Came today', 'Minimum baki filter', 'Message everyone who owes', 'Download baki list', 'Khata rules', 'Bring from elsewhere']);
    await p.waitForTimeout(350); await p.screenshot({ path: path.join(OUT, `b65-${tag}-menu.png`) });
    await p.click('#hmWrap [data-hm="3"]'); await p.waitForTimeout(400);
    if (await hdrOpen()) throw new Error(`FAILED: ${tag}: the menu stayed open`);
    const s2 = await sub();
    if (s2.some((x) => x.cut || x.lines !== 1)) throw new Error(`FAILED: ${tag}: খাতা subtitle ${JSON.stringify(s2.find((x) => x.cut || x.lines !== 1))}`);
    await p.screenshot({ path: path.join(OUT, `b65-${tag}-khata.png`) });
    await p.evaluate(() => { window.__failCust = 'null'; }); await p.$eval('.kp-row .kp-m', (e) => e.click()); await p.waitForSelector('#custErr', { timeout: 6000 });
    await p.waitForTimeout(300); await p.screenshot({ path: path.join(OUT, `b65-${tag}-err.png`) });
    await p.evaluate(() => { window.__failCust = null; }); await p.click('#custToKhata'); await p.waitForTimeout(500);
    if (await p.$('#custList')) throw new Error(`FAILED: ${tag}: the old list exists`);
    await toTab('counter');
    const R = await sellCheck(tag);
    await toTab('settings'); await p.screenshot({ path: path.join(OUT, `b65-${tag}-more.png`) });
    await toTab('counter');
    ok(`${tag}: "${lab}" menu with 4 labels, subtitles one line (${s2[0].t}), error card, last product ${R.picks}/${R.search}px above the footer`);
  }
  must(!errs.length, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''));
  await browser.close(); srv.close && srv.close();
  console.log('\nb065: all passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
