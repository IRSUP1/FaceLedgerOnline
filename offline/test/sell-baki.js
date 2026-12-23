#!/usr/bin/env node
/*
 * The Sell sheet's পণ্য mode and the baki step (b061). On a 720x1600 phone (360x800 @2x), in Bangla, day and
 * night, text sizes মাঝারি and বড়:
 *  - one vertical flow: nothing overlaps the search box; the 3×2 picks are whole (name + price visible)
 *  - "chal" finds "চাল (মিনিকেট)" within ~150 ms; results replace the picks; the last row adds a new product
 *  - 4 items: the picks fold into one chip row; every bill row reachable, at least 3 visible above the dock
 *  - the dock is the same in টাকা and পণ্য: মোট, green ক্যাশ / red বাকি, পরে করব and the round × under them
 *  - cash sale = 1 tap after the items; baki sale = 2 taps (বাকি → a photo); নাম ছাড়া বাকি with a tag; a new
 *    customer typed right there; ‹ ফিরে যান saves nothing
 *  - only one "whose baki" screen anywhere (Sell, টাকা, the khata's নাম ছাড়া বাকি)
 *   node test/sell-baki.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-sb-'));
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
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka',
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|rec_not_supported|play\(\)|NotAllowedError|NotSupportedError/.test(m.text())) errs.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  const home = () => p.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && document.querySelector('#nav .sellfab'); }, null, { timeout: 30000 });
  await p.goto('file://' + APP);
  await p.waitForSelector('.lang-card, #obNew', { timeout: 60000 });
  await p.evaluate(async () => {
    await window.fl.call('local.set', { lang: 'bn', langChosen: true });
    await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await window.fl.call('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: 'মায়ের দোয়া স্টোর' });
  });
  await home();
  await p.evaluate(async () => { try { await window.fl.call('local.set', { confirmAfterSave: false }); window.__fl.S.app.local.confirmAfterSave = false; } catch (e) { /* older build */ } }); // (b069: this test checks the toast; test/b069-p2.js covers the card)
  const seed = await p.evaluate(async () => {
    const call = (n, a) => window.fl.call(n, a);
    const P = {};
    for (const [bn, en, price, unit, loose] of [['চাল (মিনিকেট)', '', 7800, 'kg', true], ['সয়াবিন তেল ১ লিটার', 'Soybean Oil 1L', 19000, 'pcs'], ['ডিম', 'Egg', 1300, 'pcs'], ['মসুর ডাল', 'Lentils', 11000, 'kg', true],
      ['লাক্স সাবান ১০০ গ্রাম (বড় প্যাক)', 'Lux Soap 100g', 6500, 'pcs'], ['আলু', 'Potato', 4000, 'kg', true], ['পেঁয়াজ', 'Onion', 9000, 'kg', true], ['চিনি', 'Sugar', 14000, 'kg', true]]) {
      P[bn] = (await call('svc.saveProduct', { nameBn: bn, nameEn: en || undefined, price, unit, loose: !!loose })).id;
    }
    const C = [];
    for (const [nm, ph] of [['রহিমা বেগম', '01711000002'], ['ক্ষিতিশ দাস', '01711000003'], ['জামাল উদ্দিন', '01711000004'], ['সুমন মিয়া', '01711000005']]) C.push((await call('svc.createCustomer', { name: nm, phone: ph })).id);
    return { P, C };
  });
  await p.evaluate(() => { try { localStorage.setItem('fl.sellMode', 'items'); } catch (e) {} });

  const openSell = async () => {
    await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
    await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open] .sell2'); await p.waitForTimeout(450);
    if (await p.evaluate(() => document.querySelector('#dlg form').classList.contains('amt-mode'))) { await p.click('[data-smode="items"]'); await p.waitForTimeout(200); }
    await p.waitForSelector('.sell2 .qp-grid .qp', { timeout: 5000 });
  };
  // the sections of the body never overlap one another
  const flow = () => p.evaluate(() => {
    const els = ['.sheet-head', '.sell-modes', '.sell-stick', '#pickArea', '#cartWrap'].map((s) => document.querySelector('#dlg ' + s)).filter((e) => e && e.getClientRects().length && e.getBoundingClientRect().height > 0);
    const bad = [];
    for (let i = 1; i < els.length; i++) { const a = els[i - 1].getBoundingClientRect(), b = els[i].getBoundingClientRect(); if (b.top < a.bottom - 1) bad.push(`${els[i].id || els[i].className} over ${els[i - 1].id || els[i - 1].className}`); }
    return bad;
  });
  const tilesOk = () => p.evaluate(() => {
    const tiles = [...document.querySelectorAll('.sell2 .qp')];
    const h = new Set(tiles.map((x) => Math.round(x.getBoundingClientRect().height)));
    const clipped = tiles.filter((x) => { const r = x.getBoundingClientRect(), nm = x.querySelector('.qp-nm').getBoundingClientRect(), pr = x.querySelector('.qp-pr').getBoundingClientRect(); return pr.bottom > r.bottom + 0.5 || nm.bottom > pr.top + 0.5 || pr.width < 10; }).map((x) => x.textContent.trim());
    const rows = new Set(tiles.map((x) => Math.round(x.getBoundingClientRect().top))).size;
    const sbox = document.querySelector('.sell2 .sell-top').getBoundingClientRect(), grid = document.querySelector('.sell2 .qp-grid').getBoundingClientRect();
    return { n: tiles.length, heights: [...h], clipped, rows, gap: Math.round(grid.top - sbox.bottom), lab: (document.querySelector('.sell2 .qp-lab') || {}).textContent || '' };
  });
  const dockCheck = () => p.evaluate(() => {
    const d = document.querySelector('#dlg .sell-dock').getBoundingClientRect(), go = document.querySelector('#dlg .d2-go').getBoundingClientRect(), x = document.querySelector('#dlg .sh-x').getBoundingClientRect();
    const cash = document.querySelector('#sellCash'), baki = document.querySelector('#sellBaki');
    return { total: document.querySelector('#dlg .d2-total').innerText.replace(/\s+/g, ' ').trim(), cash: cash.innerText.replace(/\s+/g, ' ').trim(), baki: baki.innerText.replace(/\s+/g, ' ').trim(),
      cashBg: getComputedStyle(cash).backgroundColor, bakiBg: getComputedStyle(baki).backgroundColor, disabled: [cash.classList.contains('off'), baki.classList.contains('off')],
      xCentred: Math.abs((x.left + x.right) / 2 - (go.left + go.right) / 2) < 3, xUnder: (x.top + x.bottom) / 2 - 27 >= go.bottom - 1 && (x.top + x.bottom) / 2 + 27 <= d.bottom + 1, band: Math.round((x.top + x.bottom) / 2 - 27 - go.bottom),
      hold: (() => { const h = document.querySelector('#holdBill'); return h && h.getClientRects().length ? h.textContent.trim() : ''; })() };
  });

  step('পণ্য mode, empty bill: one vertical flow');
  await openSell();
  let T = await tilesOk();
  must(!(await flow()).length && T.gap >= 6, `nothing overlaps: head → tabs → search → picks (${T.gap}px under the search box)`);
  must(T.lab === 'বেশি বিক্রি হয় · চাপলেই যোগ হবে' && T.n === 6 && T.rows === 2 && T.heights.length === 1 && !T.clipped.length, `"${T.lab}", 6 tiles in a 3×2 grid, all ${T.heights[0]}px, names and prices whole`);
  must(await p.evaluate(() => /৳[০-৯,]+\/কেজি/.test(document.querySelector('.sell2 .qp-grid').textContent)), 'loose items show "৳৭৮/কেজি"');
  const tx = await p.evaluate(() => document.querySelector('#dlg').innerText);
  must(!/পণ্যে চাপ দিলেই/.test(tx) && !/ক্যাশ না বাকি এখানে/.test(tx), 'no yellow tip, no "↑ ক্যাশ না বাকি এখানে বেছে নিন"');
  const tabs = await p.evaluate(() => [...document.querySelectorAll('.sell-modes button')].map((b) => { const cs = getComputedStyle(b); return { on: b.classList.contains('on'), bg: cs.backgroundColor, fg: cs.color, bw: cs.borderTopWidth, ol: cs.outlineStyle, sh: cs.boxShadow, svg: !!b.querySelector('svg') }; }));
  const tOn = tabs.find((x) => x.on), tOff = tabs.find((x) => !x.on);
  must(tOn.bg === 'rgb(30, 58, 95)' && tOff.bg === 'rgb(238, 241, 245)' && tOff.bw === '0px' && tOff.sh === 'none' && tabs.every((x) => x.svg), 'tabs: পণ্য navy + white; টাকা plain #EEF1F5, no outline; line icons');
  let D = await dockCheck();
  must(/^মোট ৳০$/.test(D.total) && D.cash === 'ক্যাশ পুরো টাকা পেলাম' && D.baki === 'বাকি পরে দেবে' && D.disabled.every(Boolean), `dock: "${D.total}" · "${D.cash}" (green) | "${D.baki}" (red), both faded at ৳০`);
  must(D.hold === 'পরে করব (বিলটা রেখে দিন)', 'b064: × in the header, "পরে করব (বিলটা রেখে দিন)" full width at the bottom');
  await p.screenshot({ path: path.join(OUT, 'sb-empty.png') });

  step('search: "chal" finds চাল (মিনিকেট)');
  const ms = await p.evaluate(() => new Promise((res) => {
    const i = document.querySelector('#scan'); const t0 = performance.now();
    i.focus(); i.value = 'chal'; i.dispatchEvent(new Event('input', { bubbles: true }));
    const chk = () => { const r = document.querySelector('.sell2 .pick-area.results .rs'); if (r) res(Math.round(performance.now() - t0)); else if (performance.now() - t0 > 2000) res(-1); else requestAnimationFrame(chk); };
    chk();
  }));
  const R = await p.evaluate(() => ({ rows: [...document.querySelectorAll('.sell2 .rs')].map((r) => r.querySelector('.rs-nm').textContent + ' | ' + r.querySelector('.rs-alt').textContent + ' | ' + r.querySelector('.rs-pr').textContent.trim()),
    last: [...document.querySelectorAll('.sell2 .pick-area > *')].pop().textContent.trim(), hint: !document.querySelector('#scanHint').classList.contains('hidden') ? document.querySelector('#scanHint').textContent : '',
    grid: !!document.querySelector('.sell2 .qp-grid'), plus: [...document.querySelectorAll('.sell2 .rs .rs-add')].every((b) => getComputedStyle(b).borderRadius === '50%') }));
  must(ms >= 0 && ms <= 150 && R.rows.length >= 1 && R.rows.length <= 5 && /^চাল \(মিনিকেট\)/.test(R.rows[0]), `results in ${ms} ms: ${R.rows.join(' / ')}`);
  must(!R.grid && R.last === '+ “chal” নামে নতুন পণ্য যোগ করুন' && R.hint === 'বাংলা, ইংরেজি বা Banglish — যেভাবেই লিখুন' && R.plus, `the picks are replaced; last row "${R.last}"; hint under the box; round + buttons`);
  await p.screenshot({ path: path.join(OUT, 'sb-search.png') });
  await p.click('.sell2 .rs .rs-add'); await p.waitForTimeout(250);
  must(await p.evaluate(() => document.querySelector('#scan').value === 'chal' && window.__flSell.cart().length === 1), '+ adds 1 and keeps the text for more taps');
  await p.click('#scanClear'); await p.waitForTimeout(200);
  must(await p.evaluate(() => document.querySelector('#scan').value === '' && !!document.querySelector('.sell2 .qc-row')), '✕ clears; the picks come back as one chip row (the bill has an item)');

  step('4 items: chips, the bill, the amber row, the loose switch inside its row');
  for (const nm of ['ডিম', 'সয়াবিন তেল ১ লিটার', 'লাক্স সাবান ১০০ গ্রাম (বড় প্যাক)']) { await p.evaluate((n) => [...document.querySelectorAll('.sell2 .qc')].find((c) => c.textContent.includes(n.slice(0, 6))).click(), nm); await p.waitForTimeout(120); }
  const B = await p.evaluate(() => ({ n: window.__flSell.cart().length, head: document.querySelector('#billN').textContent, billH: document.querySelector('#billH').innerText.replace(/\s+/g, ' ').trim(),
    hl: [...document.querySelectorAll('.sell2 .ci')].map((x) => x.className + ':' + x.querySelector('.ci-nm').textContent).join(' / '), chipRows: new Set([...document.querySelectorAll('.sell2 .qc')].map((c) => Math.round(c.getBoundingClientRect().top))).size,
    loose: (() => { const r = [...document.querySelectorAll('.sell2 .ci')].find((x) => /চাল/.test(x.textContent)); const lm = r && r.querySelector('.lmode'); return lm ? [...lm.querySelectorAll('button')].map((b) => b.textContent.trim()).join(' | ') : ''; })(),
    each: [...document.querySelectorAll('.sell2 .ci .ci-each')].map((x) => x.textContent.trim()).join(' · ') }));
  must(B.n === 4 && B.head === '৪টি পণ্য' && B.billH === 'বিল ৪টি পণ্য' && B.chipRows === 1, `"বিল · ${B.head}" (the count is live, in the heading of the bill), the picks in ONE chip row`);
  must(/hl:লাক্স/.test(B.hl), 'the last-added row is lit amber: ' + B.hl);
  must(B.loose === 'কেজি | ৳ টাকায়' && /^৳৭৮ \/ কেজি · ৳১৩ প্রতিটি/.test(B.each), `the loose switch "${B.loose}" inside চাল's own row; under the names: ${B.each}`);
  must(!(await flow()).length, 'still nothing overlaps');
  // every row reachable; at least 3 visible above the dock
  const vis = await p.evaluate(async () => {
    const body = document.querySelector('#dlg .sell-body'), dock = document.querySelector('#dlg .sell-dock');
    const rows = [...document.querySelectorAll('.sell2 .ci')];
    const reach = [];
    for (const r of rows) { r.scrollIntoView({ block: 'nearest' }); await new Promise((z) => setTimeout(z, 60)); const rr = r.getBoundingClientRect(); reach.push(rr.bottom <= dock.getBoundingClientRect().top + 1 && rr.top >= body.getBoundingClientRect().top - 1); }
    rows[rows.length - 1].scrollIntoView({ block: 'nearest' }); await new Promise((z) => setTimeout(z, 60));
    const dt = dock.getBoundingClientRect().top, bt = body.getBoundingClientRect().top;
    const shown = rows.filter((r) => { const rr = r.getBoundingClientRect(); return rr.top >= bt - 1 && rr.bottom <= dt + 1; }).length;
    body.scrollTop = 1e6; await new Promise((z) => setTimeout(z, 60));
    const lastEl = [...document.querySelectorAll('.sell2 .cart-wrap > :not(.hidden)')].filter((e) => e.getClientRects().length).pop();
    return { reach, shown, lastFree: lastEl.getBoundingClientRect().bottom <= dock.getBoundingClientRect().top + 1 };
  });
  must(vis.reach.every(Boolean) && vis.shown >= 3 && vis.lastFree, `all 4 rows reachable, ${vis.shown} visible at once, nothing behind the dock`);
  await p.screenshot({ path: path.join(OUT, 'sb-4items.png') });
  // + ছাড়
  const links = await p.evaluate(() => [...document.querySelectorAll('.sell2 .blink')].map((b) => b.textContent));
  must(links[0] === '+ ছাড়' && links[1] === '+ কত টাকা দিলেন?', 'links under the bill: ' + links.join(' · '));
  must(await p.evaluate(() => !document.querySelector('[data-xpbox="disc"]').getClientRects().length && !document.querySelector('[data-xpbox="paid"]').getClientRects().length), 'both collapsed by default');
  await p.click('[data-xp="disc"]'); await p.fill('#dlg input[name="discount"]', '২০'); await p.click('[data-xpbox="disc"] .xp-ok'); await p.waitForTimeout(150);
  must((await p.textContent('[data-xp="disc"]')) === 'ছাড় ৳২০ ✎', 'set: "ছাড় ৳২০ ✎"');

  step('ক্যাশ: ONE tap');
  const before = await p.evaluate(() => window.fl.call('svc.homeToday', { from: new Date().setHours(0, 0, 0, 0), to: Date.now() + 1 }));
  await p.click('#sellCash');
  await p.waitForFunction(() => [...document.querySelectorAll('.toast.undo, .feel-ov.sale')].some((x) => /বিক্রি হলো/.test(x.textContent) && /ক্যাশ/.test(x.textContent) && /ফেরত নিন/.test(x.textContent)), null, { timeout: 5000 });
  const after = await p.evaluate(() => window.fl.call('svc.homeToday', { from: new Date().setHours(0, 0, 0, 0), to: Date.now() + 1 }));
  must(after.totals.cashFromSales - before.totals.cashFromSales > 0 && await p.evaluate(() => window.__flSell.cart().length === 0 && document.querySelector('#dlg').open), 'saved as a cash sale (টুং + ফেরত নিন); the bill clears, the sheet stays for the next one');

  step('বাকি: TWO taps — বাকি, then a photo');
  await p.click('.sell2 .qp >> nth=1'); await p.waitForTimeout(150);
  await p.click('#sellBaki'); await p.waitForSelector('.who-wrap .who-card');
  const W = await p.evaluate(() => ({ h: document.querySelector('#whoH').textContent, sub: document.querySelector('.who-ht small').textContent, amt: document.querySelector('.who-amt').textContent, amtCol: getComputedStyle(document.querySelector('.who-amt')).color,
    ph: document.querySelector('#whoQ').placeholder, lab: document.querySelector('.who-h').textContent, cols: new Set([...document.querySelectorAll('.who-grid .who-card')].slice(0, 6).map((c) => Math.round(c.getBoundingClientRect().left))).size,
    dues: [...document.querySelectorAll('.who-card .who-due')].map((x) => x.textContent), tag: (document.querySelector('#whoTag') || {}).placeholder, go: (document.querySelector('#whoQuick') || {}).textContent, cap: (document.querySelector('.wq-cap') || {}).textContent,
    links: [...document.querySelectorAll('.who-foot .who-link')].map((b) => b.textContent), second: !!document.querySelector('.qb-quick, .qb-head') }));
  must(W.h === 'কার বাকি?' && W.sub === 'ছবিতে চাপ দিলেই বাকি লেখা হবে' && /^৳/.test(W.amt), `"${W.h}" — ${W.sub}, ${W.amt} on the right in red`);
  must(W.ph === 'খাতা নম্বর, নাম বা ফোন' && W.lab === 'এইমাত্র ক্যামেরায় চেনা · যারা বেশি আসেন' && W.cols === 3 && W.dues.includes('বাকি নেই'), `search "${W.ph}", "${W.lab}", 3 columns, "বাকি নেই" in green`);
  must(W.tag === 'যেমন: লাল গেঞ্জি' && W.go === 'লিখুন' && W.cap === 'ভয়েস, এলাকা, ট্যাগ — সবই ঐচ্ছিক। ক্যামেরা থাকলে ছবিও রাখা হবে।' && W.links.join(' | ') === '+ নতুন কাস্টমার | ‹ ফিরে যান' && !W.second, 'the নাম ছাড়া বাকি card (tag + লিখুন), "+ নতুন কাস্টমার" and "‹ ফিরে যান"; no second sheet');
  await p.screenshot({ path: path.join(OUT, 'sb-who.png') });
  await p.click(`.who-card[data-wid="${seed.C[1]}"]`);
  await p.waitForFunction(() => [...document.querySelectorAll('.toast.undo, .feel-ov.sale')].some((x) => /বাকি · ক্ষিতিশ দাস/.test(x.textContent)), null, { timeout: 5000 });
  must(await p.evaluate(async (id) => (await window.fl.call('svc.listCustomers')).find((c) => c.id === id).due > 0, seed.C[1]) && await p.evaluate(() => !document.querySelector('.who-wrap')), 'tap the photo → saved on ক্ষিতিশ দাস\'s khata at once (ফেরত নিন), no second sheet');

  step('নাম ছাড়া বাকি with a tag; a new customer; ‹ ফিরে যান');
  await p.click('.sell2 .qp >> nth=2'); await p.click('#sellBaki'); await p.waitForSelector('#whoTag');
  await p.fill('#whoTag', 'লাল গেঞ্জি'); await p.click('#whoQuick');
  await p.waitForFunction(() => [...document.querySelectorAll('.toast.undo, .feel-ov.sale')].some((x) => /লাল গেঞ্জি/.test(x.textContent)), null, { timeout: 5000 });
  must(await p.evaluate(async () => (await window.fl.call('svc.listCustomers')).some((c) => c.quick && c.notes === 'লাল গেঞ্জি' && c.due > 0)), 'saved as নাম ছাড়া বাকি, tagged "লাল গেঞ্জি"');
  await p.click('.sell2 .qp >> nth=3'); await p.click('#sellBaki'); await p.waitForSelector('#whoNew');
  await p.click('#whoNew'); await p.fill('#whoNewName', 'হাবিব'); await p.click('#whoNewOk');
  await p.waitForFunction(() => [...document.querySelectorAll('.toast.undo, .feel-ov.sale')].some((x) => /বাকি · হাবিব/.test(x.textContent)), null, { timeout: 5000 });
  ok('"+ নতুন কাস্টমার": typed right there, then the baki is saved on হাবিব');
  await p.click('.sell2 .qp >> nth=4'); const n0 = await p.evaluate(async () => (await window.fl.call('svc.history', { type: 'all', limit: 5, offset: 0 })).count);
  await p.click('#sellBaki'); await p.waitForSelector('#whoBack'); await p.click('#whoBack'); await p.waitForTimeout(300);
  const n1 = await p.evaluate(async () => (await window.fl.call('svc.history', { type: 'all', limit: 5, offset: 0 })).count);
  must(n1 === n0 && await p.evaluate(() => !document.querySelector('.who-wrap') && window.__flSell.cart().length === 1), '"‹ ফিরে যান": back to the bill, nothing saved');

  step('টাকা mode: the same dock and the same "কার বাকি?"');
  const dItems = await p.evaluate(() => [...document.querySelector('#dlg .sell-dock').children].map((c) => c.className.replace(/ ?hidden/, '')).join(' '));
  await p.click('[data-smode="amt"]'); await p.waitForTimeout(200);
  for (const ch of '50') await p.click(`#amtPane [data-ak="${ch}"]`);
  const dAmt = await p.evaluate(() => [...document.querySelector('#dlg .sell-dock').children].map((c) => c.className.replace(/ ?hidden/, '')).join(' '));
  D = await dockCheck();
  must(dAmt === dItems && /^মোট ৳৫০$/.test(D.total) && !D.disabled.some(Boolean), `the same dock: "${D.total}", ক্যাশ / বাকি, ×`);
  await p.screenshot({ path: path.join(OUT, 'sb-amount.png') });
  await p.click('#sellBaki'); await p.waitForSelector('.who-wrap .who-qcard');
  must(await p.evaluate(() => document.querySelectorAll('.who-wrap').length === 1 && document.querySelector('#whoH').textContent === 'কার বাকি?' && /৫০/.test(document.querySelector('.who-amt').textContent)), 'টাকা › বাকি opens the same screen');
  await p.click(`.who-card[data-wid="${seed.C[0]}"]`);
  await p.waitForFunction(() => [...document.querySelectorAll('.toast.undo, .feel-ov.sale')].some((x) => /৳৫০ বিক্রি হলো/.test(x.textContent) && /বাকি · রহিমা/.test(x.textContent)), null, { timeout: 5000 });
  ok('৳৫০ বাকি on রহিমা বেগম: 2 taps after the amount');
  // the khata: a নাম ছাড়া বাকি's "link to a customer" is the same screen too
  await p.evaluate(() => { document.querySelector('#dlg').close(); [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'khata').click(); }); await p.waitForTimeout(700);
  if (!(await p.$eval('#khQuick', (e) => e.classList.contains('open')))) { await p.click('#kqToggle'); await p.waitForTimeout(300); } // (b101: the nameless line opens when tapped)
  await p.click('.kq-row'); await p.click('#csName'); /* (b073: the আদায় sheet's "+ নাম যোগ") */ await p.waitForSelector('#qdLink'); await p.click('#qdLink'); await p.waitForSelector('.who-wrap');
  must(await p.evaluate(() => document.querySelector('#whoH').textContent === 'কার বাকি?' && !!document.querySelector('.who-grid')), 'নাম ছাড়া বাকি › "link to a customer" is the same picture screen');
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'desktop', 'src', 'renderer', 'app.js'), 'utf8');
  must(!/quickBakiConfirm|class="qb-quick|function pickCustomer|class="pc-list/.test(src) && (src.match(/whoPicker\(/g) || []).length >= 4, 'only ONE "whose baki" screen in the app (the second sheet and the old picker are gone)');

  // ---------- 720x1600, day and night, মাঝারি and বড় ----------
  const problems = [];
  for (const scheme of ['light', 'dark']) for (const size of ['m', 'l']) {
    const tag = `${scheme === 'light' ? 'day' : 'night'} · ${size === 'm' ? 'মাঝারি' : 'বড়'}`;
    step(tag);
    await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
    await p.evaluate(async ([sz, th]) => { await window.fl.call('local.set', { textSize: sz, theme: th }); }, [size, scheme === 'dark' ? 'dark' : 'light']);
    await p.evaluate(() => [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'counter').click()); await home(); await p.waitForTimeout(400);
    await openSell();
    const shot = (n) => p.screenshot({ path: path.join(OUT, `sb-${scheme === 'light' ? 'day' : 'night'}-${size}-${n}.png`) });
    T = await tilesOk(); const fl1 = await flow();
    if (fl1.length || T.clipped.length || T.heights.length !== 1 || T.gap < 6) problems.push(`${tag} · empty: ${fl1.join(', ')} ${T.clipped.join(', ')} heights ${T.heights} gap ${T.gap}`);
    D = await dockCheck();
    await shot('empty');
    await p.evaluate(() => { const i = document.querySelector('#scan'); i.value = 'chal'; i.dispatchEvent(new Event('input', { bubbles: true })); }); await p.waitForTimeout(150);
    if (!(await p.evaluate(() => /চাল/.test((document.querySelector('.sell2 .rs') || {}).textContent || '')))) problems.push(`${tag} · "chal" did not find চাল`);
    await shot('search');
    await p.evaluate(() => { const i = document.querySelector('#scan'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); });
    for (let k = 0; k < 4; k++) { await p.evaluate((kk) => (document.querySelectorAll('.sell2 .qp')[kk] || document.querySelectorAll('.sell2 .qc')[kk]).click(), k); await p.waitForTimeout(120); }
    const v = await p.evaluate(async () => {
      const body = document.querySelector('#dlg .sell-body'), dock = document.querySelector('#dlg .sell-dock'); const rows = [...document.querySelectorAll('.sell2 .ci')];
      rows[rows.length - 1].scrollIntoView({ block: 'nearest' }); await new Promise((z) => setTimeout(z, 80));
      const dt = dock.getBoundingClientRect().top, bt = body.getBoundingClientRect().top;
      return { n: rows.length, shown: rows.filter((r) => { const rr = r.getBoundingClientRect(); return rr.top >= bt - 1 && rr.bottom <= dt + 1; }).length };
    });
    if (v.n !== 4 || v.shown < 3) problems.push(`${tag} · 4 items: ${v.shown} of ${v.n} rows visible above the dock`);
    const fl2 = await flow(); if (fl2.length) problems.push(`${tag} · items: ${fl2.join(', ')}`);
    await shot('items');
    await p.click('#sellBaki'); await p.waitForSelector('.who-wrap .who-card'); await p.waitForTimeout(250);
    const wq = await p.evaluate(() => { const r = document.querySelector('.who-qcard').getBoundingClientRect(), f = document.querySelector('.who-foot').getBoundingClientRect(); return r.bottom <= f.top + 1 && f.bottom <= innerHeight + 1; });
    if (!wq) problems.push(`${tag} · "কার বাকি?": the নাম ছাড়া বাকি card or the links off screen`);
    await shot('who');
    await p.click('#whoBack');
    ok(`${tag}: ${v.shown} rows above the dock`);
  }
  must(!problems.length, 'every size and theme clean' + (problems.length ? ':\n   ' + problems.join('\n   ') : ''));
  must(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''));
  await browser.close(); srv.close && srv.close();
  console.log('\nsell-baki: all passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
