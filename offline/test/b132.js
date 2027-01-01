#!/usr/bin/env node
/*
 * b132 — every sheet, dialog, menu, page and bottom bar stays clear of the phone's own buttons.
 *   The system bars are the ones Capacitor's SystemBars sets (--safe-area-inset-*): top 24, bottom 0 / 24 / 48.
 *   Each screen is opened, scrolled to its end, and then:
 *     - every button, input and link that can be seen ends at or above (screen height − bottom bar − 8), and starts
 *       below the status bar; no text lies under the bar;
 *     - the last button is not covered by a bar of the sheet itself (it can be reached by scrolling);
 *     - the sheet's own colour goes on to the bottom edge of the screen;
 *     - the space under the last thing is the same with no bar, a gesture bar and a 3-button bar (no big empty space).
 *   b137: every screen also at Small, Normal and Large text, in Bangla and in English, scrolled to its top and to its
 *   end (a 32px status bar): no text or button that can really be seen starts inside the status bar; a layer that
 *   fills the height also fills the width, 0 to the screen's width; no text or button that can be seen passes the left
 *   or the right edge (a row made to scroll sideways may). The app is kept unlocked; a screen that did not open is a failure.
 *   The sale sheet: every kind of entry, every size, both languages, light and dark, two text sizes; a tap on the
 *   middle of "Hide" / "Delete" reaches that button. With the keyboard up (a short screen, no inset) no extra gap.
 *   node test/b132.js            (ONLY=name,name: some screens · RUNS=2: only the first two rounds · LIST=1: print each one's numbers)
 *   The app's own functions are opened by name: the test build is made with a hook that lists them in window.__all —
 *   in the built test page only; nothing of it is in the app's files.
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');
const { payload } = require('./fixtures/banglaqr.js');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-132-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const J = JSON.stringify, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean), LIST = !!process.env.LIST;
const DAY = 86400000, TOP = 32, GAP = 8;

// ---- the screens: [name, what to run in the page (A: the app's functions, H: helpers, X: the seeded ids), options]
//      opt.at: the box that is looked at (else the top dialog, or the whole page) · opt.page: a page, not a sheet
const SHEETS = [
  ['home', 'await H.tab("counter")', { page: 1 }],
  ['khata list', 'await H.tab("khata")', { page: 1 }],
  ['reports', 'await H.tab("reports"); await H.wait("#v-reports .rep-sales")', { page: 1 }],
  ['all expenses', 'await H.tab("reports"); await H.wait("#v-reports .rep-sales"); A.openExpenses(); await H.wait("#v-expenses .xp-r")', { page: 1 }],
  ['history', 'await H.tab("reports"); A.openHistory(); await H.wait("#hvList [data-he]")', { page: 1 }],
  ['voice notes', 'A.openNotes(); await H.sl(500)', { page: 1 }],
  ['khata page', 'await H.khata(X.rahim)', { page: 1 }],
  ['customer report', 'await H.khata(X.rahim); S.custView = "report"; A.renderDetail(); await H.sl(300)', { page: 1 }],
  ['settings', 'S.settingsOpen = false; await H.tab("settings")', { page: 1 }],
  ...['account', 'see', 'feel', 'look', 'about', 'help', 'shop', 'pay', 'products', 'suppliers', 'cameras', 'privacy', 'staff', 'sms', 'printer', 'backup', 'activity', 'reorder', 'remind', 'summary', 'background', 'recordings', 'voicenotes', 'khrules']
    .map((k) => [`settings: ${k}`, `H.native(${/^(background|recordings)$/.test(k)}); if (${J(k)} !== "pay" && !A.settingsTabs().some((x) => x[0] === ${J(k)})) return "skip"; S.settingsTab = ${J(k)}; S.settingsOpen = true; await H.tab("settings"); await H.sl(500); H.native(false)`, { page: 1 }]),

  ['sale sheet (tapped on Home)', 'await H.tab("counter"); await H.wait("#fdList [data-fid]"); H.click(`#fdList [data-fid="${X.cash}"]`); await H.wait(".ed2")'],
  ['full details', 'await H.tab("counter"); A.txFull(X.long); await H.wait(".txf-wrap")', { at: '.txf-wrap' }],
  ['full details of a cash sale', 'await H.tab("counter"); A.txFull(X.cash); await H.wait(".txf-wrap")', { at: '.txf-wrap' }],
  ['delete: are you sure', 'A.txDeleteSheet(X.baki); await H.wait(".txd")'],
  ['delete: the PIN', 'A.txDeleteSheet(X.baki); await H.wait(".txd"); H.click("#txdYes"); await H.wait(".txv")'],
  ['delete (old sheet)', 'A.voidSheet(await H.call("svc.entryDetail", { id: X.baki }))'],
  ['hidden: bring back bar', 'await H.tab("counter"); A.actBar("লুকানো হয়েছে", () => {}, 60000)', { at: '.act-bar', bar: 1 }],
  ['select many: the bar', 'await H.tab("counter"); await H.wait("#fdList [data-fid]"); A.selStart("home", X.cash); await H.sl(300)', { page: 1 }],
  ['select many: delete', 'await H.tab("counter"); await H.wait("#fdList [data-fid]"); A.selStart("home", X.cash); A.selToggle(X.baki); await H.sl(200); A.selDelete(); await H.wait(".sd")'],
  ['return from a sale', 'A.returnSheet(await H.call("svc.entryDetail", { id: X.long })); await H.wait(".rt-row")'],
  ['return (customer)', 'A.returnDialog(H.c(X.rahim), 50000)'],
  ['edit a sale', 'A.editSaleFlow(await H.call("svc.entryDetail", { id: X.long })); await H.wait(".sell-dock"); await H.sl(600)'],

  ['sell', 'H.click("#nav .sellfab"); await H.wait("#sellCash"); await H.sl(600)'],
  ['sell with a bill', 'A.saleDialog(H.c(X.rahim), H.lines(9)); await H.wait(".sell-dock"); await H.sl(700)'],
  ['sell: whose baki', 'A.saleDialog(H.c(X.rahim), H.lines(2)); await H.wait("#sellCustBtn"); await H.sl(600); H.click("#sellCustBtn"); await H.wait(".who-wrap")', { at: '.who-wrap' }],
  ['whose baki, with a new name', 'A.saleDialog(H.c(X.rahim), H.lines(2)); await H.wait("#sellCustBtn"); await H.sl(600); A.whoPicker(H.f(), { baki: true, amount: 5000, onPick() {}, onQuick() {}, onNew() {} }); await H.wait(".who-wrap")', { at: '.who-wrap' }],
  ['sell: some money given', 'A.saleDialog(H.c(X.rahim), H.lines(2)); await H.wait("#sellPart"); await H.sl(600); H.click("#sellPart"); await H.wait(".gp-wrap")', { at: '.gp-wrap' }],
  ['sell: over the limit', 'A.saleDialog(H.c(X.rahim), H.lines(2)); await H.wait(".sell-dock"); await H.sl(600); A.limitSheet(H.f(), { name: "রহিম স্টোর", owes: 500000, add: 10000, limit: 400000, after: 510000, over: 110000, blocked: true }, { cash() {}, anyway() {} })', { at: '.lim-wrap' }],
  ['sell: throw it away', 'A.saleDialog(H.c(X.rahim), H.lines(3)); await H.wait(".sell-dock"); await H.sl(600); H.d().querySelector(".sheet-x, .sh-x, [data-close]").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 })); H.click("#dlg .sheet-x, #dlg .sh-x"); await H.wait(".dc-wrap")', { at: '.dc-wrap' }],
  ['kept bills', 'A.heldDialog()'],

  ['baki received', 'A.receiveBakiDialog(); await H.wait(".who-wrap"); await H.sl(300)'],
  ['payment', 'A.paymentDialog(H.c(X.rahim), 123400); await H.sl(300)'],
  ['payment message', 'A.payMsgSheet({ amount: 50000, sender: "01712000000", provider: "bkash", trxId: "ABC123", at: Date.now() }); await H.wait(".pm")'],
  ['baki row', 'A.collectSheet({ entryId: X.baki, left: 123400, title: "রহিম স্টোর", sub: "x", customer: H.c(X.rahim), detail() {}, row: { id: X.baki, bk: { left: 123400, customerId: X.rahim } } }); await H.wait(".cs2")'],
  ['nameless baki row', 'A.collectSheet({ entryId: X.quick, left: 5000, title: "লাল জামা", sub: "x", quick: H.c(X.quickC), customer: H.c(X.quickC), detail() {}, row: { id: X.quick, bk: { left: 5000, customerId: X.quickC } } }); await H.wait(".cs2")'],
  ['part payment', 'A.partialSheet({ entryId: X.baki, left: 123400, title: "রহিম স্টোর", customer: H.c(X.rahim) }); await H.wait(".pp")'],
  ['nameless baki', 'A.quickSheet(H.c(X.quickC))'],
  ['nameless baki: details', 'A.quickDetails(H.c(X.quickC))'],
  ['saved: big card', 'A.savedConfirm({ kind: "baki", customerId: X.rahim, amount: 5000, entryId: X.baki, undo() {} }); await H.wait("#savedDlg"); H.d2().dispatchEvent(new PointerEvent("pointerdown"))', { at: '#savedDlg' }],
  ['saved payment: big card', 'A.savedConfirm({ kind: "pay", customerId: X.rahim, amount: 5000, method: "cash", entryId: X.baki, undo() {} }); await H.wait("#savedDlg"); H.d2().dispatchEvent(new PointerEvent("pointerdown"))', { at: '#savedDlg' }],
  ['undo bar', 'await H.tab("counter"); A.toastUndo("✓ জমা হয়েছে ৳৫০০", () => {}, 60000); document.querySelector("#toasts .toast").style.animation = "none"', { at: '#toasts', bar: 1 }] /* (it fades by itself after 2.5 s: kept up while it is looked at) */,

  ['new expense', 'A.expenseDialog(); await H.wait(".xf")'],
  ['edit an expense', 'A.expenseDialog((await H.call("svc.listExpenses", { from: 0 }))[0]); await H.wait(".xf")'],
  ['an expense', 'A.expDetail((await H.call("svc.listExpenses", { from: 0 }))[0]); await H.wait(".xd")'],
  ['date range', 'A.rangeSheet(); await H.wait(".rg-grid")'],
  ['history: dates', 'await H.tab("reports"); A.openHistory(); await H.wait("#hvList [data-he]"); A.histCalendar()'],
  ['history: staff', 'await H.tab("reports"); A.openHistory(); await H.wait("#hvList [data-he]"); A.histStaffPick()'],
  ['buying prices', 'await H.tab("reports"); await H.wait("#v-reports .rep-sales"); A.costSheet(); await H.wait(".kd")'],
  ['today in short', 'A.daySummaryDialog(); await H.dlg()'],
  ['close the day', 'A.closeDayDialog(); await H.wait(".cd-sheet")'],
  ['close the day (closed)', 'A.closeDayDialog(X.closedDay); await H.wait(".cd-sheet")'],

  ['add product', 'A.productForm(null, {}); await H.wait(".pf")', { at: 'dialog.pf-dlg' }],
  ['edit product', 'A.productForm(S.products[0] || (await H.call("svc.listProducts", {}))[0], {}); await H.wait(".pf")', { at: 'dialog.pf-dlg' }],
  ['add products: how', 'A.addProductsChooser(); await H.wait(".ach-sheet")'],
  ['type name and price', 'A.quickAddDialog(); await H.wait(".qa-body")'],
  ['common products', 'A.starterDialog(); await H.wait(".sp-body")'],
  ['scan many', 'A.scanManyDialog({ noCamera: true }); await H.wait(".sm-body")'],
  ['scan many (camera)', 'A.scanManyDialog(); await H.wait(".sm-body"); await H.sl(400)'],
  ['product scan', 'A.scanProduct({ simple: true }); await H.wait(".pscan-dlg"); await H.sl(700)', { at: '.pscan-dlg' }],
  ['product scan (old)', 'A.scanProduct({}); await H.wait(".pscan-dlg"); await H.sl(700)', { at: '.pscan-dlg' }],
  ['barcode sheet', 'A.barcodeSheet(); await H.wait(".pfb")', { at: 'dialog.pfb-dlg' }],
  ['barcode scan (page)', 'A.pageScan(); await H.wait("dialog.scan-dlg"); await H.sl(300)', { at: 'dialog.scan-dlg' }],
  ['why the camera', 'localStorage.removeItem("fl.camWhy"); A.cameraReason(); await H.wait(".camwhy-dlg")', { at: '.camwhy-dlg' }],

  ['new customer', 'A.newCustomerSheet(); await H.wait(".knp")'],
  ['new customer, paper khata', 'A.newCustomerSheet(null, { paper: true }); await H.wait(".knp")'],
  ['register', 'A.registerDialog(null, true)'],
  ['edit customer', 'A.editDialog((await H.cd(X.rahim)).customer)'],
  ['customer details', 'A.customerInfoSheet(await H.cd(X.rahim)); await H.wait(".ci")'],
  ['customer photo: take', 'A.customerCamera(); await H.wait(".cph"); await H.sl(500)', { at: 'dialog.cph' }],
  ['customer photo: choose', 'A.photoView(H.c(X.rahim)); await H.sl(500)', { at: 'dialog.cp-dlg' }],
  ['customer photo: see', 'A.photoView((await H.cd(X.salma)).customer); await H.sl(500)', { at: 'dialog.cp-dlg' }],
  ['all pages', 'await H.khata(X.rahim); A.kpAllPages(); await H.wait(".kpa")'],
  ['opening balance', 'A.openingSheet(H.c(X.rahim)); await H.wait(".ko")'],
  ['a khata line', 'A.lineSheet(X.baki, null); await H.wait(".kle")'],
  ['what was changed', 'await H.khata(X.rahim); A.lineHistorySheet(H.c(X.rahim)); await H.wait(".klh")'],
  ['give every page a number', 'H.c(X.nophone).page_no = null; A.giveAllPages(); await H.wait(".ga")'],
  ['call: no number', 'A.khCall(H.c(X.nophone)); await H.wait(".kp-ask")'],
  ['after a call', 'A.afterCallSheet(H.c(X.rahim)); await H.wait("#callSheet")', { at: '#callSheet' }],
  ['adjust', 'A.adjustDialog(H.c(X.rahim))'],
  ['money back', 'A.changeBackDialog(H.c(X.rahim), 5000)'],
  ['promise', 'A.promiseDialog(H.c(X.rahim), await H.cd(X.rahim))'],
  ['limit', 'A.limitDialog(H.c(X.rahim))'],
  ['not this person', 'A.notThisPersonDialog(H.c(X.rahim))'],
  ['add face', 'A.addFaceDialog(H.c(X.rahim))'],
  ['reminder', 'A.remindSheet(H.c(X.rahim)); await H.wait(".rms")'],
  ['reminders: allow', 'A.rmAskSheet(); await H.wait(".rmask")'],
  ['reminders today', 'A.rmTodayScreen(); await H.wait(".rts")'],
  ['message', 'A.smsDialog(H.c(X.rahim)); await H.dlg()'],
  ['message (offline)', 'A.reminderDialogOffline(H.c(X.rahim)); await H.dlg()'],
  ['statement', 'A.statementDialog(H.c(X.rahim), await H.cd(X.rahim)); await H.sl(500)'],
  ['share khata', 'A.shareKhataDialog(H.c(X.rahim)); await H.sl(500)'],
  ['send page', 'A.pageSendSheet(H.c(X.rahim)); await H.wait("#kpsPrev img", 20000)'],
  ['print page', 'A.kpPrintSheet(H.c(X.rahim), await H.cd(X.rahim)); await H.wait(".kpr")'],

  ['payment QR result', 'A.qrResult({ text: X.qr }, () => {}); await H.wait(".qrr"); await H.sl(400)', { at: 'dialog.imp-dlg' }],
  ['payment QR camera', 'A.qrCamera(() => {}); await H.wait(".qr-cam"); await H.sl(300)', { at: 'dialog.pfb-dlg' }],
  ['bring from another app', 'A.importFlow(); await H.wait(".imp")', { at: 'dialog.imp-dlg' }],
  ['bring: screenshots', 'A.importFlow("shots"); await H.wait(".imp")', { at: 'dialog.imp-dlg' }],
  ['bring: a file', 'A.importFlow("file"); await H.wait(".imp")', { at: 'dialog.imp-dlg' }],
  ['bring: check', 'A.importFlow("shots"); await H.wait(".imp"); window.__flImp.st.rows = A.impPrep(H.imp(14), "shots"); window.__flImp.show("check"); await H.sl(300)', { at: 'dialog.imp-dlg' }],
  ['bring: one row', 'A.impEdit({ name: "রহিম", phone: "", amount: 5000 }, () => {}); await H.wait(".imp-ed")'],
  ['bring: remind them', 'A.impRemindList(S.customers.filter((c) => c.due > 0).map((c) => c.id)); await H.wait(".imp-rts")'],

  ['add supplier', 'A.supplierDialog(null)'],
  ['edit supplier', 'A.supplierDialog((await H.call("svc.getSupplier", { id: X.sup })).supplier)'],
  ['supplier page', 'A.supplierLedger(X.sup); await H.wait(".sup-page")'],
  ['supplier: one line', 'const d = await H.call("svc.getSupplier", { id: X.sup }); A.supEntryDialog(d.supplier, d.ledger[0], false, d.owed)'],
  ['pay supplier', 'const d = await H.call("svc.getSupplier", { id: X.sup }); A.paySupplierDialog(d.supplier, d.owed)'],
  ['buy on credit', 'const d = await H.call("svc.getSupplier", { id: X.sup }); A.buyDialog(d.supplier); await H.wait(".buy-body")'],
  ['buy on credit, a long list', 'const d = await H.call("svc.getSupplier", { id: X.sup }); A.buyDialog(d.supplier, { items: H.lines(9).map((l) => ({ name: l.name, qty: 2, cost: 5000 })) }); await H.wait(".buy-body")'],
  ['choose a supplier', 'A.pickSupplierDialog(() => {}); await H.dlg()'],

  ['voice note: recording', 'await A.vnTapRecord(true); await H.wait(".vn-rec")', { after: 'await A.vnStop(true)' }],
  ['voice note: may it use the mic', 'A.openDialog({ sheet: "up", html: `<div class="vn-mic"><span class="vn-mic-ic off"></span><h3>x</h3><p>x</p><button type="button" class="primary big">x</button><button type="button" class="linkish" data-close>x</button></div>` })'],
  ['a voice note', 'A.openNotes(); await H.sl(300); const b = document.querySelector("#v-notes [data-vn], #v-notes .vnl-row"); if (!b) return "skip"; b.click(); await H.sl(400)', { page: 1 }],
  ['order of the list', 'await H.tab("counter"); A.feedSortSheet(); await H.wait(".fs-sheet")'],
  ['menu (≡)', 'await H.khata(X.rahim); await H.sl(900); A.openHdrSheet(); await H.wait("#hmWrap")', { at: '#hmWrap' }],
  ['PIN', 'A.askPin("পিন", async () => {}); await H.dlg()'],
  ['change password', 'A.changePasswordDialog()'],
  ['licence key', 'A.keyDialog()'],
  ['log out', 'A.logoutAccountDialog()'],
  ['edit profile', 'A.editProfileDialog()'],
  ['set up', 'A.setupSheet()'],
  ['help', 'A.openHelp()'],
  ['forgot password', 'A.forgotSheet()'],
  ['statistics', 'window.FL_STATS = { url: "x" }; localStorage.removeItem("fl.statsNoticed"); A.statsNotice(); window.FL_STATS = null; await H.dlg()'],
  ['⋯ menu of the customer card', 'await H.khata(X.rahim); S.custView = "report"; A.renderDetail(); await H.sl(300); const m = document.querySelector(`#v-customers .menu [data-act="menu"]`); if (!m || !m.offsetHeight) return "skip"; m.click(); await H.sl(300)', { at: '.menu.open .menu-list' }],
  ['new version', 'A.updateDialog({ size: 31000000, build: 999, name: "b999" }, {}, { build: 131 })'],
  ['find cameras', 'A.scanDialog({}, () => {})'],
  ['backup password', 'A.cloudPasswordDialog(true, async () => {})'],
  ['lock data', 'A.vaultEnableDialog()'],
  ['recovery code', 'A.showRecoveryCode("ABCD-EFGH-JKLM-NPQR")'],
  ['change passcode', 'A.vaultChangeDialog()'],
  ['unlock data', 'A.vaultDisableDialog()'],
  ['usage question', 'await H.tab("counter"); H.usage()', { at: '#usageCard', bar: 1 }],
  ['locked: PIN pad', 'await H.call("auth.lock", {}); await A.refreshState(); await H.wait("#lockLayer .pinpad")', { at: '#lockLayer', relock: 1 }],
];

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'জয়তুন স্টোর', ownerName: 'করিম', plan: 'standard', days: 900, maxDevices: 9 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, J({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  // the hook: app.js as the build reads it, with its functions listed in window.__all
  const hook = path.join(TMP, 'hook.js');
  fs.writeFileSync(hook, `const fs=require('fs'),r=fs.readFileSync;fs.readFileSync=function(f,...a){let s=r.call(this,f,...a);if(typeof s==='string'&&/renderer[\\\\/]app\\.js$/.test(String(f))){const n=[...new Set([...s.matchAll(/^  (?:async )?function (\\w+)/gm)].map((m)=>m[1]))];s=s.replace('  window.__fl = {',()=>'  window.__all = {'+n.map((x)=>x+':typeof '+x+'==="function"?'+x+':null').join(',')+'};\\n  window.__nat = (v) => { NATIVE = v; };\\n  window.__fl = {').replace('  const NATIVE = ',()=>'  let NATIVE = ');}return s;};`);
  execFileSync(process.execPath, ['--require', hook, path.join(__dirname, '..', 'build.js')], { stdio: 'ignore', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka', acceptDownloads: true, permissions: ['camera', 'microphone'],
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  let now = ''; // the screen that is up
  const p = await ctx.newPage(), errs = []; global.__errs = errs;
  p.on('pageerror', (e) => /drawImage.*width or height of 0/.test(e.message) || errs.push(`${e.message} (${now})`)); // (that one: the test takes a camera screen away in the middle of a picture)
  p.on('dialog', (d) => d.accept());
  const helpers = '(' + (() => {
    localStorage.setItem('fl.camWhy', '1');
    const H = window.__h = {
      sl: (ms) => new Promise((r) => setTimeout(r, ms)),
      wait: async (q, ms = 6000) => { const t = Date.now(); while (!document.querySelector(q)) { if (Date.now() - t > ms) throw new Error('not there: ' + q); await H.sl(40); } },
      click: (q) => { const e = document.querySelector(q); if (!e) throw new Error('no ' + q); e.click(); },
      d2: () => document.querySelector('#savedDlg'), // (the first touch stops its 8 seconds)
      d: () => document.querySelector('#dlg'), f: () => document.querySelector('#dlgForm'), dlg: () => H.wait('#dlg[open]'),
      call: (n, a) => window.fl.call(n, a || {}), c: (id) => window.__fl.S.byId.get(id), cd: (id) => H.call('svc.getCustomer', { id }),
      tab: async (x) => { window.__all.setTab(x); await H.sl(350); },
      khata: async (id) => { await H.tab('khata'); window.__fl.rmOpen('cust:' + id); await H.wait('#kpg #kpgBar'); await H.sl(400); },
      lines: (n) => Array.from({ length: n }, (_, i) => ({ name: 'পণ্য ' + (i + 1), qty: 1 + (i % 3), price: 5000 + i * 100 })),
      imp: (n) => Array.from({ length: n }, (_, i) => ({ name: 'মানুষ ' + (i + 1), phone: '0171' + (3000000 + i), amount: 10000 + i * 100 })),
      native: (v) => window.__nat(v), // (the two settings pages that only the phone has)
      usage: () => { const e = document.createElement('div'); e.className = 'usage-card'; e.id = 'usageCard'; e.innerHTML = '<p>?</p><div class="uc-btns"><button type="button" class="uc-yes">1</button><button type="button">2</button></div>'; document.body.appendChild(e); },
      /** everything away: the sheets, the layers over them, the selection */
      drop: () => {
        const A = window.__all, S = window.__fl.S;
        document.querySelectorAll('dialog').forEach((d) => { d._beforeClose = null; if (d.id !== 'dlg' && d.__close) { try { d.__close(true); } catch (e) { /* */ } } try { if (d.open) d.close(); } catch (e) { /* */ } if (d.id !== 'dlg' && d.id !== 'zoomDlg') d.remove(); });
        document.querySelectorAll('.who-wrap, .gp-wrap, .dc-wrap, .lim-wrap, #callSheet, #hmWrap, #usageCard, .act-bar, .vn-hidebar, #toasts > *, .txf-wrap, .feel-ov').forEach((e) => { if (e.__close && e.classList.contains('txf-wrap')) { try { e.__close(); } catch (x) { /* */ } } e.remove(); });
        if (S.sel) A.selEnd(); S.custView = null; localStorage.setItem('fl.camWhy', '1');
        document.querySelectorAll('.menu.open').forEach((e) => e.classList.remove('open'));
      },
    };
    /** b137: the status bar, the width, the two edges — of everything that can really be seen, scrolled to its top or as it is */
    H.edges = (top) => {
      const HH = innerHeight, WW = innerWidth, cs = (e) => getComputedStyle(e), it = parseFloat(cs(document.documentElement).getPropertyValue('--safe-area-inset-top')) || 0, out = new Set();
      const ds = [...document.querySelectorAll('dialog[open]')], top1 = ds[ds.length - 1], all = [...document.body.querySelectorAll('*')].filter((e) => !/^(SCRIPT|STYLE|TEMPLATE)$/.test(e.tagName) && !e.closest('svg *') && e.getClientRects().length);
      if (top) for (const e of (top1 || document.body).querySelectorAll('*')) if (e.scrollTop > 0 && e.tagName !== 'TEXTAREA') e.scrollTop = 0;
      const st = document.createElement('style'); st.textContent = '*{pointer-events:auto!important}'; document.head.appendChild(st); // (a hint that takes no taps is seen too)
      const name = (e) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}.${String(e.className && e.className.baseVal === undefined ? e.className : '').trim().replace(/\s+/g, '.').slice(0, 26)} "${(e.innerText || e.value || '').trim().replace(/\s+/g, ' ').slice(0, 24)}"`;
      const clear = (e) => { const s = cs(e), m = /rgba?\(([^)]+)\)/.exec(s.backgroundColor), a = m ? (m[1].split(',').length > 3 ? parseFloat(m[1].split(',')[3]) : 1) : 0; return (a < 0.6 && s.backgroundImage === 'none' && !/^(IMG|VIDEO|CANVAS|INPUT|TEXTAREA|SELECT)$/.test(e.tagName)) || s.opacity === '0'; };
      const seenAt = (e, x, y) => { if (x < 0 || y < 0 || x >= WW || y >= HH) return false; for (const h of document.elementsFromPoint(x, y)) { if (h === e || e.contains(h)) return true; if (!h.contains(e) && !clear(h)) return false; if (h.contains(e)) return false; } return false; };
      const vis = (e) => { const s = cs(e); return s.visibility !== 'hidden' && (!e.checkVisibility || e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })); };
      // what its boxes leave of it; a box that itself reaches the screen's edge (or passes it) does not excuse a cut; a row that scrolls sideways does
      const part = (e, r, own) => {
        let t = r.top, b = r.bottom, l = r.left, q = r.right, side = false;
        if (own || cs(e).position !== 'fixed') for (let a = own ? e : e.parentElement; a && a !== document.body; a = a.parentElement) { // (own: a text is cut by its own box too)
          const s = cs(a), k = a.getBoundingClientRect();
          if (/auto|scroll/.test(s.overflowX) && a.scrollWidth > a.clientWidth + 1 && a.scrollHeight <= a.clientHeight + 1 && a.tagName !== 'DIALOG' && a.tagName !== 'FORM') side = true; // (a list that scrolls down must not be too wide)
          if (s.overflowY !== 'visible') { t = Math.max(t, k.top); b = Math.min(b, k.bottom); }
          if (s.overflowX !== 'visible') { if (k.left > 1) l = Math.max(l, k.left); if (k.right < WW - 1) q = Math.min(q, k.right); }
          if (s.position === 'fixed' || a.tagName === 'DIALOG') break;
        }
        return { t, b, l, q, side };
      };
      const judge = (e, r, what) => {
        if (r.width < 2 || r.height < 2 || r.bottom <= 1 || r.top >= HH || r.right <= 1 || r.left >= WW - 1) return; if (r.top >= it - 0.6 && r.left >= -1 && r.right <= WW + 1) return; const c = part(e, r, what === 'text'); if (c.b - c.t < 3 || c.q - c.l < 3) return;
        const hi = c.t < it - 0.6 && r.top < it - 0.6, lf = !c.side && c.l < -1, rt = !c.side && c.q > WW + 1; if (!hi && !lf && !rt) return;
        const L = Math.max(1, c.l), Q = Math.min(WW - 1, c.q), T = Math.max(1, c.t), B = Math.min(HH - 1, c.b), my = hi ? Math.min((T + B) / 2, (T + Math.min(B, it)) / 2) : (T + B) / 2;
        if (![0.5, 0.15, 0.85].some((f) => seenAt(e, L + (Q - L) * f, my))) return;
        if (hi) out.add(`${name(e)} ${what} in the status bar (starts ${c.t.toFixed(0)}, bar ${it})`);
        if (lf) out.add(`${name(e)} ${what} passes the left edge (${c.l.toFixed(0)})`); if (rt) out.add(`${name(e)} ${what} passes the right edge (${c.q.toFixed(0)} of ${WW})`);
      };
      for (const e of all) {
        const q0 = e.getBoundingClientRect(); if (q0.top >= it && q0.left >= 0 && q0.right <= WW && e.scrollWidth <= e.clientWidth + 1) continue; // (nothing of it can be wrong)
        if (!vis(e)) continue; const s = cs(e);
        if ((s.position === 'fixed' || s.position === 'absolute' || (e.tagName === 'DIALOG' && e.open)) && e.tagName !== 'VIDEO' && e.tagName !== 'IMG' && e.tagName !== 'CANVAS') { const r = e.getBoundingClientRect(); if (r.top <= 1 && r.bottom >= HH - 1 && r.width > WW * 0.5 && (Math.abs(r.left) > 1 || Math.abs(r.right - WW) > 1)) out.add(`${name(e)} fills the height but not the width: ${r.left.toFixed(0)} to ${r.right.toFixed(0)} of ${WW}`); }
        if (/^(BUTTON|INPUT|SELECT|TEXTAREA|A|SUMMARY)$/.test(e.tagName) || e.getAttribute('role') === 'button') judge(e, e.getBoundingClientRect(), '');
        for (const k of e.childNodes) if (k.nodeType === 3 && k.data.trim()) { const g = document.createRange(); g.selectNodeContents(k); for (const r of g.getClientRects()) judge(e, r, 'text'); }
      }
      st.remove(); return [...out];
    };
    /** scrolled to its end: what can be seen, each clipped to what its scrolling boxes show */
    H.look = (at, page) => {
      const ds = [...document.querySelectorAll('dialog[open]')], hit = document.elementFromPoint(innerWidth / 2, innerHeight - 70), HH = innerHeight, WW = innerWidth;
      const root = at ? [...document.querySelectorAll(at)].pop() : (hit && hit.closest('dialog[open]')) || ds[ds.length - 1] || document.body;
      if (!root) return { none: true };
      const cs = (e) => getComputedStyle(e), sc = [root, ...root.querySelectorAll('*')].filter((e) => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(cs(e).overflowY) && e.tagName !== 'TEXTAREA');
      for (const e of sc) e.scrollTop = e.scrollHeight;
      const clip = (e) => {
        const r = e.getBoundingClientRect(); let t = r.top, b = r.bottom, l = r.left, q = r.right;
        if (cs(e).position !== 'fixed') for (let a = e.parentElement; a && a !== document.documentElement; a = a.parentElement) {
          const s = cs(a); if (/auto|scroll|hidden|clip/.test(s.overflowY + s.overflowX) && a !== document.body) { const k = a.getBoundingClientRect(); t = Math.max(t, k.top); b = Math.min(b, k.bottom); l = Math.max(l, k.left); q = Math.min(q, k.right); }
          if (s.position === 'fixed') break;
        }
        return { e, r, t, b, l: Math.max(0, l), q: Math.min(WW, q) };
      };
      const shown = (e) => e.offsetWidth && e.offsetHeight && cs(e).visibility !== 'hidden' && (!e.checkVisibility || e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) && cs(e).pointerEvents !== 'none';
      const name = (e) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}.${String(e.className && e.className.baseVal === undefined ? e.className : '').trim().replace(/\s+/g, '.').slice(0, 26)} "${(e.innerText || e.value || '').trim().replace(/\s+/g, ' ').slice(0, 18)}"`;
      const on = (x) => [[.5, .5], [.12, .5], [.88, .5], [.5, .85]].some(([fx, fy]) => { const h = document.elementFromPoint(x.l + (x.q - x.l) * fx, Math.min(HH - 1, x.t + (x.b - x.t) * fy)); return h && (h === x.e || x.e.contains(h) || (h.contains(x.e) && h.tagName === 'LABEL')); });
      const all = [...root.querySelectorAll('button, input:not([type=hidden]), select, textarea, a, summary, [role="button"]')].filter(shown).map(clip).filter((x) => x.q - x.l > 4);
      const vis = all.filter((x) => x.b - x.t > 4 && x.b > 0 && x.t < HH), seen = vis.filter(on);
      const cs2 = cs(document.documentElement), n = (k) => parseFloat(cs2.getPropertyValue('--safe-area-inset-' + k)) || 0, ib = n('bottom'), it = n('top');
      const nav = root === document.body && document.querySelector('.sidebar'), inNav = (e) => nav && nav.contains(e);
      const low = seen.filter((x) => !inNav(x.e) && x.b > HH - ib - 8 + 0.6).map((x) => `${name(x.e)} ends ${x.b.toFixed(0)}`);
      const navLow = seen.filter((x) => inNav(x.e)).map((x) => x.b);
      const high = page ? [] : seen.filter((x) => x.t < it - 0.6 && x.r.top < it - 0.6).map((x) => `${name(x.e)} starts ${x.t.toFixed(0)}`);
      // text under the bar
      const words = [...root.querySelectorAll('*')].filter((e) => !inNav(e) && [...e.childNodes].some((k) => k.nodeType === 3 && k.data.trim()) && shown(e)).map(clip).filter((x) => x.b - x.t > 4 && x.b > 0 && x.t < HH && x.q - x.l > 4 && on(x));
      const text = words.filter((x) => x.b > HH - ib + 0.6 && !seen.some((y) => y.e.contains(x.e))).map((x) => `${name(x.e)} text ends ${x.b.toFixed(0)}`);
      // the last control of each scrolling box, hidden under a bar of the sheet itself
      const cover = [];
      for (const s of sc) { const k = vis.filter((x) => s.contains(x.e) && !x.e.closest('.dlg-foot')); const z = k[k.length - 1]; if (z && !on(z)) { const h = document.elementFromPoint((z.l + z.q) / 2, Math.min(HH - 1, (z.t + z.b) / 2)); if (h && root.contains(h) && !z.e.contains(h) && !/^(fixed)$/.test(cs(h).position)) {
        // (b137: a day's heading that stays at the TOP of the list, and something without controls is the last thing in it: a little way back the control is there)
        const head = h.closest('.hv-dh'); let back = false; if (head) { const y = s.scrollTop; s.scrollTop = y - 80; back = on(clip(z.e)); s.scrollTop = y; }
        if (!back) cover.push(`${name(z.e)} under ${name(h)}`); } } }
      // the colour at the bottom edge, and just above the bar
      const col = (x, y) => { for (let e = document.elementFromPoint(x, y); e; e = e.parentElement) { const s = cs(e), m = /rgba?\(([^)]+)\)/.exec(s.backgroundColor), a = m && m[1].split(',').length > 3 ? parseFloat(m[1].split(',')[3]) : 1; if (s.backgroundImage !== 'none') return 'img ' + s.backgroundImage.slice(0, 60); if (a > 0.98) return s.backgroundColor; if (a > 0.02) return s.backgroundColor + '…'; } return 'none'; };
      const box = root === document.body ? null : root.getBoundingClientRect();
      const colour = ib && root !== document.body ? [col(WW / 2, HH - 1), col(WW / 2, HH - ib - 2)] : null;
      const lastB = Math.max(...seen.filter((x) => !inNav(x.e)).map((x) => x.b), ...words.map((x) => x.b));
      const topOf = root === document.body || page ? null : Math.min(...seen.map((x) => x.t));
      const low1 = seen.filter((x) => !inNav(x.e)).sort((x, y) => y.b - x.b)[0];
      return { last: low1 ? name(low1.e) : '', root: root === document.body ? 'body' : name(root).slice(0, 40), n: seen.length, low, navLow: navLow.length ? Math.max(...navLow) : 0, high, text, cover, colour, foot: box ? Math.round(box.bottom) : 0, gap: Math.round((HH - ib - lastB) * 10) / 10, top: topOf, scrolls: sc.length };
    };
  }).toString() + ')()';
  await ctx.addInitScript({ content: helpers });
  await p.goto('file://' + APP);
  await p.waitForSelector('.lang-card', { timeout: 60000 }); await p.click('.lang-card[data-pick="bn"]'); await p.click('#langGo');
  const X = await p.evaluate(async (DAY) => {
    const f = window.fl.call, real = Date.now, at = async (ago, n, a) => { Date.now = () => real() - ago; try { return await f(n, a); } finally { Date.now = real; } }, id = (r) => r.id || r.entryId;
    await f('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await f('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: 'জয়তুন স্টোর' });
    await f('local.set', { confirmAfterSave: false, speakAloud: false }); await f('usage.set', { on: false }).catch(() => {});
    const names = ['রহিম স্টোর', 'সালমা বেগম', 'হাসান মিয়া', 'করিম উদ্দিন', 'জামাল হোসেন', 'আয়েশা আক্তার', 'রফিক মিয়া', 'মনির হোসেন', 'শফিকুল ইসলাম', 'নাসরিন সুলতানা', 'কামাল পাশা', 'জাহিদ হাসান'], ids = [];
    for (let i = 0; i < names.length; i++) { const c = await f('svc.createCustomer', { name: names[i], phone: '0171' + (2000000 + i), pageNo: i < 9 ? 60 + i : undefined }); ids.push(c.id); await at((i + 2) * DAY, 'svc.createSale', { customerId: c.id, items: [{ name: 'চাল', qty: 1, price: 123400 + i * 1000 }], paid: 0 }); }
    const X = { rahim: ids[0], salma: ids[1] };
    X.nophone = (await f('svc.createCustomer', { name: 'ফোন নেই' })).id;
    for (const [n, pr] of [['সাবান', 6000], ['মধু', 45000], ['চিনি', 13500], ['লবণ', 4000]]) await f('svc.saveProduct', { name: n, price: pr, cost: n === 'সাবান' ? 5000 : undefined, unit: 'pcs' });
    for (let i = 0; i < 12; i++) await at(i * 3600e3, 'svc.addExpense', { amount: 5000 + i * 100, category: ['Rent', 'Salary', 'Tea/Snacks'][i % 3], note: 'ক' + i });
    const s = await f('svc.saveSupplier', { name: 'আকিজ ডিলার', phone: '01812345678' }); X.sup = s.id || s.supplier.id;
    for (let i = 0; i < 8; i++) await at(i * DAY + 1000, 'svc.createPurchase', { supplierId: X.sup, items: [{ name: 'বিস্কুট', qty: 10, cost: 5000 }], paid: 0 }).catch((e) => { X.supErr = e.message; });
    X.long = id(await f('svc.createSale', { customerId: X.rahim, items: Array.from({ length: 15 }, (_, i) => ({ name: 'পণ্য নম্বর ' + (i + 1), qty: 1, price: 5000 + i * 100 })), paid: 0 }));
    X.part = id(await f('svc.createSale', { customerId: X.rahim, items: [{ name: 'ডাল', qty: 1, price: 14000 }], paid: 4000, method: 'cash' }));
    X.pay = id(await f('svc.createPayment', { customerId: X.rahim, amount: 5000, method: 'cash' }));
    X.ret = id(await f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'তেল', qty: 2, price: 9000 }], paid: 18000, method: 'cash' }));
    X.void = id(await f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'আটা', qty: 1, price: 6000 }], paid: 6000, method: 'cash' }));
    X.hid = id(await f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'ডিম', qty: 12, price: 1200 }], paid: 14400, method: 'cash' }));
    await f('tx.hideMany', { entryIds: [X.hid], hidden: true });
    const q = await f('svc.createQuickBaki', { items: [{ name: 'চা', qty: 1, price: 5000 }], paid: 0, tag: 'লাল জামা' }); X.quick = id(q); X.quickC = q.customerId || (q.customer && q.customer.id) || '';
    X.baki = id(await f('svc.createSale', { customerId: X.salma, items: [{ name: 'চাল', qty: 1, price: 123400 }], paid: 0 }));
    X.cash = id(await f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'বিস্কুট', qty: 1, price: 6500 }], paid: 6500, method: 'cash' }));
    return X;
  }, DAY);
  X.qr = payload();
  await p.evaluate(async () => { await window.fl.call('svc.createVoiceNote', { id: 'vn-132', ms: 4000 }); });
  await sleep(2500); await p.goto('file://' + APP);
  await p.waitForFunction(() => /কাউন্টারে কে আছেন|Who is (at|using) the counter/.test(document.body.innerText) || document.querySelector('.pinpad') || document.querySelector('#homeReceive'), null, { timeout: 60000 });
  const pin = async () => { for (const k of ['1', '2', '3', '4', 'ok']) await p.evaluate((x) => { const a = [...document.querySelectorAll(`.pinpad [data-k="${x}"]`)]; a[a.length - 1].click(); }, k); await sleep(500); };
  if (!(await p.$('.pinpad')) && !(await p.$('#homeReceive'))) { await p.getByText('করিম', { exact: true }).first().click(); await p.waitForSelector('.pinpad'); }
  if (await p.$('.pinpad')) await pin();
  await p.waitForSelector('#homeReceive', { timeout: 30000, state: 'attached' }); await sleep(1500);
  X.quickC = X.quickC || (await p.evaluate(() => (window.__fl.S.customers.find((c) => c.quick) || {}).id));
  if (X.supErr) throw new Error('seed: ' + X.supErr);
  // the returned and the cancelled one, and a closed day, as the shop's own data
  const E = await p.evaluate(async ([X, DAY]) => {
    const f = window.fl.call, out = {}; const tr = async (k, n, a) => { try { out[k] = await f(n, a); } catch (e) { out[k + 'Err'] = e.message; } };
    await tr('ret', 'svc.returnItems', { saleId: X.ret, lines: [{ line: 0, qty: 1 }], refund: true }); await tr('void', 'svc.voidEntry', { entryId: X.void, reason: 'ভুল' });
    const day = new Date(Date.now() + 6 * 36e5 - DAY).toISOString().slice(0, 10); await tr('close', 'svc.closeDay', { day, counted: 5000, opening: 0 }); out.day = day; return out;
  }, [X, DAY]);
  X.closedDay = E.day;
  if (E.retErr || E.voidErr || E.closeErr) console.log('  (seed)', J({ r: E.retErr, v: E.voidErr, c: E.closeErr }));

  const setTS = async (ts, w, h, lang, theme) => { await p.setViewportSize({ width: w, height: h }); await p.evaluate(async ([a, l, th]) => { await window.fl.call('local.set', { textSize: a, lang: l, theme: th }); }, [ts, lang, theme]); await sleep(900); };
  const insets = (b, t = TOP) => p.evaluate(([t, b]) => { const s = document.documentElement.style; s.setProperty('--safe-area-inset-top', t + 'px'); s.setProperty('--safe-area-inset-right', '0px'); s.setProperty('--safe-area-inset-bottom', b + 'px'); s.setProperty('--safe-area-inset-left', '0px'); window.dispatchEvent(new Event('resize')); }, [t, b]);
  const drop = () => p.evaluate(() => window.__h.drop());
  const settle = () => p.evaluate(() => new Promise((r) => { const t = Date.now(), go = () => { const a = document.getAnimations().filter((x) => x.playState === 'running' && x.effect && x.effect.getComputedTiming().iterations !== Infinity); if (!a.length || Date.now() - t > 700) requestAnimationFrame(() => requestAnimationFrame(r)); else setTimeout(go, 40); }; setTimeout(go, 60); }));
  /** a screenshot with the phone's three buttons drawn over the bottom bar */
  const shot = async (n, b) => {
    const h = p.viewportSize().height, w = p.viewportSize().width, bar = [w * .22, w * .5, w * .78];
    const url = 'data:image/png;base64,' + (await p.screenshot()).toString('base64');
    const lab = shot.lab || (shot.lab = await (await browser.newContext()).newPage()); await lab.setViewportSize({ width: w, height: h });
    await lab.setContent(`<body style="margin:0"><img src="${url}" style="display:block;width:${w}px"><svg style="position:absolute;left:0;top:${h - b}px" width="${w}" height="${b}"><rect width="${w}" height="${b}" fill="rgba(120,130,150,.35)"/><g fill="none" stroke="#d0021b" stroke-width="2.5"><path d="M${bar[0] - 8} ${b / 2 - 7}v14M${bar[0]} ${b / 2 - 7}v14M${bar[0] + 8} ${b / 2 - 7}v14"/><rect x="${bar[1] - 8}" y="${b / 2 - 8}" width="16" height="16" rx="4"/><path d="M${bar[2] + 5} ${b / 2 - 8}l-9 8 9 8"/></g></svg>`);
    await lab.screenshot({ path: path.join(OUT, `b132-${n.replace(/[^a-z0-9]+/gi, '-')}.png`) });
  };
  const open = (js) => p.evaluate(`(async()=>{const A=window.__all,H=window.__h,S=window.__fl.S,X=${J(X)};try{return await (async()=>{${js}})()||''}catch(e){return 'ERR '+(e.message||e)}})()`);

  /** b137: the app stays unlocked and awake, so that every screen is really looked at */
  const awake = async () => { await p.evaluate(() => document.dispatchEvent(new MouseEvent('mousemove'))); if (await p.evaluate(() => !!(document.querySelector('#lockLayer') || {}).innerHTML)) { relocks++; if (!(await p.$('.pinpad'))) await p.evaluate(() => { const b = [...document.querySelectorAll('#lockLayer button')].find((x) => /করিম/.test(x.textContent)); if (b) b.click(); }); await p.waitForSelector('.pinpad'); await pin(); await p.waitForFunction(() => !(document.querySelector('#lockLayer') || {}).innerHTML); } };
  let relocks = 0; const locked = () => p.evaluate(() => !!(document.querySelector('#lockLayer') || {}).innerHTML);
  /** the page opened afresh: after a hundred screens (cameras, sheets) in one page everything in it is slow, and a tap comes before its sheet is ready */
  const fresh = async () => { await p.goto('file://' + APP); await p.waitForFunction(() => document.querySelector('.pinpad') || document.querySelector('#homeReceive') || /কাউন্টারে কে আছেন|Who is (at|using) the counter/.test(document.body.innerText), null, { timeout: 60000 }); if (!(await p.$('.pinpad')) && !(await p.$('#homeReceive'))) { await p.getByText('করিম', { exact: true }).first().click(); await p.waitForSelector('.pinpad'); } if (await p.$('.pinpad')) await pin(); await p.waitForSelector('#homeReceive', { timeout: 30000, state: 'attached' }); await sleep(900); };
  const edges = async (n, tag, pg = p) => { for (const top of [true, false]) { if (!top) for (let k = 0, h0 = -1; k < 8; k++) { const h = await pg.evaluate(() => { let n = 0; const ds = [...document.querySelectorAll('dialog[open]')]; for (const e of (ds[ds.length - 1] || document.body).querySelectorAll('*')) if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.tagName !== 'TEXTAREA') { e.scrollTop = e.scrollHeight; n += e.scrollHeight; } return n; }); if (h === h0) break; h0 = h; await sleep(80); } /* (a list that draws more rows on the way down: to its real end) */ await sleep(60); for (const x of await pg.evaluate((t) => window.__h.edges(t), top)) bad(n, `${tag} ${top ? 'top' : 'end'}: ${x}`); } };

  const fails = new Map(), bad = (n, m) => { if (!fails.has(n)) { fails.set(n, new Set()); console.log(`  ✗ ${n}: ${m}`); } fails.get(n).add(m); };
  const judge = (n, tag, r, b, o) => {
    if (!r.none && !r.n && !o.page) bad(n, `${tag}: nothing to tap was found`);
    if (r.none) { bad(n, `${tag}: not on the screen`); return; }
    for (const x of r.low) bad(n, `${tag}: ${x} (at most ${p.viewportSize().height - b - GAP})`);
    for (const x of r.high) bad(n, `${tag}: ${x} (status bar ${TOP})`);
    for (const x of r.text) bad(n, `${tag}: ${x}`);
    for (const x of r.cover) bad(n, `${tag}: covered: ${x}`);
    if (r.navLow && r.navLow > p.viewportSize().height - b + 0.6) bad(n, `${tag}: the tabs end ${r.navLow}`);
    if (r.colour && r.foot >= p.viewportSize().height - 1 && r.colour[0] !== r.colour[1] && !o.bar && !/…/.test(r.colour.join())) bad(n, `${tag}: another colour at the bottom edge: ${r.colour.join(' / ')}`);
  };

  // ---------- 1 · the sale sheet ----------
  const KINDS = [['cash', X.cash], ['baki', X.baki], ['part paid', X.part], ['a payment', X.pay], ['hidden', X.hid], ['returned', X.ret], ['cancelled', X.void], ['15 items', X.long]];
  let sheets = 0;
  const SIZES = [[320, 640], [360, 800], [412, 915]];
  if (!ONLY.length || ONLY.includes('sale')) {
    step('the sale sheet: 8 kinds · 3 sizes · Bangla / English · light / dark · small / normal / large text · bars 0, 24, 48');
    for (const lang of ['bn', 'en']) for (const theme of ['light', 'dark']) for (const ts of ['s', 'm', 'l']) for (const [w, h] of SIZES) {
      await setTS(ts, w, h, lang, theme); await insets(48);
      for (const [k, id] of KINDS) {
        await awake(); await drop(); const e = await open(`A.entrySheet(${J(id)}); await H.wait("#dlg[open] .ed2")`); const n = `sale sheet: ${k}`;
        if (e) { bad(n, e); continue; }
        await settle(); const gaps = []; if (await locked()) bad(n, 'the app was locked'); await edges(n, `${w}x${h} ${lang} ${theme} ${ts}`);
        for (const b of [48, 24, 0]) {
          await insets(b); const r = await p.evaluate(() => window.__h.look()); judge(n, `${w}x${h} ${lang} ${theme} ${ts} bar ${b}`, r, b, {}); gaps.push(r.gap); sheets++;
          if (k === '15 items' && !r.scrolls) bad(n, `${w}x${h}: it does not scroll`);
          const tap = await p.evaluate(() => ['#edHide', '#edDel'].map((q) => { const e = document.querySelector('#dlg ' + q); if (!e || !e.offsetHeight) return ''; const r = e.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return h && e.contains(h) ? 'ok' : q + ' is not reached'; }));
          for (const x of tap) if (x && x !== 'ok') bad(n, `${w}x${h} bar ${b}: ${x}`);
          if (k === 'cash' && tap.filter((x) => x === 'ok').length !== 2) bad(n, 'no Hide / Delete');
          if (b === 48 && ts === 'm' && ((w === 360 && theme === 'dark' && lang === 'en') || (k === '15 items' && lang === 'bn' && w === 360))) await shot(`sale-${k}-${lang}-${theme}`, b);
        }
        if (Math.abs(gaps[0] - gaps[2]) > 4 || gaps[2] > 40) bad(n, `${w}x${h} ${ts}: the space under the last button: ${gaps.join(' / ')} (bar 48 / 24 / 0)`);
        if (LIST && w === 360 && lang === 'bn' && theme === 'light') console.log(`    ${k} ${ts}: ${gaps.join(' / ')}`);
      }
    }
    // the keyboard: Android gives a shorter page and no bottom inset
    await setTS('m', 360, 470, 'bn', 'light'); await insets(0);
    await drop(); await open(`A.returnSheet(await H.call("svc.entryDetail", { id: X.long })); await H.wait(".rt-row")`); await settle();
    const r = await p.evaluate(() => window.__h.look()); if (r.gap > 24 || r.low.length) bad('return with the keyboard', `gap ${r.gap} ${r.low.join(' ')}`);
    ok(`${sheets} looks at it`);
  }

  // ---------- 2 · everything else ----------
  const RUNS = [['m', 360, 800, 'bn', 'light'], ['l', 320, 640, 'en', 'dark'], ['s', 360, 800, 'bn', 'dark'], ['s', 320, 640, 'en', 'light'], ['m', 360, 800, 'en', 'dark'], ['l', 320, 640, 'bn', 'light']].slice(0, +process.env.RUNS || 6);
  const list = SHEETS.filter(([n]) => !ONLY.length || ONLY.some((o) => n.includes(o))); let looks = 0; const opened = new Set();
  for (const [ts, w, h, lang, theme] of RUNS) {
    const tag = `${w}x${h} ${lang} ${theme} ${ts}`; step(`${list.length} screens · ${tag} · bars 0, 24, 48`);
    await drop(); await setTS(ts, w, h, lang, theme); let k = 0;
    for (const [n, js, o = {}] of list) {
      if (k++ % 40 === 0) await fresh(); await awake(); await drop(); await insets(48); if (!/tab\(/.test(js) && !/khata\(/.test(js)) await p.evaluate(() => { if (window.__fl.S.tab !== 'counter') window.__all.setTab('counter'); });
      now = n; const e = await open(js); if (e === 'skip') { bad(n, `${tag}: it could not be opened`); continue; }
      if (e) { bad(n, `${tag}: ${e}`); continue; }
      opened.add(n); await settle(); const gaps = []; if (!o.relock && await locked()) { bad(n, `${tag}: the app was locked`); continue; } await edges(n, tag);
      for (let again = 0; again < 3; again++) { // (a camera screen that went on to its next state between two looks: looked at once more)
        const lasts = new Set(); gaps.length = 0;
        for (const b of [48, 24, 0]) { await insets(b); await sleep(o.page || o.bar ? 120 : 40); await settle(); const r = await p.evaluate(([a, g]) => window.__h.look(a, g), [o.at || '', !!o.page]); if (r.root === 'body' && !o.page) bad(n, `${tag}: it did not open`); judge(n, `${tag} bar ${b}`, r, b, o); gaps.push(r.gap); lasts.add(r.last); looks++; if (b === 48) o.last = r; }
        if (lasts.size === 1 || o.page || Math.abs(gaps[0] - gaps[2]) <= 2.5) break;
      }
      // the bar's height is counted once, never twice (a dialog that is taller than what is in it has more space than that anyway)
      if (!o.page && gaps[0] - gaps[2] > 2.5) bad(n, `${tag}: the bar is counted twice under the last thing: ${gaps.join(' / ')} (48 / 24 / 0)`);
      if (LIST) console.log(`    ${n}: ${o.last && o.last.root} · gap ${gaps.join(' / ')} · top ${o.last && o.last.top} · ${o.last && o.last.n} controls${o.last && o.last.navLow ? ' · tabs ' + o.last.navLow : ''}`);
      if (process.env.SHOTS || (ts === 'm' && lang === 'bn' && /^(khata page|full details|select many: the bar|scan many|close the day|PIN|reminder|send page|product scan|supplier page|voice note: rec)/.test(n))) { await insets(48); await p.evaluate(([a, g]) => window.__h.look(a, g), [o.at || '', !!o.page]); await shot(n + '-' + ts + lang, 48); }
      if (o.after) await open(o.after);
      if (o.relock) { await pin(); await p.waitForFunction(() => !document.querySelector('#lockLayer .pinpad')); }
    }
  }
  await drop();

  // ---------- 3 · before the shop is open: language, welcome, login, sign-up, PIN ----------
  if (!ONLY.length || ONLY.includes('start')) {
    step('the screens before the shop is open');
    const c2 = await browser.newContext({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka', userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
    await c2.addInitScript({ content: helpers }); const q = await c2.newPage(); await q.goto('file://' + APP); await q.waitForSelector('.lang-card', { timeout: 60000 });
    for (const ts of ['s', 'm', 'l']) for (const lang of ['bn', 'en']) for (const [w, h] of [[360, 800], [320, 640]]) for (const f of ['renderLangChoice', 'renderWelcomeScreen', 'renderLoginScreen', 'renderSignup1', 'renderPinSetup', 'renderActivation']) {
      await q.setViewportSize({ width: w, height: h }); const e = await q.evaluate(([k, t, l]) => { try { document.documentElement.dataset.ts = t; window.I18N.setLang(l); window.__all[k](); return ''; } catch (x) { return String(x.message); } }, [f, ts, lang]); if (e) { bad(`before the shop: ${f}`, e); continue; } await sleep(350); await q.evaluate(() => { const s = document.documentElement.style; s.setProperty('--safe-area-inset-top', '32px'); s.setProperty('--safe-area-inset-bottom', '48px'); }); await edges(`before the shop: ${f}`, `${w}x${h} ${lang} ${ts}`, q);
      for (const b of [48, 24, 0]) { await q.evaluate((v) => { const s = document.documentElement.style; s.setProperty('--safe-area-inset-top', '32px'); s.setProperty('--safe-area-inset-bottom', v + 'px'); }, b); const r = await q.evaluate(() => window.__h.look('', true)); p.setViewportSize({ width: w, height: h }); await sleep(30); judge(`before the shop: ${f}`, `${w}x${h} ${lang} ${ts} bar ${b}`, r, b, { page: 1 }); looks++; if (LIST) console.log(`    ${f} ${w} bar ${b}: gap ${r.gap} · ${r.n} controls`); }
    }
    await c2.close();
  }
  ok(`${opened.size} screens opened, ${looks} looks${relocks ? `; unlocked again ${relocks} times` : ''}`);

  if (fails.size) {
    console.log(`\n✗ ${fails.size} screens have something wrong:`);
    for (const [n, m] of fails) { const a = [...m]; console.log(`  ✗ ${n} (${a.length})`); for (const x of a.slice(0, LIST ? 6 : 2)) console.log(`      ${x}`); }
    if (errs.length) console.log('page errors:', errs.slice(0, 5));
    await browser.close(); srv.close && srv.close();
    throw new Error(`FAILED: ${fails.size} screens`);
  }
  if (errs.length) throw new Error('FAILED: page errors: ' + errs.slice(0, 4).join(' | '));
  console.log('\nb132 PASSED'); await browser.close(); srv.close && srv.close();
}
main().then(() => process.exit(0), (e) => { console.error(e.message || e); process.exit(1); });
