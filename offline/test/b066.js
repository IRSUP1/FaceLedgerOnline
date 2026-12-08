#!/usr/bin/env node
/*
 * b066 — b063's yellow + Sell button again. On 360×780 and 412×915, day and night:
 *  - the button: 54px amber circle, 28px +, 3px panel ring, 64px notch, "বিক্রি" in b063's colour; no ৳
 *  - the Sell sheet opened and closed 10 times on Home, খাতা, হিসাব and আরও: the first frame of opening and the last
 *    frame of closing sit exactly on the + (one piece, no jump), b063's timing and curves; reduced motion respected
 *  - the tour ring holds the + and "বিক্রি"; the setup banner shows a checklist icon
 *  - with no sales today, "আজ এখনো কোনো বিক্রি নেই" scrolls fully above the button (and every tab ends above it)
 *  - no console errors
 *   node test/b066.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-66-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };
const DAY = 86400000;

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'মায়ের দোয়া স্টোর', ownerName: 'করিম', plan: 'basic', days: 200, maxDevices: 5 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'inherit', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(path.dirname(APP), 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka',
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  await ctx.addInitScript(() => { try { localStorage.setItem('fl.tourForce', '1'); } catch (e) {} });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|rec_not_supported|play\(\)|NotAllowedError|NotSupportedError/.test(m.text())) errs.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  const toTab = async (x) => { await p.evaluate((tb) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === tb).click(); }, x); await p.waitForTimeout(650); };
  const home = () => p.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && document.querySelector('#homeReceive'); }, null, { timeout: 30000 });
  const openSell = async () => {
    await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
    await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open] .sell2'); await p.waitForTimeout(450);
    if (await p.evaluate(() => document.querySelector('#dlg form').classList.contains('amt-mode'))) { await p.click('[data-smode="items"]'); await p.waitForTimeout(200); }
  };

  await p.goto('file://' + APP);
  await p.waitForSelector('.lang-card', { timeout: 60000 });
  await p.click('.lang-card[data-pick="bn"]'); await p.click('#langGo');
  await p.evaluate(async () => {
    await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await window.fl.call('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: '' });
  });
  await home();



  step('the tour ring holds the + and its "বিক্রি" label');
  await p.waitForSelector('#tour .tour-card', { timeout: 8000 }); await p.waitForTimeout(500);
  const TR = await p.evaluate(() => { const ring = document.querySelector('#tourRing'), r = ring.getBoundingClientRect(), a = document.querySelector('#nav .sellfab .ni').getBoundingClientRect(), b = document.querySelector('#nav .sellfab .nl').getBoundingClientRect();
    const inside = (x) => x.left >= r.left - 1 && x.right <= r.right + 1 && x.top >= r.top - 1 && x.bottom <= Math.min(r.bottom, innerHeight) + 1;
    return { ni: inside(a), nl: inside(b), clear: getComputedStyle(ring).backgroundColor === 'rgba(0, 0, 0, 0)', w: Math.round(r.width), h: Math.round(r.height), onScreen: r.bottom <= innerHeight }; });
  must(TR.ni && TR.nl && TR.clear && TR.onScreen && TR.w <= 90, `ring ${TR.w}×${TR.h}px around the 54px + and "বিক্রি", see-through, on screen`);
  await p.screenshot({ path: path.join(OUT, 'b66-tour.png') });
  await p.click('#tourSkip'); await p.waitForTimeout(300);

  const fabCheck = () => p.evaluate(() => {
    const ni = document.querySelector('#nav .sellfab .ni'), cs = getComputedStyle(ni), svg = ni.querySelector('svg'), nl = document.querySelector('#nav .sellfab .nl');
    const before = getComputedStyle(document.querySelector('#nav .sellfab'), '::before');
    const amber2 = getComputedStyle(document.documentElement).getPropertyValue('--amber-2').trim();
    const probe = document.createElement('i'); probe.style.color = amber2; document.body.appendChild(probe); const amber2rgb = getComputedStyle(probe).color; probe.remove();
    return { w: Math.round(ni.getBoundingClientRect().width), h: Math.round(ni.getBoundingClientRect().height), bg: cs.backgroundColor, radius: cs.borderRadius, ring: cs.boxShadow, svg: svg ? Math.round(svg.getBoundingClientRect().width) : 0, plus: !!(svg && /M12 5v14M5 12h14/.test(svg.innerHTML)), taka: !!document.querySelector('.taka-ic'), notch: before.width, label: nl.textContent, labelC: getComputedStyle(nl).color, amber2rgb };
  });
  step('the button is b063\'s yellow +');
  const F = await fabCheck();
  must(F.w === 54 && F.h === 54 && F.bg === 'rgb(245, 165, 36)' && F.svg === 28 && F.plus && !F.taka && /0px 0px 0px 4px/.test(F.ring) && F.notch === '64px' && F.label === 'বিক্রি' && F.labelC === 'rgb(179, 107, 0)',
    `54px amber circle, 28px +, b063's ring (${F.ring.split('),')[0]}), notch ${F.notch}, "বিক্রি" in ${F.labelC}; no ৳`);

  step('the setup banner: a checklist icon');
  const B = await p.evaluate(() => { const sv = document.querySelector('#setupGo svg'); return sv ? { parts: sv.querySelectorAll('path, rect').length, w: Math.round(sv.getBoundingClientRect().width), rect: !!sv.querySelector('rect'), ticks: [...sv.querySelectorAll('path')].filter((x) => /^m8\.5|^m8\.500/i.test(x.getAttribute('d'))).length, text: document.querySelector('#setupGo span').textContent } : null; });
  must(B && B.rect && B.ticks === 2 && B.w === 22, `"${B && B.text}": a clipboard with two ticked lines (${B && B.parts} strokes)`);

  // ---- one open + close of the Sell sheet, frame by frame at the two ends ----
  const cycle = async (sample) => {
    await p.click('#nav .sellfab');
    let O = null;
    if (sample) O = await p.evaluate(() => {
      const dlg = document.querySelector('#dlg'), an = dlg.getAnimations({ subtree: true }).concat(document.getAnimations().filter((a) => a.effect && a.effect.target === dlg && a.effect.pseudoElement));
      const uniq = [...new Set(an)]; uniq.forEach((a) => { a.pause(); a.currentTime = 0; });
      const g = dlg.querySelector('.morph-fab'), gr = g.getBoundingClientRect(), nr = document.querySelector('#nav .sellfab .ni').getBoundingClientRect();
      const clip = uniq.find((a) => a.effect.target === dlg && !a.effect.pseudoElement && a.effect.getKeyframes().some((k) => k.clipPath));
      const r = { dx: Math.abs(gr.left - nr.left), dy: Math.abs(gr.top - nr.top), dw: Math.abs(gr.width - nr.width), op0: +getComputedStyle(g).opacity, bg: getComputedStyle(g).backgroundColor,
        dur: clip && clip.effect.getTiming().duration, ease: clip && clip.effect.getTiming().easing, fabB: parseFloat(dlg.style.getPropertyValue('--fab-b')), want: innerHeight - nr.bottom };
      uniq.forEach((a) => { a.currentTime = a.effect.getComputedTiming().endTime / 2; });
      r.midRot = getComputedStyle(g).transform;
      uniq.forEach((a) => a.finish());
      r.op1 = +getComputedStyle(g).opacity; r.clipEnd = getComputedStyle(dlg).clipPath;
      return r;
    });
    await p.waitForSelector('#dlg[open] .sh-x'); await p.waitForTimeout(sample ? 150 : 380);
    const open = await p.evaluate(() => { const d = document.querySelector('#dlg'); return d.open && !d.classList.contains('closing') && d.classList.contains('morph'); });
    if (!open) throw new Error('FAILED: the sheet did not open');
    await p.click('#dlg .sh-x');
    let C = null;
    if (sample) C = await p.evaluate(() => {
      const dlg = document.querySelector('#dlg'), uniq = [...new Set(dlg.getAnimations({ subtree: true }).concat(document.getAnimations().filter((a) => a.effect && a.effect.target === dlg)))];
      uniq.forEach((a) => { a.pause(); a.currentTime = Math.max(0, a.effect.getComputedTiming().endTime - 0.5); });
      const g = dlg.querySelector('.morph-fab'), gr = g.getBoundingClientRect(), nr = document.querySelector('#nav .sellfab .ni').getBoundingClientRect();
      const clip = uniq.find((a) => a.effect.target === dlg && !a.effect.pseudoElement && a.effect.getKeyframes().some((k) => k.clipPath));
      const r = { dx: Math.abs(gr.left - nr.left), dy: Math.abs(gr.top - nr.top), op: +getComputedStyle(g).opacity, dur: clip && Math.round(clip.effect.getTiming().duration), ease: clip && clip.effect.getTiming().easing };
      uniq.forEach((a) => a.finish());
      return r;
    });
    await p.waitForFunction(() => !document.querySelector('#dlg').open, null, { timeout: 3000 });
    const left = await p.evaluate(() => ({ cls: document.querySelector('#dlg').className, g: (() => { const g = document.querySelector('#dlg .morph-fab'); return g ? getComputedStyle(g).display : 'none'; })() }));
    if (left.cls.trim() || left.g !== 'none') throw new Error('FAILED: something stayed after closing: ' + JSON.stringify(left));
    return { O, C };
  };
  const checkSample = (tag, { O, C }) => {
    const okO = O.dx <= 1 && O.dy <= 1 && O.dw <= 1 && O.op0 === 1 && O.bg === 'rgb(245, 165, 36)' && O.op1 === 0 && O.dur === 300 && /^cubic-bezier\(0?\.22, ?1, ?0?\.36, ?1\)$/.test(O.ease) && Math.abs(O.fabB - O.want) < 0.02 && /^inset\(0/.test(O.clipEnd);
    const okC = C.dx <= 1 && C.dy <= 1 && C.op > 0.99 && C.dur === 280 && /^cubic-bezier\(0?\.38, ?0?\.14, ?1, ?1\)$/.test(C.ease);
    if (!okO || !okC) throw new Error(`FAILED: ${tag}: morph ${JSON.stringify({ O, C })}`);
  };

  // ---------- 360×780 and 412×915 · day and night · 4 tabs × 10 times ----------
  for (const [w, h] of [[360, 780], [412, 915]]) for (const theme of ['light', 'dark']) {
    const tag = `${w}x${h}-${theme === 'light' ? 'day' : 'night'}`;
    await p.setViewportSize({ width: w, height: h });
    await p.evaluate(async (th) => { await window.fl.call('local.set', { theme: th, lang: 'bn' }); }, theme); await p.waitForTimeout(800);
    await p.reload();
    await p.waitForSelector('.pinpad, #homeReceive', { timeout: 30000 });
    if (await p.$('.pinpad')) { for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`); }
    await home(); await p.waitForTimeout(500);
    const F2 = await fabCheck();
    if (F2.w !== 54 || F2.svg !== 28 || !F2.plus || F2.notch !== '64px' || !/0px 0px 0px 4px/.test(F2.ring)) throw new Error(`FAILED: ${tag}: button ${JSON.stringify(F2)}`);
    // the empty day: the text scrolls fully above the + button; every tab ends above it
    const E = await p.evaluate(() => { const v = document.querySelector('#v-counter'); v.scrollTop = 1e6;
      const el = [...v.querySelectorAll('.empty')].find((e) => /আজ এখনো কোনো বিক্রি নেই/.test(e.textContent));
      const fab = document.querySelector('#nav .sellfab .ni').getBoundingClientRect(), nav = document.querySelector('#sidebar').getBoundingClientRect();
      return el ? { bottom: Math.round(el.getBoundingClientRect().bottom), fabTop: Math.round(fab.top), navTop: Math.round(nav.top), pad: getComputedStyle(v).paddingBottom } : null; });
    if (!E || E.bottom > E.fabTop - 8) throw new Error(`FAILED: ${tag}: the empty-day text is not clear of the button ${JSON.stringify(E)}`);
    await p.screenshot({ path: path.join(OUT, `b66-${tag}-home.png`) });
    let last = null;
    for (const tab of ['counter', 'khata', 'reports', 'settings']) {
      await p.click(`#nav [data-tab=${tab}]`); await p.waitForTimeout(700);
      const P = await p.evaluate((t) => { const v = document.querySelector('#v-' + t), nav = document.querySelector('#sidebar').getBoundingClientRect(); return { pad: parseFloat(getComputedStyle(v).paddingBottom), need: nav.height + 40 }; }, tab);
      if (P.pad < P.need - 1) throw new Error(`FAILED: ${tag} ${tab}: bottom padding ${P.pad}px < bar + 40 (${P.need}px)`);
      for (let i = 0; i < 10; i++) {
        const r = await cycle(i === 0 || i === 9);
        if (r.O) { checkSample(`${tag} ${tab} #${i + 1}`, r); last = r; }
        if (i === 4 && tab === 'khata') { await p.click('#nav .sellfab'); await p.waitForTimeout(120); await p.screenshot({ path: path.join(OUT, `b66-${tag}-mid.png`) }); await p.waitForTimeout(400); await p.click('#dlg .sh-x'); await p.waitForFunction(() => !document.querySelector('#dlg').open); }
      }
      const still = await p.evaluate((t) => !document.querySelector('#v-' + t).classList.contains('hidden'), tab);
      if (!still) throw new Error(`FAILED: ${tag}: left ${tab} after the sheet`);
    }
    ok(`${tag}: + 54px; empty-day text ${E.fabTop - E.bottom}px above the +; 4 tabs × 10 open/close — open starts on the + (off by ${last.O.dx}/${last.O.dy}px), 300ms b063 curve; close ends on it, 280ms; nothing left behind`);
  }

  step('reduced motion: the sheet just appears and goes');
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.click('#nav [data-tab=counter]'); await p.waitForTimeout(400);
  await p.click('#nav .sellfab');
  const RM = await p.evaluate(() => { const d = document.querySelector('#dlg'); return d.getAnimations({ subtree: true }).map((a) => a.effect.getTiming().duration); });
  await p.waitForSelector('#dlg[open] .sh-x'); await p.click('#dlg .sh-x'); await p.waitForFunction(() => !document.querySelector('#dlg').open, null, { timeout: 2000 });
  must(RM.length && RM.every((d) => d <= 1), `every motion is 1ms (${RM.join(', ')})`);
  await p.emulateMedia({ reducedMotion: 'no-preference' });

  must(!errs.length, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''));
  await browser.close(); srv.close && srv.close();
  console.log('\nb066: all passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
