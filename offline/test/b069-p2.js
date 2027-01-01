#!/usr/bin/env node
/*
 * b069 Phase 2 — after a baki or a payment, the full-screen card to show the customer, read aloud.
 * 360×800, Bangla, camera off, no Bangla voice on the "phone" (the test build carries tone clips, so the
 * clip player is followed; the real app ships clips only when all 109 are recorded):
 *  - sell sheet বাকি (amount and bill), quick baki, a payment: the right name, amount, old → new due, limit / promise,
 *    sentence, clips in order; ফেরত নিন undoes the baki; 8 s auto-close (not when touched); back closes it
 *  - setting off → the old toast exactly; জোরে বলুন off → silent; no clips → silent, no error; night; no console errors
 *   node test/b069-p2.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-692-'));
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




  await p.waitForSelector('#tour .tour-card', { timeout: 8000 }).catch(() => {}); if (await p.$('#tourSkip')) { await p.click('#tourSkip'); await p.waitForTimeout(300); }
  await p.setViewportSize({ width: 360, height: 800 });


  const ids = await p.evaluate(async () => {
    const mk = async (name, phone, due, lim) => { const id = (await window.fl.call('svc.createCustomer', { name, phone })).id; if (lim) await window.fl.call('svc.updateCustomer', { id, creditLimit: lim }); await window.fl.call('svc.createSale', { customerId: id, items: [{ name: 'চাল', qty: 1, price: due }], paid: 0 }); return id; };
    await window.fl.call('svc.saveProduct', { nameBn: 'মসুর ডাল', nameEn: 'Lentils', price: 13000, unit: 'pcs', loose: false });
    return { rahima: await mk('রহিমা বেগম', '01711000001', 120000, 500000), jamal: await mk('জামাল উদ্দিন', '', 30000) };
  });
  await p.reload(); await p.waitForSelector('.pinpad, #homeReceive', { timeout: 30000 });
  if (await p.$('.pinpad')) { for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`); }
  await home(); await p.waitForTimeout(400);
  const voices = await p.evaluate(() => (window.speechSynthesis ? speechSynthesis.getVoices().filter((v) => /^bn/i.test(v.lang)).length : 0));
  must(voices === 0, 'this "phone" has no Bangla voice installed');
  const cust = (id) => p.evaluate(async (i) => (await window.fl.call('svc.getCustomer', { id: i })), id);
  const openSell2 = async (mode) => {
    await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
    await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open] .sell2'); await p.waitForTimeout(450);
    const amt = await p.evaluate(() => document.querySelector('#dlg form').classList.contains('amt-mode'));
    if ((mode === 'items') === amt) { await p.click(`[data-smode="${mode === 'items' ? 'items' : 'amt'}"]`); await p.waitForTimeout(250); }
  };
  const keys = async (v) => { for (const ch of v) await p.click(`#amtPane [data-ak="${ch}"]`); };
  const pickWho = async (name) => { await p.waitForSelector('#dlg .who-card'); await p.evaluate((n) => [...document.querySelectorAll('#dlg .who-card')].find((b) => b.textContent.includes(n)).click(), name); };
  const card = () => p.evaluate(() => {
    const d = document.querySelector('#savedDlg'); if (!d || !d.open) return null; const q = (s) => d.querySelector(s); const cs = (s) => getComputedStyle(q(s));
    return { kind: d.className, head: q('#scHead').textContent, name: q('.sc-nm b').textContent, mid: q('.sc-mid small').textContent, amt: q('.sc-amt').textContent, amtC: cs('.sc-amt').color, amtFs: cs('.sc-amt').fontSize, sub: (q('.sc-sub') || {}).textContent || '',
      dueL: q('.sc-due span').textContent, old: q('.sc-chg s').textContent, nw: q('.sc-chg b').textContent, nwFs: cs('.sc-chg b').fontSize, warn: (q('.sc-warn') || {}).textContent || '', text: q('.sc-text').textContent,
      btns: [...d.querySelectorAll('.sc-three > *')].map((b) => b.textContent.trim()), wa: (q('#scWa') || {}).href || '', ok: q('#scOk').textContent, okH: Math.round(q('#scOk').getBoundingClientRect().height),
      auto: q('#scAuto').textContent, bg: getComputedStyle(d).backgroundColor, anon: !!q('.sc-av.anon'), full: Math.round(d.getBoundingClientRect().width) === innerWidth && Math.round(d.getBoundingClientRect().height) >= innerHeight - 1, dims: [d.getBoundingClientRect().width, d.getBoundingClientRect().height, innerWidth, innerHeight],
      pill: !q('#scSay').classList.contains('hidden'), pillT: q('#scSay span').textContent, overflow: q('.sc-top').scrollHeight > q('.sc-top').clientHeight + 1 };
  });
  const waitCard = () => p.waitForSelector('#savedDlg[open] .sc-card', { timeout: 8000 });
  const sayLog = () => p.evaluate(() => window.__flSay && { mode: window.__flSay.mode, tokens: (window.__flSay.tokens || []).join(' '), played: (window.__flSay.played || []).join(' ') });
  const closeCard = async () => { await p.click('#scOk'); await p.waitForFunction(() => !document.querySelector('#savedDlg'), null, { timeout: 3000 }); };

  step('sell sheet (টাকা লিখুন) → বাকি → রহিমা: the card, read aloud');
  await openSell2('amount'); await keys('200'); await p.click('#sellBaki'); await pickWho('রহিমা');
  await waitCard(); await p.waitForTimeout(150);
  let C = await card();
  must(C.full && C.bg === 'rgb(30, 58, 95)' && C.head === 'ফোনটা কাস্টমারকে দেখান' && C.name === 'রহিমা বেগম', `full-screen navy card: "${C.head}" — ${C.name} ` + JSON.stringify({ full: C.full, bg: C.bg, dims: C.dims }));
  must(C.mid === 'আজ বাকি নিলেন' && C.amt === '৳২০০' && C.amtC === 'rgb(224, 62, 62)' && C.amtFs === '52px', `"${C.mid}" ${C.amt} (52px red)`);
  must(C.dueL === 'মোট বাকি' && C.old === '৳১,২০০' && C.nw === '৳১,৪০০' && C.nwFs === '24px', `${C.dueL}: ${C.old} → ${C.nw}`);
  must(C.warn === 'বাকির সীমা ৳৫,০০০ · আরও ৳৩,৬০০ দেওয়া যাবে', `limit: "${C.warn}"`);
  must(C.text === '“রহিমা বেগম, আজ ২০০ টাকা বাকি। মোট ১৪০০ টাকা।”', `sentence ${C.text}`);
  must(C.btns.join(' | ') === 'আবার শোনান | ফেরত নিন | WhatsApp' && /^https:\/\/wa\.me\/8801711000001\?text=/.test(C.wa) && decodeURIComponent(C.wa.split('text=')[1]) === 'রহিমা বেগম, আজ ২০০ টাকা বাকি। মোট ১৪০০ টাকা।', `buttons: ${C.btns.join(' | ')}; WhatsApp → wa.me with the same sentence`);
  must(!(await p.evaluate(() => [...document.querySelectorAll('.sc-three > *')].some((b) => b.scrollWidth > b.clientWidth + 1))) && C.ok === 'ঠিক আছে' && C.okH === 56 && C.auto === '৮ সেকেন্ড পর নিজে বন্ধ হবে · SMS যায় না' && !C.overflow, `"ঠিক আছে" 56px; "${C.auto}"; everything fits at 360×800`);
  must(C.pill && C.pillT === 'শোনানো হচ্ছে…', '"শোনানো হচ্ছে…" while it speaks ' + JSON.stringify(await sayLog()));
  let SY = await sayLog();
  must(SY.mode === 'clips' && SY.played === 'aj 2 sho taka baki mot 1 hajar 4 sho taka', `no Bangla voice → the clips: ${SY.played}`);
  await p.screenshot({ path: path.join(OUT, 'b69-baki.png') });
  await p.waitForTimeout(2200); C = await card(); must(C && !C.pill, 'the pill goes when the speaking ends');
  await p.click('#scUndo'); await p.waitForFunction(() => !document.querySelector('#savedDlg'), null, { timeout: 3000 }); await p.waitForTimeout(600);
  let R = await cust(ids.rahima); must(R.due === 120000, `ফেরত নিন undid the baki (due ৳${R.due / 100})`);

  step('the bill (পণ্য বাছুন) → বাকি → জামাল (no phone): no WhatsApp, item note');
  await openSell2('items'); await p.waitForSelector('#dlg .qp'); await p.evaluate(() => [...document.querySelectorAll('#dlg .qp, #dlg .qc')].find((b) => /মসুর/.test(b.textContent)).click()); await p.waitForTimeout(300);
  await p.click('#sellBaki'); await pickWho('জামাল'); await waitCard(); await p.waitForTimeout(150);
  C = await card();
  must(C.name === 'জামাল উদ্দিন' && C.amt === '৳১৩০' && /মসুর ডাল/.test(C.sub) && C.old === '৳৩০০' && C.nw === '৳৪৩০' && !C.warn && C.btns.join(' | ') === 'আবার শোনান | ফেরত নিন', `bill: ${C.amt} "${C.sub}", ${C.old} → ${C.nw}; no limit box; no WhatsApp without a phone`);
  await closeCard();

  step('quick baki (নাম ছাড়া) with a tag: the tag instead of a name');
  await openSell2('amount'); await keys('80'); await p.click('#sellBaki'); await p.waitForSelector('#whoQuick');
  await p.fill('#whoTag', 'লাল জামা'); await p.click('#whoQuick'); await waitCard(); await p.waitForTimeout(150);
  C = await card(); SY = await sayLog();
  must(C.name === 'লাল জামা' && C.anon && C.amt === '৳৮০' && C.old === '৳০' && C.nw === '৳৮০' && C.text === '“লাল জামা, আজ ৮০ টাকা বাকি। মোট ৮০ টাকা।”', `nameless: "${C.name}" (? avatar), ${C.amt}, ${C.old} → ${C.nw}`);
  must(SY.played === 'aj 80 taka baki mot 80 taka', `said: ${SY.played}`);
  await closeCard();

  step('a payment: green amount, method, promise, print');
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
  await p.click('#homeReceive'); await pickWho('রহিমা'); await p.waitForSelector('#dlg[open] #payAmt');
  await p.type('#payAmt', '500'); await p.click('#payWhen [data-pr="d15"]'); await p.click('.pay-mp [data-m="bkash"]'); await p.click('#paySave');
  await waitCard(); await p.waitForTimeout(150);
  C = await card(); SY = await sayLog();
  const prDay = await p.evaluate(() => { const d = new Date(Date.now() + 15 * 86400000); return new Intl.DateTimeFormat('bn-BD', { day: 'numeric', month: 'long' }).format(d); });
  must(C.mid === 'আজ দিলেন' && C.amt === '৳৫০০' && C.amtC === 'rgb(31, 157, 87)' && C.sub === 'বিকাশ' && C.dueL === 'বাকি থাকল' && C.old === '৳১,২০০' && C.nw === '৳৭০০', `"${C.mid}" ${C.amt} (green) by ${C.sub}; ${C.dueL}: ${C.old} → ${C.nw}`);
  must(/^দেবেন বলেছেন: /.test(C.warn) && C.warn.includes(prDay.split(' ')[0]), `promise: "${C.warn}"`);
  must(C.text === '“৫০০ টাকা পেলাম। বাকি থাকল ৭০০ টাকা।”' && SY.played === '5 sho taka pelam baki thaklo 7 sho taka', `sentence ${C.text}; clips ${SY.played}`);
  must(C.btns.join(' | ') === 'আবার শোনান | রসিদ প্রিন্ট | WhatsApp', `buttons: ${C.btns.join(' | ')}`);
  await p.screenshot({ path: path.join(OUT, 'b69-pay.png') });
  await p.evaluate(() => { window.__flSay = null; }); await p.click('#scAgain'); await p.waitForTimeout(300); SY = await sayLog();
  must(SY && SY.mode === 'clips', 'আবার শোনান says it again');
  await p.click('#scPrint'); await p.waitForTimeout(500);
  must(!!(await card()), 'রসিদ প্রিন্ট starts a receipt and leaves the card up');
  await closeCard();

  step('8 seconds: closes by itself; touched → stays; back closes');
  await openSell2('amount'); await keys('10'); await p.click('#sellBaki'); await pickWho('জামাল'); await waitCard();
  const t0 = Date.now(); await p.waitForFunction(() => !document.querySelector('#savedDlg'), null, { timeout: 12000 });
  const secs = (Date.now() - t0) / 1000; must(secs > 6.5 && secs < 9.5, `untouched: closed after ${secs.toFixed(1)} s`);
  await keys('10'); await p.click('#sellBaki'); await pickWho('জামাল'); await waitCard();
  await p.mouse.click(180, 300); await p.waitForTimeout(9000);
  C = await card(); must(C && (await p.evaluate(() => document.querySelector('#scAuto').classList.contains('off'))), 'touched: still open after 9 s (the 8-second line goes)');
  await p.evaluate(() => history.back()); await p.waitForTimeout(500);
  must(!(await card()) && await p.evaluate(() => document.querySelector('#dlg').open), 'Android back closes the card (the sell sheet stays)');

  step('setting off → today\'s toast exactly; জোরে বলুন off → silent');
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
  await toTab('settings'); await p.click('[data-st="cameras"]'); await p.waitForSelector('#recForm input[name=confirmSave]');
  const lab = await p.evaluate(() => ['confirmSave', 'speakOut', 'sound', 'greet'].map((n) => { const i = document.querySelector(`#recForm input[name=${n}]`); return [i.checked, i.closest('label').textContent.trim()]; }));
  must(lab[0][0] && lab[0][1] === 'সেভের পর কাস্টমারকে দেখান' && lab[1][0] && lab[1][1] === 'জোরে বলুন', `settings beside the greeting ones: "${lab[0][1]}" ✓, "${lab[1][1]}" ✓ (both on)`);
  await p.click('#recForm input[name=speakOut]'); await p.click('#recForm button.primary'); await p.waitForTimeout(600);
  await toTab('counter');
  await p.evaluate(() => { window.__flSay = null; });
  await openSell2('amount'); await keys('20'); await p.click('#sellBaki'); await pickWho('জামাল'); await waitCard(); await p.waitForTimeout(400);
  C = await card(); must(!(await sayLog()) && !C.pill, 'জোরে বলুন off: the card, but nothing said');
  await closeCard();
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
  await toTab('settings'); await p.click('[data-st="cameras"]'); await p.waitForSelector('#recForm input[name=confirmSave]');
  await p.click('#recForm input[name=confirmSave]'); await p.click('#recForm button.primary'); await p.waitForTimeout(600);
  await toTab('counter');
  await openSell2('amount'); await keys('30'); await p.click('#sellBaki'); await pickWho('জামাল'); await p.waitForTimeout(400);
  // (b120: a sale's toast is now the ✓ moment card — with ফেরত নিন)
  const T = await p.evaluate(() => { const x = document.querySelector('.feel-ov.sale'); return { card: !!document.querySelector('#savedDlg'), text: x && x.querySelector('.feel-amt').textContent, line: x && x.querySelector('.feel-line').textContent, undo: x && x.querySelector('.feel-undo').textContent }; });
  must(!T.card && T.text === '৳৩০ বিক্রি হলো' && /বাকি/.test(T.line || '') && T.undo === 'ফেরত নিন', `off: no customer card; the sale moment "${T.text}" · ${T.line} [${T.undo}]`);
  await p.evaluate(async () => { await window.fl.call('local.set', { confirmAfterSave: true, speakAloud: true }); });

  step('a build without clips and no Bangla voice: the card, silent, no error');
  await p.evaluate(() => { window.__voiceKeep = window.FL_ASSETS.voiceBn; window.FL_ASSETS.voiceBn = null; window.__flSay = null; });
  await p.evaluate(async () => { const S = window.__fl.S; S.app.local.confirmAfterSave = true; S.app.local.speakAloud = true; });
  await keys('40'); await p.click('#sellBaki'); await pickWho('জামাল'); await waitCard(); await p.waitForTimeout(400);
  SY = await sayLog(); must(SY && SY.mode === 'none' && !(await card()).pill, 'no clips, no voice → silent (mode "none"), the pill gone');
  await closeCard(); await p.evaluate(() => { window.FL_ASSETS.voiceBn = window.__voiceKeep; });

  step('night');
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
  await p.evaluate(async () => { await window.fl.call('local.set', { theme: 'dark' }); }); await p.waitForTimeout(800);
  await p.reload(); await p.waitForSelector('.pinpad, #homeReceive', { timeout: 30000 });
  if (await p.$('.pinpad')) { for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`); }
  await home(); await p.waitForTimeout(400);
  await p.click('#homeReceive'); await pickWho('জামাল'); await p.waitForSelector('#dlg[open] #payAmt'); await p.type('#payAmt', '100'); await p.click('#paySave');
  await waitCard(); await p.waitForTimeout(200); C = await card();
  const NB = await p.evaluate(() => ({ ok: getComputedStyle(document.querySelector('#scOk')).backgroundColor, cut: [...document.querySelectorAll('.sc-three > *')].some((b) => b.scrollWidth > b.clientWidth + 1) }));
  must(C.amt === '৳১০০' && !C.overflow && NB.ok === 'rgb(245, 165, 36)' && !NB.cut, `night: ${C.amt}, fits; "ঠিক আছে" amber; no button text cut`);
  await p.screenshot({ path: path.join(OUT, 'b69-night.png') });
  await closeCard();
  must(!errs.length, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''));
  await browser.close(); srv.close && srv.close();
  console.log('\nb069 phase 2: all passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
