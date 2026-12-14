#!/usr/bin/env node
/*
 * Power-cut test for the offline edition. Chrome is force-killed (SIGKILL, no chance to
 * clean up) at awkward moments, then started again on the same profile:
 *   A. 3 rounds: killed in the middle of a burst of sales
 *      -> the app must open, the database must be intact, the dues must add up exactly
 *         (every sale fully there or fully missing), and at most the last moment of work lost
 *   B. killed 1 second after a single sale -> that sale must be there
 *   C. the newest save is damaged on purpose -> the app opens the previous good save
 *   D. the newest save is replaced by garbage -> same
 *   b104 (the change journal: every sale stored at once, the whole database copied now and then):
 *   E. 100 kills (PC_KILLS) 50 ms after a sale, some at random moments while a full copy is being written:
 *      after each restart every confirmed sale is there and the dues add up
 *   F. 1,000 mixed changes replayed from the journal give the same database as the full copy saved of them
 *   G. an encrypted shop: the journal records are encrypted, a sale 50 ms before a kill comes back after the passcode
 *   H. restore from a phone backup file: no older change is replayed over the restored shop; new sales are safe
 *   I. the journal cannot be written: the red bar; the full copy keeps the sale; the bar goes
 *
 *   node test/powercut.js
 * (SIGKILL loses everything not yet handed to the operating system, like a crash. A real power
 *  cut can also lose what the OS had not yet written to disk; the app asks the browser for
 *  "strict" durability so saves are flushed to disk before they count as done.)
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { personalise } = require('./personalise');
const initSqlJs = require('sql.js');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-pc-'));
const APP = path.join(TMP, 'FaceLedger.htm');
personalise(null, APP, { trialDays: 14 });
const PROFILE = path.join(TMP, 'profile');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (m) => console.log('  ✓ ' + m);
const step = (m) => console.log('\n▶ ' + m);

let chrome = null, browser = null;
const consoleAll = []; // (every page's console, from the first line)
async function start() {
  const port = 9300 + Math.floor(Math.random() * 600);
  chrome = spawn('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--allow-file-access-from-files', '--no-first-run', `--user-data-dir=${PROFILE}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore', detached: true }); // own process group: killed as a whole
  for (let i = 0; i < 100; i++) { try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`); break; } catch (e) { await sleep(150); } }
  const ctx = browser.contexts()[0];
  const page = ctx.pages()[0] || await ctx.newPage();
  page.on('dialog', (d) => d.accept().catch(() => {}));
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => consoleAll.push(m.text()));
  await page.goto('file://' + APP);
  await page.waitForFunction(() => document.querySelector('#setupForm, .staff-tiles, #licForm, #flLockForm, #flRecover') || document.body.innerText.includes('Reload'), null, { timeout: 60000 });
  return { page, errors };
}
async function hardKill() {
  // kill the whole Chrome process group at once (main process + renderers + storage service)
  try { process.kill(-chrome.pid, 'SIGKILL'); } catch (e) { try { chrome.kill('SIGKILL'); } catch (_) {} }
  await new Promise((r) => { if (chrome.exitCode !== null) r(); else chrome.once('exit', r); });
  try { await browser.close(); } catch (e) {}
  await sleep(500);
}
async function login(page) {
  return page.evaluate(async () => {
    const staff = await window.fl.call('auth.staff');
    await window.fl.call('auth.login', { staffId: staff[0].id, pin: '1470' });
  });
}
// every sale must be fully present or fully absent: due must equal the sum of the entries
async function audit(page) {
  return page.evaluate(async () => {
    const list = await window.fl.call('svc.listCustomers');
    const c = list.find((x) => x.name === 'Power Test');
    const d = await window.fl.call('svc.getCustomer', { id: c.id });
    const sales = d.entries.filter((e) => e.type === 'sale');
    const sum = d.entries.reduce((s, e) => s + (e.voided ? 0 : e.type === 'sale' ? e.total - e.paid : e.type === 'payment' ? -e.amount : e.type === 'adjust' ? e.amount : 0), 0);
    return { sales: sales.length, due: d.due, listDue: c.due, sum };
  });
}

async function main() {
  step('setup');
  let { page, errors } = await start();
  await page.evaluate(async () => {
    await window.fl.call('auth.setupOwner', { name: 'Owner', pin: '1470' });
    await window.fl.call('svc.createCustomer', { name: 'Power Test', phone: '01710000000' });
  });
  await page.evaluate(() => window.fl.flush());
  ok('owner and customer created');
  let expectedAtLeast = 0;

  step('A. power cut in the middle of a burst of sales (3 rounds)');
  for (let round = 1; round <= 3; round++) {
    let reported = 0;
    page.on('console', (m) => { const x = /^SOLD (\d+)$/.exec(m.text()); if (x) reported = +x[1]; });
    await page.evaluate(() => {
      // sell continuously; report progress
      (async () => {
        const c = (await window.fl.call('svc.listCustomers')).find((x) => x.name === 'Power Test');
        // ~30 sales a second - far faster than any cashier, but like real use each sale is its own task
        for (let i = 1; i <= 3000; i++) {
          await window.fl.call('svc.createSale', { customerId: c.id, items: [{ name: 'Item ' + i, qty: 1, price: 1000 }], paid: 0 });
          if (i % 5 === 0) console.log('SOLD ' + i);
          await new Promise((r) => setTimeout(r, 30));
        }
      })();
    });
    await sleep(1500 + Math.random() * 2500);
    const before = await audit(page).catch(() => null);
    await hardKill();
    ({ page, errors } = await start());
    if (!(await page.$('.staff-tiles'))) throw new Error('app did not open normally after power cut: ' + (await page.textContent('body')).slice(0, 200));
    await login(page);
    const a = await audit(page);
    if (a.due !== a.sum || a.listDue !== a.sum) throw new Error('dues do not add up after power cut ' + JSON.stringify(a));
    if (a.sales < expectedAtLeast) throw new Error(`older sales lost: had ${expectedAtLeast}, now ${a.sales}`);
    ok(`round ${round}: app opened, database intact, ${a.sales} sales on record, due ৳${a.due / 100} = sum of entries (sales in the last moment before the cut that were not saved: ${Math.max(0, (before ? before.sales : 0) - a.sales)})`);
    expectedAtLeast = a.sales;
    void reported;
  }

  step('B. power cut 1 second after a single sale');
  const n0 = (await audit(page)).sales;
  await page.evaluate(async () => { const c = (await window.fl.call('svc.listCustomers')).find((x) => x.name === 'Power Test'); await window.fl.call('svc.createSale', { customerId: c.id, items: [{ name: 'Last sale', qty: 1, price: 5000 }], paid: 0 }); });
  await sleep(1000);
  await hardKill();
  ({ page, errors } = await start());
  await login(page);
  const b = await audit(page);
  if (b.sales !== n0 + 1) throw new Error('sale made 1s before the cut was lost');
  ok('the sale made 1 second before the cut is there');

  step('C. newest save damaged on purpose -> previous good save is used');
  const corrupt = async (mode) => page.evaluate(async (mode) => {
    const db = await new Promise((ok) => { const r = indexedDB.open('faceledger-online'); r.onsuccess = () => ok(r.result); });
    const get = (k) => new Promise((ok) => { const r = db.transaction('files').objectStore('files').get(k); r.onsuccess = () => ok(r.result); });
    const A = await get('A'), B = await get('B');
    const newest = A.seq > B.seq ? 'A' : 'B';
    const rec = newest === 'A' ? A : B;
    const bytes = new Uint8Array(rec.bytes);
    if (mode === 'damage') for (let i = 100; i < bytes.length; i += 7) bytes[i] = (bytes[i] * 31 + 17) & 255; // keeps the SQLite header, wrecks the pages
    const out = mode === 'garbage' ? new Uint8Array(5000).map((_, i) => (i * 37) & 255) : bytes;
    await new Promise((ok) => { const t = db.transaction('files', 'readwrite'); t.objectStore('files').put({ ...rec, bytes: out, seq: rec.seq + 1000 }, newest); t.oncomplete = ok; });
    db.close();
    return newest;
  }, mode);
  // make two more sales so both slots hold recent data, then damage the newest
  await page.evaluate(async () => { const c = (await window.fl.call('svc.listCustomers')).find((x) => x.name === 'Power Test'); for (let i = 0; i < 2; i++) { await window.fl.call('svc.createSale', { customerId: c.id, items: [{ name: 'C' + i, qty: 1, price: 100 }], paid: 0 }); await window.fl.flush(); } });
  const nC = (await audit(page)).sales;
  const slotC = await corrupt('damage');
  await hardKill();
  ({ page, errors } = await start());
  if (!(await page.$('.staff-tiles'))) throw new Error('app did not open with a damaged save: ' + (await page.textContent('body')).slice(0, 200));
  await login(page);
  const c = await audit(page);
  if (c.due !== c.sum || c.sales < nC - 1) throw new Error('fallback wrong ' + JSON.stringify(c) + ' expected ~' + nC);
  ok(`slot ${slotC} damaged -> app opened the previous save (${c.sales} sales, at most the last one missing) and dues add up`);

  step('D. newest save replaced by garbage');
  await page.evaluate(async () => { const c = (await window.fl.call('svc.listCustomers')).find((x) => x.name === 'Power Test'); await window.fl.call('svc.createSale', { customerId: c.id, items: [{ name: 'D', qty: 1, price: 100 }], paid: 0 }); await window.fl.flush(); });
  const nD = (await audit(page)).sales;
  await corrupt('garbage');
  await hardKill();
  ({ page, errors } = await start());
  if (!(await page.$('.staff-tiles'))) throw new Error('app did not open with a garbage save');
  await login(page);
  const d = await audit(page);
  if (d.due !== d.sum || d.sales < nD - 1) throw new Error('garbage fallback wrong ' + JSON.stringify(d));
  ok(`garbage save ignored -> previous save used (${d.sales} sales), and the app keeps working`);
  await page.evaluate(async () => { const c = (await window.fl.call('svc.listCustomers')).find((x) => x.name === 'Power Test'); await window.fl.call('svc.createPayment', { customerId: c.id, amount: 100 }); await window.fl.flush(); });
  await hardKill();
  ({ page, errors } = await start());
  await login(page);
  const e = await audit(page);
  if (e.due !== e.sum) throw new Error('after recovery ' + JSON.stringify(e));
  ok('after recovery new work saves normally and survives another cut');

  // ---------------- b104: the change journal ----------------
  const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };
  const sale = (pg, name, price = 1000) => pg.evaluate(async ([n, pr]) => { const c = (await window.fl.call('svc.listCustomers')).find((x) => x.name === 'Power Test'); return (await window.fl.call('svc.createSale', { customerId: c.id, items: [{ name: n, qty: 1, price: pr }], paid: 0 })).id; }, [name, price]);
  const slots = (pg) => pg.evaluate(async () => {
    const db = await new Promise((ok) => { const r = indexedDB.open('faceledger-online'); r.onsuccess = () => ok(r.result); });
    const st = db.transaction('files').objectStore('files');
    const get = (k) => new Promise((ok) => { const r = st.get(k); r.onsuccess = () => ok(r.result); });
    const keys = await new Promise((ok) => { const r = st.getAllKeys(IDBKeyRange.bound('j:', 'j:~')); r.onsuccess = () => ok(r.result); });
    const recs = await new Promise((ok) => { const r = st.getAll(IDBKeyRange.bound('j:', 'j:~')); r.onsuccess = () => ok(r.result); });
    const A = await get('A'), B = await get('B'); db.close();
    const one = (x) => x && { seq: x.seq, jseq: x.jseq, enc: !!x.enc, size: x.bytes ? x.bytes.length : 0 };
    return { A: one(A), B: one(B), j: keys.length, jMin: keys.length ? Number(String(keys[0]).slice(2)) : 0, jEnc: recs.filter((r) => r && r.enc).length, jPlain: recs.filter((r) => r && typeof r.json === 'string').length };
  });
  const slotBytes = (pg, k) => pg.evaluate(async (key) => {
    const db = await new Promise((ok) => { const r = indexedDB.open('faceledger-online'); r.onsuccess = () => ok(r.result); });
    const rec = await new Promise((ok) => { const r = db.transaction('files').objectStore('files').get(key); r.onsuccess = () => ok(r.result); });
    db.close();
    let s = ''; const u = rec.bytes; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  }, k).then((b) => new Uint8Array(Buffer.from(b, 'base64')));
  const newest = async (pg) => { const s2 = await slots(pg); return !s2.B || (s2.A && s2.A.seq > s2.B.seq) ? 'A' : 'B'; };
  const opened = async () => { const r = await start(); if (!(await r.page.$('.staff-tiles'))) throw new Error('the app did not open: ' + (await r.page.textContent('body')).slice(0, 200)); return r; };

  step('E. killed 50 ms after a sale, ' + (process.env.PC_KILLS || 100) + ' times — some while a full copy is being written');
  // a bigger shop, so a full copy takes a while (photos)
  const bigErr = await page.evaluate(async () => { try {
    // ~10 MB in all, like the shop the problem was measured on
    const big = (i) => 'data:image/jpeg;base64,' + btoa(Array.from({ length: 58000 }, (_, k) => String.fromCharCode((k * 131 + i * 17 + (k >> 9)) & 255)).join('')); // (under the 80,000-character limit)
    for (let i = 0; i < 130; i++) await window.fl.call('svc.createCustomer', { name: 'Photo ' + i, phone: '0171' + String(1000000 + i), photo: big(i), sface: [Array.from({ length: 128 }, (_, k) => Math.sin(i + k))], consent: true }); // (a photo is kept with a face)
  } catch (e) { return e.message || String(e); } return ''; });
  if (bigErr) throw new Error('the big shop could not be made: ' + bigErr);
  await page.evaluate(() => window.fl.flush());
  // how long one full copy of this shop takes (export + stored)
  await sale(page, 'timing');
  const copyT = await page.evaluate(async () => { const t = performance.now(); await window.fl.flush(); return performance.now() - t; });
  let confirmed = (await audit(page)).sales;
  const KILLS = Number(process.env.PC_KILLS || 100);
  let duringCopy = 0;
  for (let i = 1; i <= KILLS; i++) {
    const a = await audit(page);
    if (a.sales !== confirmed || a.due !== a.sum || a.listDue !== a.sum) throw new Error(`FAILED: kill ${i - 1}: ${a.sales} sales on record, ${confirmed} confirmed; due ${a.due} / sum ${a.sum}`);
    await sale(page, 'Kill ' + i); confirmed++;
    const mode = i % 3 === 0 ? 'copy' : 'sale';
    if (mode === 'copy') {
      // a full copy started now (as when the app is put away); killed at a random moment of it (not asking the page,
      // which is busy writing)
      await page.evaluate(() => { window.fl.flush(); });
      const at = Math.random() * copyT;
      await sleep(at);
      if (at < copyT * 0.9) duringCopy++;
    } else await sleep(50);
    await hardKill();
    ({ page, errors } = await opened());
    await login(page);
    if (i % 10 === 0) process.stdout.write(`    … ${i} kills, ${confirmed} sales\n`);
  }
  const aE = await audit(page);
  const sz = await slots(page);
  must(aE.sales === confirmed && aE.due === aE.sum, `shop of ${Math.round(Math.max(sz.A.size, sz.B.size) / 1e5) / 10} MB; ${KILLS} kills: all ${confirmed} confirmed sales there, due ৳${aE.due / 100} = sum of entries; ${duringCopy} kills landed while a full copy was being written (one takes ~${Math.round(copyT)} ms)`);
  must(duringCopy >= Math.min(5, Math.floor(KILLS / 6)), `at least 5 of the kills hit a full copy under way (${duringCopy})`);

  step('F. 1,000 mixed changes: replayed from the journal = the full copy of them');
  await page.evaluate(() => window.fl.flush()); // the copy the replay starts from
  const before = await slots(page);
  const res = await page.evaluate(async () => {
    const f = window.fl.call; let sd = 7; const rnd = () => { sd = (sd * 1103515245 + 12345) & 0x7fffffff; return sd / 0x7fffffff; };
    const ids = (await f('svc.listCustomers')).filter((c) => !c.quick).map((c) => c.id);
    const prod = (await f('svc.saveProduct', { name: 'চাল', price: 6500, cost: 6000, unit: 'kg' })).id;
    let fails = 0;
    for (let k = 0; k < 1000; k++) {
      const c = ids[Math.floor(rnd() * ids.length)];
      try {
        switch (k % 10) {
          case 0: ids.push((await f('svc.createCustomer', { name: 'Mix ' + k, phone: '018' + String(10000000 + k) })).id); break;
          case 1: case 2: await f('svc.createSale', { customerId: c, items: [{ productId: prod, name: 'চাল', qty: 1 + (k % 3), price: 6500 }], paid: k % 4 ? 0 : 3000, method: 'cash', overLimit: true }); break;
          case 3: await f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'ডিম', qty: 2, price: 1200 }], paid: null, method: 'cash' }); break;
          case 4: await f('svc.createPayment', { customerId: c, amount: 500 + k, method: 'cash' }); break;
          case 5: await f('svc.createQuickBaki', { amount: 1000 + k * 10 }); break;
          case 6: await f('svc.updateCustomer', { id: c, notes: 'note ' + k }); break;
          case 7: await f('svc.adjustStock', { productId: prod, qty: 100 + k, note: 'count' }); break;
          case 8: await f('svc.addExpense', { amount: 2000 + k, category: 'other', note: 'x' + k, method: 'cash' }); break;
          case 9: await f('svc.adjustDue', { customerId: c, amount: -100, note: 'fix ' + k }); break;
        }
      } catch (e) { fails++; }
    }
    return { fails };
  });
  await page.evaluate(() => window.fl.flush()); // the full copy of the same changes
  const mid = await slots(page);
  const fullSlot = mid.A.seq > mid.B.seq ? 'A' : 'B';
  const fullBytes = await slotBytes(page, fullSlot);
  ok(`1,000 changes made (${res.fails} refused by the shop's own rules); the full copy is in ${fullSlot}, the journal holds ${mid.j} records (it started at ${before.j})`);
  // the full copy is lost: the app must rebuild the same database from the older copy + the journal
  await page.evaluate(async (k) => {
    const db = await new Promise((ok) => { const r = indexedDB.open('faceledger-online'); r.onsuccess = () => ok(r.result); });
    const rec = await new Promise((ok) => { const r = db.transaction('files').objectStore('files').get(k); r.onsuccess = () => ok(r.result); });
    await new Promise((ok) => { const t = db.transaction('files', 'readwrite'); t.objectStore('files').put({ ...rec, bytes: new Uint8Array(5000).map((_, i) => (i * 37) & 255) }, k); t.oncomplete = ok; });
    db.close();
  }, fullSlot);
  await hardKill();
  consoleAll.length = 0;
  ({ page, errors } = await start());
  await page.waitForSelector('.staff-tiles', { timeout: 60000 });
  await sleep(2500); // (the start-up full copy of what was replayed)
  const after = await slots(page);
  const replayed = await slotBytes(page, await newest(page));
  const SQL = await initSqlJs();
  const dump = (u8) => { const d = new SQL.Database(u8); const out = {}; for (const [n] of d.exec("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")[0].values) { const r = d.exec(`SELECT * FROM "${n}" ORDER BY rowid`); out[n] = r.length ? r[0].values.map((v) => JSON.stringify(v)) : []; } out.__schema = d.exec("SELECT type, name, sql FROM sqlite_master ORDER BY name")[0].values.map((v) => JSON.stringify(v)); d.close(); return out; };
  const A0 = dump(fullBytes), B0 = dump(replayed);
  const diffs = [];
  for (const t of new Set([...Object.keys(A0), ...Object.keys(B0)])) {
    const x = A0[t] || [], y = B0[t] || [];
    if (x.length !== y.length) { diffs.push(`${t}: ${x.length} rows vs ${y.length}`); continue; }
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) { diffs.push(`${t} row ${i}: ${x[i].slice(0, 140)} ≠ ${y[i].slice(0, 140)}`); break; }
  }
  const nRep = (consoleAll.find((l) => /change\(s\) replayed/.test(l)) || '').match(/(\d+) change/);
  must(!diffs.length, `the database rebuilt from the journal (${nRep ? nRep[1] : '?'} changes replayed) is identical to the full copy: ${Object.keys(A0).length - 1} tables, ${Object.values(A0).reduce((s2, v) => s2 + v.length, 0)} rows${diffs.length ? ' — ' + diffs.slice(0, 4).join(' | ') : ''}`);
  must(nRep && Number(nRep[1]) >= 1000, `every change after the older copy came from the journal (${nRep ? nRep[1] : 0})`);
  void after;
  await login(page);

  step('G. an encrypted shop');
  await page.evaluate(() => window.fl.call('vault.enable', { passcode: 'pc-4321' }));
  await sale(page, 'Encrypted 1');
  const g = await slots(page);
  must(g.jPlain === 0 && g.jEnc >= 1 && g.A.enc && g.B.enc, `journal records encrypted (${g.jEnc}), none in the clear; both copies encrypted`);
  const nG = (await audit(page)).sales + 1;
  await sale(page, 'Encrypted 2'); await sleep(50);
  await hardKill();
  ({ page, errors } = await start().catch(async () => ({ page: null })));
  if (!page) throw new Error('FAILED: encrypted shop did not start');
  await page.waitForSelector('#flPass', { timeout: 60000 });
  await page.fill('#flPass', 'pc-4321'); await page.press('#flPass', 'Enter');
  await page.waitForSelector('.staff-tiles', { timeout: 60000 });
  await login(page);
  const aG = await audit(page);
  must(aG.sales === nG && aG.due === aG.sum, `after the passcode: the sale made 50 ms before the kill is there (${aG.sales} sales), dues add up`);
  await page.evaluate(() => window.fl.call('vault.disable', { secret: 'pc-4321' }));

  step('H. restore from a phone backup file');
  await page.evaluate(() => window.fl.flush());
  const backup = await slotBytes(page, await newest(page));
  const fileB = path.join(TMP, 'phone-backup.db'); fs.writeFileSync(fileB, backup);
  const nH = (await audit(page)).sales;
  for (let i = 0; i < 3; i++) await sale(page, 'After the backup ' + i);
  const hb = await slots(page);
  must(hb.j >= 3, 'three sales after the backup are in the journal');
  const lastBefore = hb.jMin + hb.j - 1;
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => { window.fl.call('backup.restore', {}).catch(() => {}); })]);
  await Promise.all([page.waitForNavigation({ timeout: 60000 }).catch(() => null), fc.setFiles(fileB)]);
  await page.waitForSelector('.staff-tiles', { timeout: 60000 });
  const h = await slots(page);
  must(h.j === 0 || h.jMin > lastBefore, `no journal record from before the restore is left (now ${h.j}, all after change ${lastBefore})`);
  await hardKill();
  ({ page, errors } = await opened());
  await login(page);
  const aH = await audit(page);
  must(aH.sales === nH && aH.due === aH.sum, `after a kill: the restored shop exactly (${aH.sales} sales — the 3 made after the backup are not replayed over it)`);
  await sale(page, 'After the restore'); await sleep(50);
  await hardKill();
  ({ page, errors } = await opened());
  await login(page);
  must((await audit(page)).sales === nH + 1, 'a sale after the restore survives a kill 50 ms later');

  step('I. the journal cannot be written');
  await page.evaluate(() => { window.__realPut = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v, k) { if (String(k).startsWith('j:')) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); return window.__realPut.call(this, v, k); }; });
  const nI = (await audit(page)).sales + 1;
  const barP = page.waitForSelector('#saveFail', { timeout: 8000, polling: 'raf' }).then(() => true, () => false);
  await sale(page, 'Journal refused');
  must(await barP, 'the red bar "হিসাব ফোনে জমা হচ্ছে না" appears');
  await page.waitForSelector('#saveFail', { state: 'detached', timeout: 15000 });
  ok('the full copy stored the sale instead: the bar goes by itself');
  await hardKill();
  ({ page, errors } = await opened());
  await login(page);
  must((await audit(page)).sales === nI, 'after a kill the sale is there');

  if (errors.length) console.log('  ! page errors: ' + errors.join(' | '));
  await hardKill();
  console.log('\nPOWER-CUT TEST PASSED');
}

main().catch(async (e) => { console.error('\nPOWER-CUT TEST FAILED:', e); try { await hardKill(); } catch (_) {} process.exit(1); });
