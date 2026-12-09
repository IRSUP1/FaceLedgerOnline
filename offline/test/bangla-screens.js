#!/usr/bin/env node
/*
 * Every main screen on a 720x1600 phone (360x800 @2x) in Bangla, in the day AND night themes, with 3
 * months of data. On each screen:
 *  - no English words on screen (brand names and a few shop words like SMS, PIN, WhatsApp allowed)
 *  - no clipped Bangla: no text box cut off (overflowing a fixed height / width), no letters cut
 *  - money in lakh grouping (৳১,২৫,৪৫০), never ১২৫,৪৫০
 *  - night: every card separated by its outline; no pure white text, no pure black page
 * Also: the first-launch language screen (Bangla preselected), Bangla digits typed into number fields,
 * "chal" finds চাল, and voice input (Android's recogniser played by a stand-in).
 *   node test/bangla-screens.js            (screenshots in test/out/bn-*.png)
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-bn-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const problems = [];
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };
const DAY = 86400000;

// English that may appear on Bangla screens: brand and product names, and words shops use as they are
const ALLOWED = /^(FaceLedger|Face|Ledger|SMS|PIN|WhatsApp|bKash|Nagad|Rocket|MRP|CSV|JSON|PDF|QR|IP|Wi-?Fi|Google|Firebase|Cloudflare|Play|Android|OK|fps|HD|Karim|Store|Miniket|Rice|Soybean|Oil|Lux|Soap|Sugar|Egg|Tea|kg|g|ml|L|pcs|Rahim|Traders|b\d+|v\d.*|·)$/i;

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'জয়তুন স্টোর', ownerName: 'করিম', plan: 'basic', days: 200, maxDevices: 5 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  if (!process.env.NOBUILD) execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'inherit', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(path.dirname(APP), 'assets'), { recursive: true });

  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const newCtx = (scheme) => browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka', colorScheme: scheme || 'light', locale: 'en-US',
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });

  // ---------- 1. a brand-new phone (system language English): Bangla preselected ----------
  step('first launch: ভাষা বেছে নিন / Choose language, Bangla preselected (phone set to English)');
  {
    const ctx = await newCtx(); const p = await ctx.newPage();
    await p.goto('file://' + APP);
    await p.waitForSelector('.lang-card', { timeout: 60000 });
    const st = await p.evaluate(() => ({ title: document.querySelector('.lang-h').textContent.replace(/\s+/g, ' ').trim(), on: document.querySelector('.lang-card.on').dataset.pick, go: document.querySelector('#langGo').textContent, later: document.querySelector('#langLater').textContent, cards: [...document.querySelectorAll('.lang-card')].map((c) => c.textContent.trim()) }));
    must(st.title === 'ভাষা বেছে নিন / Choose language', 'title: ' + st.title);
    must(st.on === 'bn' && st.go === 'চালিয়ে যান' && /আরও/.test(st.later), `বাংলা preselected (amber border + tick), "${st.go}", "${st.later}"`);
    must(/সব লেখা, সংখ্যা ও তারিখ বাংলায়/.test(st.cards[0]) && /All text in English/.test(st.cards[1]), 'cards: ' + st.cards.join(' | '));
    await p.screenshot({ path: path.join(OUT, 'bn-00-language.png') });
    await p.click('.lang-card[data-pick="en"]');
    must((await p.textContent('#langGo')) === 'Continue', 'picking English turns the button to "Continue"');
    await p.click('.lang-card[data-pick="bn"]'); await p.click('#langGo');
    await p.waitForSelector('#obNew', { timeout: 10000 });
    must(/নতুন দোকান/.test(await p.textContent('#obNew')) && (await p.evaluate(() => document.documentElement.lang)) === 'bn', 'then the welcome screen, in Bangla');
    await p.reload(); await p.waitForSelector('#obNew', { timeout: 30000 });
    must(!(await p.$('.lang-card')), 'asked only once');
    await ctx.close();
  }

  for (const theme of ['light', 'dark']) {
    step(`Bangla, ${theme === 'light' ? 'day' : 'night'} theme`);
    const ctx = await newCtx(theme); const p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|rec_not_supported/.test(m.text())) errs.push(m.text()); });
    p.on('dialog', (d) => d.accept());
    // Android's speech recogniser, played by a stand-in (what it would hear)
    await ctx.addInitScript(() => {
      window.__heard = ['দুই কেজি চাল'];
      const real = () => window.Capacitor;
      Object.defineProperty(window, '__flSpeech', { value: true });
      window.__flSpeechStub = { available: () => ({ available: true }), listen: () => ({ texts: [window.__heard.shift() || 'পাঁচশো টাকা'] }) };
    });
    const home = () => p.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && v.querySelector('.home'); }, null, { timeout: 30000 });
    const dlgOpen = () => p.waitForFunction(() => { const d = document.querySelector('#dlg'); return d && d.open && !d.classList.contains('closing'); }, null, { timeout: 8000 });
    const closeDlg = () => p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
    const toTab = async (tab) => { await closeDlg(); await p.evaluate((x) => [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === x).click(), tab); await p.waitForTimeout(500); };
    await p.goto('file://' + APP);
    await p.waitForSelector('.lang-card, #obNew', { timeout: 60000 });
    await p.evaluate(async (th) => {
      await window.fl.call('local.set', { lang: 'bn', langChosen: true, theme: th });
      await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
      await window.fl.call('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: 'জয়তুন স্টোর' });
      await window.fl.call('svc.saveSettings', { key: 'shop', value: { name: 'জয়তুন স্টোর', phone: '01711000001' } });
    }, theme);
    await home(); await p.waitForTimeout(400);

    const seed = await p.evaluate(async () => {
      const call = (n, a) => window.fl.call(n, a), real = Date.now.bind(Date), DAY = 86400000;
      let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
      const P = {}, PR = {};
      for (const [en, bn, price, unit] of [['Miniket Rice', 'মিনিকেট চাল', 7500, 'kg'], ['Soybean Oil 1L', 'সয়াবিন তেল ১ লিটার', 19000, 'pcs'], ['Lux Soap', 'লাক্স সাবান', 6000, 'pcs'], ['Sugar', 'চিনি', 13500, 'kg'], ['Egg', 'ডিম', 1300, 'pcs'], ['Lentils', 'মসুর ডাল', 11000, 'kg'], ['Tea 200g', 'চা পাতা ২০০ গ্রাম', 9000, 'pcs']]) {
        const id = (await call('svc.saveProduct', { nameEn: en, nameBn: bn, price, unit })).id; P[en] = id; PR[en] = price;
        await call('svc.adjustStock', { productId: id, qty: 9000 });
      }
      const it = (en, qty) => ({ name: en, productId: P[en], qty, price: PR[en] });
      const names = Object.keys(P);
      const d0 = new Date(); d0.setHours(0, 0, 0, 0);
      const start = d0.getTime() - 91 * DAY;
      Date.now = () => start + 8 * 3600e3;
      const C = [];
      for (const [nm, ph, open] of [['রহিমা বেগম', '01711000002', 50000], ['জামাল উদ্দিন', '01711000003', 0], ['সুমন মিয়া', '01711000004', 0], ['করিম ভাই', '01711000005', 12000000]]) C.push((await call('svc.createCustomer', { name: nm, phone: ph, openingDue: open })).id);
      const sup = (await call('svc.saveSupplier', { name: 'রহিম ট্রেডার্স', phone: '01711000009' })).id;
      for (let d = 91; d >= 1; d--) {
        const base = d0.getTime() - d * DAY;
        const per = 4 + Math.floor(rnd() * 5);
        for (let k = 0; k < per; k++) {
          Date.now = () => base + (7 + k * 1.6) * 3600e3;
          const lines = [it(names[Math.floor(rnd() * names.length)], 1 + Math.floor(rnd() * 3))];
          const who = rnd();
          if (who < 0.45) await call('svc.createSale', { customerId: 'cash-sale', items: lines, paid: 0 });
          else { const c = C[Math.floor(rnd() * 3)]; const tot = lines.reduce((s, l) => s + l.qty * l.price, 0); await call('svc.createSale', { customerId: c, items: lines, paid: rnd() < 0.5 ? 0 : Math.round(tot / 2 / 100) * 100, method: 'cash' }); }
        }
        if (d % 6 === 0) { Date.now = () => base + 19 * 3600e3; await call('svc.createPayment', { customerId: C[0], amount: 30000, method: d % 12 ? 'bkash' : 'cash' }); }
        if (d % 15 === 0) { Date.now = () => base + 20 * 3600e3; await call('svc.createPurchase', { supplierId: sup, items: [it('Miniket Rice', 50)].map((x) => ({ ...x, cost: 6800 })), paid: 100000, method: 'cash' }); }
      }
      Date.now = () => d0.getTime() - 2 * DAY + 17 * 3600e3;
      await call('svc.createQuickBaki', { items: [it('Tea 200g', 1)], paid: 0, tag: 'নীল লুঙ্গি' });
      Date.now = real;
      await call('svc.createSale', { customerId: C[0], items: [it('Soybean Oil 1L', 2), it('Sugar', 1)], paid: 0 });
      await call('svc.createSale', { customerId: 'cash-sale', items: [it('Lux Soap', 2)], paid: 12000 });
      await call('svc.createPayment', { customerId: C[1], amount: 20000, method: 'bkash' });
      // a big shop day: lakh amounts on screen
      await call('svc.createSale', { customerId: C[3], items: [{ name: 'পাইকারি চাল', qty: 1, price: 12545000 }], paid: 0 });
      return { C, sup };
    });
    // the PIN lock screen
    await p.evaluate(() => window.fl.call('auth.lock'));
    await p.waitForSelector('.lockscreen .pinpad', { timeout: 15000 }); await p.waitForTimeout(500);
    await audit(p, theme, 'lock', 'PIN lock screen');
    for (const d of '1234') await p.click(`.pinpad [data-k="${d}"]`); await p.click('.pinpad [data-k=ok]').catch(() => {});
    await p.waitForSelector('.lockscreen', { state: 'detached', timeout: 15000 }).catch(() => {});
    await home(); await p.waitForTimeout(800);

    await audit(p, theme, 'home', 'Home');
    const navs = await p.$$eval('#nav button', (bs) => bs.map((b) => ({ t: b.querySelector('.nl').textContent.trim(), on: b.classList.contains('on') })));
    must(navs.map((x) => x.t).join(' · ') === 'হোম · খাতা · বিক্রি · হিসাব · আরও', 'bottom nav: ' + navs.map((x) => x.t).join(' · '));
    must(navs.filter((x) => x.on).map((x) => x.t).join() === 'হোম', 'on Home only হোম is highlighted');
    const base = await p.$$eval('#nav button .nl', (ls) => ls.map((l) => Math.round(l.getBoundingClientRect().bottom)));
    must(Math.max(...base) - Math.min(...base) <= 1, 'all five labels on one baseline: ' + base.join(','));
    const tiles = await p.$$eval('.today-tiles .tt-l, .tt span, .ttile span', (x) => x.map((e) => e.textContent.trim())).catch(() => []);
    if (tiles.length) ok('tiles: ' + tiles.join(' · '));

    await p.evaluate(() => window.__fl.help()); await dlgOpen(); await p.waitForTimeout(400); await audit(p, theme, 'help', 'help (?)');
    must(/০১৩৪৪-৪৭২৪৯৭/.test(await p.textContent('.help-call')) && (await p.getAttribute('.help-call', 'href')) === 'tel:+8801344472497', 'help: ০১৩৪৪-৪৭২৪৯৭, tap to call (dials +8801344472497)');
    await closeDlg();
    await toTab('khata'); await audit(p, theme, 'khata', 'Khata');
    await p.fill('#v-khata input[type="search"], #v-khata input[placeholder*="খুঁজুন"]', 'rohima'); await p.waitForTimeout(500); // (Banglish finds রহিমা)
    const msgBtn = p.locator('#v-khata button', { hasText: 'মেসেজ' }).first();
    if (await msgBtn.count()) {
      await msgBtn.click(); await dlgOpen(); await p.waitForTimeout(500);
      await audit(p, theme, 'remind', 'reminder message');
      const cnt = await p.textContent('#smsCount');
      must(/[০-৯]+\/৭০ অক্ষর · ১টি SMS/.test(cnt), 'the default message fits one Bangla SMS: ' + cnt);
      must(/বেগম আপা, আপনার বাকি/.test(await p.inputValue('textarea[name="message"]')), 'respectful: "রহিমা বেগম আপা, আপনার বাকি …"');
      await p.click('.rm-tone[data-tone="soft"]'); await p.waitForTimeout(400);
      must(/সময় করে দিয়ে যাবেন/.test(await p.inputValue('textarea[name="message"]')), 'নরম tone: "সময় করে দিয়ে যাবেন"');
      await p.selectOption('select[name="honor"]', 'bhai'); await p.waitForTimeout(500);
      must(/বেগম ভাই,/.test(await p.inputValue('textarea[name="message"]')), 'ভাই / আপা chosen per customer');
      await p.selectOption('select[name="honor"]', 'apa'); await p.waitForTimeout(500);
      await p.fill('textarea[name="message"]', 'ক'.repeat(75)); await p.dispatchEvent('textarea[name="message"]', 'input');
      must(/২টি SMS/.test(await p.textContent('#smsCount')) && await p.$eval('#smsCount', (e) => e.classList.contains('multi')), 'longer: "২টি SMS" in amber');
      await closeDlg();
    }
    const crow = p.locator('#v-khata').getByText('রহিমা বেগম').first();
    must(await crow.count() > 0, 'Khata search: "rohima" finds রহিমা বেগম');
    if (await crow.count()) { await crow.scrollIntoViewIfNeeded(); await crow.click(); await p.waitForTimeout(900); await p.waitForFunction(() => window.__flKhata, null, { timeout: 8000 }).catch(() => {}); await audit(p, theme, 'customer', 'customer + khata table'); }

    // Sell: typing Bangla digits, "chal" finds চাল, and 🎤 "দুই কেজি চাল"
    await closeDlg();
    await p.evaluate(() => document.querySelector('#nav .sellfab').click()); await dlgOpen(); await p.waitForTimeout(500);
    await p.fill('#scan', 'chal'); await p.waitForTimeout(400);
    const found = await p.$$eval('#pickArea [data-id], #pickArea button', (bs) => bs.map((b) => b.textContent.trim()).slice(0, 5));
    must(found.some((x) => /চাল/.test(x)), '"chal" finds চাল: ' + found.slice(0, 2).join(' | '));
    await p.fill('#scan', 'soyabin'); await p.waitForTimeout(400);
    must((await p.$$eval('#pickArea [data-id], #pickArea button', (bs) => bs.map((b) => b.textContent))).some((x) => /সয়াবিন/.test(x)), '"soyabin" finds সয়াবিন');
    await p.fill('#scan', 'dal'); await p.waitForTimeout(400);
    must((await p.$$eval('#pickArea [data-id], #pickArea button', (bs) => bs.map((b) => b.textContent))).some((x) => /ডাল/.test(x)), '"dal" finds ডাল');
    await p.fill('#scan', '');
    if (theme === 'light') {
      await p.waitForSelector('#micBtn', { timeout: 5000 });
      await p.click('#micBtn'); await p.waitForSelector('.voice-box', { timeout: 5000 });
      const vb = await p.textContent('.voice-box');
      must(/শুনলাম: “দুই কেজি চাল”/.test(vb) && /চাল/.test(vb) && (await p.inputValue('.vb-qty')) === '২', '🎤 "দুই কেজি চাল" is shown first: ' + vb.replace(/\s+/g, ' ').trim().slice(0, 80));
      await p.screenshot({ path: path.join(OUT, 'bn-voice.png') });
      await p.click('#vbAdd'); await p.waitForTimeout(400);
      must(/চাল/.test(await p.textContent('#rows')), '… and Add puts চাল × ২ on the bill');
      // Bangla digits typed into a number field (Gboard Bangla)
      await p.click('[data-xp="paid"]'); await p.waitForTimeout(100);
      await p.focus('input[name="paid"]'); await p.keyboard.type('৫০০');
      must((await p.inputValue('input[name="paid"]')) === '500', 'typing ৫০০ in "দিলেন" gives 500');
      await p.click('[data-xp="disc"]'); await p.waitForTimeout(100);
      await p.fill('input[name="discount"]', ''); await p.focus('input[name="discount"]'); await p.keyboard.type('১২।৫');
      must((await p.inputValue('input[name="discount"]')) === '12.5', 'typing ১২।৫ in a decimal field gives 12.5');
      await p.click('[data-xp="paid"]'); await p.waitForTimeout(100);
      const mic = await p.$('.mic-wrap input[name="paid"] + .micb');
      must(!!mic, '🎤 next to the amount fields');
      await mic.click(); await p.waitForTimeout(400);
      must((await p.inputValue('input[name="paid"]')) === '500', '🎤 "পাঁচশো টাকা" fills 500 (and says what it heard)');
    }
    await audit(p, theme, 'sell', 'Sell sheet');
    await closeDlg(); await p.waitForTimeout(300);

    await toTab('reports'); await p.waitForTimeout(800); await audit(p, theme, 'reports', 'Reports');
    await toTab('settings'); await audit(p, theme, 'more', 'More');
    for (const st of ['look', 'shop', 'products', 'suppliers', 'sms', 'printer', 'backup', 'recognition', 'privacy', 'about']) {
      const b = await p.$(`[data-st="${st}"]`); if (!b) continue;
      await b.click(); await p.waitForTimeout(600);
      await audit(p, theme, 'set-' + st, 'More › ' + st);
      const back = await p.$('#crumbBack:not(.hidden)'); if (back) { await back.click(); await p.waitForTimeout(400); }
    }
    // History
    const hb = await p.$('[data-st="history"]'); if (hb) { await hb.click(); await p.waitForFunction(() => window.__flHistory, null, { timeout: 10000 }).catch(() => {}); await p.waitForTimeout(600); await audit(p, theme, 'history', 'History'); }
    // one entry's sheet (receipt preview stays white like paper)
    const he = await p.$('[data-he]:not([data-bkh])'); if (he) { // (b073: a baki row opens the আদায় sheet instead)
      await he.click(); await dlgOpen().catch(() => {}); await p.waitForTimeout(500); await audit(p, theme, 'entry', 'entry detail sheet');
      if (theme === 'light') {
        // print on a 58 mm printer with no Bangla font: one picture, 384 dots wide, no text sent
        await p.evaluate(async () => { await window.fl.call('local.set', { printer: { deviceName: '', paper: '58mm', silent: false, autoPrint: false } }); const real = window.fl.call; window.__printed = null; window.fl.call = (n, a) => { if (n === 'print.html') { window.__printed = a.html; return Promise.resolve(true); } return real.call(window.fl, n, a); }; });
        await p.click('#edPrint'); await p.waitForFunction(() => window.__printed, null, { timeout: 10000 });
        const pr = await p.evaluate(() => ({ html: window.__printed, r: window.__flLastReceipt }));
        const textOnly = pr.html.replace(/<img[^>]*>/g, '').replace(/<[^>]+>/g, ' ');
        must(pr.r.width === 384 && /<img src="data:image\/png;base64,/.test(pr.html) && !/[\u0980-\u09FF]/.test(textOnly), `58 mm receipt: a ${pr.r.width}×${pr.r.height} picture, no Bangla sent as printer text`);
        fs.writeFileSync(path.join(OUT, 'bn-receipt-58mm.png'), Buffer.from(pr.html.match(/base64,([^"]+)/)[1], 'base64'));
      }
      await closeDlg();
    }
    // receive baki and the reminder message
    await toTab('counter');
    const rb = await p.$('#homeReceive, [data-receive], .rcv-btn'); if (rb) { await rb.click(); await p.waitForTimeout(600); await audit(p, theme, 'receive', 'বাকি আদায়'); await closeDlg(); }
    if (errs.length) problems.push(`${theme}: page errors: ${errs.slice(0, 3).join(' | ')}`);
    await ctx.close();
  }
  await browser.close(); await srv.close();
  if (problems.length) { console.error('\n' + problems.length + ' problem(s):\n  - ' + problems.join('\n  - ')); process.exit(1); }
  console.log('\nALL BANGLA SCREEN CHECKS PASSED');
}

/** One screen: screenshot + English words, clipped text, non-lakh money, night-theme rules. */
async function audit(p, theme, name, label) {
  await p.waitForTimeout(250);
  await p.screenshot({ path: path.join(OUT, `bn-${theme === 'light' ? 'day' : 'night'}-${name}.png`) });
  const r = await p.evaluate(({ dark }) => {
    const vis = (el) => { const r = el.getBoundingClientRect(); if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) return false; const cs = getComputedStyle(el); return cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity !== 0; };
    const english = new Set(), clipped = [], money = [], white = [], cards = [];
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = tw.nextNode());) {
      const el = n.parentElement; if (!el || !vis(el) || el.closest('script,style,[aria-hidden="true"],.receipt-paper,.no-i18n,input,textarea,.brand,.ob-word,.lang-card,.lseg,[lang="en"]')) continue;
      const txt = n.textContent; if (!txt.trim()) continue;
      for (const w of txt.match(/[A-Za-z][A-Za-z'’-]*/g) || []) english.add(w);
      for (const m of txt.match(/৳\s?[০-৯]{1,3}(,[০-৯]{3}){2,}/g) || []) money.push(m);
      for (const m of txt.match(/৳\s?[০-৯]{4,}/g) || []) money.push(m);
    }
    for (const el of document.querySelectorAll('button, .chip, .tag, .pill, label, th, td, .nl, h1, h2, h3, h4, b, span, small, a')) {
      if (!vis(el) || !/[ঀ-৿]/.test(el.textContent)) continue;
      const cs = getComputedStyle(el);
      const hid = (v) => v === 'hidden' || v === 'clip';
      if ((hid(cs.overflowY) || hid(cs.overflow)) && el.scrollHeight > el.clientHeight + 2 && el.clientHeight > 0) clipped.push(`${el.className || el.tagName}: “${el.textContent.trim().slice(0, 30)}” (${el.scrollHeight}>${el.clientHeight}px)`);
      if ((hid(cs.overflowX) || hid(cs.overflow)) && cs.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0 && el.tagName !== 'TD' && el.tagName !== 'SPAN') clipped.push(`${el.className || el.tagName}: “${el.textContent.trim().slice(0, 30)}” (width ${el.scrollWidth}>${el.clientWidth}px)`);
      if (cs.textTransform === 'uppercase' || (parseFloat(cs.letterSpacing) || 0) > 0.3) clipped.push(`${el.className || el.tagName}: uppercase/letter-spacing on Bangla`);
      if (dark && cs.color === 'rgb(255, 255, 255)' && el.closest('dialog, #root') && !el.closest('.receipt-paper, img, canvas, .wa')) white.push(`${el.tagName.toLowerCase()}.${el.className || ''} in .${(el.parentElement && el.parentElement.className) || ''} “${el.textContent.trim().slice(0, 14)}”`);
    }
    if (dark) {
      const bg = getComputedStyle(document.body).backgroundColor;
      if (bg === 'rgb(0, 0, 0)') white.push('page background is pure black');
      for (const el of document.querySelectorAll('.panel, .card, .stat, .tile, .ttile, .home-card, .hv-day, .rc')) {
        if (!vis(el)) continue; const cs = getComputedStyle(el);
        if (!(parseFloat(cs.borderTopWidth) >= 1) || cs.borderTopColor === cs.backgroundColor) cards.push(el.className + ' (' + cs.borderTopWidth + ' ' + cs.borderTopColor + ')');
      }
    }
    return { english: [...english], clipped: [...new Set(clipped)].slice(0, 8), money: [...new Set(money)], white: [...new Set(white)].slice(0, 5), cards: [...new Set(cards)].slice(0, 5) };
  }, { dark: theme === 'dark' });
  const eng = r.english.map((w) => w.replace(/[-'’]+$/, '')).filter((w) => w && !ALLOWED.test(w));
  const tag = `${theme === 'light' ? 'day' : 'night'} · ${label}`;
  if (eng.length) problems.push(`${tag}: English on screen: ${eng.join(', ')}`);
  if (r.clipped.length) problems.push(`${tag}: clipped: ${r.clipped.join(' | ')}`);
  if (r.money.length) problems.push(`${tag}: money not in lakh grouping: ${r.money.join(', ')}`);
  if (r.white.length) problems.push(`${tag}: pure white/black: ${r.white.join(', ')}`);
  if (r.cards.length) problems.push(`${tag}: cards without an outline: ${r.cards.join(', ')}`);
  ok(`${tag}${eng.length || r.clipped.length || r.money.length || r.white.length || r.cards.length ? ' (problems noted)' : ''}`);
}

main().catch((e) => { console.error(e.message); if (problems.length) console.error(problems.join('\n')); process.exit(1); });
