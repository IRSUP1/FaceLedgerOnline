#!/usr/bin/env node
/*
 * End-to-end test of FaceLedger Online: the real page in Chrome (390px wide, like a phone) against a
 * stand-in licence server.
 *
 *  welcome (Bangla first, English, dark) -> log in: invalid number, wrong password, too many tries, no
 *  internet, forgot password, device name -> open a new shop: step 1 (number already used, "Log in ›"),
 *  step 2 (short / mismatched password) -> "Account created" + set a PIN (PIN only) -> the app ->
 *  the same number again is refused (app and a direct call to the server) ->
 *  log out, number + password -> PIN -> app -> plans, customer + sale, network log (no shop data leaves
 *  the page) -> expiry -> change password -> backup -> removed device -> restore on another device ->
 *  sign up switched off -> (as the Android app) fingerprint offer with a sensor / none without, update check.
 *
 *   node test/online.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { startMockServer, DAY } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-online-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (cond, m) => { if (!cond) throw new Error('FAILED: ' + m); ok(m); };
const SUPPORT = 'tel:+8801344472497';

async function main() {
  const srv = await startMockServer();
  const shop = srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'Karim Store', ownerName: 'Karim', plan: 'basic', days: 20, maxDevices: 5 });
  srv.addShop({ phone: '01711000002', password: 'full-12345', name: 'Full Shop', maxDevices: 0 });
  srv.addShop({ phone: '01711000003', password: 'susp-12345', name: 'Suspended Shop' }).suspended = true;

  step('build the page against the stand-in server');
  const cfg = path.join(TMP, 'config.json');
  fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'inherit', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'FaceLedgerOnline.htm');
  fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(path.dirname(APP), 'assets'), { recursive: true });
  must(!/api\.github\.com|script\.google/.test(fs.readFileSync(APP, 'utf8')), 'the page has no GitHub or Google address in it');

  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const profile = async (init) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, acceptDownloads: true });
    if (init) await ctx.addInitScript(init);
    const p = await ctx.newPage();
    const errs = [], net = [];
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|rec_not_supported/.test(m.text())) errs.push(m.text()); });
    p.on('request', (r) => { if (!/^(file|data|blob|about):/.test(r.url())) net.push({ url: r.url(), method: r.method(), body: r.postData() || '' }); });
    p.on('dialog', (d) => d.accept());
    await p.goto('file://' + APP);
    return { ctx, p, errs, net };
  };
  // nothing on the screen may be cut off: no sideways scrolling, every visible part inside the 390px width
  const fits = async (p, label) => {
    const bad = await p.evaluate(() => {
      const w = window.innerWidth, out = [];
      if (document.documentElement.scrollWidth > w + 1) out.push('page is ' + document.documentElement.scrollWidth + 'px wide');
      for (const el of document.querySelectorAll('#root .ob *, #dlg[open] *')) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue;
        if (r.right > w + 1 || r.left < -1) out.push((el.id || el.className || el.tagName) + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
        if (el.children.length === 0 && el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow !== 'visible' && el.tagName !== 'INPUT') out.push('clipped text: ' + (el.textContent || '').slice(0, 30));
      }
      // everything tappable is at least finger-sized (36px tall)
      for (const el of document.querySelectorAll('#root .ob button, #root .ob a, #root .ob input, #dlg[open] button, #dlg[open] a')) {
        const r = el.getBoundingClientRect();
        if (r.width && r.height && r.height < 36) out.push('small tap target ' + Math.round(r.height) + 'px: ' + (el.id || el.textContent.trim().slice(0, 20)));
      }
      return out.slice(0, 5);
    });
    must(bad.length === 0, `${label}: nothing cut off at 390px, tap targets 36px or more${bad.length ? ' — ' + bad.join(' | ') : ''}`);
  };
  const shot = (p, name) => p.screenshot({ path: path.join(OUT, name + '.png') });
  const lang = async (p, l) => { await p.click(`#root .ob-lang [data-lang=${l}]`); await p.waitForFunction((x) => document.documentElement.lang === x, l); await p.waitForTimeout(80); };
  const dark = async (p, on) => { await p.evaluate((v) => { if (v) document.documentElement.dataset.theme = 'dark'; else delete document.documentElement.dataset.theme; }, on); await p.waitForTimeout(450); }; // colours fade
  const pinIn = async (p) => { await p.waitForSelector('.pinpad', { timeout: 15000 }); for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`); await p.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && v.querySelector('.home'); }, null, { timeout: 60000 }); };

  let A = await profile();
  let p = A.p;
  const syncNow = async () => p.evaluate(() => window.fl.call('sync.now'));
  const state = () => p.evaluate(() => window.fl.call('app.state'));
  const text = (sel) => p.textContent(sel);

  step('welcome screen');
  await p.waitForSelector('#obNew, .lang-card', { timeout: 60000 }); if (await p.$('.lang-card')) { await p.click('#langGo'); await p.waitForSelector('#obNew', { timeout: 20000 }); } // (a new phone: the language screen first)
  must((await text('.ob-h1')) === 'দোকানের বাকির হিসাব, এখন ফোনেই', 'opens in Bangla with the headline');
  must((await text('#obNew b')) === 'নতুন দোকান খুলুন' && (await text('#obNew small')) === 'শুধু মোবাইল নম্বর লাগবে', 'primary card: নতুন দোকান খুলুন / শুধু মোবাইল নম্বর লাগবে');
  must((await text('#obLogin b')) === 'লগ ইন করুন' && (await text('#obLogin small')) === 'আগে থেকে অ্যাকাউন্ট আছে', 'second card: লগ ইন করুন / আগে থেকে অ্যাকাউন্ট আছে');
  must((await text('.ob-helprow')).trim() === 'সাহায্য দরকার? কল করুন ০১৩৪৪-৪৭২৪৯৭' && (await p.getAttribute('.ob-helprow', 'href')) === 'tel:+8801344472497', 'help row: the number in Bangla digits on screen, dialled as +8801344472497');
  must(await p.getAttribute('.ob-helprow', 'href') === SUPPORT, 'the help row opens the dialer (tel:+8801344472497)');
  must((await p.$$eval('.ob-benefits li', (l) => l.map((x) => x.textContent.trim()).join(' / '))) === 'বাকির হিসাব রাখুন / কাস্টমারকে মুখ দেখে চিনুন / কল বা মেসেজে তাগাদা দিন', 'three benefits');
  must(await p.$eval('.ob-lang [data-lang=bn]', (b) => b.classList.contains('on')), 'language pill shows বাংলা selected');
  must(!/email|ইমেইল/i.test(await text('#root')), 'no email wording');
  await fits(p, 'welcome (Bangla)'); await shot(p, 'online-01-welcome-bn');
  await dark(p, true); await fits(p, 'welcome (Bangla, dark)'); await shot(p, 'online-02-welcome-bn-dark'); await dark(p, false);
  await lang(p, 'en');
  must((await text('.ob-h1')) === "Your shop's baki khata, now on your phone" && (await text('#obNew b')) === 'Open a new shop' && (await text('#obLogin b')) === 'Log in', 'English: headline and both cards');
  must((await text('.ob-helprow')).trim() === 'Need help? Call 01344-472497', 'English help row');
  const css = await p.evaluate(() => { const g = (s) => getComputedStyle(document.querySelector(s)); return {
    h1: g('.ob-h1').fontSize + ' ' + g('.ob-h1').fontWeight, tile: g('.ob-tile').width + ' ' + g('.ob-tile').backgroundColor, li: g('.ob-benefits li').fontSize,
    card: g('#obNew').borderRadius + ' ' + g('#obNew').padding, icon: g('#obNew .ob-ci').width, title: g('#obNew b').fontSize + ' ' + g('#obNew b').fontWeight, sub: g('#obNew small').fontSize,
    amber: g('#obNew').backgroundColor, sec: g('#obLogin').backgroundColor + ' ' + g('#obLogin').borderTopWidth + ' ' + g('#obLogin').borderTopColor, on: g('.ob-lang .on').backgroundColor + ' ' + g('.ob-lang .on').color }; });
  must(css.h1 === '25px 700' && css.tile === '40px rgb(230, 237, 245)' && css.li === '15.5px', 'headline 25px/700, 40px #E6EDF5 icon tiles, 15.5px benefit text: ' + JSON.stringify([css.h1, css.tile, css.li]));
  must(css.card === '18px 16px' && css.icon === '46px' && css.title === '19px 700' && css.sub === '13.5px', 'choice cards: radius 18, padding 16, 46px icon, 19px bold title, 13.5px sub-line: ' + JSON.stringify([css.card, css.icon, css.title, css.sub]));
  must(css.amber === 'rgb(245, 165, 36)' && /^rgb\(255, 255, 255\) 1(\.5)?px rgb\(30, 58, 95\)$/.test(css.sec) && /#root \.ob-choice\{[^}]*border:1\.5px solid/.test(fs.readFileSync(APP, 'utf8')) && css.on === 'rgb(30, 58, 95) rgb(255, 255, 255)', 'amber primary, white card with 1.5px navy border, navy selected language: ' + JSON.stringify([css.amber, css.sec, css.on]));
  await fits(p, 'welcome (English)'); await shot(p, 'online-03-welcome-en');

  step('log in screen');
  await p.click('#obLogin');
  await p.waitForSelector('#actForm');
  must((await text('.ob-h1')) === 'Log in' && (await text('.ob-sub')) === 'Enter your mobile number and password.', 'title and sub-line');
  must(await p.getAttribute('#actForm input[name=phone]', 'inputmode') === 'tel' && await p.getAttribute('#actForm input[name=phone]', 'placeholder') === '01XXXXXXXXX', 'mobile number field: tel keyboard, placeholder 01XXXXXXXXX');
  must(!(await p.$('#actForm input[type=email]')) && !(await p.$('#actForm input[name=pc]')), 'no email field, no device-name field');
  await p.fill('#actForm input[name=password]', 'peek');
  must(await p.getAttribute('#actForm input[name=password]', 'type') === 'password', 'the password is hidden');
  await p.click('#actForm [data-eye=password]');
  must(await p.getAttribute('#actForm input[name=password]', 'type') === 'text', 'the eye inside the field shows the password');
  await p.click('#actForm [data-eye=password]');
  must(await p.getAttribute('#actForm input[name=password]', 'type') === 'password', 'and hides it again');
  must((await p.evaluate(() => getComputedStyle(document.querySelector('#obGo')).height)) === '56px', 'amber "Log in" button is 56px tall');
  must(/^Device: Shop phone\s*·\s*Change$/.test((await text('.ob-device')).trim()), 'small line: "Device: Shop phone · Change"');
  await fits(p, 'log in (English)'); await shot(p, 'online-04-login-en');
  const tryLogin = async (phone, password) => {
    await p.fill('#actForm input[name=phone]', phone); await p.fill('#actForm input[name=password]', password);
    await p.click('#obGo');
    await p.waitForFunction(() => !document.querySelector('#actForm') || (!document.querySelector('#obGo').disabled && [...document.querySelectorAll('#actForm .ob-e')].some((e) => e.textContent)), null, { timeout: 15000 });
    if (!(await p.$('#actForm'))) return {};
    return { phone: await text('[data-e=phone]'), password: await text('[data-e=password]'), form: await text('#actErr') };
  };
  step('log in errors, inline');
  let r = await tryLogin('12345', 'x');
  must(r.phone === 'Enter a valid mobile number.' && srv.requests.length === 0, 'invalid number: message under the number field, nothing sent');
  must(await p.$eval('[data-f=phone]', (f) => f.classList.contains('bad')), 'the field is marked red');
  r = await tryLogin('01711000001', 'wrong');
  must(r.password === 'Mobile number or password is not correct.', 'wrong password: "Mobile number or password is not correct." under the field');
  must((await p.evaluate(() => getComputedStyle(document.querySelector('[data-e=password]')).color)) === 'rgb(224, 62, 62)', 'in red');
  await shot(p, 'online-05-login-wrong');
  await lang(p, 'bn');
  must(await p.inputValue('#actForm input[name=phone]') === '01711000001', 'the number typed survives a language change');
  r = await tryLogin('০১৭১১০০০০০১', 'wrong2');
  must(r.password === 'মোবাইল নম্বর বা পাসওয়ার্ড ঠিক নয়।', 'Bangla: মোবাইল নম্বর বা পাসওয়ার্ড ঠিক নয়। (number typed in Bangla digits)');
  r = await tryLogin('12', 'x');
  must(r.phone === 'সঠিক মোবাইল নম্বর দিন।', 'Bangla: সঠিক মোবাইল নম্বর দিন।');
  await fits(p, 'log in (Bangla, with errors)'); await shot(p, 'online-06-login-bn');
  await dark(p, true); await fits(p, 'log in (Bangla, dark)'); await shot(p, 'online-06b-login-bn-dark'); await dark(p, false);
  await lang(p, 'en');
  for (let i = 0; i < 3; i++) await tryLogin('01711000001', 'wrong' + i);
  r = await tryLogin('01711000001', 'start-1234');
  must(r.form === 'Too many wrong tries. Wait 5 minutes and try again.', 'after 5 wrong tries: a clear "too many tries" message, even with the right password');
  shop.failUntil = 0; // 5 minutes later
  r = await tryLogin('01711000003', 'susp-12345');
  must(/suspended/.test(r.form) && /01344-472497/.test(r.form), 'suspended account: message with the support number');
  r = await tryLogin('01711000002', 'full-12345');
  must(/another phone/.test(r.form), 'device limit: a clear message');
  srv.setOffline(true);
  r = await tryLogin('01711000001', 'start-1234');
  must(r.form === 'No internet. Check your connection and try again.', 'no internet: a clear message');
  srv.setOffline(false);
  await p.click('#obForgot');
  await p.waitForSelector('#dlg[open] .ob-call');
  must(/Call us and we will help you set a new password\./.test(await text('#dlg')) && (await text('#dlg .ob-call')).trim() === 'Call 01344-472497', 'Forgot password? sheet with a Call 01344-472497 button');
  must(await p.getAttribute('#dlg .ob-call', 'href') === SUPPORT, 'the button opens the dialer');
  await p.waitForTimeout(450); // the sheet slides in
  const sheetH = await p.evaluate(() => document.querySelector('#dlg').getBoundingClientRect().height);
  must(sheetH < 400, 'it is a small sheet (' + Math.round(sheetH) + 'px tall), not a full page');
  await fits(p, 'forgot password sheet'); await shot(p, 'online-07-forgot');
  await dark(p, true); await shot(p, 'online-07b-forgot-dark'); await dark(p, false);
  await p.click('#dlg [data-close]');
  await p.click('#obDevChange');
  await p.fill('#dlg input[name=dev]', 'Counter phone 2'); await p.click('#dlg button.primary');
  await p.waitForFunction(() => document.querySelector('#obDevName').textContent === 'Counter phone 2');
  ok('"Change" renames the device');
  must((await text('.ob-or')) === 'or' && (await text('#obNew b')) === 'Open a new shop' && (await text('#obNew small')) === 'No account? Start here', 'divider "or" and the "Open a new shop / No account? Start here" card');
  await p.click('#obBack');
  await p.waitForSelector('#obLogin');
  ok('Back returns to the welcome screen');

  step('open a new shop, step 1');
  await p.click('#obNew');
  await p.waitForSelector('#suForm');
  must((await text('.ob-steps small')) === 'Step 1 of 2 · Shop details' && (await p.$$eval('.ob-bar i', (b) => b.map((x) => x.className).join(','))) === 'on,', 'progress bar with 2 parts, "Step 1 of 2 · Shop details"');
  must(await p.getAttribute('#suForm input[name=shop]', 'placeholder') === 'e.g. Rahim Store' && await p.getAttribute('#suForm input[name=owner]', 'placeholder') === 'e.g. Rahim', 'placeholders');
  must(/You will log in with this number later\. Make sure it is correct\./.test(await text('.ob-info')), 'navy info note');
  await p.click('#obNext');
  must((await text('[data-e=shop]')) === 'Enter your shop name.' && (await text('[data-e=owner]')) === 'Enter your name.' && (await text('[data-e=phone]')) === 'Enter a valid mobile number.', 'all three are required');
  await p.fill('#suForm input[name=shop]', 'Rahim Store'); await p.fill('#suForm input[name=owner]', 'Rahim'); await p.fill('#suForm input[name=phone]', '01711000001');
  await p.click('#obNext');
  await p.waitForSelector('#obTaken:not(.hidden)');
  must((await text('#obTaken span')) === 'This number already has an account.' && (await text('#obTakenLogin')) === 'Log in ›', 'number already used: red box with "Log in ›"');
  await p.waitForTimeout(400); // the border colour fades in
  const tb = await p.evaluate(() => { const c = getComputedStyle(document.querySelector('#suForm input[name=phone]')); return c.borderTopWidth + ' ' + c.borderTopColor + ' ' + document.querySelector('[data-f=phone]').className; });
  must(/^2px rgb\(224, 62, 62\)/.test(tb), 'the field gets a 2px red border: ' + tb);
  must(await p.isDisabled('#obNext'), '"Next" is off until the number changes');
  await fits(p, 'step 1 (number used)'); await shot(p, 'online-08-step1-taken');
  await p.click('#obTakenLogin');
  await p.waitForSelector('#actForm');
  must(await p.inputValue('#actForm input[name=phone]') === '01711000001', '"Log in ›" opens the login screen with the number filled in');
  await p.click('#obNew');
  await p.waitForSelector('#suForm');
  must(await p.inputValue('#suForm input[name=shop]') === 'Rahim Store' && await p.isDisabled('#obNext'), 'coming back: what was typed is kept, Next still off');
  await p.fill('#suForm input[name=phone]', '01811-223344');
  must(!(await p.isDisabled('#obNext')) && await p.$eval('#obTaken', (e) => e.classList.contains('hidden')), 'changing the number turns Next back on');
  must((await text('.ob-alt')).replace(/\s+/g, ' ').trim() === 'Already have an account? Log in', 'bottom: "Already have an account? Log in"');
  await lang(p, 'bn');
  must((await text('.ob-steps small')) === 'ধাপ ১ / ২ · দোকানের তথ্য' && (await text('#obNext')) === 'পরের ধাপ' && await p.inputValue('#suForm input[name=phone]') === '01811-223344', 'Bangla step 1; the number stays in English digits');
  await fits(p, 'step 1 (Bangla)'); await shot(p, 'online-09-step1-bn');
  await lang(p, 'en');
  await p.click('#obNext');

  step('open a new shop, step 2');
  await p.waitForSelector('#suForm2');
  must((await text('.ob-steps small')) === 'Step 2 of 2 · Password' && (await text('.ob-h1')) === 'Set a password', 'step 2 of 2');
  must((await text('#obNum')) === '01811-223344' && (await text('.ob-numbox small')) === 'Your login number', 'navy box: "Your login number" 01811-223344');
  must(parseFloat(await p.evaluate(() => getComputedStyle(document.querySelector('#obNum')).fontSize)) >= 24, 'in large bold digits');
  must((await text('.ob-hint')) === 'At least 6 letters or numbers', 'hint');
  await p.click('#obChange');
  await p.waitForSelector('#suForm');
  must(await p.inputValue('#suForm input[name=shop]') === 'Rahim Store' && await p.inputValue('#suForm input[name=owner]') === 'Rahim' && await p.inputValue('#suForm input[name=phone]') === '01811-223344', '"Change" goes back to step 1 with everything kept');
  await p.click('#obNext');
  await p.waitForSelector('#suForm2');
  await p.fill('#suForm2 input[name=password]', 'abc12'); await p.fill('#suForm2 input[name=password2]', 'abc12');
  await p.click('#obCreate');
  must((await text('[data-e=password]')) === 'Use at least 6 letters or numbers.', 'too short: inline');
  await p.fill('#suForm2 input[name=password]', 'abc123'); await p.fill('#suForm2 input[name=password2]', 'abc124');
  await p.click('#obCreate');
  must((await text('[data-e=password2]')) === 'Passwords do not match.', 'do not match: inline');
  await p.click('#suForm2 [data-eye=password2]');
  must(await p.getAttribute('#suForm2 input[name=password2]', 'type') === 'text', 'both fields have an eye');
  must((await text('.ob-helprow')).trim() === 'Forgot your password later? Call 01344-472497' && await p.getAttribute('.ob-helprow', 'href') === SUPPORT, 'bottom help row, opens the dialer');
  await fits(p, 'step 2 (English)'); await shot(p, 'online-10-step2-en');
  await lang(p, 'bn');
  must((await text('#obCreate')) === 'দোকান খুলুন' && (await text('#obNum')) === '০১৮১১-২২৩৩৪৪', 'Bangla step 2: দোকান খুলুন; the number shown in Bangla digits (typed and sent in 0-9)');
  await fits(p, 'step 2 (Bangla)');
  await dark(p, true); await fits(p, 'step 2 (Bangla, dark)'); await shot(p, 'online-11-step2-bn-dark'); await dark(p, false);
  await lang(p, 'en');
  // the keyboard is up: the active field and the main button must both be on the screen
  await p.setViewportSize({ width: 390, height: 420 });
  await p.focus('#suForm2 input[name=password2]');
  await p.waitForTimeout(500);
  const vis = await p.evaluate(() => { const v = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return b.top >= 0 && b.bottom <= window.innerHeight; }; return [v('#suForm2 input[name=password2]'), v('#obCreate')]; });
  must(vis[0] && vis[1], 'with the keyboard up (420px tall): the active field and "Open my shop" are both visible');
  await p.setViewportSize({ width: 390, height: 844 });
  const before = srv.requests.length;
  await p.fill('#suForm2 input[name=password]', 'abc123'); await p.fill('#suForm2 input[name=password2]', 'abc123');
  await p.click('#obCreate');

  step('"Account created" and the PIN');
  await p.waitForSelector('#setupForm', { timeout: 15000 });
  const sreq = srv.requests.slice(before).find((x) => x.path === '/api/v1/signup');
  must(sreq && sreq.body.shopName === 'Rahim Store' && sreq.body.ownerName === 'Rahim' && sreq.body.phone === '+8801811223344' && /^[0-9a-f-]{36}$/.test(sreq.body.installId) && sreq.body.deviceName === 'Counter phone 2',
    'sign-up sent: shop, owner, +8801811223344, device name, install ID');
  must(!('email' in sreq.body), 'no email is sent');
  must(/Account created/.test(await text('#obCreated')) && /Free trial: 14 days/.test(await text('#obCreated')), 'green bar "Account created" (with the free trial days)');
  must((await text('.ob-h1')) === 'Set a PIN to open the app' && /4-digit PIN every time you open the app\. The password is only for logging in\./.test(await text('.ob-sub')), 'title and line');
  must(!(await p.$('#setupForm input[name=shop]')) && !(await p.$('#setupForm input[name=name]')), 'it does NOT ask for the shop name or the owner name again');
  must((await p.$$('#setupForm .ob-boxes i')).length === 8 && await p.getAttribute('#setupForm input[name=pin]', 'inputmode') === 'numeric', 'PIN and "PIN again" as 4 boxes each, numeric keypad');
  must(await p.getAttribute('#setupForm input[name=pin]', 'type') === 'text', 'the PIN box is not a password field (the phone will not offer to save or fill a password there); the digits show as dots');
  await p.fill('#setupForm input[name=pin]', '12');
  must((await p.$$('#setupForm [data-f=pin] .ob-boxes i.full')).length === 2, 'the boxes fill as digits are typed');
  await p.fill('#setupForm input[name=pin]', '1234'); await p.fill('#setupForm input[name=pin2]', '1235');
  await fits(p, 'PIN (English)'); await shot(p, 'online-12-pin-en');
  await p.click('#obSavePin');
  must((await text('[data-e=pin2]')) === 'PINs do not match', 'different PINs are refused');
  await lang(p, 'bn');
  must((await text('.ob-h1')) === 'অ্যাপ খোলার পিন ঠিক করুন' && (await text('#obSavePin')) === 'পিন সেভ করুন' && /অ্যাকাউন্ট খোলা হয়েছে/.test(await text('#obCreated')), 'Bangla PIN screen');
  await p.fill('#setupForm input[name=pin]', '12');
  await fits(p, 'PIN (Bangla)'); await shot(p, 'online-13-pin-bn');
  await dark(p, true); await fits(p, 'PIN (Bangla, dark)'); await shot(p, 'online-13b-pin-bn-dark'); await dark(p, false);
  await lang(p, 'en');
  await p.fill('#setupForm input[name=pin]', '1234'); await p.fill('#setupForm input[name=pin2]', '1234');
  await p.click('#obSavePin');
  await p.waitForSelector('.home', { timeout: 30000 });
  ok('PIN saved: the app opens (this browser has no fingerprint sensor, so no fingerprint screen)');
  const st = await state();
  must(st.me.name === 'Rahim' && st.me.role === 'owner' && st.account.phone === '+8801811223344' && st.account.created === null, 'the owner is Rahim, from sign-up');
  must((await p.evaluate(() => window.fl.call('svc.getSettings'))).shop.name === 'Rahim Store', 'the shop is Rahim Store, from sign-up');
  must(st.licence.state === 'active' && st.licence.daysLeft === 14, 'a 14-day licence, exactly like a login');
  must(!JSON.stringify(st).includes('abc123'), 'the password is not kept');

  step('the same number again is refused');
  const direct = await fetch(srv.url + '/api/v1/signup', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ shopName: 'Copy', ownerName: 'X', phone: '01811223344', password: 'abc123', deviceName: 'curl', appVersion: 'x', installId: 'other' }) });
  must(direct.status === 409 && (await direct.json()).code === 'phone_taken', 'calling the server directly: 409 phone_taken');
  const Z = await profile();
  await Z.p.waitForSelector('#obNew, .lang-card', { timeout: 60000 }); if (await Z.p.$('.lang-card')) { await Z.p.click('#langGo'); await Z.p.waitForSelector('#obNew', { timeout: 20000 }); } // (a new phone: the language screen first)
  await lang(Z.p, 'en');
  await Z.p.click('#obNew');
  await Z.p.fill('#suForm input[name=shop]', 'Copy'); await Z.p.fill('#suForm input[name=owner]', 'X'); await Z.p.fill('#suForm input[name=phone]', '+880 1811-223344');
  await Z.p.click('#obNext');
  await Z.p.waitForSelector('#obTaken:not(.hidden)');
  must((await Z.p.textContent('#obTaken span')) === 'This number already has an account.', 'from the app (typed as +880 1811-223344): "This number already has an account."');

  step('the phone\'s back button goes one step back, not out of the app');
  await Z.p.fill('#suForm input[name=phone]', '01911000099');
  await Z.p.click('#obNext');
  await Z.p.waitForSelector('#suForm2');
  await Z.p.evaluate(() => history.back());
  await Z.p.waitForSelector('#suForm');
  must(await Z.p.inputValue('#suForm input[name=shop]') === 'Copy' && await Z.p.inputValue('#suForm input[name=phone]') === '01911000099', 'step 2 -> back -> step 1, with what was typed');
  await Z.p.evaluate(() => history.back());
  await Z.p.waitForSelector('#obNew, .lang-card', { timeout: 60000 }); if (await Z.p.$('.lang-card')) { await Z.p.click('#langGo'); await Z.p.waitForSelector('#obNew', { timeout: 20000 }); } // (a new phone: the language screen first)
  ok('step 1 -> back -> welcome');
  await Z.p.click('#obLogin'); await Z.p.click('#obForgot');
  await Z.p.waitForSelector('#dlg[open]');
  await Z.p.evaluate(() => history.back());
  await Z.p.waitForFunction(() => !document.querySelector('#dlg').open && !!document.querySelector('#actForm'));
  ok('with the "Forgot password?" sheet open, back closes the sheet and stays on the login screen');
  must(Z.errs.length === 0, 'no page errors: ' + JSON.stringify(Z.errs.slice(0, 3)));
  await Z.ctx.close();

  step('Account section: view the account data');
  await p.click('#nav [data-tab=settings]');
  await p.waitForSelector('[data-st=account]');
  await p.click('[data-st=account]');
  await p.waitForSelector('#acLogout');
  const acctText = () => text('#v-settings');
  let txt = await acctText();
  must(/Rahim Store/.test(txt) && /Rahim/.test(txt) && /01811-223344/.test(txt), 'Account shows shop name, owner and login number');
  must(await p.$eval('#v-settings a[href^="tel:"]', (a) => a.getAttribute('href')) === SUPPORT, 'the support number in the Account section opens the dialer');
  must(/To change it, call/i.test(await text('#v-settings')), 'a note says the login number is changed by calling support');
  await fits(p, 'account section'); await shot(p, 'online-14a-account');

  step('Account section: edit shop name, owner name, address and extra contact');
  await p.click('#acEdit');
  await p.waitForSelector('#dlg[open] input[name=shopName]');
  await p.fill('#dlg input[name=shopName]', 'Rahim Super Store');
  await p.fill('#dlg input[name=ownerName]', 'Rahim Uddin');
  await p.fill('#dlg input[name=extraPhone]', '01511-222333');
  await p.fill('#dlg textarea[name=address]', '12 Market Road, Mirpur');
  await fits(p, 'edit account dialog'); await shot(p, 'online-14b-account-edit');
  await p.click('#dlg button.primary');
  await p.waitForFunction(() => !document.querySelector('#dlg').open, null, { timeout: 10000 });
  await p.waitForFunction(() => /Rahim Super Store/.test(document.querySelector('#v-settings').textContent), null, { timeout: 8000 });
  txt = await acctText();
  must(/Rahim Super Store/.test(txt) && /Rahim Uddin/.test(txt) && /12 Market Road, Mirpur/.test(txt), 'the edited details show in the Account section');
  must(await p.$eval('#v-settings a[href="tel:01511-222333"]', (a) => !!a).catch(() => false), 'the extra contact number is a dialer link');
  const preq = srv.requests.filter((x) => x.path === '/api/v1/profile').find((x) => x.body.shopName);
  must(preq && preq.body.address === '12 Market Road, Mirpur' && preq.body.extraPhone === '01511-222333' && /^Bearer /.test(preq.headers.authorization), 'the four fields were sent to the server with the device token');
  must(srv.shops.get('+8801811223344').address === '12 Market Road, Mirpur', 'the server stored the address');

  step('log out from the Account section, then number + password -> PIN -> app');
  await p.click('#acLogout');
  await p.waitForSelector('#dlg[open]');
  must(/01811-223344/.test(await text('#dlg')), 'the box names the number needed to log in again');
  await p.click('#dlg button.primary');
  await p.waitForSelector('#obLogin', { timeout: 15000 });
  ok('logged out: back at the welcome screen');
  must(srv.devicesOf(srv.shops.get('+8801811223344')).length === 0, 'the server was told (the device slot is free)');
  await p.click('#obLogin');
  must(await p.inputValue('#actForm input[name=phone]') === '01811-223344' && await p.inputValue('#actForm input[name=password]') === '', 'the number is remembered, the password is not');
  await tryLogin('01811223344', 'abc123');
  await pinIn(p);
  ok('number + password -> the existing PIN is asked (no new PIN) -> the app');

  step('one phone, one shop: another shop\'s number is refused on a phone that holds records');
  await p.click('#nav [data-tab=settings]'); await p.click('[data-st=account]'); await p.waitForSelector('#acLogout'); await p.click('#acLogout'); await p.click('#dlg button.primary');
  await p.waitForSelector('#obLogin');
  await p.click('#obLogin');
  const sentBefore = srv.requests.length;
  r = await tryLogin('01711000001', 'start-1234');
  must(/already holds the records of the shop with the number 01811-223344/.test(r.form) && srv.requests.length === sentBefore, 'Karim Store cannot log in on the phone that holds Rahim Store\'s records (nothing is sent)');
  await fits(p, 'log in (other shop message)');
  await p.click('#obNew');
  await p.fill('#suForm input[name=shop]', 'Second'); await p.fill('#suForm input[name=owner]', 'S'); await p.fill('#suForm input[name=phone]', '01911000077');
  await p.click('#obNext');
  await p.waitForFunction(() => document.querySelector('#suErr').textContent);
  must(/01811-223344/.test(await text('#suErr')), 'and a second shop cannot be opened on it either');
  must(A.errs.length === 0, 'no page errors: ' + JSON.stringify(A.errs.slice(0, 3)));
  await A.ctx.close();

  // Karim Store (basic plan) on its own phone, for the plan / expiry checks
  A = await profile(); p = A.p;
  await p.waitForSelector('#obLogin, .lang-card', { timeout: 60000 }); if (await p.$('.lang-card')) { await p.click('#langGo'); await p.waitForSelector('#obLogin', { timeout: 20000 }); } // (a new phone: the language screen first)
  await lang(p, 'en');
  await p.click('#obLogin');
  await tryLogin('+880 1711-000001', 'start-1234');
  await p.waitForSelector('#setupForm', { timeout: 20000 });
  await p.fill('#setupForm input[name=pin]', '1234'); await p.fill('#setupForm input[name=pin2]', '1234'); await p.click('#obSavePin');
  await p.waitForSelector('.home', { timeout: 30000 });
  must(!(await p.$('.topbar #syncPill')), 'the header has no days chip');
  await p.click('#nav [data-tab=settings]'); await p.click('[data-st=account]'); await p.waitForSelector('#sbody .acc-sub');
  must(/Subscription: 20 days left/.test(await p.textContent('#sbody .acc-sub')), 'Account shows the subscription days from the server licence');
  await p.click('#nav [data-tab=counter]'); await p.waitForTimeout(300);

  step('one subscription: every section is there, whatever plan name the server writes');
  await p.click('#nav [data-tab=settings]');
  await p.waitForSelector('[data-st=account]');
  const tabs = () => p.$$eval('[data-st]', (els) => els.map((e) => e.dataset.st));
  let tl = await tabs();
  must(['account', 'about', 'shop', 'products', 'suppliers', 'cameras', 'recognition', 'privacy', 'staff', 'sms', 'printer', 'backup', 'activity'].every((x) => tl.includes(x)), 'Settings has every section, Products and Suppliers included: ' + tl.join(', '));
  await p.click('[data-st=account]'); await p.waitForSelector('#acLogout');
  must(!/Basic|Standard|Pro\b|Plan/.test(await text('#v-settings')) && /Valid until|Subscription/.test(await text('#v-settings')), 'the Account section shows the subscription date and no plan name');
  await shot(p, 'online-14-about');
  must(Object.keys((await state()).licence.features).sort().join() === 'analytics,billing,customers,faces,inventory,multiCam,profit', 'the shop (marked "basic" on the server) has every feature');
  shop.plan = 'pro'; await syncNow();
  shop.plan = 'basic'; await syncNow();
  must(Object.keys((await state()).licence.features).length === 7, 'a plan change on the server changes nothing in the app');

  step('customer and sale, then the network log');
  await p.evaluate(async () => {
    const c = await window.fl.call('svc.createCustomer', { name: 'Rahim Secretcustomer', phone: '01912-345678', consent: true });
    await window.fl.call('svc.createSale', { customerId: c.id, items: [{ name: 'Secretrice', qty: 2, price: 10000 }], paid: 5000 });
  });
  must((await p.evaluate(() => window.fl.call('svc.listCustomers')))[0].due === 15000, 'sale on credit recorded: due 150');
  await p.waitForTimeout(4500); // older builds uploaded 3 seconds after a change
  await syncNow();
  must((await state()).sync.pending === 0, 'nothing is waiting to upload');
  const hosts = [...new Set(A.net.map((x) => new URL(x.url).origin))];
  must(hosts.length === 1 && hosts[0] === srv.url, 'the page talked to the licence server only: ' + hosts.join(', '));
  const paths = [...new Set(srv.requests.map((x) => x.path))].sort();
  must(paths.join(' ') === '/api/v1/activate /api/v1/logout /api/v1/phone-check /api/v1/profile /api/v1/signup /api/v1/sync', 'only account endpoints (login, logout, number check, profile, sign-up, check-in) were called: ' + paths.join(' '));
  const syncs = srv.requests.filter((x) => x.path === '/api/v1/sync');
  must(syncs.length > 0 && syncs.every((x) => Array.isArray(x.body.changes) && x.body.changes.length === 0), `all ${syncs.length} check-ins sent "changes": []`);
  must(!/Secretcustomer|Secretrice|01912/.test(srv.requests.map((x) => x.raw).join('\n')), 'no customer or sale data left the page in any request');
  must(!srv.requests.some((x) => /admin/.test(x.path)), 'the app never called /admin');
  fs.writeFileSync(path.join(OUT, 'online-network-log.json'), JSON.stringify(srv.requests.map((x) => ({ method: x.method, path: x.path, body: x.body && x.body.password ? { ...x.body, password: '***' } : x.body })), null, 1));

  step('expiry: active -> grace warning -> read-only -> active after renewal');
  await p.click('#nav [data-tab=counter]');
  shop.validUntil = Date.now() - 1 * DAY;
  await syncNow();
  await p.waitForFunction(() => /renew within 6 days/.test(document.querySelector('#banners').textContent), null, { timeout: 8000 });
  ok('grace: "Subscription: renew within 6 days"');
  shop.validUntil = Date.now() - 8 * DAY;
  await syncNow();
  await p.waitForFunction(() => /Subscription expired — sales are paused/.test(document.querySelector('#banners').textContent), null, { timeout: 8000 });
  ok('read-only: "Subscription expired — sales are paused"');
  const blocked = await p.evaluate(async () => { const c = (await window.fl.call('svc.listCustomers'))[0]; try { await window.fl.call('svc.createSale', { customerId: c.id, items: [{ name: 'x', qty: 1, price: 100 }], paid: 0 }); return 'allowed'; } catch (e) { return e.code; } });
  must(blocked === 'licence', 'a new sale is refused while read-only');
  shop.validUntil = Date.now() + 30 * DAY;
  await syncNow();
  await p.waitForFunction(() => !/Subscription/.test(document.querySelector('#banners').textContent), null, { timeout: 8000 });
  must((await state()).licence.state === 'active', 'renewed on the server: active again at the next check-in');

  step('change password (Settings > Account)');
  await p.click('#nav [data-tab=settings]');
  await p.click('[data-st=account]');
  await p.waitForSelector('#acPass');
  await p.click('#acPass');
  await p.waitForSelector('dialog input[name=cur]');
  must(!(await p.$('dialog input[name=email]')) && /01711-000001/.test(await text('#dlg')), 'no email box; it names the login number');
  const change = async (cur, next, next2) => {
    await p.fill('dialog input[name=cur]', cur); await p.fill('dialog input[name=next]', next); await p.fill('dialog input[name=next2]', next2 == null ? next : next2);
    await p.click('dialog button.primary');
    await p.waitForFunction(() => !document.querySelector('#dlg').open || document.querySelector('#dlg .err').textContent, null, { timeout: 10000 });
    return (await p.evaluate(() => document.querySelector('#dlg').open)) ? p.textContent('#dlg .err') : '';
  };
  must((await change('start-1234', 'abc12')) === 'Use at least 6 letters or numbers.', 'a new password under 6 characters is refused');
  must((await change('start-1234', 'newpw123', 'newpw124')) === 'Passwords do not match.', 'the two new passwords must match');
  must((await change('not-my-password', 'newpw123')) === 'Mobile number or password is not correct.', 'wrong current password');
  must((await change('start-1234', 'newpw123')) === '' && shop.password === 'newpw123', 'password changed on the server');
  must((await syncNow()).state === 'ok', 'the device stays logged in after the change');

  step('backup file (for the restore check below)');
  await p.click('[data-st=backup]');
  await p.waitForSelector('#bExp');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#bExp')]);
  const BACKUP = path.join(TMP, dl.suggestedFilename());
  await dl.saveAs(BACKUP);
  ok('backup saved: ' + dl.suggestedFilename());
  const devA = (await state()).deviceId;
  await p.click('[data-st=about]'); // About has the "Sync now" button used next

  step('a removed device is logged out at the next check-in');
  srv.revokeAll(shop);
  await p.click('#syncNow');
  await p.waitForSelector('#obLogin', { timeout: 10000 });
  must(/removed from the shop account/.test(await text('#olNotice')), 'the welcome screen says the phone was removed');
  await fits(p, 'welcome with the removed notice');
  await p.click('#obLogin');
  must(await p.inputValue('#actForm input[name=phone]') === '01711-000001', 'the number is remembered');
  r = await tryLogin('01711000001', 'start-1234');
  must(r.password === 'Mobile number or password is not correct.', 'the old password no longer works');
  await tryLogin('01711000001', 'newpw123');
  await pinIn(p);
  const custs = await p.evaluate(() => window.fl.call('svc.listCustomers'));
  must(custs.length === 1 && custs[0].name === 'Rahim Secretcustomer' && custs[0].due === 15000, 'after logging in again the records are all there');
  await A.ctx.close();
  must(A.errs.length === 0, 'no page errors: ' + JSON.stringify(A.errs.slice(0, 3)));

  step('first login on another device: PIN only (owner name from the server), then restore the backup');
  const C = await profile();
  const q0 = C.p;
  await q0.waitForSelector('#obLogin, .lang-card', { timeout: 60000 }); if (await q0.$('.lang-card')) { await q0.click('#langGo'); await q0.waitForSelector('#obLogin', { timeout: 20000 }); } // (a new phone: the language screen first)
  await lang(q0, 'en');
  await q0.click('#obLogin');
  await q0.fill('#actForm input[name=phone]', '01711000001'); await q0.fill('#actForm input[name=password]', 'newpw123'); await q0.click('#obGo');
  await q0.waitForSelector('#setupForm', { timeout: 30000 });
  must(!(await q0.$('#obCreated')) && !(await q0.$('#setupForm input[name=name]')), 'a login (not a sign-up): no "Account created" bar, and the name is not asked');
  await q0.fill('#setupForm input[name=pin]', '9999'); await q0.fill('#setupForm input[name=pin2]', '9999'); await q0.click('#obSavePin');
  await q0.waitForSelector('.home', { timeout: 30000 });
  const stC0 = await q0.evaluate(() => window.fl.call('app.state'));
  must(stC0.me.name === 'Karim', 'the owner is named from the account (Karim)');
  await q0.click('#nav [data-tab=settings]'); await q0.click('[data-st=backup]');
  await q0.waitForSelector('#bImp');
  const [fc] = await Promise.all([q0.waitForEvent('filechooser'), q0.click('#bImp')]);
  await Promise.all([q0.waitForNavigation({ timeout: 30000 }), fc.setFiles(BACKUP)]);
  await pinIn(q0);
  const stC = await q0.evaluate(() => window.fl.call('app.state'));
  must(stC.activated && stC.deviceId === stC0.deviceId && stC.deviceId !== devA && stC.licence.state === 'active', 'after the restore: still logged in as THIS device, licence kept');
  const custC = await q0.evaluate(() => window.fl.call('svc.listCustomers'));
  must(custC.length === 1 && custC[0].due === 15000, 'the customers and dues came back from the file');
  must(C.errs.length === 0, 'no page errors: ' + JSON.stringify(C.errs.slice(0, 3)));
  await C.ctx.close();

  step('a backup from another shop cannot be restored (one shop never sees another shop\'s data)');
  const X = await profile();
  const qx = X.p;
  await qx.waitForSelector('#obLogin, .lang-card', { timeout: 60000 }); if (await qx.$('.lang-card')) { await qx.click('#langGo'); await qx.waitForSelector('#obLogin', { timeout: 20000 }); } // (a new phone: the language screen first)
  await lang(qx, 'en');
  await qx.click('#obNew');
  await qx.fill('#suForm input[name=shop]', 'Other Shop'); await qx.fill('#suForm input[name=owner]', 'Other'); await qx.fill('#suForm input[name=phone]', '01911000050');
  await qx.click('#obNext'); await qx.waitForSelector('#suForm2');
  await qx.fill('#suForm2 input[name=password]', 'abc123'); await qx.fill('#suForm2 input[name=password2]', 'abc123'); await qx.click('#obCreate');
  await qx.waitForSelector('#setupForm', { timeout: 20000 });
  await qx.fill('#setupForm input[name=pin]', '1111'); await qx.fill('#setupForm input[name=pin2]', '1111'); await qx.click('#obSavePin');
  await qx.waitForSelector('.home', { timeout: 30000 });
  await qx.click('#nav [data-tab=settings]'); await qx.click('[data-st=backup]');
  await qx.waitForSelector('#bImp');
  const [fcx] = await Promise.all([qx.waitForEvent('filechooser'), qx.click('#bImp')]); // BACKUP is Karim Store's file
  await fcx.setFiles(BACKUP);
  await qx.waitForFunction(() => /different shop/i.test(document.querySelector('#toasts').textContent), null, { timeout: 10000 });
  must(/different shop/i.test(await qx.textContent('#toasts')) && /01711-000001/.test(await qx.textContent('#toasts')), 'restoring another shop\'s backup is refused, and the message names the other shop');
  await qx.screenshot({ path: path.join(OUT, 'online-16-restore-blocked.png') });
  await qx.waitForTimeout(400);
  const stX = await qx.evaluate(() => window.fl.call('app.state'));
  must(stX.account.phone === '+8801911000050' && stX.activated, 'this phone is still logged in as its own shop');
  const custX = await qx.evaluate(() => window.fl.call('svc.listCustomers'));
  must(custX.length === 0, 'none of the other shop\'s customers were loaded in');
  // this step deliberately triggers a rejected restore, which the app logs to the console; the
  // functional checks above (refused, data unchanged) are what prove it, so the console-error count
  // is not asserted here. The happy-path profiles still assert zero console errors.
  await X.ctx.close();

  step('and the same shop\'s own backup still restores');
  const Y = await profile();
  const qy = Y.p;
  await qy.waitForSelector('#obLogin, .lang-card', { timeout: 60000 }); if (await qy.$('.lang-card')) { await qy.click('#langGo'); await qy.waitForSelector('#obLogin', { timeout: 20000 }); } // (a new phone: the language screen first)
  await lang(qy, 'en');
  await qy.click('#obLogin');
  await qy.fill('#actForm input[name=phone]', '01711000001'); await qy.fill('#actForm input[name=password]', 'newpw123'); await qy.click('#obGo');
  await qy.waitForSelector('#setupForm', { timeout: 30000 });
  await qy.fill('#setupForm input[name=pin]', '5555'); await qy.fill('#setupForm input[name=pin2]', '5555'); await qy.click('#obSavePin');
  await qy.waitForSelector('.home', { timeout: 30000 });
  await qy.click('#nav [data-tab=settings]'); await qy.click('[data-st=backup]');
  await qy.waitForSelector('#bImp');
  const [fcy] = await Promise.all([qy.waitForEvent('filechooser'), qy.click('#bImp')]);
  await Promise.all([qy.waitForNavigation({ timeout: 30000 }), fcy.setFiles(BACKUP)]);
  await pinIn(qy);
  const custY = await qy.evaluate(() => window.fl.call('svc.listCustomers'));
  must(custY.length === 1 && custY[0].due === 15000, 'Karim Store restoring its own backup still works (same account)');
  must(Y.errs.length === 0, 'no page errors: ' + JSON.stringify(Y.errs.slice(0, 3)));
  await Y.ctx.close();

  step('sign up switched off on the server');
  srv.signup.on = false;
  const E = await profile();
  const v = E.p;
  await v.waitForSelector('#obNew, .lang-card', { timeout: 60000 }); if (await v.$('.lang-card')) { await v.click('#langGo'); await v.waitForSelector('#obNew', { timeout: 20000 }); } // (a new phone: the language screen first)
  await lang(v, 'en'); await v.click('#obNew');
  await v.fill('#suForm input[name=shop]', 'Late Shop'); await v.fill('#suForm input[name=owner]', 'Late'); await v.fill('#suForm input[name=phone]', '01911000009');
  await v.click('#obNext');
  await v.waitForSelector('#obNotice', { timeout: 15000 });
  must(/New shops cannot be opened right now\. Call 01344-472497\./.test(await v.textContent('#obNotice')) && !(await v.$('#obNew')), 'signup_closed: a clear message on the welcome screen and the "Open a new shop" card is hidden');
  await E.ctx.close();
  srv.signup.on = true;

  // ---------------- as the Android app (a stand-in for the phone) ----------------
  function phoneStub(hasBio) {
    window.__flCalls = [];
    const st = { enabled: false };
    const plugins = { FLDevice: {} };
    if (hasBio !== 'none') plugins.FLBio = {};
    window.Capacitor = {
      isNativePlatform: () => true, Plugins: plugins, addListener: () => ({ remove() {} }),
      nativePromise: (plugin, method, args) => {
        window.__flCalls.push({ plugin, method, args });
        if (plugin === 'FLBio') {
          if (method === 'status') return Promise.resolve({ supported: hasBio === 'enrolled', enabled: st.enabled, needPin: false, reason: '', changed: false, ask: false });
          if (method === 'enable') { st.enabled = true; return Promise.resolve({ result: 'ok' }); }
          return Promise.resolve({});
        }
        if (method === 'appBuild') return Promise.resolve({ build: 7, versionName: '1.5.0 · b007', canInstall: true });
        if (method === 'status') return Promise.resolve({ notifications: true, battery: true });
        return Promise.resolve({});
      },
    };
  }
  const phoneInit = (bio) => `(${phoneStub.toString()})(${JSON.stringify(bio)})`;
  const inApp = (pg) => pg.waitForFunction(() => window.__fl && window.__fl.S && window.__fl.S.screen === 'main', null, { timeout: 30000 });
  const signupOn = async (pg, phone) => {
    await pg.waitForSelector('#obNew, .lang-card', { timeout: 60000 }); if (await pg.$('.lang-card')) { await pg.click('#langGo'); await pg.waitForSelector('#obNew', { timeout: 20000 }); } // (a new phone: the language screen first)
    await lang(pg, 'en'); await pg.click('#obNew');
    await pg.fill('#suForm input[name=shop]', 'Phone Shop'); await pg.fill('#suForm input[name=owner]', 'Nasir'); await pg.fill('#suForm input[name=phone]', phone);
    await pg.click('#obNext'); await pg.waitForSelector('#suForm2');
    await pg.fill('#suForm2 input[name=password]', 'abc123'); await pg.fill('#suForm2 input[name=password2]', 'abc123'); await pg.click('#obCreate');
    await pg.waitForSelector('#setupForm', { timeout: 20000 });
    await pg.fill('#setupForm input[name=pin]', '2468'); await pg.fill('#setupForm input[name=pin2]', '2468'); await pg.click('#obSavePin');
  };
  const enables = (pg) => pg.evaluate(() => window.__flCalls.filter((c) => c.plugin === 'FLBio' && c.method === 'enable').length);

  step('new shop on a phone WITH a fingerprint: welcome -> step 1 -> step 2 -> PIN -> fingerprint offer -> app');
  const F = await profile(phoneInit('enrolled'));
  const fp = F.p;
  await signupOn(fp, '01911000011');
  await fp.waitForSelector('#fpOn', { timeout: 20000 });
  must((await fp.textContent('.ob-h1')) === 'Unlock with fingerprint?' && /Open the app with your fingerprint instead of typing the PIN\./.test(await fp.textContent('.ob-sub')), 'fingerprint offer: title and line');
  must((await fp.$$eval('.ob-ticks li', (l) => l.map((x) => x.textContent.trim()).join(' / '))) === 'Your PIN always works / You can change this later in Settings', 'two tick lines');
  must((await fp.textContent('#fpOn')) === 'Turn on fingerprint' && (await fp.textContent('#fpLater')) === 'Not now', 'amber "Turn on fingerprint" and "Not now"');
  await fits(fp, 'fingerprint offer (English)'); await shot(fp, 'online-15-fingerprint-en');
  await dark(fp, true); await shot(fp, 'online-15b-fingerprint-dark'); await dark(fp, false);
  await fp.click('#fpOn');
  await inApp(fp);
  must((await enables(fp)) === 1, '"Turn on fingerprint" ran the existing enable flow once (no second PIN prompt), then the app opened');
  await fp.reload();
  await fp.waitForFunction(() => window.__fl && window.__fl.S && ['login', 'main'].includes(window.__fl.S.screen), null, { timeout: 60000 });
  must(!(await fp.$('#fpOn')), 'the offer is shown once only');
  must(F.errs.length === 0, 'no page errors: ' + JSON.stringify(F.errs.slice(0, 3)));
  await F.ctx.close();

  step('"Not now", Bangla, and phones without a usable fingerprint');
  const G = await profile(phoneInit('enrolled'));
  await G.p.waitForSelector('#obNew, .lang-card', { timeout: 60000 }); if (await G.p.$('.lang-card')) { await G.p.click('#langGo'); await G.p.waitForSelector('#obNew', { timeout: 20000 }); } // (a new phone: the language screen first)
  await signupOn(G.p, '01911000012');
  await G.p.waitForSelector('#fpLater', { timeout: 20000 });
  await G.p.evaluate(async () => { await window.fl.call('local.set', { lang: 'bn' }); });
  await G.p.click('#fpLater');
  await inApp(G.p);
  must((await enables(G.p)) === 0, '"Not now" opens the app without turning it on');
  await G.ctx.close();
  for (const [kind, label, num] of [['none', 'no fingerprint sensor', '01911000013'], ['empty', 'a sensor but no fingerprint saved', '01911000014']]) {
    const H = await profile(phoneInit(kind));
    await signupOn(H.p, num);
    await inApp(H.p);
    must(!(await H.p.$('#fpOn')), `${label}: no fingerprint screen, straight to the app`);
    must(H.errs.length === 0, 'no page errors: ' + JSON.stringify(H.errs.slice(0, 3)));
    await H.ctx.close();
  }

  step('update check, as the Android app');
  srv.requests.length = 0;
  const B = await profile(phoneInit('none'));
  const q = B.p;
  await signupOn(q, '01911000015');
  await inApp(q);
  const updates = () => srv.requests.filter((x) => x.path === '/api/v1/update');
  await q.waitForFunction(() => +localStorage.getItem('fl.updateCheck') > 0, null, { timeout: 15000 });
  await q.waitForTimeout(800);
  must(updates().length === 1 && updates()[0].method === 'POST' && /^Bearer /.test(updates()[0].headers.authorization), 'one update check when the app opens, to the server, with the device token');
  must(!(await q.evaluate(() => !!window.__fl.S.newUpdate)), 'server says build 0: no update offered');
  srv.setRelease({ build: 9, name: '1.5.1', notes: 'Fixes', size: 14500000 });
  await q.evaluate(() => { localStorage.setItem('fl.updateCheck', String(Date.now() - 7 * 3600000)); document.dispatchEvent(new Event('visibilitychange')); });
  await q.waitForSelector('#upGo', { timeout: 10000 });
  must(/14\.5 MB/.test(await q.textContent('#dlg')), 'a higher build (9 > 7) is offered, with its size');
  await q.click('#upGo');
  await q.waitForFunction(() => window.__flCalls.some((c) => c.method === 'installUpdate'), null, { timeout: 10000 });
  const hostsB = [...new Set(B.net.map((x) => new URL(x.url).origin))];
  must(hostsB.length === 1 && hostsB[0] === srv.url, 'still only the licence server: no api.github.com');
  must(B.errs.length === 0, 'no page errors: ' + JSON.stringify(B.errs.slice(0, 3)));
  await B.ctx.close();

  await browser.close();
  await srv.close();
  console.log('\nAll FaceLedger Online checks passed.');
}
main().catch((e) => { console.error('\n' + (e && e.stack || e)); process.exit(1); });
