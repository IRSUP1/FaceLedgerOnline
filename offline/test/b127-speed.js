#!/usr/bin/env node
/*
 * b127 — the + button tapped the moment Home appears after unlocking (the big shop of perf-seed, no CPU slowdown):
 * how long until the sell sheet is fully up (slid up, its buttons wired, the list area drawn). Target: ≤ 500 ms, the
 * median of 5 unlocks. Also printed: 0.3 s later, and a later open.
 *   node test/b127-speed.js        RUNS=5
 */
'use strict';
const { openShop } = require('./perf-seed');
const RUNS = Number(process.env.RUNS || 5), LIMIT = 500;
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

(async () => {
  const s = await openShop({ noUnlock: true }); const { p } = s;
  console.log('shop:', JSON.stringify(s.counts));
  // waits in the page itself (every frame) for Home to show, taps + after `delay`, and times the sheet
  const arm = (delay) => p.evaluate((dl) => {
    window.__sf = null; window.__lt2 = [];
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt2.push([e.startTime, e.duration]); }).observe({ type: 'longtask' }); } catch (e) { /* */ }
    let t0 = 0;
    const homeUp = () => { const v = document.querySelector('#v-counter'), k = document.querySelector('#lockLayer'); return v && !v.classList.contains('hidden') && document.querySelector('#homeReceive') && document.querySelector('#nav .sellfab') && (!window.__needSet || window.__fl.S.settings) && !(k && k.innerHTML.trim()); };
    const up = () => { const d = document.querySelector('#dlg'), c = document.querySelector('#sellCash'); return d.open && d.classList.contains('morph') && !d.classList.contains('ff') && c && c.onclick && !d.getAnimations().some((a) => a.playState === 'running'); };
    const tap = () => { t0 = performance.now(); document.querySelector('#nav .sellfab').click(); requestAnimationFrame(look); };
    const look = () => { if (up()) { const t1 = performance.now(); window.__sf = { ms: t1 - t0, lt: window.__lt2.filter(([st]) => st + 1 >= t0 - 60 && st < t1).map(([st, d]) => `@${Math.round(st - t0)}:${Math.round(d)}`) }; return; } requestAnimationFrame(look); };
    const wait = () => { if (homeUp()) { if (dl) setTimeout(tap, dl); else tap(); return; } requestAnimationFrame(wait); };
    wait();
  }, delay);
  const res = async () => { await p.waitForFunction(() => window.__sf, null, { timeout: 30000 }).catch(async (e) => { console.log(await p.evaluate(() => { const d = document.querySelector('#dlg'), k = document.querySelector('#lockLayer'), c = document.querySelector('#sellCash'); return JSON.stringify([d.open, d.className, !!c, c && !!c.onclick, d.getAnimations().map((a) => a.playState), !!document.querySelector('#homeReceive'), (k || {}).innerHTML, !!document.querySelector('#nav .sellfab'), document.body.innerText.slice(0, 200)]); })); throw e; }); return p.evaluate(() => window.__sf); };
  const now = [], later = [], again = [];
  for (let i = 0; i < RUNS * 2; i++) {
    await p.goto('file://' + s.APP); await s.toPin(); await p.waitForTimeout(1500); if (process.env.OLD) await p.evaluate(() => { window.__needSet = 1; });
    await arm(i % 2 ? 300 : 0); await p.click('.pinpad [data-k="ok"]');
    const r = await res(); (i % 2 ? later : now).push(r.ms);
    console.log(`  ${i % 2 ? '0.3 s later' : 'at once    '} ${Math.round(r.ms)} ms   long tasks: ${r.lt.join(' ')}`);
    if (i % 2) { // a later open, once everything is quiet
      await p.waitForTimeout(4000); await p.evaluate(() => document.querySelector('#dlg .sh-x').click()); await p.waitForTimeout(2500);
      await arm(0); again.push((await res()).ms);
    }
  }
  const M = { now: Math.round(median(now)), later: Math.round(median(later)), again: Math.round(median(again)) };
  console.log(`median: at once ${M.now} ms · 0.3 s later ${M.later} ms · a later open ${M.again} ms`);
  const bad = M.now > LIMIT; if (s.errs.length) console.log(s.errs.slice(0, 4).join('\n'));
  await s.close();
  if (bad || s.errs.length) { console.error(`FAILED: the sheet at once after unlock: ${M.now} ms (limit ${LIMIT})`); process.exit(1); }
  console.log('ALL b127 SPEED CHECKS PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
