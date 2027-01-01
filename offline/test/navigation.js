#!/usr/bin/env node
/*
 * Easier to understand and navigate (b060). A first-time shop on a 720x1600 phone (360x800 @2x), in Bangla,
 * day and night, text sizes মাঝারি and বড়:
 *  - the 3-step tour (বিক্রি লিখুন → বাকি আদায় → খাতা): spotlight, পরের ধাপ ›, tapping the lit button moves on,
 *    shown once, Help › "আবার দেখান" plays it again
 *  - a cash sale, a baki sale, a নাম ছাড়া বাকি and a বাকি আদায়, the way a new dokani would do them
 *  - one word = one meaning: no screen says "জমা" or "কুইক"; মোট পাওনা, ক্যাশে বিক্রি, বাকি দিলাম, বাকি আদায়
 *  - Home and Khata count the same: "N জন + Mটি নাম ছাড়া"
 *  - Khata and হিসাব in their new order, their extra actions in the header ⋮ (left of ? and the lock)
 *  - no emoji in the chrome; every avatar is ONE letter (ক্ষ stays whole), a photo, or a dashed "?"
 *  - Android back: closes the open sheet first, then one step back (customer page → Khata → Home)
 *   node test/navigation.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-nav-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'মায়ের দোয়া স্টোর', ownerName: 'করিম', plan: 'basic', days: 200, maxDevices: 5 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'inherit', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(path.dirname(APP), 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka', colorScheme: 'light',
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  // (the test build leaves the tour off so the other tests are not covered by it; this one turns it on)
  await ctx.addInitScript(() => { try { localStorage.setItem('fl.tourForce', '1'); } catch (e) {} });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|rec_not_supported|play\(\)|NotAllowedError|NotSupportedError/.test(m.text())) errs.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  const shot = (n) => p.screenshot({ path: path.join(OUT, `nav-${n}.png`) });
  const home = () => p.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && document.querySelector('#todaySum .ts-pills') && document.querySelector('#nav .sellfab'); }, null, { timeout: 30000 });
  const toTab = async (x) => { await p.evaluate((tb) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === tb).click(); }, x); await p.waitForTimeout(700); };
  const tapKeys = async (s) => { for (const ch of s) await p.click(`#amtPane [data-ak="${ch}"]`); };

  step('First launch: language (Bangla), then the shop');
  await p.goto('file://' + APP);
  await p.waitForSelector('.lang-card', { timeout: 60000 });
  await p.click('.lang-card[data-pick="bn"]'); await p.click('#langGo');
  await p.waitForSelector('#obNew, .ob, .welcome', { timeout: 20000 }).catch(() => {});
  await p.evaluate(async () => {
    await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await window.fl.call('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: 'মায়ের দোয়া স্টোর' });
  });
  await home();
  await p.evaluate(async () => { try { await window.fl.call('local.set', { confirmAfterSave: false }); window.__fl.S.app.local.confirmAfterSave = false; } catch (e) { /* older build */ } }); // (b069: this test checks the toast; test/b069-p2.js covers the card)
  // a few customers (one with a conjunct first letter, one with a vowel sign)
  const C = await p.evaluate(async () => {
    const ids = [];
    for (const [nm, ph] of [['রহিমা বেগম', '01711000002'], ['ক্ষিতিশ দাস', '01711000003'], ['জামাল উদ্দিন', '01711000004'], ['Sumon', '01711000005']]) ids.push((await window.fl.call('svc.createCustomer', { name: nm, phone: ph })).id);
    return ids;
  });

  step('The tour: 3 steps, a spotlight on each');
  await p.waitForSelector('#tour .tour-card', { timeout: 8000 });
  const tourAt = () => p.evaluate(() => {
    const ring = document.querySelector('#tourRing').getBoundingClientRect(), card = document.querySelector('#tourCard').getBoundingClientRect();
    const sh = getComputedStyle(document.querySelector('#tourRing')).boxShadow;
    return { step: document.querySelector('#tourStep').textContent, h: document.querySelector('#tourH').textContent, b: document.querySelector('#tourB').textContent, 
      next: document.querySelector('#tourNext').textContent, skip: document.querySelector('#tourSkip').textContent, dots: document.querySelectorAll('#tourDots i').length, on: [...document.querySelectorAll('#tourDots i')].findIndex((i) => i.classList.contains('on')),
      ring: [ring.left, ring.top, ring.width, ring.height].map(Math.round), cardIn: card.top >= 0 && card.bottom <= innerHeight && card.left >= 0 && card.right <= innerWidth, dim: /9999px/.test(sh) };
  });
  const near = (a, sel) => p.evaluate(([r, s]) => { const t = document.querySelector(s).getBoundingClientRect(); return Math.abs(t.left - r[0]) < 16 && Math.abs(t.top - r[1]) < 16; }, [a, sel]);
  let T = await tourAt();
  must(T.step === 'ধাপ ১/৩' && T.h === 'বিক্রি লিখতে এই + বোতাম চাপুন' && T.b === 'শুধু টাকার অঙ্ক লিখে ক্যাশ বা বাকি চাপলেই হবে।', `${T.step} "${T.h}": ${T.b} / ${T.s}`);
  must(T.next === 'পরের ধাপ ›' && T.skip === 'বাদ দিন' && T.dots === 3 && T.on === 0 && T.dim && T.cardIn, 'পরের ধাপ › (amber) and বাদ দিন, 3 dots, the screen dimmed, the card on screen');
  must(await near(T.ring, '#nav .sellfab .ni'), 'the ring is on the ৳ button');
  await shot('tour-1');
  await p.click('#tourNext'); await p.waitForTimeout(400);
  T = await tourAt();
  must(T.step === 'ধাপ ২/৩' && T.h === 'কেউ বাকি শোধ করলে এখানে' && T.b === 'তার ছবিতে চাপ দিন, টাকার অঙ্ক লিখুন।' && T.on === 1 && await near(T.ring, '#homeReceive'), `${T.step}: ${T.b} (ring on "বাকি আদায়")`);
  await shot('tour-2');
  // tapping the lit-up button also moves on
  await p.click('#tourRing'); await p.waitForTimeout(400);
  T = await tourAt();
  must(T.step === 'ধাপ ৩/৩' && T.h === 'কার কাছে কত পাওনা, সব এখানে' && T.on === 2 && await near(T.ring, '#nav [data-tab="khata"]'), `tapping the lit button moves on: ${T.step} ${T.b} (ring on the খাতা tab)`);
  await shot('tour-3');
  await p.click('#tourNext'); await p.waitForTimeout(300);
  must(await p.evaluate(() => !document.querySelector('#tour') && localStorage.getItem('fl.tourDone') === '1'), 'done: the tour closes and is remembered');
  await p.evaluate(() => [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'khata').click()); await p.waitForTimeout(300);
  await toTab('counter'); await p.waitForTimeout(1200);
  must(await p.evaluate(() => !document.querySelector('#tour')), 'shown once (back on Home: no tour)');

  step('Home: the money card, the pills on one row, "সব দেখুন ›"');
  const H = await p.evaluate(() => {
    const R = (s) => document.querySelector(s).getBoundingClientRect();
    const pills = [...document.querySelectorAll('#todaySum .ts-pill')];
    const eye = document.querySelector('#todaySum .ts-eye'), card = R('#todaySum');
    return { pills: pills.map((x) => x.textContent.replace(/\s+/g, ' ').trim()), rows: new Set(pills.map((x) => Math.round(x.getBoundingClientRect().top))).size,
      eye: eye && eye.textContent.trim(), eyeTR: eye && eye.getBoundingClientRect().right > card.right - 30 && eye.getBoundingClientRect().top < card.top + 40,
      see: document.querySelector('#homeFeed .fd-title').textContent.trim(), seeH: Math.round(R('#fdSearchBtn').height), seeBg: getComputedStyle(document.querySelector('#fdSearchBtn')).backgroundColor,
      recv: document.querySelector('#homeReceive b').textContent.trim() };
  });
  must(H.pills.length === 3 && /^ক্যাশ/.test(H.pills[0]) && /^বাকি/.test(H.pills[1]) && /^আদায়/.test(H.pills[2]) && H.rows === 1, 'three pills on ONE row: ' + H.pills.join(' · '));
  must(H.eye === '৳ লুকান' && H.eyeTR, 'b081: the "৳ লুকান" pill at the top right of the card');
  must(H.see === 'সব লেনদেন' && H.seeH >= 44 && H.seeBg !== 'rgba(0, 0, 0, 0)', `(b075) "সব লেনদেন" with a 🔍 button (${H.seeH}px) in place of "সব দেখুন ›"`);
  must(H.recv === 'বাকি আদায়', 'the big button says "বাকি আদায়"');
  await p.click('#todaySum .ts-eye'); await p.waitForTimeout(500);
  must(await p.evaluate(() => /•••/.test(document.querySelector('#todaySum').textContent) && document.querySelector('#todaySum .ts-eye').textContent.trim() === '৳ দেখান'), 'tap: the money hides, the pill says "৳ দেখান"');
  await p.click('#todaySum .ts-eye'); await p.waitForTimeout(400);

  step('A cash sale, a baki sale, a নাম ছাড়া বাকি, then বাকি আদায় — as a new dokani would');
  await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open] .sell-modes'); await p.waitForTimeout(500);
  const tabs = await p.evaluate(() => [...document.querySelectorAll('.sell-modes button')].map((b) => ({ on: b.classList.contains('on'), bg: getComputedStyle(b).backgroundColor, fg: getComputedStyle(b).color, svg: !!b.querySelector('svg'), txt: b.textContent.trim() })));
  const on = tabs.find((x) => x.on), off = tabs.find((x) => !x.on);
  must(on && off && on.fg === 'rgb(255, 255, 255)' && /rgb\(30, 58, 95\)/.test(on.bg) && /rgb\(238, 241, 245\)/.test(off.bg) && tabs.every((x) => x.svg), `the Sell tabs: chosen navy + white (${on.txt}), the other light grey (${off.txt}); line icons, no emoji`);
  if (!(await p.evaluate(() => document.querySelector('#dlg form').classList.contains('amt-mode')))) await p.click('[data-smode="amt"]');
  await shot('sell');
  await tapKeys('150'); await p.click('#sellCash');
  await p.waitForFunction(() => [...document.querySelectorAll('.toast.undo, .feel-ov.sale')].some((x) => /৳১৫০/.test(x.textContent)), null, { timeout: 5000 });
  ok('cash sale ৳১৫০');
  await tapKeys('465'); await p.click('#sellBaki'); await p.waitForSelector('.who-wrap .who-card');
  const who = await p.evaluate(() => [...document.querySelectorAll('.who-card .who-av')].map((a) => a.textContent.trim()));
  await shot('who');
  await p.click(`.who-card[data-wid="${C[1]}"]`);
  await p.waitForFunction(() => [...document.querySelectorAll('.toast.undo, .feel-ov.sale')].some((x) => /৳৪৬৫ বিক্রি হলো/.test(x.textContent) && /বাকি/.test(x.textContent)), null, { timeout: 5000 });
  ok('baki sale ৳৪৬৫ for ক্ষিতিশ দাস (by tapping the picture)');
  await tapKeys('300'); await p.click('#sellBaki'); await p.waitForSelector('.who-card'); await p.click(`.who-card[data-wid="${C[0]}"]`);
  await p.waitForFunction(() => [...document.querySelectorAll('.toast.undo, .feel-ov.sale')].some((x) => /৳৩০০ বিক্রি হলো/.test(x.textContent) && /বাকি/.test(x.textContent)), null, { timeout: 5000 });
  await tapKeys('80'); await p.click('#sellBaki'); await p.waitForSelector('#whoQuick'); await p.click('#whoQuick');
  await p.waitForFunction(() => [...document.querySelectorAll('.toast.undo, .feel-ov.sale')].some((x) => /৳৮০ বিক্রি হলো/.test(x.textContent) && /বাকি/.test(x.textContent)), null, { timeout: 5000 });
  ok('baki ৳৩০০ for রহিমা বেগম and a নাম ছাড়া বাকি ৳৮০');
  // Android back closes the sheet first
  await p.evaluate(() => history.back()); await p.waitForTimeout(500);
  must(await p.evaluate(() => !document.querySelector('#dlg').open && !document.querySelector('#v-counter').classList.contains('hidden')), 'Android back: the Sell sheet closes first (still on Home)');
  // বাকি আদায়
  await p.click('#homeReceive'); await p.waitForSelector('.who-wrap .who-card');
  const jh = await p.textContent('#whoH');
  await p.click(`.who-card[data-wid="${C[0]}"]`); await p.waitForSelector('#dlg[open] input[name="amount"]');
  const payTitle = await p.evaluate(() => document.querySelector('#dlg h2').textContent);
  await p.fill('#dlg input[name="amount"]', '১০০');
  await shot('pay');
  await p.evaluate(() => document.querySelector('#dlg form').requestSubmit()); await p.waitForTimeout(900);
  must(/বাকি আদায়|বাকি শোধ/.test(jh + payTitle) && !/জমা/.test(jh + payTitle), `বাকি আদায়: "${jh}" → "${payTitle}" → ৳১০০`);
  await p.waitForTimeout(500);
  const rows = await p.evaluate(() => [...document.querySelectorAll('#todayTx .txr')].map((r) => ({ t: r.querySelector('.txr-m b').textContent, s: r.querySelector('.txr-m small').textContent, a: (r.querySelector('.txr-amt') || r.querySelector('.bk-due')).textContent, k: (r.querySelector('.txr-amt') || r.querySelector('.bk-due')).className + (r.classList.contains('bkrow') ? ' k-baki' : ''), av: r.querySelector('.av').textContent.trim() })));
  console.log('   ' + rows.map((r) => `[${r.av}] ${r.t} — ${r.s} — ${r.a}`).join('\n   '));
  const pay = rows.find((r) => /k-joma/.test(r.k)), cash = rows.find((r) => /k-cash/.test(r.k)), bk = rows.find((r) => /k-baki/.test(r.k) && /ক্ষিতিশ/.test(r.t)), qk = rows.find((r) => r.t === 'নাম ছাড়া বাকি');
  must(pay && /^\+৳১০০$/.test(pay.a) && /^বাকি আদায় · রহিমা বেগম$/.test(pay.t) && /^টাকা পেলাম · /.test(pay.s), `b073: "বাকি আদায় · রহিমা বেগম" · "+৳১০০" in blue, "${pay && pay.s}"`);
  must(bk && /^৳৪৬৫ বাকি$/.test(bk.a) && bk.av === 'ক্ষ', `"৳৪৬৫ বাকি" in red, avatar "${bk && bk.av}" (the conjunct kept whole)`);
  must(cash && cash.t === 'নগদ বিক্রি' && /^৳১৫০$/.test(cash.a) && /^ক্যাশ · /.test(cash.s), `cash: "${cash && cash.t}" — "${cash && cash.s}" — ${cash && cash.a} in green`);
  must(qk && qk.av === '?', 'নাম ছাড়া বাকি: the dashed "?" avatar');
  await shot('home');

  step('One count everywhere: N জন + Mটি নাম ছাড়া');
  const homeCount = await p.textContent('#hbOwe');
  await toTab('khata');
  const K = await p.evaluate(() => ({ hero: [...document.querySelectorAll('.kh-hero span, .kh-hero b')].map((x) => x.textContent.trim()).join(' '), n: [...document.querySelector('.kh-hero-n').children].map((x) => x.textContent.trim()).join(' ') }));
  const wh = (s) => ((s.match(/([০-৯]+) জন/) || [])[1] || '') + '+' + ((s.match(/\+ ([০-৯]+)টি/) || [])[1] || ''); // (b090: "২ জনের কাছে বাকি + ১টি নাম ছাড়া")
  must(/^মোট পাওনা ৳[০-৯,]+ · ২ জন \+ ১টি$/.test(homeCount.trim()), `Home: "${homeCount.trim()}"`);
  const whK = (x) => ((x.match(/([০-৯]+) জনের কাছে বাকি/) || [])[1] || '') + '+' + ((x.match(/([০-৯]+)টি নাম ছাড়া/) || [])[1] || ''); // (b101: "৪ জন কাস্টমার" / "২ জনের কাছে বাকি · ১টি নাম ছাড়া")
  must(whK(K.n.replace(/\s/g, ' ')) === wh(homeCount) && /মোট পাওনা/.test(K.hero), `Khata: "${K.hero}" — the same count`);

  step('Khata: top to bottom');
  const KO = await p.evaluate(() => {
    const top = (s) => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().top) : -1; };
    return { order: ['.kh-hero', '.kp-find', '.kh-sort', '#khQuick', '#khList'].map(top), ph: document.querySelector('#khSearch').placeholder,
      chips: [...document.querySelectorAll('.kh-sort .kchip')].map((c) => c.textContent + (c.classList.contains('on') ? '*' : '')),
      rows: [...document.querySelectorAll('#khList .kp-row')].map((r) => ({ n: r.querySelector('.kp-l1 b').textContent, s: r.querySelector('.kp-when').textContent, d: r.querySelector('.kp-r').textContent, av: r.querySelector('.av').textContent.trim() })),
      qhead: document.querySelector('#kqToggle').textContent.replace(/\s+/g, ' ').trim(), qopen: document.querySelector('#khQuick').classList.contains('open'),
      oldBtns: !!document.querySelector('#khSmsAll, #khCsv'), menu: !document.querySelector('#hdrMenu').classList.contains('hidden') };
  });
  must(KO.order.every((v, i, a) => v > 0 && (!i || v > a[i - 1])), '(b101) navy total · search + নতুন · sort chips · নাম ছাড়া বাকি line · the list');
  must(KO.ph === 'নাম, ফোন বা খাতা নম্বর' && KO.chips.join(' · ') === 'খাতা নং · বাকি* · সাম্প্রতিক · নাম' /* b136 */, `"${KO.ph}", chips ${KO.chips.join(' · ')}`);
  must(KO.rows.length >= 2 && KO.rows.some((r) => r.n === 'ক্ষিতিশ দাস') && KO.rows.every((r) => /দিয়েছে$|দেয়নি$|নিয়েছে$|আগে$|গতকাল$/.test(r.s)) && KO.rows.every((r) => [...r.av].length <= 3), '(b090) the page list: ' + KO.rows.map((r) => `[${r.av}] ${r.n} ${r.d} (${r.s})`).join(', '));
  must(/^\? ?নাম ছাড়া বাকি · ১টি ?চাপ দিয়ে নাম যোগ করুন ?৳৮০/.test(KO.qhead) && !KO.qopen, `(b101) the nameless line: "${KO.qhead}" (closed)`);
  must(!KO.oldBtns && KO.menu, 'no big SMS / CSV buttons; the header ⋮ is there');
  await p.click('#kqToggle'); await p.waitForTimeout(200);
  must(await p.evaluate(() => document.querySelector('#khQuick').classList.contains('open')), 'tapping it opens the group');
  await p.click('.kq-row'); await p.waitForSelector('#dlg[open] #csFull');
  const qs = await p.evaluate(() => [...document.querySelectorAll('#dlg .cs button')].map((b) => b.textContent.trim()));
  must(qs.some((b) => /^✓ পুরো ৳[০-৯,]+ পেলাম$/.test(b)) && qs.includes('কিছু টাকা পেলাম…') && qs.includes('+ নাম'), 'a nameless row opens the আদায় sheet (b073; b088 "+ নাম"): ' + qs.join(' | '));
  await p.evaluate(() => history.back()); await p.waitForTimeout(400);
  must(await p.evaluate(() => !document.querySelector('#dlg').open && !document.querySelector('#v-khata').classList.contains('hidden')), 'Android back closes it (still on খাতা)');
  await p.click('#hdrMenuBtn'); await p.waitForSelector('#hmWrap .hm-row'); // (b065: the অপশন sheet)
  const km = await p.evaluate(() => { const b = document.querySelector('#hdrMenuBtn').getBoundingClientRect(), h = document.querySelector('#lockBtn').getBoundingClientRect(); return { items: [...document.querySelectorAll('#hdrMenuList button')].map((x) => x.textContent.trim()), left: b.right <= h.left + 1, top: b.top < 60 }; });
  must(km.items.join(' | ') === 'আজ এসেছেন | কমপক্ষে বাকি | যাদের বাকি সবাইকে মেসেজ | বাকির তালিকা ডাউনলোড | খাতার নিয়ম | অন্য জায়গা থেকে আনুন' && km.left && km.top, '⋮ অপশন (top right, left of তালা): ' + km.items.join(' | '));
  await shot('khata-menu');
  await p.click('#hmClose');
  await p.click('#hdrMenuBtn'); await p.click('#hdrMenuList button:nth-child(3)'); await p.waitForSelector('#dlg[open]');
  const sm = await p.textContent('#dlg');
  must(/২ জন · মোট [০-৯]+টি SMS/.test(sm) && /খরচ/.test(sm), 'message everyone: first a confirm with the count and the cost');
  await p.evaluate(() => document.querySelector('#dlg').close());
  await shot('khata');
  // customer page: back arrow + name; back → Khata
  await p.click('#khList .kp-row[data-open] .kp-m .kp-l1 > b'); await p.waitForTimeout(800);
  const cpName = await p.evaluate(() => window.__fl.S.detail.customer.name);
  const cp = await p.evaluate(() => ({ back: !document.querySelector('#crumbBack').classList.contains('hidden'), title: document.querySelector('#crumbPage').textContent, nav: getComputedStyle(document.querySelector('#nav')).display !== 'none' }));
  must(cp.back && cp.title.replace(/\s+/g, ' ').trim().endsWith(cpName) && cp.nav, `the customer page: back arrow + "${cp.title}", bottom nav still there`);
  await shot('customer');
  await p.evaluate(() => history.back()); await p.waitForTimeout(600);
  must(await p.evaluate(() => !document.querySelector('#v-khata').classList.contains('hidden')), 'Android back: one step, to খাতা');
  await p.evaluate(() => history.back()); await p.waitForTimeout(600);
  must(await p.evaluate(() => !document.querySelector('#v-counter').classList.contains('hidden')), 'and again: Home');

  step('হিসাব: top to bottom');
  await toTab('reports'); await p.waitForTimeout(600);
  const RO = await p.evaluate(() => {
    const top = (s) => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().top) : -1; };
    return { periods: [...document.querySelectorAll('.rep-periods button')].map((b) => b.textContent.trim() || (b.querySelector('svg') ? '[cal]' : '')),
      total: document.querySelector('.rep-sales h3').textContent, tiles: [...document.querySelectorAll('.rep-tiles .rt')].map((x) => x.className.replace('rt ', '') + ':' + x.querySelector('span').textContent + (x.querySelector('small') ? ' (' + x.querySelector('small').textContent + ')' : '')),
      order: ['.rep-periods', '.rep-sales', '.rep-tiles', '.rep-drawer'].map(top), drawer: (document.querySelector('.rep-drawer') || {}).textContent || '', oldActs: !!document.querySelector('#rShare, #rPrint, #rCsv'),
      cust: top('.rep-links .rl:nth-child(3)') > top('.rep-tiles') && /^কাস্টমার/.test(document.querySelector('.rep-links .rl:nth-child(3)').textContent.trim()), halves: [...document.querySelectorAll('.rep-halves .rh > span')].map((x) => x.textContent.trim()) };
  });
  must(RO.periods.join(' · ') === 'আজ · গতকাল · ৭ দিন · এই মাস', 'periods: ' + RO.periods.join(' · '));
  must(RO.total === 'বিক্রি', `"${RO.total}"`);
  must(RO.halves.join(' | ') === 'ক্যাশ | বাকি দিলাম' && RO.tiles.join(' | ') === 'rcv:বাকি আদায় | bad:মোট পাওনা', '(b136) halves: ' + RO.halves.join(' | ') + '; tiles: ' + RO.tiles.join(' | '));
  must(RO.order.every((v, i, a) => v > 0 && (!i || v > a[i - 1])) && /^ক্যাশ বাক্স/.test(RO.drawer.trim()) && /এখন এত টাকা থাকার কথা/.test(RO.drawer) && /দিন শেষ/.test(RO.drawer), 'today: "ক্যাশ বাক্স" + the navy "দিন শেষ"');
  must(!RO.oldActs && RO.cust, 'share / print / file in the ⋮; camera numbers in a lower "কাস্টমার" section');
  await p.click('#hdrMenuBtn'); await p.waitForSelector('#hmWrap .hm-row');
  const rm = await p.evaluate(() => [...document.querySelectorAll('#hdrMenuList button')].map((x) => x.textContent.trim()).join(' · '));
  must(rm === 'শেয়ার · প্রিন্ট · ফাইল ডাউনলোড', '⋮: ' + rm);
  await p.click('#hmClose');
  await shot('reports');
  await p.click('#repCloseDay'); await p.waitForSelector('#dlg[open]');
  must(/দিন শেষ/.test(await p.textContent('#dlg h2')), '"দিন শেষ" opens Close the day');
  await p.evaluate(() => document.querySelector('#dlg').close());
  await toTab('settings');
  must(await p.evaluate(() => document.querySelector('#hdrMenu').classList.contains('hidden')), 'আরও: no ⋮ (nothing extra to do there)');

  // ---------- the checks, on every screen, day and night, মাঝারি and বড় ----------
  const audit = () => p.evaluate(() => {
    const out = { joma: [], emoji: [], av: [] };
    const scope = document.body;
    const txt = scope.innerText;
    for (const w of ['জমা', 'কুইক']) if (txt.includes(w)) out.joma.push(w + ': …' + txt.slice(Math.max(0, txt.indexOf(w) - 20), txt.indexOf(w) + 20).replace(/\s+/g, ' ') + '…');
    const em = txt.match(/\p{Extended_Pictographic}/gu) || [];
    for (const e of em) if (!/[✓✕✔©®™↩↪]/.test(e)) out.emoji.push(e);
    for (const a of document.querySelectorAll('.av, .who-av')) {
      if (a.tagName === 'IMG' || !a.getClientRects().length) continue;
      const s = a.textContent.trim();
      if (!/^(\?|[^\p{M}্][\p{M}‌‍]*(?:্[\p{L}][\p{M}]*)*)$/u.test(s)) out.av.push(s);
    }
    return out;
  });
  const problems = [];
  for (const scheme of ['light', 'dark']) for (const size of ['m', 'l']) {
    const tag = `${scheme === 'light' ? 'day' : 'night'} · ${size === 'm' ? 'মাঝারি' : 'বড়'}`;
    step(tag);
    await p.evaluate(async ([sz, th]) => { await window.fl.call('local.set', { textSize: sz, theme: th }); }, [size, scheme === 'dark' ? 'dark' : 'light']);
    await toTab('counter'); await home(); await p.waitForTimeout(500);
    const screens = [
      ['home', async () => {}],
      ['sell', async () => { await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open] .sell-modes'); await p.waitForTimeout(300); }],
      ['who', async () => { await p.click('[data-smode="amt"]'); await tapKeys('20'); await p.click('#sellBaki'); await p.waitForSelector('.who-card'); await p.waitForTimeout(300); }],
      ['joma', async () => { await p.evaluate(() => document.querySelector('#dlg').close()); await p.click('#homeReceive'); await p.waitForSelector('.who-card'); await p.waitForTimeout(300); }],
      ['khata', async () => { await toTab('khata'); }],
      ['customer', async () => { await p.click('#khList .kp-row .kp-m .kp-l1 > b'); await p.waitForTimeout(700); }],
      ['reports', async () => { await toTab('reports'); await p.waitForTimeout(400); }],
      ['history', async () => { await toTab('settings'); await p.click('.snav [data-st="history"]'); await p.waitForTimeout(800); }],
      ['more', async () => { await toTab('settings'); }],
      ['help', async () => { await p.evaluate(() => window.__fl.help()); await p.waitForSelector('#dlg[open] #helpTour'); }],
      ['tour', async () => { await p.click('#helpTour'); await p.waitForSelector('#tour .tour-card', { timeout: 5000 }); await p.waitForTimeout(400); }],
    ];
    for (const [n, go] of screens) {
      await go();
      const a = await audit();
      if (a.joma.length) problems.push(`${tag} · ${n}: says ${a.joma.join(' | ')}`);
      if (a.emoji.length) problems.push(`${tag} · ${n}: emoji ${[...new Set(a.emoji)].join(' ')}`);
      if (a.av.length) problems.push(`${tag} · ${n}: avatar not one letter: ${a.av.join(', ')}`);
      // the bottom nav: on the 5 main tabs; full-screen flows cover it
      if (['home', 'khata', 'reports', 'more', 'customer', 'history'].includes(n)) {
        const navOk = await p.evaluate(() => { const nv = document.querySelector('#nav'); const r = nv.getBoundingClientRect(); return getComputedStyle(nv).display !== 'none' && r.height > 40 && r.bottom <= innerHeight + 1; });
        if (!navOk) problems.push(`${tag} · ${n}: no bottom nav`);
      }
      await p.screenshot({ path: path.join(OUT, `nav-${scheme === 'light' ? 'day' : 'night'}-${size}-${n}.png`) });
    }
    // the replayed tour, at night and in বড় too: the card on screen, the ring on the button
    const tt = await tourAt();
    if (!(tt.cardIn && tt.dim && await near(tt.ring, '#nav .sellfab .ni'))) problems.push(`${tag} · tour: card or ring out of place`);
    else ok('tour replays from Help › "আবার দেখান": ring on বিক্রি লিখুন, card on screen');
    await p.evaluate(() => history.back()); await p.waitForTimeout(300);
    if (await p.evaluate(() => !!document.querySelector('#tour'))) problems.push(`${tag} · Android back does not close the tour`);
    ok(`${tag}: no "জমা"/"কুইক", no emoji, one-letter avatars, the bottom nav on the main tabs`);
  }

  must(!problems.length, 'all screens clean' + (problems.length ? ':\n   ' + problems.join('\n   ') : ''));
  must(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''));
  await browser.close(); srv.close && srv.close();
  console.log('\nnavigation: all passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
