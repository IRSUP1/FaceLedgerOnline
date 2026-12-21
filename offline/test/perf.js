#!/usr/bin/env node
/*
 * perf (b103) — the screens of a big shop (test/perf-seed.js: 300 named customers with photos and faces,
 * 240 nameless bakis, ~4,200 entries over 120 days, 12 products), measured in Chrome with the CPU slowed
 * 4× (Emulation.setCPUThrottlingRate). Fails when a target is missed:
 *   Unlock → Home list < 2 s · Open খাতা < 800 ms, no single block > 300 ms · খাতা page → Home < 1 s
 *   Reports < 1.5 s · after a sale the screen responds within 300 ms · < 5,000 DOM nodes on any screen
 *   b104: a sale is on storage < 150 ms after it is made (the call returns once its journal record is stored);
 *   no full copy of the database while the user is typing or selling (one comes once they pause)
 *
 *   node test/perf.js              REPORT=1 prints without failing · PROFILE=1 prints the busiest functions
 *
 * "ready" = the start of the first frame that has the screen's content in it (it is painted in that frame); "block" = the longest task
 * (>50 ms) in the 2.5 s after the tap; "done" (printed) = the end of the last long task in that time.
 */
'use strict';
const { openShop } = require('./perf-seed');

const REPORT = !!process.env.REPORT, PROFILE = !!process.env.PROFILE, CALLS = !!process.env.CALLS;
const RATE = Number(process.env.RATE || 4);
const TARGET = { unlock: 2000, khata: 800, khataBlock: 300, kpHome: 1000, reports: 1500, saleBlock: 300, dom: 5000, durable: 150 };
const fails = [];
const res = {};
const line = (k, v, lim, unit = 'ms') => { const bad = v >= lim; if (bad) fails.push(`${k}: ${Math.round(v)} ${unit} (target < ${lim})`); console.log(`  ${bad ? '✗' : '✓'} ${k.padEnd(34)} ${String(Math.round(v)).padStart(6)} ${unit}   (target < ${lim})`); res[k] = Math.round(v); };

async function main() {
  const s = await openShop({ noUnlock: true });
  const { p } = s;
  console.log(`shop: ${JSON.stringify(s.counts)} (seeded in ${(s.seedMs / 1000).toFixed(1)} s)`);
  const cdp = await s.ctx.newCDPSession(p);
  // long tasks, from the start of the page
  const watch = () => p.evaluate(() => {
    if (window.__lt) return;
    window.__lt = [];
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true }); } catch (e) { /* */ }
  });
  let prof = null;
  const profStart = async () => { if (!PROFILE) return; await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); };
  const profStop = async (label) => {
    if (!PROFILE) return;
    const { profile } = await cdp.send('Profiler.stop');
    const self = new Map(), byId = new Map(profile.nodes.map((n) => [n.id, n]));
    const dt = profile.timeDeltas || []; const cnt = new Map();
    profile.samples.forEach((id, i) => cnt.set(id, (cnt.get(id) || 0) + (dt[i] || 0)));
    // self time by function; and total (inclusive) time by function
    const parent = new Map(); for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
    const incl = new Map();
    for (const [id, us] of cnt) {
      const n = byId.get(id); const k = `${n.callFrame.functionName || '(anon)'}:${n.callFrame.lineNumber + 1}`;
      self.set(k, (self.get(k) || 0) + us);
      const seen = new Set(); let x = id;
      while (x != null) { const m = byId.get(x); const kk = `${m.callFrame.functionName || '(anon)'}:${m.callFrame.lineNumber + 1}`; if (!seen.has(kk)) { seen.add(kk); incl.set(kk, (incl.get(kk) || 0) + us); } x = parent.get(x); }
    }
    const top = (m, n) => [...m].filter(([k]) => !/^\((root|program|idle|garbage collector)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${(v / 1000).toFixed(0).padStart(6)} ms  ${k}`).join('\n');
    console.log(`\n  [profile ${label}] self:\n${top(self, 14)}\n  inclusive:\n${top(incl, 22)}\n`);
  };
  /** Runs `act` in the page; waits for `ready`; then lets 2.5 s of work finish. Returns { ready, done, block }. */
  /** Waits until the page has had no long task for `ms` (the face engine starting, idle drawing …). */
  const settle = async (ms = 1500) => { await p.waitForFunction((q) => { const l = window.__lt || []; const end = l.reduce((m, [st, d]) => Math.max(m, st + d), 0); return performance.now() - end > q; }, ms, { timeout: 60000, polling: 250 }).catch(() => {}); };
  const measure = async (label, act, ready, o = {}) => {
    await p.waitForTimeout(o.calm || 600);
    await settle();
    await p.evaluate(() => { window.__tReady = 0; window.__rq = 0; });
    await profStart();
    if (CALLS) await p.evaluate(() => { window.__flCallLog = []; });
    const t0 = await p.evaluate(`(() => { const t = performance.now(); ${act}; return t; })()`);
    // (a function, not a string: the page's CSP has no 'unsafe-eval')
    const pred = new Function(`if (window.__tReady) return true; if (!(${ready})) return false; if (!window.__rq) { window.__rq = 1; requestAnimationFrame(() => { window.__tReady = performance.now(); }); } return false;`);
    await p.waitForFunction(pred, null, { timeout: 120000, polling: 'raf' });
    const tReady = await p.evaluate(() => window.__tReady);
    await p.waitForTimeout(o.tail || 2500);
    await profStop(label);
    if (CALLS) { const [cl, lt0] = await p.evaluate((x) => [window.__flCallLog, window.__lt.filter(([st]) => st >= x - 5)], t0);
      console.log(`  [calls ${label}] ` + cl.map(([n, st, ms]) => `${n.replace('svc.', '')}@${Math.round(st - t0)}:${ms}`).join(' '));
      console.log(`  [long tasks ${label}] ` + lt0.map(([st, d]) => `@${Math.round(st - t0)}:${Math.round(d)}`).join(' ')); }
    const lt = await p.evaluate((x) => window.__lt.filter(([st]) => st >= x - 5), t0);
    const lastEnd = lt.filter(([st]) => st <= tReady + 2500).reduce((m, [st, d]) => Math.max(m, st + d), 0);
    const block = lt.reduce((m, [, d]) => Math.max(m, d), 0);
    const dom = await p.evaluate(() => document.getElementsByTagName('*').length);
    return { ready: tReady - t0, done: Math.max(tReady, lastEnd) - t0, block, dom, n: lt.length };
  };
  const dom = (k, n) => line(`DOM nodes · ${k}`, n, TARGET.dom, 'nodes');

  // ---- unlock → Home list ----
  await s.toPin();
  await watch();
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
  console.log(`\nCPU ×${RATE}`);
  let m = await measure('unlock', `document.querySelector('.pinpad [data-k="ok"]').click()`,
    `(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && document.querySelector('#homeReceive') && document.querySelector('#fdList .fd-day [data-fid]'); })()`, { calm: 300 });
  line('Unlock → Home list', m.ready, TARGET.unlock);
  console.log(`      (all done ${Math.round(m.done)} ms, longest block ${Math.round(m.block)} ms)`);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  if (await p.$('#tourSkip')) await p.click('#tourSkip');
  await p.waitForTimeout(1500); await settle(2500);
  dom('Home', m.dom = await p.evaluate(() => document.getElementsByTagName('*').length));
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });

  // ---- Home → খাতা (twice: the first and a later visit) ----
  for (const k of [1, 2]) {
    m = await measure('khata' + k, `[...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'khata').click()`,
      `(() => { const v = document.querySelector('#v-khata'); return v && !v.classList.contains('hidden') && v.querySelector('#khList [data-open]'); })()`);
    line(`Open খাতা (${k === 1 ? 'first' : 'again'})`, m.ready, TARGET.khata);
    console.log(`      (all done ${Math.round(m.done)} ms)`);
    line(`  longest block`, m.block, TARGET.khataBlock);
    if (k === 1) dom('খাতা', m.dom);
    if (k === 1) {
      // scrolling the list: rows keep coming; the block stays short
      const sc = await p.evaluate(async () => {
        const v = document.querySelector('#v-khata'); const n0 = v.querySelectorAll('#khList [data-open]').length; const t = performance.now();
        for (let i = 0; i < 30; i++) { v.scrollTop += 600; await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30))); }
        return { n0, n1: v.querySelectorAll('#khList [data-open]').length, ms: performance.now() - t };
      });
      console.log(`      scrolling: ${sc.n0} → ${sc.n1} rows in ${Math.round(sc.ms)} ms`);
      await p.evaluate(() => { document.querySelector('#v-khata').scrollTop = 0; });
      m = await measure('home-back', `[...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'counter').click()`,
        `(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && document.querySelector('#fdList .fd-day [data-fid]'); })()`);
      console.log(`      খাতা → Home ${Math.round(m.done)} ms`);
    }
  }

  // ---- খাতা page → Home ----
  const cid = await p.evaluate(() => { const r = document.querySelector('#khList [data-open]'); return r && r.dataset.open; });
  m = await measure('open-page', `document.querySelector('#khList [data-open]').click()`,
    `(() => { const v = document.querySelector('#v-customers'); return v && !v.classList.contains('hidden') && document.querySelector('#kpg'); })()`);
  console.log(`      খাতা → a page ${Math.round(m.done)} ms (customer ${cid})`);
  dom('খাতা page', m.dom);
  m = await measure('kpg-home', `[...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'counter').click()`,
    `(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && document.querySelector('#fdList .fd-day [data-fid]'); })()`);
  line('খাতা page → Home', m.ready, TARGET.kpHome);
  console.log(`      (longest block ${Math.round(m.block)} ms)`);

  // ---- Reports ----
  m = await measure('reports', `[...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'reports').click()`,
    `(() => { const v = document.querySelector('#v-reports'); return v && !v.classList.contains('hidden') && v.querySelector('.rep-salesbig'); })()`);
  line('Reports', m.ready, TARGET.reports);
  console.log(`      (all done ${Math.round(m.done)} ms, longest block ${Math.round(m.block)} ms)`);
  dom('Reports', m.dom);
  m = await measure('reports2', `[...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'counter').click(); setTimeout(() => [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'reports').click(), 50)`,
    `(() => { const v = document.querySelector('#v-reports'); return v && !v.classList.contains('hidden') && v.querySelector('.rep-salesbig'); })()`);
  console.log(`      Reports again ${Math.round(m.done)} ms`);

  // ---- See all, History ----
  await p.evaluate(() => [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'counter').click());
  await p.waitForTimeout(1500);
  m = await measure('seeall', `document.querySelector('#seeAllTx').click()`, `(() => { const v = document.querySelector('#v-history'); return v && !v.classList.contains('hidden') && v.querySelector('#hvList [data-fid], #hvList .hrow, #hvList [data-id]'); })()`);
  console.log(`      See all ${Math.round(m.done)} ms`);
  dom('See all', m.dom);

  // ---- after a sale (Home, then খাতা): the screen keeps answering ----
  for (const tab of ['counter', 'khata']) {
    await p.evaluate((tb) => [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === tb).click(), tab);
    await p.waitForTimeout(2500);
    m = await measure('sale-' + tab, `window.fl.call('svc.createSale', { customerId: ${JSON.stringify(cid)}, items: [{ name: 'চাল', qty: 1, price: 6500 }], paid: 0, method: 'cash', overLimit: true })`, 'true', { tail: 3500 });
    line(`After a sale (${tab === 'counter' ? 'Home' : 'খাতা'}) · longest block`, m.block, TARGET.saleBlock);
    // a tap right after a save is answered quickly
    const lag = await p.evaluate(async (c) => {
      await window.fl.call('svc.createSale', { customerId: c, items: [{ name: 'ডাল', qty: 1, price: 13000 }], paid: 0, method: 'cash', overLimit: true });
      const worst = []; for (let i = 0; i < 12; i++) { const t = performance.now(); await new Promise((r) => setTimeout(r, 0)); worst.push(performance.now() - t); await new Promise((r) => setTimeout(r, 120)); }
      return Math.max(...worst);
    }, cid);
    line(`After a sale (${tab === 'counter' ? 'Home' : 'খাতা'}) · a tap waits`, lag, TARGET.saleBlock);
  }

  // ---- the "who is paying" grid and the customer picker ----
  await p.evaluate(() => [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'counter').click());
  await p.waitForTimeout(2000);
  m = await measure('who', `document.querySelector('#homeReceive').click()`, `!!document.querySelector('.who-grid .who-card, .who-wrap .who-card')`);
  console.log(`      "কে বাকি শোধ করছেন?" ${Math.round(m.done)} ms (block ${Math.round(m.block)})`);
  dom('কে বাকি শোধ করছেন?', m.dom);
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) { d._beforeClose = null; d.classList.remove('closing'); d.close(); } });

  // ---- b121: saving a sale from the sell sheet (ক্যাশ) on Home — the chart moves today's bar only (after the DOM counts: its sales add rows) ----
  {
    await p.evaluate(() => [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'counter').click());
    await p.waitForTimeout(2500);
    // b122: a cash sale, and a baki sale to a customer (picked in the who sheet) — the same targets
    const sellOnce = async (k, kind) => {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await p.evaluate(() => document.querySelectorAll('.feel-ov').forEach((x) => x.remove()));
      await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open] .sell2'); await p.waitForTimeout(800);
      if (!(await p.evaluate(() => document.querySelector('#dlg form').classList.contains('amt-mode')))) { await p.click('[data-smode="amt"]'); await p.waitForTimeout(300); }
      for (const ch of String(40 + k)) await p.click(`#amtPane [data-ak="${ch}"]`);
      let act = `document.querySelector('#sellCash').click()`;
      if (kind === 'baki') {
        await p.click('#sellBaki'); await p.waitForSelector('.who-wrap .who-card'); await p.waitForTimeout(600);
        act = `document.querySelectorAll('.who-wrap .who-card[data-wid]')[${k}].click()`;
      }
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
      const r = await measure('save-' + kind, act, `!!document.querySelector('.feel-ov.sale')`, { tail: 1800, calm: 300 });
      const lt = await p.evaluate(() => window.__lt.slice());
      return { ...r, lt };
    };
    const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
    for (const [kind, label] of [['cash', 'Save a sale'], ['baki', 'Save a baki sale']]) {
      const runs = [];
      for (let k = 0; k < 3; k++) {
        const t0 = await p.evaluate(() => performance.now());
        const r = await sellOnce(k, kind);
        // (the long tasks from the tap to 1.8 s after the card: before the chart's quiet-time refresh)
        runs.push({ blocked: r.lt.filter(([st]) => st >= t0).reduce((a, [, d]) => a + d, 0), block: r.block, ready: r.ready });
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
        await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) { d._beforeClose = null; d.classList.remove('closing'); d.close(); } document.querySelectorAll('.feel-ov').forEach((x) => x.remove()); });
        await p.waitForTimeout(12000); // (the quiet-time work — chart, list, products, reminders — is done before the next one)
      }
      console.log(`      ${kind} runs: ${runs.map((r) => `blocked ${Math.round(r.blocked)} / longest ${Math.round(r.block)} / card ${Math.round(r.ready)} ms`).join(' · ')}`);
      line(`${label} · blocked (median)`, med(runs.map((r) => r.blocked)), 441);
      line(`${label} · longest task (median)`, med(runs.map((r) => r.block)), 101);
    }
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
  }


  // ---- b104: a sale is stored at once (its journal record, "strict"), whatever the shop's size ----
  await p.evaluate(() => [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'counter').click());
  await p.waitForTimeout(1500); await settle();
  const dur = await p.evaluate(async () => {
    const out = [];
    for (let i = 0; i < 10; i++) {
      const t = performance.now();
      await window.fl.call('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'ডিম', qty: 1, price: 1200 }], paid: null, method: 'cash' });
      out.push(performance.now() - t);
      await new Promise((r) => setTimeout(r, 400));
    }
    return out.sort((a, b) => a - b);
  });
  line('Sale durable on storage (slowest of 10)', dur[9], TARGET.durable);
  console.log(`      (median ${Math.round(dur[5])} ms)`);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  // ---- b104: typing and selling for a minute (300+ changes): no full copy until they pause ----
  const busy = await p.evaluate(async () => {
    const full = []; const off = window.fl.on('saved', (d) => { if (d && d.full) full.push(performance.now()); });
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const typer = setInterval(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true })); }, 150);
    const t0 = performance.now(); let sales = 0;
    while (performance.now() - t0 < 60000) {
      await window.fl.call('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'চাল', qty: 1, price: 6500 }], paid: null, method: 'cash' });
      sales++; await sleep(120);
    }
    clearInterval(typer); const tEnd = performance.now();
    await sleep(8000);
    off();
    return { sales, during: full.filter((t) => t < tEnd).length, after: full.filter((t) => t >= tEnd).map((t) => Math.round(t - tEnd)) };
  });
  line(`Full copies while typing and selling (${busy.sales} sales in 60 s)`, busy.during, 1, 'copies');
  line('Full copy after they pause (ms after the last sale)', busy.after.length ? busy.after[0] : 99999, 8000);
  if (s.errs.length) { fails.push('console errors: ' + s.errs.slice(0, 3).join(' | ')); console.log('errors:', s.errs.slice(0, 5)); }
  await s.close();
  console.log('\n' + JSON.stringify(res));
  if (fails.length && !REPORT) { console.error('\nFAILED:\n  ' + fails.join('\n  ')); process.exit(1); }
  console.log(fails.length ? `\n${fails.length} target(s) missed (REPORT mode)` : '\nall targets met');
}
main().catch((e) => { console.error(e); process.exit(1); });
