#!/usr/bin/env node
/*
 * b126 — "কিছু টাকা দিলেন" (part payment) in both ways of selling; a plain customer photo, apart from recognition;
 * one tip at a time.
 *   node test/b126.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-126-'));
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
  await ctx.addInitScript({ path: path.join(__dirname, 'cloud-mock.js') });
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
    await f('svc.createSale', { customerId: 'cash-sale', amount: 6500, paid: 6500, method: 'cash' });
    try { await f('local.set', { confirmAfterSave: false, speakAloud: false }); } catch (e) { /* */ }
  });
  await p.waitForTimeout(2500); await p.goto('file://' + APP);
  await unlock();

  const sleep = (ms) => p.waitForTimeout(ms);
  const setTS = async (ts, w, h, lang, theme) => { await p.setViewportSize({ width: w, height: h }); await p.evaluate(async ([a, l, th]) => { await window.fl.call('local.set', { textSize: a, lang: l, theme: th }); }, [ts, lang, theme]); await sleep(900); };
  const DAY = 86400000;
  const d0 = new Date(); d0.setHours(0, 0, 0, 0); const TODAY = d0.getTime();
  const bd = (n) => String(n).replace(/[0-9]/g, (c) => '০১২৩৪৫৬৭৮৯'[c]);
  const tk = (paisa) => '৳' + bd(Math.round(Math.abs(paisa) / 100).toLocaleString('en-IN'));
  const at = (ts, fn, a) => p.evaluate(async ([t0, m, x]) => { const real = Date.now; Date.now = () => t0; try { return await window.fl.call(m, x); } catch (e) { return { err: e.message || String(e) }; } finally { Date.now = real; } }, [ts, fn, a]).then((r) => { if (r && r.err) throw new Error(fn + ': ' + r.err); return r; });
  const F = (m, a) => p.evaluate(async ([x, y]) => { try { return await window.fl.call(x, y); } catch (e) { return { err: e.message || String(e), code: e.code }; } }, [m, a]);
  const dayT = () => p.evaluate(async () => { const d = new Date(); d.setHours(0, 0, 0, 0); return (await window.fl.call('svc.homeToday', { from: d.getTime(), to: d.getTime() + 86400000 })).totals; });
  const chips = () => p.evaluate(() => ({ total: document.querySelector('.ts-hero b').textContent, cash: document.querySelector('.ts-pill.cash').textContent, baki: document.querySelector('.ts-pill.baki').textContent }));
  const due = async (id) => (await F('svc.customerRow', { id })).due;
  const stockOf = (id) => p.evaluate(async (x) => (await window.fl.call('svc.stockLevels'))[x], id);
  const drawer = async () => { const d = await F('svc.dayCash', {}); return d.expected != null ? d.expected : d.cashSales; };
  const entriesOf = async (id) => (await F('svc.getCustomer', { id })).entries;
  const T = (q) => p.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, q);

  step('0 · the shop: চিনি, ডাল, সাবান (৳500 together), সালমা with ৳700 baki');
  const seed = await p.evaluate(async () => {
    const f = window.fl.call; const P = {}; await f('usage.set', { on: false }).catch(() => {}); { const u = document.querySelector('#usageCard'); if (u) u.remove(); }
    for (const [k, n, pr, u] of [['s', 'চিনি', 13000, 'kg'], ['d', 'মসুর ডাল', 14000, 'kg'], ['b', 'সাবান', 5000, 'pcs']]) { const r = await f('svc.saveProduct', { name: n, nameBn: n, price: pr, cost: Math.round(pr * 0.8), unit: u }); P[k] = r.id; await f('svc.adjustStock', { productId: r.id, qty: 50 }); }
    const c = await f('svc.createCustomer', { name: 'সালমা বেগম', phone: '01711223344', pageNo: 1 });
    await f('svc.createSale', { customerId: c.id, items: [{ name: 'চাল', qty: 10, price: 7000, unit: 'kg' }], paid: 0 });
    const k = await f('svc.createCustomer', { name: 'করিম উদ্দিন', phone: '01712000012', pageNo: 12 });
    const r = await f('svc.createCustomer', { name: 'রফিক', pageNo: 7 });
    return { P, c: c.id, k: k.id, r: r.id };
  });
  await sleep(1500);
  const openSell = async (mode) => { await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) { d._beforeClose = null; d.close(); } }); await toTab('counter'); await p.click('#nav .sellfab'); await p.waitForSelector('#sellCash'); await sleep(450); await p.click(`[data-smode="${mode}"]`); await sleep(150); };
  const fill = async () => { for (const [n, q] of [['চিনি', 2], ['মসুর ডাল', 1], ['সাবান', 2]]) { await p.fill('#scan', n); await p.waitForSelector('.rs'); await sleep(250); await p.evaluate((x) => { const b = [...document.querySelectorAll('.rs')].find((r) => r.textContent.includes(x)); b.click(); }, n); await sleep(200); for (let i = 1; i < q; i++) { await p.evaluate(() => [...document.querySelectorAll('.ci .plus')].pop().click()); await sleep(80); } } await p.evaluate(() => { const s = document.querySelector('#scan'); s.value = ''; s.dispatchEvent(new Event('input')); s.blur(); }); await sleep(250); };
  const keys = async (s) => { for (const k of s) await p.evaluate((x) => document.querySelector(`.gp-keys [data-pk="${x}"]`).click(), k); };
  const amtKeys = async (s) => { for (const k of s) await p.evaluate((x) => document.querySelector(`[data-ak="${x}"]`).click(), k); };
  const pickWho = async (n) => { await p.waitForSelector('.who-wrap'); await p.fill('#whoQ', n); await sleep(200); await p.evaluate((x) => { [...document.querySelectorAll('.who-card')].find((b) => b.textContent.includes(x)).click(); }, n); };

  step('A1 · the button: under ক্যাশ / বাকি, off while the bill is empty, one item row stays on a 360×640 phone');
  await p.setViewportSize({ width: 360, height: 640 });
  await openSell('items');
  const off = await p.evaluate(() => { const b = document.querySelector('#sellPart'), c = document.querySelector('#sellCash'); b.click(); return { off: b.classList.contains('off'), t: b.innerText.replace(/\s+/g, ' '), cash: c.innerText.replace(/\s+/g, ' '), shake: document.querySelector('#sellHint').classList.contains('shake'), pp: !!document.querySelector('.gp-wrap') }; });
  must(off.off && off.shake && !off.pp && off.t.includes('কিছু টাকা দিলেন') && off.cash.includes('পুরো টাকা পেলাম'), `empty bill: off, the hint shakes · "${off.t}" · "${off.cash}"`);
  await fill();
  const dock = await p.evaluate(() => { const q = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return { t: r.top, b: r.bottom, h: Math.round(r.height), w: Math.round(r.width) }; }; const dk = q('.sell-dock'); const bd = document.querySelector('.sell-body').getBoundingClientRect(); return { part: q('#sellPart'), hold: q('#holdBill'), dock: dk, total: document.querySelector('#sTotal').textContent, rows: [...document.querySelectorAll('.ci')].map((r) => r.getBoundingClientRect()).filter((r) => r.top >= document.querySelector('.sell-stick').getBoundingClientRect().bottom - 1 && r.bottom <= dk.t + 1 && r.top >= bd.top).length }; });
  await p.screenshot({ path: path.join(OUT, 'b126-dock-640.png') });
  must(dock.total === '৳৫০০', 'the bill is ৳500');
  must(dock.part.h >= 52 && dock.part.w >= 320 && dock.hold.h >= 44, `the button ${dock.part.w}×${dock.part.h}, "পরে করব" ${dock.hold.h}px tall; the dock ${dock.dock.h}px`);
  must(dock.rows >= 1, `360×640 with 3 items: ${dock.rows} full item row(s) above the dock`);
  await p.setViewportSize({ width: 360, height: 780 }); await sleep(300);
  await p.screenshot({ path: path.join(OUT, 'b126-1-dock.png') });

  step('A2 · the sheet: chips, own keys, the split, ফেরত, পুরো; Back keeps the bill');
  must(JSON.stringify(await p.evaluate(() => [50000, 8500, 185000].map((x) => window.__flPartChips(x)))) === '[[100,200,300,400],[20,40,50,80],[500,1000,1500,1800]]', 'chips: ৳500 → 100 200 300 400 · ৳85 → 20 40 50 80 · ৳1,850 → 500 1000 1500 1800');
  const odd = await p.evaluate(() => { const bad = []; for (let x = 100; x <= 6000000; x += x < 100000 ? 700 : 33300) { const c = window.__flPartChips(x); if (c.length > 4 || c.some((v) => v * 100 >= x || v <= 0 || v % 10) || c.some((v, i) => i && v <= c[i - 1])) bad.push(x); } return bad; });
  must(!odd.length, 'any bill: at most 4 round chips, all below the bill, in order');
  await p.click('#sellPart'); await p.waitForSelector('.gp-wrap'); await sleep(300);
  must(await p.evaluate(() => document.querySelector('#gpGo').disabled) && !(await p.evaluate(() => /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName))), 'nothing typed: the main button is off; no phone keyboard');
  await keys(['3', '00']);
  let P1 = await p.evaluate(() => { const a = document.querySelector('.gp-split .g'), b = document.querySelector('.gp-split .r'); return { amt: document.querySelector('#gpAmt').textContent, g: a.textContent, r: b.textContent, gw: a.offsetWidth, rw: b.offsetWidth, go: document.querySelector('#gpGo').innerText.trim(), on: document.querySelector('.gp-chips .on').textContent }; });
  must(P1.amt === '৳৩০০' && P1.g === 'পেলাম ৳৩০০' && P1.r === 'বাকি ৳২০০' && Math.abs(P1.gw / (P1.gw + P1.rw) - 0.6) < 0.02 && P1.on === '৳৩০০', `typed ৩০০: ${P1.g} (${P1.gw}px) | ${P1.r} (${P1.rw}px)`);
  must(P1.go === '৳৩০০ পেলাম · কার খাতায় ৳২০০ বাকি? ›', `no customer yet: "${P1.go}"`);
  await p.screenshot({ path: path.join(OUT, 'b126-2-sheet-nocust.png') });
  await keys(['bk', 'bk', 'bk', '4', '9', '0']);
  must(await p.evaluate(() => document.querySelector('.gp-split .r').offsetWidth / document.querySelector('.gp-split').offsetWidth >= 0.275), '৳490 of 500: the red side keeps its 28%');
  await p.evaluate(() => document.querySelector('[data-half]').click());
  must((await T('#gpAmt')) === '৳২৫০', 'অর্ধেক → ৳250');
  await keys(['5', '0', '0']); must((await T('#gpGo')) === '✓ পুরো ৳৫০০ ক্যাশ লিখুন', 'exactly the bill: "✓ পুরো ৳500 ক্যাশ লিখুন"');
  await keys(['bk', 'bk', 'bk', '6', '0', '0']); must((await T('.gp-split')) === 'ফেরত দিন ৳১০০', 'more than the bill: "ফেরত দিন ৳100"');
  await keys(['bk', 'bk', 'bk', '1', '2', '.', '5', '0', '9']); must((await T('#gpAmt')) === '৳১২.৫০', 'a decimal point, two places');
  await keys(['bk', 'bk', 'bk', 'bk', 'bk', '3', '00']);
  await p.evaluate(() => history.back()); await sleep(400);
  const kept = await p.evaluate(() => ({ pp: !!document.querySelector('.gp-wrap'), dlg: document.querySelector('#dlg').open, n: document.querySelectorAll('.ci').length, paid: document.querySelector('#dlgForm').paid.value, chip: document.querySelector('[data-xp="paid"]').textContent, tot: document.querySelector('#sTotal').textContent }));
  must(!kept.pp && kept.dlg && kept.n === 3 && kept.tot === '৳৫০০' && Number(kept.paid) === 300 && kept.chip.includes('৩০০'), `Back: the bill as it was, "${kept.chip}" in step`);
  await p.click('#sellCash'); await p.waitForSelector('.gp-wrap');
  must((await T('#gpAmt')) === '৳৩০০' && !(await p.$('#toasts .toast.bad')), '"ক্যাশ" with less money typed: the sheet opens filled in, no error');

  step('A3 · who: "কার খাতায় লিখবেন?" with the two pills; one tap → one entry');
  const b0 = { t: await dayT(), due: await due(seed.c), st: await stockOf(seed.P.s), dr: await drawer(), n: (await entriesOf(seed.c)).length };
  await p.click('#gpGo'); await p.waitForSelector('.who-wrap'); await sleep(250);
  const W = await p.evaluate(() => ({ h: document.querySelector('#whoH').textContent, pills: [...document.querySelectorAll('.who-pills b')].map((b) => b.textContent), q: !!document.querySelector('#whoQuick'), nw: !!document.querySelector('#whoNew') }));
  must(W.h === 'কার খাতায় লিখবেন?' && W.pills.join('|') === 'বাকি ৳২০০|ক্যাশ পেলাম ৳৩০০' && W.q && W.nw, `"${W.h}" · ${W.pills.join(' · ')}`);
  await p.screenshot({ path: path.join(OUT, 'b126-3-who.png') });
  await p.evaluate(() => { [...document.querySelectorAll('.who-card')].find((x) => x.textContent.includes('সালমা')).click(); });
  await p.waitForSelector('.feel-ov.part'); await sleep(250);
  const card = await T('.feel-card');
  await p.screenshot({ path: path.join(OUT, 'b126-4-card.png') });
  must(card.includes('৳৫০০ বিক্রি হলো') && card.includes('ক্যাশ পেলাম ৳৩০০') && card.includes('বাকি থাকল ৳২০০') && /সালমা বেগমের মোট বাকি ৳৯০০/.test(card) && card.includes('ফেরত নিন'), `the ✓ card: "${card}"`);
  must(await p.evaluate(() => getComputedStyle(document.querySelector('.feel-ov')).pointerEvents === 'none' && !document.querySelectorAll('.ci').length), 'it does not block the next sale (the bill is empty and ready)');
  const es = await entriesOf(seed.c), e1 = es.find((x) => x.type === 'sale' && x.total === 50000);
  must(es.length === b0.n + 1 && e1.paid === 30000 && !es.some((x) => x.type === 'payment'), 'ONE entry { total 500, paid 300 }, no separate payment');
  const a1 = { t: await dayT(), due: await due(seed.c), st: await stockOf(seed.P.s), dr: await drawer() };
  must(a1.due === 90000 && b0.due === 70000, 'সালমা owes ৳900 (was ৳700)');
  must(a1.t.cashFromSales - b0.t.cashFromSales === 30000 && a1.t.credit - b0.t.credit === 20000 && a1.t.billed - b0.t.billed === 50000, 'the day: total +500, cash +300, baki +200');
  must(a1.dr - b0.dr === 30000, `the cash drawer +300 (${b0.dr / 100} → ${a1.dr / 100})`);
  must(JSON.stringify(a1.st) !== JSON.stringify(b0.st) && Math.abs(Number(b0.st.qty != null ? b0.st.qty : b0.st) - Number(a1.st.qty != null ? a1.st.qty : a1.st)) === 2, `stock down once: চিনি −2 (${JSON.stringify(b0.st)} → ${JSON.stringify(a1.st)})`);

  step('A4 · Home right after saving = the same after a full reload');
  await p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; d.close(); });
  await p.waitForFunction((x) => document.querySelector('.ts-pill.cash').textContent.includes(x), bd(((a1.t.cashFromSales) / 100).toLocaleString('en-IN')), { timeout: 2500 }).catch(() => {}); await sleep(700);
  const now = await chips(); const quiet = await p.evaluate(() => window.__flQuiet().join());
  await p.screenshot({ path: path.join(OUT, 'b126-home.png') });
  const rowTxt = await p.evaluate((n) => { const r = [...document.querySelectorAll('#fdList .fdr')].find((x) => x.textContent.includes(n) && x.textContent.includes('২০০')); return r ? r.innerText.replace(/\s+/g, ' ') : ''; }, 'সালমা');
  must(rowTxt.includes('৳৫০০ এর মধ্যে ৳৩০০ দিয়েছেন') && /৳২০০/.test(rowTxt), `Home's list: "${rowTxt}"`);
  await p.reload(); await unlock(); await sleep(1500);
  const later = await chips();
  must(JSON.stringify(now) === JSON.stringify(later), `${now.total} · ${now.cash} · ${now.baki} — before the quiet refresh (${quiet}) and after a reload`);

  step('A5 · the khata line, the page picture, print and history say 500 / 300 / 900');
  const openKhata = async (id) => { await toTab('khata'); await p.waitForSelector('.kp-row'); await p.evaluate((cid) => { [...document.querySelectorAll('.kp-row')].find((x) => x.dataset.open === cid).querySelector('.kp-m').click(); }, id); await p.waitForSelector(`#kpg[data-kid="${id}"] .kp-page`); await sleep(700); };
  await openKhata(seed.c);
  const L = await p.evaluate((id) => { const r = document.querySelector(`.kpg-led .lr[data-ke="${id}"]`), c = (k) => r.querySelector(k).innerText.replace(/\s+/g, ' ').trim(); return { g: c('.c3'), p: c('.c4'), b: c('.c5'), w: c('.c2'), now: getComputedStyle(r.querySelector('.kq-now')).color, lines: window.__flKhata.pageInfo[0].lines }; }, e1.id);
  must(L.g === '৳৫০০' && L.p === '৳৩০০' && L.b === '৳৯০০' && L.w.endsWith('এখন দিলেন ৳৩০০'), `${L.g} | ${L.p} | ${L.b} · "${L.w}"`);
  must(L.lines === 2, 'it is ONE of the 10 lines');
  await p.screenshot({ path: path.join(OUT, 'b126-khata.png') });
  const pic = await p.evaluate(async (cid) => { const words = []; const o = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (x, ...a) { words.push(String(x)); return o.call(this, x, ...a); }; try { const b = await window.__flDraw.page(cid, 1); window.__pic = b; } finally { CanvasRenderingContext2D.prototype.fillText = o; } const fr = new FileReader(); const u = await new Promise((r) => { fr.onload = () => r(fr.result); fr.readAsDataURL(window.__pic.blob || window.__pic); }); return { words, u }; }, seed.c);
  fs.writeFileSync(path.join(OUT, 'b126-picture.png'), Buffer.from(pic.u.split(',')[1], 'base64'));
  must(['৳৫০০', '৳৩০০', '৳৯০০', 'এখন দিলেন ৳৩০০'].every((x) => pic.words.includes(x)), 'the page picture (the same one is sent and printed) has all four');
  await toTab('history').catch(() => {}); await p.evaluate(() => window.__fl.S && 0);
  const H = await p.evaluate(async (id) => { const h = await window.fl.call('svc.history', { from: Date.now() - 86400000, to: Date.now() + 60000 }); const x = (h.rows || h.list).find((r) => r.id === id); return { total: x.total, paid: x.paid, left: x.bk && x.bk.left }; }, e1.id);
  must(H.total === 50000 && H.paid === 30000 && H.left === 20000, 'history: 500 / 300 / 200');

  step('A6 · with the customer chosen: their real balance; undo takes all of it back');
  await openKhata(seed.c); await p.click('.kpg-give'); await p.waitForSelector('#sellPart'); await sleep(500); await p.click('[data-smode="items"]'); await fill();
  const u0 = { t: await dayT(), due: await due(seed.c), st: await stockOf(seed.P.s), dr: await drawer() };
  await p.click('#sellPart'); await p.waitForSelector('.gp-wrap'); await keys(['2', '00']); await p.waitForFunction(() => /হবে/.test((document.querySelector('#gpDue') || {}).textContent || ''));
  const cl = await T('.gp-cust'), go = await T('#gpGo');
  await p.screenshot({ path: path.join(OUT, 'b126-2-sheet.png') });
  must(cl.includes('সালমা বেগম') && cl.includes('আগের বাকি ৳৯০০ → হবে ৳১,২০০') && cl.includes('বদলান') && go === '✓ ৳২০০ পেলাম, ৳৩০০ বাকি লিখুন', `"${cl}" · "${go}"`);
  await p.evaluate(() => { const b = document.querySelector('#gpGo'); b.click(); b.click(); });
  await p.waitForSelector('.feel-ov.part');
  must((await dayT()).sales === u0.t.sales + 1 && (await due(seed.c)) === 120000, 'a double tap saves once');
  await p.evaluate(() => document.querySelector('.feel-undo').click()); await sleep(1200);
  const u1 = { t: await dayT(), due: await due(seed.c), st: await stockOf(seed.P.s), dr: await drawer() };
  must(u1.due === u0.due && u1.t.cashFromSales === u0.t.cashFromSales && u1.t.credit === u0.t.credit && u1.dr === u0.dr && JSON.stringify(u1.st) === JSON.stringify(u0.st), 'ফেরত নিন: cash, baki, the drawer and stock are all back');

  step('A7 · discount and rounding; the whole bill; more than the bill');
  await F('svc.saveSettings', { key: 'counter', value: { roundTo: '500' } }); await p.reload(); await unlock();
  await openSell('items'); await fill();
  await p.evaluate(() => { const f = document.querySelector('#dlgForm'); f.discount.value = '12'; f.discount.dispatchEvent(new Event('input', { bubbles: true })); });
  const totTxt = await T('#sTotal');
  await p.click('#sellPart'); await p.waitForSelector('.gp-wrap'); must((await T('.gp-tot b')) === totTxt && totTxt === '৳৪৯০', `৳500 − 12, rounded: the sheet has ${totTxt}`);
  await keys(['1', '00']); await p.click('#gpGo'); await pickWho('রফিক'); await p.waitForSelector('.feel-ov.part');
  let er = (await entriesOf(seed.r))[0]; must(er.total === 49000 && er.paid === 10000 && er.discount === 1200 && er.roundoff === 200, 'saved { 490, paid 100, discount 12, round +2 }');
  await F('svc.saveSettings', { key: 'counter', value: { roundTo: '0' } }); await p.reload(); await unlock();
  for (const [ks, name] of [[['5', '00'], 'exactly ৳500'], [['6', '00'], '৳600']]) {
    const t0 = await dayT(); await openSell('items'); await fill(); await p.click('#sellPart'); await p.waitForSelector('.gp-wrap'); await keys(ks); await p.click('#gpGo'); await p.waitForSelector('.feel-ov'); await sleep(300);
    const t1 = await dayT(); must(t1.cashFromSales - t0.cashFromSales === 50000 && t1.credit === t0.credit && t1.payments === t0.payments && !(await p.$('.feel-ov.part')), `${name}: a normal cash sale of ৳500`);
  }

  step('A8 · টাকা লিখুন: with a customer, and নাম ছাড়া বাকি; the baki limit sees only what remains');
  await openSell('amt'); await amtKeys(['5', '00']); await p.screenshot({ path: path.join(OUT, 'b126-amt.png') });
  await p.click('#sellPart'); await p.waitForSelector('.gp-wrap'); await keys(['3', '00']); await p.click('#gpGo'); await pickWho('করিম'); await p.waitForSelector('.feel-ov.part');
  er = (await entriesOf(seed.k))[0]; must(er.total === 50000 && er.paid === 30000 && er.method === 'cash' && (await due(seed.k)) === 20000, 'করিম: one entry { 500, paid 300 }, due ৳200');
  must((await T('#sTotal')) === '৳০', 'the calculator is empty for the next one');
  const q0 = await dayT(); await amtKeys(['5', '00']); await p.click('#sellPart'); await p.waitForSelector('.gp-wrap');
  must((await T('#gpAmt')) === '৳০', '(the next bill starts with nothing typed)');
  await keys(['3', '00']); await p.click('#gpGo'); await p.waitForSelector('#whoQuick'); await p.fill('#whoTag', 'লাল জামা'); await p.click('#whoQuick'); await p.waitForSelector('.feel-ov.part');
  const q1 = await dayT(); must(q1.cashFromSales - q0.cashFromSales === 30000 && q1.credit - q0.credit === 20000 && q1.sales - q0.sales === 1, `নাম ছাড়া: cash +300, baki +200, one sale · "${await T('.feel-card')}"`);
  await F('svc.updateCustomer', { id: seed.k, creditLimit: 50000 }); await sleep(600);
  await amtKeys(['6', '00']); await p.click('#sellPart'); await p.waitForSelector('.gp-wrap'); await keys(['4', '00']); await p.click('#gpGo'); await pickWho('করিম'); await p.waitForSelector('.feel-ov.part');
  must((await due(seed.k)) === 40000, 'limit ৳500, owes ৳200, bill ৳600, gives ৳400: only the ৳200 counts → saved');
  await sleep(300); await amtKeys(['6', '00']); await p.click('#sellPart'); await p.waitForSelector('.gp-wrap'); await keys(['3', '00']); await p.click('#gpGo'); await pickWho('করিম'); await p.waitForSelector('.lim-wrap');
  const lm = await T('.lim-sheet'); must(lm.includes('+৳৩০০') && lm.includes('কত দিলেন বদলান'), 'over it: the limit sheet, with the remaining ৳300 only');
  const d0x = await due(seed.k), s0x = (await dayT()).sales; await p.click('#limCash'); await sleep(250);
  must((await p.$('.gp-wrap')) && !(await p.$('.lim-wrap')) && (await due(seed.k)) === d0x && (await dayT()).sales === s0x && (await T('#gpAmt')) === '৳৩০০', 'its first button goes back to the part-pay sheet (no full cash sale)');
  await p.click('#gpGo'); await pickWho('করিম'); await p.waitForSelector('.lim-wrap'); await p.click('#limAny'); await p.waitForSelector('.feel-ov.part');
  must((await due(seed.k)) === 70000, '"তবুও বাকি দিন": saved, ৳700');
  // an advance
  await F('svc.createPayment', { customerId: seed.k, amount: 100000, method: 'cash' }); await F('svc.updateCustomer', { id: seed.k, creditLimit: 0 }); await openKhata(seed.k); await p.click('.kpg-give'); await p.waitForSelector('#sellPart'); await sleep(500); await p.click('[data-smode="amt"]'); await amtKeys(['5', '00']); await p.click('#sellPart'); await keys(['3', '00']); await p.waitForFunction(() => /আগাম/.test((document.querySelector('#gpDue') || {}).textContent || ''));
  must((await T('#gpDue')) === 'আগাম ৳৩০০ ছিল → আগাম থাকবে ৳১০০', `an advance: "${await T('#gpDue')}"`);
  await p.evaluate(() => document.querySelector('.gp-wrap').__close());

  // ================= B: the photo =================
  await p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; if (d.open) d.close(); });
  await p.evaluate(() => {
    try { localStorage.setItem('fl.camWhy', '1'); } catch (e) { /* */ }
    window.__draw = (w, h, c) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'); for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) { g.fillStyle = `hsl(${(x * 7 + y * 3 + c * 90) % 360} 60% ${30 + ((x * y) % 50)}%)`; g.fillRect(x, y, 8, 8); } return cv; };
    window.__tracks = []; const md = navigator.mediaDevices;
    md.getUserMedia = async (q) => { window.__gum = (window.__gum || 0) + 1; window.__gumQ = q; if (window.__camNo) throw Object.assign(new Error('no'), { name: 'NotAllowedError' }); const cv = window.__draw(1280, 960, 1); const st = cv.captureStream(10); const g = cv.getContext('2d'); const t = setInterval(() => { g.fillStyle = '#345'; g.fillRect(0, 0, 8, 8); }, 60); st.getTracks().forEach((x) => { window.__tracks.push(x); }); setTimeout(() => clearInterval(t), 20000); return st; };
    window.__flPickImage = async () => { window.__picked = (window.__picked || 0) + 1; return window.__draw(900, 1600, 2).toDataURL('image/jpeg', 0.95); };
  });
  const jpgSize = (u) => p.evaluate((x) => new Promise((r) => { const i = new Image(); i.onload = () => r([i.naturalWidth, i.naturalHeight]); i.src = x; }), u);
  const raw = (id) => p.evaluate(async (x) => { const c = (await window.fl.call('svc.getCustomer', { id: x })).customer; const f = (await window.fl.call('svc.faces')).find((y) => y.id === x) || {}; return { ...c, sface: f.sface && f.sface.length ? f.sface : null, descriptors: f.descriptors && f.descriptors.length ? f.descriptors : null }; }, id);
  step('B1 · নতুন কাস্টমার: the photo on top, "ক্যামেরাকে চেনান" below and off; the camera; Back');
  await toTab('khata'); await p.click('#kpNew'); await p.waitForSelector('#knPhoto .cp-b'); await sleep(500);
  const N0 = await p.evaluate(() => { const y = (q) => { const e = document.querySelector(q); return e ? Math.round(e.getBoundingClientRect().top) : null; }; return { c: document.querySelector('.cp-c').offsetWidth, b: [...document.querySelectorAll('#knPhoto .cp-b')].map((x) => x.innerText.trim()), note: document.querySelector('#knPhoto .cp-note').textContent, ph: y('#knPhoto'), nm: y('[name=name]'), pg: y('[name=pageno]'), fc: y('#knFace'), sw: (document.querySelector('#knFace') || { getAttribute() {} }).getAttribute('aria-checked') }; });
  must(N0.c === 88 && N0.b.join() === 'ছবি তুলুন,গ্যালারি' && N0.ph < N0.nm && N0.fc > N0.pg && N0.sw === 'false', `an 88px circle, ${N0.b.join(' / ')}; the recognition switch below the fields, off`);
  must(N0.note === 'ছবি শুধু এই ফোনে থাকে, অনলাইনে যায় না।', N0.note);
  await p.screenshot({ path: path.join(OUT, 'b126-p1-add.png') });
  await p.fill('[name=name]', 'নাসিমা'); await p.fill('[name=phone]', '01799000001');
  await p.click('#knPhoto .cp-b.amber'); await p.waitForFunction(() => { const s = document.querySelector('.cph-s'); return s && !s.disabled; }); await sleep(300);
  must(await p.evaluate(() => window.__gumQ.video.facingMode.ideal === 'environment' && document.querySelector('.cph h2').textContent === 'কাস্টমারের ছবি' && /বলে ছবি তুলুন/.test(document.querySelector('.cph-h p').textContent) && window.__fl.S.scanPause === true), 'the back camera; Home\'s recognition camera is paused');
  await p.screenshot({ path: path.join(OUT, 'b126-p2-camera.png') });
  await p.evaluate(() => history.back()); await sleep(400);
  must(await p.evaluate(() => !document.querySelector('.cph') && window.__tracks.every((x) => x.readyState === 'ended') && document.querySelector('#dlg').open && document.querySelector('[name=name]').value === 'নাসিমা' && !window.__fl.S.scanPause), 'Back: the stream has ended, the form is as it was, the recognition camera goes on');
  await p.click('#knPhoto .cp-b.amber'); await p.waitForFunction(() => { const s = document.querySelector('.cph-s'); return s && !s.disabled; });
  await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  must(await p.evaluate(() => window.__tracks.every((x) => x.readyState === 'ended')), 'the app goes to the background: the stream has ended');
  await p.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
  await p.waitForFunction(() => { const s = document.querySelector('.cph-s'); return s && !s.disabled; }); await sleep(200);
  await p.click('.cph-s'); await p.waitForSelector('.cph-keep'); await sleep(200);
  must(await p.evaluate(() => window.__tracks.every((x) => x.readyState === 'ended')), 'the shutter: a preview with "আবার তুলুন" / "এই ছবি রাখুন", the camera is off');
  await p.screenshot({ path: path.join(OUT, 'b126-p2-preview.png') });
  await p.click('.cph-keep'); await p.waitForSelector('.cp-c.has'); await sleep(200);
  must((await p.evaluate(() => [...document.querySelectorAll('#knPhoto .cp-b')].map((x) => x.innerText.trim()).join())) === 'বদলান,সরান', 'the photo is in the circle, with বদলান / সরান');
  await p.screenshot({ path: path.join(OUT, 'b126-p3-photo.png') });
  await p.click('#knGo'); await p.waitForSelector('#kpg .kp-page'); await sleep(700);
  const nid = await p.evaluate(() => window.__fl.S.current); let N = await raw(nid);
  must(/^data:image\/jpeg;base64,/.test(N.photo) && N.photo.length <= 45000 && (await jpgSize(N.photo)).join() === '400,400', `kept: a 400×400 JPEG of ${N.photo.length} characters`);
  must(N.photo_own === 1 && !(N.descriptors || []).length && !(N.sface || []).length && !N.consent_at, 'photo_own = 1, no face codes, no consent_at');
  await p.screenshot({ path: path.join(OUT, 'b126-p4-header.png') });

  step('B2 · the camera refused → the phone\'s own picker; a tall gallery picture; the notebook header, large, change, remove');
  await p.evaluate(() => { window.__camNo = true; window.__clicked = []; HTMLInputElement.prototype.click = function () { window.__clicked.push([this.type, this.accept, this.getAttribute('capture')].join('|')); }; });
  await p.evaluate(() => { window.__camP = window.__flCustPhoto.camera(); }); await p.waitForFunction(() => window.__clicked.length);
  must(await p.evaluate(() => window.__clicked[0] === 'file|image/*|environment' && /ক্যামেরা খোলা গেল না/.test(document.querySelector('.cph-e').textContent)), 'refused: the picker opens, and the screen says so');
  await p.click('.cph [data-cp="gal"]'); await p.waitForSelector('.cph-keep'); await p.click('.cph-again'); await sleep(200); await p.evaluate(() => document.querySelector('.cph').__close()); await p.evaluate(() => { window.__camNo = false; });
  const g = await p.evaluate(async () => { const u = await window.__flCustPhoto.fromUrl(await window.__flPickImage()); return u; });
  must((await jpgSize(g)).join() === '400,400' && g.length <= 45000, `a 900×1600 gallery picture → 400×400, ${g.length} characters`);
  // EXIF orientation 6 (a phone held upright): 200×100 stored, red on its left → red on top
  const ex = await p.evaluate(async () => { const cv = document.createElement('canvas'); cv.width = 200; cv.height = 100; const x = cv.getContext('2d'); x.fillStyle = '#00f'; x.fillRect(0, 0, 200, 100); x.fillStyle = '#f00'; x.fillRect(0, 0, 100, 100); const b = Uint8Array.from(atob(cv.toDataURL('image/jpeg', 0.95).split(',')[1]), (c) => c.charCodeAt(0)); const e = [0xFF, 0xE1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4D, 0x4D, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]; const o = new Uint8Array(b.length + e.length); o.set(b.slice(0, 2)); o.set(e, 2); o.set(b.slice(2), 2 + e.length); let s = ''; o.forEach((c) => { s += String.fromCharCode(c); }); const u = await window.__flCustPhoto.fromUrl('data:image/jpeg;base64,' + btoa(s)); const i = new Image(); i.src = u; await i.decode(); const c2 = document.createElement('canvas'); c2.width = c2.height = 400; const y = c2.getContext('2d'); y.drawImage(i, 0, 0); return [[...y.getImageData(200, 20, 1, 1).data], [...y.getImageData(200, 390, 1, 1).data]]; });
  must(ex[0][0] > 200 && ex[1][2] > 200, 'the photo\'s rotation is respected');
  await openKhata(nid); await p.click('.kpg-ph'); await p.waitForSelector('.cpv img'); await sleep(250);
  must((await T('.cpv-n')).startsWith('নাসিমা · খাতা') && (await T('.cpv-b')) === 'ছবি বদলান ছবি সরান', `large: "${await T('.cpv-n')}"`);
  await p.screenshot({ path: path.join(OUT, 'b126-p5-large.png') });
  await p.click('.cpv [data-v="ch"]'); await p.waitForSelector('.cpc'); await sleep(250); await p.screenshot({ path: path.join(OUT, 'b126-p6-choice.png') }); await p.click('.cpc [data-c="gal"]'); await p.waitForFunction(() => !document.querySelector('.cp-dlg')); await sleep(600);
  const N2 = await raw(nid); must(N2.photo !== N.photo && N2.photo_own === 1, 'ছবি বদলান: the new one is kept');
  await p.click('.kpg-ph'); await p.waitForSelector('.cpv img'); await p.click('.cpv [data-v="del"]'); must(/সরাবেন\?/.test(await T('.cpv-b')) && !!(await raw(nid)).photo, 'ছবি সরান asks once');
  await p.click('.cpv [data-v="yes"]'); await p.waitForFunction(() => !document.querySelector('.cp-dlg')); await sleep(600);
  const N3 = await raw(nid); must(!N3.photo && !N3.photo_own && (await p.$('.kpg-ph .av.letter')), 'removed: the letter circle again');
  await p.click('.kpg-ph'); await p.waitForSelector('.cpc'); must(!(await p.$('.cpc [data-c="del"]')), 'the letter circle opens the camera / gallery choice (old customers too)');
  await p.click('.cpc [data-c="cam"]'); await p.waitForFunction(() => { const s = document.querySelector('.cph-s'); return s && !s.disabled; }); await sleep(200); await p.click('.cph-s'); await p.click('.cph-keep'); await p.waitForFunction(() => !document.querySelector('.cp-dlg')); await sleep(600);
  must((await raw(nid)).photo_own === 1, 'and the photo is saved');
  await toTab('khata'); await sleep(500); await p.screenshot({ path: path.join(OUT, 'b126-p7-list.png') });
  must(await p.evaluate((id) => !!document.querySelector(`.kp-row[data-open="${id}"] img.av`), nid), 'the খাতা list shows it');
  await p.evaluate((id) => document.querySelector(`.kp-row[data-open="${id}"] .av`).click(), nid); await p.waitForSelector(`#kpg[data-kid="${nid}"]`); must(!(await p.$('.cp-dlg')), 'in the list a tap on the photo still opens the khata');

  step('B3 · the small box in the picker');
  await openSell('amt'); await amtKeys(['5', '0']); await p.click('#sellBaki'); await p.waitForSelector('#whoNew'); must(await p.evaluate(() => !!document.querySelector('.who-card img.who-av')), 'the picker shows photos');
  await p.click('#whoNew'); await p.fill('#whoNewName', 'হাসান'); const cam = await p.evaluate(() => { const r = document.querySelector('#whoNewCam').getBoundingClientRect(); return [r.width, r.height]; }); must(cam[0] >= 44 && cam[1] >= 44, `a ${cam.map(Math.round).join('×')} camera button beside the name`);
  await p.click('#whoNewCam'); await p.click('.cpc [data-c="gal"]'); await p.waitForSelector('#whoNewCam.has'); await sleep(200); await p.screenshot({ path: path.join(OUT, 'b126-p8-whonew.png') });
  await p.click('#whoNewOk'); await p.waitForFunction(() => !document.querySelector('.who-wrap')); await sleep(800);
  const hs = await raw((await F('svc.listCustomers', {})).find((c) => c.name === 'হাসান').id); must(hs.photo_own === 1 && hs.photo.length <= 45000, 'saved with the photo, in the one call');
  await p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; if (d.open) d.close(); });

  step('B4 · the rules: removeFace, old face data, addFace, link, delete, a cashier');
  const V = (n) => Array.from({ length: 128 }, (_, i) => Math.sin(i * n) / 10), J = g, J2 = (await p.evaluate(() => window.__draw(400, 400, 5).toDataURL('image/jpeg', 0.3)));
  const mk = async (o) => (await F('svc.createCustomer', o)).id;
  const own = await mk({ name: 'ক', photo: J }), face = await mk({ name: 'খ', photo: J, sface: [V(1)], consent: true });
  const badP = await F('svc.setCustomerPhoto', { id: own, photo: 'data:image/png;base64,AAAA' }), bigP = await F('svc.setCustomerPhoto', { id: own, photo: 'data:image/jpeg;base64,' + 'A'.repeat(80001) }); must(badP.err && bigP.err && (await raw(own)).photo === J, 'only a JPEG within the limit is taken');
  let R = await raw(face); must(R.photo && !R.photo_own && R.consent_at, 'a photo that came with a face: photo_own is empty, as before');
  await F('svc.addFace', { id: own, sface: [V(2)], photo: J2, setPhoto: false, consent: true }); R = await raw(own); must(R.photo === J && R.photo_own === 1 && R.sface.length === 1, 'addFace, box not ticked: the plain photo stays');
  await F('svc.removeFace', { id: own }); R = await raw(own); must(R.photo === J && R.photo_own === 1 && !R.sface && !R.consent_at, 'removeFace keeps a plain photo');
  await F('svc.removeFace', { id: face }); must(!(await raw(face)).photo, '…and still deletes a face photo');
  await F('svc.addFace', { id: own, sface: [V(3)], photo: J2, setPhoto: true, consent: true }); R = await raw(own); must(R.photo === J2 && !R.photo_own, 'addFace, ticked: the face photo takes its place');
  const qk = (await F('svc.createQuickBaki', { amount: 5000, tag: 'টুপি' })).id; await F('svc.setCustomerPhoto', { id: qk, photo: J }); const to = await mk({ name: 'চ' }); await F('svc.mergeQuick', { fromId: qk, toId: to });
  R = await raw(to); must(R.photo === J && R.photo_own === 1, 'linking a nameless one: its plain photo goes over'); await F('svc.unmergeQuick', { fromId: qk }); must(!(await raw(to)).photo && (await raw(qk)).photo === J, '…and comes back with ফেরত নিন');
  await F('svc.deleteCustomer', { id: own }); const dl = await F('svc.photos', { ids: [own] }); must(!(dl[own] || {}).photo, 'deleting the customer deletes the photo');
  await F('svc.saveStaff', { name: 'রনি', role: 'cashier', pin: '4321' }); const staff = await F('svc.listStaff', {}); const rn = staff.find((s) => s.name === 'রনি').id;
  const lg = await F('auth.login', { staffId: rn, pin: '4321' }); must(!lg || !lg.err, '(a cashier logs in)');
  const c1 = await F('svc.createCustomer', { name: 'ছ', pageNo: 77 }), s1 = await F('svc.setCustomerPhoto', { id: c1.id, photo: J }), s2 = await F('svc.setCustomerPhoto', { id: c1.id, photo: J2 }), s3 = await F('svc.setCustomerPhoto', { id: c1.id, photo: '' });
  must(!s1.err && s2.err && s3.err, 'a cashier can add a first photo, not change or remove one');
  await F('auth.login', { staffId: staff.find((s) => s.role === 'owner').id, pin: '1234' });

  step('B5 · online backup and restore: no photo goes up; the phone\'s photos are still there after a restore');
  const had = await p.evaluate(async () => { const o = {}; for (const c of (await window.fl.call('svc.listCustomers')).filter((x) => x.has_photo)) o[c.id] = [(await window.fl.call('svc.getCustomer', { id: c.id })).customer.photo, c.photo_own]; return o; });
  const su = await F('cloud.setPassword', { password: 'khata-2026', remember: true }); must(!su || !su.err, 'online backup is on');
  { const BC = require('../../shared/backup-crypto.js'); const S = await p.evaluate(() => ({ uid: window.__cloud.uid(), b: window.__cloud.srv.users[window.__cloud.uid()].backups }));
    const [bid0, bk] = Object.entries(S.b).pop(); const parts = Object.keys(bk.parts).sort((x, y) => x - y).map((i) => ({ data: BC.unb64(bk.parts[i].data), iv: BC.unb64(bk.parts[i].iv) }));
    const plain = await BC.openChunks({ parts, sha256: bk.sha256, salt: bk.salt, iter: bk.iter, uid: S.uid, backupId: bid0 }, { password: 'khata-2026' });
    const SQLm = await require('../node_modules/sql.js')(), db = new SQLm.Database(plain), n = (q) => db.exec(q)[0].values[0][0];
    must(n('SELECT COUNT(*) FROM customers') > 5 && n("SELECT COUNT(*) FROM customers WHERE photo IS NOT NULL AND photo != ''") === 0 && !/data:image/.test(Buffer.from(plain).toString('latin1')), 'the backup, opened: the customers are there, not one photo'); db.close(); }
  const id0 = (await p.evaluate(async () => (await window.fl.call('cloud.list')))); const bid = ((id0.backups || id0)[0] || {}).id;
  await F('svc.updateCustomer', { id: nid, name: 'নাসিমা ২' });
  await p.evaluate((x) => { window.fl.call('cloud.restore', x).catch((e) => { window.__re = e.message; }); }, { id: bid, password: 'khata-2026' }); await sleep(4000); await unlock(); await sleep(800);
  const has = await p.evaluate(async () => { const o = {}; for (const c of (await window.fl.call('svc.listCustomers')).filter((x) => x.has_photo)) o[c.id] = [(await window.fl.call('svc.getCustomer', { id: c.id })).customer.photo, c.photo_own]; return o; });
  must((await raw(nid)).name === 'নাসিমা' && Object.keys(had).length >= 3 && JSON.stringify(has) === JSON.stringify(had), `restored (the name is the backup's); all ${Object.keys(had).length} photos on the phone are still here, plain ones still plain`);

  // ================= C: tips =================
  step('C · first khata open: never two tips at once; the page bar is not covered');
  await p.evaluate(async (id) => { for (let i = 0; i < 14; i++) await window.fl.call('svc.createSale', { customerId: id, amount: 1000 + i, paid: 0 }); localStorage.removeItem('fl.vnTip'); localStorage.removeItem('fl.kpSwipeHint2'); }, seed.r);
  await p.reload(); await unlock();
  await p.evaluate(() => { window.__two = 0; window.__seen = []; window.__cover = 0; const f = () => { const a = [...document.querySelectorAll('.vnf-tip, #kpHint, #vnlHint')].filter((x) => x.offsetHeight && !x.classList.contains('gone')); if (a.length > 1) window.__two++; for (const x of a) { const k = x.id || 'mic'; const l = window.__seen; if (!l.length || l[l.length - 1].k !== k) l.push({ k, at: performance.now() }); l[l.length - 1].to = performance.now(); const r = x.getBoundingClientRect(); for (const s of ['#kpPbar', '.kpg-give', '.kpg-got']) { const e = document.querySelector(s); if (!e || !e.offsetHeight) continue; const q = e.getBoundingClientRect(); if (r.left < q.right && r.right > q.left && r.top < q.bottom - 1 && r.bottom > q.top + 1) { window.__cover++; (window.__cw = window.__cw || []).push(k + s + [r.top, r.bottom, q.top, q.bottom].map(Math.round)); } } if (document.querySelector('dialog[open]')) window.__cover += 100; } requestAnimationFrame(f); }; f(); });
  await toTab('khata'); await p.waitForSelector('.kp-row'); await p.evaluate((cid) => { [...document.querySelectorAll('.kp-row')].find((x) => x.dataset.open === cid).querySelector('.kp-m').click(); }, seed.r); await p.waitForSelector('#kpg .kp-page');
  await p.waitForSelector('#kpHint', { timeout: 20000 }); await sleep(500); await p.screenshot({ path: path.join(OUT, 'b126-tip.png') });
  const amtCover = await p.evaluate(() => { const r = document.querySelector('#kpHint').getBoundingClientRect(); return [...document.querySelectorAll('.kp-page .lr[data-ke] div, .kp-foot b, .kpg-due b')].filter((e) => { const m = document.querySelector('#kpgMid').getBoundingClientRect(), q = e.getBoundingClientRect(); return e.textContent.includes('৳') && q.top < m.bottom - 1 && Math.min(q.bottom, m.bottom) > r.top + 1 && q.top < r.bottom; }).length; });
  must(amtCover === 0, 'the swipe tip sits above the page bar and covers no amount');
  await p.mouse.click(180, 300); await sleep(400); must(!(await p.$('#kpHint')), 'it goes at the first tap');
  { await p.evaluate(async () => { const m = document.querySelector('#kpgMid'); for (let i = 0; i < 10; i++) { m.scrollTop -= 60; await new Promise((r) => setTimeout(r, 60)); } }); await sleep(300); must(await p.evaluate(() => document.querySelector('#kpgHead').classList.contains('mini') || document.querySelector('#kpgMid').scrollHeight - document.querySelector('#kpgMid').clientHeight < 60), 'and the head still shrinks on the next scroll'); }
  const Q = await p.evaluate(() => ({ two: window.__two, cover: window.__cover, seen: window.__seen }));
  if (Q.cover || Q.two) console.log(await p.evaluate(() => JSON.stringify([...new Set(window.__cw || [])].slice(0, 6))));
  must(Q.two === 0 && Q.cover === 0, `never two at once, nothing covered [${Q.two} ${Q.cover}] (${Q.seen.map((x) => x.k).join(' → ')})`);
  for (let i = 1; i < Q.seen.length; i++) must(Q.seen[i].at - Q.seen[i - 1].to >= 1450, `${Math.round(Q.seen[i].at - Q.seen[i - 1].to)} ms between them`);

  step('D · layout: Bangla 360 light / dark / large text, English 320');
  const ids = { c: seed.c };
  const inside = (root) => p.evaluate((rs) => {
    const W = innerWidth, H = innerHeight, bad = [], k = document.documentElement.dataset.ts === 'l' ? 1.15 : 1;
    const R = document.querySelector(rs); if (!R) return ['no ' + rs];
    for (const e of R.querySelectorAll('button, input:not([type=hidden]), b, small, h2, h3, span, p')) {
      if (!e.offsetHeight || e.closest('.hidden') || e.closest('[aria-hidden="true"]')) continue;
      const r = e.getBoundingClientRect(), n = (e.id || e.className || e.tagName) + ':' + (e.innerText || '').slice(0, 18);
      if (r.left < -1 || r.right > W + 1) { if (!e.closest('.wq-chips, .sell-picks, .picks, #pickArea')) bad.push('off-screen ' + n); }
      if (/^(B|SMALL|H2|H3|P)$/.test(e.tagName) && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'visible' && !e.closest('#pickArea')) bad.push('cut ' + n);
      if (e.tagName === 'BUTTON' && !e.closest('#pickArea, .ci, .bill-links, .sell-top') && (r.height < 43.5 || r.width < 43.5)) bad.push(`small ${n} ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    void H; void k; return bad;
  }, root);
  const onScr = (sels) => p.evaluate((l) => l.filter((s) => { const e = document.querySelector(s); if (!e || !e.offsetHeight) return true; const r = e.getBoundingClientRect(); return r.top < -1 || r.bottom > innerHeight + 1; }), sels);
  await p.evaluate(() => { window.__flPickImage = async () => window.__pics; });
  for (const [ts, w, h, lang, th] of [['m', 360, 780, 'bn', 'light'], ['m', 360, 780, 'bn', 'dark'], ['m', 360, 640, 'bn', 'light'], ['l', 360, 780, 'bn', 'light'], ['l', 360, 640, 'bn', 'light'], ['m', 320, 640, 'en', 'light'], ['l', 320, 640, 'en', 'dark']]) {
    const tag = `${lang} ${w}×${h} ${th}${ts === 'l' ? ' large' : ''}`, fn = `${lang}-${th}-${w}-${h}-${ts}`;
    await p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; if (d.open) d.close(); document.querySelectorAll('.cp-dlg').forEach((x) => x.__close && x.__close()); }); await setTS(ts, w, h, lang, th);
    const shot = (n) => p.screenshot({ path: path.join(OUT, `b126-t-${fn}-${n}.png`) });
    let bad = [];
    for (const m of ['amt', 'items']) {
      await openSell(m); if (m === 'amt') await amtKeys(['1', '2', '5', '0']); else await p.evaluate(() => { const b = document.querySelector('#pickArea button'); if (b) b.click(); }); await sleep(300);
      bad = bad.concat((await inside('.sell-dock')).map((x) => m + ': ' + x), (await onScr(['#sellCash', '#sellBaki', '#sellPart', '#sTotal'].concat(m === 'items' ? ['#holdBill'] : []))).map((x) => m + ' off: ' + x)); await shot('dock-' + m);
      if (m === 'items') { const n = await p.evaluate(() => { const dk = document.querySelector('.sell-dock').getBoundingClientRect().top; const b = document.querySelector('.sell-body'); b.scrollTop = 1e6; const st = document.querySelector('.sell-stick').getBoundingClientRect().bottom; return [...document.querySelectorAll('.ci')].filter((r) => { const q = r.getBoundingClientRect(); return q.bottom <= dk + 1 && q.top >= Math.min(st, dk - 60) - 60; }).length; }); if (!n) bad.push('no item row above the dock'); }
    }
    await openSell('amt'); await amtKeys(['1', '8', '5', '0']); await p.click('#sellPart'); await p.waitForSelector('.gp-wrap'); await keys(['1', '2', '5', '0']); await sleep(350); await p.evaluate((c) => { document.querySelector('.gp-wrap').__close(); }, ids.c);
    await p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; d.close(); }); await openKhata(seed.c); await p.click('.kpg-give'); await p.waitForSelector('#sellPart'); await sleep(450); await p.click('[data-smode="amt"]'); await amtKeys(['1', '8', '5', '0']); await p.click('#sellPart'); await keys(['1', '2', '5', '0']); await p.waitForFunction(() => (document.querySelector('#gpDue') || {}).textContent); await sleep(350);
    bad = bad.concat((await inside('.gp-sheet')).map((x) => 'part: ' + x), (await onScr(['#gpGo', '#gpX', '#gpAmt', '[data-pk="0"]', '#gpSplit'])).map((x) => 'part off: ' + x)); await shot('part');
    await p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; d.close(); }); await toTab('khata'); await p.click('#kpNew'); await p.waitForSelector('#knPhoto .cp-b'); await sleep(500);
    bad = bad.concat((await inside('.kn')).map((x) => 'add: ' + x)); if (h >= 780 && ts === 'm') { const o = await p.evaluate(() => { const d = document.querySelector('#dlg'), g = document.querySelector('#knGo').getBoundingClientRect(); return [d.scrollHeight - d.clientHeight, Math.round(g.bottom - innerHeight)]; }); if (o[0] > 1 || o[1] > 0) bad.push('add: does not fit ' + o); } await shot('add');
    await p.click('#knPhoto .cp-b.amber'); await p.waitForFunction(() => { const s = document.querySelector('.cph-s'); return s && !s.disabled; }); await sleep(300);
    bad = bad.concat((await inside('.cph')).map((x) => 'camera: ' + x), (await onScr(['.cph-s', '[data-cp="gal"]', '[data-cp="flip"]', '.cph-f', '.cph-h', '.cph-x'])).map((x) => 'camera off: ' + x)); await shot('camera');
    await p.click('.cph-s'); await p.waitForSelector('.cph-keep'); bad = bad.concat((await inside('.cph')).map((x) => 'preview: ' + x), (await onScr(['.cph-keep', '.cph-again'])).map((x) => 'preview off: ' + x));
    await p.click('.cph-keep'); await sleep(200); await p.evaluate(() => document.querySelector('#dlg').close()); await openKhata(nid); await sleep(300);
    const mic = await p.evaluate(() => { const v = document.querySelector('.vnfab .vnf-b'); if (!v || !v.offsetHeight) return []; const r = v.getBoundingClientRect(); return [...document.querySelectorAll('#kpg button, .kpg-due b')].filter((e) => { const q = e.getBoundingClientRect(); return q.height && r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top; }).map((e) => e.className); });
    bad = bad.concat(mic.map((x) => 'mic over ' + x)); await shot('khata');
    await p.click('.kpg-ph').catch(() => bad.push('no photo in the header')); await p.waitForSelector('.cpv img', { timeout: 3000 }).catch(() => bad.push('no large photo')); bad = bad.concat((await inside('.cpv')).map((x) => 'large: ' + x), (await onScr(['.cpv-in'])).map((x) => 'large off: ' + x)); await p.evaluate(() => { const d = document.querySelector('.cpv'); if (d) d.__close(); });
    if (bad.length) { console.log('    ✗ ' + tag + ':', [...new Set(bad)].join(' | ')); global.__bad = (global.__bad || 0) + 1; } else ok(`${tag}: the dock (both ways), the part-pay sheet, the add sheet, the camera, the header and the large photo`);
  }
  must(!global.__bad, 'every layout is whole');
  if (errs.length) throw new Error("FAILED: console errors: " + errs.slice(0, 4).join(" | "));
  console.log("\nb126 PASSED");
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error("page errors:", global.__errs.slice(0, 5)); process.exit(1); });
