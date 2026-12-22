#!/usr/bin/env node
/*
 * b116 — "অন্য জায়গা থেকে আনুন": customers and baki from screenshots of another khata app (real pictures, read on the
 *   page by the app's own readers), a CSV and a text PDF (the same rows), a scanned PDF (the screenshot hint), the
 *   check list (merged duplicate, total row left out, the unclear amount, ৳0 unticked, an existing name joined), the
 *   save (pages, opening lines, activity log) and Undo import; "টাকা নেওয়ার নম্বর" on the sent page, the print and
 *   the reminder message.
 *   node test/b116.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-116-'));
const FONTS = path.join(__dirname, '..', 'fonts');
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };
const STOP = process.env.STOP || '';

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'জয়তুন স্টোর', ownerName: 'করিম', plan: 'standard', days: 900, maxDevices: 9 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const errs = []; global.__errs = errs;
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
  // (the tablet part: the page as the Android app opens it — Capacitor native — at any width)
  await ctx.addInitScript(() => { try { if (localStorage.getItem('fl.test.cap') === '1' && !window.Capacitor) window.Capacitor = { isNativePlatform: () => true, Plugins: {} }; } catch (e) { /* */ } });
  await ctx.addInitScript(() => {
    const K = 'fl.test.rm';
    const load = () => { try { return JSON.parse(localStorage.getItem(K) || '{}'); } catch (e) { return {}; } };
    const save = (o) => { try { localStorage.setItem(K, JSON.stringify(o)); } catch (e) { /* */ } };
    window.__rmState = () => load();
    window.__flRemind = (what, o) => {
      const st = load(); st.plans = st.plans || []; st.tests = st.tests || []; st.asks = st.asks || 0;
      const status = { notifications: st.notif !== false, exact: false, battery: false, maker: 'xiaomi', sdk: 34, scheduled: 0 };
      if (what === 'plan') { st.plans.push(o); st.plans = st.plans.slice(-4); }
      if (what === 'test') st.tests.push(o);
      if (what === 'ask') st.asks++;
      if (what === 'later') { const l = st.later || []; st.later = []; save(st); return { list: l }; }
      save(st); return status;
    };
    window.__flShareImage = (x) => { const st = load(); (st.shares = st.shares || []).push(x); save(st); };
    window.__flOpenUrl = (u) => { const st = load(); (st.urls = st.urls || []).push(u); save(st); };
  });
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

  const sleep = (ms) => p.waitForTimeout(ms);
  const setTS = async (ts, w, h, lang, theme) => { await p.setViewportSize({ width: w, height: h }); await p.evaluate(async ([a, l, th]) => { await window.fl.call('local.set', { textSize: a, lang: l, theme: th }); }, [ts, lang, theme]); await sleep(900); };
  // ---------- the other app's customer list, as its screenshots look (drawn in a page, photographed by the browser) ----------
  const face = (w) => `@font-face{font-family:NB;font-weight:${w};src:url(file://${FONTS}/noto-sans-bengali-bengali-${w}-normal.woff2)}@font-face{font-family:IN;font-weight:${w};src:url(file://${FONTS}/inter-latin-${w}-normal.woff2)}`;
  const listPage = (rows, o = {}) => `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${[400, 600, 700].map(face).join('')}
    body{margin:0;font-family:IN,NB,sans-serif;background:#F3F5F8;color:#1c2430;width:360px}
    .top{background:#0E7C66;color:#fff;padding:14px 16px 10px;font-size:19px;font-weight:700}
    .tabs{display:flex;background:#0E7C66;color:#cfe;font-size:14px;padding:0 16px 8px;gap:24px}
    .sum{display:flex;justify-content:space-between;align-items:center;background:#fff;margin:10px;border-radius:10px;padding:12px 14px;font-size:15px}
    .row{display:flex;align-items:center;gap:12px;background:#fff;padding:14px 16px;border-bottom:1px solid #e6e9ee}
    .av{width:40px;height:40px;border-radius:50%;background:#DDE7F0;flex:none}
    .m{flex:1}.m b{display:block;font-size:17px;font-weight:600}.m small{font-size:12.5px;color:#7b8794}
    .a{text-align:right;font-weight:700;font-size:17px}.a small{display:block;font-size:11.5px;font-weight:600;color:#7b8794}
    .red{color:#D32F2F}.green{color:#1E8E3E}.blur{filter:blur(${o.blur || 2.2}px)}
    .nav{display:flex;justify-content:space-around;background:#fff;padding:12px 0;font-size:13px;color:#555;border-top:1px solid #ddd;margin-top:14px}
    </style></head><body>${o.head ? `<div class="top">টালি খাতা</div><div class="tabs"><span>কাস্টমার</span><span>সাপ্লায়ার</span></div><div class="sum"><span>মোট পাবো</span><b class="red">৳৪৫,১১০</b></div>` : ''}
    ${rows.map((r) => `<div class="row"><span class="av"></span><span class="m"><b>${r.n}</b><small>${r.sub || ''}</small></span><span class="a ${r.c || 'red'}${r.blur ? ' blur' : ''}">${r.a}${r.w ? `<small>${r.w}</small>` : ''}</span></div>`).join('')}
    ${o.total ? `<div class="row"><span class="m"><b>Total</b></span><span class="a red">৳9,015</span></div>` : ''}
    ${o.nav ? '<div class="nav"><span>Home</span><span>Customers</span><span>Reports</span></div>' : ''}</body></html>`;
  const SHOTS = [
    listPage([{ n: 'করিম উদ্দিন', sub: '01711-223344', a: '৳১,৭০৫' }, { n: 'Rahim Store', sub: '2 days ago', a: '৳860' }, { n: 'সালমা বেগম', sub: '৩ দিন আগে', a: '৳৫০০' }, { n: 'জয়নাল আবেদীন', sub: 'গতকাল', a: '৳২,৪৯৮', blur: true }], { head: true }),
    listPage([{ n: 'সালমা বেগম', sub: '৩ দিন আগে', a: '৳৫০০' }, { n: 'রফিক', sub: '১ সপ্তাহ আগে', a: '৳২২০' }, { n: 'হাসান মিয়া', sub: 'আজ', a: '৳১২০', c: 'green', w: 'দেবো' }, { n: 'Babul Bhai', sub: '5 Dec', a: '৳0' }]),
    listPage([{ n: 'Nasima Akter', sub: '01811-556677', a: '৳3,250' }], { total: true, nav: true }),
  ];
  const shotFiles = [];
  {
    const pg = await browser.newPage({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2 });
    for (let i = 0; i < SHOTS.length; i++) {
      const f = path.join(TMP, `shot${i + 1}.html`); fs.writeFileSync(f, SHOTS[i]);
      await pg.goto('file://' + f); await pg.evaluate(() => document.fonts.ready); await pg.waitForTimeout(200);
      const png = path.join(TMP, `Screenshot_${i + 1}.png`); await pg.screenshot({ path: png, fullPage: true }); shotFiles.push(png);
    }
    await pg.close();
    fs.copyFileSync(shotFiles[0], path.join(OUT, 'b116-shot1.png'));
  }
  // one customer already in the khata with the same name as a row ("রফিক")
  await p.evaluate(async () => { await window.fl.call('svc.createCustomer', { name: 'রফিক', phone: '01912000111' }); });
  await setTS('m', 360, 780, 'bn', 'light');

  step('১ · Khata → Options → অন্য জায়গা থেকে আনুন: four ways, the screenshots first');
  await toTab('khata'); await sleep(500);
  await p.evaluate(() => { const b = document.querySelector('#hdrMenuBtn'); if (b) b.click(); });
  await p.waitForSelector('#hmWrap [data-hm]');
  const items = await p.$$eval('#hmWrap [data-hm]', (b) => b.map((x) => x.textContent.trim()));
  must(items.includes('অন্য জায়গা থেকে আনুন'), `Options: ${items.join(' · ')}`);
  await p.evaluate(() => [...document.querySelectorAll('#hmWrap [data-hm]')].find((x) => /অন্য জায়গা/.test(x.textContent)).click());
  await p.waitForSelector('dialog.imp-dlg[open] [data-way]');
  const ways = await p.$$eval('dialog.imp-dlg [data-way]', (b) => b.map((x) => [x.dataset.way, x.classList.contains('hot'), x.querySelector('b').textContent.trim()]));
  must(ways.map((w) => w[0]).join() === 'shots,file,paper,contacts' && ways[0][1] && /সবচেয়ে সহজ/.test(ways[0][2]), `cards: ${ways.map((w) => w[2]).join(' | ')}`);
  must(await p.evaluate(() => /ইন্টারনেট লাগে না/.test(document.querySelector('dialog.imp-dlg .imp-note').textContent) && !/টালিখাতা/.test(document.querySelector('dialog.imp-dlg .imp-body').textContent)), 'the offline note; no other company named on the first screen');
  await p.screenshot({ path: path.join(OUT, 'b116-1-choose.png') });

  step('২ · screenshots: three pictures picked, read on the phone');
  await p.click('dialog.imp-dlg [data-way="shots"]'); await p.waitForSelector('#impPick');
  must(await p.evaluate(() => /অন্য খাতা অ্যাপ \(যেমন টালিখাতা\)/.test(document.querySelector('.imp-steps').textContent)), 'step 1 says “অন্য খাতা অ্যাপ (যেমন টালিখাতা)”');
  await p.setInputFiles('#impPics', shotFiles);
  await p.waitForSelector('#impGo'); 
  must(await p.evaluate(() => document.querySelectorAll('.imp-th:not(.add)').length === 3 && /৩টি ছবি পড়ুন/.test(document.querySelector('#impGo').textContent)), 'three thumbnails with ✓; “৩টি ছবি পড়ুন ›”');
  await p.screenshot({ path: path.join(OUT, 'b116-2-shots.png') });
  const t0 = Date.now();
  await p.click('#impGo');
  await p.waitForFunction(() => /ছবি [১২৩]\/৩ পড়ছি/.test((document.querySelector('#impGo') || {}).textContent || ''), null, { timeout: 5000 });
  ok('progress: “ছবি ১/৩ পড়ছি…”');
  await p.waitForFunction(() => window.__flImpRead, null, { timeout: 240000 });
  const RD = await p.evaluate(() => window.__flImpRead);
  console.log(`    read in ${Math.round((Date.now() - t0) / 1000)} s`);
  for (const l of RD.lists) console.log('    ', JSON.stringify(l.map((r) => [r.name, r.amount / 100, r.phone, r.unclear ? 'U' : '', r.dirUnsure ? 'D' : ''])));
  if (process.env.RAW) console.log(JSON.stringify(await p.evaluate(() => window.__flImpRaw), null, 1));
  if (STOP === 'read') process.exit(0);
  const byName = (rows, n) => rows.find((r) => r.name === n);
  const ST = () => p.evaluate(() => window.__flImp.st.rows.map((r) => ({ name: r.name, phone: r.phone, amount: r.amount, unclear: r.unclear, on: r.on, match: r.match && r.match.name, choice: r.choice })));
  await p.waitForSelector('dialog.imp-dlg .imp-sum');
  let rows = await ST();
  const want = [['করিম উদ্দিন', 170500, '01711223344'], ['Rahim Store', 86000, ''], ['সালমা বেগম', 50000, ''], ['রফিক', 22000, ''], ['হাসান মিয়া', -12000, ''], ['Babul Bhai', 0, ''], ['Nasima Akter', 325000, '01811556677']];
  for (const [n, a, ph] of want) must(byName(rows, n) && byName(rows, n).amount === a && byName(rows, n).phone === ph, `${n}: ${a / 100}${ph ? ' · ' + ph : ''}`);
  must(rows.length === 8 && byName(rows, 'জয়নাল আবেদীন'), `8 people (the blurred one too): ${rows.map((r) => r.name).join(', ')}`);
  must(rows.filter((r) => r.name === 'সালমা বেগম').length === 1, 'সালমা বেগম on two pictures → once');
  must(!rows.some((r) => /total|মোট|Home|Customers|টালি/i.test(r.name)), 'the total rows, the header and the app menu are left out');
  const V = await p.evaluate(() => { const rs = [...document.querySelectorAll('.imp-row')]; const r = (n) => rs.find((x) => x.querySelector('.imp-nm b').textContent === n);
    return { sum: document.querySelector('.imp-sum').innerText.replace(/\s+/g, ' '), jz: r('জয়নাল আবেদীন').className + ' | ' + r('জয়নাল আবেদীন').innerText.replace(/\s+/g, ' '), bb: r('Babul Bhai').className + ' | ' + r('Babul Bhai').innerText.replace(/\s+/g, ' '), bb_on: r('Babul Bhai').querySelector('input').checked,
      rf: r('রফিক').className + ' | ' + r('রফিক').innerText.replace(/\s+/g, ' '), hs: r('হাসান মিয়া').innerText.replace(/\s+/g, ' '), hsc: getComputedStyle(r('হাসান মিয়া').querySelector('.imp-amt')).color, kc: getComputedStyle(r('করিম উদ্দিন').querySelector('.imp-amt')).color, save: document.querySelector('#impSave').textContent }; });
  console.log('   ', JSON.stringify(V));
  must(/৮ জন পাওয়া গেছে/.test(V.sum) && /৫ জন বাকি · ১ জন অগ্রিম/.test(V.sum), `the navy card: ${V.sum}`);
  must(/amber/.test(V.jz) && /অঙ্কটা ঝাপসা — চাপ দিয়ে ঠিক করুন/.test(V.jz), 'the blurred amount: amber, “⚠ অঙ্কটা ঝাপসা — চাপ দিয়ে ঠিক করুন”');
  must(/off/.test(V.bb) && !V.bb_on && /বাকি নেই — নেব না/.test(V.bb), '৳0: unticked, “বাকি নেই — নেব না”');
  must(/amber/.test(V.rf) && /“রফিক” আগে থেকে আছে · একসাথে করব\?/.test(V.rf) && /ওই খাতায় যোগ/.test(V.rf), '“রফিক” is already in the khata: amber, “একসাথে করব?”, add to that page / keep as new / skip');
  must(/দোকান দেবে ৳১২০/.test(V.hs) && V.hsc !== V.kc, `the advance: “দোকান দেবে ৳১২০” in blue (${V.hsc}), baki in red (${V.kc})`);
  await p.screenshot({ path: path.join(OUT, 'b116-3-check.png') });
  // the blurred one is fixed by tapping it
  await p.evaluate(() => [...document.querySelectorAll('.imp-row')].find((x) => /জয়নাল/.test(x.textContent)).querySelector('.imp-ab').click());
  await p.waitForSelector('#dlg[open] .imp-ed');
  await p.fill('#dlg [name=amount]', '২৪৯৮'); await p.click('#impEdGo'); await sleep(400);
  rows = await ST();
  must(byName(rows, 'জয়নাল আবেদীন').amount === 249800 && !byName(rows, 'জয়নাল আবেদীন').unclear && byName(rows, 'জয়নাল আবেদীন').on, 'tapped and corrected: ৳২,৪৯৮, no longer amber, ticked');
  must(/৭ জন যোগ করুন ✓/.test(await p.textContent('#impSave')), 'the button: “৭ জন যোগ করুন ✓”');

  step('save: one transaction — pages, an opening line each, the activity log');
  const before = await p.evaluate(async () => (await window.fl.call('svc.listCustomers')).filter((c) => !c.quick).length);
  // (one transaction: a bad row and nothing at all is saved)
  const bad = await p.evaluate(async () => { try { await window.fl.call('svc.importCustomers', { rows: [{ name: 'X', amount: 100 }, { name: 'Y', amount: 100, joinId: 'nobody' }] }); return 'saved'; } catch (e) { return e.message; } });
  for (let i = errs.length - 1; i >= 0; i--) if (/importCustomers Error: Customer not found/.test(errs[i])) errs.splice(i, 1); // (the bad row on purpose)
  must(bad !== 'saved' && (await p.evaluate(async () => (await window.fl.call('svc.listCustomers')).filter((c) => !c.quick).length)) === before, `a bad row: nothing saved (${bad})`);
  await p.click('#impSave');
  await p.waitForSelector('dialog.imp-dlg .imp-done', { timeout: 15000 });
  const D = await p.evaluate(() => ({ t: document.querySelector('.imp-done').innerText.replace(/\s+/g, ' '), see: document.querySelector('#impSee').textContent, rem: document.querySelector('#impRem').textContent, done: window.__flImpDone }));
  console.log('   ', D.t);
  must(/৭ জন খাতায় উঠেছে/.test(D.t) && /“অন্য অ্যাপ থেকে আনা বাকি”/.test(D.t) && /খাতা নম্বর: ২ থেকে ৭/.test(D.t) && /মোট পাওনা: ৳৯,০৩৩/.test(D.t) && /অগ্রিম: ১ জন \(দোকান দেবে ৳১২০\)/.test(D.t) && /ভুল হলে: খাতায় ওই লাইনে চাপ দিয়ে বদলান/.test(D.t), 'done: 7 people, the first line, pages ২–৭, total, the advance, how to fix');
  must(/খাতা দেখুন/.test(D.see) && /বাকিদের মনে করান/.test(D.rem), 'buttons: খাতা দেখুন › · বাকিদের মনে করান');
  await p.screenshot({ path: path.join(OUT, 'b116-4-done.png') });
  const DB = await p.evaluate(async () => {
    const f = window.fl.call, cs = (await f('svc.listCustomers')).filter((c) => !c.quick), by = (n) => cs.find((c) => c.name === n);
    const st = async (n) => (await f('svc.khataStatement', { id: by(n).id, from: 0 })).rows.map((r) => [r.type, r.amount, r.note]);
    const log = (await f('svc.auditLog', { limit: 40 })).rows || (await f('svc.auditLog', { limit: 40 }));
    return { n: cs.length, pages: Object.fromEntries(cs.map((c) => [c.name, c.page_no])), dues: Object.fromEntries(cs.map((c) => [c.name, c.due])), karim: await st('করিম উদ্দিন'), rafiq: await st('রফিক'), hasan: await st('হাসান মিয়া'), karimPhone: by('করিম উদ্দিন').phone,
      log: (Array.isArray(log) ? log : log.rows || []).map((r) => r.action) };
  });
  console.log('   ', JSON.stringify(DB.pages), JSON.stringify(DB.log.slice(0, 10)));
  must(DB.n === before + 6 && DB.pages['রফিক'] === 1 && ['করিম উদ্দিন', 'Rahim Store', 'সালমা বেগম', 'জয়নাল আবেদীন', 'হাসান মিয়া', 'Nasima Akter'].every((n, i) => DB.pages[n] === i + 2), '6 new customers on pages 2–7 (in the list order); রফিক keeps page 1');
  must(JSON.stringify(DB.karim) === JSON.stringify([['adjust', 170500, '#opening||#app']]) && DB.karimPhone === '01711223344', 'করিম উদ্দিন: one opening line ৳১,৭০৫ (and his phone)');
  must(DB.rafiq.length === 1 && DB.rafiq[0][1] === 22000 && DB.dues['রফিক'] === 22000, 'রফিক (joined): ৳২২০ added to his page');
  must(DB.hasan[0][1] === -12000 && DB.dues['হাসান মিয়া'] === -12000, 'হাসান মিয়া: an advance (−৳১২০ — the shop owes)');
  must(DB.log.filter((a) => a === 'customer.import').length === 7 && DB.log.includes('import.done'), 'activity log: 7 × “অন্য অ্যাপ থেকে আনা” + “কাস্টমার আনা হলো”');

  step('the khata pages: the first line; an advance as “দোকান দেবে”, never a red minus');
  await p.click('#impSee'); await sleep(800);
  const openPage = async (n) => { await p.evaluate((nm) => { const c = window.__fl.S.customers.find((x) => x.name === nm); window.__fl.rmOpen('cust:' + c.id); }, n); await p.waitForSelector('.kpg-tbl .lr:not(.lh)', { timeout: 8000 }); await sleep(600); };
  await openPage('করিম উদ্দিন');
  must(await p.evaluate(() => [...document.querySelectorAll('.kpg-tbl .lr:not(.lh)')][0].innerText.includes('অন্য অ্যাপ থেকে আনা বাকি')), 'করিম উদ্দিন\'s page: “অন্য অ্যাপ থেকে আনা বাকি” is the first line');
  await toTab('khata'); await openPage('হাসান মিয়া');
  const hp = await p.evaluate(() => [...document.querySelectorAll('.kpg-tbl .lr:not(.lh)')][0].innerText.replace(/\s+/g, ' '));
  must(/দোকান দেবে ৳১২০/.test(hp) && !/−/.test(hp), `হাসান মিয়া's page: ${hp}`);

  step('Undo import (Khata rules, 24 hours): blocked for a customer with a newer entry');
  await p.evaluate(async () => { const c = window.__fl.S.customers.find((x) => x.name === 'Rahim Store'); await window.fl.call('svc.createPayment', { customerId: c.id, amount: 10000, method: 'cash' }); });
  await toTab('settings'); await p.click('#v-settings [data-st="khrules"]'); await p.waitForSelector('#ksImpUndo', { timeout: 8000 });
  must(/আমদানি ফিরিয়ে নিন/.test(await p.textContent('#ksImpUndo')) && /৭ জন/.test(await p.textContent('#ksImpUndo')), `Khata rules: ${(await p.textContent('#ksImpUndo')).replace(/\s+/g, ' ')}`);
  await p.click('#ksImpUndo'); await p.waitForSelector('#dlg[open] .imp-blk');
  must(/Rahim Store/.test(await p.textContent('#dlg .imp-blk')) && /৬ জন/.test(await p.textContent('#dlg')), `it says who stays: ${(await p.textContent('#dlg .imp-blk')).trim()}`);
  await p.click('#dlg button[type=submit]'); await sleep(1200);
  const U = await p.evaluate(async () => { const cs = (await window.fl.call('svc.listCustomers')).filter((c) => !c.quick); return { names: cs.map((c) => c.name), rafiq: cs.find((c) => c.name === 'রফিক').due, rahim: cs.find((c) => c.name === 'Rahim Store').due, info: await window.fl.call('svc.importInfo') }; });
  must(U.names.sort().join() === ['Rahim Store', 'রফিক'].sort().join() && U.rafiq === 0 && U.rahim === 76000 && !U.info, `undone: exactly what the import added (left: ${U.names.join(', ')}; রফিক ৳${U.rafiq / 100}; Rahim Store kept ৳${U.rahim / 100})`);
  must(!(await p.$('#ksImpUndo')), 'the undo is gone after use');

  step('a report file: CSV and a text PDF give the same rows; a scanned PDF says to give screenshots');
  const ROWS = [['করিম উদ্দিন', '01711-223344', '1,705', 'পাবো'], ['Rahim Store', '', '860', 'পাবো'], ['হাসান মিয়া', '', '120', 'দেবো'], ['সালমা বেগম', '01811-000222', '500', 'পাবো']];
  const csvFile = path.join(TMP, 'customers.csv');
  fs.writeFileSync(csvFile, '\uFEFFনাম,মোবাইল,টাকা,ধরন\n' + ROWS.map((r) => r.map((c) => (/,/.test(c) ? `"${c}"` : c)).join(',')).join('\n') + '\nমোট,,"2,945",\n');
  const pdfFile = path.join(TMP, 'report.pdf'), scanFile = path.join(TMP, 'scanned.pdf');
  {
    const pg = await browser.newPage();
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${[400, 700].map(face).join('')}body{font-family:IN,NB,sans-serif;font-size:13px;padding:30px}td,th{padding:6px 14px;border-bottom:1px solid #ccc;text-align:left}td.n,th.n{text-align:right}</style></head><body>
      <h2>কাস্টমার রিপোর্ট · ১৬ ডিসেম্বর ২০২৬</h2><table><tr><th>নাম</th><th>মোবাইল</th><th class="n">টাকা</th><th>ধরন</th></tr>
      ${ROWS.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td><td class="n">${r[2]}</td><td>${r[3]}</td></tr>`).join('')}<tr><td><b>মোট</b></td><td></td><td class="n"><b>2,945</b></td><td></td></tr></table></body></html>`;
    const f = path.join(TMP, 'rep.html'); fs.writeFileSync(f, html); await pg.goto('file://' + f); await pg.evaluate(() => document.fonts.ready);
    await pg.pdf({ path: pdfFile, format: 'A4' });
    fs.writeFileSync(path.join(TMP, 'scan.html'), `<!DOCTYPE html><html><body style="margin:0"><img src="file://${shotFiles[0]}" style="width:100%"></body></html>`);
    await pg.goto('file://' + path.join(TMP, 'scan.html')); await pg.waitForTimeout(300); await pg.pdf({ path: scanFile, format: 'A4' });
    await pg.close();
  }
  const fileRows = async (file) => {
    await p.evaluate(() => { delete window.__flImpFile; const d = document.querySelector('dialog.imp-dlg'); if (d) d.__close(true); window.__flImpOpen('file'); });
    await p.waitForSelector('#impFileGo');
    await p.setInputFiles('#impFile', file);
    await p.waitForFunction(() => window.__flImpFile, null, { timeout: 20000 }); await sleep(300);
    return p.evaluate(() => (window.__flImpFile.rows || []).map((r) => [r.name, r.phone, r.amount]));
  };
  const fromCsv = await fileRows(csvFile);
  const exp = JSON.stringify([['করিম উদ্দিন', '01711223344', 170500], ['Rahim Store', '', 86000], ['হাসান মিয়া', '', -12000], ['সালমা বেগম', '01811000222', 50000]]);
  must(JSON.stringify(fromCsv) === exp, `CSV: ${JSON.stringify(fromCsv)}`);
  must(await p.evaluate(() => !!document.querySelector('dialog.imp-dlg .imp-sum')), 'CSV → the check list');
  const fromPdf = await fileRows(pdfFile);
  must(JSON.stringify(fromPdf) === exp, `PDF (its text, read on the page): ${JSON.stringify(fromPdf)}`);
  await fileRows(scanFile);
  must(await p.evaluate(() => /এই ফাইল থেকে পড়া গেল না — স্ক্রিনশট দিন/.test(document.querySelector('#impErr').textContent) && !!document.querySelector('#impToShots')), 'a scanned PDF: “এই ফাইল থেকে পড়া গেল না — স্ক্রিনশট দিন” (with a way to the screenshots)');
  await p.evaluate(() => document.querySelector('dialog.imp-dlg').__close(true));

  step('contacts: picked one by one, baki typed next to each (or later); paper: page after page');

  await p.evaluate(() => { window.__flPickContact = async () => { window.__nPick = (window.__nPick || 0) + 1; return window.__nPick === 1 ? { name: 'মিনু আপা', phone: '+880 1555-123456' } : { name: 'Kamal', phone: '01666 777888' }; }; window.__flImpOpen('contacts'); });
  await p.waitForSelector('#impCtAdd'); await p.click('#impCtAdd'); await p.waitForSelector('[data-ci="0"]'); await p.fill('[data-ci="0"]', '৩৫০'); await p.click('#impCtAdd'); await p.waitForSelector('[data-ci="1"]');
  await p.click('#impCtGo'); await p.waitForSelector('dialog.imp-dlg .imp-sum');
  rows = await ST();
  must(JSON.stringify(rows.map((r) => [r.name, r.phone, r.amount, r.on])) === JSON.stringify([['মিনু আপা', '01555123456', 35000, true], ['Kamal', '01666777888', 0, true]]), `contacts: ${JSON.stringify(rows.map((r) => [r.name, r.amount, r.on]))} (no baki yet is still taken)`);
  must(/বাকি পরে লিখবেন/.test(await p.textContent('dialog.imp-dlg .imp-list')), '“বাকি পরে লিখবেন” next to Kamal');
  await p.evaluate(() => document.querySelector('dialog.imp-dlg').__close(true));
  await p.evaluate(() => { window.__flImpOpen(); }); await p.waitForSelector('dialog.imp-dlg [data-way="paper"]'); await p.click('dialog.imp-dlg [data-way="paper"]');
  await p.waitForSelector('#dlg[open] #knOld');
  must(await p.evaluate(() => /কাগজের খাতা থেকে/.test(document.querySelector('#dlg h2').textContent) && document.querySelector('#knGo').classList.contains('hidden') && !document.querySelector('dialog.imp-dlg')), 'paper: the new-page sheet, its “old baki” step first');
  await p.fill('#dlg [name=name]', 'পাতা খাতার লোক'); await p.click('#knOld'); await p.waitForSelector('#dlg[open] #koGo'); await p.fill('#dlg [name=amount]', '৯০'); await p.click('#koGo');
  await p.waitForFunction(() => { const d = document.querySelector('#dlg'); return d.open && document.querySelector('#knOld') && !document.querySelector('#dlg [name=name]').value; }, null, { timeout: 8000 });
  must(await p.evaluate(async () => (await window.fl.call('svc.listCustomers')).some((c) => c.name === 'পাতা খাতার লোক' && c.due === 9000)), 'saved with its old baki → the sheet again for the next paper page');
  await p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; d.close(); });

  step('টাকা নেওয়ার নম্বর: before any number, sending a page offers it once');
  await p.evaluate(() => { const ob = new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.tagName === 'IFRAME' && n.srcdoc) (window.__printed = window.__printed || []).push(n.srcdoc); }); ob.observe(document.body, { childList: true }); window.print = () => {}; });
  await openPage('রফিক');
  await p.click('[data-act="sharekhata"]'); await p.waitForSelector('#dlg[open] .kps'); await p.waitForFunction(() => window.__flPageImg, null, { timeout: 8000 }); await sleep(300);
  const h0 = await p.evaluate(() => ({ hint: document.querySelector('#kpsPay') ? document.querySelector('#kpsPay').innerText.replace(/\s+/g, ' ') : '', box: window.__flPayBox, img: document.querySelector('#kpsPrev img').naturalHeight }));
  must(/বিকাশ\/নগদ নম্বর/.test(h0.hint) && /নম্বর দিন/.test(h0.hint) && !h0.box, `a hint card: ${h0.hint}; no box on the page yet`);
  await p.click('#kpsPayX'); await sleep(200);
  await p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; d.close(); });
  await p.click('[data-act="sharekhata"]'); await p.waitForSelector('#dlg[open] .kps'); await sleep(500);
  must(!(await p.$('#kpsPay')), 'closed once → not offered again');
  await p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; d.close(); });

  step('More → দোকানের তথ্য → টাকা নেওয়ার নম্বর: numbers checked, kinds, the two switches');
  await toTab('settings'); await p.click('#v-settings [data-st="shop"]'); await p.waitForSelector('#payOpen'); await p.click('#payOpen'); await p.waitForSelector('#paySec'); await sleep(300);
  const P0 = await p.evaluate(() => ({ h: document.querySelector('.topbar .crumbs').textContent.trim(), rows: [...document.querySelectorAll('.pay-row b')].map((b) => b.textContent), ph: document.querySelector('[data-pn="rocket"]').placeholder, sw: [...document.querySelectorAll('#paySec .sw')].map((x) => [x.checked, x.disabled]), note: document.querySelector('.pay-note').textContent, types: [...document.querySelector('[data-pt="bkash"]').options].map((o) => o.textContent) }));
  must(/টাকা নেওয়ার নম্বর/.test(P0.h) && P0.rows.join() === 'বিকাশ,নগদ,রকেট' && P0.ph === 'যোগ করুন' && P0.types.join() === 'মার্চেন্ট,পার্সোনাল,এজেন্ট', `the section: ${P0.rows.join(' · ')}, empty rows “${P0.ph}”, kinds ${P0.types.join('/')}`);
  must(/টাকা সরাসরি আপনার নম্বরে যায়। অ্যাপ কোনো টাকা ধরে না, কোনো চার্জ নেয় না।/.test(P0.note), 'the note: the money goes straight to the shop');
  const payNow = () => p.evaluate(async () => (await window.fl.call('svc.getSettings')).pay);
  await p.fill('[data-pn="bkash"]', '০১৭১১২২'); await p.dispatchEvent('[data-pn="bkash"]', 'change'); await sleep(300);
  must(/১১ অঙ্কের মোবাইল নম্বর দিন/.test(await p.textContent('[data-pe="bkash"]')) && (await payNow()).bkash === '', 'a short number: “১১ অঙ্কের মোবাইল নম্বর দিন (০১…)”, not saved');
  await p.fill('[data-pn="bkash"]', '01711-223344'); await p.dispatchEvent('[data-pn="bkash"]', 'change'); await sleep(400);
  await p.fill('[data-pn="nagad"]', '+880 1811 556677'); await p.dispatchEvent('[data-pn="nagad"]', 'change'); await sleep(400);
  const P1 = await payNow();
  must(P1.bkash === '01711223344' && P1.nagad === '01811556677' && P1.bkashType === 'merchant' && P1.nagadType === 'personal', `saved: bKash ${P1.bkash} (${P1.bkashType}), Nagad ${P1.nagad} (${P1.nagadType}) — with a dash or +88 accepted`);
  must(await p.evaluate(() => document.querySelector('[data-pn="bkash"]').value === '01711-223344' && [...document.querySelectorAll('#paySec .sw')].every((x) => x.checked && !x.disabled)), 'shown as 01711-223344 (English digits in Bangla); both switches on once a number is there');
  await p.screenshot({ path: path.join(OUT, 'b116-5-pay.png'), fullPage: true });

  step('where it shows: the sent page picture, the print, the reminder message');
  // (b117: the box shows only on a page with baki — রফিক gets some first)
  await p.evaluate(async () => { const c = window.__fl.S.customers.find((x) => x.name === 'রফিক'); await window.fl.call('svc.adjustDue', { customerId: c.id, amount: 45000, note: 'চাল' }); });
  await openPage('রফিক');
  await p.click('[data-act="sharekhata"]'); await p.waitForSelector('#dlg[open] .kps'); await p.waitForFunction(() => window.__flPayBox, null, { timeout: 8000 }); await sleep(300);
  const B1 = await p.evaluate(async () => { const im = document.querySelector('#kpsPrev img'); const b = await (await fetch(im.src)).blob(); const r = new FileReader(); const u = await new Promise((ok) => { r.onload = () => ok(r.result); r.readAsDataURL(b); }); return { box: window.__flPayBox, h: im.naturalHeight, png: u }; });
  fs.writeFileSync(path.join(OUT, 'b116-6-page.png'), Buffer.from(B1.png.split(',')[1], 'base64'));
  must(JSON.stringify(B1.box.lines) === JSON.stringify(['বিকাশ: 01711-223344 (মার্চেন্ট)', 'নগদ: 01811-556677']) && B1.h > h0.img + 100, `the sent page: a dashed box “বাকি দিতে পাঠান” with ${B1.box.lines.join(' / ')} (the picture ${h0.img}→${B1.h} px tall)`);
  await p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; d.close(); });
  await p.click('[data-act="stmt"]'); await p.click('#kprMonth'); /* (b124: the monthly statement is one tap away) */ await p.waitForSelector('#stPrint'); await sleep(800);
  await p.click('#stPrint'); await p.waitForFunction(() => (window.__printed || []).length, null, { timeout: 8000 });
  const pr = await p.evaluate(() => window.__printed[window.__printed.length - 1]);
  must(/বাকি দিতে পাঠান/.test(pr) && /বিকাশ: 01711-223344 \(মার্চেন্ট\)/.test(pr) && /নগদ: 01811-556677/.test(pr) && /dashed/.test(pr), 'the print (and its PDF): the same dashed box');
  await p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; d.close(); });
  const remindText = async () => { await p.click('[data-act="remind"]'); await p.waitForSelector('#rmsText'); await sleep(300); const v = await p.inputValue('#rmsText'); await p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; d.close(); }); return v; };
  // (রফিক has no baki now: give him some first)
  await toTab('khata'); await openPage('রফিক');
  let msg = await remindText();
  console.log('    ' + JSON.stringify(msg));
  must(/সুবিধামতো দিয়ে দিবেন।\nবিকাশ: 01711-223344 · নগদ: 01811-556677\nধন্যবাদ।/.test(msg), 'the reminder: “বিকাশ: 01711-223344 · নগদ: 01811-556677” on its own line before “ধন্যবাদ”');
  // words kept from before b116 (no {নম্বর}): the line still goes before ধন্যবাদ; a text without it: at the end
  await p.evaluate(async () => { await window.fl.call('svc.saveSettings', { key: 'remind', value: { template: '{নাম} ভাই, বাকি ৳{বাকি}। ধন্যবাদ।' } }); });
  await toTab('khata'); await openPage('রফিক'); msg = await remindText();
  must(msg === 'রফিক ভাই, বাকি ৳৪৫০।\nবিকাশ: 01711-223344 · নগদ: 01811-556677\nধন্যবাদ।', `saved words from before: ${JSON.stringify(msg)}`);
  await p.evaluate(async () => { await window.fl.call('svc.saveSettings', { key: 'remind', value: { template: '{নাম} ভাই, বাকি ৳{বাকি}।\n{নম্বর}\nধন্যবাদ।' } }); await window.fl.call('svc.saveSettings', { key: 'pay', value: { inMsg: 'false', onPage: 'false' } }); });
  await toTab('khata'); await openPage('রফিক'); msg = await remindText();
  must(msg === 'রফিক ভাই, বাকি ৳৪৫০। ধন্যবাদ।', `switch off → nothing added: ${JSON.stringify(msg)}`);
  await p.click('[data-act="sharekhata"]'); await p.waitForSelector('#dlg[open] .kps'); await p.waitForFunction(() => window.__flPageImg, null, { timeout: 8000 }); await sleep(500);
  must(await p.evaluate(() => window.__flPayBox === null), '“পাঠানো পাতায় দেখান” off → no box on the page');
  await p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; d.close(); });
  await p.evaluate(async () => { await window.fl.call('svc.saveSettings', { key: 'pay', value: { inMsg: '', onPage: '' } }); });
  must(!(await p.evaluate(() => /বিকাশ|01711/.test(document.querySelector('#v-counter').innerText))), 'not on Home');

  step('the setup list (a new shop, no customers yet): “আগে অন্য অ্যাপ বা খাতায় হিসাব ছিল?” opens this screen');
  {
    srv.addShop({ phone: '01711000002', password: 'start-1234', name: 'নতুন দোকান', ownerName: 'রহিম', plan: 'standard', days: 900, maxDevices: 9 });
    const { ctx: c2, p: q } = await newPhone();
    await q.goto('file://' + APP); await q.waitForSelector('.lang-card', { timeout: 60000 });
    await q.click('.lang-card[data-pick="bn"]'); await q.click('#langGo');
    await q.evaluate(async () => { const f = window.fl.call; await f('activation.activate', { phone: '01711000002', password: 'start-1234', deviceName: 'T2' }); await f('auth.setupOwner', { name: 'রহিম', pin: '1234', shopName: 'নতুন দোকান' }); await f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'চাল', qty: 1, price: 6500 }], paid: 6500, method: 'cash' }); });
    await q.waitForTimeout(2500); await q.goto('file://' + APP);
    await q.waitForFunction(() => document.querySelector('.pinpad') || document.querySelector('#homeReceive') || /কাউন্টারে কে আছেন/.test(document.body.innerText), null, { timeout: 30000 });
    if (!(await q.$('.pinpad')) && !(await q.$('#homeReceive'))) { await q.getByText('রহিম', { exact: true }).first().click(); await q.waitForSelector('.pinpad'); }
    if (await q.$('.pinpad')) for (const k of ['1', '2', '3', '4', 'ok']) await q.click(`.pinpad [data-k="${k}"]`);
    await q.waitForSelector('#homeReceive', { timeout: 30000 }); if (await q.$('#tourSkip')) await q.click('#tourSkip');
    await q.waitForSelector('#setupGo', { timeout: 10000 }); await q.click('#setupGo'); await q.waitForSelector('#dlg[open] [data-impgo]');
    must(/আগে অন্য অ্যাপ বা খাতায় হিসাব ছিল\?/.test(await q.textContent('#dlg [data-impgo]')), `setup: “${(await q.textContent('#dlg [data-impgo]')).trim()}”`);
    await q.click('#dlg [data-impgo]'); await q.waitForSelector('dialog.imp-dlg[open] [data-way="shots"]');
    ok('→ অন্য জায়গা থেকে আনুন');
    await c2.close();
  }

  step('both languages, light and night, 320 and 360 dp, large text: nothing cut, the footer never over a field');
  const cutCheck = () => p.evaluate(() => {
    const out = [], W = innerWidth;
    for (const root of [document.querySelector('dialog.imp-dlg[open]'), document.querySelector('#paySec')].filter(Boolean)) {
      for (const e of root.querySelectorAll('*')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none' || e.closest('.hidden')) continue;
        if (r.right > W + 1 || r.left < -1) out.push(`${e.className || e.tagName}: ${Math.round(r.left)}–${Math.round(r.right)}`);
        if (e.tagName === 'INPUT' && e.value && e.scrollWidth > e.clientWidth + 1) out.push(`${e.className || e.tagName} input cut: ${e.value}`);
        if (e.children.length === 0 && e.textContent.trim() && (e.scrollWidth > e.clientWidth + 1) && cs.overflow !== 'visible' && e.clientWidth) out.push(`${e.className || e.tagName} clipped: ${e.textContent.trim().slice(0, 30)}`);
      }
      const f = root.querySelector('.imp-foot'), b = root.querySelector('.imp-body');
      if (f && b && f.offsetHeight && f.getBoundingClientRect().top < b.getBoundingClientRect().bottom - 1) out.push('footer over the list');
    }
    return out.slice(0, 6);
  });
  const combos = [];
  for (const lang of ['bn', 'en']) for (const theme of ['light', 'dark']) for (const w of [320, 360]) for (const ts of ['m', 'l']) combos.push([lang, theme, w, ts]);
  let nCombo = 0;
  for (const [lang, theme, w, ts] of combos) {
    await setTS(ts, w, 740, lang, theme);
    await p.evaluate(() => { const d = document.querySelector('dialog.imp-dlg'); if (d) d.__close(true); window.__flImpOpen(); });
    await p.waitForSelector('dialog.imp-dlg [data-way]'); await sleep(150);
    let bad = await cutCheck();
    // the check list, with every kind of row
    await p.evaluate(() => { const I = window.__flImp; I.st.source = 'shots'; I.st.rows = [{ name: 'করিম উদ্দিন', phone: '01711223344', amount: 170500, on: true, choice: 'new' }, { name: 'জয়নাল আবেদীন Mohammad Long Name Store', amount: 249800, unclear: true, on: true, choice: 'new' }, { name: 'রফিক', amount: 22000, on: true, match: { id: 'x', name: 'রফিক' }, choice: 'join' }, { name: 'হাসান মিয়া', amount: -1234500, on: true, choice: 'new' }, { name: 'Babul Bhai', amount: 0, on: false, choice: 'new' }]; I.show('check'); });
    await sleep(150); bad = bad.concat(await cutCheck());
    if (lang === 'bn' && theme === 'light' && w === 320 && ts === 'l') await p.screenshot({ path: path.join(OUT, 'b116-3-check-320-large.png') });
    if (lang === 'en' && theme === 'dark' && w === 360 && ts === 'm') await p.screenshot({ path: path.join(OUT, 'b116-3-check-en-night.png') });
    await p.evaluate(() => { const I = window.__flImp; I.show('shots'); }); await sleep(100); bad = bad.concat(await cutCheck());
    await p.evaluate(() => document.querySelector('dialog.imp-dlg').__close(true));
    await toTab('settings'); await p.click('#v-settings [data-st="shop"]'); await p.waitForSelector('#payOpen'); await p.click('#payOpen'); await p.waitForSelector('#paySec'); await sleep(150);
    bad = bad.concat(await cutCheck());
    if (lang === 'en' && theme === 'dark' && w === 320 && ts === 'l') { await p.evaluate(() => document.querySelector('#paySec').scrollIntoView()); await sleep(200); await p.screenshot({ path: path.join(OUT, 'b116-5-pay-en-night.png') }); }
    if (bad.length) throw new Error(`FAILED: ${lang} ${theme} ${w} ${ts}: ${bad.join(' | ')}`);
    nCombo++;
  }
  must(nCombo === 16, `16 combinations: the choice, the check list, the screenshots screen and the numbers — nothing cut`);
  if (errs.length) throw new Error("FAILED: console errors: " + errs.slice(0, 4).join(" | "));
  console.log("\nb116 PASSED");
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error("page errors:", global.__errs.slice(0, 5)); process.exit(1); });
