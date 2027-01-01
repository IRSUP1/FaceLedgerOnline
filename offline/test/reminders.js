#!/usr/bin/env node
/* Due reminders: call or message (the Android side is simulated). (b102: on today's phone screens)
 * The khata list's call button opens the dialer link only; back in the app one sheet asks what happened;
 * the khata page's মনে করান sheet sends SMS / WhatsApp; a missing number is added from there.
 *   xvfb-run -a node test/reminders.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { personalise } = require('./personalise');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-rm-'));
const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const APP = path.join(TMP, 'FaceLedger.htm');
personalise(null, APP, { trialDays: 7, name: 'Rafiq Tech' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (m) => console.log('  ✓ ' + m);
const FAKE = () => {
  window.__native = { calls: [], urls: [] };
  window.Capacitor = { isNativePlatform: () => true, Plugins: { FLCamera: {}, FLDevice: {} }, addListener() { return { remove() {} }; },
    nativePromise(plugin, method, o) { if (method === 'openUrl') window.__native.urls.push(o.url); return Promise.resolve(method === 'status' ? { notifications: true, battery: true, reopen: true, running: true, sdk: 34 } : {}); } };
};
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  await ctx.addInitScript(FAKE);
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  const svc = (n, a) => page.evaluate(([n, a]) => window.fl.call('svc.' + n, a), [n, a]);
  const urls = () => page.evaluate(() => window.__native.urls.slice());
  const audit = () => svc('auditLog', { limit: 200 }).then((r) => r.map((x) => x.action));
  const leaveAndReturn = async () => { await page.evaluate(() => { window.dispatchEvent(new Event('blur')); }); await sleep(150); await page.evaluate(() => { window.dispatchEvent(new Event('focus')); }); await sleep(700); };
  const reports = async () => { await page.click('#nav [data-tab=counter]'); await page.click('#nav [data-tab=reports]'); await page.waitForSelector('.debt-row'); await sleep(300); };
  const row = (name) => `.debt-row:has(.dn b:text-is("${name}"))`;
  const overflow = (sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)].filter((e) => e.offsetParent && (e.getBoundingClientRect().right > innerWidth + 1 || (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible' && getComputedStyle(e).display !== 'inline'))).map((e) => e.tagName + '.' + e.className + ':' + e.textContent.trim().slice(0, 18)), sel);
  try {
    await page.goto('file://' + APP);
    await page.waitForSelector('#setupForm', { timeout: 60000 });
    await page.evaluate(async () => { await window.fl.call('local.set', { lang: 'en', theme: 'light' }); await window.fl.call('auth.setupOwner', { name: 'Joytun', pin: '1234' }); });
    await page.waitForSelector('#nav', { timeout: 30000 }); // (b102: the main screen; the camera grid is not Home's any more)
    const karim = (await svc('createCustomer', { name: 'Karim', phone: '01711223344' })).id;
    const salma = (await svc('createCustomer', { name: 'Salma' })).id;
    await svc('createSale', { customerId: karim, items: [{ name: 'Rice', qty: 1, price: 150000 }], paid: 0 });
    await svc('createSale', { customerId: salma, items: [{ name: 'Oil', qty: 1, price: 40000 }], paid: 0 });
    const khata = async () => { await page.click('#nav [data-tab=counter]'); await page.click('#nav [data-tab=khata]'); await page.waitForSelector('#khList .kp-row'); await sleep(400); };
    const krow = (id) => `#khList .kp-row[data-open="${id}"]`;
    const openPage = async (id) => { await khata(); await page.click(krow(id) + ' .kp-l1 b'); await page.waitForSelector(`#kpg[data-kid="${id}"] .kpg-led`); await sleep(600); };

    // ---- the list: a call button on every row, nothing cut off
    await khata();
    const lay = await page.evaluate(() => [...document.querySelectorAll('#khList .kp-row.owes')].map((r) => { const b = r.querySelector('.kp-call').getBoundingClientRect(); return { w: b.width, h: b.height, right: b.right }; }));
    if (lay.length !== 2 || lay.some((l) => l.h < 36 || l.right > 390)) throw new Error('list call buttons: ' + JSON.stringify(lay));
    let cut = await overflow('#khList .kp-row .kp-r, #khList .kp-call'); if (cut.length) throw new Error('cut off in the list: ' + cut.join(' | '));
    await page.screenshot({ path: path.join(OUT, 'rm-list.png') });
    ok('খাতা list: a call button on every row, nothing cut off');

    // ---- Call opens the dialer link and nothing else; back in the app the sheet asks once
    await page.click(krow(karim) + ' .kp-call'); await sleep(400);
    let u = await urls();
    if (u.length !== 1 || u[0] !== 'tel:+8801711223344') throw new Error('Call should open tel:+8801711223344 only, got ' + JSON.stringify(u));
    if (await page.$('#callSheet')) throw new Error('the sheet must wait until the shopkeeper comes back to the app');
    await leaveAndReturn();
    await page.waitForSelector('#callSheet .call-opt');
    if (!/You called Karim/.test(await page.textContent('#callSheet h2')) || (await page.$$('#callSheet .call-opt')).length !== 3) throw new Error('after-call sheet content');
    await page.screenshot({ path: path.join(OUT, 'rm-sheet.png') });
    const before = (await audit()).length;
    await page.click('#callSheet .sheet-skip'); await sleep(300);
    await leaveAndReturn();
    if (await page.$('#callSheet')) throw new Error('the sheet must show only once per call');
    if ((await audit()).length !== before || (await svc('listCustomers')).find((c) => c.id === karim).promise_at) throw new Error('Skip must save nothing');
    ok('Call opens the dialer link only; returning shows one sheet, once; Skip saves nothing');

    // ---- tapping outside closes it too
    await page.click(krow(karim) + ' .kp-call'); await sleep(300); await leaveAndReturn(); await page.waitForSelector('#callSheet');
    await page.mouse.click(195, 40); await sleep(300);
    if (await page.$('#callSheet')) throw new Error('a tap outside should close the sheet');

    // ---- Didn't answer -> a note for today
    await page.click(krow(karim) + ' .kp-call'); await sleep(300); await leaveAndReturn();
    await page.click('#callSheet [data-o=no_answer]'); await sleep(500);
    if (!(await audit()).includes('call.no_answer')) throw new Error('activity log should note "didn\'t answer"');
    ok('"Didn\'t answer" is noted for today');

    // ---- Promised to pay -> the existing promise
    await page.click(krow(karim) + ' .kp-call'); await sleep(300); await leaveAndReturn();
    await page.click('#callSheet [data-o=promised]');
    await page.waitForSelector('#callSheet .call-chips');
    if ((await page.$$('#callSheet .call-chips button')).length !== 4) throw new Error('four date chips expected');
    if ((await page.inputValue('#callAmt')) !== '1500') throw new Error('amount should be pre-filled with the full due, got ' + (await page.inputValue('#callAmt')));
    await page.click('#callSheet [data-d="1"]');
    if (!(await page.$('#callSheet [data-d="1"].on'))) throw new Error('the chosen chip should be marked');
    await page.screenshot({ path: path.join(OUT, 'rm-promise.png') });
    await page.click('#callSave'); await sleep(800);
    const kc = (await svc('listCustomers')).find((c) => c.id === karim);
    const tomorrow = new Date(Date.now() + 86400000);
    if (!kc.promise_at || new Date(kc.promise_at).getDate() !== tomorrow.getDate() || kc.promise_amount !== 150000) throw new Error('promise not saved through the promise feature: ' + JSON.stringify([kc.promise_at, kc.promise_amount]));
    const log = await audit();
    if (!log.includes('promise.set') || !log.includes('call.promised')) throw new Error('activity log: ' + log.slice(0, 8));
    ok('"Promised to pay" saves through the existing promise feature');

    // ---- Paying now -> Receive payment
    await page.click(krow(karim) + ' .kp-call'); await sleep(300); await leaveAndReturn();
    await page.click('#callSheet [data-o=paying]');
    await page.waitForSelector('#dlg[open] input');
    await page.evaluate(() => document.querySelector('#dlg').close()); await sleep(300);
    ok('"Paying now" opens Receive payment');

    // ---- the khata page's মনে করান sheet: SMS / WhatsApp / Call with the message
    await openPage(karim);
    await page.click('#kpg .kpg-rem'); await page.waitForSelector('#dlg[open] .rms');
    const scr = await page.evaluate(() => ({ due: document.querySelector('.rms-due b').textContent, text: document.querySelector('#rmsText').value, ways: [...document.querySelectorAll('.rms-ways button')].map((b) => b.textContent.trim() + (b.disabled ? '(off)' : '')) }));
    if (!/1,500/.test(scr.due) || !/1,500/.test(scr.text) || scr.ways.join('|') !== 'WhatsApp|SMS|Call') throw new Error('reminder sheet: ' + JSON.stringify(scr));
    await page.screenshot({ path: path.join(OUT, 'rm-screen.png') });
    await page.click('#rmsSms'); await sleep(500);
    u = await urls();
    if (!/^smsto:\+8801711223344\?body=/.test(u[u.length - 1]) || !(await audit()).includes('remind.sent')) throw new Error('SMS should open the message app and be recorded: ' + u[u.length - 1]);
    await page.evaluate(() => localStorage.removeItem('fl.lastCall'));
    await page.evaluate(() => document.querySelector('#dlg').close()); await sleep(300);
    ok('মনে করান sheet: amount due and the message; SMS opens the message app and is recorded');

    // ---- no number: Call asks for it; the sheet's buttons are off with "নম্বর দিন"
    const n0 = (await urls()).length;
    await khata(); await page.click(krow(salma) + ' .kp-call');
    await page.waitForSelector('#dlg[open] #kpAddPhone');
    if ((await urls()).length !== n0) throw new Error('no number -> nothing may be opened');
    await page.click('#kpAddPhone'); await page.waitForSelector('#dlg[open] [name=phone]');
    await page.fill('#dlg[open] [name=phone]', '01811000222'); await page.click('#dlg[open] .dlg-foot .primary'); await sleep(900);
    if ((await svc('listCustomers')).find((c) => c.id === salma).phone !== '01811000222') throw new Error('the number was not saved to the customer');
    ok('no number: Call asks for it, nothing is opened; the number is saved from the edit form');

    // ---- an untouched old Bangla template gets the new wording; an edited one is left alone
    const OLD = 'প্রিয় {name}, {shop} এ আপনার বকেয়া {due}। অনুগ্রহ করে পরিশোধ করুন। ধন্যবাদ।';
    const cur = (await svc('getSettings')).sms;
    await svc('saveSettings', { key: 'sms', value: { ...cur, template_bn: OLD } });
    let tx = (await svc('smsPreview', { customerId: karim, lang: 'bn' })).text.normalize('NFC');
    if (tx.includes('বকেয়া'.normalize('NFC')) || !tx.includes('বাকি')) throw new Error('old default template should now say বাকি: ' + tx);
    await svc('saveSettings', { key: 'sms', value: { ...cur, template_bn: OLD + ' — রফিক' } });
    tx = (await svc('smsPreview', { customerId: karim, lang: 'bn' })).text.normalize('NFC');
    if (!tx.includes('বকেয়া'.normalize('NFC'))) throw new Error('an edited template must be left as the owner wrote it');
    ok('old default Bangla template -> new wording; an edited template is untouched');

    // ---- Bangla + dark
    await page.evaluate(() => window.fl.call('local.set', { lang: 'bn', theme: 'dark' })); await sleep(600);
    await khata();
    cut = await overflow('#khList .kp-row .kp-r, #khList .kp-call, #khList .kp-tag'); if (cut.length) throw new Error('cut off in the Bangla list: ' + cut.join(' | '));
    await page.screenshot({ path: path.join(OUT, 'rm-list-bn.png') });
    await openPage(karim);
    await page.click('#kpg .kpg-rem'); await page.waitForSelector('#dlg[open] .rms');
    if (await page.evaluate(() => document.getElementById('dlgForm').scrollWidth > document.getElementById('dlgForm').clientWidth + 1)) throw new Error('Bangla reminder sheet scrolls sideways');
    cut = await overflow('#dlg .rms-ways button span, #dlg .rms-go'); if (cut.length) throw new Error('cut off on the Bangla reminder sheet: ' + cut.join(' | '));
    await sleep(500); await page.screenshot({ path: path.join(OUT, 'rm-screen-bn.png') });
    await page.evaluate(() => document.querySelector('#dlg').close()); await sleep(300);
    ok('Bangla + dark at 390 px: the list and the reminder sheet fit');

    if (errs.length) throw new Error('page errors: ' + errs.join(' | '));
    console.log('\nREMINDERS TEST PASSED');
  } catch (e) {
    console.error('\nREMINDERS TEST FAILED:', e.message);
    await page.screenshot({ path: path.join(OUT, 'rm-fail.png') }).catch(() => {});
    process.exitCode = 1;
  } finally { await browser.close(); }
})();
