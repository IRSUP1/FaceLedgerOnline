'use strict';
// b087: হোম থেকে লুকান (a flag: off Home only, counts everywhere) · পুরোপুরি মুছুন (rows gone, a log line stays, 6 s undo).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { LocalDB } = require('../src/main/db');
const { Session } = require('../src/main/auth');
const { Service } = require('../src/main/service');
const quiet = { info() {}, warn() {}, error() {} };

function shop() {
  const db = new LocalDB(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fltx-')), 'f.db'));
  const session = new Session();
  const svc = new Service(db, { session, deviceId: () => 'dev1', licenceState: () => 'active', log: quiet, onChange: () => {} });
  svc.setupOwner({ name: 'Owner', pin: '1234' });
  return { db, session, svc };
}
const dump = (db) => ({
  entries: db.all('SELECT rowid AS r, * FROM entries ORDER BY id'),
  moves: db.all('SELECT rowid AS r, * FROM stock_moves ORDER BY id'),
  customers: db.all('SELECT id, voice, voice_ms, updated_at FROM customers ORDER BY id'),
});
const stockOf = (db, pid) => db.get('SELECT COALESCE(SUM(qty), 0) q FROM stock_moves WHERE product_id = ? AND deleted = 0', pid).q;

test('hide from Home: off the Home list only; counts everywhere; History shows it (লুকানো filter); logged', () => {
  const { svc, db } = shop();
  const karim = svc.createCustomer({ name: 'Karim', phone: '01711000001' }).id;
  const a = svc.createSale({ customerId: karim, items: [{ name: 'Rice', qty: 5, price: 7800 }], paid: 11000 });
  const b = svc.createSale({ customerId: 'cash-sale', items: [{ name: 'Soap', qty: 1, price: 4000 }], paid: 4000 });
  const before = svc.homeFeed({});
  const dayKey = Object.keys(before.days)[0];
  assert.equal(before.rows.length, 2);
  svc.txHide({ entryId: a.id });
  const after = svc.homeFeed({});
  assert.deepEqual(after.rows.map((r) => r.id), [b.id], 'hidden: off Home');
  assert.deepEqual(after.days[dayKey], before.days[dayKey], 'day totals unchanged');
  assert.equal(after.hidden[dayKey], 1, 'the day knows: ১টি লুকানো');
  assert.equal(svc.balanceOf(karim), 39000 - 11000, 'the due is unchanged');
  const h = svc.history({ from: 0 });
  assert.equal(h.rows.length, 2); assert.equal(h.hiddenCount, 1);
  assert.ok(h.rows.find((r) => r.id === a.id).hidden);
  assert.equal(h.summary.sales, 39000 + 4000, 'History totals unchanged');
  assert.deepEqual(svc.history({ from: 0, type: 'hidden' }).rows.map((r) => r.id), [a.id]);
  assert.ok(svc.entryDetail({ id: a.id }).hidden);
  svc.txHide({ entryId: a.id, hidden: false });
  assert.equal(svc.homeFeed({}).rows.length, 2, 'shown again');
  const log = svc.auditLog({ limit: 10 }).map((x) => x.action);
  assert.ok(log.includes('entry.hide') && log.includes('entry.unhide'));
  const hd = JSON.parse(svc.auditLog({ limit: 10 }).find((x) => x.action === 'entry.hide').detail);
  assert.equal(hd.name, 'Karim'); assert.equal(hd.amount, 39000); assert.equal(hd.kind, 'baki'); assert.deepEqual(hd.items.map((x) => x.slice(0, 3)), [['Rice', 5, '']]); assert.ok(hd.items[0][3], 'the product id (its name in the app language)');
  void db;
});

test('delete fully: a baki sale with a payment for it and stock: preview, removal, totals, 6 s undo exactly', () => {
  const { svc, db } = shop();
  svc.saveProduct({ nameEn: 'Rice', nameBn: 'চাল', price: 7800, unit: 'kg' });
  const rice = svc.listProducts().find((p) => p.name_en === 'Rice');
  svc.adjustStock({ productId: rice.id, qty: 50, note: 'start' });
  const karim = svc.createCustomer({ name: 'Karim', phone: '01711000001' }).id;
  const other = svc.createSale({ customerId: karim, items: [{ name: 'Salt', qty: 1, price: 4000 }], paid: 0 });
  const s = svc.createSale({ customerId: karim, items: [{ name: rice.name, productId: rice.id, qty: 5, price: 7800 }], paid: 11000 });
  const pay = svc.createPayment({ customerId: karim, amount: 3000, entryId: s.id });
  const keep = svc.createPayment({ customerId: karim, amount: 1000 });
  assert.equal(stockOf(db, rice.id), 45000);
  const pv = svc.txDeletePreview({ entryId: s.id });
  assert.deepEqual(pv.linked.map((l) => [l.type, l.amount]), [['payment', 3000]], 'the linked payment is listed');
  assert.deepEqual(pv.due, { before: 4000 + 28000 - 3000 - 1000, after: 4000 - 1000 });
  assert.equal(pv.sales.before, 4000 + 39000); assert.equal(pv.sales.after, 4000); assert.ok(pv.sales.today);
  assert.equal(pv.stock.length, 1); assert.equal(pv.stock[0].qty, 5);
  const snapshot = dump(db);
  const r = svc.txDelete({ entryId: s.id, via: 'pin', approverId: null });
  assert.equal(r.removed, 2);
  assert.equal(db.get('SELECT COUNT(*) n FROM entries WHERE id IN (?, ?)', s.id, pay.id).n, 0, 'rows gone from the table');
  assert.equal(stockOf(db, rice.id), 50000, 'stock back');
  assert.equal(svc.balanceOf(karim), 3000, 'due corrected');
  assert.ok(!svc.history({ from: 0 }).rows.some((x) => x.id === s.id || x.id === pay.id), 'not in History');
  assert.ok(!svc.homeFeed({}).rows.some((x) => x.id === s.id));
  assert.ok(svc.khataStatement({ id: karim, from: 0, showVoided: true }).rows.every((x) => x.id !== s.id && x.id !== pay.id));
  assert.throws(() => svc.entryDetail({ id: s.id }), /not found/i);
  assert.deepEqual(svc.checkBalances().bad, []);
  const del = svc.auditLog({ limit: 5 }).find((x) => x.action === 'entry.delete');
  const d = JSON.parse(del.detail);
  assert.equal(d.name, 'Karim'); assert.equal(d.amount, 39000); assert.equal(d.via, 'pin'); assert.deepEqual(d.linked, [['received', 3000]]);
  // ফেরত আনুন: exactly as it was
  svc.txUndoDelete({ token: r.token });
  const back = dump(db);
  assert.deepEqual(back.entries, snapshot.entries, 'entries restored exactly (ids, times, rowids)');
  assert.deepEqual(back.moves, snapshot.moves, 'stock moves restored exactly');
  assert.equal(svc.balanceOf(karim), 29000 - 1000);
  assert.throws(() => svc.txUndoDelete({ token: r.token }), /no longer/);
  assert.ok(svc.auditLog({ limit: 5 }).some((x) => x.action === 'entry.restore'));
  // after 6 s: no undo
  const r2 = svc.txDelete({ entryId: s.id, via: 'pin' });
  svc._txUndo.at -= 11000;
  assert.throws(() => svc.txUndoDelete({ token: r2.token }), /no longer/);
  void other; void keep;
});

test('delete fully: an edited sale goes with its earlier versions; a sale with a return; a nameless baki and its voice', () => {
  const { svc, db } = shop();
  const karim = svc.createCustomer({ name: 'Karim', phone: '01711000001' }).id;
  const s = svc.createSale({ customerId: karim, items: [{ name: 'Rice', qty: 1, price: 1000 }], paid: 0 });
  const s2 = svc.editSale({ entryId: s.id, items: [{ name: 'Rice', qty: 2, price: 1000 }], paid: 0 });
  svc.txDelete({ entryId: s2.id, via: 'pin' });
  assert.equal(db.get('SELECT COUNT(*) n FROM entries').n, 0, 'both versions and the #edited void are gone');
  assert.equal(svc.balanceOf(karim), 0);
  // a return
  const t = svc.createSale({ customerId: karim, items: [{ name: 'Oil', qty: 2, price: 2000 }], paid: 0 });
  svc.returnItems({ saleId: t.id, lines: [{ line: 0, qty: 1 }], refund: 0 });
  assert.equal(svc.txDeletePreview({ entryId: t.id }).linked[0].type, 'return');
  svc.txDelete({ entryId: t.id, via: 'pin' });
  assert.equal(db.get('SELECT COUNT(*) n FROM entries').n, 0);
  // a nameless baki with its voice
  const q = svc.createQuickBaki({ amount: 3600, amountSale: true, amountName: 'x', paid: 0, tag: '', voice: 'data:audio/webm;base64,AAAA', voiceMs: 3000 });
  const qid = q.customerId || q.id;
  const vrow = () => db.get('SELECT voice_ms FROM customers WHERE id = ?', qid);
  assert.ok(vrow().voice_ms > 0);
  assert.ok(svc.txDeletePreview({ entryId: q.entryId }).voice);
  const r = svc.txDelete({ entryId: q.entryId, via: 'bio' });
  assert.ok(!vrow().voice_ms, 'its voice is deleted');
  svc.txUndoDelete({ token: r.token });
  assert.equal(vrow().voice_ms, 3000, 'undo: the voice is back');
  svc.txHide({ entryId: q.entryId });
  assert.equal(svc.homeFeed({}).rows.length, 0);
});

test('b088 entryTimeline: made, payments that went to it (as the khata counts), an edit with what changed, hide/show, a name', () => {
  const { svc } = shop();
  const karim = svc.createCustomer({ name: 'Karim', phone: '01711000001' }).id;
  const s = svc.createSale({ customerId: karim, items: [{ name: 'Rice', qty: 5, price: 7800 }, { name: 'Oil', qty: 1, price: 19000 }], paid: 11000, method: 'cash' });
  const s2 = svc.editSale({ entryId: s.id, items: [{ name: 'Rice', qty: 5, price: 7800 }, { name: 'Oil', qty: 1, price: 18500 }], paid: 11000, method: 'cash' });
  svc.createPayment({ customerId: karim, amount: 20000, entryId: s2.id });
  svc.txHide({ entryId: s2.id }); svc.txHide({ entryId: s2.id, hidden: false });
  const tl = svc.entryTimeline({ id: s2.id });
  assert.deepEqual(tl.bk, { orig: 57500 - 11000, left: 57500 - 11000 - 20000, collected: 20000 });
  assert.deepEqual(tl.events.map((x) => x.type), ['made', 'edit', 'pay', 'hide', 'show']);
  assert.equal(tl.events[0].amount, 58000); assert.equal(tl.events[0].paid, 11000); assert.equal(tl.events[0].by, 'Owner');
  assert.deepEqual(tl.events[1].diff, [{ k: 'price', name: 'Oil', pid: tl.events[1].diff[0].pid, from: 19000, to: 18500 }]);
  assert.equal(tl.events[2].amount, 20000);
  assert.equal(tl.enteredBy.name, 'Owner'); assert.equal(tl.versions, 2);
  // a nameless baki: given, its voice, then a name
  const q = svc.createQuickBaki({ amount: 60000, amountSale: false, paid: 0, tag: 'red t-shirt', voice: 'data:audio/webm;base64,AAAA', voiceMs: 5000 });
  svc.updateCustomer({ id: q.id, name: 'Rafiq' });
  const qe = svc.db.get("SELECT id FROM entries WHERE customer_id = ? AND type = 'adjust'", q.id).id;
  const t2 = svc.entryTimeline({ id: qe });
  assert.deepEqual(t2.events.map((x) => x.type), ['made', 'voice', 'name']);
  assert.equal(t2.events[2].name, 'Rafiq');
  assert.equal(t2.bk.left, 60000);
});

test('b090 opening balance: in the due and outstanding, not in any day\'s sales, off Home; one per customer; lowest free page', () => {
  const { svc, db } = shop();
  const k = svc.createCustomer({ name: 'Karim', phone: '01711000001', pageNo: 1 }).id;
  svc.createCustomer({ name: 'B', phone: '01711000002', pageNo: 2 });
  svc.createCustomer({ name: 'D', phone: '01711000004', pageNo: 4 });
  assert.equal(svc.freePage({}).pageNo, 3); assert.equal(svc.freePage({ from: 4 }).pageNo, 5);
  svc.createSale({ customerId: 'cash-sale', items: [{ name: 'Soap', qty: 1, price: 4000 }], paid: 4000 });
  const t0 = JSON.stringify(svc.todayNumbers()), h0 = svc.homeFeed({});
  const r = svc.setOpeningBalance({ customerId: k, amount: 173000, paperPage: '12', note: 'old red khata' });
  assert.equal(svc.balanceOf(k), 173000);
  assert.deepEqual(svc.openingBalance({ customerId: k }), { id: r.id, amount: 173000, at: svc.openingBalance({ customerId: k }).at, paperPage: '12', note: 'old red khata' });
  const t1 = svc.todayNumbers(), h1 = svc.homeFeed({});
  assert.equal(t1.sales, JSON.parse(t0).sales, 'not in today\'s sales');
  assert.deepEqual(h1.rows.map((x) => x.id), h0.rows.map((x) => x.id), 'not on Home');
  assert.deepEqual(h1.days, h0.days);
  const st = svc.khataStatement({ id: k, from: 0 });
  assert.equal(st.rows.length, 1); assert.equal(st.closing, 173000); assert.equal(st.owes, 173000);
  svc.setOpeningBalance({ customerId: k, amount: 95000, at: Date.now() - 5 * 86400000 });
  assert.equal(db.get("SELECT COUNT(*) n FROM entries WHERE customer_id = ?", k).n, 1, 'still one line');
  assert.equal(svc.balanceOf(k), 95000);
  assert.deepEqual(svc.checkBalances().bad, []);
  const acts = svc.auditLog({ limit: 5 }).map((x) => x.action);
  assert.ok(acts.includes('opening.set') && acts.includes('opening.edit'));
});

test('b091 khata page lines: write (gave / got / note), correct in place with history, cut stays struck and counts nowhere', () => {
  const { svc, db, session } = shop();
  const k = svc.createCustomer({ name: 'Karim', phone: '01711000001', pageNo: 1 }).id;
  const g = svc.lineWrite({ customerId: k, kind: 'gave', amount: 50000, what: 'চাল' });
  const p = svc.lineWrite({ customerId: k, kind: 'got', amount: 20000, what: '' });
  const n = svc.lineWrite({ customerId: k, kind: 'note', what: 'শুক্রবার দেবে' });
  assert.equal(svc.balanceOf(k), 30000);
  let st = svc.khataStatement({ id: k, from: 0, notes: true, showCut: true });
  assert.deepEqual(st.rows.map((r) => [r.type, r.balance]), [['sale', 50000], ['payment', 30000], ['note', 30000]]);
  assert.equal(svc.khataStatement({ id: k, from: 0 }).rows.length, 2, 'notes only on the page');
  // today's line, by the owner: no PIN
  assert.equal(svc.lineNeedsPin(g.id), false);
  const info = svc.lineInfo({ id: g.id });
  assert.deepEqual(info.can, { what: true, amount: true, kind: true, at: true });
  svc.lineEdit({ id: g.id, amount: 45000, what: 'চাল ৫ কেজি' });
  assert.equal(svc.balanceOf(k), 25000);
  st = svc.khataStatement({ id: k, from: 0, notes: true, showCut: true });
  assert.equal(st.rows[0].ed.old, 50000); assert.equal(st.rows[0].ed.n, 1); assert.equal(st.rows[0].items[0].n, 'চাল ৫ কেজি');
  assert.equal(svc.lineEdit({ id: g.id, amount: 45000 }).same, true);
  // gave ↔ got
  svc.lineEdit({ id: p.id, kind: 'gave' });
  assert.equal(svc.balanceOf(k), 65000);
  svc.lineEdit({ id: p.id, kind: 'got', amount: 15000 });
  assert.equal(svc.balanceOf(k), 30000);
  assert.equal(db.getRow('entries', p.id).type, 'payment');
  // an earlier day needs the PIN; the date keeps its time of day
  const e0 = db.getRow('entries', g.id);
  svc.lineEdit({ id: g.id, at: e0.created_at - 3 * 86400000 });
  assert.equal(db.getRow('entries', g.id).created_at, e0.created_at - 3 * 86400000);
  assert.equal(svc.lineNeedsPin(g.id), true);
  assert.equal(svc.khataStatement({ id: k, from: 0, notes: true }).rows[0].id, g.id);
  // a sale with goods: only the note and the date
  const s = svc.createSale({ customerId: k, items: [{ name: 'Soap', qty: 2, price: 4000 }], paid: 0 });
  assert.deepEqual(svc.lineInfo({ id: s.id }).can, { what: true, amount: false, kind: false, at: true });
  svc.lineEdit({ id: s.id, amount: 1, what: 'x' });
  assert.equal(db.getRow('entries', s.id).total, 8000);
  // note: text
  svc.lineEdit({ id: n.id, what: 'শনিবার দেবে' });
  assert.equal(db.getRow('page_notes', n.id).text, 'শনিবার দেবে');
  // cut: counts nowhere, stays on the page struck, stock back
  const due0 = svc.balanceOf(k), stock0 = stockOf(db, db.getRow('entries', s.id).items[0].product_id);
  svc.lineCut({ id: s.id }, { via: 'pin', approverId: session.staff.id });
  assert.equal(svc.balanceOf(k), due0 - 8000);
  assert.equal(stockOf(db, db.getRow('entries', s.id).items[0].product_id), stock0 + 2000);
  st = svc.khataStatement({ id: k, from: 0, notes: true, showCut: true });
  const cut = st.rows.find((r) => r.id === s.id);
  assert.ok(cut.voided && cut.cut && cut.cut.via === 'pin' && cut.cut.by === 'Owner');
  assert.equal(st.closing, st.owes);
  assert.equal(svc.khataStatement({ id: k, from: 0, notes: true, showCut: false }).rows.some((r) => r.id === s.id), false);
  assert.throws(() => svc.lineEdit({ id: s.id, what: 'y' }), /cut/);
  // today's own line: cut with no PIN — the page then names who cut it
  const g2 = svc.lineWrite({ customerId: k, kind: 'gave', amount: 1000, what: 'x' });
  assert.equal(svc.lineNeedsPin(g2.id), false);
  svc.lineCut({ id: g2.id });
  const c2 = svc.khataStatement({ id: k, from: 0, notes: true, showCut: true }).rows.find((r) => r.id === g2.id).cut;
  assert.ok(c2.via === '' && c2.by === 'Owner');
  svc.lineCut({ id: n.id }, { via: 'bio', approverId: session.staff.id });
  assert.ok(svc.khataStatement({ id: k, from: 0, notes: true, showCut: true }).rows.find((r) => r.id === n.id).cut.via === 'bio');
  const hist = svc.lineHistory({ customerId: k });
  assert.equal(hist.filter((h) => h.act === 'cut').length, 3);
  assert.ok(hist.filter((h) => h.act === 'edit').length >= 5);
  const acts = svc.auditLog({ limit: 30 }).map((x) => x.action);
  assert.ok(acts.includes('line.edit') && acts.includes('line.cut') && acts.includes('line.note'));
  assert.deepEqual(svc.checkBalances().bad, []);
});

test('b093 reminders: one open per customer, promise sets the customer promise, today list reasons, plan, snooze, sweep, sent log', () => {
  const { svc, db } = shop();
  const DAY = 86400000;
  const k = svc.createCustomer({ name: 'Karim', phone: '01711000001', pageNo: 1 }).id;
  const r2 = svc.createCustomer({ name: 'Rahim', phone: '01711000002', pageNo: 2 }).id;
  const z = svc.createCustomer({ name: 'Zero', pageNo: 3 }).id;
  svc.lineWrite({ customerId: k, kind: 'gave', amount: 100000 });
  svc.lineWrite({ customerId: r2, kind: 'gave', amount: 400000 });
  // a promise tomorrow
  const t1 = Date.now() + DAY;
  const a = svc.addReminder({ customerId: k, at: t1, amount: 50000 });
  assert.equal(a.kind, 'promise');
  assert.equal(db.getRow('customers', k).promise_amount, 50000);
  const b = svc.addReminder({ customerId: k, at: t1 + 3600000 });
  assert.equal(b.kind, 'custom');
  assert.equal(db.all('SELECT * FROM reminders WHERE done_at IS NULL').length, 1, 'a newer one closes the older');
  assert.throws(() => svc.addReminder({ customerId: k, at: Date.now() - DAY }), /future/);
  // today: Rahim over the ৳৩,০০০ limit; Karim not yet (his reminder is tomorrow)
  let ta = svc.todayAsk({});
  assert.deepEqual(ta.rows.map((x) => [x.name, x.why.map((w) => w.k).join()]), [['Rahim', 'over']]);
  // tomorrow: Karim's reminder comes first
  ta = svc.todayAsk({ at: t1 + 2 * 3600000 });
  assert.deepEqual(ta.rows.map((x) => [x.name, x.why[0].k]), [['Karim', 'custom'], ['Rahim', 'over']]);
  // long unpaid: 20 days on
  ta = svc.todayAsk({ at: Date.now() + 20 * DAY });
  assert.ok(ta.rows.find((x) => x.name === 'Rahim').why.some((w) => w.k === 'long' && w.days >= 20));
  // the plan
  const plan = svc.reminderPlan();
  assert.equal(plan.items.length, 1); assert.equal(plan.items[0].cid, k); assert.equal(plan.items[0].page, 1);
  assert.ok(plan.morning.at > Date.now() && plan.morning.on);
  assert.ok(plan.auto.some((x) => x.cid === r2));
  // snooze from the notification
  svc.applySnoozes({ list: [{ id: b.id, to: t1 + 5 * 3600000 }] });
  assert.equal(svc.reminderPlan().items[0].at, t1 + 5 * 3600000);
  // a promise is closed by the money that was promised; a customer who owes nothing has no reminder
  svc.addReminder({ customerId: k, at: t1, amount: 30000 });
  svc.createPayment({ customerId: k, amount: 30000 });
  assert.equal(svc.reminderPlan().items.length, 0);
  assert.equal(svc.openReminder({ customerId: k }), null);
  svc.addReminder({ customerId: r2, at: t1 });
  svc.createPayment({ customerId: r2, amount: 400000 });
  svc.todayAsk({});
  assert.equal(svc.openReminder({ customerId: r2 }), null);
  // settings switch the reasons off
  svc.saveSettings({ key: 'remind', value: { overOn: 'false' } });
  svc.lineWrite({ customerId: z, kind: 'gave', amount: 900000 });
  assert.equal(svc.todayAsk({}).rows.length, 0);
  // sent: a grey line on the page, in কাজের ইতিহাস
  svc.logReminderSent({ customerId: k, via: 'wa', text: 'মনে করানো হয়েছে · WhatsApp' });
  const st = svc.khataStatement({ id: k, from: 0, notes: true });
  const last = st.rows[st.rows.length - 1];
  assert.equal(last.nk, 'remind'); assert.equal(last.note, 'মনে করানো হয়েছে · WhatsApp'); assert.equal(last.delta, 0);
  assert.ok(svc.auditLog({ limit: 10 }).some((x) => x.action === 'remind.sent'));
  assert.deepEqual(svc.checkBalances().bad, []);
});

test('b097 assignPages: every customer without a page gets the next free one, no duplicates', () => {
  const { svc, db } = shop();
  svc.saveSettings({ key: 'khata', value: { autoPage: 'false' } }); // (b101: customers added without a number)
  const a = svc.createCustomer({ name: 'A', pageNo: 3 }).id;
  svc.createCustomer({ name: 'B', pageNo: 5 });
  const ids = ['Zed', 'Mia', 'Kai', 'Lu'].map((n) => svc.createCustomer({ name: n }).id);
  assert.deepEqual(svc.previewPages({ n: 4 }).pages, [4, 6, 7, 8]);
  const r = svc.assignPages({ ids: [...ids, a] });
  assert.deepEqual(r.given.map((g) => g.page), [4, 6, 7, 8]);
  assert.equal(db.getRow('customers', ids[0]).page_no, 4);
  const pages = db.all('SELECT page_no FROM customers WHERE deleted = 0 AND page_no IS NOT NULL').map((x) => x.page_no);
  assert.equal(new Set(pages).size, pages.length);
  assert.equal(svc.assignPages({ ids }).given.length, 0, 'nothing left to give');
});

test('b101 auto page numbers and the swap', () => {
  const { svc, db } = shop();
  const a = svc.createCustomer({ name: 'A', pageNo: 2 }).id;
  const b = svc.createCustomer({ name: 'B' }).id; // auto: the smallest free page
  assert.equal(db.getRow('customers', b).page_no, 1);
  assert.throws(() => svc.updateCustomer({ id: a, pageNo: 1 }), /already used/);
  svc.updateCustomer({ id: a, pageNo: 1, swapPage: true });
  assert.equal(db.getRow('customers', a).page_no, 1);
  assert.equal(db.getRow('customers', b).page_no, 2);
  const c = svc.createCustomer({ name: 'C', pageNo: 1, swapPage: true }).id; // A had 1 → A gets the smallest free (3)
  assert.equal(db.getRow('customers', c).page_no, 1);
  assert.equal(db.getRow('customers', a).page_no, 3);
  assert.equal(db.all("SELECT * FROM audit WHERE action = 'page.swap'").length, 2);
  svc.saveSettings({ key: 'khata', value: { autoPage: 'false' } });
  assert.equal(db.getRow('customers', svc.createCustomer({ name: 'D' }).id).page_no, null);
});
