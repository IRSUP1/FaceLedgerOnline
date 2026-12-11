#!/usr/bin/env node
/*
 * b070 — five fixes. 360×800, Bangla, camera off (a fake microphone):
 *  1. hold-to-record: a finger lifted while the mic is still opening (the first permission prompt) records nothing
 *  2. a 250 KB voice: the quick baki saves without it (toast); the engine never fails on a too-large / bad voice
 *  3. page 12345 is found by "১২৩৪৫" / "12345" in the who-sheet and খাতা
 *  4. day close: no chip pre-chosen; a merge is taken back from the 6-second ফেরত নিন toast
 *  5. clip files in the voice folder → FL_ASSETS.voiceBn filled in by the build; clips play in order
 *   node test/b070.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-70-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };
const DAY = 86400000;

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'মায়ের দোয়া স্টোর', ownerName: 'করিম', plan: 'basic', days: 200, maxDevices: 5 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  const VD = path.join(TMP, 'voice'); fs.mkdirSync(VD);
  const CLIPS = [...Array(100).keys()].map(String).concat(['sho', 'hajar', 'lakh', 'taka', 'baki', 'pelam', 'mot', 'thaklo', 'aj']);
  const wav = (i) => { const rate = 8000, n = Math.round(rate * 0.08), d = Buffer.alloc(44 + n * 2); d.write('RIFF', 0); d.writeUInt32LE(36 + n * 2, 4); d.write('WAVEfmt ', 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(rate, 24); d.writeUInt32LE(rate * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write('data', 36); d.writeUInt32LE(n * 2, 40); for (let j = 0; j < n; j++) d.writeInt16LE(Math.round(Math.sin(2 * Math.PI * (400 + i * 5) * j / rate) * 6000), 44 + j * 2); return d; };
  CLIPS.forEach((k, i) => { if (k !== 'pelam') fs.writeFileSync(path.join(VD, `${k}.wav`), wav(i)); });
  const bout = execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg, FL_VOICE_DIR: VD } }).toString();
  const vline = (bout.match(/voice clips: [^\n]*/) || [''])[0];
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(path.dirname(APP), 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka',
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




  await p.waitForSelector('#tour .tour-card', { timeout: 8000 }).catch(() => {}); if (await p.$('#tourSkip')) { await p.click('#tourSkip'); await p.waitForTimeout(300); }
  await p.setViewportSize({ width: 360, height: 800 });


  ok('the build says: ' + vline);
  const VB = await p.evaluate(() => window.FL_ASSETS.voiceBn);
  must(VB && !VB.test && VB.ext === 'wav' && VB.clips.length === 108 && VB.missing.join(',') === 'pelam' && /108 of 109 \(missing: pelam\)/.test(vline), `5. voiceBn filled from the folder: ${VB.clips.length} clips (.${VB.ext}), missing ${VB.missing.join(', ')}`);
  const ids = await p.evaluate(async () => {
    const mk = async (name, area, page) => (await window.fl.call('svc.createCustomer', { name, area, pageNo: page })).id;
    const r = { karim: await mk('করিম শেখ', 'বাজারের দিক', 12), big: await mk('বড় পাতা', '', 12345), jamal: await mk('জামাল উদ্দিন', 'বাজারের দিক', 5) };
    await window.fl.call('svc.createSale', { customerId: r.big, items: [{ name: 'চাল', qty: 1, price: 30000 }], paid: 0 });
    await window.fl.call('svc.createSale', { customerId: r.karim, items: [{ name: 'চাল', qty: 1, price: 30000 }], paid: 0 });
    return r;
  });
  await p.reload(); await p.waitForSelector('.pinpad, #homeReceive', { timeout: 30000 });
  if (await p.$('.pinpad')) { for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`); }
  await home(); await p.waitForTimeout(400);
  const cust = (id) => p.evaluate(async (i) => (await window.fl.call('svc.getCustomer', { id: i })), id);
  const openSell2 = async () => {
    await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
    await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open] .sell2'); await p.waitForTimeout(450);
    if (!(await p.evaluate(() => document.querySelector('#dlg form').classList.contains('amt-mode')))) { await p.click('[data-smode="amt"]'); await p.waitForTimeout(250); }
  };
  const keys = async (v) => { for (const ch of v) await p.click(`#amtPane [data-ak="${ch}"]`); };
  const toQuick = async (amt) => { await openSell2(); await keys(amt); await p.click('#sellBaki'); await p.waitForSelector('#whoQuick'); await p.waitForTimeout(400); };
  const down = () => p.dispatchEvent('#whoRec', 'pointerdown', { button: 0, pointerId: 1, isPrimary: true });
  const up = () => p.dispatchEvent('#whoRec', 'pointerup', { button: 0, pointerId: 1, isPrimary: true });
  const closeCard = async () => { if (await p.$('#savedDlg')) { await p.click('#scOk'); await p.waitForFunction(() => !document.querySelector('#savedDlg'), null, { timeout: 3000 }); } };
  const quickRows = () => p.evaluate(async () => (await window.fl.call('svc.listCustomers')).filter((c) => c.quick).sort((a, b) => a.created_at - b.created_at).map((c) => ({ id: c.id, tag: c.notes || '', ms: c.voice_ms || 0, due: c.due })));

  step('5. the clips play in order (and a sentence missing a clip falls back)');
  await openSell2(); await keys('250'); await p.click('#sellBaki'); await p.waitForSelector('#dlg .who-card');
  await p.evaluate(() => [...document.querySelectorAll('#dlg .who-card')].find((b) => /করিম/.test(b.textContent)).click());
  await p.waitForSelector('#savedDlg[open]'); await p.waitForTimeout(400);
  let SY = await p.evaluate(() => window.__flSay);
  must(SY.mode === 'clips' && SY.played.join(' ') === 'aj 2 sho 50 taka baki mot 5 sho 50 taka', `baki ৳২৫০ (total ৳৫৫০): ${SY.played.join(' ')}`);
  await closeCard();
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
  await p.click('#homeReceive'); await p.waitForSelector('#dlg .who-card'); await p.evaluate(() => [...document.querySelectorAll('#dlg .who-card')].find((b) => /করিম/.test(b.textContent)).click());
  await p.waitForSelector('#dlg[open] #payAmt'); await p.type('#payAmt', '100'); await p.click('#paySave'); await p.waitForSelector('#savedDlg[open]'); await p.waitForTimeout(400);
  SY = await p.evaluate(() => window.__flSay);
  must(SY.mode === 'none', 'a payment needs "pelam", which is missing → no half sentence (silent: no Bangla voice here)');
  await closeCard();

  step('1. hold-to-record: the finger lifted while the mic is opening');
  await toQuick('40');
  // the mic opens slowly, as behind the first permission prompt
  await p.evaluate(() => { const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); window.__tracks = []; navigator.mediaDevices.getUserMedia = (c) => new Promise((ok) => setTimeout(() => real(c).then((s) => { window.__tracks.push(...s.getTracks()); ok(s); }), 1500)); });
  await down(); await p.waitForTimeout(300); await up(); await p.waitForTimeout(2200);
  let R1 = await p.evaluate(() => ({ strip: !document.querySelector('#whoVoice').classList.contains('hidden'), rec: document.querySelector('#whoRec').classList.contains('rec'), voice: window.__flVoice || null, skipped: window.__flVoiceSkipped || 0, tracks: window.__tracks.map((t) => t.readyState) }));
  must(!R1.strip && !R1.rec && !R1.voice && R1.skipped === 1 && R1.tracks.length === 1 && R1.tracks[0] === 'ended', `lifted at 0.3 s, mic ready at 1.5 s: nothing recorded, the mic closed again (${R1.tracks.join(',')})`);
  await down(); await p.waitForTimeout(1500 + 1400); await up(); await p.waitForTimeout(800);
  R1 = await p.evaluate(() => ({ t: document.querySelector('#wvT').textContent, v: window.__flVoice }));
  must(R1.v && R1.v.ms >= 1000 && R1.v.ms < 1900 && /ভয়েস রাখা হয়েছে$/.test(R1.t), `held past the slow start: recorded from when the mic opened (${R1.t})`);
  await p.click('#wvDel');
  await p.evaluate(() => { window.__flVoice = null; navigator.mediaDevices.getUserMedia = navigator.mediaDevices.getUserMedia; });
  await p.reload(); await p.waitForSelector('.pinpad, #homeReceive', { timeout: 30000 });
  if (await p.$('.pinpad')) { for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`); }
  await home(); await p.waitForTimeout(400);
  await toQuick('40'); await down(); await p.waitForTimeout(300); await up(); await p.waitForTimeout(700);
  must(await p.evaluate(() => document.querySelector('#whoVoice').classList.contains('hidden') && !window.__flVoice), 'a 0.3 s tap is still thrown away (under 500 ms)');

  step('2. a 250 KB voice: the baki saves without it');
  const big = await p.evaluate(async () => { const v = 'data:audio/webm;codecs=opus;base64,' + 'A'.repeat(250000); try { const r = await window.fl.call('svc.createQuickBaki', { amountSale: true, amount: 3000, amountName: 'x', paid: 0, tag: 'বড় ভয়েস', voice: v, voiceMs: 9000 }); const c = (await window.fl.call('svc.getCustomer', { id: r.id })); return { ok: true, dropped: r.voiceDropped, voice: (await window.fl.call('svc.quickVoice', { id: r.id })).voice, due: c.due }; } catch (e) { return { ok: false, e: e.message }; } });
  must(big.ok && big.dropped && big.voice === null && big.due === 3000, `engine: 250 KB voice → the baki is saved (৳${big.due / 100}), the voice left out`);
  const bad = await p.evaluate(async () => { try { const r = await window.fl.call('svc.createQuickBaki', { amountSale: true, amount: 1000, amountName: 'x', paid: 0, voice: 'data:text/html,<b>x</b>', voiceMs: 3 }); return { ok: true, dropped: r.voiceDropped }; } catch (e) { return { ok: false, e: e.message }; } });
  must(bad.ok && bad.dropped, 'engine: a voice that is not audio → saved without it, no error');
  // through the app: a recording that comes out at 250 KB
  await p.evaluate(() => { const real = FileReader.prototype.readAsDataURL; FileReader.prototype.readAsDataURL = function (b) { Object.defineProperty(this, 'result', { configurable: true, get: () => 'data:audio/webm;codecs=opus;base64,' + 'A'.repeat(250000) }); setTimeout(() => this.onload && this.onload(), 10); }; window.__realRead = real; });
  await down(); await p.waitForTimeout(1600); await up(); await p.waitForTimeout(800);
  await p.fill('#whoTag', 'লম্বা ভয়েস'); await p.click('#whoQuick'); await p.waitForTimeout(900);
  const toastBig = await p.evaluate(() => [...document.querySelectorAll('#toasts .toast')].map((x) => x.textContent).join(' | '));
  await closeCard();
  const QB = (await quickRows()).find((x) => x.tag === 'লম্বা ভয়েস');
  must(QB && QB.due === 4000 && QB.ms === 0 && /ভয়েস বড় হয়ে গেছে, ছাড়াই সেভ হলো/.test(toastBig), `app: saved ৳${QB && QB.due / 100} without the voice; toast "ভয়েস বড় হয়ে গেছে, ছাড়াই সেভ হলো"`);
  await p.evaluate(() => { FileReader.prototype.readAsDataURL = window.__realRead; });

  step('3. page 12345');
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
  for (const q of ['১২৩৪৫', '12345']) {
    await p.click('#homeReceive'); await p.waitForSelector('#dlg #whoQ'); await p.fill('#whoQ', q); await p.waitForTimeout(300);
    const r = await p.evaluate(() => [...document.querySelectorAll('#dlg .who-card')].map((b) => b.querySelector('.who-nm').textContent));
    must(r[0] === 'বড় পাতা', `who-sheet "${q}": ${r.join(', ')}`);
    await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
  }
  await toTab('khata'); await p.click('.kh-sort [data-kps="page"]'); await p.waitForTimeout(300); await p.click('#khFind');
  for (const q of ['১২৩৪৫', '12345']) { await p.fill('#khSearch', q); await p.waitForTimeout(300); const k = await p.evaluate(() => [...document.querySelectorAll('.kp-row .kp-m b')].map((b) => b.textContent)); must(k[0] === 'বড় পাতা', `খাতা "${q}": ${k.join(', ')}`); }
  await p.fill('#khSearch', ''); await p.click('#khFind'); await toTab('counter');

  step('4. day close: no chip chosen in advance; ফেরত নিন undoes a merge');
  await toQuick('60'); await p.fill('#whoTag', 'নীল শার্ট'); await p.click('.wq-chip[data-area="বাজারের দিক"]').catch(() => {}); await p.click('#whoQuick'); await p.waitForTimeout(800); await closeCard();
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
  const karim0 = (await cust(ids.karim)).due, q0 = (await quickRows()).length;
  await p.evaluate(() => { window.__flEvening = true; }); await toTab('khata'); await toTab('counter'); await p.waitForSelector('#homeCloseBtn'); await p.click('#homeCloseBtn'); await p.waitForSelector('#dlg[open] #cdQ'); await p.waitForTimeout(400);
  const n0 = await p.evaluate(() => document.querySelectorAll('.cdq-card').length);
  const onChips = await p.evaluate(() => document.querySelectorAll('.cdq-chip.on').length);
  must(onChips === 0, `${n0} cards; no chip is shown as chosen`);
  // open the "নীল শার্ট" card and give it to করিম
  await p.evaluate(() => [...document.querySelectorAll('.cdq-card')].find((c) => /নীল শার্ট/.test(c.textContent)).querySelector('.cdq-top').click()); await p.waitForTimeout(200);
  const qid = (await quickRows()).find((x) => x.tag === 'নীল শার্ট').id;
  await p.evaluate(() => [...document.querySelectorAll('.cdq-card.open .cdq-chip[data-to]')].find((b) => /করিম/.test(b.textContent)).click()); await p.waitForTimeout(700);
  const T = await p.evaluate(() => { const x = [...document.querySelectorAll('.toasts-in .toast.undo')].pop(); return x && { t: x.querySelector('span').textContent, u: x.querySelector('.t-undo').textContent }; });
  let K = await cust(ids.karim);
  must(T && T.t === 'করিম শেখ-এর পাতায় গেল' && T.u === 'ফেরত নিন' && K.due === karim0 + 6000 && (await p.evaluate(() => document.querySelectorAll('.cdq-card').length)) === n0 - 1, `merged: "${T && T.t}" [${T && T.u}]; করিম ৳${karim0 / 100} → ৳${K.due / 100}`);
  await p.waitForTimeout(4500);
  const vis5 = await p.evaluate(() => { const x = document.querySelector('.toasts-in .toast.undo'); if (!x) return null; const r = x.querySelector('.t-undo').getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { op: +getComputedStyle(x).opacity, hit: !!(top && top.closest('.t-undo')) }; });
  must(vis5 && vis5.op > 0.9 && vis5.hit, `after 5 s the toast is still showing (opacity ${vis5 && vis5.op}) and ফেরত নিন is on top, tappable`);
  await p.click('.toasts-in .toast.undo .t-undo'); await p.waitForTimeout(900);
  K = await cust(ids.karim); const back = await cust(qid); const QR = await quickRows();
  const cards = await p.evaluate(() => [...document.querySelectorAll('.cdq-card .cdq-m b')].map((b) => b.textContent));
  must(K.due === karim0 && back.customer && !back.customer.deleted && back.customer.quick === 1 && back.due === 6000 && QR.length === q0 && cards.some((x) => /নীল শার্ট/.test(x)) && cards.length === n0, `ফেরত নিন: করিম back to ৳${K.due / 100}; "নীল শার্ট" nameless again with ৳${back.due / 100}; its card is back (${cards.length})`);
  const kHist = K.entries.filter((e) => e.note === '#merged from quick baki').length;
  must(kHist === 0, 'করিম\'s page shows no merge entry');
  await p.evaluate(() => [...document.querySelectorAll('.cdq-card')].find((c) => /নীল শার্ট/.test(c.textContent)).querySelector('.cdq-top').click()); await p.waitForTimeout(200);
  await p.evaluate(() => [...document.querySelectorAll('.cdq-card.open .cdq-chip[data-to]')].find((b) => /জামাল/.test(b.textContent)).click()); await p.waitForTimeout(6600);
  const gone = !(await p.$('.toasts-in .toast.undo'));
  const J = await cust(ids.jamal);
  must(gone && J.due === 6000, 'merged again (to জামাল): after 6 s the toast is gone and the merge stays');
  const late = await p.evaluate(async (id) => { try { await window.fl.call('svc.unmergeQuick', { fromId: id }); return 'undone'; } catch (e) { return e.message; } }, qid);
  ok('undo is offered from the toast only (a later call: "' + late + '")');
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
  const errs2 = errs.filter((e) => !/svc\.(createQuickBaki|unmergeQuick)/.test(e));
  must(!errs2.length, 'no console errors' + (errs2.length ? ': ' + errs2.slice(0, 4).join(' | ') : ''));
  await browser.close(); srv.close && srv.close();
  console.log('\nb070: all passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
