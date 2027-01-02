#!/usr/bin/env node
/*
 * b138 — Khata always shows today's amounts; an Undo message can be seen exactly as long as it can be tapped; the scan hint is clear of the shutter.
 *  1. a payment that arrives right after each of the reads Khata is drawn from: the right amounts within 2 s, and after leaving and opening again
 *  2. Khata open: every kind of save, an Undo, a Delete, a change from outside, one after the other: within 2 s the total, how many owe, the rows,
 *     their dates, the nameless line, "Ask today", the age rows and the slow payers are the service's own figures; total and row change together
 *  3. the same with text in the search box, and with a customer's page on top
 *  4. 300 customers, scrolled half way down: the place, the text, the cursor and the keyboard's field stay; nothing moves under a finger; 20 changes in 3 s
 *  5. Undo: every 0.25 s, "can be seen" = "can be tapped", for every message with a button (also with less motion)
 *  6. the scan screen: frame, hint and shutter never overlap      7. Home and Reports: what was found beside Khata
 *   node test/b138.js      ONLY=1,4 runs those parts
 *   The app's own functions are opened by name through the same hook as b132 (in the built test page only).
 */
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-138-'));
const hook = path.join(TMP, 'hook.js');
fs.writeFileSync(hook, `const fs=require('fs'),r=fs.readFileSync;fs.readFileSync=function(f,...a){let s=r.call(this,f,...a);if(typeof s==='string'&&/renderer[\\\\/]app\\.js$/.test(String(f))){const n=[...new Set([...s.matchAll(/^  (?:async )?function (\\w+)/gm)].map((m)=>m[1]))];s=s.replace('  window.__fl = {',()=>'  window.__all = {'+n.map((x)=>x+':typeof '+x+'==="function"?'+x+':null').join(',')+'};\\n  window.__fl = {');}return s;};`);
const J = JSON.stringify, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const step = (m) => console.log(`\n▶ ${m}`), ok = (m) => console.log(`  ✓ ${m}`);
const bad = []; const no = (m) => { bad.push(m); console.log(`  ✗ ${m}`); };
const is = (what, got, want = true) => { if (J(got) === J(want)) ok(what); else no(`${what}: ${J(got)}, want ${J(want)}`); };
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean), run = (k) => !ONLY.length || ONLY.includes(String(k));

/** In the page: __fig() → what on Khata is not what the service says now ([]: all of it is right). */
function pageTools() {
  const call = window.fl.call.bind(window.fl), A = window.__all, DAY = 86400000;
  const num = (x) => { const s = String(x == null ? '' : x).replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d)).replace(/[^0-9.]/g, ''); return s ? Math.round(parseFloat(s) * 100) : 0; };
  const V = () => document.querySelector('#v-khata'), q = (s) => V().querySelector(s), T = (e) => (e ? e.textContent.trim() : '');
  const dk = (ts) => Math.floor((ts + 6 * 3600e3) / DAY);
  window.__last = {};
  window.__fig = async ({ panels = true } = {}) => {
    const out = [], list = await call('svc.listCustomers'), by = new Map(list.map((c) => [c.id, c])), owe = list.filter((c) => c.due > 0), named = owe.filter((c) => !c.quick), quick = owe.filter((c) => c.quick);
    const eq = (k, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) out.push(`${k}: ${JSON.stringify(a)}, the service says ${JSON.stringify(b)}`); };
    eq('total', num(T(q('.kh-hero-l b'))), owe.reduce((a, c) => a + c.due, 0));
    const hn = (T(q('.kh-hero-n b')).match(/\d+/g) || []).map(Number); eq('how many owe', hn[0], named.length);
    eq('the line under it', T(q('.kh-hero-n span')) ? num(T(q('.kh-hero-n span'))) / 100 : 0, quick.length);
    eq('the nameless line', q('#khQuick') ? [num(T(q('.kq-ttl b'))) / 100, num(T(q('.kq-head .kq-amt')))] : [0, 0], [quick.length, quick.reduce((a, c) => a + c.due, 0)]);
    if (q('#khQuick') && q('#khQuick.open')) eq('the nameless rows', [...V().querySelectorAll('#khQuick .kq-rows [data-qsheet] .kq-amt')].map((x) => num(T(x))).sort(), quick.map((c) => c.due).sort());
    const pays = await call('svc.lastPayments'), rows = [...V().querySelectorAll('#khList .kp-row')]; let was = Infinity;
    for (const r of rows) {
      const c = by.get(r.dataset.open); if (!c) { out.push(`a row of a customer that is gone`); continue; }
      const amt = num(T(r.querySelector('.kp-amt'))); eq(`row of ${c.name}`, amt, Math.max(0, c.due));
      if (document.querySelector('[data-kps="due"]').classList.contains('on') && !(q('#khSearch').value.trim())) { if (c.due > was) out.push(`${c.name} is not in its place`); was = c.due; }
      const w = T(r.querySelector('.kp-when')), pay = pays[c.id] || 0, now = Date.now();
      if (pay && dk(pay) === dk(now) && !/^Paid today/.test(w)) out.push(`${c.name} paid today, its row says "${w}"`);
      if (!(c.last_paid && dk(c.last_paid) === dk(now)) && /^Paid today/.test(w)) out.push(`${c.name} did not pay today, its row says "${w}"`);
      if (c.last_tx && dk(c.last_tx) === dk(now) && !(c.last_paid && dk(c.last_paid) === dk(now)) && !/^Took today/.test(w)) out.push(`${c.name} took today, its row says "${w}"`);
      if (c.last_tx && dk(c.last_tx) !== dk(now) && /today/.test(w)) out.push(`${c.name}: nothing today, its row says "${w}"`);
    }
    if (!q('#khSearch').value.trim()) eq('how many rows', rows.length, Math.min(rows.length < 40 ? 1e9 : rows.length, list.filter((c) => !c.quick).length));
    const ask = await call('svc.todayAsk', {}); eq('Ask today', q('#kpToday') ? [num(T(q('.kt-n'))) / 100, num(T(q('.kt-a')))] : [0, 0], ask.rows.length ? [ask.rows.length, ask.total] : [0, 0]);
    const tail = q('#khTail');
    if (panels && tail && tail.dataset.on) {
      const d = new Date(), from = new Date(d.getFullYear(), d.getMonth(), 1).getTime(), to = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() + DAY;
      const ag = (await call('svc.report', { from, to })).dueAging, slow = ((await call('svc.analytics', { from, to })).slow || []).filter((c) => c.days >= 7);
      const want = [[ag.d0, ag.n0]].concat([[ag.d30, ag.n30], [ag.d60, ag.n60], [ag.d90, ag.n90]].filter((x) => x[0] > 0)).filter((x, i) => i || x[1] || true);
      const got = [...V().querySelectorAll('#khTail .kag')].filter((e, i) => !i || !e.classList.contains('none')).map((e) => [num(T(e.querySelector('strong'))), e.querySelector('small') ? num(T(e.querySelector('small'))) / 100 : 0]);
      if (owe.length) eq('the age rows', got, want.map((x) => [x[0] > 0 ? x[0] : 0, x[1]]));
      eq('the slow payers', [...V().querySelectorAll('#khTail .ksl')].map((e) => [e.dataset.open, num(T(e.querySelector('strong')))]), slow.slice(0, 3).map((c) => [c.id, c.due]));
    } else if (panels) out.push('the two panels are not there');
    return out;
  };
  /** within 2 s all of it is right → the ms it took, or what was still wrong */
  window.__right = async (o = {}) => { const t0 = performance.now(); let r; do { r = await window.__fig(o); if (!r.length) return { ms: Math.round(performance.now() - t0) }; await new Promise((x) => setTimeout(x, 40)); } while (performance.now() - t0 < 2000); return { wrong: r.slice(0, 4) }; };
  // ---- saves as the app makes them (local: this phone's own, the light path; else a change from outside: the full one)
  const L = (local, ...a) => { if (local) A.markLocal(...a); };
  window.__do = {
    baki: async (id, amt, local = true) => { L(local, 'sale', id); return window.__last.e = (await call('svc.createSale', { customerId: id, amount: amt, paid: 0 })).id; },
    part: async (id, amt, paid) => { A.markLocal('sale', id); return (await call('svc.createSale', { customerId: id, amount: amt, paid, method: 'cash' })).id; },
    cash: async (amt) => { A.markLocal('sale', null); return (await call('svc.createSale', { customerId: 'cash-sale', amount: amt, paid: amt, method: 'cash' })).id; },
    pay: async (id, amt, local = true) => { L(local, 'pay', id, { wholeList: true }); const r = (await call('svc.createPayment', { customerId: id, amount: amt, method: 'cash' })).id; window.__last = { e: r, c: id }; return r; },
    nameless: async (amt) => { A.markLocal('sale', null, { quick: true }); const r = await call('svc.createQuickBaki', { amountSale: true, amount: amt, amountName: 'x', paid: 0, tag: '' }); A.markLocalId(r.id); return r; },
    undo: async (entryId, id) => { A.markLocal('undo', id, { wholeList: true }); await call('svc.voidEntry', { entryId, reason: 'x' }); await A.localRefresh(); },
    del: async (entryId) => { await call('tx.deleteMany', { entryIds: [entryId], pin: '1234' }); A.txAfter(); },
  };
}

async function smallShop() {
  const f = window.fl.call, real = Date.now, D = 86400000, at = async (ago, n, a) => { const T = real(); Date.now = () => T - ago * D; try { return await f(n, a); } finally { Date.now = real; } }, X = {};
  await f('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' }); await f('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: 'জয়তুন স্টোর' });
  await f('local.set', { confirmAfterSave: false, speakAloud: false, lang: 'en' }); await f('usage.set', { on: false }).catch(() => {});
  const names = ['Rahim Mia', 'Salma Begum', 'Jashim Khan', 'Nasir Uddin', 'Mina Akter', 'Kamal Hossain', 'Ruby Traders', 'Hasan Ali'];
  for (let i = 0; i < 8; i++) X['c' + i] = (await at(120, 'svc.createCustomer', { name: names[i], phone: '0171200000' + i, pageNo: i + 1 })).id;
  const baki = (ago, c, a) => at(ago, 'svc.createSale', { customerId: X['c' + c], amount: a * 100, paid: 0 }), pay = (ago, c, a) => at(ago, 'svc.createPayment', { customerId: X['c' + c], amount: a * 100, method: 'cash' });
  await baki(100, 0, 5000); await pay(20, 0, 500); await baki(95, 1, 900); await baki(50, 2, 700); await pay(12, 2, 100); await baki(40, 3, 650); await baki(9, 4, 300); await baki(3, 5, 120); await baki(15, 6, 400); await pay(14, 6, 400);
  await at(6, 'svc.createQuickBaki', { amountSale: true, amount: 15000, amountName: 'x', paid: 0, tag: 'red shirt' });
  await f('svc.setRemindCfg', {}).catch(() => {}); await f('svc.addReminder', { customerId: X.c4, at: real() + 1800e3 }).catch(() => {});
  return X;
}

async function small() {
  const { chromium } = require('../../desktop/node_modules/playwright-core'), { execFileSync } = require('child_process'), { startMockServer } = require('./mock-licence-server');
  const srv = await startMockServer(); srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'জয়তুন স্টোর', ownerName: 'করিম', plan: 'standard', days: 900, maxDevices: 9 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, J({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, ['--require', hook, path.join(__dirname, '..', 'build.js')], { stdio: 'ignore', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka', permissions: ['camera'], userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.goto('file://' + APP); await p.waitForSelector('.lang-card', { timeout: 60000 }); await p.click('.lang-card[data-pick="en"]'); await p.click('#langGo');
  const X = await p.evaluate(smallShop); await sleep(1500); await p.goto('file://' + APP);
  await p.waitForFunction(() => document.querySelector('.pinpad') || document.querySelector('#homeReceive') || /Who is/.test(document.body.innerText), null, { timeout: 60000 });
  if (!(await p.$('.pinpad')) && !(await p.$('#homeReceive'))) { await p.getByText('করিম', { exact: true }).first().click(); await p.waitForSelector('.pinpad'); }
  if (await p.$('.pinpad')) for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`); await p.waitForSelector('#homeReceive', { timeout: 30000, state: 'attached' }); await sleep(1500);
  await p.evaluate(pageTools); await p.evaluate(() => { const s = document.querySelector('#tourSkip'); if (s) s.click(); });
  return { p, X, errs, close: async () => { await browser.close(); srv.close && srv.close(); } };
}
const tabOf = (p) => (t) => p.evaluate((x) => window.__all.setTab(x), t);
const right = async (p, what, o) => { const r = await p.evaluate((o) => window.__right(o), o || {}); if (r.wrong) no(`${what}: ${r.wrong.join(' · ')}`); else ok(`${what} (${r.ms} ms)`); };

async function partsSmall() {
  const { p, X, errs, close } = await small(), tab = tabOf(p);
  const look = async (w, h, ts, lang) => { await p.setViewportSize({ width: w, height: h }); await p.evaluate(async (a) => { await window.fl.call('local.set', a); }, { textSize: ts, lang }); await p.waitForFunction(([t, l]) => { const d = document.documentElement; return d.dataset.ts === t && d.lang === l; }, [ts, lang], { timeout: 8000 }); await sleep(250); };

  if (run(1)) {
    step('1 · a payment arrives right after each of the reads');
    for (const local of [true, false]) for (const rd of ['svc.listCustomers', 'svc.lastPayments', 'svc.quickInfo', 'svc.quickStatus', 'svc.remindMap', 'svc.todayAsk']) {
      await tab('counter'); await sleep(500);
      // (the page is thrown away first: drawn anew, all its reads are made)
      await p.evaluate(async ([rd, id, local]) => {
        document.querySelector('#v-khata').innerHTML = ''; window.__all.setTab('counter'); await window.__do.pay(id, 100, false); await new Promise((r) => setTimeout(r, 1200)); document.querySelector('#v-khata').innerHTML = '';
        const c = window.fl.call; window.__hit = 0; if (rd === 'svc.listCustomers') await window.__do.pay(id, 100, false); // (opened before the refresh of that one: the customers are read by Khata itself)
        window.fl.call = async function (n, ...a) { const r = await c.call(this, n, ...a); if (n === rd && !window.__hit && window.__armed) { window.__hit = 1; window.fl.call = c; await window.__do.pay(id, 5000, local); } return r; };
        window.__armed = true; window.__all.setTab('khata');
      }, [rd, X.c0, local]);
      await p.waitForFunction(() => window.__hit && document.querySelector('#khList .kp-row'), null, { timeout: 8000 }).catch(() => {});
      if (!(await p.evaluate(() => window.__hit))) { no(`${rd} was never read`); continue; }
      const how = `${local ? 'this phone' : 'outside'}, after ${rd.slice(4)}`;
      await right(p, `${how}`); await tab('counter'); await sleep(450); await tab('khata'); await right(p, `${how}: left and opened again`);
    }
  }

  const all = async (say) => {
    await p.evaluate((id) => window.__do.baki(id, 12300), X.c5); await right(p, `${say}a baki sale`);
    await p.evaluate(() => window.__do.cash(5000)); await right(p, `${say}a cash sale`);
    await p.evaluate((id) => window.__do.pay(id, 20000), X.c1); await right(p, `${say}a payment`);
    await p.evaluate((id) => window.__do.part(id, 50000, 10000), X.c3); await right(p, `${say}a part payment`);
    const q = await p.evaluate(() => window.__do.nameless(7700)); await right(p, `${say}a nameless baki`);
    const e = await p.evaluate((id) => window.__do.pay(id, 60000), X.c2); await right(p, `${say}a payment of all he owes`);
    await p.evaluate(([e, id]) => window.__do.undo(e, id), [e, X.c2]); await right(p, `${say}its Undo`);
    const d = await p.evaluate((id) => window.__do.pay(id, 15000), X.c0); await right(p, `${say}a payment`);
    await p.evaluate((e) => window.__do.del(e), d); await right(p, `${say}deleted`);
    await p.evaluate((id) => window.__do.pay(id, 5000, false), X.c4); await right(p, `${say}a payment from outside`);
    await p.evaluate((id) => window.__do.baki(id, 90000, false), X.c7); await right(p, `${say}a baki from outside`);
    await p.evaluate((id) => window.__do.del(id), q.entryId); await right(p, `${say}the nameless baki deleted`);
  };
  if (run(2)) {
    step('2 · Khata open, every kind of save');
    await tab('khata'); await right(p, 'opened');
    await p.click('#kqToggle');
    // the total and the rows are never of two different moments: looked at after every change of the page
    await p.evaluate(() => { const num = (x) => Math.round(parseFloat(String(x).replace(/[^0-9.]/g, '') || 0) * 100); window.__apart = []; window.__mo = new MutationObserver(() => { const v = document.querySelector('#v-khata'), h = v.querySelector('.kh-hero-l b'), rows = [...v.querySelectorAll('#khList .kp-row')]; if (!h || rows.length < 8) return; const s = rows.reduce((a, r) => a + num((r.querySelector('.kp-amt') || {}).textContent || 0), 0) + num((v.querySelector('.kq-head .kq-amt') || {}).textContent || 0); if (s !== num(h.textContent)) window.__apart.push([s, num(h.textContent)]); }); window.__mo.observe(document.querySelector('#v-khata'), { childList: true, subtree: true, characterData: true }); });
    await all('');
    is('the total was the sum of the rows at every moment', await p.evaluate(() => { window.__mo.disconnect(); return window.__apart; }), []);
    // through the app's own screens: a payment, and its Undo
    await p.evaluate((id) => window.__all.feel('pay', { amount: 1000, customer: { id, name: 'x' } }), X.c0).catch(() => {});
  }
  if (run(3)) {
    step('3 · with text in the search box; under a customer\'s page');
    await tab('khata'); await sleep(600); await p.click('#khSearch'); await p.type('#khSearch', 'am', { delay: 30 }); await p.evaluate(() => { const i = document.querySelector('#khSearch'); i.__me = 1; i.setSelectionRange(1, 1); });
    await all('searching: ');
    is('the same field, its text, the cursor in it, the keyboard up', await p.evaluate(() => { const i = document.querySelector('#khSearch'); return [!!i.__me, i.value, i.selectionStart, document.activeElement === i]; }), [true, 'am', 1, true]);
    await p.fill('#khSearch', ''); await p.evaluate(() => document.activeElement.blur()); await sleep(300);
    await p.evaluate((id) => window.__all.showCustomer(id, false, false), X.c0); await sleep(900);
    is('a customer\'s page is on top', await p.evaluate(() => [!document.querySelector('#v-customers').classList.contains('hidden'), document.querySelector('#v-khata').classList.contains('hidden')]), [true, true]);
    await p.evaluate(() => { document.querySelector('#khList').__me = 1; });
    await all('under his page: ');
    is('the list was not drawn anew', await p.evaluate(() => !!document.querySelector('#khList').__me));
    await p.evaluate(() => window.__all.custBack()); await right(p, 'back on the list');
  }

  if (run(5)) {
    step('5 · Undo: seen = can be tapped, every 0.25 s');
    await tab('counter'); await sleep(600);
    const watch = (name, open, ms, sel = '.toast .t-undo', gone = ms + 700) => p.evaluate(async ([name, src, ms, sel, gone]) => {
      document.querySelectorAll('.toast').forEach((x) => x.remove());
      await (new Function('return (' + src + ')')())(); const t0 = performance.now(), out = [], bad = []; let b = null; while (!(b = document.querySelector(sel)) && performance.now() - t0 < 1500) await new Promise((r) => setTimeout(r, 10));
      if (!b) return { name, none: true };
      const s0 = performance.now(), at = (b.closest('.toast') || b).getAnimations ? s0 : s0;
      const look = () => {
        const box = b.closest('.toast,.feel-ov'); let o = 1; for (let e = b; e; e = e.parentElement) o *= +getComputedStyle(e).opacity; const r = b.getBoundingClientRect(), h = b.isConnected && r.width ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
        return { seen: !!(b.isConnected && box && r.width && o > 0.98), faint: !!(b.isConnected && o > 0.02), tap: !!(h && b.contains(h)) };
      };
      for (let i = 1; i * 250 < gone; i++) { await new Promise((r) => setTimeout(r, Math.max(0, at + i * 250 + 60 - performance.now()))); // (60 ms after each quarter: not in the very moment it changes)
        const x = look(), T = Math.round(performance.now() - at); out.push(+x.seen); if (x.seen !== x.tap) bad.push(`${T} ms: seen ${x.seen}, tapped ${x.tap}`); if (ms && T < ms - 60 && !x.seen) bad.push(`${T} ms: gone before ${ms}`); if (ms && T > ms + 450 && x.faint) bad.push(`${T} ms: still there`); }
      return { name, bad: bad.slice(0, 4), out: out.join('') };
    }, [name, String(open), ms, sel, gone]);
    // (in the source: every message made with a button takes its time from the one function)
    const src = fs.readFileSync(path.join(__dirname, '..', '..', 'desktop', 'src', 'renderer', 'app.js'), 'utf8').split('\n'), made = src.map((l, i) => (/class="t-undo"/.test(l) ? i : -1)).filter((i) => i >= 0);
    is(`${made.length} messages with a button, each with toastTime`, made.filter((i) => !/toastTime\(/.test(src.slice(i, i + 15).join('\n'))).map((i) => i + 1), []);
    const callers = [
      ['the default time', () => window.__all.toastUndo('Saved', () => {}), 5000],
      ['a voice note deleted', () => window.__all.toastUndo('The voice note was deleted', () => {}, 6000), 6000],
      ['a payment done (pay-ok)', async () => { window.__all.feel('pay', { amount: 5000, customer: { id: 'x', name: 'x' }, dueBefore: 9000, dueAfter: 4000, undo: () => {} }); }, 5000, '.pay-ok .t-undo'],
      ['a nameless baki paid (bkpay)', () => window.__all.toastUndo('✓ 50 paid', () => {}, 6000, null, 'bkpay'), 6000],
      ['the day close / a toast inside an open sheet', async () => { await window.__all.closeDayDialog(); await new Promise((r) => setTimeout(r, 900)); const f = document.querySelector('#dlg form') || document.querySelector('#dlg'); window.__all.toastUndo('Moved', () => {}, 6000, f); }, 6000, '.toasts-in .t-undo'],
      ['the notes button hidden', () => { const d = document.querySelector('#dlg'); if (d.open) { d._beforeClose = null; d.close(); } window.__all.vnHideBar(); }, 6000, '.vn-hidebar .t-undo'],
      ['deleted / hidden on Home (act-bar)', () => { window.__all.actBar('Hidden', () => {}); }, 6000, '.act-bar .t-undo'],
      ['the order changed (act-bar, 4 s)', () => { window.__all.actBar('Sorted', () => {}, 4000, 'Undo'); }, 4000, '.act-bar .t-undo'],
      ['a note saved ("Open")', () => { window.__all.vnSaved('x'); }, 6000, '.vn-toast .t-undo'],
      ['the card of a sale', () => { window.__all.feel('sale', { amount: 5000, method: 'cash', undo: () => {} }); }, 0, '.feel-undo', 4000],
    ];
    for (const calm of [false, true]) {
      await p.evaluate((c) => window.fl.call('local.set', { ui: { lessMotion: c ? 'on' : 'off' } }), calm); await sleep(500); is(`less motion ${calm ? 'on' : 'off'}`, await p.evaluate(() => document.documentElement.classList.contains('less-motion')), calm);
      for (const [name, open, ms, sel, gone] of callers) {
        const r = await watch(name, open, ms, sel, gone); const nm = `${name}${calm ? ', less motion' : ''}`;
        if (r.none) no(`${nm}: no button came`); else if (r.bad.length) no(`${nm}: ${r.bad.join(' · ')}`); else ok(`${nm}: ${r.out}`);
      }
    }
    await p.evaluate(() => { window.fl.call('local.set', { ui: { lessMotion: 'off' } }); document.querySelectorAll('.toast,.feel-ov').forEach((x) => x.remove()); });
    // a real tap just before the end works, a tap in the fade does not
    for (const [at, want] of [[4700, 1], [5060, 0]]) {
      const c = await p.evaluate(() => { window.__u = 0; window.__all.toastUndo('Saved', () => { window.__u++; }); window.__t = performance.now(); return new Promise((r) => setTimeout(() => { const b = document.querySelector('.toast .t-undo').getBoundingClientRect(); r([b.left + b.width / 2, b.top + b.height / 2]); }, 300)); });
      await p.evaluate((at) => new Promise((r) => setTimeout(r, at - (performance.now() - window.__t))), at); await p.touchscreen.tap(...c); await sleep(60); is(`a tap at ${at} ms ${want ? 'undoes' : 'does nothing'}`, await p.evaluate(() => window.__u), want); await sleep(900);
    }
    // ordinary messages keep their time
    const life = await p.evaluate(async () => { window.__all.toast('Hello'); const t0 = performance.now(), e = [...document.querySelectorAll('#toasts .toast')].pop(); while (e.isConnected) await new Promise((r) => setTimeout(r, 20)); return Math.round((performance.now() - t0) / 100) / 10; }); is('a message with no button: 3 s, as before', Math.abs(life - 3) < 0.2);
  }

  if (run(6)) {
    step('6 · the scan screen: frame, hint, shutter');
    let n = 0, tight = 1e9; const H = { 320: [568, 640, 690], 360: [640, 720, 800], 412: [732, 892, 915] };
    await tab('counter');
    for (const lang of ['bn', 'en']) for (const ts of ['s', 'm', 'l']) for (const w of [320, 360, 412]) for (const h of [...new Set([568, ...H[w], 915])]) for (const bar of [0, 48]) {
      if (!bar || !(await p.$('.pscan-dlg'))) await look(w, h, ts, lang);
      await p.evaluate((b) => { const d = document.documentElement.style; d.setProperty('--safe-area-inset-top', '32px'); d.setProperty('--safe-area-inset-bottom', b + 'px'); }, bar);
      const r = await p.evaluate(async () => {
        localStorage.setItem('fl.camWhy', '1'); window.__all.scanProduct({ simple: true }); const t0 = Date.now(); while (!document.querySelector('.pscan-dlg .sp-hint') && Date.now() - t0 < 3000) await new Promise((r) => setTimeout(r, 10)); await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
        const R = (q) => document.querySelector('.pscan-dlg ' + q).getBoundingClientRect(), f = R('.ps-frame'), s = R('.sp-shut'), top = R('.sp-top'), g = document.createRange(); g.selectNodeContents(document.querySelector('.sp-hint')); const ls = [...g.getClientRects()].filter((x) => x.width > 1), b = { top: Math.min(...ls.map((x) => x.top)), bottom: Math.max(...ls.map((x) => x.bottom)), left: Math.min(...ls.map((x) => x.left)), right: Math.max(...ls.map((x) => x.right)) };
        const hit = document.elementFromPoint(s.left + s.width / 2, s.top + s.height / 2), out = { a: b.top - f.bottom, b: s.top - b.bottom, c: f.top - top.bottom, side: Math.min(b.left, innerWidth - b.right), h: f.height, tap: !!(hit && hit.closest('.sp-shut')), low: innerHeight - s.bottom };
        document.querySelectorAll('.pscan-dlg').forEach((d) => { if (d.__close) d.__close(); else d.close(); if (d.isConnected) d.remove(); }); return out;
      });
      n++; tight = Math.min(tight, r.b); const at = `${w}x${h} ${lang} ${ts} bar ${bar}`;
      if (r.a < 4 || r.b < 4 || r.c < -1 || r.side < 4 || !r.tap || r.h < 120 || r.low < bar) no(`${at}: hint ${r.a.toFixed(0)} under the frame, ${r.b.toFixed(0)} over the button, frame ${r.h.toFixed(0)} high, ${r.c.toFixed(0)} under the title, can be tapped ${r.tap}`);
    }
    ok(`${n} sizes looked at; the least room between the hint and the button: ${tight.toFixed(0)}px`);
    await look(320, 568, 'l', 'en'); await p.evaluate(() => { window.__all.scanProduct({ simple: true }); }); await p.waitForSelector('.pscan-dlg .sp-hint'); await sleep(500); await p.screenshot({ path: path.join(OUT, 'b138-scan-320-large.png') });
    await p.evaluate(() => document.querySelectorAll('.pscan-dlg').forEach((d) => { if (d.__close) d.__close(); else d.close(); if (d.isConnected) d.remove(); })); await look(360, 800, 'm', 'en');
  }

  if (run(7)) {
    step('7 · Home and Reports');
    await tab('counter'); await sleep(900);
    // Home: a sale that comes while the day's figures are being read
    const home = async (local) => p.evaluate(async (local) => {
      const c = window.fl.call; let armed = true; window.fl.call = async function (n, ...a) { const r = await c.call(this, n, ...a); if (n === 'svc.homeToday' && armed) { armed = false; window.fl.call = c; if (local) window.__all.markLocal('sale', null); await c.call(window.fl, 'svc.createSale', { customerId: 'cash-sale', amount: 100, paid: 100, method: 'cash' }); await new Promise((r) => setTimeout(r, 700)); } return r; }; // (the figures come back after the refresh has asked again)
      window.__flHome(); await new Promise((r) => setTimeout(r, 2600)); const d = new Date(); d.setHours(0, 0, 0, 0); const T = (await c.call(window.fl, 'svc.homeToday', { from: d.getTime(), to: d.getTime() + 86400000 })).totals;
      return [Math.round(parseFloat(document.querySelector('#todaySum .ts-hero > b').textContent.replace(/[^0-9.]/g, '')) * 100), T.billed];
    }, local);
    for (const local of [true, false]) { const [a, b] = await home(local); is(`Home: a sale ${local ? 'here' : 'from outside'} while today's figures are read`, a, b); }
    // Reports: the slower, older drawing never lands on the newer one
    await tab('reports'); await p.waitForSelector('.rep-sales'); await sleep(900);
    const rep = await p.evaluate(async () => {
      await window.fl.call('svc.createSale', { customerId: 'cash-sale', amount: 7700, paid: 7700, method: 'cash' }); await new Promise((r) => setTimeout(r, 900)); // (nothing kept)
      const c = window.fl.call; let slow = true; window.fl.call = async function (n, ...a) { const first = n === 'svc.report' && slow; if (first) slow = false; const r = await c.call(this, n, ...a); if (first) await new Promise((r) => setTimeout(r, 1200)); return r; };
      document.querySelector('.rep-periods [data-p="month"]').click(); await new Promise((r) => setTimeout(r, 60)); document.querySelector('.rep-periods [data-p="yesterday"]').click(); await new Promise((r) => setTimeout(r, 2200)); window.fl.call = c;
      return [document.querySelector('.rep-periods .on').dataset.p, document.querySelector('.rep-date .rd-day').textContent.includes(new Intl.DateTimeFormat('en', { weekday: 'long' }).format(new Date(Date.now() - 86400000)))];
    });
    is('Reports: Month tapped, then Yesterday: Yesterday stays', rep, ['yesterday', true]);
    // …and the stock, when it changes elsewhere
    const red = await p.evaluate(async () => { const n = document.querySelector('.rep-sales'); await window.fl.call('svc.saveProduct', { name: 'Salt', price: 4200, unit: 'pcs' }); await new Promise((r) => setTimeout(r, 1500)); return document.querySelector('.rep-sales') !== n; }); is('Reports: drawn again when a product changes', red);
  }
  is('no page error', errs, []); await close();
}

async function partBig() {
  step('4 · 300 customers, half way down');
  process.env.NODE_OPTIONS = `--require ${hook}`; const s = await require('./perf-seed').openShop({ lang: 'en' }); delete process.env.NODE_OPTIONS; const { p } = s, tab = tabOf(p);
  await p.evaluate(pageTools); await tab('khata'); await p.waitForSelector('#khList .kp-row'); await sleep(1500);
  const half = async () => { for (let i = 0; i < 60; i++) { const d = await p.evaluate(() => { const v = document.querySelector('#v-khata'); v.scrollTop = Math.min(v.scrollHeight, 150 * 84); return document.querySelectorAll('#khList .kp-row').length; }); if (d >= 170) break; await sleep(60); } await p.evaluate(() => { document.querySelector('#v-khata').scrollTop = 150 * 76; }); await sleep(900); };
  await half();
  // a row on view that nothing happens to, and where it is
  const pick = () => p.evaluate(() => { const v = document.querySelector('#v-khata').getBoundingClientRect(), r = [...document.querySelectorAll('#khList .kp-row')].filter((x) => { const b = x.getBoundingClientRect(); return b.top > v.top + 150 && b.bottom < v.bottom - 200; }); window.__mark = r[0]; window.__y = r[0].getBoundingClientRect().top; const ids = [...document.querySelectorAll('#khList .kp-row')].map((x) => x.dataset.open), i = ids.indexOf(r[0].dataset.open); return { up: ids[3], on: r[1].dataset.open, down: ids[i + 12], n: ids.length, top: document.querySelector('#v-khata').scrollTop }; });
  const stays = () => p.evaluate(() => Math.round(window.__mark.isConnected ? window.__mark.getBoundingClientRect().top - window.__y : 999));
  let k = await pick(); ok(`${k.n} rows drawn, at ${Math.round(k.top)}px`);
  const one = async (what, fn, a) => { k = await pick(); await p.evaluate(fn, a(k)); await right(p, what, { panels: false }); const d = await stays(); if (Math.abs(d) > 1) no(`${what}: what was on view moved by ${d}px`); };
  await one('a payment of a row above', (id) => window.__do.pay(id, 100000), (k) => k.up); await one('a big baki of a row below: it goes to the top', (id) => window.__do.baki(id, 99000000), (k) => k.down);
  await one('a payment of a row on view', (id) => window.__do.pay(id, 100), (k) => k.on); await one('from outside, a row above', (id) => window.__do.pay(id, 200000, false), (k) => k.up);
  await one('a nameless baki', () => window.__do.nameless(5000), () => 0); await one('a cash sale', () => window.__do.cash(5000), () => 0);
  await one('deleted', async () => { const e = await window.__do.baki(document.querySelector('#khList .kp-row').dataset.open, 5000); await window.__do.del(e); }, () => 0);
  // under a finger: nothing changes while it moves
  k = await pick(); const cdp = await p.context().newCDPSession(p), fin = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 180, y }] });
  await p.evaluate(() => { window.__under = []; window.__fin = true; window.__mo = new MutationObserver((m) => { if (window.__fin && m.some((x) => x.target.closest && x.target.closest('.kh-hero,.kp-row'))) window.__under.push(1); }); window.__mo.observe(document.querySelector('#v-khata .khata'), { childList: true, subtree: true }); });
  await fin('touchStart', 500); let pay = null; for (let i = 0; i < 60; i++) { await fin('touchMove', 500 - 3 * i); if (i === 8) pay = p.evaluate((id) => window.__do.pay(id, 3000), k.up); await sleep(25); }
  await p.evaluate(() => { window.__fin = false; }); await fin('touchEnd'); await pay; is('nothing was changed under the moving finger', await p.evaluate(() => { window.__mo.disconnect(); return window.__under.length; }), 0); await right(p, 'after it', { panels: false });
  // typing, half way down: the cursor and the place
  await p.evaluate(() => { const i = document.querySelector('#khSearch'); i.focus({ preventScroll: true }); i.__me = 1; }); await half(); k = await pick(); await p.evaluate((id) => window.__do.pay(id, 4000), k.up); await right(p, 'with the cursor in the search box', { panels: false }); is('the field, the cursor, the place', [await p.evaluate(() => document.activeElement === document.querySelector('#khSearch') && !!document.activeElement.__me), Math.abs(await stays()) <= 1], [true, true]); await p.evaluate(() => document.activeElement.blur());
  // 20 changes in 3 s
  const many = await p.evaluate(async () => {
    const c = window.fl.call, n = { reads: 0, draws: 0 }; window.fl.call = function (x, ...a) { if (x === 'svc.lastPayments') n.reads++; return c.call(this, x, ...a); };
    const h = document.querySelector('#v-khata .kh-hero'), mo = new MutationObserver(() => n.draws++); mo.observe(h, { childList: true });
    const ids = [...document.querySelectorAll('#khList .kp-row')].slice(20, 40).map((r) => r.dataset.open), t0 = performance.now();
    for (let i = 0; i < 20; i++) { if (i % 3) await window.__do.pay(ids[i], 1000, i % 2 === 0); else await window.__do.baki(ids[i], 2000, i % 2 === 0); const w = t0 + (i % 2 ? (i + 1) * 150 : i * 150 + 20) - performance.now(); /* (in pairs: the page has time to start reading between them) */ if (w > 0) await new Promise((r) => setTimeout(r, w)); }
    n.ms = Math.round(performance.now() - t0); const r = await window.__right({ panels: false }); window.fl.call = c; window.fl.call = function (x, ...a) { if (x === 'svc.lastPayments') n.after = (n.after || 0) + 1; return c.call(this, x, ...a); };
    await new Promise((r) => setTimeout(r, 4000)); window.fl.call = c; mo.disconnect(); return { ...n, r, after: n.after || 0 };
  });
  if (many.r.wrong) no(`20 changes: ${many.r.wrong.join(' · ')}`); else ok(`20 changes in ${many.ms} ms: right ${many.r.ms} ms after the last; read ${many.reads} times, drawn ${many.draws} times`);
  is('not drawn again and again', [many.reads <= 8, many.draws <= 12, many.after <= 1], [true, true, true]);
  // the two panels at the end of the long list
  await p.evaluate(async () => { const v = document.querySelector('#v-khata'); for (let i = 0; i < 60 && !document.querySelector('#khTail').dataset.on; i++) { v.scrollTop = v.scrollHeight; await new Promise((r) => setTimeout(r, 150)); } }); await sleep(2500);
  await p.evaluate(() => window.__do.pay(document.querySelector('#khList .kp-row').dataset.open, 5000)); await right(p, 'at the end of the list, with the two panels');
  is('no page error', s.errs, []); await s.close();
}

(async () => {
  if (['1', '2', '3', '5', '6', '7'].some(run)) await partsSmall();
  if (run(4)) await partBig();
  if (bad.length) { console.log(`\n✗ b138: ${bad.length} wrong`); process.exit(1); }
  console.log('\n✓ b138: all as it should be'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
