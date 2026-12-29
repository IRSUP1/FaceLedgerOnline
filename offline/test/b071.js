#!/usr/bin/env node
/*
 * b071 — online backup (FaceLedger ক্লাউড) + anonymous usage data, with a stand-in for the Android side
 * (test/cloud-mock.js: the same uploading → ready rules as CloudBackup.java). 360×800, Bangla:
 *  1. the one-time consent card: না → no usage traffic at all (also after a reload: never asked again);
 *     later turned on in আরও → গোপনীয়তা → only allow-listed events with allow-listed values
 *  2. backup screen: অনলাইন ব্যাকআপ + ফোনে ফাইল রাখুন; the shop's login is the account (b077: no Google) → password (≥ 6, twice, the warning,
 *     remember ON) → first backup; face photos left out unless turned on; the newest 2 kept
 *  3. airplane mode mid-upload leaves nothing half-sent; wrong password → ভুল পাসওয়ার্ড;
 *     a tampered chunk → ফাইল নষ্ট; another shop sees none of these backups
 *  4. reinstall (a new browser) → the Home card → online restore → the same khata
 *  5. file export / import with no internet; delete backups / delete account; no console errors
 *   node test/b071.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-71-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };
const PW = 'khata-2026';
const MOCK = path.join(__dirname, 'cloud-mock.js');

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'মায়ের দোয়া স্টোর', ownerName: 'করিম', plan: 'basic', days: 200, maxDevices: 5 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(path.dirname(APP), 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const errs = [];
  const newPhone = async (seed) => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka', acceptDownloads: true,
      userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
    await ctx.addInitScript((sd) => { try { if (sd && !localStorage.getItem('__cloudState')) localStorage.setItem('__cloudSeed', sd); } catch (e) {} }, seed || null);
    await ctx.addInitScript({ path: MOCK });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text()); });
    p.on('dialog', (d) => d.accept());
    await p.goto('file://' + APP);
    await p.waitForSelector('.lang-card', { timeout: 60000 });
    await p.click('.lang-card[data-pick="bn"]'); await p.click('#langGo');
    await p.evaluate(async () => {
      await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
      await window.fl.call('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: '' });
    });
    return { ctx, p };
  };
  // (b078: with a second staff member the lock screen shows staff tiles first: tap the owner's)
  const unlock = async (p) => {
    await p.waitForFunction(() => document.querySelector('.pinpad') || document.querySelector('#homeReceive') || /কাউন্টারে কে আছেন|Who is using the counter/.test(document.body.innerText), null, { timeout: 60000, polling: 250 });
    if (!(await p.$('.pinpad')) && !(await p.$('#homeReceive'))) { await p.getByText('করিম', { exact: true }).first().click(); await p.waitForSelector('.pinpad'); }
    if (await p.$('.pinpad')) for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`);
  };
  const home = (p) => p.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && document.querySelector('#homeReceive'); }, null, { timeout: 30000 });
  const toTab = async (p, x) => { await p.evaluate((tb) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === tb).click(); }, x); await p.waitForTimeout(650); };
  const toBackup = async (p) => { await toTab(p, 'settings'); await p.click('.snav [data-st="backup"]'); await p.waitForSelector('#cloudBox'); await p.waitForTimeout(300); };
  // (b134: the counts are kept by the page itself, no longer handed to Android one by one; the same list, checked the same way)
  const usageSent = (p) => p.evaluate(() => (window.__flUsageLog || []).map((e) => ({ name: e.name, params: e.p })));
  // (b134: a count that outlives the reload after a restore: it waits on the phone, or it was in a request)
  const counted = async (p, event, detail) => (await p.evaluate(([e, d]) => Object.keys((JSON.parse(localStorage.getItem('fl.usage')) || { c: {} }).c).some((k) => k.endsWith(`|${e}|${d}`)), [event, detail]))
    || srv.requests.some((r) => r.path === '/api/v1/usage' && r.body.parts.some((x) => x.rows.some((w) => w.event === event && w.detail === detail)));
  const server = (p) => p.evaluate(() => JSON.parse(JSON.stringify(window.__cloud.srv)));
  const readyOf = (s, uid) => Object.entries((s.users[uid] || { backups: {} }).backups);
  const callErr = (p, name, args) => p.evaluate(async ([n, a]) => { try { await window.fl.call(n, a); return null; } catch (e) { return { code: e.code, message: e.message }; } }, [name, args]);
  const snapshot = (p) => p.evaluate(async () => {
    const d = await window.fl.call('svc.exportData');
    return { customers: d.customers.map((c) => `${c.name}|${c.phone}|${c.due}`).sort(), entries: d.entries.length, products: (d.products || []).map((x) => x.name).sort(), photos: (await window.fl.call('svc.listCustomers', {})).filter((c) => c.has_photo).length };
  });
  const toastText = (p) => p.evaluate(() => [...document.querySelectorAll('.toast, #toast, .toasts > *')].map((x) => x.textContent).join(' | '));
  const dlgText = (p) => p.evaluate(() => { const d = document.querySelector('#dlg[open]'); return d ? d.innerText : ''; });

  // ================================================================================================
  step('1 · the consent card: না → no usage traffic');
  const A = await newPhone();
  const p = A.p;
  await home(p);
  await p.waitForSelector('#usageCard', { timeout: 15000 });
  const card = await p.textContent('#usageCard');
  must(card.includes('অ্যাপ ভালো করতে নাম-পরিচয় ছাড়া ব্যবহারের তথ্য পাঠাবেন? নাম, মোবাইল, টাকার অঙ্ক, ছবি বা মুখের তথ্য কখনো যাবে না।') && /হ্যাঁ/.test(card) && /না/.test(card), 'the card asks in Bangla, with [হ্যাঁ] [না]');
  await p.screenshot({ path: path.join(OUT, 'b071-1-consent.png') });
  await p.click('#ucNo'); await p.waitForTimeout(300);
  const PHOTO = 'data:image/jpeg;base64,' + Buffer.alloc(3000, 7).toString('base64');
  await p.evaluate(async (photo) => {
    const c1 = await window.fl.call('svc.createCustomer', { name: 'রহিমা বেগম', phone: '01710000001', photo, descriptors: [Array.from({ length: 128 }, (_, i) => (i % 7) / 10)], consent: true });
    const c2 = await window.fl.call('svc.createCustomer', { name: 'জামাল', phone: '01710000002' });
    await window.fl.call('svc.createSale', { customerId: c1.id, items: [{ name: 'চাল', qty: 3, price: 7000 }], paid: 1000 });
    await window.fl.call('svc.createSale', { customerId: c2.id, amount: 25000, paid: 0, amountName: 'বিক্রি' });
    await window.fl.call('svc.createPayment', { customerId: c1.id, amount: 5000 });
    await window.fl.call('svc.saveProduct', { name: 'মসুর ডাল', price: 13000 });
    // b078: a product photo and a staff photo too (never online)
    await window.fl.call('svc.saveProduct', { name: 'সয়াবিন তেল ১ লি', price: 19000, photo: photo.replace(/BwcH/g, 'CAgI') });
    await window.fl.call('svc.saveStaff', { name: 'রিনা', role: 'cashier', pin: '5555', photo: photo.replace(/BwcH/g, 'CQkJ') });
    // b079: a nameless baki with a voice note (audio never goes online either)
    await window.fl.call('svc.createQuickBaki', { amount: 4000, amountSale: true, amountName: 'x', paid: 0, tag: 'নীল শার্ট', voice: 'data:audio/webm;base64,' + 'BQUF'.repeat(600), voiceMs: 3000 });
  }, PHOTO);
  let sent = await usageSent(p);
  const consentCalls = await p.evaluate(() => window.__cloud.calls.filter((c) => c.m === 'usageConsent').map((c) => c.o.on));
  must(sent.length === 0 && (await p.evaluate(() => (window.__flUsageLog || []).length)) === 0, 'after না: 2 sales, a payment, 2 customers, a product → 0 usage events sent');
  must(consentCalls.length === 1 && consentCalls[0] === false, 'the app was told once: collection OFF');
  await toTab(p, 'settings'); await toTab(p, 'counter'); await home(p); await p.waitForTimeout(2000);
  must(!(await p.$('#usageCard')) && (await p.evaluate(() => window.fl.call('usage.get'))).asked === true && (await usageSent(p)).length === 0, 'Home again: not asked again, still nothing sent');

  step('1b · turned on in আরও → গোপনীয়তা: only allow-listed events and values');
  await toTab(p, 'settings'); await p.click('.snav [data-st="privacy"]'); await p.waitForSelector('#usageOn');
  const pv = await p.evaluate(() => document.querySelector('#sbody').innerText);
  must(!/drive/i.test(pv) && /অনলাইন ব্যাকআপ/.test(pv) && /ব্যবহারের তথ্য/.test(pv), 'the privacy page explains phone / online backup / usage / deleting in Bangla, no Drive');
  must(!(await p.isChecked('#usageOn')), 'the switch shows OFF');
  await p.click('#usageOn'); await p.waitForTimeout(300);
  await p.evaluate(async () => {
    const c = await window.fl.call('svc.createCustomer', { name: 'সালমা', phone: '01710000003' });
    await window.fl.call('svc.createSale', { customerId: c.id, amount: 12000, paid: 12000, amountName: 'বিক্রি', method: 'cash' });
    await window.fl.call('svc.createPayment', { customerId: (await window.fl.call('svc.listCustomers', {})).find((x) => x.name === 'জামাল').id, amount: 1000 });
    await window.fl.call('usage.event', { name: 'sale_done', params: { mode: 'cash', by: 'amount', amount: 12000, name: 'সালমা' } });
    await window.fl.call('usage.event', { name: 'customer_name', params: { name: 'সালমা' } });
    await window.fl.call('usage.event', { name: 'sale_done', params: { mode: '01710000003', by: 'amount' } });
  });
  sent = await usageSent(p);
  const names = sent.map((x) => x.name);
  const ALLOWED = { app_open: [], sale_done: ['mode', 'by'], baki_collected: ['part'], customer_added: ['has_name', 'has_photo'], product_added: ['via'], camera_on: [], backup_done: ['where'], restore_done: ['where'] };
  must(names.includes('customer_added') && names.includes('sale_done') && names.includes('baki_collected') && !names.includes('customer_name'), `events sent: ${names.join(', ')}`);
  must(sent.every((x) => ALLOWED[x.name] && Object.keys(x.params).every((k) => ALLOWED[x.name].includes(k))), 'every event is on the allow-list, with only its allowed keys (amount / name dropped)');
  must(!JSON.stringify(sent).match(/সালমা|0171|12000/), 'no name, phone or amount in anything sent');
  must(sent.filter((x) => x.name === 'sale_done').every((x) => !x.params.mode || ['cash', 'baki'].includes(x.params.mode)), 'a value off the list (a phone number as mode) is dropped');
  must(JSON.stringify(sent.find((x) => x.name === 'customer_added').params) === '{"has_name":true,"has_photo":false}', 'customer_added{has_name, has_photo} as yes/no only');

  // ================================================================================================
  step('2 · backup screen: অনলাইন ব্যাকআপ + ফোনে ফাইল রাখুন; first use');
  await toBackup(p);
  const bk = await p.evaluate(() => document.querySelector('#sbody').innerText);
  must(/অনলাইন ব্যাকআপ/.test(bk) && /ফোনে ফাইল রাখুন/.test(bk) && !/drive|ড্রাইভ/i.test(bk.replace(/পেনড্রাইভ/g, '')), 'two ways only: অনলাইন ব্যাকআপ (recommended) and ফোনে ফাইল রাখুন; no Drive');
  must(!/Google/.test(bk) && !(await p.$('#clSignIn')) && (await p.$('#clSetPw')), 'no Google sign-in: the FaceLedger login is the account, so it goes straight to the backup password');
  must((await p.textContent('.cl-acc')).includes('01711000001'), 'the account line shows the shop\'s login number');
  await p.screenshot({ path: path.join(OUT, 'b071-2-backup.png') });
  await p.click('#clSetPw');
  await p.waitForSelector('#dlg[open] input[name=pw2]');
  must((await dlgText(p)).includes('এই পাসওয়ার্ড ভুলে গেলে অনলাইন ব্যাকআপ খোলা যাবে না। লিখে রাখুন।'), 'the warning is shown');
  must(await p.isChecked('#dlg[open] input[name=remember]'), '"remember on this phone" is ON by default');
  await p.screenshot({ path: path.join(OUT, 'b071-3-password.png') });
  await p.fill('#dlg[open] input[name=pw]', 'abc'); await p.fill('#dlg[open] input[name=pw2]', 'abc'); await p.press('#dlg[open] input[name=pw2]', 'Enter'); await p.waitForTimeout(300);
  must((await dlgText(p)).includes('অন্তত ৬টি অক্ষর'), 'under 6 characters → refused');
  await p.fill('#dlg[open] input[name=pw]', PW); await p.fill('#dlg[open] input[name=pw2]', PW + 'x'); await p.press('#dlg[open] input[name=pw2]', 'Enter'); await p.waitForTimeout(300);
  must((await dlgText(p)).includes('দুটি পাসওয়ার্ড মেলেনি'), 'two different passwords → refused');
  await p.fill('#dlg[open] input[name=pw2]', PW); await p.press('#dlg[open] input[name=pw2]', 'Enter');
  await p.waitForFunction(() => !document.querySelector('#dlg[open] input[name=pw2]'), null, { timeout: 30000 });
  await p.waitForFunction(() => { const e = document.querySelector('.cl-last'); return e && /শেষ অনলাইন ব্যাকআপ/.test(e.textContent); }, null, { timeout: 30000 });
  const last = await p.textContent('.cl-last');
  must(/শেষ অনলাইন ব্যাকআপ: আজ (ভোর|সকাল|দুপুর|বিকাল|সন্ধ্যা|রাত) [০-৯]+:[০-৯]{2}/.test(last), `status line: "${last.trim()}"`);
  let S1 = await server(p);
  const uidA = await p.evaluate(() => window.__cloud.uid());
  must(/^shop_/.test(uidA) && readyOf(S1, uidA).length === 1, `one backup for this shop (${uidA})`);
  must(await p.evaluate(() => !!window.__cloud.dev.key && !/khata-2026/.test(JSON.stringify(window.__cloud.calls))), 'the key is remembered by the app; the password itself never went to the app/server');
  const [, b1] = readyOf(S1, uidA)[0];
  must(b1.iter >= 600000 && b1.sha256.length === 64 && Object.values(b1.parts).every((x) => Buffer.from(x.data, 'base64').length <= 900000 && Buffer.from(x.iv, 'base64').length === 12), `header: PBKDF2 ${b1.iter} rounds, sha256, ${b1.chunks} chunk(s) ≤ 900 KB, 12-byte IVs`);
  // open it the way a restore would: no face photo inside (the switch is OFF by default)
  const BC = require('../../shared/backup-crypto.js');
  const peek = async (id) => {
    const S = await server(p), b = S.users[uidA].backups[id];
    const parts = Object.keys(b.parts).sort((x, y) => x - y).map((i) => ({ data: BC.unb64(b.parts[i].data), iv: BC.unb64(b.parts[i].iv) }));
    const plain = await BC.openChunks({ parts, sha256: b.sha256, salt: b.salt, iter: b.iter, uid: uidA, backupId: id }, { password: PW });
    const txt = Buffer.from(plain).toString('latin1');
    const SQLm = await require('../node_modules/sql.js')(), db = new SQLm.Database(plain);
    const n = (q) => db.exec(q)[0].values[0][0];
    const out = { bytes: plain.length, head: txt.slice(0, 15), anyImage: (txt.match(/data:image|data:audio|BwcH|CAgI|CQkJ|BQUF/g) || []).length,
      voice: n("SELECT COUNT(*) FROM customers WHERE (voice IS NOT NULL AND voice != '') OR voice_ms IS NOT NULL"),
      photos: { customers: n("SELECT COUNT(*) FROM customers WHERE photo IS NOT NULL AND photo != ''"), products: n("SELECT COUNT(*) FROM products WHERE photo IS NOT NULL AND photo != ''"), staff: n("SELECT COUNT(*) FROM staff WHERE photo IS NOT NULL AND photo != ''") },
      faceCodes: n('SELECT COUNT(*) FROM customers WHERE descriptors IS NOT NULL OR sface IS NOT NULL'), vnotes: n('SELECT COUNT(*) FROM voice_notes'), vaudio: n("SELECT COUNT(*) FROM sqlite_master WHERE name = 'voice_audio'"), products: n('SELECT COUNT(*) FROM products WHERE deleted = 0'), staff: n('SELECT COUNT(*) FROM staff WHERE deleted = 0') };
    db.close();
    return out;
  };
  // what stays on this phone: photos (customer, product, staff), a voice note, face data
  const media = (pg) => pg.evaluate(async () => { const cs = await window.fl.call('svc.listCustomers'); return { c: cs.filter((x) => x.has_photo).length, pr: (await window.fl.call('svc.listProducts', {})).filter((x) => x.pv > 0).length, st: (await window.fl.call('svc.listStaff')).filter((x) => x.photo).length, voice: cs.filter((x) => x.voice_ms > 0).length, faces: cs.filter((x) => x.faces > 0).length }; });
  const local = await media(p);
  must(JSON.stringify(local) === '{"c":1,"pr":1,"st":1,"voice":1,"faces":1}', 'on this phone: a customer, product and staff photo, a voice note and a customer\'s face data');
  const pk = await peek(readyOf(S1, uidA)[0][0]);
  must(pk.head === 'SQLite format 3' && pk.anyImage === 0 && JSON.stringify(pk.photos) === '{"customers":0,"products":0,"staff":0}' && pk.faceCodes === 0 && pk.voice === 0 && pk.products === 3 && pk.staff === 2,
    `the backup opens with the password (${pk.bytes} bytes): no photo in customers / products / staff, no voice note, no face data (no image or audio bytes anywhere); the 3 products and 2 staff are there`);
  must(!(await p.$('#clFaces')) && !/মুখ চেনার তথ্যসহ/.test(await p.textContent('#cloudBox')), 'b079: no switch to send face data (or anything else) online');
  await p.evaluate(() => window.fl.call('cloud.options', { faces: true })); // (an old b071–b078 setting is ignored)
  await p.evaluate(async () => { await window.fl.call('svc.createVoiceNote', { id: 'vn_b083test', ms: 4000 }); await window.fl.call('svc.updateVoiceNote', { id: 'vn_b083test', title: 'মাল অর্ডার', text: 'চাল ২ বস্তা' }); }); // b083
  await p.click('#clNow');
  await p.waitForFunction(() => Object.keys(window.__cloud.srv.users[window.__cloud.uid()].backups).length === 2, null, { timeout: 30000 });
  S1 = await server(p);
  const newest = readyOf(S1, uidA).sort((x, y) => y[1].createdAt - x[1].createdAt)[0][0];
  const pkOn = await peek(newest);
  must(pkOn.anyImage === 0 && JSON.stringify(pkOn.photos) === '{"customers":0,"products":0,"staff":0}' && pkOn.faceCodes === 0 && pkOn.voice === 0, 'even with an old "faces" setting saved: no face data, no voice, no photo');
  must(pkOn.vnotes === 0 && pkOn.vaudio === 0, 'b083: no ভয়েস নোট online — not the notes, not their audio');
  must((await p.textContent('#cloudBox')).includes('ছবি, ভিডিও, ভয়েস আর মুখ চেনার তথ্য অনলাইন ব্যাকআপে যায় না — সেগুলো এই ফোনে আর ফোনের ফাইল ব্যাকআপে থাকে।'), 'the screen says: "ছবি, ভিডিও, ভয়েস আর মুখ চেনার তথ্য অনলাইন ব্যাকআপে যায় না — সেগুলো এই ফোনে আর ফোনের ফাইল ব্যাকআপে থাকে।"');
  await p.evaluate(() => window.fl.call('svc.createCustomer', { name: 'নতুন একজন', phone: '01710000009' }));
  await p.click('#clNow');
  await p.waitForTimeout(2500);
  S1 = await server(p);
  must(readyOf(S1, uidA).length === 2, 'a third backup → the newest 2 backups are kept, the oldest deleted');
  must((await usageSent(p)).some((x) => x.name === 'backup_done' && x.params.where === 'cloud'), 'backup_done{where:cloud} (usage is ON now)');

  step('3 · airplane mode mid-upload, wrong password, tampered chunk, another account');
  const readyBefore = readyOf(S1, uidA).map((x) => x[0]).sort();
  await p.evaluate(() => { window.__cloud.net.dropUpload = true; });
  await p.evaluate(() => window.fl.call('svc.createCustomer', { name: 'আরেকজন', phone: '01710000010' }));
  await p.click('#clNow'); await p.waitForTimeout(2500);
  must(/ইন্টারনেট নেই/.test(await toastText(p)), 'the upload stops: "ইন্টারনেট নেই"');
  S1 = await server(p);
  must(JSON.stringify(readyOf(S1, uidA).map((x) => x[0]).sort()) === JSON.stringify(readyBefore), 'nothing half-sent is kept; the 2 backups are untouched');
  const list = await p.evaluate(() => window.fl.call('cloud.list'));
  must(list.length === 2, 'the restore list shows the 2 backups');
  await p.evaluate(() => { window.__cloud.net.dropUpload = false; });
  // wrong password, through the screens
  await toBackup(p);
  await p.click('#clRestore');
  await p.waitForSelector('#dlg[open] [data-cid]');
  const rows = await p.$$eval('#dlg[open] [data-cid]', (b) => b.map((x) => x.innerText.replace(/\s+/g, ' ')));
  must(rows.length === 2 && rows.every((r) => /[০-৯]/.test(r) && /KB|MB/.test(r)), `the list: ${rows.join(' / ')}`);
  await p.screenshot({ path: path.join(OUT, 'b071-4-list.png') });
  await p.click('#dlg[open] [data-cid]');
  await p.waitForSelector('#dlg[open] input[name=pw]');
  await p.fill('#dlg[open] input[name=pw]', 'wrong-pass'); await p.press('#dlg[open] input[name=pw]', 'Enter');
  await p.waitForFunction(() => /ভুল পাসওয়ার্ড/.test((document.querySelector('#dlg[open]') || {}).innerText || ''), null, { timeout: 30000 });
  ok('wrong password → "ভুল পাসওয়ার্ড" (and nothing on the phone changed)');
  await p.evaluate(() => document.querySelector('#dlg').close());
  // a tampered chunk
  const keepId = list[0].id;
  await p.evaluate((id) => { const b = window.__cloud.srv.users[window.__cloud.uid()].backups[id]; const d = b.parts[0].data; b.__orig = d; b.parts[0].data = (d[40] === 'A' ? 'B' : 'A') + d.slice(1, 40) + (d[40] === 'A' ? 'B' : 'A') + d.slice(41); }, keepId);
  let e = await callErr(p, 'cloud.restore', { id: keepId, password: PW });
  must(e && e.code === 'damaged' && e.message === 'ফাইল নষ্ট', `a changed byte in a chunk → "${e && e.message}"`);
  await p.evaluate((id) => { const b = window.__cloud.srv.users[window.__cloud.uid()].backups[id]; b.parts[0].data = b.__orig; delete b.__orig; }, keepId);
  e = await callErr(p, 'cloud.restore', { id: keepId, password: 'wrong-pass' });
  must(e && e.code === 'bad_password' && e.message === 'ভুল পাসওয়ার্ড', 'wrong password through the engine → bad_password / "ভুল পাসওয়ার্ড"');
  // another shop (the server knows the shop from the device token)
  await p.evaluate(() => { window.__cloud.dev.asUid = 'shop_other'; });
  e = await callErr(p, 'cloud.list', {});
  must(e && e.code === 'none' && e.message === 'কোনো ব্যাকআপ নেই', 'another shop: "কোনো ব্যাকআপ নেই" (sees none of the first shop\'s backups)');
  e = await callErr(p, 'cloud.restore', { id: keepId, password: PW });
  must(e && e.code === 'none', 'and cannot open the first shop\'s backup by its id');
  await p.evaluate(() => { window.__cloud.dev.asUid = ''; });
  e = await callErr(p, 'cloud.list', {}); must(!e, 'back on the first shop: the list is there');
  // logged out of FaceLedger: no backup account either
  const tok = await p.evaluate(() => window.__cloud.dev.acct.token);
  must(tok && !(await p.evaluate(() => JSON.stringify(window.__cloud.calls.filter((c) => c.m === 'cloudStatus').slice(-1)))).includes('khata-2026'), 'the page hands the app its login (token + shop), never the backup password');
  // no internet for the list
  await p.evaluate(() => { window.__cloud.net.online = false; });
  e = await callErr(p, 'cloud.list', {}); must(e && e.message === 'ইন্টারনেট নেই', 'no internet → "ইন্টারনেট নেই"');
  await p.evaluate(() => { window.__cloud.net.online = true; });

  // one clean backup of the current khata for the reinstall
  await p.evaluate(async () => { await window.fl.call('usage.set', { on: false }); await window.fl.call('cloud.backupNow', {}); });
  const before = await snapshot(p);
  const seed = await p.evaluate(() => JSON.stringify({ srv: window.__cloud.srv }));
  must(errs.length === 0, 'no console errors so far' + (errs.length ? ': ' + errs.join(' | ') : ''));

  // ================================================================================================
  step('3b · an online restore on the same phone keeps this phone\'s photos');
  const pre = await snapshot(p);
  await toBackup(p);
  await p.click('#clRestore'); await p.waitForSelector('#dlg[open] [data-cid]');
  await p.click('#dlg[open] [data-cid]'); await p.waitForSelector('#dlg[open] input[name=pw]');
  await p.fill('#dlg[open] input[name=pw]', PW);
  await Promise.all([p.waitForEvent('load', { timeout: 60000 }), p.press('#dlg[open] input[name=pw]', 'Enter')]);
  await unlock(p); await home(p); await p.waitForTimeout(800);
  const kept = await media(p);
  const post = await snapshot(p);
  { const vn = await p.evaluate(() => window.fl.call('svc.getVoiceNote', { id: 'vn_b083test' }).then((n) => n.title).catch((e) => 'ERR ' + e.message));
    must(vn === 'মাল অর্ডার', `b083: this phone's voice notes stay after an online restore ("${vn}")`); }
  must(JSON.stringify(kept) === JSON.stringify(local) && JSON.stringify(post.customers) === JSON.stringify(pre.customers), 'restored from online on the same phone: the khata is the backup\'s; the photos, the voice note and the face data are still here');
  // the phone file backup ("ফোনে ফাইল রাখুন") stays a full copy, photos and all
  const [dlA] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => window.fl.call('backup.export'))]);
  const FILEA = path.join(TMP, 'full.db'); await dlA.saveAs(FILEA);
  { const SQLm = await require('../node_modules/sql.js')(), db = new SQLm.Database(fs.readFileSync(FILEA));
    const n = (q) => db.exec(q)[0].values[0][0];
    const ph = [n("SELECT COUNT(*) FROM customers WHERE photo != ''"), n("SELECT COUNT(*) FROM products WHERE photo != ''"), n("SELECT COUNT(*) FROM staff WHERE photo != ''"), n("SELECT COUNT(*) FROM customers WHERE voice != ''"), n('SELECT COUNT(*) FROM customers WHERE descriptors IS NOT NULL OR sface IS NOT NULL')];
    db.close();
    must(ph.join() === '1,1,1,1,1', `the phone file backup is a full copy: customer, product and staff photos, the voice note and the face data (${ph.join(' / ')})`); }

  // ================================================================================================
  step('4 · reinstall → the Home card → online restore → the same khata');
  const B = await newPhone(seed);
  const q = B.p;
  await home(q);
  await q.waitForSelector('#usageCard', { timeout: 15000 }); await q.click('#ucYes');
  await q.waitForSelector('#htCloud', { timeout: 15000 });
  const tip = await q.textContent('#homeTip');
  must(/আগের ফোনে খাতা ছিল/.test(tip) && (await q.$('#htFile')) && /অনলাইন ব্যাকআপ থেকে/.test(tip), 'a fresh install: "অনলাইন ব্যাকআপ থেকে" next to "ফাইল থেকে…" on Home');
  await q.screenshot({ path: path.join(OUT, 'b071-5-fresh.png') });
  await q.click('#htCloud');
  await q.waitForSelector('#dlg[open] [data-cid]', { timeout: 15000 });
  await q.click('#dlg[open] [data-cid]');
  await q.waitForSelector('#dlg[open] input[name=pw]');
  await q.fill('#dlg[open] input[name=pw]', PW);
  await Promise.all([q.waitForEvent('load', { timeout: 60000 }), q.press('#dlg[open] input[name=pw]', 'Enter')]);
  await unlock(q); await home(q); await q.waitForTimeout(800);
  const after = await snapshot(q);
  must(JSON.stringify(after.customers) === JSON.stringify(before.customers) && after.entries === before.entries && JSON.stringify(after.products) === JSON.stringify(before.products),
    `restored: ${after.customers.length} customers with the same dues, ${after.entries} entries, ${after.products.length} products — the same as before`);
  const fresh = await media(q);
  must(after.photos === 0 && before.photos === 1 && JSON.stringify(fresh) === '{"c":0,"pr":0,"st":0,"voice":0,"faces":0}', 'a fresh install: no photos, no voice note, no face data — they stayed on the old phone (and in its file backup)');
  const st = await q.evaluate(() => window.fl.call('cloud.status'));
  must(st.signedIn && st.hasKey && st.remembered, 'logged in = backup account, and the password remembered on the new phone for the next backups');
  must(!(await q.$('#htCloud')), 'the fresh-install card is gone');
  must((await q.evaluate(() => window.fl.call('usage.get'))).consent === true, 'this phone keeps its own usage answer (হ্যাঁ) through the restore (the backup carries না)');
  must(await counted(q, 'restore_done', 'where=cloud'), 'restore_done{where:cloud}');

  step('5 · file export / import with no internet');
  await B.ctx.setOffline(true); await q.evaluate(() => { window.__cloud.net.online = false; });
  const [dl] = await Promise.all([q.waitForEvent('download'), q.evaluate(() => window.fl.call('backup.export'))]);
  const FILE = path.join(TMP, 'backup.db'); await dl.saveAs(FILE);
  must(fs.readFileSync(FILE).slice(0, 15).toString() === 'SQLite format 3', 'offline: "ফোনে ফাইল রাখুন" saves the backup file');
  must((await usageSent(q)).some((x) => x.name === 'backup_done' && x.params.where === 'file'), 'backup_done{where:file}');
  await q.evaluate(() => window.fl.call('svc.createCustomer', { name: 'ফাইলের পরে', phone: '01710000077' }));
  const [fc] = await Promise.all([q.waitForEvent('filechooser'), q.evaluate(() => { window.fl.call('backup.restore', {}).catch(() => {}); })]);
  await Promise.all([q.waitForEvent('load', { timeout: 60000 }), fc.setFiles(FILE)]);
  await unlock(q); await home(q);
  const fromFile = await snapshot(q);
  must(JSON.stringify(fromFile.customers) === JSON.stringify(after.customers), 'offline: the file comes back (the customer added after it is gone)');
  must(await counted(q, 'restore_done', 'where=file'), 'restore_done{where:file}');
  await B.ctx.setOffline(false); await q.evaluate(() => { window.__cloud.net.online = true; });

  step('5b · delete online backups, delete account');
  await toBackup(q);
  await q.evaluate(() => { document.querySelector('.cl-more').open = true; });
  await q.click('#clDelBackups'); await q.waitForTimeout(1200);
  let S2 = await server(q);
  must(Object.keys(S2.users[uidA].backups).length === 0, '"অনলাইন ব্যাকআপ মুছুন": every backup of this account is gone');
  must((await q.evaluate(() => document.querySelector('#sbody').innerText)).includes('এখনো কোনো অনলাইন ব্যাকআপ নেই'), 'the screen says there is none');
  must(!(await q.$('#clDelAccount')) && !(await q.$('#clSignOut')), 'no separate "delete account" / "sign out" for the backup: it is the shop\'s login');
  await q.evaluate(() => window.fl.call('cloud.backupNow', {}));
  await q.evaluate(() => window.fl.call('cloud.deleteAccount'));
  S2 = await server(q);
  must(Object.keys(S2.users[uidA].backups).length === 0 && !(await q.evaluate(() => window.__cloud.dev.key)), 'deleteAccount (older screens): every backup and the remembered key are gone');
  await q.screenshot({ path: path.join(OUT, 'b071-6-after-delete.png') });
  must(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.join(' | ') : ''));

  await browser.close(); srv.close && srv.close();
  console.log('\nb071: all passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
