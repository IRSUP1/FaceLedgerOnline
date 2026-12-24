#!/usr/bin/env node
/*
 * b128 — the part-pay pad in the order of the Sell pad, "আগাম থেকে কাটা", the khata tag never cut.
 *   node test/b128.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-128-'));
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
  const row = (id) => F('svc.customerRow', { id });
  const due = async (id) => (await row(id)).due;
  const stockOf = (id) => p.evaluate(async (x) => { const v = (await window.fl.call('svc.stockLevels'))[x]; return Number(v && v.qty != null ? v.qty : v); }, id);
  const sales = (id) => p.evaluate(async (cid) => { const d = new Date(); d.setHours(0, 0, 0, 0); const h = await window.fl.call('svc.history', { from: 0, to: Date.now() + 60000, limit: 500 }); return (h.rows || h.list).filter((x) => x.type === 'sale' && (x.customerId || 'cash-sale') === cid).map((x) => ({ id: x.id, total: x.total, paid: x.paid, kind: x.kind, voided: !!x.voided, name: x.name })); }, id);
  const count = () => p.evaluate(async () => { const h = await window.fl.call('svc.history', { from: 0, to: Date.now() + 60000, limit: 500 }); return (h.rows || h.list).length; });
  const T = (q) => p.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, q);
  const drop = () => p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; if (d.open) d.close(); });
  const pill = async () => (await T('#sellCust .ckp-m')) || (await T('#sellCust')); // (without the letter circle)
  const amtKeys = async (s) => { for (const k of s) await p.evaluate((x) => document.querySelector(`[data-ak="${x}"]`).click(), k); };
  const calm = async () => { await p.evaluate(() => document.dispatchEvent(new Event('pointerdown', { bubbles: true }))); await sleep(200); }; // (the ✓ card goes)
  const total = () => p.evaluate(() => document.querySelector('#sTotal').textContent);


  step('0 · the shop: মধু ৳২০০; customers with an advance of ৳500 / ৳100, one with a baki, one with nothing');
  const seed = await p.evaluate(async () => {
    const f = window.fl.call; await f('usage.set', { on: false }).catch(() => {}); { const u = document.querySelector('#usageCard'); if (u) u.remove(); }
    const m = await f('svc.saveProduct', { name: 'মধু', nameBn: 'মধু', price: 20000, cost: 12000, unit: 'pcs' }); await f('svc.adjustStock', { productId: m.id, qty: 500 });
    const mk = (name, pageNo) => f('svc.createCustomer', { name, pageNo }).then((r) => r.id), o = { m: m.id };
    for (const [k, n, no, adv] of [['a', 'আগাম আলী', 1, 50000], ['b', 'রহিম মিয়া', 2, 10000], ['a2', 'জামাল', 3, 50000], ['b2', 'কামাল', 4, 10000], ['h', 'হাসিনা', 5, 33300], ['h2', 'হামিদা', 6, 7700], ['e', 'ইকবাল', 7, 15000], ['l', 'Greeen city Department Store', 8, 500000]]) { o[k] = await mk(n, no); await f('svc.createPayment', { customerId: o[k], amount: adv, method: 'cash' }); }
    o.c = await mk('সালমা বেগম', 9); await f('svc.createSale', { customerId: o.c, amount: 62000, paid: 0 }); o.z = await mk('নাসিমা', 10);
    return o;
  });
  await sleep(1500);
  const openSell = async (mode) => { await drop(); await toTab('counter'); await p.click('#nav .sellfab'); await p.waitForSelector('#sellCash'); await p.waitForFunction(() => document.querySelector('#sellCustBtn') && document.querySelector('#sellCustBtn').onclick); await sleep(450); await p.click(`[data-smode="${mode}"]`); await sleep(120); };
  const honey = async () => { await p.fill('#scan', 'মধু'); await p.waitForSelector('.rs'); await sleep(250); await p.evaluate(() => document.querySelector('.rs').click()); await sleep(200); };
  const bill = async (mode) => { if (mode === 'amt') await amtKeys(['1', '5', '5']); else await honey(); };
  const choose = async (n) => { await p.click('#sellCustBtn'); await p.waitForSelector('.ckw'); await sleep(150); await p.evaluate((x) => { [...document.querySelectorAll('.ckw-row')].find((b) => b.textContent.includes(x)).click(); }, n); await sleep(150); };
  const saved = async () => { await p.waitForSelector('.feel-ov', { timeout: 5000 }); await sleep(120); return T('.feel-line'); };
  const openKhata = async (id) => { await drop(); await toTab('khata'); await p.waitForSelector('.kp-row'); await p.evaluate((cid) => { [...document.querySelectorAll('.kp-row')].find((x) => x.dataset.open === cid).querySelector('.kp-m').click(); }, id); await p.waitForSelector(`#kpg[data-kid="${id}"] .kp-page`); await sleep(700); };


  const chooseId = async (id) => { await p.click('#sellCustBtn'); await p.waitForSelector('.ckw'); await sleep(150); await p.evaluate((x) => document.querySelector(`.ckw-row[data-wid="${x}"]`).click(), id); await sleep(150); };
  const two = async (mode) => { if (mode === 'amt') await amtKeys(['2', '0', '0']); else await honey(); }; // (a bill of ৳200)
  const partOpen = async () => { await p.click('#sellPart'); await p.waitForSelector('.gp-wrap'); await p.waitForFunction(() => !document.querySelector('#gpCust.hidden') ? (document.querySelector('#gpDue') || {}).textContent : true); };
  const pk = async (s) => { for (const k of s) await p.evaluate((x) => document.querySelector(`.gp-keys [data-pk="${x}"]`).click(), k); };
  const sheet = () => p.evaluate(() => ({ bar: [...document.querySelectorAll('#gpSplit b')].map((b) => [b.className, b.innerText.replace(/\s+/g, ' ').trim()]), go: document.querySelector('#gpGo').innerText.replace(/\s+/g, ' ').trim(), all: document.querySelector('.gp-sheet').innerText }));
  const card = async () => { await p.waitForSelector('.feel-ov', { timeout: 5000 }); await sleep(120); return p.evaluate(() => ({ boxes: [...document.querySelectorAll('.feel-two > span')].map((b) => [b.className, b.innerText.replace(/\s+/g, ' ').trim(), getComputedStyle(b).backgroundColor]), line: document.querySelector('.feel-line').textContent, all: document.querySelector('.feel-card').innerText.replace(/\s+/g, ' ') })); };
  const J = (x) => JSON.stringify(x);
  const last = async (id) => { const e = await p.evaluate(async (cid) => { const r = await window.fl.call('svc.getCustomer', { id: cid }); const s = r.entries.filter((x) => x.type === 'sale').sort((a, b) => b.created_at - a.created_at)[0]; return { total: s.total, paid: s.paid, method: s.method || null, customer: s.customer_id || cid, n: r.entries.length }; }, id); return e; };
  const hideAmt = (v) => F('local.set', { hideAmounts: v }).then((l) => p.evaluate((x) => { window.__fl.S.app.local = x; }, l));

  step('1 · the pad of "কিছু টাকা দিলেন" has the order of the Sell pad');
  await openSell('amt'); await amtKeys(['2', '0', '0', '0']);
  const byPos = (q, a) => p.evaluate(([s, at]) => { const rows = new Map(); for (const b of document.querySelectorAll(s)) { const r = b.getBoundingClientRect(), y = Math.round(r.top); let k = [...rows.keys()].find((v) => Math.abs(v - y) < 6); if (k == null) { k = y; rows.set(k, []); } rows.get(k).push([r.left, b.getAttribute(at), Math.round(r.width), Math.round(r.height)]); } return [...rows.entries()].sort((x, y) => x[0] - y[0]).map(([, v]) => v.sort((x, y) => x[0] - y[0])); }, [q, a]);
  const sellPad = (await byPos('.amt-keys [data-ak]', 'data-ak')).map((r) => r.map((x) => x[1])); await p.click('#sellPart'); await p.waitForSelector('.gp-wrap'); await sleep(350);
  const G = await byPos('.gp-keys [data-pk]', 'data-pk'), gp = G.map((r) => r.map((x) => x[1]));
  must(J(gp) === J([['7', '8', '9', 'bk'], ['4', '5', '6', '00', '.'], ['1', '2', '3', '0']]), `top to bottom: ${gp.map((r) => r.join(' ')).join(' / ')}`);
  must([0, 1, 2].every((i) => J(gp[i].slice(0, 3)) === J(sellPad[i].slice(0, 3))), 'the digits sit as on the Sell pad');
  const w1 = G[1][0][2]; must(G[0][3][2] > w1 * 1.9 && G[2][3][2] > w1 * 1.9 && new Set(G.flat().map((x) => x[3])).size === 1, `⌫ and ০ are two wide, every key ${G[0][0][3]}px high`);
  for (const k of ['1', '2', '5', '0']) { const b = await p.$(`.gp-keys [data-pk="${k}"]`); await b.scrollIntoViewIfNeeded(); await b.click(); } must((await T('#gpAmt')) === '৳১,২৫০', 'typing 1-2-5-0: ৳1,250');
  await p.evaluate(() => document.querySelector('.gp-keys [data-pk="bk"]').click()); must((await T('#gpAmt')) === '৳১২৫', '⌫ takes one away'); await p.screenshot({ path: path.join(OUT, 'b128-pad.png') });

  for (const mode of ['amt', 'items']) {
    const nm = mode === 'amt' ? 'টাকা লিখুন' : 'পণ্য বাছুন', A = mode === 'amt' ? seed.a : seed.a2, B = mode === 'amt' ? seed.b : seed.b2;
    step(`2 · ${nm}: an advance pays first`);
    await openSell(mode); await two(mode); await chooseId(A); await partOpen(); await pk(['5', '0']); let s = await sheet();
    must(J(s.bar) === J([['g', 'পেলাম ৳৫০'], ['a', 'আগাম থেকে ৳১৫০']]) && s.go === '✓ ৳৫০ পেলাম, ৳১৫০ আগাম থেকে', `advance 500, bill 200, 50 now: ${s.bar.map((x) => x[1]).join(' | ')} · "${s.go}"`);
    if (mode === 'amt') await p.screenshot({ path: path.join(OUT, 'b128-adv.png') });
    await p.click('#gpGo'); let k = await card(); if (mode === 'amt') await p.screenshot({ path: path.join(OUT, 'b128-card2.png') });
    must(k.boxes.length === 2 && k.boxes[0][1] === 'ক্যাশ পেলাম ৳৫০' && k.boxes[1][1] === 'আগাম থেকে কাটা ৳১৫০' && k.boxes[1][2] === 'rgb(229, 238, 253)' && !k.all.includes('বাকি'), `the card: ${k.boxes.map((x) => x[1]).join(' | ')} · ${k.line} — no "বাকি" on it`);
    must((await due(A)) === -35000, 'the balance: −350'); let e = await last(A); must(e.total === 20000 && e.paid === 5000 && e.method === 'cash' && e.customer === A, `saved as in b127: ${J(e)}`); await calm();

    await openSell(mode); await two(mode); await chooseId(B); await partOpen(); await pk(['5', '0']); s = await sheet();
    must(J(s.bar) === J([['g', 'পেলাম ৳৫০'], ['a', 'আগাম থেকে ৳১০০'], ['r', 'বাকি ৳৫০']]) && s.go === '✓ ৳৫০ পেলাম, ৳১০০ আগাম থেকে, ৳৫০ বাকি', `advance 100: ${s.bar.map((x) => x[1]).join(' | ')} · "${s.go}"`);
    await pk(['bk', 'bk']); s = await sheet(); must(J(s.bar.map((x) => x[1])) === J(['আগাম থেকে ৳১০০', 'বাকি ৳১০০']), 'nothing typed yet: the same, without the green'); await pk(['1', '5', '0']); s = await sheet(); must(J(s.bar.map((x) => x[1])) === J(['পেলাম ৳১৫০', 'আগাম থেকে ৳৫০']), '150 typed: all the rest from the advance'); await pk(['bk', 'bk', 'bk', '5', '0']);
    if (mode === 'amt') await p.screenshot({ path: path.join(OUT, 'b128-mix.png') });
    await p.click('#gpGo'); k = await card(); if (mode === 'amt') await p.screenshot({ path: path.join(OUT, 'b128-card3.png') });
    must(J(k.boxes.map((x) => x[1])) === J(['ক্যাশ পেলাম ৳৫০', 'আগাম থেকে ৳১০০', 'বাকি থাকল ৳৫০']) && k.line === `${mode === 'amt' ? 'রহিম মিয়ার' : 'কামালের'} মোট বাকি ৳৫০`, `three boxes: ${k.boxes.map((x) => x[1]).join(' | ')} · ${k.line}`);
    must((await due(B)) === 5000, 'the balance: +50'); e = await last(B); must(e.total === 20000 && e.paid === 5000 && e.method === 'cash' && e.customer === B, 'saved as in b127'); await calm();

    // no advance: b127's words
    const d0 = await due(seed.c); await openSell(mode); await two(mode); await chooseId(seed.c); await partOpen(); await pk(['5', '0']); s = await sheet();
    must(J(s.bar) === J([['g', 'পেলাম ৳৫০'], ['r', 'বাকি ৳১৫০']]) && s.go === '✓ ৳৫০ পেলাম, ৳১৫০ বাকি লিখুন', `no advance: ${s.bar.map((x) => x[1]).join(' | ')} · "${s.go}"`); await p.click('#gpGo'); k = await card();
    must(J(k.boxes.map((x) => x[1])) === J(['ক্যাশ পেলাম ৳৫০', 'বাকি থাকল ৳১৫০']) && k.line === `সালমা বেগমের মোট বাকি ${tk(d0 + 15000)}`, `the card as before: ${k.boxes.map((x) => x[1]).join(' | ')} · ${k.line}`); await calm();
    await openSell(mode); await two(mode); await chooseId(seed.z); await p.click('#sellBaki'); k = await card(); must(k.line.startsWith('বাকি · নাসিমা') && !k.boxes.length, `plain বাকি, no advance: "${k.line}"`); await calm();

    // plain baki: advance bigger (350 left), then smaller than the bill (150 left)
    await openSell(mode); await two(mode); await chooseId(A); must((await T('#sellBaki b')) === 'বাকি', 'the red button stays "বাকি"'); await p.click('#sellBaki'); k = await card();
    must(k.line === '৳২০০ আগাম থেকে কাটা' && !k.boxes.length && (await due(A)) === -15000, `plain বাকি, advance bigger: "${k.line}", balance −150`); e = await last(A); must(e.total === 20000 && e.paid === 0 && e.customer === A, 'saved as in b127'); await calm();
    await openSell(mode); await two(mode); await chooseId(A); await p.click('#sellBaki'); k = await card(); must(k.line === '৳১৫০ আগাম থেকে কাটা · ৳৫০ বাকি' && (await due(A)) === 5000, `advance smaller: "${k.line}", balance +50`); await calm();
  }

  step('3 · used up exactly; the real balance, not the screen; the balance not read yet');
  await openSell('amt'); await two('amt'); await chooseId(seed.e); await partOpen(); await pk(['5', '0']); await p.click('#gpGo'); let k = await card(); must(k.line === 'ইকবালের আগাম শেষ' && !k.all.includes('বাকি') && (await due(seed.e)) === 0, `advance 150, all of it used: "${k.line}"`); await calm();
  await F('svc.createPayment', { customerId: seed.e, amount: 10000, method: 'cash' }); await openSell('amt'); await two('amt'); await chooseId(seed.e); await partOpen(); await pk(['5', '0']); await F('svc.createPayment', { customerId: seed.e, amount: 20000, method: 'cash' });
  let s = await sheet(); must(s.bar.length === 3, 'the sheet still shows the advance of 100'); await p.click('#gpGo'); k = await card(); must(J(k.boxes.map((x) => x[1])) === J(['ক্যাশ পেলাম ৳৫০', 'আগাম থেকে কাটা ৳১৫০']) && (await due(seed.e)) === -15000, 'a payment of 200 came in meanwhile: the card goes by the real balance (৳150 from the advance)'); await calm();
  await openSell('amt'); await two('amt'); await chooseId(seed.e); await p.evaluate(() => { const o = window.fl.call; window.__o = o; window.fl.call = async (n, a) => { if (n === 'svc.checkLimit') await new Promise((r) => setTimeout(r, 900)); return o.call(window.fl, n, a); }; });
  await p.click('#sellPart'); await p.waitForSelector('.gp-wrap'); await pk(['5', '0']); s = await sheet(); const early = s.bar.map((x) => x[1]); await p.waitForFunction(() => document.querySelector('#gpSplit .a')); s = await sheet(); await p.evaluate(() => { window.fl.call = window.__o; });
  must(J(early) === J(['পেলাম ৳৫০', 'বাকি ৳১৫০']) && J(s.bar.map((x) => x[1])) === J(['পেলাম ৳৫০', 'আগাম থেকে ৳১৫০']), 'before the balance is read: as in b127; then corrected');

  step('4 · amounts hidden: the advance is not given away');
  await drop(); await hideAmt(true);
  for (const [id, adv, plain] of [[seed.h, ['৩৩৩', '১৫০', '১৮৩'], 0], [seed.h2, ['৭৭', '৭৩'], 0]]) {
    await openSell('amt'); await two('amt'); await chooseId(id); await partOpen(); await pk(['5', '0']); s = await sheet(); const at = await p.evaluate(() => document.querySelector('#gpSplit').innerHTML + document.querySelector('#gpDue').innerHTML + document.querySelector('#gpGo').innerHTML);
    const chips = await p.evaluate(() => [...document.querySelectorAll('.gp-chips button')].map((b) => b.textContent)); let txt = s.all; for (const c of chips) txt = txt.replace(c, '');
    must(adv.every((x) => !txt.includes(x) && !at.includes(x)) && s.bar.some((x) => x[1] === 'আগাম থেকে'), `the sheet: ${s.bar.map((x) => x[1]).join(' | ')} · "${s.go}"`);
    if (id === seed.h2) await p.screenshot({ path: path.join(OUT, 'b128-hid.png') });
    await p.click('#gpGo'); k = await card(); must(adv.every((x) => !k.all.includes(x)) && k.boxes[1][1].startsWith('আগাম থেকে'), `the card: ${k.all}`); await calm(); void plain;
  }
  await F('svc.createPayment', { customerId: seed.h2, amount: 14400, method: 'cash' }); await openSell('amt'); await two('amt'); await chooseId(seed.h2); await p.click('#sellBaki'); k = await card(); must(k.line === 'আগাম থেকে কাটা · ••• বাকি', `plain বাকি: "${k.line}"`); await calm();
  await hideAmt(false);

  step('5 · the khata line, the picture and the print');
  await F('svc.createSale', { customerId: seed.z, amount: 15500, paid: 15500, method: 'cash', amountName: 'টাকায় বিক্রি' }); await F('svc.createSale', { customerId: seed.z, amount: 1234500, paid: 1034500, method: 'cash', amountName: 'টাকায় বিক্রি' }); await F('svc.createSale', { customerId: seed.z, items: [{ productId: seed.m, name: 'মধু', qty: 2, price: 20000 }], paid: 40000, method: 'cash' });
  await F('svc.createSale', { customerId: seed.z, items: ['সুন্দরবনের খাঁটি মধু বড় বোতল', 'চিনিগুঁড়া চাল প্যাকেট', 'সরিষার তেল পাঁচ লিটার'].map((name) => ({ name, qty: 1, price: 10000 })), paid: 10000, method: 'cash' });
  const tags = () => p.evaluate(() => [...document.querySelectorAll('.kpg-led .kq-now')].map((e) => { const cs = getComputedStyle(e), r = e.getBoundingClientRect(), w = e.closest('.kw-t'), c = e.closest('.c2'), cr = c.getBoundingClientRect(), rg = document.createRange(); rg.selectNodeContents(e); const tr = rg.getBoundingClientRect(); return { t: e.textContent, bad: e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight + 1 || cs.textOverflow === 'ellipsis' || cs.webkitLineClamp !== 'none' || getComputedStyle(w).webkitLineClamp !== 'none' || w.scrollHeight > w.clientHeight + 1 && getComputedStyle(w).overflow !== 'visible' || tr.right > cr.right + 0.5 || r.bottom > cr.bottom + 0.5 || /…/.test(e.textContent) }; }));
  await openKhata(seed.z); let tg = await tags(); must(tg.length === 4 + 0 && tg.filter((x) => x.t === 'পুরো ক্যাশ').length === 2 && tg.some((x) => x.t === 'এখন দিলেন ৳১০,৩৪৫') && !tg.some((x) => x.bad), `360dp: ${tg.map((x) => x.t).join(' | ')}`); await p.screenshot({ path: path.join(OUT, 'b128-khata.png') });
  const pic = await p.evaluate(async (cid) => { const words = []; const o = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (x, ...a) { words.push(String(x)); return o.call(this, x, ...a); }; try { await window.__flDraw.page(cid, 1); } finally { CanvasRenderingContext2D.prototype.fillText = o; } return words; }, seed.z);
  must(pic.filter((x) => x === 'পুরো ক্যাশ').length === 2 && pic.includes('এখন দিলেন ৳১০,৩৪৫'), 'the page picture says the same');
  await p.evaluate(() => { window.__o2 = window.fl.call; window.__pr = []; window.fl.call = async (n, a) => { if (n === 'print.html') { window.__pr.push(a.html); return true; } return window.__o2.call(window.fl, n, a); }; });
  await p.evaluate(() => document.querySelector('[data-act="stmt"]').click()); await p.waitForSelector('#kprMonth'); await sleep(300); await p.click('#kprMonth'); await p.waitForSelector('#stPrint'); await sleep(800); await p.evaluate(() => document.querySelector('#stPrint').click()); await p.waitForFunction(() => window.__pr.length, null, { timeout: 9000 });
  const prn = await p.evaluate(() => { window.fl.call = window.__o2; return window.__pr[0]; }); must((prn.match(/পুরো ক্যাশ/g) || []).length === 2 && prn.includes('এখন দিলেন ৳১০,৩৪৫') && !prn.includes('পুরো টাকা দিয়েছেন'), 'the print too');

  step('6 · layout: the tags; three parts in the bar with big amounts; the card');
  for (const [ts, w, h, lang, th] of [['m', 360, 780, 'bn', 'light'], ['m', 360, 640, 'bn', 'dark'], ['l', 360, 780, 'bn', 'light'], ['l', 360, 640, 'bn', 'light'], ['m', 320, 640, 'en', 'light'], ['l', 320, 640, 'en', 'dark'], ['l', 320, 640, 'bn', 'light']]) {
    const tag = `${lang} ${w}×${h} ${th}${ts === 'l' ? ' large' : ''}`, fn = `${lang}-${th}-${w}-${h}-${ts}`; let bad = [];
    await drop(); await setTS(ts, w, h, lang, th); await openKhata(seed.z); tg = await tags(); if (tg.length !== 4) bad.push('tags ' + tg.length); bad = bad.concat(tg.filter((x) => x.bad).map((x) => 'tag cut: ' + x.t)); if (lang === 'en' && !tg.some((x) => x.t === 'Paid in full')) bad.push('no "Paid in full"'); await p.screenshot({ path: path.join(OUT, `b128-t-${fn}-khata.png`) });
    for (const [id, amt, give, n] of [[seed.b, ['2', '0', '0'], ['5', '0'], 3], [seed.l, ['1', '2', '3', '4', '5'], ['3', '4', '5', '6'], 3], [seed.l, ['4', '5', '0', '0'], ['1', '5', '0', '0'], 2]]) {
      const want = id === seed.b ? 10000 : 500000, now = await due(id); await F('svc.createPayment', { customerId: id, amount: want + now, method: 'cash' });
      await openSell('amt'); await amtKeys(amt); await chooseId(id); await partOpen(); await pk(give); await sleep(300); await p.screenshot({ path: path.join(OUT, `b128-t-${fn}-${amt.length}-${n}.png`) });
      bad = bad.concat(await p.evaluate((cnt) => { const o = [], sp = document.querySelector('#gpSplit'), sr = sp.getBoundingClientRect(), bs = [...sp.querySelectorAll('b')]; if (bs.length !== cnt) o.push('parts ' + bs.length); if (sr.left < 0 || sr.right > innerWidth + 0.5 || sp.scrollWidth > sp.clientWidth + 1) o.push('the bar is wider than the sheet ' + sp.scrollWidth + '/' + sp.clientWidth);
        for (const b of bs) { const r = b.getBoundingClientRect(); for (const i of b.querySelectorAll('i')) { const q = i.getBoundingClientRect(); if (q.left < r.left - 0.5 || q.right > r.right + 0.5 || q.top < sr.top - 0.5 || q.bottom > sr.bottom + 0.5) o.push('bar cut ' + i.textContent); } }
        const go = document.querySelector('#gpGo'), g = go.getBoundingClientRect(); if (g.bottom > innerHeight + 0.5 || g.top < 0 || go.scrollWidth > go.clientWidth + 1 || go.scrollHeight > go.clientHeight + 1) o.push('the button ' + Math.round(g.bottom)); const bd = document.querySelector('.gp-body'); if (bd.scrollHeight > bd.clientHeight + 1) o.push('SCROLL ' + (bd.scrollHeight - bd.clientHeight)); return o; }, n));
      await p.click('#gpGo'); await p.waitForSelector('.feel-ov'); await sleep(350); await p.screenshot({ path: path.join(OUT, `b128-t-${fn}-${amt.length}-${n}-card.png`) });
      bad = bad.concat(await p.evaluate((cnt) => { const o = [], c = document.querySelector('.feel-card').getBoundingClientRect(), bs = [...document.querySelectorAll('.feel-two > span')]; if (bs.length !== cnt) o.push('boxes ' + bs.length); for (const b of bs) { const r = b.getBoundingClientRect(); if (r.left < c.left || r.right > c.right || b.scrollWidth > b.clientWidth + 1) o.push('card cut ' + b.innerText); for (const x of b.children) if (x.tagName === 'B' && x.getClientRects().length && x.offsetHeight > parseFloat(getComputedStyle(x).fontSize) * 2) o.push('card number broken ' + x.textContent); } return o; }, n)); await calm();
    }
    const real = bad.filter((x) => !x.startsWith('SCROLL')), sc = bad.filter((x) => x.startsWith('SCROLL'));
    if (real.length) { console.log('    ✗ ' + tag + ':', [...new Set(real)].join(' | ')); global.__bad = (global.__bad || 0) + 1; } else ok(tag + (sc.length ? `  (the sheet scrolls: ${sc.join(', ')})` : ''));
  }
  must(!global.__bad, 'nothing is cut');
  if (errs.length) throw new Error("FAILED: console errors: " + errs.slice(0, 4).join(" | "));
  console.log("\nb128 PASSED");
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error("page errors:", global.__errs.slice(0, 5)); process.exit(1); });
