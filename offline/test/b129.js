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
  const D = await T('.xd'); must(/^বেতন ৳৩,০০০ নোট রাসেল কখন [০-৯]+ \S+, রাত ১২:০৩ কীভাবে দিলেন ক্যাশ কে লিখেছেন করিম বদলান \(পিন লাগবে\) মুছুন \(পিন লাগবে\) মুছলে মোট খরচ আর ক্যাশ হিসাব ঠিক হয়ে যাবে/.test(D), `the details: "${D}"`);
  const id = await p.evaluate(async () => (await window.fl.call('svc.listExpenses', { from: 0 })).find((x) => x.amount === 300000).id);
  let r1 = await F('svc.deleteExpense', { id }); must(r1.err && r1.code === 'bad_pin', `svc.deleteExpense called directly: refused ("${r1.err}")`);
  r1 = await F('svc.deleteExpense', { id, ticket: 'x' }); must(r1.code === 'bad_pin', '…and with a made-up ticket'); r1 = await F('svc.deleteExpense', { id, approverId: 'x', via: 'pin' }); must(r1.code === 'bad_pin', '…and with a made-up approval');
  await p.click('#xpDel'); await p.waitForSelector('.txv-pad'); await sleep(300); await pinKeys('9999'); await sleep(300); must((await T('#txvErr')).length > 3 && (await F('svc.listExpenses', { from: 0 })).length === 12, `a wrong PIN: "${await T('#txvErr')}", nothing deleted`);
  await pinKeys('1234'); await p.waitForFunction(() => !document.querySelector('#dlg').open); await sleep(700); G = await page();
  must(G.rows.length === 10 && G.tot === 'মোট ১০টি খরচ ৳১০,২৭০' && G.days[0] === 'আজ ৳৪১০' && !G.cats.some((x) => x.startsWith('বেতন')), `the right PIN: gone; "${G.tot}", "${G.days[0]}"`);
  const c1 = await p.evaluate(async () => { const S = window.__fl.S, r = await window.fl.call('svc.report', { from: S.rep.from, to: S.rep.to }); return { out: r.cash.expenses, net: r.cash.net }; }); must(c0.out - c1.out === 300000 && c1.net - c0.net === 300000, 'the cash book follows');
  const lg = await p.evaluate(async () => { const a = (await window.fl.call('svc.auditLog', { limit: 9 })).find((x) => x.action === 'expense.delete'); return typeof a.detail === 'string' ? JSON.parse(a.detail) : a.detail; }); must(lg.amount === 300000 && lg.category === 'Salary' && lg.approver === 'করিম' && lg.via === 'pin', `the audit log: ${J(lg)}`);
  await p.click('#crumbBack'); await sleep(500); P = await panel(); must(P.tot === 'মোট ১০টি খরচ ৳১০,২৭০', 'the panel on হিসাব follows');

  step('B1 · বিক্রির লাভ − খরচ = আসল লাভ; the old numbers do not move');
  // point 10: at 360×780 আসল লাভ and its amount are above the bottom nav and clear of the mic
  const fold = async (w) => { await p.evaluate(() => window.scrollTo(0, 0)); await sleep(350); const r = await p.evaluate(() => { const n = document.querySelector('#repProfit .rpn.net').getBoundingClientRect(), nv = document.querySelector('#nav').getBoundingClientRect(), m = document.querySelector('#vnfBtn'), mr = m && m.getBoundingClientRect(); return { h: innerHeight, w: innerWidth, b: Math.round(n.bottom), nav: Math.round(nv.top), mic: mr && mr.width ? Math.round(mr.top) : 9999 }; }); must(r.w === 360 && r.h === 780 && r.b <= r.nav && r.b <= r.mic, `first screen, ${w}: আসল লাভ ends at ${r.b}px (mic ${r.mic}, nav ${r.nav})`); };
  const wipe = async () => { for (const x of await F('svc.listExpenses', { from: 0 })) await F('svc.deleteExpense', { id: x.id, pin: '1234' }); };
  const rep = (from, to, lite) => F('svc.report', { from, to, ...(lite ? { lite: true } : {}) });
  const card = () => p.evaluate(() => { const c = document.querySelector('#repProfit'), tx = (x) => (x ? x.innerText.replace(/\s+/g, ' ').trim() : null), r = (k) => { const e = c.querySelector('.rpn.' + k); return e ? [tx(e.querySelector('.rpn-l > b')), tx(e.querySelector('.rpn-l > small')), tx(e.lastElementChild), e.lastElementChild.className.match(/good|bad|grey/)[0]] : null; }; return { cls: c.className, h: tx(c.querySelector('.rpc-h')), sp: r('sp'), ex: r('ex'), net: r('net'), big: tx(c.querySelector('.rpc-big')), bar: (c.querySelector('.rpc-bar i') || { style: {} }).style.width || '', guess: tx(c.querySelector('.rpc-guess')), go: tx(c.querySelector('#repCost')), links: [...c.querySelectorAll('.rpc-links button')].map(tx), all: tx(c) }; });
  await p.evaluate(async () => { const h = await window.fl.call('svc.history', { from: 0, to: Date.now() + 60000, limit: 200 }); for (const x of h.rows.filter((y) => y.type === 'sale' && !y.voided)) await window.fl.call('svc.voidEntry', { entryId: x.id, reason: 'test' }); });
  await wipe(); await toTab('counter'); await toRep('today'); let C; const no = await T('.rep-sales'); must(!(await p.$('#repProfit')) && no === 'বিক্রি ৳০ আজ এখনো বিক্রি নেই। বিক্রি হলেই ক্যাশ, বাকি আর লাভ এখানে দেখাবে।', `no sales, no expenses (b136: in the Sales card): "${no}"`);
  await exp(TODAY + 60e3, 120, 'Transport'); await sleep(800); C = await card();
  must(/st-n/.test(C.cls) && C.sp[2] === '৳০' && C.ex.join('|') === 'দোকানের খরচ|১টি খরচ|− ৳১২০|bad' && C.net.join('|') === 'আসল লাভ|খরচ বাদ দিয়ে|−৳১২০|bad', `no sales, ৳120 spent: ${C.sp[2]} · ${C.ex[2]} · ${C.net[2]}`);
  await wipe();
  const dal = await p.evaluate(async () => { await window.fl.call('svc.saveProduct', { nameBn: 'ডাল', nameEn: 'Lentils', price: 13000, cost: 10000, unit: 'kg' }); await window.fl.call('svc.saveProduct', { nameBn: 'চাল', nameEn: 'Rice', price: 8000, cost: 0, unit: 'kg' }); const l = await window.fl.call('svc.listProducts'); return { d: l.find((x) => x.name_en === 'Lentils'), r: l.find((x) => x.name_en === 'Rice') }; });
  const line = (pr, qty) => ({ productId: pr.id, name: pr.name_bn, qty, price: pr.price }), sell = (ts, items, x = {}) => at(ts, 'svc.createSale', { customerId: 'cash-sale', items, paid: null, method: 'cash', ...x });
  await sell(TODAY + 90e3, [line(dal.d, 10)]); const r0 = await rep(TODAY, TODAY + DAY), w0 = await F('svc.dayCash', {});
  await toRep('today'); C = await card(); must(/st-d/.test(C.cls) && C.h === 'লাভ · আজ' && C.sp.join('|') === 'বিক্রির লাভ|৳১,৩০০ বিক্রিতে · ২৩%|৳৩০০|good' && C.ex.join('|') === 'দোকানের খরচ|কোনো খরচ লেখা নেই|৳০|grey' && C.net[2] === '৳৩০০', `nothing spent: ${C.sp.join(' ')} · ${C.ex.join(' ')} · ${C.net[2]}`);
  await exp(TODAY + 100e3, 100, 'Rent', '', 'bkash'); await sleep(900); C = await card(); const r2 = await rep(TODAY, TODAY + DAY), w2 = await F('svc.dayCash', {});
  must(C.sp[2] === '৳৩০০' && C.ex[2] === '− ৳১০০' && C.net.join('|') === 'আসল লাভ|খরচ বাদ দিয়ে|৳২০০|good', `৳300 − ৳100 rent (bKash) = ${C.net[2]}`);
  must(r2.totals.profit === 30000 && r2.totals.expensesTotal === 10000 && r2.totals.netProfit === 20000 && J(r2.items) === J(r0.items) && J(r2.days) === J(r0.days) && r2.cash.net === r0.cash.net && w2.expected === w0.expected, 'svc.report: profit still 300, items and days the same, the drawer unchanged');
  must(J(C.links) === J(['পণ্যভিত্তিক লাভ ›', 'সব খরচ ›']) && !C.big, `the links: ${C.links.join(' ')}`);
  await p.click('#repAllExp'); await p.waitForSelector('#xpList .xp-r'); await sleep(200); let g = await page(); must(g.per === 'তারিখ' && g.rows.length === 1 && g.tot === 'মোট ১টি খরচ ৳১০০', '"সব খরচ ›": the same period'); await p.click('#crumbBack'); await sleep(400);

  step('B2 · the note about a big expense');
  await exp(TODAY + 110e3, 299, 'Salary'); await sleep(800); C = await card(); must(!C.big && C.net[2] === '−৳৯৯' && C.net[3] === 'bad', `a salary of ৳299 (< ৳300): no note; ${C.net[2]} in red`);
  await exp(TODAY + 120e3, 3000, 'Salary'); await exp(TODAY + 130e3, 5000, 'Transport'); await sleep(900); C = await card(); await p.screenshot({ path: path.join(OUT, 'b129-big.png') }); await fold('big');
  must(C.big === 'আজ বেতন ৳৩,০০০ দিয়েছেন, তাই কম দেখাচ্ছে। ভাড়া-বেতনের মতো বড় খরচ থাকলে এই মাস দেখুন ›', `"${C.big}"`);
  await toRep('7d'); C = await card(); must(C.big.startsWith('৭ দিনে বেতন'), 'on ৭ দিন too'); await p.click('#repMonth'); await sleep(700); C = await card(); must(C.h === 'লাভ · এই মাস' && !C.big, 'the link opens এই মাস; no note there');
  for (const x of (await F('svc.listExpenses', { from: 0 })).filter((y) => y.amount === 300000 || y.amount === 500000)) await F('svc.deleteExpense', { id: x.id, pin: '1234' }); await toRep('today'); C = await card(); must(!C.big, 'it goes away with the expense');

  step('B3 · buying prices missing on some / on all');
  await wipe(); await sell(TODAY + 140e3, [line(dal.r, 5)]); await exp(TODAY + 150e3, 120, 'Transport'); await toRep('today'); C = await card(); await p.screenshot({ path: path.join(OUT, 'b129-part.png') }); await fold('part');
  must(/st-c/.test(C.cls) && C.sp.join('|') === 'বিক্রির লাভ|৳১,৩০০ বিক্রির হিসাব আছে, ৳৪০০-এর কেনা দাম নেই|৳৩০০+|good' && C.net.join('|') === 'আসল লাভ|কমপক্ষে এত, খরচ বাদ দিয়ে|৳১৮০+|good' && C.bar === '76%' && C.go === '১টি পণ্যের কেনা দাম দিন ›', `some: ${C.sp[2]} − ${C.ex[2]} → ${C.net[2]} "${C.net[1]}"; the bar ${C.bar}, "${C.go}"`);
  await exp(TODAY + 160e3, 1000, 'Supplies'); await sleep(800); C = await card(); must(C.net.join('|') === 'আসল লাভ|কেনা দাম দিলে এটা বাড়তে পারে|−৳৮২০|bad', `below 0: ${C.net[2]}, no "+", "${C.net[1]}"`);
  await F('svc.saveCosts', { from: TODAY, to: TODAY + DAY, costs: [], guessPct: 10 }); const rg = await rep(TODAY, TODAY + DAY); if (rg.guessPct > 0) { await sleep(700); await toTab('counter'); await toRep('today'); C = await card(); const y = rg.totals.netProfit + rg.guessAll; must(C.guess && C.guess.endsWith(`· খরচ বাদে প্রায় ${y < 0 ? '−' : ''}${tk(y)}`), `the guess line: "${C.guess}"`); } else ok('(no guess set)');
  const yT = TODAY - DAY; await sell(yT + 9 * 3600e3, [line(dal.r, 2)]); await exp(yT + 10 * 3600e3, 120, 'Tea/Snacks'); await toRep('yesterday'); C = await card(); await p.screenshot({ path: path.join(OUT, 'b129-unk.png') }); await fold('unk');
  must(/st-b/.test(C.cls) && C.sp[2] === 'জানা নেই' && C.sp[3] === 'grey' && C.ex[2] === '− ৳১২০' && C.net[2] === 'জানা নেই' && C.net[3] === 'grey' && !C.big, `none: ${C.sp[2]} · ${C.ex[2]} · ${C.net[2]}`);

  step('B4 · the average of আসল লাভ, "মাস ধরে", the names, print and share');
  const mo = (i) => { const d = new Date(); return [new Date(d.getFullYear(), d.getMonth() - i, 1).getTime(), new Date(d.getFullYear(), d.getMonth() - i + 1, 1).getTime()]; };
  const m1 = mo(1), m2 = mo(2), m4 = mo(4), m5 = mo(5);
  await F('svc.saveProduct', { ...dal.r, id: dal.r.id, nameBn: 'চাল', nameEn: 'Rice', price: 8000, cost: 0, unit: 'kg' });
  await sell(m1[0] + 5 * DAY, [line(dal.d, 40)]); await exp(m1[0] + 6 * DAY, 500, 'Rent'); await sell(m2[0] + 5 * DAY, [line(dal.d, 10), line(dal.r, 1)]); await exp(m2[0] + 6 * DAY, 1100, 'Salary'); await sell(m4[0] + 5 * DAY, [line(dal.r, 3)]); await exp(m5[0] + 5 * DAY, 70, 'tea');
  await toRep('month'); await p.waitForFunction(() => document.querySelectorAll('#repMon [data-rpm]').length === 3 && !document.querySelector('.rm-w'), null, { timeout: 15000 });
  const mt = () => p.evaluate(() => [...document.querySelectorAll('#repMon [data-rpm]')].map((b) => ({ d: b.dataset.rpm.split('|').map(Number), c: [...b.children].map((x) => x.innerText.trim()) })));
  let M = await mt(); await p.evaluate(() => document.querySelector('#repMon').scrollIntoView({ block: 'center' })); await sleep(250); await p.screenshot({ path: path.join(OUT, 'b129-months.png') });
  const nf = (v) => (v < 0 ? '−' : '') + tk(v); // (b136: ৳ on every amount)
  for (const x of M) { const r = (await rep(x.d[0], x.d[1])).totals, l = (await rep(x.d[0], x.d[1], true)).totals, pt = r.uncostedRevenue > 0; must(J(r) === J(l) && x.c[1] === nf(r.profit) + (pt ? '+' : '') && x.c[2] === (r.expensesTotal ? '' : '') + nf(r.expensesTotal) && x.c[3] === nf(r.netProfit) + (pt && r.netProfit >= 0 ? '+' : ''), `${x.c.join(' | ')} = svc.report of that month`); }
  must(M[1].d[0] === m1[0] && M[1].d[1] === m1[1] && (await T('#repMonMore')) === 'আরও মাস ›', 'whole months; "আরও মাস ›"');
  await p.click('#repMonMore'); await p.waitForFunction(() => !document.querySelector('.rm-w'), null, { timeout: 15000 }); M = await mt(); must(M.length === 5 && !M.some((x) => x.d[0] === mo(3)[0]) && M[3].c[1] === 'জানা নেই' && M[3].c[3] === 'জানা নেই' && M[4].c.slice(1).join() === '৳০,৳৭০,−৳৭০' && !(await p.$('#repMonMore')), `up to 12: ${M.length} rows (the empty month is left out; nothing older: no button)`);
  const calls = await p.evaluate(async () => { const o = window.fl.call; let n = 0; window.fl.call = async (a, b) => { if (a === 'svc.report' && b.lite) n++; return o.call(window.fl, a, b); }; [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'counter').click(); await new Promise((r) => setTimeout(r, 600)); [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'reports').click(); await new Promise((r) => setTimeout(r, 900)); window.fl.call = o; return n; }); must(calls === 0, 'opened again: from the cache');
  await p.evaluate((x) => document.querySelector(`#repMon [data-rpm^="${x}|"]`).click(), m1[0]); await sleep(700); C = await card(); const rm = (await rep(m1[0], m1[1])).totals, nd = Math.round((m1[1] - m1[0]) / DAY), av = Math.round(rm.netProfit / nd / 100) * 100;
  must(await p.evaluate(() => !!document.querySelector('.rep-date.on')) && C.net[2] === tk(rm.netProfit) && C.net[1] === `খরচ বাদ দিয়ে · দিনে গড়ে ${tk(av)}`, `a tap opens that month: "${C.net.slice(1, 3).join(' ')}"`);
  must((await T('#repDays h3')) === 'দিন অনুযায়ী বিক্রির লাভ', 'the day list: "দিন অনুযায়ী বিক্রির লাভ"');
  await exp(m1[0] + 7 * DAY, 700 - nd / 4 > 0 ? 700 : 700, 'Other'); await toTab('counter'); await toRep(); C = await card(); const rz = (await rep(m1[0], m1[1])).totals; must(Math.round(rz.netProfit / nd / 100) === 0 && !/গড়ে/.test(C.net[1]), `net ${rz.netProfit / 100}: the average rounds to ৳0 → left out`);
  const more = await p.evaluate(() => { const d = document.querySelector('details.rep-more'); d.open = true; return [...d.querySelectorAll('.rp3')].map((r) => r.innerText.replace(/\s+/g, ' ').trim()); }); must(J(more) === J([`বিক্রির লাভ ${nf(rz.profit)}`, `খরচ − ${nf(rz.expensesTotal)}`, `আসল লাভ ${nf(rz.netProfit)}`]), `আরও তথ্য: ${more.join(' | ')}`);
  const ps = await p.evaluate(async () => { const out = {}, o = window.fl.call; window.fl.call = async (n, a) => { if (n === 'print.html') { out.print = a.html; return true; } return o.call(window.fl, n, a); }; const sh = navigator.share; Object.defineProperty(navigator, 'share', { value: async (x) => { out.share = x.text; }, configurable: true }); await window.__fl.S.rep.menu[0].run(); await window.__fl.S.rep.menu[1].run(); window.fl.call = o; void sh; return out; });
  const w3 = [`বিক্রির লাভ: ${tk(rz.profit)}`, `দোকানের খরচ: − ${tk(rz.expensesTotal)}`, `আসল লাভ: ${tk(rz.netProfit)}`]; must(w3.every((x) => ps.share.includes(x)) && ['বিক্রির লাভ', 'দোকানের খরচ', 'আসল লাভ'].every((x) => ps.print.includes(x)), 'print and share have the three lines');
  for (const k of ['today', 'yesterday', '7d', 'month']) { await toRep(k); if (await p.$('#repProfit .rpn.net')) await fold(k); }
  // the Home chart: sales profit only
  const yS = await sell(TODAY - DAY + 90e3, [line(dal.d, 1)]); await sleep(400); await p.evaluate(() => { window.__fl.S.weekCache = null; }); // (a back-dated sale: the chart reads it at the next fresh read)
  await toTab('counter'); await p.waitForSelector('.wk-top', { timeout: 12000 }).catch(() => {}); await sleep(2600); const wk0 = await T('.wk-top'); await exp(TODAY + 170e3, 9000, 'Rent'); await p.evaluate(() => { window.__fl.S.weekCache = null; }); await toTab('khata'); await toTab('counter'); await p.waitForSelector('.wk-top', { timeout: 12000 }); await sleep(800); const wk1 = await T('.wk-top'); must(wk0 && /বিক্রির লাভ/.test(wk0) && wk0 === wk1, `Home's chart: "${wk1}" — the same after a ৳9,000 rent`);
  await F('svc.voidEntry', { entryId: yS.id || (yS.entry && yS.entry.id) || yS.entryId, reason: 'test' });

  step('C · "খরচ যোগ করুন"');
  await wipe(); await setTS('m', 360, 780, 'bn', 'light');
  for (const c of ['গাড়ি মেরামত', 'পানি', 'দান', 'মিস্ত্রি', 'Tea/Snacks', 'পানি', 'other', 'মসজিদ'].entries()) { await exp(TODAY + 40e3 + c[0] * 1e3, 10, c[1]); }
  await toRep('today'); await p.click('#addExp'); await p.waitForSelector('#dlg .xf'); await sleep(500);
  const form = () => p.evaluate(() => { const f = document.querySelector('#dlg form, form#dlg, #dlg') , tx = (x) => x.innerText.replace(/\s+/g, ' ').trim(), r = (e) => e.getBoundingClientRect(); const b = [...document.querySelectorAll('#dlg .xf-cats button')]; return { h: tx(document.querySelector('#dlg h2')), first: document.querySelector('#dlg .xf input').name, foc: document.activeElement && document.activeElement.name, im: document.querySelector('#dlg [name=amount]').inputMode, fs: parseFloat(getComputedStyle(document.querySelector('#dlg [name=amount]')).fontSize), cats: b.map(tx), rows: [...new Set(b.map((x) => Math.round(r(x).top)))].length, own: r(document.querySelector('#dlg [name=category]')).height > 0, m: [...document.querySelectorAll('#dlg .mpick button')].map((x) => [x.textContent, x.scrollWidth <= x.clientWidth, x.classList.contains('on')]), warn: tx(document.querySelector('#dlg .xf-warn')), save: tx(document.querySelector('#dlg .xf-go')), small: b.concat([...document.querySelectorAll('#dlg .mpick button, #dlg .xf-go, #dlg .sx-x, #dlg #xfSup')]).filter((x) => r(x).height < 43.5).map(tx) }; });
  let XF = await form(); await p.screenshot({ path: path.join(OUT, 'b129-form.png') });
  must(XF.h === 'খরচ যোগ করুন' && XF.first === 'amount' && XF.im === 'decimal' && XF.fs >= 26 && XF.foc === 'amount', `টাকা first, ${XF.fs}px, number keyboard`);
  must(J(XF.cats) === J(['দোকান ভাড়া', 'বেতন', 'বিদ্যুৎ বিল', 'যাতায়াত', 'চা-নাশতা', 'দোকানের জিনিস পলিথিন, ঠোঙা', 'অন্যান্য', '+ অন্য খাত']) && XF.rows === 3 && !XF.own, `খাত, 3 in a row: ${XF.cats.join(' · ')}`);
  must(XF.m.length === 5 && XF.m.every((x) => x[1]) && XF.m[0][2] && /^নগদ/.test(XF.m[2][0]) && !/\([^)]*$/.test(XF.m[2][0]), `কীভাবে দিলেন, nothing cut: ${XF.m.map((x) => x[0]).join(' · ')}`);
  must(XF.warn === 'দোকানের মাল কেনার টাকা এখানে লিখবেন না। পণ্যের কেনা দাম বিক্রির লাভ থেকে আগেই বাদ যায়। এখানে লিখলে দুইবার বাদ যাবে। সাপ্লায়ারে লিখুন ›' && XF.save === 'সেভ করুন' && !XF.small.length, `the amber box and its link; "${XF.save}"; every button ≥ 44px ${XF.small}`);
  await p.click('#dlg .xf-go'); await sleep(300); must(await p.evaluate(() => document.querySelector('#dlg').open && !!document.querySelector('#dlg .err').textContent.trim()), 'no amount: it says so and stays open');
  await drop();
  // the same values as before
  const add = async (amt, cat, o = {}) => { await p.click(o.hdr ? '#hdrExp' : '#addExp'); await p.waitForSelector('#dlg .xf'); await sleep(250); await p.fill('#dlg [name=amount]', String(amt)); if (cat != null) await p.click(`#dlg [data-xc="${cat}"]`); if (o.own) { await sleep(250); if (o.chip) await p.click(`#dlg [data-xo="${o.own}"]`); else await p.fill('#dlg [name=category]', o.own); } if (o.m) await p.click(`#dlg [data-m="${o.m}"]`); if (o.note) await p.fill('#dlg [name=note]', o.note); await p.click('#dlg .xf-go'); await p.waitForFunction(() => !document.querySelector('#dlg').open); await sleep(500); return (await F('svc.listExpenses', { from: 0 }))[0]; };
  const got = [];
  for (const c of ['Rent', 'Salary', 'Electricity', 'Transport', 'Tea/Snacks', 'Supplies', 'Other']) { const x = await add(5, c); got.push(x.category); await sleep(20); }
  must(J(got) === J(['Rent', 'Salary', 'Electricity', 'Transport', 'Tea/Snacks', 'Supplies', 'Other']), `saved as before: ${got.join(', ')}`);
  await p.click('#addExp'); await p.waitForSelector('#dlg .xf'); await sleep(250); await p.click('#dlg [data-xc=""]'); await sleep(400);
  const OW = await p.evaluate(() => ({ vis: document.querySelector('#dlg [name=category]').offsetHeight, foc: document.activeElement.name, old: [...document.querySelectorAll('#dlg [data-xo]')].map((b) => b.textContent) })); await p.screenshot({ path: path.join(OUT, 'b129-form-own.png') });
  must(OW.vis >= 44 && OW.foc === 'category' && OW.old.length === 4 && OW.old[0] === 'মসজিদ' && OW.old[1] === 'পানি' && new Set(OW.old).size === 4, `+ অন্য খাত: a text box, and the latest typed: ${OW.old.join(' · ')}`);
  await p.click('#dlg [data-xc="Rent"]'); must(await p.evaluate(() => document.querySelector('#dlg [name=category]').offsetHeight === 0), 'another button hides the box'); await drop();
  let x1 = await add(12, '', { own: 'পানি', chip: true }), x2 = await add(13, '', { own: 'সাইনবোর্ড' }), x3 = await add(14, null, { m: 'nagad', note: 'ডিসেম্বর মাস' });
  must(x1.category === 'পানি' && x2.category === 'সাইনবোর্ড' && x3.category === '' && x3.method === 'nagad' && x3.note === 'ডিসেম্বর মাস' && x3.amount === 1400, 'a typed one (tapped or written), none, নগদ and the note are saved');
  // everything on view follows at once
  await wipe(); await toRep('today'); const n0 = await T('#repProfit .rpn.ex'); await add(250, 'Transport'); const n1 = await T('#repProfit .rpn.ex'), pn = await T('#repExp .xp-tot');
  must(n0 !== n1 && /৳২৫০/.test(n1) && /৳২৫০/.test(pn), `after saving: the card "${n1}", the panel "${pn}"`);
  await p.click('#expAll'); await p.waitForSelector('#v-expenses .xp-tot'); await sleep(300); await add(30, 'Tea/Snacks', { hdr: true }); const pg1 = await page(); must(/৳২৮০/.test(pg1.tot), `on "সব খরচ" too: ${pg1.tot}`);
  // the link
  await p.click('#hdrExp'); await p.waitForSelector('#dlg #xfSup'); await sleep(250); await p.click('#dlg #xfSup'); await sleep(900);
  must(await p.evaluate(() => { const S = window.__fl.S; return S.tab === 'settings' && S.settingsTab === 'suppliers' && !document.querySelector('#dlg').open; }), '"সাপ্লায়ারে লিখুন ›" opens সাপ্লায়ার');
  // a closed day keeps its saved numbers after an expense of it is deleted
  await wipe();
  const xc = await exp(TODAY + 50e3, 75, 'Rent'); const cd0 = await F('svc.dayCash', {}); const cl = await F('svc.closeDay', { counted: cd0.expected }); const cd1 = await F('svc.dayCash', {}); const dl = await F('svc.deleteExpense', { id: xc.id, pin: '1234' }), cd2 = await F('svc.dayCash', {});
  must(cl.id && dl.ok && cd1.closed && J(cd1.closed) === J(cd2.closed), `a closed day keeps its saved numbers after its expense is deleted (${J(cd2.closed).slice(0, 60)}…)`);
  await F('svc.reopenDay', { day: cd1.day });

  step('layout: every screen, sizes, themes, big amounts');
  await wipe(); await p.evaluate(async (d) => { await window.fl.call('svc.createSale', { customerId: 'cash-sale', items: [{ productId: d.id, name: d.name_bn, qty: 94967, price: 13000 }], paid: null, method: 'cash' }); }, dal.d);
  await exp(TODAY + 20e3, 12345678, 'Salary', 'রাসেল আর জামাল, ডিসেম্বর মাসের পুরো বেতন আর ঈদের বোনাস'); for (let i = 0; i < 9; i++) { await exp(TODAY + 21e3 + i, 1234567 + i, ['Transport', 'Tea/Snacks', 'Supplies', 'গাড়ি মেরামত আর তেল ভরা', 'Other'][i % 5], i % 2 ? 'কারওয়ান বাজার' : ''); } await exp(TODAY - DAY + 1e3, 12345678, 'Rent');
  const cut = (root) => p.evaluate((q) => { const out = [], W = innerWidth, R = document.querySelector(q); for (const e of [R, ...R.querySelectorAll('*')]) { const r = e.getBoundingClientRect(); if (!r.width || !r.height || e.closest('svg') || e.closest('.hidden')) continue; const scr = e.closest('.xp-cats, .rep-periods, .dt, .rtable'); if (!scr && (r.right > W + 1 || r.left < -1)) out.push(`${e.tagName}.${e.className}: ${Math.round(r.left)}–${Math.round(r.right)}`); const ow = getComputedStyle(e); if (e.children.length === 0 && e.textContent.trim() && e.clientWidth && e.scrollWidth > e.clientWidth + 1 && ow.overflowX !== 'visible' && !e.matches('.xp-m small')) out.push(`${e.className || e.tagName} "${e.textContent.slice(0, 20)}" cut`); }
    const amts = [...R.querySelectorAll('.rpn-l > b, .rpc-v, .rpn-v, .xp-a b, .xp-tot b, .rm-t td, .rm b')].filter((e) => e.getBoundingClientRect().width); for (const e of amts) { const o = [...R.querySelectorAll('.rpn > *, .xp-r > *')].filter((x) => x !== e && !x.contains(e) && x.parentElement === e.closest('.rpn, .xp-r')); const a = e.getBoundingClientRect(); for (const x of o) { const b = x.getBoundingClientRect(); if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(`"${e.textContent}" on ${x.className}`); } }
    return [...new Set(out)].slice(0, 6); }, root);
  const micFree = (sc, sel) => p.evaluate(async ([s, q]) => { const v = document.querySelector(s); v.scrollTop = 1e7; window.scrollTo(0, 1e7); await new Promise((r) => setTimeout(r, 400)); const m = document.querySelector('#vnfBtn'), mr = m && m.getBoundingClientRect(); if (!mr || !mr.width) return 'no mic'; const l = [...document.querySelectorAll(q)]; const b = l[l.length - 1].getBoundingClientRect(); return b.bottom <= mr.top + 1 || b.left >= mr.right ? 'ok' : `covered ${Math.round(b.bottom)} > ${Math.round(mr.top)}`; }, [sc, sel]);
  for (const [lang, theme, w, ts] of [['bn', 'light', 360, 'm'], ['bn', 'dark', 360, 'm'], ['en', 'light', 320, 'm'], ['bn', 'light', 360, 'l']]) {
    const nm = `${lang}-${theme}-${w}-${ts}`, bad = []; const shot = (x) => p.screenshot({ path: path.join(OUT, `b129-t-${x}-${nm}.png`) }), ck = async (x, q) => { for (const y of await cut(q)) bad.push(`${x}: ${y}`); };
    await setTS(ts, w, 780, lang, theme); await toRep('today'); await shot('card'); await ck('card', '#repProfit'); await p.evaluate(() => document.querySelector('#repExp').scrollIntoView({ block: 'center' })); await sleep(300); await shot('panel'); await ck('panel', '#repExp');
    await toRep('month'); await p.waitForSelector('#repMon tbody tr, #repMon .rm-r, #repMonMore', { timeout: 8000 }).catch(() => {}); await sleep(500); await p.evaluate(() => document.querySelector('#repMon').scrollIntoView({ block: 'center' })); await sleep(300); await shot('mon'); await ck('months', '#repMon'); bad.push(...await p.evaluate(() => { const c = document.querySelector('#repMon').getBoundingClientRect(); return [...document.querySelectorAll('#repMon .rm > *')].filter((e) => e.getBoundingClientRect().right > c.right - 10).map((e) => 'out of the card: ' + e.textContent); }));
    await p.evaluate(() => document.querySelector('#expAll').click()); await p.waitForSelector('#v-expenses .xp-tot'); await sleep(500); await shot('page'); if (await p.evaluate(() => { const c = document.querySelector('#crumbPage'); return c.scrollWidth > c.clientWidth + 1; })) bad.push('title cut'); await ck('page', '#v-expenses'); const mc = await micFree('#v-expenses', '#v-expenses .xp-a b'); if (mc !== 'ok' && mc !== 'no mic') bad.push('mic ' + mc); await shot('end');
    await p.evaluate(() => document.querySelector('#v-expenses [data-xp]').click()); await sleep(600); await shot('det'); await ck('details', '#dlg'); await drop();
    await p.evaluate(() => document.querySelector('#hdrExp').click()); await sleep(600); await p.fill('#dlg [name=amount]', '12345678'); await p.click('#dlg [data-xc="Supplies"]'); await shot('form'); await ck('form', '#dlg'); await p.evaluate(() => { const b = document.querySelector('#dlg .xf-go'); b.scrollIntoView({ block: 'end' }); }); await sleep(200); if (!(await p.evaluate(() => { const r = document.querySelector('#dlg .xf-go').getBoundingClientRect(); return r.bottom <= innerHeight + 1 && r.top >= 0; }))) bad.push('save not reachable'); await drop();
    must(!bad.length, `${lang} ${theme} ${w}dp ${ts === 'l' ? 'large text' : ''}: nothing cut or off-screen; mic ${mc} ${bad.join(' | ')}`);
  }
  await setTS('m', 360, 780, 'bn', 'light');
  if (errs.length) throw new Error("FAILED: console errors: " + errs.slice(0, 4).join(" | "));
  console.log("\nb129 PASSED");
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error("page errors:", global.__errs.slice(0, 5)); process.exit(1); });
