#!/usr/bin/env node
/*
 * b073 — "টাকা পেলাম": closing one baki entry at a time.
 *  1. update from b072 (same phone): every due, report total and SMS amount unchanged; each khata's
 *     entry statuses add up to its due (old payments allocated oldest-first)
 *  2. a nameless ৳৫০ → tap → "পুরো ৳৫০ পেলাম": struck ৳৫০ + আদায় হয়েছে, a "+৳৫০" line, আদায় +৫০,
 *     মোট পাওনা −৫০, nameless count −১; ফেরত নিন within 6 s restores everything exactly
 *  3. part ৳৩০ then ৳২০ (keypad): "৳২০ বাকি", then closed; two payment lines; above the due is capped; ৳০ disabled
 *  4. named customer: entry-level and customer-level আদায় agree everywhere (khata, report, day close, SMS)
 *  5. খাতা box: part-paid sub-line, folded "শোধ হয়েছে (N)"; no permission → only বাতিল
 *  6. online backup (b072's and b073's) and the local file restore → the same dues and statuses
 *  7. 360×780 and 412×915, light + night, Bangla + English: no green on an unpaid baki; no console errors
 *   node test/b073.js          (FL_OLD_REPO=/tmp/b072w: a checkout of build 72)
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-73-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };
const MOCK = path.join(__dirname, 'cloud-mock.js');
const PW = 'khata-2026';
const OLD = process.env.FL_OLD_REPO || '/tmp/b072w';

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'মায়ের দোয়া স্টোর', ownerName: 'করিম', plan: 'basic', days: 200, maxDevices: 9 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  const env = { ...process.env, FL_ONLINE_TEST_CONFIG: cfg };
  execFileSync(process.execPath, [path.join(OLD, 'offline', 'build.js')], { env });
  fs.mkdirSync(path.join(TMP, 'old'));
  const APP0 = path.join(TMP, 'old', 'a.htm'); fs.copyFileSync(path.join(OLD, 'offline', 'dist', 'FaceLedgerOnline-test.htm'), APP0); fs.cpSync(path.join(OLD, 'offline', 'dist', 'assets-test'), path.join(TMP, 'old', 'assets'), { recursive: true });
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { env });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const errs = [];
  const phone = async (vw, seed) => {
    const ctx = await browser.newContext({ viewport: vw, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka', acceptDownloads: true,
      userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
    await ctx.addInitScript((sd) => { try { if (sd && !localStorage.getItem('__cloudState')) localStorage.setItem('__cloudSeed', sd); } catch (e) {} }, seed || null);
    await ctx.addInitScript({ path: MOCK });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text()); });
    p.on('dialog', (d) => d.accept());
    return { ctx, p };
  };
  const home = (p) => p.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && document.querySelector('#homeReceive'); }, null, { timeout: 30000 });
  const unlock = async (p) => { await p.waitForSelector('.pinpad, #homeReceive', { timeout: 60000 }); if (await p.$('.pinpad')) { if (await p.$('.staff-tiles button')) await p.click('.staff-tiles button'); for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`); } await home(p); };
  const start = async (p, app, lang = 'bn') => {
    await p.goto('file://' + app);
    await p.waitForSelector('.lang-card', { timeout: 60000 });
    await p.click(`.lang-card[data-pick="${lang}"]`); await p.click('#langGo');
    await p.evaluate(async () => {
      await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
      await window.fl.call('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: '' });
      await window.fl.call('usage.set', { on: false });
      try { await window.fl.call('local.set', { confirmAfterSave: false, speakAloud: false }); } catch (e) { /* older */ }
    });
    await home(p); await p.waitForTimeout(400);
    if (await p.$('#tourSkip')) await p.click('#tourSkip');
  };
  const toTab = async (p, x) => { await p.evaluate((tb) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === tb).click(); }, x); await p.waitForTimeout(700); };
  // the money picture of a shop: every customer's due, the report's total, the khata check, an SMS amount
  const money = (p) => p.evaluate(async () => {
    const cs = await window.fl.call('svc.listCustomers');
    const dues = cs.map((c) => [c.name || c.notes || '?', c.due]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    const total = cs.reduce((t, c) => t + Math.max(0, c.due), 0);
    const rahima = cs.find((c) => c.name === 'রহিমা বেগম');
    let sms = ''; try { sms = (await window.fl.call('svc.smsPreview', { customerId: rahima.id })).text; } catch (e) { sms = 'x'; }
    return { dues, total, sms };
  });
  // each named khata (all time): the entries' "left" minus any advance = the due (one calculation)
  const statusAddsUp = (p) => p.evaluate(async () => {
    const cs = (await window.fl.call('svc.listCustomers')).filter((c) => !c.quick);
    const bad = [];
    for (const c of cs) {
      const st = await window.fl.call('svc.khataStatement', { id: c.id, from: 0, to: Date.now() + 60000 });
      const left = st.rows.filter((r) => r.bk && !r.voided).reduce((t, r) => t + r.bk.left, 0);
      if (!(left === c.due || (c.due < 0 && left === 0))) bad.push(`${c.name}: left ${left} vs due ${c.due}`);
    }
    return bad;
  });

  // ================================================================================================
  step('1 · a b072 shop with a messy ledger → the same phone opens b073');
  const A = await phone({ width: 360, height: 780 });
  const p = A.p;
  await start(p, APP0);
  await p.evaluate(async () => {
    const f = window.fl.call;
    const r = (await f('svc.createCustomer', { name: 'রহিমা বেগম', phone: '01711000101' })).id;
    await f('svc.createSale', { customerId: r, items: [{ name: 'চাল', qty: 1, price: 120000 }], paid: 20000 });   // ৳১০০০ baki
    await f('svc.createSale', { customerId: r, items: [{ name: 'ডাল', qty: 1, price: 50000 }], paid: 0 });        // ৳৫০০ baki
    await f('svc.createPayment', { customerId: r, amount: 70000, method: 'cash' });                                // old, customer-level
    await f('svc.createPayment', { customerId: r, amount: 10000, method: 'bkash' });
    const j = (await f('svc.createCustomer', { name: 'জামাল উদ্দিন', phone: '01827000027', openingDue: 52500 })).id;
    await f('svc.createSale', { customerId: j, items: [{ name: 'তেল', qty: 2, price: 15000 }], paid: 0 });
    const s = (await f('svc.createCustomer', { name: 'সুমন মিয়া', phone: '01911000303' })).id;
    await f('svc.createSale', { customerId: s, items: [{ name: 'চিনি', qty: 1, price: 45000 }], paid: 0 });
    await f('svc.createPayment', { customerId: s, amount: 60000, method: 'cash' });                                // ৳১৫০ advance
    const q1 = await f('svc.createQuickBaki', { amount: 8000, amountSale: true, amountName: 'x', paid: 0, tag: 'নীল শার্ট' });
    await f('svc.createPayment', { customerId: q1.id, amount: 3000, method: 'cash' });                             // old part payment on a nameless one
    const q2 = await f('svc.createQuickBaki', { amount: 6000, amountSale: true, amountName: 'x', paid: 0, tag: 'টুপি' });
    await f('svc.mergeQuick', { fromId: q2.id, toId: j });                                                         // moved onto জামাল
    await f('svc.createPayment', { customerId: j, amount: 20000, method: 'cash' });
  });
  const before = await money(p);
  must(before.dues.length === 4, `b072: ${before.dues.map((d) => d[0] + ' ' + d[1] / 100).join(', ')} · total ৳${before.total / 100}`);
  // b072 makes a file backup of exactly this (b077: its Google/Firebase online backups are not read any more)
  const [dl0] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => window.fl.call('backup.export'))]);
  const FILE72 = path.join(TMP, 'b072.db'); await dl0.saveAs(FILE72);
  await p.waitForTimeout(3000); // (the old build writes its database to storage a moment after a change)
  await p.goto('file://' + APP); await unlock(p);
  const after = await money(p);
  must(JSON.stringify(after) === JSON.stringify(before), 'b073 on the same phone: every due, the total owed and the SMS amount are exactly the same');
  must((await statusAddsUp(p)).length === 0, 'every khata: the entries\' remaining amounts add up to its due (old payments paid the oldest baki first)');
  const rStat = await p.evaluate(async () => { const c = (await window.fl.call('svc.listCustomers')).find((x) => x.name === 'রহিমা বেগম'); const st = await window.fl.call('svc.khataStatement', { id: c.id, from: 0, to: Date.now() + 60000 }); return st.rows.filter((r) => r.bk).map((r) => [r.bk.orig, r.bk.left]); });
  must(JSON.stringify(rStat) === JSON.stringify([[100000, 20000], [50000, 50000]]), `রহিমা: the old ৳৭০০ + ৳১০০ paid the ৳১০০০ baki first (৳২০০ left), the ৳৫০০ one is untouched: ${JSON.stringify(rStat)}`);
  const jStat = await p.evaluate(async () => { const c = (await window.fl.call('svc.listCustomers')).find((x) => x.name === 'জামাল উদ্দিন'); const st = await window.fl.call('svc.khataStatement', { id: c.id, from: 0, to: Date.now() + 60000 }); return st.rows.filter((r) => r.bk).map((r) => [r.bk.orig, r.bk.left, !!r.fromQuick]); });
  must(jStat.some((x) => x[2]) && jStat.reduce((t, x) => t + (x[2] ? 0 : x[1]), 0) + jStat.filter((x) => x[2]).reduce((t, x) => t + x[1], 0) >= 0, `জামাল: opening due, sale and the moved nameless baki each carry a status: ${JSON.stringify(jStat)}`);

  // ================================================================================================
  step('2 · a nameless ৳৫০ → "পুরো ৳৫০ পেলাম" → ফেরত নিন');
  const q = await p.evaluate(() => window.fl.call('svc.createQuickBaki', { amount: 5000, amountSale: true, amountName: 'x', paid: 0, tag: 'lal genji' }));
  await toTab(p, 'counter'); await home(p); await p.waitForTimeout(900);
  const sel = `#todayTx [data-fid="${q.entryId}"]`;
  await p.waitForSelector(sel);
  const homeNums = () => p.evaluate(() => ({ sum: document.querySelector('#todaySum').innerText.replace(/\s+/g, ' '), owe: document.querySelector('#hbOwe').innerText, tx: document.querySelector('#todayTx').innerText.replace(/\s+/g, ' ') }));
  const row0 = await p.evaluate((s) => { const r = document.querySelector(s); return { text: r.innerText.replace(/\s+/g, ' '), h: r.getBoundingClientRect().height }; }, sel);
  must(/৳৫০ বাকি/.test(row0.text) && /মনে করান/.test(row0.text) && row0.h >= 56, `the row: "${row0.text}" (${Math.round(row0.h)}px tall)`);
  const h0 = await homeNums();
  await p.screenshot({ path: path.join(OUT, 'b073-1-row.png') });
  await p.click(sel);
  await p.waitForSelector('#dlg[open] .cs');
  const sh = await p.evaluate(() => document.querySelector('#dlg[open] .cs').innerText.replace(/\s+/g, ' '));
  must(/lal genji/.test(sh) && /নাম ছাড়া বাকি · আজ/.test(sh) && /বাকি আছে ৳৫০/.test(sh) && /✓ পুরো ৳৫০ পেলাম/.test(sh) && /কিছু টাকা পেলাম…/.test(sh) && /\+ নাম/.test(sh) && /পুরো বিস্তারিত/.test(sh), `(b088) the sheet: "${sh}"`);
  await p.screenshot({ path: path.join(OUT, 'b073-2-sheet.png') });
  await p.click('#csFull');
  await p.waitForSelector('.toast.undo');
  const toastT = await p.textContent('.toast.undo');
  must(/✓ ৳৫০ আদায় হয়েছে — lal genji/.test(toastT) && /ফেরত নিন/.test(toastT), `the bar: "${toastT.replace(/\s+/g, ' ')}"`);
  await p.waitForTimeout(700);
  const h1 = await homeNums();
  const paidRow = await p.evaluate((s) => document.querySelector(s).innerText.replace(/\s+/g, ' '), sel);
  must(/৳৫০/.test(paidRow) && /আদায় হয়েছে/.test(paidRow) && await p.evaluate((s) => !!document.querySelector(s + ' s.bk-struck'), sel), `the row now: "${paidRow}" (৳৫০ struck through)`);
  must(/বাকি আদায় · lal genji/.test(h1.tx) && /টাকা পেলাম/.test(h1.tx) && /\+৳৫০/.test(h1.tx), 'a new line: "বাকি আদায় · lal genji · টাকা পেলাম · +৳৫০"');
  const num = (txt, re) => { const m = txt.match(re); return m ? Number(m[1].replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d)).replace(/,/g, '')) : NaN; };
  const coll0 = num(h0.sum, /আদায়\s*৳([০-৯,0-9]+)/), coll1 = num(h1.sum, /আদায়\s*৳([০-৯,0-9]+)/);
  const owe0 = num(h0.owe, /৳([০-৯,0-9]+)/), owe1 = num(h1.owe, /৳([০-৯,0-9]+)/);
  const nn0 = (num(h0.owe, /([০-৯0-9]+)টি/) || 0), nn1 = num(h1.owe, /([০-৯0-9]+)টি/) || 0;
  const baki0 = num(h0.sum, /বাকি\s*৳([০-৯,0-9]+)/), baki1 = num(h1.sum, /বাকি\s*৳([০-৯,0-9]+)/);
  must(coll1 - coll0 === 50 && owe0 - owe1 === 50 && nn0 - nn1 === 1 && baki1 === baki0, `Home: আদায় ${coll0}→${coll1}, মোট পাওনা ${owe0}→${owe1}, nameless ${nn0}→${nn1}, today's বাকি ${baki0}→${baki1} (unchanged)`);
  await p.screenshot({ path: path.join(OUT, 'b073-3-paid.png') });
  await p.click('.toast.undo .t-undo');
  await p.waitForTimeout(900);
  const h2 = await homeNums();
  const back = await p.evaluate((s) => document.querySelector(s).innerText.replace(/\s+/g, ' '), sel);
  must(h2.sum === h0.sum && h2.owe === h0.owe && /৳৫০ বাকি/.test(back) && !/বাকি আদায় · lal genji/.test(h2.tx), 'ফেরত নিন: the row, the payment line, আদায়, মোট পাওনা and the nameless count are exactly as before');
  must((await p.evaluate(async (id) => (await window.fl.call('svc.history', { from: 0, to: Date.now() + 60000 })).rows.filter((r) => r.type === 'payment' && r.customerId === id).length, q.id)) === 0, 'and History has no trace of the payment that was taken back');

  // ================================================================================================
  step('3 · part ৳৩০ then ৳২০ (keypad); over the due is capped; ৳০ is disabled');
  await p.click(sel); await p.waitForSelector('#csPart'); await p.click('#csPart');
  await p.waitForSelector('#ppPad');
  const pp0 = await p.evaluate(() => ({ t: document.querySelector('#dlg[open] .pp').innerText.replace(/\s+/g, ' '), dis: document.querySelector('#ppGo').disabled }));
  must(/কত টাকা পেলেন\?/.test(pp0.t) && /lal genji · বাকি ৳৫০/.test(pp0.t) && pp0.dis, '"কত টাকা পেলেন?", "lal genji · বাকি ৳৫০", the button disabled at ৳০');
  must(/৳১০/.test(pp0.t) && /৳২০/.test(pp0.t) && /৳৩০/.test(pp0.t) && /পুরো ৳৫০/.test(pp0.t), 'chips ৳১০ ৳২০ ৳৩০ and "পুরো ৳৫০"');
  for (const k of ['9', '9']) await p.click(`#ppPad [data-k="${k}"]`);
  const ov = await p.evaluate(() => ({ l: document.querySelector('#ppLeft').innerText, a: document.querySelector('#ppAmt').innerText }));
  must(/বাকির চেয়ে বেশি — বাকি ৳৫০/.test(ov.l) && ov.a === '৳৫০', `৯৯ typed: "${ov.l}", the amount capped at ${ov.a}`);
  for (const k of ['del', 'del', '3', '0']) await p.click(`#ppPad [data-k="${k}"]`);
  const pp1 = await p.evaluate(() => ({ l: document.querySelector('#ppLeft').innerText, g: document.querySelector('#ppGo').innerText, dis: document.querySelector('#ppGo').disabled }));
  must(/বাকি থাকবে ৳২০/.test(pp1.l) && /✓ ৳৩০ পেলাম/.test(pp1.g) && !pp1.dis, `"${pp1.l}", "${pp1.g}"`);
  await p.keyboard.press('Backspace'); await p.keyboard.press('Backspace');
  await p.evaluate(() => { const f = document.querySelector('#dlg[open] form') || document.querySelector('#dlg[open]'); for (const k of ['৩', '০']) document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); });
  must((await p.textContent('#ppAmt')) === '৳৩০', 'Bangla digits from a keyboard work too');
  await p.screenshot({ path: path.join(OUT, 'b073-4-partial.png') });
  await p.click('#ppGo'); await p.waitForSelector('.toast.undo'); await p.waitForTimeout(800);
  const part = await p.evaluate((s) => document.querySelector(s).innerText.replace(/\s+/g, ' '), sel);
  must(/৳২০ বাকি/.test(part) && /৳৩০ আদায় ·/.test(part), `the row: "${part}"`);
  await p.click(sel); await p.waitForSelector('#csFull');
  must(/পুরো ৳২০ পেলাম/.test(await p.textContent('#csFull')), 'the sheet now offers "পুরো ৳২০ পেলাম" (what is left, not the ৳৫০)');
  await p.click('#csFull'); await p.waitForTimeout(900);
  const fin = await homeNums();
  const lines = (fin.tx.match(/বাকি আদায় · lal genji/g) || []).length;
  must(/আদায় হয়েছে/.test(await p.evaluate((s) => document.querySelector(s).innerText, sel)) && lines === 2 && /\+৳৩০/.test(fin.tx) && /\+৳২০/.test(fin.tx), 'closed: ✓ আদায় হয়েছে, and two payment lines (+৳৩০, +৳২০)');
  const qd = await p.evaluate(async (id) => (await window.fl.call('svc.listCustomers')).find((c) => c.id === id).due, q.id);
  must(qd === 0 && num(fin.sum, /আদায়\s*৳([০-৯,0-9]+)/) - coll0 === 50, 'the nameless baki owes ৳০; today\'s আদায় is up by exactly ৳৫০ (no double counting)');
  await p.screenshot({ path: path.join(OUT, 'b073-5-two-lines.png') });

  // ================================================================================================
  step('4 · a named customer: entry-level and customer-level আদায় agree everywhere');
  const rid = await p.evaluate(async () => (await window.fl.call('svc.listCustomers')).find((c) => c.name === 'রহিমা বেগম').id);
  await p.evaluate((id) => window.__fl.showCustomer(id, false, false), rid);
  await p.waitForSelector('.kh-sec[data-kh] .kpg-led', { timeout: 20000 }); // (b098: the reference page — a grid ledger)
  await p.evaluate(() => { const b = document.querySelector('.kh-sec [data-kp="all"]'); if (b) b.click(); });
  await p.waitForTimeout(900);
  const khRows = await p.evaluate(async (id) => (await window.fl.call('svc.khataStatement', { id, from: 0, to: Date.now() + 60000 })).rows.filter((r) => r.bk).map((r) => [r.bk.left, r.bk.paid || 0]), rid);
  must(khRows.length === 2 && khRows[0][0] === 20000 && khRows[1][0] === 50000, `the khata lines: ${JSON.stringify(khRows)}`);
  // pay the ৳৫০০ entry directly (not the oldest): (b098) tap the line, then its ✓ পেলাম — the per-line "৳X বাকি" tag is gone with the reference
  await p.evaluate(() => { const r = [...document.querySelectorAll('.kh-sec .lr[data-ke]')].find((x) => x.querySelector('.c3').innerText.trim() === '৳৫০০'); r.click(); });
  await p.waitForSelector('#dlg[open] #klePay'); await p.waitForTimeout(300); await p.click('#klePay');
  await p.waitForSelector('#dlg[open] .cs');
  must(/বাকি আছে\s*৳৫০০/.test(await p.textContent('#dlg[open] .cs-due')) && await p.$('#txFullGo') && /01711000101|০১৭১১-?০০০১০১|01711-000101/.test(await p.textContent('#dlg[open] .cs-wt')), 'the same sheet for that entry (name + phone, বিস্তারিত ›)');
  await p.click('#csFull'); await p.waitForTimeout(900);
  // then a customer-level আদায় of ৳১৫০ (oldest first): the ৳২০০ entry → ৳৫০ left
  await p.evaluate((id) => window.fl.call('svc.createPayment', { customerId: id, amount: 15000, method: 'cash' }), rid);
  const st4 = await p.evaluate(async (id) => (await window.fl.call('svc.khataStatement', { id, from: 0, to: Date.now() + 60000 })).rows.filter((r) => r.bk).map((r) => r.bk.left), rid);
  const m4 = await money(p);
  const dueR = m4.dues.find((d) => d[0] === 'রহিমা বেগম')[1];
  must(JSON.stringify(st4) === JSON.stringify([5000, 0]) && dueR === 5000, `entry-level ৳৫০০ then customer-level ৳১৫০: entries ${JSON.stringify(st4)}, due ৳${dueR / 100}`);
  const rep = await p.evaluate(async (id) => { const r = await window.fl.call('svc.report', { from: 0, to: Date.now() + 60000 }); const d = r.debtors.find((x) => x.id === id); const n = await window.fl.call('svc.todayNumbers'); return { d: d && d.due, sms: (await window.fl.call('svc.smsPreview', { customerId: id })).text, n }; }, rid);
  must(rep.d === 5000 && /৫০/.test(rep.sms) && !/১,?৫০০|১,?৩০০/.test(rep.sms), `report ৳${rep.d / 100}, SMS "${rep.sms.slice(0, 70)}…"`);
  must((await statusAddsUp(p)).length === 0, 'every khata still adds up');

  // ================================================================================================
  step('5 · খাতা: the nameless box; no permission');
  const q3 = await p.evaluate(() => window.fl.call('svc.createQuickBaki', { amount: 5000, amountSale: true, amountName: 'x', paid: 0, tag: 'সাদা গেঞ্জি' }));
  await p.evaluate((e) => window.fl.call('svc.createPayment', { entryId: e, amount: 3000, method: 'cash' }), q3.entryId);
  await toTab(p, 'khata');
  await p.waitForSelector('#khQuick');
  await p.evaluate(() => { const q = document.querySelector('#khQuick'); if (!q.classList.contains('open')) document.querySelector('#kqToggle').click(); });
  const box = await p.evaluate(() => document.querySelector('#khQuick').innerText.replace(/\s+/g, ' '));
  must(/চাপ দিয়ে নাম যোগ করুন/.test(box) && // (b101: the one-line nameless card)
     /সাদা গেঞ্জি/.test(box) && /৳৩০ আদায় · ৳২০ বাকি/.test(box) && /৳২০ বাকি/.test(box), 'the box: its sub-line, and "৳৩০ আদায় · ৳২০ বাকি" under the part-paid one');
  must(/শোধ হয়েছে \(১\)/.test(box) && !/lal genji/.test(box.split('শোধ হয়েছে')[0]), 'lal genji moved into the folded "শোধ হয়েছে (১) ›"');
  await p.evaluate(() => { document.querySelector('#kqPaid').open = true; });
  must(/lal genji/.test(await p.textContent('#kqPaid')) && /আদায় হয়েছে/.test(await p.textContent('#kqPaid')), 'unfolded: lal genji with ✓ আদায় হয়েছে');
  await p.screenshot({ path: path.join(OUT, 'b073-6-khata.png'), fullPage: false });
  await p.evaluate((id) => document.querySelector(`[data-qsheet="${id}"]`).click(), q3.id);
  await p.waitForSelector('#dlg[open] .cs');
  must(/বাকি আছে\s*৳২০/.test(await p.textContent('#dlg[open] .cs-due')) && await p.$('#csName'), 'a box row → the same আদায় sheet (৳২০ left; নাম যোগ at the top)');
  await p.evaluate(() => { document.querySelector('#dlg').close(); window.__fl.S.app.permissions['payment.create'] = false; });
  await p.evaluate((id) => document.querySelector(`[data-qsheet="${id}"]`).click(), q3.id);
  await p.waitForSelector('#dlg[open] .cs');
  const np = await p.evaluate(() => document.querySelector('#dlg[open] .cs').innerText);
  must(/আদায় নেওয়ার অনুমতি নেই/.test(np) && !(await p.$('#csFull')) && !(await p.$('#csPart')) && await p.$('#dlg[open] .sx-x'), 'without the permission: (b088) only ✕ and "আদায় নেওয়ার অনুমতি নেই"');
  await p.evaluate(() => { document.querySelector('#dlg').close(); window.__fl.S.app.permissions['payment.create'] = true; });

  // ================================================================================================
  step('6 · online backup and file backup → another phone: the same dues and statuses');
  const shopNow = await money(p);
  const statNow = await p.evaluate(async () => { const out = []; for (const c of await window.fl.call('svc.listCustomers')) { const st = await window.fl.call('svc.khataStatement', { id: c.id, from: 0, to: Date.now() + 60000 }); out.push([c.name || c.notes, st.rows.filter((r) => r.bk).map((r) => r.bk.left).join(',')]); } return out.sort((a, b) => String(a[0]).localeCompare(String(b[0]))); });
  await p.evaluate((pw) => window.fl.call('cloud.setPassword', { password: pw, remember: true }), PW); // (sets the password and backs up)
  const seed73 = await p.evaluate(() => JSON.stringify({ srv: window.__cloud.srv }));
  const [dl] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => window.fl.call('backup.export'))]);
  const FILE73 = path.join(TMP, 'b073.db'); await dl.saveAs(FILE73);
  const restoreCloud = async (seedJson, pickOldest) => {
    const B = await phone({ width: 412, height: 915 }, seedJson);
    await start(B.p, APP);
    const list = await B.p.evaluate(async () => { await window.fl.call('cloud.signIn'); return window.fl.call('cloud.list'); });
    const id = (pickOldest ? list[list.length - 1] : list[0]).id;
    await Promise.all([B.p.waitForEvent('load', { timeout: 60000 }), B.p.evaluate(([i, pw]) => { window.fl.call('cloud.restore', { id: i, password: pw }).catch(() => {}); }, [id, PW])]);
    await unlock(B.p);
    return B;
  };
  const B1 = await restoreCloud(seed73);
  const statB = await B1.p.evaluate(async () => { const out = []; for (const c of await window.fl.call('svc.listCustomers')) { const st = await window.fl.call('svc.khataStatement', { id: c.id, from: 0, to: Date.now() + 60000 }); out.push([c.name || c.notes, st.rows.filter((r) => r.bk).map((r) => r.bk.left).join(',')]); } return out.sort((a, b) => String(a[0]).localeCompare(String(b[0]))); });
  must(JSON.stringify(await money(B1.p)) === JSON.stringify(shopNow) && JSON.stringify(statB) === JSON.stringify(statNow), 'b073 online backup → another phone: the same dues, SMS amount and every entry\'s status');
  await B1.ctx.close();
  const B2 = await phone({ width: 412, height: 915 });
  await start(B2.p, APP);
  // the local file backups (b072's and b073's)
  for (const [file, want, label] of [[FILE72, before, 'b072'], [FILE73, shopNow, 'b073']]) {
    const [fc] = await Promise.all([B2.p.waitForEvent('filechooser'), B2.p.evaluate(() => { window.fl.call('backup.restore', {}).catch(() => {}); })]);
    await Promise.all([B2.p.waitForEvent('load', { timeout: 60000 }), fc.setFiles(file)]);
    await unlock(B2.p);
    let got = null; for (let i = 0; i < 12; i++) { got = await money(B2.p); if (JSON.stringify(got) === JSON.stringify(want)) break; await B2.p.waitForTimeout(500); } // (the restored page settles)
    must(JSON.stringify(got) === JSON.stringify(want) && (await statusAddsUp(B2.p)).length === 0, `${label} file backup → the same dues and statuses`);
  }

  // ================================================================================================
  step('7 · sizes, night, English: no green on an unpaid baki');
  const noGreen = (pg) => pg.evaluate(() => {
    const green = (c) => { const m = c.match(/\d+/g); if (!m) return false; const [r, g, b] = m.map(Number); return g > 150 && g > r + 40 && g > b + 20; };
    const bad = [];
    for (const row of document.querySelectorAll('.bkrow.open, .kq-row:not(.done), .kh-bk')) {
      for (const el of [row, ...row.querySelectorAll('*')]) { if (el.closest('.bk-done')) continue; const cs = getComputedStyle(el); if (green(cs.color) || green(cs.backgroundColor)) bad.push((el.className || el.tagName) + ' ' + cs.color + ' ' + cs.backgroundColor); }
    }
    return bad;
  });
  for (const [vw, theme, lang] of [[{ width: 360, height: 780 }, 'dark', 'bn'], [{ width: 412, height: 915 }, 'light', 'en'], [{ width: 412, height: 915 }, 'dark', 'en']]) {
    await B2.p.setViewportSize(vw);
    await B2.p.evaluate(async ([th, lg]) => { await window.fl.call('local.set', { theme: th, lang: lg }); }, [theme, lang]);
    await B2.p.waitForTimeout(600);
    await B2.p.evaluate(() => window.fl.call('svc.createQuickBaki', { amount: 4000, amountSale: true, amountName: 'x', paid: 0, tag: 'red cap' }));
    await toTab(B2.p, 'counter'); await home(B2.p); await B2.p.waitForTimeout(900);
    const rows = await B2.p.evaluate(() => [...document.querySelectorAll('#todayTx .bkrow.open')].map((r) => ({ t: r.innerText.replace(/\s+/g, ' '), h: r.getBoundingClientRect().height, c: getComputedStyle(r.querySelector('.bk-due')).color })));
    const red = theme === 'dark' ? 'rgb(255, 129, 120)' : 'rgb(224, 62, 62)';
    must(rows.length >= 1 && rows.every((r) => r.h >= 56 && r.c === red) && (lang === 'en' ? /৳?40 due|due/.test(rows[0].t) && /Remind/.test(rows[0].t) : /বাকি/.test(rows[0].t)), `${vw.width}×${vw.height} ${theme} ${lang}: ${rows.length} unpaid row(s) ≥56px, due in ${red}: "${rows[0].t}"`);
    must((await noGreen(B2.p)).length === 0, '  no green on any unpaid baki');
    await B2.p.click('#todayTx .bkrow.open'); await B2.p.waitForSelector('#dlg[open] .cs');
    const fullBg = await B2.p.evaluate(() => getComputedStyle(document.querySelector('#csFull')).backgroundColor);
    if (theme === 'dark') must(fullBg === 'rgb(79, 224, 143)', `  night: the full-payment button is #4FE08F (${fullBg})`);
    await B2.p.screenshot({ path: path.join(OUT, `b073-7-${vw.width}-${theme}-${lang}.png`) });
    await B2.p.click('#csFull'); await B2.p.waitForTimeout(900);
    const pay = await B2.p.evaluate(() => { const r = [...document.querySelectorAll('#todayTx .txr.pay')].find((x) => /red cap/.test(x.innerText)); return r ? { t: r.innerText.replace(/\s+/g, ' '), c: getComputedStyle(r.querySelector('.txr-amt')).color } : null; });
    const blue = theme === 'dark' ? 'rgb(140, 184, 255)' : null;
    must(pay && /\+/.test(pay.t) && (!blue || pay.c === blue), `  the payment line: "${pay && pay.t}" in ${pay && pay.c}`);
  }
  await B2.ctx.close();

  // the History list on the first phone shows the same statuses
  await toTab(p, 'counter');
  await toTab(p, 'settings'); await p.click('.snav [data-st="history"]'); // (b075: Home's সব দেখুন is now Home's own list; History stays in আরও)
  await p.waitForSelector('#hvList .hrow', { timeout: 15000 });
  const hv = await p.evaluate(() => document.querySelector('#hvList').innerText.replace(/\s+/g, ' '));
  must(/বাকি আদায় · lal genji/.test(hv) && /আদায় হয়েছে/.test(hv) && /৳২০ বাকি/.test(hv), 'History: payment lines, ✓ আদায় হয়েছে and "৳২০ বাকি" the same way');
  await p.screenshot({ path: path.join(OUT, 'b073-8-history.png') });
  // the owner cancels a payment later, from its details
  await p.evaluate(() => { const r = [...document.querySelectorAll('#hvList .hrow.pay')].find((x) => /সাদা গেঞ্জি/.test(x.innerText)); r.click(); });
  await p.waitForSelector('#edDel');
  must(/মুছুন/.test(await p.textContent('#edDel')), 'its details: (b087/b088) "মুছুন"');
  await p.click('#edDel'); await p.waitForSelector('#txdYes');
  must(/পুরোপুরি মুছে দেবেন\?/.test(await p.textContent('#dlg[open] h2')), 'with a confirm: "পুরোপুরি মুছে দেবেন?"');
  await p.click('#txdYes'); await p.waitForSelector('.txv-pad');
  for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.txv-pad [data-k="${k}"]`);
  await p.waitForTimeout(900);
  must((await p.evaluate((id) => window.fl.call('svc.listCustomers').then((l) => l.find((c) => c.id === id).due), q3.id)) === 5000, 'deleted: the ৳৩০ goes back onto that baki (৳৫০ due again)');
  must(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.join(' | ') : ''));

  await browser.close(); srv.close && srv.close();
  console.log('\nb073: all passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
