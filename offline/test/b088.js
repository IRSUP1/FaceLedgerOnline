#!/usr/bin/env node
/*
 * b088 — the first pop-up of an open baki (✕, + নাম / + ছবি, বাকি আছে on one line, পুরো বিস্তারিত, লুকান / মুছুন),
 * compact pop-ups for a cash sale and a বাকি আদায় (no Close button, the amount on the first line, no scrolling),
 * and the full বিস্তারিত screen (numbers as the খাতা has them, every payment and edit in time order, the voice
 * note, the bottom action collects the rest).
 *   node test/b088.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-88-'));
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
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'জয়তুন স্টোর', ownerName: 'করিম', plan: 'basic', days: 900, maxDevices: 9 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const errs = [];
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
  const fab = () => p.evaluate(() => { const f = document.querySelector('#vnFab'); if (!f || f.classList.contains('hidden')) return null; const r = f.getBoundingClientRect(), b = f.querySelector('.vnf-b'), cs = b && getComputedStyle(b);
    const nav = document.querySelector('#nav').getBoundingClientRect(), plus = document.querySelector('#nav .sellfab .ni').getBoundingClientRect();
    return { l: Math.round(r.left), r: Math.round(innerWidth - r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height), navTop: Math.round(nav.top), plusTop: Math.round(plus.top),
      bg: cs && cs.backgroundColor, sh: cs && cs.boxShadow, col: cs && cs.color, rec: f.classList.contains('rec'), badge: (f.querySelector('#vnfBadge:not(.hidden)') || {}).textContent || '', tip: (f.querySelector('.vnf-tip') || {}).textContent || '', side: f.dataset.side,
      pill: !!f.querySelector('#vnfPill:not(.hidden)'), time: (f.querySelector('#vnfT') || {}).textContent }; });


  const cardOf = (pg = p) => pg.evaluate(() => {
    const box = document.querySelector('#vnHome'); const c = box && !box.classList.contains('hidden') && box.querySelector('.vnc'); if (!c) return null;
    const cs = getComputedStyle(c), r = c.getBoundingClientRect(), j = document.querySelector('#homeReceive').getBoundingClientRect(), feed = document.querySelector('#homeFeed');
    const vis = (e) => { const x = e.getBoundingClientRect(); return x.height > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.vnc-one[style*="none"]') && (e.closest('.vnc-more') ? c.classList.contains('open') : !c.classList.contains('open')); };
    const rows = [...c.querySelectorAll('.vnc-row')].filter(vis).map((x) => ({ id: x.dataset.vnc, name: x.querySelector('.vn-m b').textContent, sub: x.querySelector('.vn-m small').textContent, chip: (x.querySelector('.vn-chip') || {}).textContent || '', playLeft: x.firstElementChild.classList.contains('vpc') }));
    return { sub: c.querySelector('.vnc-t small').textContent, badge: (c.querySelector('.vnc-badge') || {}).textContent || '', chev: c.querySelector('.vnc-chev').textContent, open: c.classList.contains('open'), rows,
      gap: Math.round(r.top - j.bottom), border: cs.boxShadow, radius: cs.borderTopLeftRadius, bg: cs.backgroundColor, h: Math.round(r.height), afterJoma: r.top > j.bottom, beforeFeed: !feed || r.bottom <= feed.getBoundingClientRect().top,
      fab: (document.querySelector('#vnfBadge:not(.hidden)') || {}).textContent || '', ic: getComputedStyle(c.querySelector('.vnc-ic')).backgroundColor + ' ' + getComputedStyle(c.querySelector('.vnc-ic')).color };
  });
  const record = async (sec) => { await p.click('#vnfBtn'); await p.waitForTimeout(400); if (await p.$('#vnMicGo')) await p.click('#vnMicGo'); await p.waitForSelector('#vnfPill:not(.hidden)', { timeout: 10000 }); await p.waitForTimeout(sec * 1000); await p.click('#vnfStop'); await p.waitForSelector('.toast.vn-toast', { timeout: 8000 }); await p.waitForTimeout(800); await p.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove())); };




  const F = (name, a) => p.evaluate(([n, x]) => window.fl.call(n, x), [name, a || {}]);
  const sheet = async (id, pg = p) => { await pg.evaluate((x) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); window.__fl.entry(x); }, id); await pg.waitForSelector('#dlg[open] .ed'); await pg.waitForTimeout(250);
    const vis = await pg.evaluate(() => { const o = document.querySelector('#dlg .tx-hd'); if (!o) return true; o.scrollIntoView({ block: 'center' }); const r = o.getBoundingClientRect(), f = null, fr = { top: innerHeight }; return r.bottom <= fr.top + 1 && r.top >= 0; });
    await pg.waitForTimeout(150);
    if (!vis) throw new Error('FAILED: the hide / delete card cannot be scrolled clear of the sheet footer'); };
  const feedIds = (pg = p) => pg.evaluate(() => [...document.querySelectorAll('#fdList [data-fid]')].map((r) => r.dataset.fid));
  const bar = (pg = p) => pg.evaluate(() => { const b = document.querySelector('.act-bar'); return b ? b.innerText.replace(/\s+/g, ' ').trim() : ''; });
  const numbers = (pg = p) => pg.evaluate(async () => { const f = window.fl.call; const now = Date.now(); return JSON.stringify([await f('svc.todayNumbers'), await f('svc.report', { from: now - 86400000, to: now + 3600000 }).then((r) => [r.sales, r.cash, r.baki, r.received, r.profit].map((x) => JSON.stringify(x)))]); });
  const dueOf = (id, pg = p) => pg.evaluate(async (x) => (await window.fl.call('svc.listCustomers', {})).find((c) => c.id === x).due, id);
  const stockOf = (pid, pg = p) => pg.evaluate(async (x) => (await window.fl.call('svc.stockLevels', {}))[x], pid);
  const padPin = async (pin, pg = p) => { for (const k of String(pin)) await pg.click(`.txv-pad [data-k="${k}"]`); await pg.click('.txv-pad [data-k="ok"]'); await pg.waitForTimeout(500); };
  const activity = async (pg = p) => { await pg.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); }); await pg.evaluate(() => { [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'settings').click(); }); await pg.waitForTimeout(500); await pg.click('.snav [data-st=activity]'); await pg.waitForSelector('.actlog'); await pg.waitForTimeout(300); return pg.evaluate(() => [...document.querySelectorAll('.act-tx')].map((a) => a.innerText.replace(/\s+/g, ' ').trim())); };


  const box = (sel) => p.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, b: r.bottom, r: r.right }; });
  const closed = () => p.evaluate(() => !document.querySelector('#dlg').open);

  step('1 · a shop: a nameless baki with a voice and a note; করিম উদ্দিন\'s part-paid sale (edited, ৳২০০ paid later); a cash sale; a paid-off নাম ছাড়া বাকি');
  const seed = await p.evaluate(async (v) => {
    const f = window.fl.call;
    const k = (await f('svc.createCustomer', { name: 'করিম উদ্দিন', phone: '01711000009' })).id;
    const s0 = await f('svc.createSale', { customerId: k, items: [{ name: 'চাল (মিনিকেট)', qty: 5, price: 7800, unit: 'kg' }, { name: 'তীর সয়াবিন তেল ১লি', qty: 1, price: 19000 }], paid: 11000, method: 'cash' });
    const s1 = await f('svc.editSale', { entryId: s0.id, items: [{ name: 'চাল (মিনিকেট)', qty: 5, price: 7800, unit: 'kg' }, { name: 'তীর সয়াবিন তেল ১লি', qty: 1, price: 18500 }], paid: 11000, method: 'cash' });
    const pay = await f('svc.createPayment', { customerId: k, amount: 20000, entryId: s1.id });
    const cash = await f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'বিস্কুট', qty: 1, price: 50000 }], paid: 50000, method: 'cash' });
    const q = await f('svc.createQuickBaki', { amount: 60000, amountSale: false, paid: 0, tag: 'লাল টি-শার্ট, লম্বা, সন্ধ্যায় আসে', voice: v, voiceMs: 5000 });
    const qp = await f('svc.createQuickBaki', { amount: 120000, amountSale: true, amountName: 'x', paid: 0, tag: '' });
    const pq = await f('svc.createPayment', { customerId: qp.id, amount: 120000, entryId: qp.entryId });
    const qe = (await f('svc.history', { from: 0 })).rows.find((r) => r.type === 'adjust');
    return { k, s1: s1.id, pay: pay.id, cash: cash.id, q: q.id, qe: qe.id, pq: pq.id };
  }, wav(5));
  await p.goto('file://' + APP); await unlock(); await p.waitForTimeout(900);

  step('2 · tap the nameless baki: the first pop-up');
  const openA = async () => { await p.click(`#fdList [data-fid="${seed.qe}"] .txr-m`); await p.waitForSelector('#dlg[open] .cs2'); await p.waitForTimeout(450); };
  await openA();
  const A = await p.evaluate(() => {
    const d = document.querySelector('#dlg'), cs = d.querySelector('.cs2'), x = cs.querySelector('.sx-x'), xr = x.getBoundingClientRect(), who = cs.querySelector('.cs-who'), wt = who.querySelector('.cs-wt').getBoundingClientRect();
    const due = cs.querySelector('.cs-due'), dl = due.querySelector('span').getBoundingClientRect(), da = due.querySelector('b').getBoundingClientRect();
    const vp = who.querySelector('[data-vplay]'), vr = vp && vp.getBoundingClientRect();
    const kids = [...cs.children].filter((c) => c.getBoundingClientRect().height > 0 && !c.classList.contains('cs-grip'));
    const gaps = kids.slice(1).map((c, i) => Math.round(c.getBoundingClientRect().top - kids[i].getBoundingClientRect().bottom));
    const pills = [...cs.querySelectorAll('.cs-pill')].map((b) => ({ t: b.textContent, bg: getComputedStyle(b).backgroundColor, c: getComputedStyle(b).color }));
    const hb = [...cs.querySelectorAll('.tx-hb')].map((b) => ({ t: b.innerText.trim(), c: getComputedStyle(b).color, bg: getComputedStyle(b).backgroundColor }));
    const ps = getComputedStyle(d.querySelector('.dlg-body') || d);
    return { x: [Math.round(xr.width), Math.round(xr.height), getComputedStyle(x).backgroundColor, getComputedStyle(x).color], xRight: Math.round(innerWidth - xr.right), xTop: Math.round(xr.top - who.getBoundingClientRect().top),
      cancel: !!d.querySelector('.cs-cancel'), det: !!d.querySelector('#csDet'), pills, sub: who.querySelector('small').textContent,
      due: { one: Math.abs((dl.top + dl.height / 2) - (da.top + da.height / 2)) < 6, fs: getComputedStyle(due.querySelector('b')).fontSize, amt: due.querySelector('b').textContent, lab: due.querySelector('span').textContent, bg: getComputedStyle(due).backgroundColor },
      full: (cs.querySelector('#csFull') || {}).textContent, part: (cs.querySelector('#csPart') || {}).textContent,
      fd: cs.querySelector('#txFullGo').innerText.replace(/\s+/g, ' '), hb, voice: vr ? { right: vr.left >= wt.right - 1 && vr.right <= xr.left + 1, w: Math.round(vr.width), t: (who.querySelector('.vp-t') || {}).textContent } : null,
      gaps, fits: d.getBoundingClientRect().top >= 0 && d.scrollHeight <= d.clientHeight + 1 && [...d.querySelectorAll('*')].every((e) => !(e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY))), top: Math.round(d.getBoundingClientRect().top) };
  });
  must(A.x[0] === 40 && A.x[1] === 40 && A.x[2] === 'rgb(238, 242, 246)' && A.x[3] === 'rgb(30, 58, 95)' && A.xTop < 8, '✕: 40dp, #EEF2F6, navy, at the top right');
  must(!A.cancel && !A.det, 'no "বাতিল" link, no "বিস্তারিত ›" link');
  must(A.pills.map((x) => x.t).join('|') === '+ নাম|+ ছবি' && A.pills.every((x) => x.bg === 'rgb(238, 244, 254)' && x.c === 'rgb(31, 95, 209)'), 'pills "+ নাম" "+ ছবি", blue on #EEF4FE');
  must(/নাম ছাড়া বাকি · আজ/.test(A.sub), `sub: "${A.sub}"`);
  must(A.due.one && A.due.fs === '34px' && A.due.amt === '৳৬০০' && A.due.lab === 'বাকি আছে', `বাকি আছে · ৳৬০০ on one line (34sp)`);
  must(/✓ পুরো ৳৬০০ পেলাম/.test(A.full) && /কিছু টাকা পেলাম/.test(A.part), 'the two green buttons');
  must(A.fd === 'পুরো বিস্তারিত পণ্য, ভয়েস নোট, আদায়, ইতিহাস ›', `"${A.fd}"`);
  must(A.hb.map((x) => x.t).join('|') === 'লুকান|মুছুন' && A.hb[1].c === 'rgb(201, 52, 43)' && A.hb[1].bg === 'rgb(255, 245, 244)', 'লুকান · a red মুছুন on #FFF5F4');
  must(A.voice && A.voice.right && A.voice.w === 40 && A.voice.t === '০:০৫', 'the voice: amber button + ০:০৫ at the right of the name row, left of ✕');
  must(A.gaps.every((g) => g >= 9 && g <= 11), `10dp between the blocks (${A.gaps.join(', ')})`);
  must(A.fits, `fits a 360×780 screen without scrolling (top ${A.top})`);
  await p.screenshot({ path: path.join(OUT, 'b088-1-popup.png') });
  await p.click('#dlg .sx-x'); await p.waitForTimeout(500); must(await closed(), '✕ closes it');
  await openA(); await p.mouse.click(180, 40); await p.waitForTimeout(500); must(await closed(), 'a tap outside closes it');
  await openA(); await p.evaluate(() => history.back()); await p.waitForTimeout(600); must(await closed(), 'Android back closes it');
  await openA();
  const g = await box('#dlg .cs-grip');
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: g.x + 10, y: g.y + 4 }] });
  for (let i = 1; i <= 10; i++) { await p.waitForTimeout(16); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: g.x + 10, y: g.y + 4 + i * 30 }] }); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(700);
  must(await closed(), 'a swipe down closes it');

  step('3 · from the pop-up: পুরো বিস্তারিত (and back to the list in place); লুকান; মুছুন → what changes → PIN');
  await p.evaluate(() => { const v = document.querySelector('#v-counter'); v.scrollTop = 140; }); await p.waitForTimeout(300);
  const sc0 = await p.$eval('#v-counter', (v) => v.scrollTop);
  await openA(); await p.click('#txFullGo'); await p.waitForSelector('.txf-wrap'); await p.waitForTimeout(500);
  const C1 = await p.evaluate(() => { const w = document.querySelector('.txf-wrap'); return { title: w.querySelector('h1').textContent, t: w.querySelector('.txf-body').innerText.replace(/\s+/g, ' '), btns: [...w.querySelectorAll('.txf-b')].map((b) => b.innerText.trim()), main: (w.querySelector('#txfPay') || {}).textContent || '' }; });
  must(C1.title === 'বাকির বিস্তারিত' && /বাকি দেওয়া ৳৬০০ দিয়েছে ৳০ বাকি আছে ৳৬০০/.test(C1.t), `"${C1.title}": বাকি দেওয়া ৳৬০০ · দিয়েছে ৳০ · বাকি আছে ৳৬০০`);
  must(/ভয়েস নোট/.test(C1.t) && /লাল টি-শার্ট, লম্বা, সন্ধ্যায় আসে/.test(C1.t) && /ইতিহাস বাকি দেওয়া/.test(C1.t) && /ভয়েস নোট যোগ/.test(C1.t) && /লিখেছেন করিম/.test(C1.t) && /হোমে দেখায় হ্যাঁ/.test(C1.t), 'voice, note, history (বাকি দেওয়া, ভয়েস নোট যোগ), info');
  must(C1.main === '✓ পুরো ৳৬০০ পেলাম' && C1.btns.join('|') === 'শেয়ার|লুকান|মুছুন', `bar: "${C1.main}" · ${C1.btns.join(' · ')}`);
  await p.click('.txf-wrap .txf-voice [data-vplay]'); await p.waitForTimeout(700);
  must(await p.evaluate(() => !!document.querySelector('.txf-wrap .txf-voice .vp.on')), 'the voice note plays (ring on)');
  await p.screenshot({ path: path.join(OUT, 'b088-2-details-quick.png') });
  await p.evaluate(() => history.back()); await p.waitForTimeout(600);
  must(!(await p.$('.txf-wrap')) && Math.abs((await p.$eval('#v-counter', (v) => v.scrollTop)) - sc0) < 2, 'back: the list, same scroll position');
  await openA(); await p.click('#edHide'); await p.waitForTimeout(900);
  must((await p.evaluate(() => (document.querySelector('.act-bar') || {}).innerText || '')).replace(/\s+/g, ' ').trim() === 'হোম থেকে লুকানো হয়েছে ফেরত আনুন' && !(await p.$(`#fdList [data-fid="${seed.qe}"]`)), 'লুকান: off Home, with the bar');
  await p.click('.act-bar .t-undo'); await p.waitForTimeout(900);
  await openA(); await p.click('#edDel'); await p.waitForSelector('#txdYes');
  must(/পুরোপুরি মুছে দেবেন\?/.test(await p.textContent('.txd')) && /যা বদলাবে/.test(await p.textContent('.txd')), 'মুছুন: "পুরোপুরি মুছে দেবেন?" with what changes');
  await p.click('#txdYes'); await p.waitForSelector('.txv-pad'); await padPin('1234'); await p.waitForTimeout(700);
  must(/লেনদেন মুছে ফেলা হয়েছে/.test(await p.evaluate(() => (document.querySelector('.act-bar') || {}).innerText || '')), 'PIN → deleted');
  await p.click('.act-bar .t-undo'); await p.waitForTimeout(900);
  must(!!(await p.$(`#fdList [data-fid="${seed.qe}"]`)), '(ফেরত আনুন)');

  step('4 · a cash sale and a বাকি আদায়: compact, ✕, the amount on the first line, nothing to scroll');
  const compact = async () => p.evaluate(() => {
    const d = document.querySelector('#dlg'), e = d.querySelector('.ed2'), x = e.querySelector('.sx-x'), top = e.querySelector('.ed-top'), h2 = top.querySelector('h2').getBoundingClientRect(), chip = top.querySelector('.htag').getBoundingClientRect();
    const who = e.querySelector('.eb-who'), amt = who.querySelector('.eb-amt');
    const order = ['.eb', '#txFullGo', '.eb-acts', '.tx-hd'].map((s) => { const el = e.querySelector(s); return el ? Math.round(el.getBoundingClientRect().top) : -1; });
    const acts = [...e.querySelectorAll('.eb-acts button')], ar = acts.map((b) => b.getBoundingClientRect());
    return { title: top.querySelector('h2').textContent, chip: top.querySelector('.htag').textContent, oneLine: Math.abs((h2.top + h2.height / 2) - (chip.top + chip.height / 2)) < 8, when: e.querySelector('.ed-when').textContent, whenFs: getComputedStyle(e.querySelector('.ed-when')).fontSize,
      x: !!x && Math.round(x.getBoundingClientRect().width) === 40, closeBtn: [...d.querySelectorAll('button')].some((b) => /^(বন্ধ|Close)$/.test(b.textContent.trim())), amt: amt.textContent, amtFs: getComputedStyle(amt).fontSize, amtCol: getComputedStyle(amt).color,
      amtLine: Math.abs(amt.getBoundingClientRect().top - who.querySelector('b').getBoundingClientRect().top) < 12, rows: [...e.querySelectorAll('.eb .eb-r')].map((r) => r.innerText.replace(/\s+/g, ' ').trim()), full: (e.querySelector('.eb .ed-full') || {}).textContent || '',
      boxBg: getComputedStyle(e.querySelector('.eb')).backgroundColor, boxR: getComputedStyle(e.querySelector('.eb')).borderTopLeftRadius, order, acts: acts.map((b) => b.innerText.trim()), actsRow: ar.every((r) => Math.abs(r.top - ar[0].top) < 2), actH: ar.map((r) => Math.round(r.height)),
      hb: [...e.querySelectorAll('.tx-hb')].map((b) => b.innerText.trim()), noScroll: d.scrollHeight <= d.clientHeight + 1 && [...d.querySelectorAll('*')].every((el) => !(el.scrollHeight > el.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(el).overflowY))), top: Math.round(d.getBoundingClientRect().top), vh: innerHeight };
  });
  await sheet(seed.cash);
  let B = await compact();
  must(/^বিক্রি #[০-৯]+$/.test(B.title) && B.chip === 'ক্যাশ' && B.oneLine && /করিম করেছেন/.test(B.when) && B.whenFs === '13px', `header: "${B.title}" + "${B.chip}" on one line; "${B.when}" (13sp)`);
  must(B.x && !B.closeBtn, '✕ at the right; no Close button at the bottom');
  must(B.amt === '৳৫০০' && B.amtFs === '22px' && B.amtCol === 'rgb(26, 138, 74)' && B.amtLine, 'the amount (22sp, green) on the first line');
  must(B.rows.some((r) => /^বিস্কুট ১ × ৳৫০০ ৳৫০০$/.test(r)) && B.rows.some((r) => /^এখন দিলেন · ক্যাশ ৳৫০০$/.test(r)) && /পুরো টাকা দেওয়া ✓/.test(B.full), `rows: ${B.rows.join(' | ')} | ${B.full}`);
  must(B.boxBg === 'rgb(247, 248, 250)' && B.boxR === '16px', 'one grey box (#F7F8FA, 16dp)');
  must(B.order.every((y, i) => i === 0 || y > B.order[i - 1]), 'box → পুরো বিস্তারিত → actions → লুকান / মুছুন');
  must(B.acts.join('|') === 'প্রিন্ট|শেয়ার|বদলান|ফেরত' && B.actsRow && B.actH.every((h) => h >= 48 && h <= 56), `actions in one row (${B.acts.join(' · ')}), ${B.actH[0]}dp`);
  must(B.hb.join('|') === 'লুকান|মুছুন', 'লুকান · মুছুন');
  must(B.noScroll && B.top >= B.vh * 0.38, `no scrolling; in the lower ~60% (top ${B.top} of ${B.vh})`);
  await p.screenshot({ path: path.join(OUT, 'b088-3-cash.png') });
  await p.click('#dlg .sx-x'); await p.waitForTimeout(500); must(await closed(), '✕ closes it');
  await sheet(seed.pq);
  B = await compact();
  must(B.title === 'বাকি আদায়' && B.chip === 'আদায়' && B.amt === '+৳১,২০০' && B.amtCol === 'rgb(31, 95, 209)', `"${B.title}" + "${B.chip}", +৳১,২০০ in blue`);
  must(B.rows.some((r) => /^টাকা দেওয়ার মাধ্যম ক্যাশ$/.test(r)) && B.rows.some((r) => /^ব্যালেন্স ৳১,২০০ → ৳০$/.test(r)) && B.rows.some((r) => /^\+ নাম খাতা খুলুন ›$/.test(r)), `rows: ${B.rows.join(' | ')}`);
  must(B.acts.join('|') === 'প্রিন্ট|শেয়ার' && B.noScroll && B.top >= B.vh * 0.38, 'প্রিন্ট · শেয়ার; no scrolling; lower part of the screen');
  await p.screenshot({ path: path.join(OUT, 'b088-4-received.png') });
  await p.evaluate(() => history.back()); await p.waitForTimeout(500); must(await closed(), 'Android back closes it');

  step('5 · পুরো বিস্তারিত of the part-paid sale: items, payments and the edit in time order; numbers as the খাতা; collect the rest');
  await p.evaluate((id) => window.__fl.full(id), seed.s1); await p.waitForSelector('.txf-wrap'); await p.waitForTimeout(500);
  const khata = await p.evaluate(async (k) => (await window.fl.call('svc.history', { from: 0 })).rows.find((r) => r.id === k), seed.s1);
  const C = await p.evaluate(() => { const w = document.querySelector('.txf-wrap'); return { title: w.querySelector('h1').textContent, chip: [...w.querySelectorAll('.txf-chips .htag')].map((x) => x.textContent), cols: [...w.querySelectorAll('.txf-col')].map((c) => c.innerText.replace(/\s+/g, ' ')),
    items: [...w.querySelectorAll('.txf-it')].map((r) => r.innerText.replace(/\s+/g, ' ').trim()), ev: [...w.querySelectorAll('.txf-ev')].map((r) => r.innerText.replace(/\s+/g, ' ').trim()), main: (w.querySelector('#txfPay') || {}).textContent || '', btns: [...w.querySelectorAll('.txf-b')].map((b) => b.innerText.trim()),
    head: getComputedStyle(w.querySelector('.txf-h')).backgroundColor, cards: [...w.querySelectorAll('.txf-card')].map((c) => getComputedStyle(c).borderTopLeftRadius) }; });
  must(/^বিক্রি #[০-৯]+-এর বিস্তারিত$/.test(C.title) && C.chip.join('|') === 'কিছু দিয়েছে' && C.head === 'rgb(30, 58, 95)', `"${C.title}", chip কিছু দিয়েছে, navy header`);
  must(C.cols.join(' | ') === 'মোট ৳৫৭৫ | দিয়েছে ৳৩১০ | বাকি আছে ৳২৬৫' && khata.bk.left === 26500, `numbers: ${C.cols.join(' · ')} (the খাতা: ৳${khata.bk.left / 100} left)`);
  must(C.items.length === 2 && /^চাল \(মিনিকেট\) ৫ কেজি × ৳৭৮ ৳৩৯০$/.test(C.items[0]) && /^তীর সয়াবিন তেল ১লি ১ × ৳১৮৫ ৳১৮৫$/.test(C.items[1]), `items: ${C.items.join(' | ')}`);
  must(C.ev.length === 3 && /^বাকি বিক্রি .*৳১১০ দিয়েছে ক্যাশ.*৳৫৮০$/.test(C.ev[0]) && /^বদলানো হয়েছে: তীর সয়াবিন তেল ১লি-এর দাম ৳১৯০ → ৳১৮৫/.test(C.ev[1]) && /^বাকি আদায় .*ক্যাশ.*\+৳২০০$/.test(C.ev[2]), `timeline: ${C.ev.join(' ‖ ')}`);
  must(C.cards.every((r) => r === '16px'), 'white cards, 16dp');
  must(C.main === '✓ বাকিটা পেলাম ৳২৬৫' && C.btns.join('|') === 'বদলান|ফেরত|লুকান|মুছুন', `bar: "${C.main}" · ${C.btns.join(' · ')}`);
  await p.screenshot({ path: path.join(OUT, 'b088-5-details-sale.png') });
  const hb0 = await box('.txf-h'), bb0 = await box('.txf-bar');
  await p.$eval('.txf-body', (b) => { b.scrollTop = 400; }); await p.waitForTimeout(200);
  const hb1 = await box('.txf-h'), bb1 = await box('.txf-bar');
  must(hb0.y === hb1.y && bb0.y === bb1.y && (await p.$eval('.txf-body', (b) => b.scrollTop)) > 0, 'the page scrolls; the header and the bottom bar stay');
  await p.click('#txfPay'); await p.waitForTimeout(1500);
  const C2 = await p.evaluate(() => { const w = document.querySelector('.txf-wrap'); return { chip: [...w.querySelectorAll('.txf-chips .htag')].map((x) => x.textContent).join('|'), cols: [...w.querySelectorAll('.txf-col')].map((c) => c.innerText.replace(/\s+/g, ' ')).join(' | '), main: !!w.querySelector('#txfPay'), ev: w.querySelectorAll('.txf-ev').length }; });
  must(C2.chip === 'আদায় হয়েছে' && C2.cols === 'মোট ৳৫৭৫ | দিয়েছে ৳৫৭৫ | বাকি আছে ৳০' && !C2.main && C2.ev === 4, 'বাকিটা পেলাম: paid (৳০ left), the main button gone, the payment in the timeline');
  must((await p.evaluate(async (k) => (await window.fl.call('svc.listCustomers', {})).find((c) => c.id === k).due, seed.k)) === 0, 'the খাতা agrees: ৳০');
  await p.click('.txf-back'); await p.waitForTimeout(500);

  step('6 · 360/412 · light/night · bn/en');
  for (const [vw, vh] of [[360, 780], [412, 915]]) for (const theme of ['light', 'dark']) for (const lang of ['bn', 'en']) {
    await p.setViewportSize({ width: vw, height: vh });
    await p.evaluate(async ([th, lg]) => { await window.fl.call('local.set', { theme: th, lang: lg }); }, [theme, lang]); await p.waitForTimeout(1500);
    await p.goto('file://' + APP); await unlock(); await p.waitForTimeout(700);
    const tag = `${vw}x${vh}-${theme === 'light' ? 'day' : 'night'}-${lang}`;
    await openA();
    const a = await p.evaluate(() => { const d = document.querySelector('#dlg'); return { fits: d.getBoundingClientRect().top >= 0 && d.scrollHeight <= d.clientHeight + 1, fd: document.querySelector('#txFullGo b').textContent, hb: [...document.querySelectorAll('.tx-hb')].map((b) => b.innerText.trim()).join('|'), x: getComputedStyle(document.querySelector('.sx-x')).backgroundColor, bg: getComputedStyle(d).backgroundColor, ov: [...d.querySelectorAll('.cs2 *')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible' && getComputedStyle(e).textOverflow !== 'ellipsis').map((e) => e.className + ':' + e.scrollWidth + '/' + e.clientWidth).join(',') }; });
    must(a.fits && a.fd === (lang === 'bn' ? 'পুরো বিস্তারিত' : 'Full details') && a.hb === (lang === 'bn' ? 'লুকান|মুছুন' : 'Hide|Delete') && !a.ov, `${tag}: pop-up fits, "${a.fd}", ${a.hb} ` + JSON.stringify(a));
    if (theme === 'dark') must(a.x === 'rgb(46, 61, 84)' && a.bg === 'rgb(26, 38, 56)', `${tag}: night sheet #1A2638, ✕ #2E3D54 (${a.bg}, ${a.x})`);
    await p.screenshot({ path: path.join(OUT, `b088-${tag}-1.png`) });
    await p.click('#dlg .sx-x'); await p.waitForTimeout(400);
    await sheet(seed.cash);
    const b = await p.evaluate(() => { const d = document.querySelector('#dlg'); return { fits: d.scrollHeight <= d.clientHeight + 1, top: d.getBoundingClientRect().top, box: getComputedStyle(document.querySelector('.eb')).backgroundColor, amt: getComputedStyle(document.querySelector('.eb-amt')).color }; });
    must(b.fits && b.top >= vh * 0.38, `${tag}: the cash sale sheet fits in the lower part`);
    if (theme === 'dark') must(b.box === 'rgb(20, 32, 51)' && b.amt === 'rgb(79, 224, 143)', `${tag}: night box #142033, green #4FE08F`);
    await p.screenshot({ path: path.join(OUT, `b088-${tag}-2.png`) });
    await p.evaluate(() => document.querySelector('#dlg').close());
    await p.evaluate((id) => window.__fl.full(id), seed.s1); await p.waitForSelector('.txf-wrap'); await p.waitForTimeout(400);
    const c = await p.evaluate(() => { const w = document.querySelector('.txf-wrap'); return { card: getComputedStyle(w.querySelector('.txf-card')).backgroundColor, ov: [...w.querySelectorAll('.txf-card *, .txf-bar *')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible' && getComputedStyle(e).textOverflow !== 'ellipsis').map((e) => e.className + ':' + e.textContent.slice(0, 30)).join(','), t: w.querySelector('h1').textContent }; });
    must(!c.ov && (lang === 'bn' ? /বিস্তারিত$/ : /details$/).test(c.t), `${tag}: details "${c.t}", nothing cut`);
    if (theme === 'dark') must(c.card === 'rgb(26, 38, 56)', `${tag}: night cards #1A2638`);
    await p.screenshot({ path: path.join(OUT, `b088-${tag}-3.png`) });
    await p.click('.txf-back'); await p.waitForTimeout(300);
  }
  await p.evaluate(() => window.fl.call('local.set', { theme: 'light', lang: 'bn' }));
  must(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await browser.close();
}
main().then(() => { console.log('\nb088 passed'); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
