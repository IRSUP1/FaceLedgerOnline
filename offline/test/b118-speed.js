#!/usr/bin/env node
/*
 * b118 speed — হিসাব for "এই বছর" (the range sheet's quick chip) in a shop with 300 customers and a year of sales
 *   opens in under 1 s with the CPU 4× slower (Emulation.setCPUThrottlingRate). node test/b118-speed.js
 */
'use strict';
const path = require('path');
const { openShop } = require('./perf-seed');

const RATE = 4, LIMIT = 1000;
(async () => {
  const now = new Date(), jan1 = new Date(now.getFullYear(), 0, 1);
  const days = Math.max(30, Math.floor((now - jan1) / 86400000) - 1); // a year's sales: from the 2nd of January to today
  const s = await openShop({ seed: { customers: 300, days, entries: Math.round(days * 14), nameless: 240 } });
  const { p } = s;
  console.log(`shop: ${JSON.stringify(s.counts)} over ${days} days (seeded in ${(s.seedMs / 1000).toFixed(1)} s)`);
  await s.toTab('reports'); await p.waitForSelector('#v-reports .rep-sales', { timeout: 60000 }); await p.waitForTimeout(1500);
  const cdp = await p.context().newCDPSession(p);
  const times = [];
  for (let run = 0; run < 3; run++) {
    await p.click('#repRange'); await p.waitForSelector('#dlg[open] .rg-grid');
    await p.click('.rg-quick [data-q="this_year"]'); await p.waitForTimeout(300);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
    const ms = await p.evaluate(() => new Promise((res) => {
      const t0 = performance.now();
      document.querySelector('#rsGo').click();
      const tick = () => { const c = document.querySelector('#repProfit'), r = document.querySelector('.rp-range.on'); if (c && r && /এই বছর|দিন/.test(document.querySelector('.rep-sales h3').textContent) && document.querySelector('#repDays')) requestAnimationFrame(() => res(performance.now() - t0)); else requestAnimationFrame(tick); };
      tick();
    }));
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    times.push(ms);
    const info = await p.evaluate(() => ({ h: document.querySelector('.rep-sales h3').textContent, rows: document.querySelectorAll('#repDays .rpd').length, card: document.querySelector('#repProfit').innerText.replace(/\s+/g, ' ').slice(0, 80) }));
    console.log(`  run ${run + 1}: ${Math.round(ms)} ms · ${info.h} · ${info.rows} months · ${info.card}`);
    await p.click('#repRangeX'); await p.waitForTimeout(800);
  }
  const best = Math.min(...times), med = times.slice().sort((a, b) => a - b)[1];
  console.log(`\n"এই বছর" at CPU ×${RATE}: median ${Math.round(med)} ms, best ${Math.round(best)} ms (target < ${LIMIT} ms)`);
  if (s.errs.length) { console.error('page errors:', s.errs.slice(0, 4)); process.exit(1); }
  await s.close();
  if (med >= LIMIT) { console.error('FAILED: too slow'); process.exit(1); }
  console.log('\nb118-speed PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
void path;
