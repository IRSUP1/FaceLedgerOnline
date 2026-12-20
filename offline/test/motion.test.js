#!/usr/bin/env node
/*
 * b120 — motion: no freeze before a screen slides in. With the CPU 4× slower (CDP Emulation.setCPUThrottlingRate),
 * a shop with 60 customers and 20 days of sales: the requestAnimationFrame gaps during the first 260 ms of
 * Home→খাতা, খাতা→হিসাব, হিসাব→Home, the sell sheet open / close, and the date-range sheet. No gap over 50 ms.
 * Also: with কম নড়াচড়া (less-motion) and with prefers-reduced-motion, no animation or transition over 80 ms
 * (getAnimations() during a tab change and a sale).
 *   node test/motion.test.js   (each action 5 times; the median run must have no frame over 50 ms — this machine's
 *   timer noise varies a lot; every run's worst gap is printed). b121: and no run over 80 ms (the first, cold run too).
 */
'use strict';
const { openShop } = require('./perf-seed');

const RATE = 4, WINDOW = 260, LIMIT = +(process.env.MOTION_LIMIT || 50), RUN_MAX = +(process.env.MOTION_RUN_MAX || 80), RUNS = +(process.env.MOTION_RUNS || 5);
const ok = (m) => console.log('  ✓ ' + m);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };

(async () => {
  const s = await openShop({ seed: { customers: 60, days: 20, entries: 420, nameless: 30 } });
  const { p } = s;
  console.log(`shop: ${JSON.stringify(s.counts)} (seeded in ${(s.seedMs / 1000).toFixed(1)} s)`);
  const cdp = await p.context().newCDPSession(p);
  const tab = (k) => `#nav [data-tab="${k}"]`;
  const settle = async (ms = 900) => { await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await p.waitForTimeout(ms); };
  /**
   * The frame gaps around one action. run(): starts the action from inside the page (a click), so the time it
   * blocks the page is in the first gap. Returns the worst gap in the first WINDOW ms.
   */
  async function gapsOf(label, sel, before) {
    const worst = [];
    for (let i = 0; i < RUNS; i++) {
      if (before) await before();
      await settle(700);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
      const g = await p.evaluate(([q, win]) => new Promise((res) => {
        const ts = [];
        const f = (t) => { ts.push(t); if (t - t0 < win + 400) requestAnimationFrame(f); else done(); };
        let t0 = 0;
        requestAnimationFrame((t) => { // start on a frame, so the first gap is the click's own cost
          t0 = performance.now();
          const el = typeof q === 'string' ? document.querySelector(q) : null;
          if (el) el.click();
          requestAnimationFrame(f);
        });
        const done = () => {
          const pts = [t0, ...ts.filter((x) => x > t0)];
          const gaps = []; for (let k = 1; k < pts.length; k++) if (pts[k - 1] - t0 < win) gaps.push(pts[k] - pts[k - 1]);
          res({ worst: Math.max(...gaps), first: gaps[0], n: gaps.length });
        };
      }), [sel, WINDOW]);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      worst.push(g);
      await p.waitForTimeout(600);
    }
    const sorted = worst.map((x) => x.worst).sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)];
    console.log(`  ${label.padEnd(24)} median run's worst gap ${Math.round(med)} ms · worst of all ${Math.round(sorted[sorted.length - 1])} ms · runs: ${worst.map((x) => Math.round(x.worst)).join(' / ')}`);
    return { med, max: sorted[sorted.length - 1] };
  }
  const res = {};
  const closeAll = () => p.evaluate(() => { document.querySelectorAll('.feel-ov').forEach((x) => x.remove()); const d = document.querySelector('#dlg'); if (d && d.open) { d._beforeClose = null; d.classList.remove('closing'); d.close(); } });
  const toTab = async (k) => { await settle(300); await closeAll(); await p.click(tab(k)); await p.waitForTimeout(900); };
  console.log('\n▶ frame gaps at 4× CPU, first 260 ms (' + RUNS + ' runs each)');
  res['Home→খাতা'] = await gapsOf('Home → খাতা', tab('khata'), () => toTab('counter'));
  res['খাতা→হিসাব'] = await gapsOf('খাতা → হিসাব', tab('reports'), () => toTab('khata'));
  res['হিসাব→Home'] = await gapsOf('হিসাব → Home', tab('counter'), () => toTab('reports'));
  res['sell open'] = await gapsOf('sell sheet open', '#nav .sellfab', () => toTab('counter'));
  res['sell close'] = await gapsOf('sell sheet close', '#dlg .sheet-x, #dlg [data-close]', async () => { await toTab('counter'); await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open]'); await p.waitForTimeout(900); });
  res['range sheet'] = await gapsOf('date-range sheet', '#repRange', async () => { await toTab('reports'); });
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
  console.log('');
  for (const [k, v] of Object.entries(res)) must(v.med <= LIMIT && v.max <= RUN_MAX, `${k}: no frame over ${LIMIT} ms in the first ${WINDOW} ms in the median run (${Math.round(v.med)} ms), none over ${RUN_MAX} ms in any run (${Math.round(v.max)} ms)`);

  // ---- কম নড়াচড়া / reduced motion: nothing longer than 80 ms ----
  const longAnims = () => p.evaluate(() => document.getAnimations().map((a) => { const t = a.effect && a.effect.getTiming ? a.effect.getTiming() : {}; const d = typeof t.duration === 'number' ? t.duration : 0; const it = t.iterations; return { d, inf: it === Infinity, name: a.animationName || a.transitionProperty || a.constructor.name, el: (a.effect && a.effect.target && (a.effect.target.id || a.effect.target.className || a.effect.target.tagName)) || '' }; }).filter((a) => a.d > 80 && !a.inf));
  const during = async (fn) => { const seen = []; const run = fn(); for (let i = 0; i < 12; i++) { seen.push(...(await longAnims())); await p.waitForTimeout(25); } await run; return seen; };
  const sale = async () => { await p.evaluate(() => window.__flFeel('sale', { amount: 45000, method: 'cash', items: [{ name: 'চিনি' }] })); };
  for (const mode of ['less-motion', 'reduced-motion']) {
    if (mode === 'less-motion') await p.evaluate(async () => { const l = await window.fl.call('local.set', { ui: { lessMotion: 'on', haptics: true } }); window.__fl.S.app.local = l; document.documentElement.classList.add('less-motion'); });
    else { await p.evaluate(async () => { const l = await window.fl.call('local.set', { ui: { lessMotion: 'off', haptics: true } }); window.__fl.S.app.local = l; document.documentElement.classList.remove('less-motion'); }); await p.emulateMedia({ reducedMotion: 'reduce' }); }
    await toTab('counter');
    const a1 = await during(() => p.click(tab('khata')));
    const a2 = await during(() => p.click(tab('counter')).then(sale));
    const all = a1.concat(a2);
    must(!all.length, `${mode}: no animation or transition over 80 ms during a tab change and a sale` + (all.length ? ': ' + JSON.stringify(all.slice(0, 4)) : ''));
    await p.evaluate(() => document.querySelectorAll('.feel-ov').forEach((x) => x.remove()));
  }
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  if (s.errs.length) { console.error('page errors:', s.errs.slice(0, 5)); process.exit(1); }
  await s.close();
  console.log('\nmotion PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
