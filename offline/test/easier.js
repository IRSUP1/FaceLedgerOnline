#!/usr/bin/env node
/*
 * Easier to understand and use (b062). On a 720x1600 phone (360x800 @2x), in Bangla, day and night, text sizes
 * মাঝারি and বড়:
 *  - the first-run tour only on Home, on the right buttons; a tab, a sheet or back ends it; Help replays it
 *  - Sell search: "chal" → চাল, "tel" → তেল, "dim" → ডিম, "chini" → চিনি, Bangla digits and barcode digits,
 *    typed key by key and through a keyboard's composition (as phone keyboards do), results within ~150 ms
 *  - নাম ছাড়া বাকি: never "NaN" (entries with missing / broken dates), tag or "নাম ছাড়া বাকি", "<when> · <what>",
 *    and two of them can be told apart in খাতা and in the receive picker
 *  - one customer list: আরও › কাস্টমার opens খাতা; only one floating button (+ বিক্রি)
 *  - wording: "কত দিনের বাকি"; Home's "মোট পাওনা ৳X · N জন + Mটি" on one line; product tiles "তী", "ডি"
 *   node test/easier.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-ez-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'মায়ের দোয়া স্টোর', ownerName: 'করিম', plan: 'basic', days: 200, maxDevices: 5 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'inherit', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(path.dirname(APP), 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka',
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  await ctx.addInitScript(() => { try { localStorage.setItem('fl.tourForce', '1'); } catch (e) {} });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|rec_not_supported|play\(\)|NotAllowedError|NotSupportedError/.test(m.text())) errs.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  const home = () => p.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && document.querySelector('#nav .sellfab'); }, null, { timeout: 30000 });
  const toTab = async (x) => { await p.evaluate((tb) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === tb).click(); }, x); await p.waitForTimeout(700); };
  const noNaN = async (where) => { const tx = await p.evaluate(() => document.body.innerText); must(!/NaN|Invalid Date|undefined/.test(tx), `${where}: no "NaN"`); };

  await p.goto('file://' + APP);
  await p.waitForSelector('.lang-card', { timeout: 60000 });
  await p.click('.lang-card[data-pick="bn"]'); await p.click('#langGo');
  await p.evaluate(async () => {
    await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await window.fl.call('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: 'মায়ের দোয়া স্টোর' });
  });
  await home();

  step('the tour: Home only');
  await p.waitForSelector('#tour .tour-card', { timeout: 8000 });
  const T1 = await p.evaluate(() => ({ h: document.querySelector('#tourH').textContent, b: document.querySelector('#tourB').textContent, s: !!document.querySelector('#tourS') }));
  must(T1.h === 'বিক্রি লিখতে এই + বোতাম চাপুন' && T1.b === 'শুধু টাকার অঙ্ক লিখে ক্যাশ বা বাকি চাপলেই হবে।' && !T1.s, `১/৩: "${T1.h}" / "${T1.b}" (one heading, one line)`);
  const near = (sel) => p.evaluate((s) => { const r = document.querySelector('#tourRing').getBoundingClientRect(), t = document.querySelector(s).getBoundingClientRect(); return Math.abs(t.left - r.left) < 16 && Math.abs(t.top - r.top) < 16 && Math.abs(t.width - r.width) < 30; }, sel);
  must(await near('#nav .sellfab .ni'), 'ring on "বিক্রি লিখুন"');
  await p.click('#tourNext'); await p.waitForTimeout(350);
  const T2 = await p.evaluate(() => [document.querySelector('#tourH').textContent, document.querySelector('#tourB').textContent]);
  must(T2[0] === 'কেউ বাকি শোধ করলে এখানে' && T2[1] === 'তার ছবিতে চাপ দিন, টাকার অঙ্ক লিখুন।' && await near('#homeReceive'), `২/৩: "${T2.join('" / "')}", ring on "বাকি আদায়"`);
  await p.click('#tourNext'); await p.waitForTimeout(350);
  const T3 = await p.evaluate(() => [document.querySelector('#tourH').textContent, document.querySelector('#tourB').textContent]);
  must(T3[0] === 'কার কাছে কত পাওনা, সব এখানে' && T3[1] === 'নাম ছাড়া বাকিও এখানে থাকে।' && await near('#nav [data-tab="khata"]'), `৩/৩: "${T3.join('" / "')}", ring on the খাতা tab`);
  await p.screenshot({ path: path.join(OUT, 'ez-tour-3.png') });
  // switching tab ends it — and it never shows on the other screens
  await p.evaluate(() => window.__fl.S && document.querySelector('#nav [data-tab="khata"]') && [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'khata').dispatchEvent(new MouseEvent('click', { bubbles: true })));
  await p.waitForTimeout(500);
  must(await p.evaluate(() => !document.querySelector('#tour') && localStorage.getItem('fl.tourDone') === '1'), 'another tab: the tour ends (and counts as seen)');
  for (const tb of ['khata', 'reports', 'settings', 'counter']) { await toTab(tb); await p.waitForTimeout(900); if (await p.evaluate(() => !!document.querySelector('#tour'))) throw new Error('FAILED: the tour showed on ' + tb); }
  ok('খাতা, হিসাব, আরও and back to Home: no tour');
  // Help › আবার দেখান replays it on Home; a sheet ends it; back ends it
  await toTab('reports');
  await p.evaluate(() => window.__fl.help()); await p.waitForSelector('#helpTour'); await p.click('#helpTour'); await p.waitForSelector('#tour .tour-card', { timeout: 5000 }); await p.waitForTimeout(400);
  must(await p.evaluate(() => !document.querySelector('#v-counter').classList.contains('hidden')) && await near('#nav .sellfab .ni'), 'Help › "আবার দেখান" (from হিসাব) replays it on Home, ring on বিক্রি লিখুন');
  await p.evaluate(() => window.__fl.S && document.querySelector('#nav .sellfab').click()); await p.waitForTimeout(300);
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
  await p.evaluate(() => window.__fl.help()); await p.waitForSelector('#helpTour'); await p.click('#helpTour'); await p.waitForSelector('#tour .tour-card');
  await p.evaluate(() => history.back()); await p.waitForTimeout(400);
  must(await p.evaluate(() => !document.querySelector('#tour')), 'back ends it');

  step('the shop: products, customers, two nameless baki');
  const seed = await p.evaluate(async () => {
    const call = (n, a) => window.fl.call(n, a);
    const P = {};
    for (const [bn, en, price, unit, loose, code] of [['চাল (মিনিকেট)', '', 7800, 'kg', true], ['সয়াবিন তেল ১ লিটার', 'Soybean Oil 1L', 19000, 'pcs', false, '8941100500127'], ['ডিম', '', 1300, 'pcs'], ['চিনি', '', 14000, 'kg', true], ['তীর আটা ২ কেজি', 'Teer Atta 2kg', 13000, 'pcs']]) {
      P[bn] = (await call('svc.saveProduct', { nameBn: bn, nameEn: en || undefined, price, unit, loose: !!loose, barcode: code })).id;
      await call('svc.adjustStock', { productId: P[bn], qty: 40 });
    }
    const C = [];
    for (const [nm, ph] of [['রহিমা বেগম', '01711000002'], ['জামাল উদ্দিন', '01711000004'], ['সুমন মিয়া', '01711000005']]) C.push((await call('svc.createCustomer', { name: nm, phone: ph })).id);
    await call('svc.createSale', { customerId: C[0], items: [{ productId: P['ডিম'], name: 'ডিম', qty: 12, price: 1300 }], paid: 0 });
    await call('svc.createSale', { customerId: C[1], items: [{ productId: P['চিনি'], name: 'চিনি', qty: 2, price: 14000 }], paid: 0 });
    const q1 = await call('svc.createQuickBaki', { items: [{ productId: P['চিনি'], name: 'চিনি', qty: 1, price: 14000 }], paid: 0, tag: '' });
    const q2 = await call('svc.createQuickBaki', { items: [{ productId: P['ডিম'], name: 'ডিম', qty: 6, price: 1300 }], paid: 0, tag: 'লাল গেঞ্জি' });
    return { P, C, q: [q1, q2] };
  });
  // missing / broken dates on the nameless entries (as from an old backup)
  await p.evaluate(() => {
    const real = window.fl.call.bind(window.fl);
    window.fl.call = async (n, a) => {
      const r = await real(n, a);
      if (n === 'svc.listCustomers' && Array.isArray(r)) { let k = 0; for (const c of r) if (c.quick) c.created_at = k++ === 0 ? null : 'abc'; }
      if (n === 'svc.quickInfo' && r) { let k = 0; for (const id of Object.keys(r)) if (k++ === 0) r[id].at = 0; }
      return r;
    };
  });

  step('খাতা: the one customer list');
  await toTab('khata'); await p.waitForTimeout(400);
  await noNaN('খাতা');
  const K = await p.evaluate(() => ({
    chips: [...document.querySelectorAll('.kh-sort .kchip')].map((c) => c.textContent + (c.classList.contains('on') ? '*' : '')),
    rows: [...document.querySelectorAll('#khList .kh-row')].map((r) => ({ n: r.querySelector('.kh-m b').textContent, s: r.querySelector('.kh-m small').textContent, d: r.querySelector('.kh-r').textContent, call: !!r.querySelector('.kh-call'), av: r.querySelector('.av').textContent.trim() })),
    q: [...document.querySelectorAll('.kq-row')].map((r) => ({ t: r.querySelector('.kq-m b').textContent, s: r.querySelector('.kq-m small').textContent, a: r.querySelector('.kq-amt').textContent, dashed: getComputedStyle(r.querySelector('.av')).borderTopStyle })),
    qBorder: getComputedStyle(document.querySelector('#khQuick')).borderTopStyle,
    aging: document.querySelector('.kh-aging h3').textContent, newCard: (document.querySelector('#khNew') || {}).innerText || '', legend: (document.querySelector('.kh-legend') || {}).textContent || '' }));
  must(/^বাকি আছে\* · অনেক দিন বাকি · সবাই \([০-৯]+\)$/.test(K.chips.join(' · ')), 'chips: ' + K.chips.join(' · '));
  must(K.rows.length === 2 && K.rows.every((r) => r.call && [...r.av].length <= 3) && /^টাকা দিয়েছে: /.test(K.rows[0].s), 'rows: ' + K.rows.map((r) => `[${r.av}] ${r.n} · ${r.s} · ${r.d}`).join(' | '));
  must(K.q.length === 2 && K.q[0].t !== K.q[1].t && K.q.every((x) => x.dashed === 'dashed') && K.qBorder === 'dashed', 'two nameless rows, told apart: ' + K.q.map((x) => `"${x.t}" · ${x.s || '(no date)'} · ${x.a}`).join(' | '));
  must(K.q.some((x) => x.t === 'নাম ছাড়া বাকি' && /চিনি ১ কেজি/.test(x.s)) && K.q.some((x) => x.t === 'লাল গেঞ্জি' && /ডিম ৬/.test(x.s)), 'title = the tag, or "নাম ছাড়া বাকি"; the second line says what (চিনি ১ কেজি / ডিম ৬)');
  must(K.aging === 'কত দিনের বাকি' && /নতুন কাস্টমার/.test(K.newCard) && /সবুজ ক্যামেরা চিহ্ন = মুখ চেনা আছে/.test(K.legend), '"কত দিনের বাকি", the "+ নতুন কাস্টমার" button, the legend line');
  await p.click('.kh-sort [data-ksort="all"]'); await p.waitForTimeout(200);
  const all = await p.evaluate(() => [...document.querySelectorAll('#khList .kh-row')].map((r) => r.querySelector('.kh-m b').textContent + ':' + r.querySelector('.kh-r').textContent.trim()));
  must(all.length === 3 && all.some((x) => /সুমন মিয়া:বাকি নেই/.test(x)), 'সবাই: everyone, "বাকি নেই" in green: ' + all.join(', '));
  await p.click('#hdrMenuBtn'); await p.waitForSelector('#hmWrap .hm-row'); // (b065: the অপশন sheet)
  const km = await p.evaluate(() => [...document.querySelectorAll('#hdrMenuList button')].map((x) => x.textContent.trim()));
  await p.click('#hmClose');
  must(km.join(' | ') === 'আজ এসেছেন | কমপক্ষে বাকি | যাদের বাকি সবাইকে মেসেজ | বাকির তালিকা ডাউনলোড', '⋮: ' + km.join(' | '));
  await p.click('.kh-sort [data-ksort="due"]');
  await p.screenshot({ path: path.join(OUT, 'ez-khata.png'), fullPage: false });
  await p.click('.kq-row >> nth=0'); await p.waitForSelector('#dlg[open] .cs');
  const QS = await p.evaluate(() => ({ btns: [...document.querySelectorAll('#dlg .cs button')].map((b) => b.innerText.trim()), due: document.querySelector('#dlg .cs-due').innerText.replace(/\s+/g, ' ') }));
  await noNaN('the nameless baki sheet');
  must(/^✓ পুরো ৳[০-৯,]+ পেলাম$/.test(QS.btns.find((b) => /পুরো/.test(b)) || '') && QS.btns.includes('কিছু টাকা পেলাম…') && QS.btns.some((b) => /নাম যোগ/.test(b)) && /বাকি আছে ৳/.test(QS.due), 'b073: the আদায় sheet: ' + QS.btns.join(' · '));
  await p.evaluate(() => document.querySelector('#dlg').close());

  step('আরও › কাস্টমার opens খাতা; one floating button');
  await toTab('settings');
  must(!(await p.$('[data-st="customers"]')), 'b064: no কাস্টমার row in আরও (খাতা is the one list)');
  await toTab('khata'); // (b065: the note in আরও is information only, not a button)
  must(await p.evaluate(() => !document.querySelector('#v-khata').classList.contains('hidden')), 'খাতা holds the customer list');
  for (const tb of ['counter', 'khata', 'reports', 'settings']) {
    await toTab(tb);
    const fabs = await p.evaluate(() => [...document.querySelectorAll('button')].filter((b) => { if (!b.getClientRects().length) return false; let e = b; while (e && e !== document.body) { if (getComputedStyle(e).position === 'fixed' && !e.matches('#nav, header, .topbar, #toasts')) return !b.closest('#nav, header, .topbar, #toasts'); e = e.parentElement; } return false; }).map((b) => b.id || b.className));
    if (fabs.length) throw new Error(`FAILED: a floating button on ${tb}: ${fabs.join(', ')}`);
  }
  must(await p.evaluate(() => document.querySelectorAll('#nav .sellfab').length === 1 && !document.querySelector('#addCust')), 'the only floating button is + বিক্রি');

  step('কে বাকি শোধ করছেন?');
  await toTab('counter');
  const sub = await p.evaluate(() => { const e = document.querySelector('#hbOwe'); return { t: e.textContent, one: e.scrollWidth <= e.clientWidth + 1 && e.getClientRects().length === 1 }; });
  must(/^মোট পাওনা ৳[০-৯,]+ · ২ জন \+ ২টি$/.test(sub.t) && sub.one, `Home: "${sub.t}" on one line`);
  await p.click('#homeReceive'); await p.waitForSelector('.who-wrap .who-card');
  await noNaN('the receive picker');
  const R = await p.evaluate(() => ({ heads: [...document.querySelectorAll('.who-h')].map((h) => h.textContent),
    named: [...document.querySelectorAll('.who-grid')][0] ? [...[...document.querySelectorAll('.who-grid')][0].querySelectorAll('.who-card')].map((c) => c.querySelector('.who-nm').textContent + ':' + c.querySelector('.who-due').textContent) : [],
    quick: [...document.querySelectorAll('.who-card.qk')].map((c) => ({ t: c.innerText.replace(/\s+/g, ' ').trim(), clipped: [...c.children].some((x) => x.scrollHeight > x.clientHeight + 2 && getComputedStyle(x).webkitLineClamp === 'none') || c.getBoundingClientRect().height < c.scrollHeight - 1 })),
    cols: new Set([...document.querySelectorAll('.who-card.qk')].map((c) => Math.round(c.getBoundingClientRect().left))).size, back: !!document.querySelector('#whoBack'), search: !!document.querySelector('#whoQ') }));
  must(R.heads.join(' | ') === 'যাদের বাকি আছে | নাম ছাড়া বাকি' && R.search && R.back, 'search on top, "যাদের বাকি আছে", "নাম ছাড়া বাকি", "‹ ফিরে যান"');
  must(R.named.length === 2 && /জামাল/.test(R.named[0]) && /রহিমা/.test(R.named[1]), 'people by amount: ' + R.named.join(', '));
  must(R.quick.length === 2 && R.quick[0].t !== R.quick[1].t && R.quick.every((x) => !x.clipped) && R.cols === 2, 'two nameless cards, whole and different: ' + R.quick.map((x) => `"${x.t}"`).join(' | '));
  await p.waitForTimeout(400); must(await p.evaluate(() => { const b = document.querySelector('#whoBack').getBoundingClientRect(); return b.height > 0 && b.bottom <= innerHeight + 1; }), '"‹ ফিরে যান" on screen at the bottom');
  await p.screenshot({ path: path.join(OUT, 'ez-receive.png') });
  await p.click('.who-card.qk >> nth=0'); await p.waitForSelector('#dlg[open] input[name="amount"]');
  must((await p.inputValue('#dlg input[name="amount"]')) === '' && /^পুরো ৳/.test(await p.textContent('#dlg .p2-quick button')), 'a card → the amount, empty (b067), with "পুরো ৳…" one tap away');
  await p.evaluate(() => document.querySelector('#dlg').close());

  step('Sell search: Banglish, Bangla digits, barcode digits — typed, and composed');
  await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open] .sell2'); await p.waitForTimeout(400);
  if (await p.evaluate(() => document.querySelector('#dlg form').classList.contains('amt-mode'))) await p.click('[data-smode="items"]');
  await p.waitForSelector('.sell2 .qp');
  const tiles = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.sell2 .qp')].map((q) => [q.querySelector('.qp-nm').textContent, q.querySelector('.qp-img').textContent])));
  must(tiles['তীর আটা ২ কেজি'] === 'তী' && tiles['ডিম'] === 'ডি' && tiles['চিনি'] === 'চি', `product tiles: তীর → "${tiles['তীর আটা ২ কেজি']}", ডিম → "${tiles['ডিম']}", চিনি → "${tiles['চিনি']}"`);
  await p.click('.sell2 .qp'); await p.waitForTimeout(150); // the bill has an item: the chips row
  const cdp = await ctx.newCDPSession(p);
  const tryQ = async (q, want, how) => {
    await p.evaluate(() => { const i = document.querySelector('#scan'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); });
    await p.focus('#scan');
    const t0 = Date.now();
    if (how === 'compose') { for (let k = 1; k <= q.length; k++) await cdp.send('Input.imeSetComposition', { text: q.slice(0, k), selectionStart: k, selectionEnd: k }); }
    else await p.keyboard.type(q, { delay: 20 });
    await p.waitForFunction((w) => [...document.querySelectorAll('.sell2 .rs .rs-nm')].some((x) => x.textContent.includes(w)), want, { timeout: 2000 });
    const ms = Date.now() - t0 - (how === 'compose' ? 0 : q.length * 20);
    const rows = await p.evaluate(() => ({ n: document.querySelectorAll('.sell2 .rs').length, chips: !!document.querySelector('.sell2 .qc-row'), last: [...document.querySelectorAll('.sell2 .pick-area > *')].pop().textContent.trim() }));
    if (how === 'compose') await cdp.send('Input.insertText', { text: q });
    return { ms, ...rows };
  };
  for (const [q, want, how] of [['chal', 'চাল', 'type'], ['tel', 'তেল', 'type'], ['dim', 'ডিম', 'type'], ['chini', 'চিনি', 'type'], ['chal', 'চাল', 'compose'], ['১', 'তেল', 'type'], ['0127', 'তেল', 'type']]) {
    const r = await tryQ(q, want, how);
    must(r.n >= 1 && r.n <= 5 && !r.chips && r.last === `+ “${q}” নামে নতুন পণ্য যোগ করুন`, `"${q}" (${how === 'compose' ? 'composed, as a phone keyboard does' : 'typed'}) → ${want} in the results list, the chips replaced (${Math.max(0, r.ms)} ms)`);
  }
  await p.screenshot({ path: path.join(OUT, 'ez-search.png') });
  await p.evaluate(() => document.querySelector('#dlg').close());

  // ---------- day and night, মাঝারি and বড় ----------
  for (const scheme of ['light', 'dark']) for (const size of ['m', 'l']) {
    const tag = `${scheme === 'light' ? 'day' : 'night'}-${size}`;
    step(tag);
    await p.evaluate(async ([sz, th]) => { await window.fl.call('local.set', { textSize: sz, theme: th }); }, [size, scheme === 'dark' ? 'dark' : 'light']);
    await toTab('counter'); await home(); await p.waitForTimeout(400);
    const one = await p.evaluate(() => { const e = document.querySelector('#hbOwe'); return e.scrollWidth <= e.clientWidth + 1; });
    if (!one) throw new Error(`FAILED: ${tag}: the Home subtitle does not fit on one line`);
    await p.evaluate(() => window.__fl.help()); await p.waitForSelector('#helpTour'); await p.click('#helpTour'); await p.waitForSelector('#tour .tour-card'); await p.waitForTimeout(450);
    for (const [k, sel] of [[1, '#nav .sellfab .ni'], [2, '#homeReceive'], [3, '#nav [data-tab="khata"]']]) {
      if (!(await near(sel))) throw new Error(`FAILED: ${tag}: step ${k} not on ${sel}`);
      const inView = await p.evaluate(() => { const c = document.querySelector('#tourCard').getBoundingClientRect(); return c.top >= 0 && c.bottom <= innerHeight + 1 && c.left >= 0 && c.right <= innerWidth + 1; });
      if (!inView) throw new Error(`FAILED: ${tag}: step ${k} card off screen`);
      await p.screenshot({ path: path.join(OUT, `ez-${tag}-tour${k}.png`) });
      await p.click('#tourNext'); await p.waitForTimeout(350);
    }
    await toTab('khata'); await noNaN(`${tag} খাতা`); await p.screenshot({ path: path.join(OUT, `ez-${tag}-khata.png`) });
    await toTab('counter'); await p.click('#homeReceive'); await p.waitForSelector('.who-card.qk'); await noNaN(`${tag} receive`);
    const clip = await p.evaluate(() => [...document.querySelectorAll('.who-card.qk')].some((c) => c.getBoundingClientRect().height < c.scrollHeight - 1));
    if (clip) throw new Error(`FAILED: ${tag}: a nameless card is clipped`);
    await p.waitForTimeout(400); if (!(await p.evaluate(() => { const b = document.querySelector('#whoBack').getBoundingClientRect(); return b.height > 0 && b.bottom <= innerHeight + 1; }))) throw new Error(`FAILED: ${tag}: ‹ ফিরে যান off screen`);
    await p.screenshot({ path: path.join(OUT, `ez-${tag}-receive.png`) });
    await p.click('#whoBack'); await p.waitForTimeout(200);
    ok(`${tag}: tour on Home's buttons, one-line subtitle, no NaN, nameless cards whole`);
  }
  must(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''));
  await browser.close(); srv.close && srv.close();
  console.log('\neasier: all passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
