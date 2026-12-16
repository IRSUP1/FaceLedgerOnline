#!/usr/bin/env node
/*
 * b114 — hold a row (½ s) on Home's list or সব দেখুন to select several; Hide (no PIN) / Delete (one PIN, one
 *   transaction, the effect worked out first); ৳0 sales refused; the mic's default place (bottom-left, moved once);
 *   "↑ Today" at the bottom centre; the list's end clear of the + button.
 *   node test/b114.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-114-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };
const STOP = process.env.STOP || '';

/** A real, playable WAV (8 kHz, 8-bit mono): a soft tone that rises and falls, `sec` seconds long. */
function wav(sec) {
  const rate = 8000, n = Math.round(rate * sec), b = Buffer.alloc(44 + n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  for (let i = 0; i < n; i++) b[44 + i] = 128 + Math.round(20 * Math.sin(i / 9) * Math.sin((Math.PI * i) / n));
  return 'data:audio/wav;base64,' + b.toString('base64');
}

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

  const H0 = Date.now();
  step('seed: Greeen city owes ৳4,130 (old baki ৳2,580, Liquid gur ৳1,050, ghee ৳700, collected ৳110 + ৳90); Shakil vai ৳450');
  const SD = await p.evaluate(async () => {
    const f = window.fl.call, id = (r) => r.id || r.entryId;
    const g = await f('svc.createCustomer', { name: 'Greeen city Department', phone: '01878552455' });
    const sh = await f('svc.createCustomer', { name: 'Shakil vai Product maker', phone: '01878552466' });
    const old = await f('svc.createSale', { customerId: g.id, items: [{ name: 'old baki', qty: 1, price: 258000 }], paid: 0, method: 'cash' });
    const ghee = await f('svc.createSale', { customerId: g.id, items: [{ name: 'ghee 250 gm', qty: 1, price: 70000 }], paid: 0, method: 'cash' });
    const shk = await f('svc.createSale', { customerId: sh.id, items: [{ name: '80 gm honey nut and seeds', qty: 1, price: 45000 }], paid: 0, method: 'cash' });
    const p90 = await f('svc.createPayment', { customerId: g.id, amount: 9000, method: 'cash' });
    const p110 = await f('svc.createPayment', { customerId: g.id, amount: 11000, method: 'cash' });
    const gur = await f('svc.createSale', { customerId: g.id, items: [{ name: 'Liquid gur', qty: 1.5, price: 70000, unit: 'kg' }], paid: 0, method: 'cash' });
    const due = (await f('svc.listCustomers')).find((c) => c.id === g.id).due;
    return { g: g.id, sh: sh.id, old: id(old), ghee: id(ghee), shk: id(shk), p90: id(p90), p110: id(p110), gur: id(gur), due };
  });
  must(SD.due === 413000 && SD.ghee && SD.p90 && SD.p110, `seeded (due ৳${SD.due / 100})`);
  const row = (id, where = 'home') => (where === 'home' ? `#fdList [data-fid="${id}"]` : `#hvList [data-he="${id}"]`);
  const hold = async (sel, ms = 650, moveBy = 0) => { const b = await (await p.$(sel)).boundingBox(); const x = b.x + b.width / 2, y = b.y + b.height / 2; await p.mouse.move(x, y); await p.mouse.down(); if (moveBy) { await sleep(150); await p.mouse.move(x, y + moveBy, { steps: 4 }); } await sleep(ms); await p.mouse.up(); await sleep(250); };
  const SEL = () => p.evaluate(() => window.__flSel.get());
  await setTS('m', 360, 780, 'en', 'light'); await toTab('khata'); await toTab('counter'); await sleep(800);

  step('A1 · hold ½ s selects; a short tap opens the pop-up; a scroll during the hold does not');
  await hold(row(SD.p110), 150); await sleep(500); // short: a tap
  must(!(await SEL()), 'a short press: no selection');
  const popped = await p.evaluate(() => !!(document.querySelector('#dlg[open]') || document.querySelector('.txf-wrap')));
  must(popped, 'a short tap opens the usual pop-up');
  const closeAll = async () => { await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); const w = document.querySelector('.txf-wrap'); if (w && w.__close) w.__close(); }); await p.waitForFunction(() => !document.querySelector('.txf-wrap') && !document.querySelector('#dlg[open]') && !document.documentElement.classList.contains('txf-on'), null, { timeout: 5000 }); await sleep(300); };
  await closeAll();
  await hold(row(SD.p110), 650, 30);
  must(!(await SEL()), 'moving the finger 30 px during the hold: no selection');
  await closeAll(); // (a mouse let go on the same row is a click — a finger that scrolled is not)
  await hold(row(SD.p110));
  let s1 = await SEL();
  must(s1 && s1.ids.length === 1 && s1.ids[0] === SD.p110, 'hold ½ s: selection mode, that row selected');
  must(!(await p.evaluate(() => !!(document.querySelector('#dlg[open]') || document.querySelector('.txf-wrap')))), 'the hold opened no pop-up');
  await sleep(300);
  await p.screenshot({ path: path.join(OUT, 'b114-1-one.png') });
  await p.click(row(SD.p90)); await p.click(row(SD.ghee)); await sleep(300);
  s1 = await SEL();
  must(s1.ids.length === 3, `taps add rows: ${s1.ids.length} selected`);
  await p.screenshot({ path: path.join(OUT, 'b114-2-three.png') });
  await p.click('#selDel'); await p.waitForSelector('#dlg[open] .sd'); await sleep(500);
  await p.screenshot({ path: path.join(OUT, 'b114-3-delete.png') });
  const pv = await p.evaluate(() => window.__flSelPreview);
  const sdText = await p.evaluate(() => document.querySelector('#dlg .sd').innerText.replace(/\s+/g, ' '));
  must(pv.dues.length === 1 && pv.dues[0].before === 413000 && pv.dues[0].after === 363000 && /Greeen city Department owes ৳500 less \(৳4,130 → ৳3,630\)/.test(sdText), 'the sheet: "Greeen city Department owes ৳500 less (৳4,130 → ৳3,630)" — worked out before deleting');
  must(/Today's totals change/.test(sdText) && /Kept in the activity log/.test(sdText) && /Baki collected · Greeen city Department \+৳110/.test(sdText) && /Baki · ghee 250 gm · Greeen city Department ৳700/.test(sdText), 'the sheet lists the 3 entries and the effects');
  must(await p.evaluate(() => (window.fl.call('svc.listCustomers')).then((l) => l)).then((l) => l.find((c) => c.name === 'Greeen city Department').due) === 413000, 'the dry run wrote nothing (due still ৳4,130)');
  const audN = () => p.evaluate(async () => (await window.fl.call('svc.auditLog', { limit: 300 })).filter((r) => /^entry\.delete/.test(r.action)).length);
  const aud0 = await audN();
  const pin = async (code) => { await p.waitForSelector('#dlg[open] .txv-pad'); for (const k of [...code, 'ok']) await p.click(`#dlg .txv-pad [data-k="${k}"]`); };
  step('A5 · a failure on one entry deletes none, and says which');
  await p.evaluate((id) => { window.__flSelFailOn = id; }, SD.ghee);
  await p.click('#sdYes'); await pin('1234');
  await p.waitForFunction(() => /Nothing was deleted/.test((document.querySelector('#txvErr') || {}).textContent || ''), null, { timeout: 8000 });
  must(/Nothing was deleted: Greeen city Department · ৳700 could not be deleted/.test(await p.textContent('#txvErr')), `the message names it: "${await p.textContent('#txvErr')}"`);
  const still = await p.evaluate(async (ids) => { const h = await window.fl.call('svc.history', { from: 0, to: Date.now() + 864e5, type: 'all', q: '', offset: 0, limit: 200 }); return ids.map((id) => h.rows.some((r) => r.id === id)); }, [SD.p110, SD.p90, SD.ghee]);
  must(still.every(Boolean) && (await audN()) === aud0, 'none of the 3 was deleted; no log line written');
  await p.evaluate(() => { window.__flSelFailOn = null; document.querySelector('#dlg').close(); }); await sleep(400);
  must((await SEL()).ids.length === 3, 'the selection is still there');
  step('A5 · Delete 3: one PIN, one transaction; the result is what the sheet said');
  await p.click('#selDel'); await p.waitForSelector('#dlg[open] .sd'); await sleep(300);
  await p.click('#sdYes'); await pin('1234');
  await p.waitForFunction(() => !window.__flSel.get() && [...document.querySelectorAll('.toast')].some((x) => /3 deleted/.test(x.textContent)), null, { timeout: 8000 });
  await sleep(700);
  const after = await p.evaluate(async () => (await window.fl.call('svc.listCustomers')).find((c) => c.name === 'Greeen city Department').due);
  must(after === pv.dues[0].after, `owed ৳4,130 → ৳${after / 100} (as the sheet said)`);
  const lines = await p.evaluate(async () => (await window.fl.call('svc.auditLog', { limit: 300 })).filter((r) => /^entry\.delete/.test(r.action)).map((r) => r.action));
  must(lines.length - aud0 === 4 && lines.filter((x) => x === 'entry.delete_many').length === 1, `activity log: 3 "deleted" lines + 1 "3 entries deleted together" (${lines.length - aud0})`);
  must(await p.evaluate((ids) => ids.every((id) => !document.querySelector(`#fdList [data-fid="${id}"]`)), [SD.p110, SD.p90, SD.ghee]), 'the rows are gone from Home');
  await p.screenshot({ path: path.join(OUT, 'b114-4-deleted.png') });

  step('A4 · Hide 3 mixed rows: the info line by kind; totals unchanged; in See all as hidden; Undo');
  const cashId = await p.evaluate(() => [...window.__fl.S.feed.rows.values()].find((x) => x.type === 'sale' && x.cash).id);
  const tot0 = await p.evaluate(async () => { const [a, b] = [new Date().setHours(0, 0, 0, 0), new Date().setHours(24, 0, 0, 0)]; const r = await window.fl.call('svc.homeToday', { from: a, to: b }); return JSON.stringify(r.summary || r.sum || r.totals || {}); });
  await hold(row(SD.shk)); await p.click(row(cashId)); await p.click(row(SD.gur)); await sleep(300);
  const info = (await p.evaluate(() => [...document.querySelectorAll('#selBar .sel-info > span')].map((e) => e.textContent).join(' '))).replace(/\s+/g, ' ').trim();
  must(/^3 entries/.test(info) && /৳65 cash/.test(info) && /৳1,500 baki/.test(info) && !/collected/.test(info), `info line split by kind: "${info}"`);
  must(/Hide 3/.test(await p.textContent('#selHide')) && /Delete 3/.test(await p.textContent('#selDel')) && !(await p.$('#selDet')), '2+ selected: "Hide 3" · "Delete 3"');
  await p.click('#selHide');
  await p.waitForFunction(() => [...document.querySelectorAll('.act-bar')].some((x) => /3 hidden from Home · in See all/.test(x.textContent)), null, { timeout: 6000 }); await sleep(600);
  await p.screenshot({ path: path.join(OUT, 'b114-5-hidden.png') });
  must(await p.evaluate((ids) => ids.every((id) => !document.querySelector(`#fdList [data-fid="${id}"]`)), [SD.shk, cashId, SD.gur]), 'the 3 rows left Home');
  const tot1 = await p.evaluate(async () => { const [a, b] = [new Date().setHours(0, 0, 0, 0), new Date().setHours(24, 0, 0, 0)]; const r = await window.fl.call('svc.homeToday', { from: a, to: b }); return JSON.stringify(r.summary || r.sum || r.totals || {}); });
  must(tot1 === tot0, 'today\'s totals did not change');
  const hidLines = await p.evaluate(async () => (await window.fl.call('svc.auditLog', { limit: 300 })).filter((r) => r.action === 'entry.hide').length);
  must(hidLines === 3, `one activity-log line per hidden entry (${hidLines})`);
  await p.click('.act-bar .t-undo'); await sleep(1200);
  must(await p.evaluate((ids) => ids.every((id) => document.querySelector(`#fdList [data-fid="${id}"]`)), [SD.shk, cashId, SD.gur]), 'Undo: all 3 back on Home');
  // hide 2 again, then show them again from See all
  await hold(row(SD.shk)); await p.click(row(SD.gur)); await p.click('#selHide'); await sleep(900);
  await p.evaluate(() => window.__fl.S && document.querySelector('#fdSeeAll, .fd-seeall, #seeAllTx').click()); await p.waitForFunction(() => !document.querySelector('#v-history').classList.contains('hidden') && document.querySelector('#hvList [data-he]')); await sleep(600);
  must(await p.evaluate((ids) => ids.every((id) => { const r = document.querySelector(`#hvList [data-he="${id}"]`); return r && r.querySelector('.hv-hid'); }), [SD.shk, SD.gur]), 'See all: the hidden ones are there, marked hidden');
  await hold(row(SD.shk, 'hist')); await p.click(row(SD.gur, 'hist')); await sleep(300);
  must(/Unhide 2/.test(await p.textContent('#selHide')), `all selected hidden → "${(await p.textContent('#selHide')).replace(/\s+/g, ' ').trim()}"`);
  await p.click(row(cashId, 'hist')); await sleep(200);
  must(/Hide 1/.test(await p.textContent('#selHide')), 'mixed hidden + not hidden → "Hide 1" (only the rest)');
  await p.click(row(cashId, 'hist')); await sleep(200);
  await p.screenshot({ path: path.join(OUT, 'b114-6-seeall.png') });
  await p.click('#selHide'); await sleep(1200);
  must(await p.evaluate((ids) => ids.every((id) => { const r = document.querySelector(`#hvList [data-he="${id}"]`); return r && !r.querySelector('.hv-hid'); }), [SD.shk, SD.gur]), 'Unhide 2: back on Home (no longer marked hidden)');
  step('A2 · Select all / Clear; a filter keeps only the rows still shown; Back leaves selection');
  await hold(row(cashId, 'hist'));
  await p.click('#selAll'); await sleep(250);
  const all = await p.evaluate(() => ({ n: window.__flSel.get().ids.length, rows: [...document.querySelectorAll('#hvList [data-he]')].filter((r) => !r.classList.contains('voided')).length, lab: document.querySelector('#selAll').textContent }));
  must(all.n === all.rows && all.lab === 'Clear', `Select all: ${all.n} of ${all.rows} · the pill now reads "${all.lab}"`);
  await p.click('#selAll'); await sleep(300);
  must(!(await SEL()), '"Clear": selection ends');
  await toTab('counter'); await sleep(800);
  await hold(row(SD.shk)); await p.click(row(cashId)); await sleep(200);
  await p.click('#homeFeed [data-ftype="baki"]'); await sleep(1200);
  const f = await SEL();
  must(f && f.ids.length === 1 && f.ids[0] === SD.shk, 'Baki filter: the cash sale (not shown) dropped out; the baki row stays selected');
  await p.click('#homeFeed [data-ftype="all"]'); await sleep(1000);
  await p.evaluate(() => history.back()); await sleep(500);
  must(!(await SEL()) && !(await p.$('#selBar')), 'the phone\'s Back: selection mode ends');
  must(await p.evaluate(() => !document.querySelector('#v-counter').classList.contains('hidden')), 'and Home stays');
  step('A6 · staff without "delete": Delete faded, "Owner only"');
  await p.evaluate(() => { window.__permSave = window.__fl.S.app.permissions['entry.void']; window.__fl.S.app.permissions['entry.void'] = false; });
  await hold(row(SD.shk));
  must(await p.evaluate(() => { const b = document.querySelector('#selDel'); return b.classList.contains('faded') && /Owner only/.test(b.textContent) && getComputedStyle(b).opacity < 0.6; }), 'Delete faded, "Owner only"');
  await p.click('#selDel', { force: true }); await sleep(300); // (aria-disabled: a real tap still lands, and says why)
  must(!(await p.$('#dlg[open] .sd')) && await p.evaluate(() => [...document.querySelectorAll('.toast')].some((x) => /Only the owner can delete entries/.test(x.textContent))), 'a tap opens nothing; it says "Only the owner can delete entries"');
  must(!(await p.$eval('#selHide', (b) => b.disabled)), 'Hide still works for them');
  await p.click('#selX'); await sleep(300);
  await p.evaluate(() => { window.__fl.S.app.permissions['entry.void'] = window.__permSave; });

  step('A · English / Bangla, light / night, 320 / 360dp, normal / large text');
  for (const lang of ['en', 'bn']) for (const theme of ['light', 'dark']) for (const [w, h] of [[320, 640], [360, 780]]) for (const ts of ['m', 'l']) {
    const tag = `${lang} ${theme} ${w} ${ts}`;
    await setTS(ts, w, h, lang, theme); await toTab('khata'); await toTab('counter'); await sleep(700);
    await p.evaluate((id) => document.querySelector(`#fdList [data-fid="${id}"]`).scrollIntoView({ block: 'center' }), SD.shk); await sleep(300);
    await hold(row(SD.shk)); await p.click(row(SD.gur)); await sleep(400);
    const L = await p.evaluate(() => {
      const hd = document.querySelector('#selHead'), bar = document.querySelector('#selBar'), br = bar.getBoundingClientRect(), r = document.querySelector('#fdList .selr'), cs = getComputedStyle(r), tick = getComputedStyle(r, '::before');
      const cut = [...bar.querySelectorAll('b, small, .sel-info span'), ...hd.querySelectorAll('button, b')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow !== 'ellipsis').map((e) => e.textContent.trim());
      const nav = document.querySelector('#nav').getBoundingClientRect(), mic = document.querySelector('#vnFab:not(.hidden) .vnf-b');
      const mr = mic && mic.getBoundingClientRect();
      return { head: hd.querySelector('#selN').textContent, all: hd.querySelector('#selAll').textContent, hide: bar.querySelector('#selHide b').textContent, del: bar.querySelector('#selDel b').textContent, info: [...bar.querySelectorAll('.sel-info > span')].map((e) => e.textContent).join(' ').replace(/\s+/g, ' ').trim(),
        bg: cs.backgroundColor, tickBg: tick.backgroundColor, tickImg: tick.backgroundImage, cut, covers: br.top <= nav.top + 1 && br.bottom >= innerHeight - 1, micAbove: !mr || mr.bottom <= br.top + 1, barBg: getComputedStyle(bar).backgroundColor, delBg: getComputedStyle(bar.querySelector('#selDel')).backgroundColor, delCol: getComputedStyle(bar.querySelector('#selDel')).color };
    });
    const W = lang === 'en' ? { head: '2 selected', all: 'Select all', hide: 'Hide 2', del: 'Delete 2', info: /^2 entries .*৳1,500 baki/ } : { head: '২টি বাছাই', all: 'সব বাছুন', hide: '২টি লুকান', del: '২টি মুছুন', info: /^২টি লেনদেন .*৳১,৫০০ বাকি/ };
    must(L.head === W.head && L.all === W.all && L.hide === W.hide && L.del === W.del && W.info.test(L.info), `${tag}: "${L.head}" · "${L.all}" · "${L.hide}" · "${L.del}" · "${L.info}"`);
    must(!L.cut.length, `${tag}: nothing cut (${L.cut.join(' | ')})`);
    must(L.covers && L.micAbove, `${tag}: the bar covers the nav; the mic sits above it`);
    if (theme === 'light') must(/url\(/.test(L.tickImg) && L.bg === 'rgb(234, 240, 248)' && L.tickBg === 'rgb(30, 58, 95)' && L.delBg === 'rgb(253, 236, 236)' && L.delCol === 'rgb(201, 52, 43)', `${tag}: selected row #EAF0F8, navy tick, Delete light red`);
    else must(/url\(/.test(L.tickImg) && L.bg === 'rgb(31, 52, 89)' && L.delBg === 'rgb(58, 31, 34)' && L.delCol === 'rgb(255, 129, 120)', `${tag}: night: selected row #1F3459, Delete #3A1F22 / #FF8178`);
    if (ts === 'm' && w === 360) await p.screenshot({ path: path.join(OUT, `b114-sel-${lang}-${theme}.png`) });
    await p.click('#selX'); await sleep(350);
  }

  step('B · ৳0 sales: refused by the service, buttons off in Sell, old ones grey');
  await setTS('m', 360, 780, 'en', 'light');
  const z = await p.evaluate(async () => { try { await window.fl.call('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'cips', qty: 1, price: 0 }], paid: 0, method: 'cash' }); return 'saved'; } catch (e) { return e.code; } });
  must(z === 'zero_total', `svc.createSale with a ৳0 item → "${z}"`);
  await p.evaluate(async () => { await window.fl.call('svc.saveProduct', { name: 'cips', price: 0 }); });
  await toTab('counter'); await p.click('#nav [data-sell]'); await p.waitForSelector('#dlg[open] .sell2'); await sleep(300);
  if (await p.evaluate(() => document.querySelector('#dlg form').classList.contains('amt-mode'))) await p.click('[data-smode="items"]');
  await p.fill('#scan', 'cips'); await p.waitForSelector('.rs .rs-add'); await p.click('.rs .rs-add'); await p.fill('#scan', ''); await sleep(400);
  const sv = await p.evaluate(() => ({ np: (document.querySelector('#dlg .ci .ci-noprice') || {}).textContent, col: document.querySelector('#dlg .ci .ci-noprice') && getComputedStyle(document.querySelector('#dlg .ci .ci-noprice')).color, off: ['#sellCash', '#sellBaki'].every((s) => document.querySelector(s).classList.contains('off')) }));
  must(sv.np === 'Enter a price' && sv.col === 'rgb(201, 52, 43)' && sv.off, `Sell: "${sv.np}" in red on the item; Cash / Baki off while ৳0`);
  await p.click('#sellCash', { force: true }); await sleep(500); // (aria-disabled while ৳0: a tap only shakes the hint)
  must(await p.evaluate(async () => !(await window.fl.call('svc.history', { from: 0, to: Date.now() + 864e5, type: 'all', q: 'cips', offset: 0, limit: 20 })).rows.length), 'nothing saved');
  await p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; d.close(); }); await sleep(400);
  const zr = await p.evaluate(() => { const d = document.createElement('div'); d.innerHTML = window.__fl.feedRow({ id: 'z1', type: 'sale', total: 0, cash: true, items: [{ n: 'cips' }], at: Date.now(), day: '2026-12-16', method: 'cash' }); document.querySelector('#fdList').prepend(d); const r = d.firstElementChild; const o = { cls: r.className, amt: r.querySelector('.txr-amt').textContent, col: getComputedStyle(r.querySelector('.txr-amt')).color, op: getComputedStyle(r).opacity }; d.remove(); return o; });
  must(/zero/.test(zr.cls) && zr.amt === '৳0 — no price' && zr.col === 'rgb(138, 151, 168)' && +zr.op < 0.8, `an old ৳0 sale: grey, "${zr.amt}"`);

  step('C · the mic: bottom-left by default, moved there once, a drag is kept');
  const micAt = () => p.evaluate(() => { const b = document.querySelector('#vnFab .vnf-b'), r = b.getBoundingClientRect(), nav = document.querySelector('#nav').getBoundingClientRect(), fab = document.querySelector('#nav .sellfab .ni').getBoundingClientRect(); return { side: document.querySelector('#vnFab').dataset.side, left: Math.round(r.left), top: Math.round(r.top), bottom: Math.round(r.bottom), navTop: Math.round(nav.top), fabTop: Math.round(fab.top), local: window.__fl.S.app.local.vnPos114 }; });
  await toTab('counter'); await sleep(600);
  let M0 = await micAt();
  must(M0.side === 'l' && Math.abs(M0.left - 12) <= 1 && M0.bottom <= M0.navTop && M0.bottom >= Math.min(M0.navTop, M0.fabTop) - 40, `bottom-left: 12 dp from the left, just above the nav (${M0.left}, ${M0.bottom} / nav ${M0.navTop})`);
  await p.evaluate(async () => { await window.fl.call('local.set', { vnFabPos: { side: 'r', bottom: 300 }, vnPos114: false }); });
  await p.goto('file://' + APP); await unlock(); await sleep(1200);
  M0 = await micAt();
  must(M0.side === 'l' && Math.abs(M0.left - 12) <= 1 && M0.local === true, 'an existing user\'s saved place (right, higher up) moved to the new default once');
  await p.evaluate(() => { const b = document.querySelector('#vnfBtn'), r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, pointerId: 9, isPrimary: true, button: 0 }));
    for (let i = 1; i <= 8; i++) b.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x + i * 35, clientY: y - i * 25, pointerId: 9, isPrimary: true }));
    b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x + 280, clientY: y - 200, pointerId: 9, isPrimary: true, button: 0 })); });
  await sleep(900);
  const M1 = await micAt();
  await p.goto('file://' + APP); await unlock(); await sleep(1200);
  const M2 = await micAt();
  must(M1.side === 'r' && M2.side === 'r' && Math.abs(M2.top - M1.top) <= 2, `a drag is kept after a restart (right, top ${M1.top} → ${M2.top})`);
  await p.evaluate(async () => { await window.fl.call('local.set', { vnFabPos: { side: 'l' } }); }); await p.goto('file://' + APP); await unlock(); await sleep(1000);

  step('D/E · "↑ Today" at the bottom centre, never over an amount; the list end fully visible');
  await p.evaluate(async () => { const f = window.fl.call; const c = await f('svc.createCustomer', { name: 'Many rows' }); for (let i = 0; i < 26; i++) await f('svc.createSale', { customerId: c.id, items: [{ name: 'item ' + i, qty: 1, price: 10000 + i * 100 }], paid: 0, method: 'cash' }); });
  for (const [w, h, lang] of [[360, 780, 'en'], [320, 640, 'bn']]) {
    await setTS('m', w, h, lang, 'light'); await toTab('khata'); await toTab('counter'); await sleep(1200);
    await p.evaluate(() => { const v = (() => { let n = document.querySelector('#homeFeed'); while (n && n !== document.body) { const o = getComputedStyle(n).overflowY; if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight + 2) return n; n = n.parentElement; } return document.scrollingElement; })(); v.scrollTop = 900; v.dispatchEvent(new Event('scroll')); window.dispatchEvent(new Event('scroll')); }); await sleep(600);
    const T = await p.evaluate(() => {
      const b = document.querySelector('#fdTop'); if (!b || b.classList.contains('hidden')) return null;
      const r = b.getBoundingClientRect(), fab = document.querySelector('#nav .sellfab .ni').getBoundingClientRect();
      const amts = [...document.querySelectorAll('#fdList .txr-amt, #fdList .bk-r, #fdList .rm-pill')].map((e) => e.getBoundingClientRect()).filter((a) => a.height && a.bottom > 0 && a.top < innerHeight);
      const over = amts.some((a) => a.left < r.right && a.right > r.left && a.top < r.bottom && a.bottom > r.top);
      return { mid: Math.abs((r.left + r.right) / 2 - innerWidth / 2), above: r.bottom <= fab.top - 2, over, txt: b.textContent };
    });
    must(T && T.mid < 2 && T.above && !T.over, `${w} ${lang}: "↑ Today" at the bottom centre, above + Sell, over no amount (${JSON.stringify(T)})`);
    const scrolled = await p.evaluate(async () => { const v = (() => { let n = document.querySelector('#homeFeed'); while (n && n !== document.body) { const o = getComputedStyle(n).overflowY; if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight + 2) return n; n = n.parentElement; } return document.scrollingElement; })(); for (let i = 0; i < 12; i++) { v.scrollTop = v.scrollHeight; v.dispatchEvent(new Event('scroll')); await new Promise((r) => setTimeout(r, 250)); } return [v.id || v.tagName, v.scrollTop, v.scrollHeight - v.clientHeight]; });
    must(scrolled[1] > 300 && Math.abs(scrolled[1] - scrolled[2]) <= 2, `${w} ${lang}: scrolled to the very end of the list (${scrolled.join(' ')})`);
    await sleep(800);
    const E = await p.evaluate(() => {
      const end = document.querySelector('#fdEnd'), kids = [...end.children].filter((e) => e.offsetHeight), fab = document.querySelector('#nav .sellfab .ni').getBoundingClientRect(), nav = document.querySelector('#nav').getBoundingClientRect(), top = document.querySelector('#fdTop').getBoundingClientRect();
      const last = kids.length ? kids[kids.length - 1].getBoundingClientRect() : end.getBoundingClientRect();
      return { lastBottom: Math.round(last.bottom), fabTop: Math.round(fab.top), navTop: Math.round(nav.top), topTop: Math.round(top.top), what: kids.map((k) => k.textContent.trim()).join(' / ') };
    });
    must(E.lastBottom <= E.fabTop - 4 && E.lastBottom <= E.navTop, `${w} ${lang}: the list's end ("${E.what}") fully visible above + Sell (${E.lastBottom} ≤ ${E.fabTop})`);
  }
  step('E · a load that fails: logged (which call), "Didn\'t load — try again" fully visible, then it loads');
  await setTS('m', 360, 780, 'en', 'light'); await toTab('counter'); await sleep(800);
  await p.evaluate(() => { localStorage.removeItem('fl.errlog'); const o = window.fl.call; window.__flCallSave = o; window.fl.call = async (n, a) => { if (n === 'svc.homeFeed') throw { name: 'FaceLedgerError', message: 'test failure', code: 'test' }; return o(n, a); }; });
  await p.click('#homeFeed [data-ftype="sales"]'); await sleep(900);
  const R = await p.evaluate(() => { const b = document.querySelector('#fdRetry'); if (!b) return null; const r = b.getBoundingClientRect(), fab = document.querySelector('#nav .sellfab .ni').getBoundingClientRect(), v = (() => { let n = document.querySelector('#homeFeed'); while (n && n !== document.body) { const o = getComputedStyle(n).overflowY; if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight + 2) return n; n = n.parentElement; } return document.scrollingElement; })(); v.scrollTop = v.scrollHeight; const r2 = b.getBoundingClientRect(); return { txt: b.textContent, bottom: Math.round(r2.bottom), fabTop: Math.round(fab.top), log: localStorage.getItem('fl.errlog') || '' }; });
  must(R && R.txt === "Didn't load — try again" && R.bottom <= R.fabTop - 4, `"${R && R.txt}" fully visible (${R && R.bottom} ≤ ${R && R.fabTop})`);
  must(/\[home\] homeFeed failed: test test failure/.test(R.log) && !/01\d{9}/.test(R.log), `the debug log names the call: ${R.log.slice(0, 120)}`);
  await p.evaluate(() => { window.fl.call = window.__flCallSave; }); await p.click('#fdRetry'); await sleep(1000);
  must(await p.$('#fdList .fd-day'), 'try again: it loads');
  await p.click('#homeFeed [data-ftype="all"]'); await sleep(600);
  if (errs.length) throw new Error('FAILED: console errors: ' + errs.slice(0, 4).join(' | '));
  console.log('\nb114 PASSED');
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error('page errors:', global.__errs.slice(0, 5)); process.exit(1); });
