#!/usr/bin/env node
/*
 * b067 — Phase 1: the receive-payment sheet. At 360×800, Bangla, no camera, no Bangla voice:
 *  - the amount starts EMPTY (52px, 22px bold, navy border) and focused; quick buttons পুরো ৳১,২০০ · ৫০০ · ২০০ · ১০০
 *    (any above the due hidden); "বাকি থাকবে ৳…" follows every keystroke; over the due → "দোকান ফেরত দেবে"
 *  - "বাকিটা কবে দেবেন?" only for a part payment; a date chip shows its date and saves a promise for what is left;
 *    বলেননি leaves the promise alone; paying it all clears the promise
 *  - মাধ্যম: ক্যাশ · বিকাশ · আরও ▾ (the rest on আরও); "+ নোট" and "+ রসিদ প্রিন্ট" links
 *  - footer: বাতিল 96px + amber "৳{amount} আদায় সেভ করুন", live, disabled while empty; night + English look; no console errors
 *   node test/b067.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-67-'));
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
  // customers: Rahima owes ৳১,২০০ (with an old promise), Jamal owes ৳৩০০, Kona owes ৳৮০
  const ids = await p.evaluate(async () => {
    const mk = async (name, phone, due) => { const id = (await window.fl.call('svc.createCustomer', { name, phone })).id; await window.fl.call('svc.createSale', { customerId: id, items: [{ name: 'চাল', qty: 1, price: due }], paid: 0 }); return id; };
    const r = { rahima: await mk('রহিমা বেগম', '01711000001', 120000), jamal: await mk('জামাল উদ্দিন', '01711000002', 30000), kona: await mk('কনা', '01711000003', 8000) };
    await window.fl.call('svc.setPromise', { id: r.rahima, at: Date.now() + 3 * 86400000, amount: 120000, note: '' });
    return r;
  });
  await p.reload(); await p.waitForSelector('.pinpad, #homeReceive', { timeout: 30000 });
  if (await p.$('.pinpad')) { for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`); }
  await home(); await p.waitForTimeout(400);
  const cust = (id) => p.evaluate(async (i) => (await window.fl.call('svc.getCustomer', { id: i })), id);
  const openPay = async (name) => {
    await p.click('#homeReceive'); await p.waitForSelector('#dlg[open] .who-card');
    await p.evaluate((n) => [...document.querySelectorAll('#dlg .who-card')].find((b) => b.textContent.includes(n)).click(), name);
    await p.waitForSelector('#dlg[open] #payAmt'); await p.waitForTimeout(250);
  };
  const look = () => p.evaluate(() => {
    const f = document.querySelector('#dlg form'), q = (s) => f.querySelector(s), vis = (e) => !!(e && e.getClientRects().length && !e.closest('.hidden'));
    const amt = q('#payAmt'), cs = getComputedStyle(amt), save = q('#paySave'), cancel = q('.pf-cancel');
    return {
      title: q('h2').textContent, due: q('.sumrow b').textContent, lab: q('.p2-lab').textContent,
      amt: { v: amt.value, h: Math.round(amt.getBoundingClientRect().height), fs: cs.fontSize, fw: cs.fontWeight, bw: cs.borderTopWidth, bc: cs.borderTopColor, focus: document.activeElement === amt, im: amt.inputMode },
      quick: [...f.querySelectorAll('.p2-quick button')].map((b) => ({ cut: b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1, t: b.textContent, h: Math.round(b.getBoundingClientRect().height), w: Math.round(b.getBoundingClientRect().width), on: b.classList.contains('on') })),
      left: vis(q('#payLeft')) ? { l: q('#payLeftL').textContent, v: q('#payLeftV').textContent, fs: getComputedStyle(q('#payLeftV')).fontSize, c: getComputedStyle(q('#payLeftV')).color, bg: getComputedStyle(q('#payLeft')).backgroundColor, r: getComputedStyle(q('#payLeft')).borderRadius } : null,
      when: vis(q('#payWhen')) ? { h: q('.p2-wl').textContent, chips: [...f.querySelectorAll('.p2-chip')].map((b) => ({ t: b.textContent, on: b.classList.contains('on'), h: Math.round(b.getBoundingClientRect().height), bw: getComputedStyle(b).borderTopWidth, bc: getComputedStyle(b).borderTopColor, bg: getComputedStyle(b).backgroundColor, rad: getComputedStyle(b).borderRadius })) } : null,
      methods: [...f.querySelectorAll('.pay-mp button')].filter(vis).map((b) => (b.classList.contains('on') ? '*' : '') + b.textContent), method: f.method.value, ml: q('.p2-ml').textContent,
      links: [...f.querySelectorAll('.p2-link')].filter(vis).map((b) => b.textContent), note: vis(q('#payNote')),
      save: { t: save.textContent, dis: save.disabled, bg: getComputedStyle(save).backgroundColor, c: getComputedStyle(save).color, h: Math.round(save.getBoundingClientRect().height), sticky: getComputedStyle(save.parentElement).position },
      cancel: { t: cancel.textContent, w: Math.round(cancel.getBoundingClientRect().width) },
      lastBottom: Math.round(q('.p2-links').getBoundingClientRect().bottom), footTop: Math.round(save.parentElement.getBoundingClientRect().top),
    };
  });
  const type = async (v) => { await p.fill('#payAmt', ''); if (v) await p.type('#payAmt', v); await p.waitForTimeout(120); };

  step('the sheet opens with the amount EMPTY');
  await openPay('রহিমা');
  let L = await look();
  must(L.title === 'বাকি আদায় — রহিমা বেগম' && L.due === '৳১,২০০' && L.lab === 'কত দিলেন?', `"${L.title}", বর্তমান বাকি ${L.due}, "${L.lab}"`);
  must(L.amt.v === '' && L.amt.focus && L.amt.im === 'numeric' && L.amt.h === 52 && L.amt.fs === '22px' && +L.amt.fw >= 700 && L.amt.bw === '2px' && L.amt.bc === 'rgb(30, 58, 95)', `amount: empty, focused, numeric keypad, ${L.amt.h}px, ${L.amt.fs} bold, 2px navy border`);
  must(L.quick.map((x) => x.t).join(' · ') === 'পুরো ৳১,২০০ · ৫০০ · ২০০ · ১০০' && L.quick.every((x) => x.h === 44 && !x.cut) && Math.max(...L.quick.map((x) => x.w)) - Math.min(...L.quick.map((x) => x.w)) <= 1, `quick: ${L.quick.map((x) => x.t).join(' · ')} — 44px, equal widths (${L.quick[0].w}px) ` + JSON.stringify(L.quick));
  must(!L.left && !L.when && L.save.dis && L.save.t === '৳০ আদায় সেভ করুন', `nothing typed: no "বাকি থাকবে", no date question, footer "${L.save.t}" disabled`);
  must(L.cancel.t === 'বাতিল' && L.cancel.w === 96 && L.save.bg === 'rgb(245, 165, 36)' && L.save.c === 'rgb(30, 30, 30)' && L.save.sticky === 'sticky', `footer: বাতিল ${L.cancel.w}px + amber save (text #1E1E1E), sticky`);
  must(L.ml === 'মাধ্যম' && L.methods.join(' · ') === '*ক্যাশ · বিকাশ · আরও ▾' && L.method === 'cash', `মাধ্যম: ${L.methods.join(' · ')}`);
  must(L.links.join(' | ') === '+ নোট | + রসিদ প্রিন্ট' && !L.note, 'links: + নোট | + রসিদ প্রিন্ট (note hidden)');
  await p.screenshot({ path: path.join(OUT, 'b67-empty.png') });

  step('every keystroke: what stays owed, and the footer');
  await type('3');
  L = await look(); must(L.left && L.left.l === 'বাকি থাকবে' && L.left.v === '৳১,১৯৭' && L.save.t === '৳৩ আদায় সেভ করুন' && !L.save.dis, `"3" → বাকি থাকবে ${L.left && L.left.v}; "${L.save.t}"`);
  await type('৫০০');
  L = await look();
  must(L.left.v === '৳৭০০' && L.left.fs === '22px' && L.left.c === 'rgb(224, 62, 62)' && L.left.bg === 'rgb(253, 234, 234)' && L.left.r === '12px' && L.save.t === '৳৫০০ আদায় সেভ করুন', `Bangla "৫০০" → ${L.left.v} (22px red on due-bg, 12px radius); "${L.save.t}"`);
  must(L.quick.find((x) => x.t === '৫০০').on, 'the matching quick button shows as chosen');
  must(L.when && L.when.h === 'বাকিটা কবে দেবেন?' && L.when.chips.map((c) => c.t).join(' · ') === '১ সপ্তাহে · ১৫ দিনে · মাস শেষে · বলেননি' && L.when.chips.every((c) => c.h === 40 && !c.on), `part payment: "${L.when && L.when.h}" ${L.when && L.when.chips.map((c) => c.t).join(' · ')} (40px)`);
  await p.click('#payWhen [data-pr="d15"]'); await p.waitForTimeout(450);
  L = await look();
  const want15 = await p.evaluate(() => { const d = new Date(Date.now() + 15 * 86400000); return String(d.getDate()).replace(/\d/g, (x) => '০১২৩৪৫৬৭৮৯'[x]) + ' ' + ['জানু', 'ফেব্রু', 'মার্চ', 'এপ্রি', 'মে', 'জুন', 'জুলা', 'আগ', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'][d.getMonth()]; });
  const c15 = L.when.chips[1];
  must(c15.on && c15.t === '১৫ দিনে · ' + want15 && c15.bw === '2px' && c15.bc === 'rgb(138, 90, 0)' && c15.bg === 'rgb(255, 246, 224)', `"${c15.t}" — warn style (2px #8A5A00 on #FFF6E0)`);
  await p.click('.p2-quick button:nth-child(4)'); L = await look();
  must(L.amt.v === '100' && L.left.v === '৳১,১০০' && L.quick[3].on && L.when.chips[1].on, 'tapping "১০০" fills the box (the chosen date stays)');
  await p.click('.p2-quick button:nth-child(2)');
  await p.click('.p2-more'); L = await look();
  must(L.methods.join(' · ') === '*ক্যাশ · বিকাশ · নগদ (মোবাইল) · রকেট · ব্যাংক', `আরও ▾ shows the rest: ${L.methods.join(' · ')}`);
  await p.click('.pay-mp [data-m="bkash"]');
  await p.click('#payNoteBtn'); L = await look(); must(L.note && (await p.evaluate(() => document.activeElement.name)) === 'note', '+ নোট opens the note (focused)');
  await p.fill('#dlg input[name=note]', 'অর্ধেক মাসে');
  const pr0 = await p.textContent('#payPrintBtn'); await p.click('#payPrintBtn'); const pr1 = await p.textContent('#payPrintBtn'); await p.click('#payPrintBtn');
  must(pr0 === '+ রসিদ প্রিন্ট' && pr1 === '✓ রসিদ প্রিন্ট' && !(await p.evaluate(() => document.querySelector('#dlg input[name=print]').checked)), 'রসিদ প্রিন্ট toggles "+ রসিদ প্রিন্ট" ↔ "✓ রসিদ প্রিন্ট"');
  L = await look(); must(L.lastBottom <= L.footTop, `nothing hides under the footer (${L.footTop - L.lastBottom}px clear)`);
  await p.screenshot({ path: path.join(OUT, 'b67-part.png') });
  await p.click('#paySave'); await p.waitForFunction(() => !document.querySelector('#dlg').open, null, { timeout: 5000 }); await p.waitForTimeout(400);
  let C = await cust(ids.rahima);
  const lastPay = (d) => (d.entries || d.history || []).filter((e) => e.type === 'payment').sort((a, b) => b.created_at - a.created_at)[0];
  const pay1 = lastPay(C);
  const endOf15 = await p.evaluate(() => { const d = new Date(Date.now() + 15 * 86400000); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); });
  must(C.due === 70000 && pay1 && pay1.amount === 50000 && pay1.method === 'bkash' && pay1.note === 'অর্ধেক মাসে', `saved: ৳৫০০ by বিকাশ with the note; due now ${C.due / 100}`);
  must(C.promise && C.promise.amount === 70000 && C.promise.at >= endOf15 && C.promise.at < endOf15 + 86400000, `promise: ৳৭০০ on day +15 (${new Date(C.promise && C.promise.at).toDateString()})`);

  step('বলেননি leaves the promise alone; over the due shows the shop owes; paying it all clears the promise');
  await openPay('রহিমা'); await type('২০০'); await p.click('#payWhen [data-pr="none"]');
  await p.click('#paySave'); await p.waitForFunction(() => !document.querySelector('#dlg').open); await p.waitForTimeout(300);
  C = await cust(ids.rahima); must(C.due === 50000 && C.promise && C.promise.amount === 70000, 'বলেননি: the earlier promise is unchanged');
  await openPay('রহিমা'); await type('600'); L = await look();
  must(L.left && L.left.l === 'দোকান ফেরত দেবে' && L.left.v === '৳১০০' && L.left.c === 'rgb(31, 157, 87)' && !L.when, `৳৬০০ on ৳৫০০ owed: "${L.left && L.left.l} ${L.left && L.left.v}" (green), no date question`);
  await p.click('.p2-quick button:first-child'); L = await look();
  must(L.amt.v === '500' && !L.left && !L.when && L.save.t === '৳৫০০ আদায় সেভ করুন', 'পুরো ৳৫০০ → nothing left, no date question');
  await p.click('#paySave'); await p.waitForFunction(() => !document.querySelector('#dlg').open); await p.waitForTimeout(300);
  C = await cust(ids.rahima); must(C.due === 0 && !C.promise, 'paid in full: due ৳০, the promise is cleared');

  step('quick buttons above the due are hidden');
  await openPay('জামাল'); L = await look();
  must(L.quick.map((x) => x.t).join(' · ') === 'পুরো ৳৩০০ · ২০০ · ১০০' && Math.max(...L.quick.map((x) => x.w)) - Math.min(...L.quick.map((x) => x.w)) <= 1, `৳৩০০ owed: ${L.quick.map((x) => x.t).join(' · ')} (equal widths)`);
  await p.click('#dlg .pf-cancel'); await p.waitForTimeout(400);
  await openPay('কনা'); L = await look();
  must(L.quick.map((x) => x.t).join(' · ') === 'পুরো ৳৮০', `৳৮০ owed: only "${L.quick.map((x) => x.t).join(' · ')}"`);
  await p.click('#dlg .pf-cancel'); await p.waitForTimeout(400);

  step('night and English');
  await p.evaluate(async () => { await window.fl.call('local.set', { theme: 'dark', lang: 'en' }); }); await p.waitForTimeout(800);
  await p.reload(); await p.waitForSelector('.pinpad, #homeReceive', { timeout: 30000 });
  if (await p.$('.pinpad')) { for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`); }
  await home(); await p.waitForTimeout(400);
  await openPay('জামাল'); await type('100'); await p.click('#payWhen [data-pr="week"]'); L = await look();
  must(L.lab === 'How much did they give?' && L.quick[0].t === 'Full ৳300' && L.left.l === 'Remaining baki' && L.when.h === 'When will they pay the rest?' && /^In 1 week · /.test(L.when.chips[0].t) && L.save.t === 'Save ৳100 received' && L.methods.join(' · ') === '*Cash · bKash · More ▾', `English: "${L.lab}", ${L.quick[0].t}, ${L.left.l}, "${L.when.chips[0].t}", "${L.save.t}"`);
  await p.screenshot({ path: path.join(OUT, 'b67-night-en.png') });
  await p.click('#dlg .pf-cancel'); await p.waitForTimeout(300);
  must(!errs.length, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''));
  await browser.close(); srv.close && srv.close();
  console.log('\nb067: all passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
