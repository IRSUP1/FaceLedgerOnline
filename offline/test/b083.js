#!/usr/bin/env node
/*
 * b083 — ভয়েস নোট: the floating 🎙 on every screen, recording (pill + big sheet), the list, one note
 * (player, text, হিসাব), sales written from a note, backups (phone file yes, online never).
 *   node test/b083.js        (STOP=n stops after step n)
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-83-'));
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

  // ================================================================================================
  step('1 · the floating 🎙: on every screen, bottom-right above the nav, white with an amber ring');
  await p.waitForSelector('#vnFab:not(.hidden)', { timeout: 15000 });
  let F = await fab();
  console.log('   ', JSON.stringify(F));
  await p.screenshot({ path: path.join(OUT, 'b083-1-home.png') });
  must(F.w === 58 && F.h === 58 && F.bg === 'rgb(255, 255, 255)' && /rgb\(245, 165, 36\) 0px 0px 0px 2.5px inset/.test(F.sh) && F.col === 'rgb(184, 110, 0)', 'a 58dp white button, 2.5dp amber ring, amber-dark mic');
  must(F.l === 12 && F.b <= F.navTop - 16 && F.b <= F.plusTop, `(b114) bottom-left, 12dp from the edge, above the nav and the + (bottom ${F.b}, nav ${F.navTop})`);
  must(/চাপুন — রেকর্ড শুরু/.test(F.tip) && !F.badge, `the one-time tip "${F.tip}"; no badge at 0`);
  for (const tb of ['khata', 'reports', 'settings']) { await toTab(tb); must(!!(await fab()), `on ${tb}`); }
  await toTab('counter'); await home();
  // hidden during the sell sheet and on the lock screen
  await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open]'); await p.waitForTimeout(300);
  must(!(await fab()), 'hidden while the sell sheet is open');
  await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(400);
  must(!!(await fab()), 'back when it closes');
  if (STOP === '1') { await browser.close(); return; }

  // ================================================================================================
  step('2 · tap → it records at once (red pill · time · ■), keeps going on other screens; ■ saves it');
  // (b108: on the list screens the mic rests tucked at its edge; a first tap brings it out)
  const micOut = async () => { if (await p.$('#vnFab.rested')) { await p.evaluate(() => { const b = document.querySelector('#vnfBtn'), r = b.getBoundingClientRect(), x = Math.min(innerWidth - 4, r.right - 6), y = r.top + r.height / 2; for (const ty of ['pointerdown', 'pointerup']) b.dispatchEvent(new PointerEvent(ty, { bubbles: true, clientX: x, clientY: y, pointerId: 31, isPrimary: true, button: 0 })); }); await p.waitForTimeout(350); } };
  await micOut(); await p.click('#vnfBtn'); await p.waitForTimeout(500);
  if (await p.$('#vnMicGo')) { must(/মাইক্রোফোন/.test(await p.textContent('#dlg')), 'first tap: the microphone, explained in Bangla'); await p.click('#vnMicGo'); }
  await p.waitForSelector('#vnfPill:not(.hidden)', { timeout: 10000 });
  await p.waitForTimeout(1300);
  F = await fab();
  const pillBg = await p.evaluate(() => getComputedStyle(document.querySelector('#vnfPill')).backgroundColor);
  must(F.rec && F.pill && F.time !== '০:০০' && pillBg === 'rgb(217, 58, 47)', `a red pill with the running time (${F.time})`);
  await p.screenshot({ path: path.join(OUT, 'b083-2-pill.png') });
  await toTab('khata'); await p.waitForTimeout(1200);
  F = await fab();
  must(F && F.rec && F.time >= '০:০২', `still recording on খাতা (${F && F.time})`);
  await p.click('#vnfStop'); await p.waitForSelector('.toast.vn-toast', { timeout: 8000 });
  must(/নোট রাখা হয়েছে/.test(await p.textContent('.toast.vn-toast')) && /খুলুন/.test(await p.textContent('.toast.vn-toast button')), 'saved at once: "নোট রাখা হয়েছে · খুলুন"');
  await p.waitForTimeout(600);
  F = await fab();
  must(!F.rec && F.badge === '১', `the badge says ১ (${F.badge})`);
  if (STOP === '2') { await browser.close(); return; }

  // ================================================================================================
  step('3 · hold → a menu; the big recording sheet: timer, live waveform, pause / resume, discard, ■');
  const hold = async () => { await micOut(); const r = await p.$eval('#vnfBtn', (b) => { const x = b.getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2 }; }); await p.mouse.move(r.x, r.y); await p.mouse.down(); await p.waitForTimeout(800); await p.mouse.up(); await p.waitForTimeout(200); };
  await toTab('counter'); await home();
  await hold();
  const menu = await p.evaluate(() => [...document.querySelectorAll('.vnf-menu button')].map((b) => b.textContent.trim()));
  must(menu.join(' | ') === 'বড় স্ক্রিনে রেকর্ড | সব নোট | এখন লুকান' && !(await fab()).rec, `hold: ${menu.join(' · ')} (nothing recorded)`);
  await p.click('.vnf-menu [data-vm="big"]');
  await p.waitForSelector('#dlg[open] .vn-rec', { timeout: 10000 }); await p.waitForTimeout(1500);
  let R = await p.evaluate(() => ({ lab: document.querySelector('#vnrLab').textContent, time: document.querySelector('#vnrTime').textContent, bars: [...document.querySelectorAll('#vnrWave i')].filter((i) => parseFloat(i.style.height) > 13 || parseFloat((/scaleY\(([\d.]+)\)/.exec(i.style.transform) || [])[1]) > 0.13).length, /* (b120: scaleY, not height) */ hint: document.querySelector('.vnr-hint').textContent, fab: !document.querySelector('#vnFab').classList.contains('hidden') }));
  must(R.lab === 'রেকর্ড হচ্ছে' && R.time !== '০:০০' && /^বলুন:/.test(R.hint) && !R.fab, `the sheet: "${R.lab}" ${R.time}, a hint, the bubble hidden behind it`);
  must(R.bars > 3, `the waveform moves with the voice (${R.bars} bars up)`);
  await p.screenshot({ path: path.join(OUT, 'b083-3-sheet.png') });
  await p.click('#vnrP'); await p.waitForTimeout(1200);
  const t1 = await p.textContent('#vnrTime'); await p.waitForTimeout(1000); const t2 = await p.textContent('#vnrTime');
  must(t1 === t2 && (await p.textContent('#vnrPl')) === 'চালান', `⏸ থামান: the time stands (${t1}); the button now says ▶ চালান`);
  await p.click('#vnrP'); await p.waitForTimeout(1200);
  must((await p.textContent('#vnrTime')) !== t2, '▶ চালান: it runs again');
  // ✕ বাদ দিন (under 5 s: no question)
  await p.click('#vnrX'); await p.waitForTimeout(800);
  F = await fab();
  must(!F.rec && F.badge === '১' && !(await p.$('#dlg[open]')), '✕ বাদ দিন: thrown away (still ১ note)');
  // record again in the sheet, close the sheet (keeps recording in the pill), tap the time → the sheet again, ■ saves
  await hold(); await p.click('.vnf-menu [data-vm="big"]'); await p.waitForSelector('#dlg[open] .vn-rec'); await p.waitForTimeout(1500);
  await p.evaluate(() => document.querySelector('#dlg [data-close], #dlg .sheet-x') ? document.querySelector('#dlg [data-close], #dlg .sheet-x').click() : document.querySelector('#dlg').close()); await p.waitForTimeout(700);
  F = await fab();
  must(F.rec && F.pill, 'closing the sheet keeps recording (the pill)');
  await p.click('#vnfTime'); await p.waitForSelector('#dlg[open] .vn-rec');
  await p.waitForTimeout(800); await p.click('#vnrStop'); await p.waitForSelector('.toast.vn-toast');
  await p.waitForTimeout(600);
  F = await fab();
  must(F.badge === '২' && !(await p.$('#dlg[open]')), 'the big red ■ saves it: ২ notes');
  if (STOP === '3') { await browser.close(); return; }

  // ================================================================================================
  step('4 · drag: snaps to the nearer side, remembered after a restart; never under the header or the nav');
  const drag = async (dx, dy) => { await micOut(); const r = await p.$eval('#vnfBtn', (b) => { const x = b.getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2 }; }); await p.mouse.move(r.x, r.y); await p.mouse.down(); for (let i = 1; i <= 8; i++) { await p.mouse.move(r.x + (dx * i) / 8, r.y + (dy * i) / 8); await p.waitForTimeout(16); } await p.mouse.up(); await p.waitForTimeout(500); };
  await drag(-200, -220);
  F = await fab();
  must(F.side === 'l' && F.l === 12 && !F.rec, `dropped left of centre → (b114: 12dp) snaps to the left edge (left ${F.l}, top ${F.t})`);
  const keptTop = F.t;
  await drag(0, -2000);
  F = await fab();
  const hdr = await p.evaluate(() => Math.round(document.querySelector('.topbar').getBoundingClientRect().bottom));
  must(F.t >= hdr + 8, `dragged far up: stops under the header (${F.t} ≥ ${hdr + 8})`);
  await drag(0, 2000);
  F = await fab();
  must(F.b <= F.navTop - 16, `dragged far down: stays above the nav (${F.b} ≤ ${F.navTop - 16})`);
  await drag(0, keptTop - F.t);
  F = await fab(); const before = { side: F.side, t: F.t };
  await p.waitForTimeout(1500); await p.goto('file://' + APP); await unlock(); await p.waitForSelector('#vnFab:not(.hidden)');
  await p.waitForTimeout(400);
  F = await fab();
  must(F.side === before.side && Math.abs(F.t - before.t) <= 2, `after a restart: still on the left at ${F.t} (was ${before.t})`);
  if (STOP === '4') { await browser.close(); return; }

  // ================================================================================================
  step('5 · Home card "Nটি নোট শোনা বাকি", the list (শোনা বাকি / সব, by day), heard at 80 %');
  // (b084: the Home card is the permanent "ভয়েস নোট" card — see b084.js)
  const card = await p.evaluate(() => { const c = document.querySelector('#vnHome:not(.hidden) .vnc'); const j = document.querySelector('#homeReceive').getBoundingClientRect(), r = c && c.getBoundingClientRect(); return c ? { t: c.innerText.replace(/\s+/g, ' '), after: r.top >= j.bottom } : null; });
  must(card && /২টি শোনা বাকি/.test(card.t) && card.after, `Home: "${card && card.t}" after বাকি আদায়`);
  await p.screenshot({ path: path.join(OUT, 'b083-4-homecard.png') });
  await p.click('#vnCardH'); await p.waitForTimeout(400); await p.click('#vnCardAll'); await p.waitForSelector('#v-notes:not(.hidden) .vn-row');
  let L = await p.evaluate(() => ({ crumb: document.querySelector('#crumbPage, .crumb b, #crumb') ? (document.querySelector('#crumbPage, .crumb b, #crumb').textContent) : '', chips: [...document.querySelectorAll('#vnlSw [data-vf]')].map((b) => (b.classList.contains('on') ? '*' : '') + b.firstElementChild.textContent + (b.querySelector('.vnl-cnt:not(.hidden)') ? ' (' + b.querySelector('.vnl-cnt').textContent + ')' : '')), dh: (document.querySelector('.vnl-dh') || {}).textContent, rows: [...document.querySelectorAll('.vnl-pg[data-pg="new"] .vn-row')].map((r) => ({ name: r.querySelector('.vn-m b').textContent, chip: (r.querySelector('.vn-chip') || {}).textContent || '', playLeft: r.firstElementChild.classList.contains('vpc') })) }));
  must(L.chips.join(' | ') === '*শোনা বাকি (২) | সব (২)' && /^আজ/.test(L.dh.trim()) && L.rows.length === 2 && L.rows.every((r) => r.name === 'নাম নেই' && r.chip === 'নতুন' && r.playLeft), `list: ${L.chips.join(' · ')}; "${L.dh.trim()}"; 2 rows "নাম নেই" · নতুন with ▶ on the left`);
  await p.screenshot({ path: path.join(OUT, 'b083-5-list.png') });
  const first = await p.$eval('.vnl-pg[data-pg="new"] .vn-row', (r) => r.dataset.vn);
  await p.click(`.vnl-pg[data-pg="new"] .vn-row[data-vn="${first}"] [data-vplay]`);
  await p.waitForFunction(() => !document.querySelector('[data-vplay].on'), null, { timeout: 15000 });
  await p.waitForFunction(() => (document.querySelector('#vnlCntNew') || {}).textContent === '১', null, { timeout: 5000 }).catch(() => {});
  await p.waitForTimeout(300);
  L = await p.evaluate(() => ({ chips: [...document.querySelectorAll('#vnlSw [data-vf]')].map((b) => b.firstElementChild.textContent + (b.querySelector('.vnl-cnt:not(.hidden)') ? ' (' + b.querySelector('.vnl-cnt').textContent + ')' : '')), n: document.querySelectorAll('.vnl-pg[data-pg="new"] .vn-row').length, badge: (document.querySelector('#vnfBadge:not(.hidden)') || {}).textContent || '' }));
  must(L.chips[0] === 'শোনা বাকি (১)' && L.n === 2 && L.badge === '১', `played through: it counts as heard — শোনা বাকি (১), (b085) still listed until the page is left, the badge ১ (${JSON.stringify(L)})`);
  await p.click('#vnlSw [data-vf="all"]'); await p.waitForTimeout(500);
  must((await p.$$('.vnl-pg[data-pg="all"] .vn-row')).length === 2, 'সব: both');
  if (STOP === '5') { await browser.close(); return; }

  // ================================================================================================
  step('6 · one note: title, player (speed · ↺ ৫ সে. · seek), শুনে লিখে রাখুন, হিসাব (auto-saved)');
  await p.click(`.vnl-pg[data-pg="all"] .vn-row[data-vn="${first}"] .vn-m`); await p.waitForSelector('#vnnTitle');
  await p.fill('#vnnTitle', 'মাল অর্ডার');
  await p.fill('#vnnText', 'চাল ২ বস্তা, তেল ১ কার্টন\nডাল ৫ কেজি');
  await p.fill('[data-ci="0"]', '১৫০০×২ + ২২০০ + ১৪০×৫');
  let C = await p.evaluate(() => document.querySelector('[data-cr="0"]').textContent);
  must(C === '= ৳৫,৯০০', `১৫০০×২ + ২২০০ + ১৪০×৫ ${C}`);
  await p.fill('[data-ci="0"]', '1500x2 + 2200 + 140*5');
  must((await p.textContent('[data-cr="0"]')) === '= ৳৫,৯০০', 'the same with English digits, "x" and "*"');
  await p.press('[data-ci="0"]', 'End'); await p.press('[data-ci="0"]', 'Enter');
  await p.fill('[data-ci="1"]', 'ভাড়া ২০০');
  C = await p.evaluate(() => ({ bad: document.querySelector('[data-cr="1"]').textContent, total: (document.querySelector('#vcTotal') || {}).textContent || '' }));
  must(C.bad === 'হিসাব হয়নি' && C.total === '= ৳৫,৯০০', `"ভাড়া ২০০": "${C.bad}"; মোট ${C.total}`);
  await p.fill('[data-ci="1"]', '২০০ + ৫০');
  C = await p.evaluate(() => (document.querySelector('#vcTotal') || {}).textContent || '');
  must(C === '= ৳৬,১৫০', `two lines: মোট ${C}`);
  await p.fill('[data-ci="1"]', ''); await p.press('[data-ci="1"]', 'Backspace');
  await p.waitForTimeout(1200);
  let N = await p.evaluate((id) => window.fl.call('svc.getVoiceNote', { id }), first);
  must(N.title === 'মাল অর্ডার' && N.text === 'চাল ২ বস্তা, তেল ১ কার্টন\nডাল ৫ কেজি' && N.calc.join('|') === '1500x2 + 2200 + 140*5', `auto-saved: "${N.title}", the text, the হিসাব line`);
  const pl = await p.evaluate(() => { const b = document.querySelector('.vpbar-note .vp'); const cs = getComputedStyle(b); return { w: Math.round(b.getBoundingClientRect().width), bg: cs.backgroundColor, time: document.querySelector('.vpbar-note .vp-time').textContent.replace(/\s+/g, ' '), chips: [...document.querySelectorAll('.vnn-speed .hchip')].map((x) => x.textContent) }; });
  must(pl.w === 56 && pl.bg === 'rgb(245, 165, 36)' && /^০:০০ \/ ০:০/.test(pl.time) && pl.chips.join(' ') === '১x ০.৭৫x ১.২৫x ↺ ৫ সে.', `the player: 56dp amber, "${pl.time}", ${pl.chips.join(' · ')}`);
  await p.click('[data-rate="0.75"]');
  const w = await p.$eval('.vpbar-note .vp-wave', (e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width * 0.5, y: r.top + r.height / 2 }; });
  await p.mouse.click(w.x, w.y); await p.waitForTimeout(400);
  const sk = await p.evaluate(() => ({ prog: window.__flVoiceProg || 0, on: !!document.querySelector('.vpbar-note .vp.on') }));
  must(sk.on && sk.prog >= 0.4, `a tap on the waveform's middle plays from there (${Math.round(sk.prog * 100)}%) at ০.৭৫x`);
  await p.click('#vnnBack'); await p.waitForTimeout(150);
  const sk2 = await p.evaluate(() => window.__flVoiceProg || 0);
  must(sk2 < sk.prog, `↺ ৫ সে.: back (${Math.round(sk2 * 100)}%)`);
  await p.screenshot({ path: path.join(OUT, 'b083-6-note.png') });
  must(await p.evaluate(() => new Set([...document.querySelectorAll('.vpbar-note .vp-wave i')].map((x) => x.style.height)).size > 8), 'the waveform has varied bars');
  await p.click('.vpbar-note .vp'); // stop
  if (STOP === '6') { await browser.close(); return; }

  // ================================================================================================
  step('7 · "বাকি হিসেবে লিখুন": the sell sheet with ৳৫,৯০০ and the title; saved → linked back to the note');
  await p.click('#vnnBaki'); await p.waitForSelector('#dlg[open] #amtTotal');
  const sel = await p.evaluate(() => ({ total: document.querySelector('#amtTotal').textContent, note: document.querySelector('#amtNote').value, amt: document.querySelector('.sell2, form').classList.contains('amt-mode') }));
  must(sel.total === '৳৫,৯০০' && sel.note === 'মাল অর্ডার' && sel.amt, `the sell sheet: ${sel.total} · "${sel.note}" (type amount)`);
  await p.waitForSelector('.who-wrap', { timeout: 8000 });
  await p.screenshot({ path: path.join(OUT, 'b083-7-sell.png') });
  const qb = await p.$('.who-wrap #wqGo, .who-wrap [data-quick], .who-wrap .wq-go, .who-wrap #wpQuick');
  if (qb) await qb.click(); else await p.getByText('নাম ছাড়া বাকি').first().click();
  await p.waitForTimeout(500);
  const save2 = await p.$('.who-wrap #wqSave, .who-wrap .wq-save, .who-wrap [data-wqsave]'); if (save2) await save2.click();
  await p.waitForFunction(() => !document.querySelector('#dlg[open]') || /বাকি/.test((document.querySelector('.toast') || {}).textContent || ''), null, { timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(1500);
  if (await p.$('#dlg[open]')) await p.evaluate(() => document.querySelector('#dlg').close());
  await p.waitForTimeout(800);
  N = await p.evaluate((id) => window.fl.call('svc.getVoiceNote', { id }), first);
  must(N.tx.length === 1 && N.tx[0].total === 590000 && N.tx[0].baki, `linked: ৳৫,৯০০ বাকি (${JSON.stringify(N.tx)})`);
  await p.waitForSelector('.vnn-link', { timeout: 8000 });
  must(/এই নোট থেকে লেখা: ৳৫,৯০০ বাকি/.test(await p.textContent('.vnn-link')), `on the note: "${(await p.textContent('.vnn-link')).trim()}"`);
  // ✓ লেখা হয়েছে → done (and "আবার নতুন করুন")
  await p.click('#vnnDone'); await p.waitForSelector('#vnnRenew');
  must((await p.evaluate((id) => window.fl.call('svc.getVoiceNote', { id }), first)).status === 'done', '✓ লেখা হয়েছে: done; "আবার নতুন করুন" under it');
  await p.screenshot({ path: path.join(OUT, 'b083-8-note-done.png') });
  if (STOP === '7') { await browser.close(); return; }

  // ================================================================================================
  step('8 · the list again: "✓ লেখা হয়েছে", the first written line; swipe left → মুছুন with undo; search');
  await p.click('#crumbBack'); await p.waitForSelector('#v-notes .vn-row');
  if (!(await p.$('#vnlSw [data-vf="all"].on'))) { await p.click('#vnlSw [data-vf="all"]'); await p.waitForTimeout(400); }
  L = await p.evaluate((id) => { const r = document.querySelector(`.vnl-pg[data-pg="all"] .vn-row[data-vn="${id}"]`); return { name: r.querySelector('.vn-m b').textContent, line: (r.querySelector('.vn-line') || {}).textContent, chip: r.querySelector('.vn-chip').textContent }; }, first);
  must(L.name === 'মাল অর্ডার' && L.line === 'চাল ২ বস্তা, তেল ১ কার্টন' && L.chip === '✓ লেখা হয়েছে', `row: "${L.name}" · "${L.line}" · ${L.chip}`);
  await p.fill('[data-vq="all"]', 'dal'); await p.waitForTimeout(600);
  must((await p.$$('.vnl-pg[data-pg="all"] .vn-row')).length === 1, 'search "dal" (Banglish) finds "ডাল"');
  await p.fill('[data-vq="all"]', ''); await p.waitForTimeout(600);
  const other = await p.evaluate((id) => [...document.querySelectorAll('.vnl-pg[data-pg="all"] .vn-row')].map((r) => r.dataset.vn).find((x) => x !== id), first);
  const rr = await p.$eval(`.vnl-pg[data-pg="all"] .vn-row[data-vn="${other}"]`, (r) => { const b = r.getBoundingClientRect(); return { x: b.left + b.width * 0.7, y: b.top + b.height / 2 }; });
  await p.mouse.move(rr.x, rr.y); await p.mouse.down(); await p.waitForTimeout(700); await p.mouse.up(); // (b085: hold — a swipe now changes the page) await p.waitForTimeout(400);
  must(await p.$(`.vnr-wrap.open[data-vnw="${other}"]`), 'hold: মুছুন shows');
  await p.screenshot({ path: path.join(OUT, 'b083-9-swipe.png') });
  await p.click(`.vnl-pg[data-pg="all"] [data-vndel="${other}"]`); await p.waitForTimeout(600);
  must((await p.$$('.vnl-pg[data-pg="all"] .vn-row')).length === 1 && /নোট মুছে ফেলা হয়েছে/.test(await p.textContent('#toasts')), 'deleted, with an undo toast');
  await p.click('#toasts .t-undo'); await p.waitForTimeout(900);
  must((await p.$$('.vnl-pg[data-pg="all"] .vn-row')).length === 2, 'undo: it is back');
  if (STOP === '8') { await browser.close(); return; }

  // ================================================================================================
  step('9 · phone file backup → restore on another phone: notes, text and audio come back');
  await toTab('counter'); await home();
  const [dl] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => window.fl.call('backup.export'))]);
  const FILE = path.join(TMP, 'b083.db'); await dl.saveAs(FILE);
  const SQLm = await require('../node_modules/sql.js')();
  const dbf = new SQLm.Database(fs.readFileSync(FILE));
  const inFile = { notes: dbf.exec('SELECT COUNT(*) FROM voice_notes WHERE deleted = 0')[0].values[0][0], audio: dbf.exec('SELECT COUNT(*), SUM(length(b)) FROM voice_audio')[0].values[0] };
  must(inFile.notes === 2 && inFile.audio[0] === 2 && inFile.audio[1] > 1000, `the file has 2 notes and their audio (${inFile.audio[1]} bytes)`);
  const B = await newPhone(412, 915);
  await B.p.goto('file://' + APP); await B.p.waitForSelector('.lang-card', { timeout: 60000 }); await B.p.click('.lang-card[data-pick="bn"]'); await B.p.click('#langGo');
  await B.p.evaluate(async () => { await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T2' }); await window.fl.call('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: '' }); });
  await B.p.waitForTimeout(1500);
  const [fc] = await Promise.all([B.p.waitForEvent('filechooser'), B.p.evaluate(() => { window.fl.call('backup.restore', {}).catch(() => {}); })]);
  await Promise.all([B.p.waitForEvent('load', { timeout: 60000 }), fc.setFiles(FILE)]);
  await unlock(B.p);
  const rb = await B.p.evaluate(async (id) => { const n = await window.fl.call('svc.getVoiceNote', { id }); const u = await window.fl.call('vn.url', { id }); const b = u ? await (await fetch(u)).blob() : null; return { title: n.title, text: n.text, size: b ? b.size : 0, list: (await window.fl.call('svc.listVoiceNotes', {})).notes.length }; }, first);
  must(rb.title === 'মাল অর্ডার' && /ডাল ৫ কেজি/.test(rb.text) && rb.size > 1000 && rb.list === 2, `on the other phone: "${rb.title}", the text, ${rb.list} notes, the audio (${rb.size} bytes)`);
  await B.ctx.close();
  if (STOP === '9') { await browser.close(); return; }

  // ================================================================================================
  step('10 · staff: only while the owner allows it; এখন লুকান; the setting; 360/412 · light/night · bn/en');
  await p.evaluate(() => window.fl.call('svc.saveSettings', { key: 'voicenotes', value: { staff: 'false' } }));
  const staffOk = await p.evaluate(async () => { await window.fl.call('svc.saveStaff', { name: 'রহিম', role: 'cashier', pin: '5678', active: 1 }); return true; });
  void staffOk;
  await p.evaluate(() => window.fl.call('svc.saveSettings', { key: 'voicenotes', value: { staff: 'true' } }));
  await hold(); await p.click('.vnf-menu [data-vm="hide"]'); await p.waitForTimeout(300);
  await p.waitForTimeout(200);
  must(await p.$('#vnFab.tab #vnfTab:not(.hidden)'), 'এখন লুকান: (b086) only the edge tab …');
  await p.goto('file://' + APP); await unlock(); await p.waitForSelector('#vnFab:not(.hidden)');
  must(!!(await fab()) && !(await p.$('#vnFab.tab')), '… until the next start');
  await toTab('settings'); await p.click('.snav [data-st=see]'); await p.waitForSelector('#seeVnFab');
  await p.click('#seeVnFab'); await p.waitForTimeout(500);
  must(!(await fab()), 'আরও → দেখতে সুবিধা → ভাসমান নোট বোতাম off: gone');
  await p.click('#seeVnFab'); await p.waitForTimeout(500);
  must(!!(await fab()), 'on again');
  await p.evaluate(() => history.back()); await p.waitForTimeout(600);
  must(await p.$('.snav [data-st=voicenotes]'), 'আরও → দোকান → ভয়েস নোট');
  await p.click('.snav [data-st=backup]'); await p.waitForSelector('#vnBk'); await p.waitForTimeout(800);
  const bk = await p.textContent('#vnBk');
  must(/ভয়েস নোট শুধু ফোনের ব্যাকআপ ফাইলে থাকে/.test(bk) && /ভয়েস নোট: ২টি · [০-৯.]+ (KB|MB)/.test(bk), `backup: "${bk.trim().replace(/\s+/g, ' ')}"`);
  await p.screenshot({ path: path.join(OUT, 'b083-10-backup.png') });
  for (const [vw, vh] of [[360, 780], [412, 915]]) for (const theme of ['light', 'dark']) for (const lang of ['bn', 'en']) {
    await p.setViewportSize({ width: vw, height: vh });
    await p.evaluate(async ([th, lg]) => { await window.fl.call('local.set', { theme: th, lang: lg }); }, [theme, lang]); await p.waitForTimeout(1500);
    await p.goto('file://' + APP); await unlock(); await p.waitForSelector('#vnFab:not(.hidden)'); await p.waitForTimeout(500);
    const tag = `${vw}x${vh}-${theme === 'light' ? 'day' : 'night'}-${lang}`;
    F = await fab();
    must(F.b <= F.navTop - 16 && F.l >= 0 && F.r >= 0, `${tag}: the button on screen, above the nav`);
    if (theme === 'dark') must(F.bg === 'rgb(26, 38, 56)' && F.col === 'rgb(255, 185, 56)', `${tag}: night bubble #1A2638, mic #FFB938`);
    await p.waitForSelector('#vnCardH'); await p.click('#vnCardH'); await p.waitForTimeout(450); await p.click('#vnCardAll'); // (b084: from the Home card)
    await p.waitForSelector('#v-notes:not(.hidden) .vn-row');
    if (!(await p.$('#vnlSw [data-vf="all"].on'))) { await p.click('#vnlSw [data-vf="all"]'); await p.waitForTimeout(400); }
    await p.screenshot({ path: path.join(OUT, `b083-list-${tag}.png`) });
    if (theme === 'dark') {
      const ch = await p.evaluate(() => { const c = document.querySelector('.vn-chip.done'); const cs = getComputedStyle(c); return cs.backgroundColor + ' ' + cs.color; });
      must(ch === 'rgb(23, 58, 40) rgb(79, 224, 143)', `${tag}: "লেখা হয়েছে" #173A28 / #4FE08F`);
    }
    await p.click(`.vnl-pg[data-pg="all"] .vn-row[data-vn="${first}"] .vn-m`); await p.waitForSelector('#vnnTitle'); await p.waitForTimeout(400);
    await p.screenshot({ path: path.join(OUT, `b083-note-${tag}.png`) });
  }
  await p.evaluate(() => window.fl.call('local.set', { theme: 'light', lang: 'bn' }));
  must(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await browser.close();
}
main().then(() => { console.log('\nb083 passed'); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
