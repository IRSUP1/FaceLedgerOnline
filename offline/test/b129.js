#!/usr/bin/env node
/*
 * b129 — খরচ: the latest 3 + "সব খরচ" (deleted only with the PIN); আসল লাভ = বিক্রির লাভ − খরচ; the add-expense form.
 *   node test/b129.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-129-'));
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
  const T = (q) => p.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, q);
  const J = (x) => JSON.stringify(x);
  await p.evaluate(async () => { await window.fl.call('usage.set', { on: false }).catch(() => {}); const u = document.querySelector('#usageCard'); if (u) u.remove(); });
  const drop = () => p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; if (d.open) d.close(); });
  const exp = (ts, amount, category, note = '', method = 'cash') => at(ts, 'svc.addExpense', { amount: amount * 100, category, note, method });
  const toRep = async (k) => { await drop(); await toTab('reports'); await p.waitForSelector('#v-reports .rep-sales'); await sleep(450); if (k) { await p.click(`#v-reports .rep-periods [data-p="${k}"]`); await p.waitForFunction((x) => document.querySelector(`#v-reports .rep-periods [data-p="${x}"].on`), k); await sleep(400); } };
  const panel = () => p.evaluate(() => { const e = document.querySelector('#repExp'), tx = (x) => (x ? x.innerText.replace(/\s+/g, ' ').trim() : null); return { h: tx(e.querySelector('h3')), add: tx(e.querySelector('#addExp')), tot: tx(e.querySelector('.xp-tot')), rows: [...e.querySelectorAll('.xp-r')].map((r) => tx(r)), none: tx(e.querySelector('.xp-none')), all: tx(e.querySelector('#expAll')), h1: e.querySelector('#expAll') ? e.querySelector('#expAll').offsetHeight : 0, x: !!e.querySelector('[data-delexp], .x') }; });
  const page = () => p.evaluate(() => { const e = document.querySelector('#v-expenses'), tx = (x) => (x ? x.innerText.replace(/\s+/g, ' ').trim() : null); return { on: !e.classList.contains('hidden'), title: document.querySelector('#crumbPage').textContent, per: tx(e.querySelector('.xp-per4 .on')), range: tx(e.querySelector('#xpRange')), cats: [...e.querySelectorAll('[data-xpc]')].map(tx), cat: tx(e.querySelector('[data-xpc].on')), tot: tx(e.querySelector('.xp-tot')), days: [...e.querySelectorAll('.xp-d')].map(tx), rows: [...e.querySelectorAll('.xp-r')].map(tx), none: tx(e.querySelector('.xp-none')), nav: tx(document.querySelector('#nav .on')) }; });
  const num = (s) => Number(String(s).replace(/[০-৯]/g, (c) => '০১২৩৪৫৬৭৮৯'.indexOf(c)).replace(/[^0-9]/g, ''));
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const pinKeys = async (s) => { for (const k of [...s, 'ok']) await p.evaluate((x) => document.querySelector(`.txv-pad [data-k="${x}"]`).click(), k); };
  const N = (d) => new Date(d).getDate(), MON = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
  const MS = ['জানু', 'ফেব্রু', 'মার্চ', 'এপ্রি', 'মে', 'জুন', 'জুলাই', 'আগ', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'];

  step('A1 · the panel: none ever, 1, 3, 4, 11');
  await toRep('today'); let P = await panel();
  must(P.h === 'খরচ · আজ' && P.add === '+ খরচ' && !P.tot && !P.all && !P.none, 'no expense ever: only the header and "+ খরচ"');
  await exp(TODAY + 60e3, 220, 'Supplies', 'পলিথিন'); await sleep(700); P = await panel();
  must(P.tot === 'মোট ১টি খরচ ৳২২০' && P.rows.length === 1 && P.all === 'সব দেখুন ›' && P.h1 >= 44, `1: "${P.tot}" · "${P.all}"`);
  await exp(TODAY + 120e3, 50, 'Tea/Snacks'); await exp(TODAY + 180e3, 3000, 'Salary', 'রাসেল'); await sleep(700); P = await panel();
  must(P.rows.length === 3 && P.all === 'সব দেখুন ›', '3: three rows, "সব দেখুন ›"');
  await exp(TODAY + 240e3, 100, 'Transport'); await sleep(700); P = await panel(); must(P.rows.length === 3 && P.all === 'সব দেখুন (৪টি) ›', `4: "${P.all}"`);
  await exp(TODAY + 300e3, 40, 'other', 'তালা মেরামত');
  await exp(TODAY - DAY + 16 * 3600e3 + 600e3, 150, 'Transport', 'কারওয়ান বাজার'); await exp(TODAY - 2 * DAY + 11 * 3600e3, 80, 'tea');
  await exp(TODAY - 3 * DAY + 10 * 3600e3, 8000, 'Rent', 'মাসের ভাড়া', 'bkash'); await exp(TODAY - 4 * DAY + 10 * 3600e3, 1000, 'Electricity'); await exp(TODAY - 5 * DAY + 10 * 3600e3, 500, 'মসজিদে দান'); await exp(TODAY - 6 * DAY + 10 * 3600e3, 130, 'চা-নাশতা');
  await exp(TODAY - 40 * DAY + 10 * 3600e3, 900, 'Rent');
  await toRep('7d'); P = await panel();
  must(P.h === 'খরচ · ৭ দিন' && P.tot === 'মোট ১১টি খরচ ৳১৩,২৭০' && P.all === 'সব দেখুন (১১টি) ›' && !P.x, `11 in 7 days: "${P.tot}" · "${P.all}"; no ✕ on the rows`);
  must(P.rows.length === 3 && P.rows[0] === 'অন্যান্য তালা মেরামত ৳৪০ আজ ১২:০৫' && P.rows[1] === 'যাতায়াত করিম লিখেছেন ৳১০০ আজ ১২:০৪' && P.rows[2].startsWith('বেতন রাসেল ৳৩,০০০'), `the latest 3: ${P.rows.join(' | ')}`);
  const icons = await p.evaluate(() => [...document.querySelectorAll('#repExp .xp-ic')].map((x) => x.className)); must(icons.join() === 'xp-ic xi-other,xp-ic xi-transport,xp-ic xi-salary', 'each with its icon');
  await p.evaluate(() => document.querySelector('#repExp').scrollIntoView({ block: 'center' })); await sleep(300); await p.screenshot({ path: path.join(OUT, 'b129-panel.png') });
  await toRep('yesterday'); P = await panel(); must(P.rows[0] === 'যাতায়াত কারওয়ান বাজার ৳১৫০ গতকাল ৪:১০', `yesterday: "${P.rows[0]}"`);

  step('A2 · "সব খরচ": the period of হিসাব, days, categories, Back to the same place');
  await toRep('7d'); await p.evaluate(() => { const e = document.querySelector('#repExp'); e.scrollIntoView({ block: 'center' }); }); await sleep(250); const y0 = await p.evaluate(() => document.querySelector('#v-reports').scrollTop);
  await p.click('#expAll'); await p.waitForSelector('#xpList .xp-r'); await sleep(350); let G = await page();
  await p.screenshot({ path: path.join(OUT, 'b129-page.png') });
  must(G.on && G.title === 'সব খরচ' && G.per === '৭ দিন' && G.nav.includes('হিসাব') && (await T('#hdrExp')) === '+ খরচ', `"${G.title}", "${G.per}", "+ খরচ" in the header`);
  must(G.rows.length === 11 && G.tot === 'মোট ১১টি খরচ ৳১৩,২৭০', 'all 11, the total ৳১৩,২৭০');
  must(G.days.length === 7 && G.days[0] === 'আজ ৳৩,৪১০' && G.days[1] === 'গতকাল ৳১৫০' && G.days[2] === `${bd(N(TODAY - 2 * DAY))} ${MON[new Date(TODAY - 2 * DAY).getMonth()]} ৳৮০`, `the days: ${G.days.slice(0, 3).join(' | ')}`);
  must(sum(G.days.map((x) => num(x.split('৳')[1]))) === 13270 && sum(G.cats.slice(1).map((x) => num(x.split('৳')[1]))) === 13270, 'the day sums and the category sums each add up to ৳13,270');
  must(J(G.cats) === J(['সব খাত', 'দোকান ভাড়া ৳৮,০০০', 'বেতন ৳৩,০০০', 'বিদ্যুৎ বিল ৳১,০০০', 'মসজিদে দান ৳৫০০', 'চা-নাশতা ৳২৬০', 'যাতায়াত ৳২৫০', 'দোকানের জিনিস ৳২২০', 'অন্যান্য ৳৪০']), `the categories, biggest first: ${G.cats.join(' · ')} ("Tea/Snacks", "tea" and "চা-নাশতা" are one; the typed one as typed)`);
  must(G.rows[0] === 'অন্যান্য তালা মেরামত ৳৪০ ১২:০৫', `a row under its day: "${G.rows[0]}"`);
  await p.evaluate(() => [...document.querySelectorAll('[data-xpc]')].find((b) => b.textContent.startsWith('চা-নাশতা')).click()); await sleep(300); G = await page(); must(G.rows.length === 3 && G.tot === 'মোট ৩টি খরচ ৳২৬০' && G.days.length === 3 && G.cat.startsWith('চা-নাশতা'), `চা-নাশতা + ৭ দিন: "${G.tot}"`);
  await p.evaluate(() => [...document.querySelectorAll('[data-xpc]')].find((b) => b.textContent.startsWith('দোকান ভাড়া')).click()); await sleep(300); await p.click('[data-xpp="all"]'); await sleep(400); G = await page(); must(G.per === 'সব' && G.cat === 'দোকান ভাড়া ৳৮,৯০০' && G.rows.length === 2 && G.tot === 'মোট ২টি খরচ ৳৮,৯০০', `"সব" keeps the category: "${G.tot}"`);
  await p.click('[data-xpc=""]'); await sleep(300); G = await page(); must(G.rows.length === 12, '"সব খাত": all 12');
  // a range over a month's end: from 40 days ago to 5 days ago
  await p.click('[data-xpp="custom"]'); await p.waitForSelector('#dlg[open] .rg-grid'); const pick = async (ts) => { for (let i = 0; i < 6 && !(await p.$(`.rg-d[data-d="${ts}"]`)); i++) { const c = await p.evaluate(() => +document.querySelector('.rg-d[data-d]').dataset.d); await p.click(ts < c ? '#rsPrev' : '#rsNext'); await sleep(60); } await p.click(`.rg-d[data-d="${ts}"]`); await sleep(60); };
  const a0 = new Date(TODAY - 40 * DAY).setHours(0, 0, 0, 0), a1 = new Date(TODAY - 5 * DAY).setHours(0, 0, 0, 0); await pick(a0); await pick(a1); await p.click('#rsGo'); await sleep(500); G = await page();
  must(G.per === 'তারিখ' && G.rows.length === 3 && G.tot === 'মোট ৩টি খরচ ৳১,৫৩০' && G.range.startsWith(`${bd(N(a0))} ${MS[new Date(a0).getMonth()]}`), `a range over a month's end: "${G.range}": "${G.tot}"`);
  must(await p.evaluate(() => window.__fl.S.rep.preset === '7d'), 'হিসাব keeps its own period');
  await p.evaluate(() => history.back()); await sleep(500); const y1 = await p.evaluate(() => [document.querySelector('#v-reports').scrollTop, !document.querySelector('#v-reports').classList.contains('hidden')]); must(y1[1] && Math.abs(y1[0] - y0) < 3 && (await T('#hdrExp')) !== null && await p.evaluate(() => document.querySelector('#hdrExp').classList.contains('hidden')), `Back: the same place on হিসাব (${Math.round(y0)} → ${Math.round(y1[0])} px)`);
  await toRep('yesterday'); await p.click('#expAll'); await p.waitForSelector('#xpList .xp-r'); await sleep(200); G = await page(); must(G.per === 'তারিখ' && G.range.startsWith(`${bd(N(TODAY - DAY))} ${MON[new Date(TODAY - DAY).getMonth()]}`) && G.rows.length === 1, `from গতকাল: "তারিখ", "${G.range}"`);
  await p.click('#crumbBack'); await sleep(400);
  // none in the period
  await p.evaluate((x) => { const S = window.__fl.S; S.rep.preset = 'custom'; S.rep.from = x; S.rep.to = x + 86400000; }, new Date(TODAY - 20 * DAY).setHours(0, 0, 0, 0)); await toTab('counter'); await toRep(); P = await panel();
  must(/^\S+ \S+ তারিখে কোনো খরচ লেখা হয়নি$/.test(P.none) && P.all === 'আগের সব খরচ দেখুন ›' && !P.tot, `none in the period: "${P.none}" · "${P.all}"`); await p.click('#expAll'); await p.waitForSelector('#xpList .xp-r'); G = await page(); must(G.per === 'সব' && G.rows.length === 12, '→ the page on "সব"');
  await p.click('#crumbBack'); await sleep(300);

  step('A3 · the details; deleting asks for the owner\'s PIN, checked in the backend');
  await toRep('7d'); const c0 = await p.evaluate(async () => { const S = window.__fl.S, r = await window.fl.call('svc.report', { from: S.rep.from, to: S.rep.to }); return { out: r.cash.expenses, net: r.cash.net }; });
  await p.click('#expAll'); await p.waitForSelector('#xpList .xp-r'); await sleep(300);
  await p.evaluate(() => [...document.querySelectorAll('#xpList .xp-r')].find((x) => /৳৩,০০০/.test(x.innerText)).click()); await p.waitForSelector('.xd'); await sleep(350); await p.screenshot({ path: path.join(OUT, 'b129-detail.png') });
  const D = await T('.xd'); must(/^বেতন ৳৩,০০০ নোট রাসেল কখন [০-৯]+ \S+, রাত ১২:০৩ কীভাবে দিলেন ক্যাশ কে লিখেছেন করিম মুছুন \(পিন লাগবে\) মুছলে মোট খরচ আর ক্যাশ হিসাব ঠিক হয়ে যাবে/.test(D), `the details: "${D}"`);
  const id = await p.evaluate(async () => (await window.fl.call('svc.listExpenses', { from: 0 })).find((x) => x.amount === 300000).id);
  let r1 = await F('svc.deleteExpense', { id }); must(r1.err && r1.code === 'bad_pin', `svc.deleteExpense called directly: refused ("${r1.err}")`);
  r1 = await F('svc.deleteExpense', { id, ticket: 'x' }); must(r1.code === 'bad_pin', '…and with a made-up ticket'); r1 = await F('svc.deleteExpense', { id, approverId: 'x', via: 'pin' }); must(r1.code === 'bad_pin', '…and with a made-up approval');
  await p.click('#xpDel'); await p.waitForSelector('.txv-pad'); await sleep(300); await pinKeys('9999'); await sleep(300); must((await T('#txvErr')).length > 3 && (await F('svc.listExpenses', { from: 0 })).length === 12, `a wrong PIN: "${await T('#txvErr')}", nothing deleted`);
  await pinKeys('1234'); await p.waitForFunction(() => !document.querySelector('#dlg').open); await sleep(700); G = await page();
  must(G.rows.length === 10 && G.tot === 'মোট ১০টি খরচ ৳১০,২৭০' && G.days[0] === 'আজ ৳৪১০' && !G.cats.some((x) => x.startsWith('বেতন')), `the right PIN: gone; "${G.tot}", "${G.days[0]}"`);
  const c1 = await p.evaluate(async () => { const S = window.__fl.S, r = await window.fl.call('svc.report', { from: S.rep.from, to: S.rep.to }); return { out: r.cash.expenses, net: r.cash.net }; }); must(c0.out - c1.out === 300000 && c1.net - c0.net === 300000, 'the cash book follows');
  const lg = await p.evaluate(async () => { const a = (await window.fl.call('svc.auditLog', { limit: 9 })).find((x) => x.action === 'expense.delete'); return typeof a.detail === 'string' ? JSON.parse(a.detail) : a.detail; }); must(lg.amount === 300000 && lg.category === 'Salary' && lg.approver === 'করিম' && lg.via === 'pin', `the audit log: ${J(lg)}`);
  await p.click('#crumbBack'); await sleep(500); P = await panel(); must(P.tot === 'মোট ১০টি খরচ ৳১০,২৭০', 'the panel on হিসাব follows');
  if (errs.length) throw new Error("FAILED: console errors: " + errs.slice(0, 4).join(" | "));
  console.log("\nb129 PASSED");
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error("page errors:", global.__errs.slice(0, 5)); process.exit(1); });
