#!/usr/bin/env node
/*
 * b137 — the card shown to the customer after a save fits every text size and stays clear of the status bar.
 *  1. the saved card, for a baki and for a payment: with and without a phone number, a limit line, a promise line, a 40-letter name,
 *     ৳12,34,567; at 320x568, 360x640, 360x800, 412x915; Small, Normal, Large; Bangla and English; dark and light; bottom bar 0 / 24 / 48:
 *     it is exactly as wide and as high as the screen; its first line starts under the status bar (32px); nothing passes a side or is cut;
 *     no amount is cut or breaks over two lines; every button can be tapped; what is above the buttons can be scrolled to its end
 *  2. real taps: OK, Say again, Undo, Print, WhatsApp; the back of a cut-out (left / right insets)
 *  3. no raw vw / vh / dvh in the app's own rules (they are wrong inside the zoomed page), and the scan hint stays under its frame
 *  4. the three texts that were cut      5. "Ask today" with a very big sum at 320px, Large
 *  6. the two lists of people to remind, with many people in them: every row whole, its buttons in it (found by b132 at Small)
 *   node test/b137.js      ONLY=1,4 runs those parts · a picture of each size in test/out/b137-*.png
 *   The app's own functions are opened by name through the same hook as b132 (in the built test page only).
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');
const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-137-'));
const J = JSON.stringify, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), DAY = 86400000, TOP = 32;
const step = (m) => console.log(`\n▶ ${m}`), ok = (m) => console.log(`  ✓ ${m}`);
const bad = new Map(); const no = (m, at = '') => { if (!bad.has(m)) { bad.set(m, 0); console.log(`  ✗ ${m}${at ? ` — ${at}` : ''}`); } bad.set(m, bad.get(m) + 1); };
const is = (what, got, want = true) => { if (J(got) === J(want)) ok(what); else no(`${what}: ${J(got)}, want ${J(want)}`); };
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean), run = (k) => !ONLY.length || ONLY.includes(String(k));
const LONG_EN = 'Mohammad Shafiqul Islam Chowdhury Stores', LONG_BN = 'মেসার্স আলহাজ্ব রফিকুল ইসলাম এন্টারপ্রাইজ';

async function seed([DAY, LONG_EN, LONG_BN]) {
  const f = window.fl.call, X = {}, T = Date.now();
  await f('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' }); await f('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: 'জয়তুন স্টোর' });
  await f('local.set', { confirmAfterSave: true, speakAloud: false }); await f('usage.set', { on: false }).catch(() => {});
  const C = async (k, name, phone, due, lim, prom) => {
    X[k] = (await f('svc.createCustomer', { name, phone, pageNo: Object.keys(X).length + 1 })).id; if (lim) await f('svc.updateCustomer', { id: X[k], creditLimit: lim });
    await f('svc.createSale', { customerId: X[k], amount: due, paid: 0 }); if (prom) await f('svc.setPromise', { id: X[k], at: T + 5 * DAY, amount: due, note: '' });
  };
  await C('small', 'রহিমা বেগম', '01712000001', 120000); await C('en', LONG_EN, '01712000002', 246913400, 500000000, true); await C('bn', LONG_BN, '', 246913400, 500000000, true);
  X.entry = (await f('svc.createSale', { customerId: X.small, amount: 20000, paid: 0 })).id; await f('svc.createProduct', {}).catch(() => {});
  await f('svc.saveProduct', { name: 'Dry fruit', price: 24000, unit: 'pcs' }); await f('svc.addReminder', { customerId: X.en, at: T + 3600e3 }).catch((e) => { X.err = e.message; });
  return X;
}

/** What is wrong with the card that is open (bar: the bottom bar). */
const LOOK = ([bar, TOP]) => {
  const out = [], d = document.querySelector('#savedDlg'); if (!d || !d.open) return ['the card is not open'];
  const WW = innerWidth, HH = innerHeight, z = +getComputedStyle(document.body).zoom || 1, R = (e) => e.getBoundingClientRect(), r = R(d), top = d.querySelector('.sc-top') || d.querySelector('.sc-in');
  if (Math.abs(r.left) > 1 || Math.abs(r.right - WW) > 1) out.push(`the card is ${r.left.toFixed(0)} to ${r.right.toFixed(0)} wide, the screen 0 to ${WW}`);
  if (Math.abs(r.top) > 1 || Math.abs(r.bottom - HH) > 1) out.push(`the card is ${r.top.toFixed(0)} to ${r.bottom.toFixed(0)} high, the screen 0 to ${HH}`);
  for (const e of [d, ...d.querySelectorAll('*')]) if (!e.closest('svg') && e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).display !== 'inline') out.push(`${e.className || e.tagName} is wider than its box (${e.scrollWidth} > ${e.clientWidth})`);
  const lines = (e) => { const g = document.createRange(); g.selectNodeContents(e); return [...g.getClientRects()].filter((x) => x.width > 1); };
  const texts = (q) => { const w = document.createTreeWalker(d.querySelector(q) || d, NodeFilter.SHOW_TEXT), a = []; while (w.nextNode()) if (w.currentNode.data.trim() && R(w.currentNode.parentElement).width) a.push([w.currentNode.parentElement, lines(w.currentNode)]); return a; };
  // at its top
  top.scrollTop = 0; const t0 = top.getBoundingClientRect(), h2 = lines(d.querySelector('#scHead'))[0];
  if (h2.top < TOP + 8) out.push(`the title starts at ${h2.top.toFixed(0)}, the status bar ends at ${TOP}`);
  for (const [e, ls] of texts('.sc-in')) for (const l of ls) { if (l.left < 15 * z - 1 || l.right > WW - 15 * z + 1) { out.push(`"${e.textContent.trim().slice(0, 20)}" is ${l.left.toFixed(0)} to ${l.right.toFixed(0)}`); break; } }
  // no amount breaks
  for (const e of d.querySelectorAll('.sc-amt, .sc-chg s, .sc-chg b')) { const ls = lines(e); if (ls.some((l) => Math.abs(l.top - ls[0].top) > 4)) out.push(`${e.textContent} breaks over two lines`); if (!/^৳/.test(e.textContent)) out.push('no amount'); const c = e.closest('.sc-mid, .sc-due').getBoundingClientRect(); if (ls.some((l) => l.right > c.right + 1 || l.left < c.left - 1)) out.push(`${e.textContent} leaves its box`); }
  // the buttons: in the screen, clear of the bar, not covered, not cut, big enough
  const bs = [...d.querySelectorAll('.sc-foot button, .sc-foot a')]; let foot = Infinity;
  for (const b of bs) {
    const k = R(b), n = b.textContent.trim(); foot = Math.min(foot, k.top);
    if (k.bottom > HH - bar - 8 + 0.6) out.push(`${n} ends at ${k.bottom.toFixed(0)} of ${HH - bar}`); if (k.height < 44 - 0.6) out.push(`${n} is ${k.height.toFixed(0)} high`); if (k.width < 48) out.push(`${n} is ${k.width.toFixed(0)} wide`);
    for (const [fx, fy] of [[.5, .5], [.08, .2], [.92, .8]]) { const h = document.elementFromPoint(k.left + k.width * fx, k.top + k.height * fy); if (!h || !b.contains(h)) { out.push(`${n} cannot be tapped`); break; } }
    const ls = lines(b); if (ls.some((l) => l.left < k.left + 1 || l.right > k.right - 1)) out.push(`${n} is cut`);
    if (b.id === 'scWa') { if (n !== 'WhatsApp') out.push(`the WhatsApp button says "${n}"`); const row = bs.filter((x) => x !== b && Math.abs(R(x).top - k.top) < 4).length, o = R(d.querySelector('#scOk')); if (!row && Math.abs(k.width - o.width) > 1.5) out.push('WhatsApp on its own row is not the full width'); }
  }
  if (foot < t0.bottom - 1) out.push('the buttons lie over what scrolls'); if (t0.height < 80) out.push(`only ${t0.height.toFixed(0)}px is left above the buttons`);
  // to its end: the spoken text can be read
  top.scrollTop = top.scrollHeight; const tx = R(d.querySelector('.sc-text')); if (tx.bottom > R(top).bottom + 1) out.push(`the spoken text ends ${tx.bottom.toFixed(0)}, the buttons start ${foot.toFixed(0)}`); top.scrollTop = 0;
  return out;
};

async function main() {
  const srv = await startMockServer(); srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'জয়তুন স্টোর', ownerName: 'করিম', plan: 'standard', days: 900, maxDevices: 9 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, J({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  const hook = path.join(TMP, 'hook.js');
  fs.writeFileSync(hook, `const fs=require('fs'),r=fs.readFileSync;fs.readFileSync=function(f,...a){let s=r.call(this,f,...a);if(typeof s==='string'&&/renderer[\\\\/]app\\.js$/.test(String(f))){const n=[...new Set([...s.matchAll(/^  (?:async )?function (\\w+)/gm)].map((m)=>m[1]))];s=s.replace('  window.__fl = {',()=>'  window.__all = {'+n.map((x)=>x+':typeof '+x+'==="function"?'+x+':null').join(',')+'};\\n  window.__fl = {');}return s;};`);
  execFileSync(process.execPath, ['--require', hook, path.join(__dirname, '..', 'build.js')], { stdio: 'ignore', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka', permissions: ['camera'], userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.goto('file://' + APP); await p.waitForSelector('.lang-card', { timeout: 60000 }); await p.click('.lang-card[data-pick="bn"]'); await p.click('#langGo');
  const X = await p.evaluate(seed, [DAY, LONG_EN, LONG_BN]); if (X.err) throw new Error(X.err);
  await sleep(1500); await p.goto('file://' + APP);
  await p.waitForFunction(() => document.querySelector('.pinpad') || document.querySelector('#homeReceive') || /কাউন্টারে কে আছেন/.test(document.body.innerText), null, { timeout: 60000 });
  if (!(await p.$('.pinpad')) && !(await p.$('#homeReceive'))) { await p.getByText('করিম', { exact: true }).first().click(); await p.waitForSelector('.pinpad'); }
  if (await p.$('.pinpad')) for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`); await p.waitForSelector('#homeReceive', { timeout: 30000, state: 'attached' }); await sleep(1200);
  const look = async (w, h, ts, lang, theme) => { await p.setViewportSize({ width: w, height: h }); await p.evaluate(async (a) => { await window.fl.call('local.set', a); }, { textSize: ts, lang, theme }); await p.waitForFunction(([t, l, th]) => { const d = document.documentElement; return d.dataset.ts === t && d.lang === l && d.dataset.theme === th; }, [ts, lang, theme], { timeout: 8000 }); await sleep(350); };
  const insets = (b, t = TOP, s = 0) => p.evaluate(([b, t, s]) => { const d = document.documentElement.style; for (const [k, v] of [['top', t], ['bottom', b], ['left', s], ['right', s]]) d.setProperty('--safe-area-inset-' + k, v + 'px'); }, [b, t, s]);
  /** the card, opened the way a save opens it; the first touch stops its 8 seconds */
  const card = async (kind, c, amount, o = {}) => {
    await p.evaluate(async ([kind, c, amount, o, entry]) => { const old = document.querySelector('#savedDlg'); if (old && old.__close) old.__close(); window.__undone = 0; await window.__all.savedConfirm({ kind, customerId: c, amount, method: 'cash', note: o.note || '', entryId: entry, undo: () => { window.__undone++; } }); document.querySelector('#savedDlg').dispatchEvent(new PointerEvent('pointerdown')); }, [kind, c, amount, o, X.entry]);
    await p.evaluate(() => document.fonts.ready);
  };
  const SIZES = [[320, 568], [360, 640], [360, 800], [412, 915]], TS = ['s', 'm', 'l'], NAME = { s: 'small', m: 'normal', l: 'large' };

  if (run(1)) {
    step('1 · the saved card: 2 kinds · 3 customers · 4 screens · 3 text sizes · Bangla / English · dark / light · bars 0, 24, 48');
    let n = 0; const own = new Set(), same = new Set();
    for (const lang of ['bn', 'en']) for (const theme of ['light', 'dark']) for (const ts of TS) for (const [w, h] of SIZES) {
      await look(w, h, ts, lang, theme);
      for (const kind of ['baki', 'pay']) for (const [who, amt] of [['small', 20000], ['en', 123456700], ['bn', 123456700]]) {
        await insets(48); await card(kind, X[who], amt, { note: who === 'small' ? '' : 'Dry fruit × 5, Shorishar tel 1L × 2' });
        const st = await p.evaluate(() => { const q = (s) => document.querySelector('#savedDlg ' + s); return { wa: !!q('#scWa'), warn: !!q('.sc-warn'), print: !!q('#scPrint'), undo: !!q('#scUndo'), row: !!q('#scWa') && Math.abs(q('#scWa').getBoundingClientRect().top - q('#scAgain').getBoundingClientRect().top) < 4 }; });
        if (st.wa !== (who !== 'bn') || st.warn !== (who !== 'small') || st.print !== (kind === 'pay') || st.undo !== (kind === 'baki')) no(`the card of ${who} (${kind}) is not the one that is meant: ${J(st)}`);
        if (st.wa) (st.row ? same : own).add(`${lang} ${ts} ${w}`);
        for (const b of [48, 24, 0]) { await insets(b); n++; for (const x of await p.evaluate(LOOK, [b, TOP])) no(x, `${kind} ${who} ${w}x${h} ${lang} ${theme} ${ts} bar ${b}`); }
        if (theme === 'light' && ((w === 360 && h === 800) || w === 320) && who === (lang === 'en' ? 'en' : 'small')) { await insets(48); await p.waitForFunction(() => !document.getAnimations().some((x) => x.playState === 'running' && x.effect.getComputedTiming().iterations !== Infinity)); await p.screenshot({ path: path.join(OUT, `b137-card-${kind}-${NAME[ts]}-${w}-${lang}.png`) }); }
        // OK, with a finger
        const c = await p.evaluate(() => { const r = document.querySelector('#scOk').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); await p.touchscreen.tap(...c);
        if (await p.evaluate(() => new Promise((r) => { let k = 0; const go = () => (!document.querySelector('#savedDlg') ? r(false) : k++ > 30 ? r(true) : setTimeout(go, 20)); go(); }))) no('OK does not close the card', `${kind} ${w}x${h} ${lang} ${ts}`);
      }
    }
    ok(`${n} looks at it; WhatsApp beside the others in ${same.size} of ${same.size + own.size} size / language pairs, else on its own row`);
  }

  if (run(2)) {
    step('2 · real taps, and the insets of a cut-out');
    const tap = async (q) => { const c = await p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, q); await p.touchscreen.tap(...c); await sleep(150); };
    await p.evaluate(() => { window.__said = 0; const s = window.__flSayer, o = s.say; s.say = async (...a) => { window.__said++; return o.apply(s, a); }; window.__prints = 0; const c = window.fl.call; window.fl.call = function (n, ...a) { if (/print|receipt/i.test(n)) window.__prints++; return c.call(this, n, ...a); }; window.__wa = 0; document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('#scWa')) { window.__wa++; e.preventDefault(); } }, true); });
    await p.evaluate(() => window.fl.call('local.set', { speakAloud: true }));
    for (const [w, h, ts, lang] of [[320, 568, 'l', 'en'], [360, 800, 's', 'bn'], [360, 640, 'm', 'en'], [412, 915, 'l', 'bn']]) {
      const tag = `${w}x${h} ${lang} ${ts}`; await look(w, h, ts, lang, 'light'); await insets(48);
      await card('baki', X.en, 123456700); const s0 = await p.evaluate(() => window.__said); await tap('#scAgain'); await tap('#scWa'); const a = await p.evaluate((s) => [window.__said - s, window.__wa], s0); await p.evaluate(() => { window.__wa = 0; }); await tap('#scUndo'); await sleep(200);
      is(`${tag}: Say again speaks, WhatsApp opens, Undo undoes and closes`, [a[0] >= 1, a[1], await p.evaluate(() => [window.__undone, !!document.querySelector('#savedDlg')])], [true, 1, [1, false]]);
      await card('pay', X.en, 123456700); await p.evaluate(() => { window.__prints = 0; }); await tap('#scPrint'); await sleep(900); const pr = await p.evaluate(() => window.__prints > 0 || !!document.querySelector('#dlg[open]')); is(`${tag}: Print prints`, pr);
      await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d && d.open) { d._beforeClose = null; d.close(); } const s = document.querySelector('#savedDlg'); if (s) s.__close(); document.querySelectorAll('#toasts > *').forEach((x) => x.remove()); });
    }
    await p.evaluate(() => window.fl.call('local.set', { speakAloud: false }));
    for (const ts of TS) { await look(360, 800, ts, 'bn', 'light'); await insets(24, TOP, 30); await card('pay', X.en, 123456700); const r = await p.evaluate(() => { const a = document.querySelector('#scOk').getBoundingClientRect(), z = +getComputedStyle(document.body).zoom || 1; return [Math.round(a.left - 30 - 16 * z), Math.round(innerWidth - a.right - 30 - 16 * z)]; }); is(`${NAME[ts]}: 16px more than a cut-out of 30px on each side`, r.map((x) => Math.abs(x) <= 1), [true, true]); await p.evaluate(() => document.querySelector('#savedDlg').__close()); }
    await insets(48);
  }

  if (run(3)) {
    step('3 · raw vw / vh / dvh, and the scan hint');
    const R = path.join(__dirname, '..', '..', 'desktop', 'src', 'renderer'), raw = [];
    for (const f of ['styles.css', 'app.js']) fs.readFileSync(path.join(R, f), 'utf8').split('\n').forEach((l, i) => { if (/--colx:|^html(\[data-ts="[ls]"\])?\{--vh:/.test(l)) return; for (const m of l.matchAll(/(?<![\w.#$-])\d+(?:\.\d+)?[dsl]?v[wh]\b/g)) raw.push(`${f}:${i + 1} ${m[0]}`); });
    is('no raw vw / vh / dvh is left', raw, []);
    for (const ts of TS) for (const [w, h] of [[320, 640], [360, 800]]) {
      await look(w, h, ts, 'en', 'light'); await insets(48); await p.evaluate(() => { localStorage.setItem('fl.camWhy', '1'); window.__all.scanProduct({ simple: true }); }); await p.waitForSelector('.pscan-dlg .ps-frame'); await sleep(700);
      const r = await p.evaluate(() => { const a = document.querySelector('.pscan-dlg .ps-frame').getBoundingClientRect(), b = document.querySelector('.sp-hint').getBoundingClientRect(), s = document.querySelector('.sp-shut').getBoundingClientRect(); return { gap: Math.round(b.top - a.bottom), share: Math.round(a.height / innerHeight * 100), ratio: Math.round(a.height / innerWidth * 100), over: b.bottom > s.top + 1, room: Math.round(s.top - b.bottom), tap: !!document.elementFromPoint((s.left + s.right) / 2, s.top + 6).closest('.sp-shut') }; });
      if (ts === 'l') await p.screenshot({ path: path.join(OUT, `b137-scan-large-${w}.png`) });
      if (r.gap < 8 || r.gap > 30 || !r.tap || r.over /* (b138: never, also on a short screen) */ || (Math.min(Math.abs(r.share - 52), Math.abs(r.ratio - 95)) > 1 && !(r.share < 52 && r.ratio < 95 && r.room <= 60) /* (b138: shorter only where the hint comes near the button) */)) no(`${w}x${h} ${ts}: the hint is ${r.gap}px under the frame, the frame ${r.share}% high, ${r.ratio}% of the width, over the button: ${r.over}, which can be tapped: ${r.tap}`); else ok(`${w}x${h} ${NAME[ts]}: the hint is ${r.gap}px under the frame, the frame ${r.share}% high, the button ${r.room}px under the hint`);
      await p.evaluate(() => document.querySelectorAll('.pscan-dlg').forEach((d) => { if (d.__close) d.__close(); else d.close(); if (d.isConnected) d.remove(); })); await sleep(200);
    }
  }

  const cut = (q) => p.evaluate((q) => [...document.querySelectorAll(q)].map((e) => { const r = e.getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(e); const ls = [...g.getClientRects()].filter((x) => x.width > 1); return { t: e.textContent.trim(), cut: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2 || ls.some((l) => l.left < r.left - 1 || l.right > r.right + 1 || l.top < r.top - 2 || l.bottom > r.bottom + 2), lines: new Set(ls.map((l) => Math.round(l.top / 6))).size, h: r.height }; }), q);
  const shut = () => p.evaluate(() => { const d = document.querySelector('#dlg'); if (d && d.open) { d._beforeClose = null; d.close(); } });
  if (run(4)) {
    step('4 · three texts that were cut');
    for (const lang of ['en', 'bn']) for (const ts of TS) for (const [w, h] of [[320, 568], [360, 640], [360, 800], [412, 915]]) {
      const tag = `${w}x${h} ${lang} ${ts}`; await look(w, h, ts, lang, 'light'); await insets(24);
      await p.evaluate(() => document.querySelector('#nav .sellfab').click()); await p.waitForSelector('#sellPart'); await sleep(450);
      for (const m of ['amt', 'items']) {
        await p.evaluate((m) => { const b = document.querySelector(`[data-smode="${m}"]`); if (b) b.click(); }, m); await sleep(150); const [a] = await cut('#sellPart small'), low = await p.evaluate(() => document.querySelector('.sell-dock').getBoundingClientRect().bottom <= innerHeight + 1);
        if (a.h && (a.cut || a.lines > 2)) no(`${tag} ${m}: "${a.t}" is cut (${a.lines} lines)`); if (!low) no(`${tag} ${m}: the sell buttons leave the screen`);
        if (w === 360 && h === 800 && lang === 'en' && ts !== 's' && m === 'amt') await p.screenshot({ path: path.join(OUT, `b137-sell-${NAME[ts]}.png`) });
      }
      await shut(); await sleep(260);
      await p.evaluate(() => window.__all.quickDetails({ id: 'x', quick: 1, name: '', notes: 'লাল জামা', due: 5000 })); await p.waitForSelector('#qdLink'); await sleep(350);
      for (const x of await cut('.qd-acts button')) if (x.cut || x.h < 42) no(`${tag}: "${x.t}" is cut`); if (w === 360 && h === 800 && lang === 'en' && ts === 'l') await p.screenshot({ path: path.join(OUT, 'b137-details-large.png') }); await shut(); await sleep(260);
      await p.evaluate(() => window.__all.impEdit({ name: 'রহিম', phone: '', amount: 5000 }, () => {})); await p.waitForSelector('.imp-dir'); await sleep(350);
      for (const x of await cut('.imp-dir button')) if (x.cut || x.h < 42) no(`${tag}: "${x.t}" is cut`); if (w === 320 && lang === 'en' && ts === 'l') await p.screenshot({ path: path.join(OUT, 'b137-correct-large.png') }); await shut(); await sleep(260);
    }
    ok('looked at in 24 sizes');
  }

  if (run(5)) {
    step('5 · "Ask today" on the Khata page');
    for (const lang of ['en', 'bn']) for (const ts of TS) for (const w of [320, 360, 412]) {
      await look(w, 800, ts, lang, 'light'); await p.evaluate(() => document.querySelector('#nav [data-tab="khata"]').click()); await p.waitForSelector('#kpToday'); await sleep(500);
      const r = await p.evaluate(() => {
        const c = document.querySelector('#kpToday'), z = +getComputedStyle(document.body).zoom || 1, B = (q) => c.querySelector(q).getBoundingClientRect(), m = B('.kt-m'), a = B('.kt-a'), k = c.getBoundingClientRect(), out = [];
        for (const e of c.querySelectorAll('.kt-t>span, small')) { const n = e.firstChild, t = n.data; for (const x of t.matchAll(/\S+/g)) { const g = document.createRange(); g.setStart(n, x.index); g.setEnd(n, x.index + x[0].length); const ls = [...g.getClientRects()].filter((y) => y.width > 1); if (ls.some((y) => Math.abs(y.top - ls[0].top) > 4)) out.push(`"${x[0]}" breaks`); } }
        if (a.right > k.right - 10 || a.left < k.left + 10) out.push('the amount leaves the card'); if (m.width / z < 129) out.push(`only ${Math.round(m.width / z)}px for the words`);
        const under = a.top >= m.bottom - 1, room = (k.width / z) - 2 * 17.5 - 40 - 20 - a.width / z; if (under !== room < 130) out.push(`the amount is ${under ? 'under' : 'beside'} the words with ${Math.round(room)}px left for them`); return { out, under };
      });
      for (const x of r.out) no(x, `${w} ${lang} ${ts}`); if (!r.out.length) ok(`${w} ${lang} ${NAME[ts]}: the amount ${r.under ? 'on its own line under the words' : 'beside the words'}`);
      if (w === 320 && ts === 'l') await p.screenshot({ path: path.join(OUT, `b137-asktoday-${lang}.png`) });
    }
  }

  if (run(6)) {
    step('6 · many people to remind: after bringing customers, and "Ask today"');
    await p.evaluate(async (DAY) => { const f = window.fl.call; for (let i = 0; i < 14; i++) { const c = (await f('svc.createCustomer', { name: 'মানুষ ' + (i + 1), phone: '0171300' + (1000 + i) })).id; await f('svc.createSale', { customerId: c, amount: 50000 + i * 100, paid: 0 }); await f('svc.addReminder', { customerId: c, at: Date.now() + 1800e3 }); } }, DAY); await sleep(900);
    for (const ts of TS) for (const [w, h] of [[320, 568], [360, 800]]) for (const [what, js] of [['after bringing customers', 'window.__all.impRemindList(window.__fl.S.customers.filter((c) => c.due > 0).map((c) => c.id))'], ['Ask today', 'window.__all.rmTodayScreen()']]) {
      await look(w, h, ts, 'bn', 'light'); await insets(48); await p.evaluate(js); await p.waitForSelector('#dlg .rts .rt-row'); await sleep(450);
      const r = await p.evaluate(() => { const L = document.querySelector('.rts .rt-list'), rows = [...L.querySelectorAll('.rt-row')], out = []; for (const e of rows) { const k = e.getBoundingClientRect(); for (const q of ['.rt-m b', '.rt-due', '.rt-why i', '.rt-call', '.rt-rem']) for (const x of e.querySelectorAll(q)) { const y = x.getBoundingClientRect(); if (y.bottom > k.bottom + 1 || y.top < k.top - 1 || y.height < 8 || y.width > k.width) out.push(q); } } const b = rows[0].querySelector('.rt-call'), c = b.getBoundingClientRect(), hit = document.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2); return { n: rows.length, out: [...new Set(out)], tap: b.contains(hit), scrolls: L.scrollHeight > L.clientHeight + 1 }; });
      if (r.n < 14 || r.out.length || !r.tap || !r.scrolls) no(`${what} ${w}x${h} ${ts}: ${J(r)}`); else ok(`${what} ${w}x${h} ${NAME[ts]}: ${r.n} whole rows, the list scrolls`); await shut(); await sleep(250);
    }
  }

  if (errs.length) no('page errors: ' + [...new Set(errs)].slice(0, 4).join(' | '));
  await browser.close(); if (srv.close) srv.close();
  if (bad.size) { console.log(`\n✗ ${bad.size} things:`); for (const [m, n] of bad) console.log(`  ${n}× ${m}`); throw new Error(`FAILED: ${bad.size}`); }
  console.log('\nb137 PASSED');
}
main().then(() => process.exit(0), (e) => { console.error(e.message || e); process.exit(1); });
