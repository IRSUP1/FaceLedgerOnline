'use strict';
// b133: money rules. Each bug as it was found on b132 (A edits · B extra money · C suppliers · D drawer · E small), an edit with no
// change, and a long random shop (fixed seed) checked against a separate plain sum.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const nacl = require('tweetnacl');
const { LocalDB } = require('../src/main/db');
const { createOfflineLicence } = require('../src/main/offline-licence');
const { createBackend } = require('../src/main/backend');
const { allocateBaki } = require('../src/main/service');

const DAY = 86400000, seller = nacl.sign.keyPair(), real = Date.now, CASH = 'cash-sale';
const D0 = Math.floor((real() + 6 * 3600e3) / DAY) * DAY - 6 * 3600e3; // today 00:00, Bangladesh
const dayOf = (ts) => new Date(ts + 6 * 3600e3).toISOString().slice(0, 10);
const tk = (n) => Math.round(n * 100);

/** a new shop with a clock of its own: k.now is the time for everything done next (it goes on by 1 s each time) */
function shop(start = D0 + 9 * 3600e3) {
  const db = new LocalDB(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fl-133-')), 'm.db'));
  const lic = createOfflineLicence({ db, nacl, publicKey: seller.publicKey, randomBytes: (n) => crypto.randomBytes(n), trialDays: 9999, now: real });
  const be = createBackend({ db, config: {}, appVersion: 't', platform: 'offline', emit: () => {}, log: { info() {}, warn() {}, error() {} }, newId: () => crypto.randomUUID(), offline: true, licenceProvider: lic });
  be.svc.setupOwner({ name: 'Owner', pin: '1234' });
  const k = { db, be, svc: be.svc, now: start };
  k.do = (name, a, x) => { k.now += 1000; Date.now = () => k.now; try { return k.svc[name](a || {}, x); } finally { Date.now = real; } };
  k.cust = (name) => k.do('createCustomer', { name }).id;
  k.prod = (name, price, cost) => k.do('saveProduct', { nameEn: name, nameBn: '', price: tk(price), ...(cost != null ? { cost: tk(cost) } : {}), unit: 'pcs' }).id;
  k.p = (id) => k.svc.listProducts({ includeArchived: true }).find((x) => x.id === id);
  k.line = (id, qty, price) => ({ productId: id, name: k.p(id).name, qty, price: price != null ? tk(price) : k.p(id).price });
  k.sell = (c, items, o = {}) => k.do('createSale', { customerId: c || CASH, items, paid: 0, method: 'cash', ...o });
  k.due = (c) => k.svc.getCustomer({ id: c }).due;
  k.drawer = (day) => { Date.now = () => k.now; try { return k.svc.dayCash(day ? { day } : {}); } finally { Date.now = real; } };
  k.net = (day) => { const d = k.drawer(day); return d.cashSales + d.bakiCash - d.expensesCash - d.supplierCash - d.otherCash; };
  k.profit = (a = 0, b = k.now + DAY) => k.svc.report({ from: a, to: b, lite: true }).totals.profit;
  k.edit = (id, o = {}) => { // what the Sell sheet sends when an old sale is opened and saved (o: what is changed)
    const e = k.svc.entryDetail({ id }).entry;
    return k.do('editSale', { entryId: id, items: e.items.map((i) => (i.amount ? { name: i.name, qty: 1, price: i.price } : { name: i.name, qty: i.qty, price: i.price, productId: i.product_id || undefined, taka: i.taka || undefined })),
      paid: e.customer_id === CASH ? e.total : e.paid, discount: e.discount || 0, note: e.note, method: e.method, ...o });
  };
  k.left = (id) => { const b = k.svc.bakiStatusFor([k.db.getRow('entries', id)]).get(id); return b ? b.left : 0; };
  k.stock = (id) => (k.svc.stockLevels()[id] || 0);
  return k;
}

// ---------- A ----------
test('A1: an edit keeps the buying price of the old sale', () => {
  const k = shop(), p = k.prod('Soap', 60, 50), a = k.sell(null, [k.line(p, 10)]);
  assert.equal(k.profit(), tk(100));
  k.do('saveProduct', { id: p, nameEn: 'Soap', nameBn: '', price: tk(65), cost: tk(58) });
  const b = k.edit(a.id); assert.equal(k.profit(), tk(100)); assert.equal(k.svc.entryDetail({ id: b.id }).entry.items[0].cost, tk(50));
  // more of it, and a product new to the bill: only the new one takes today's cost
  const q = k.prod('Salt', 40, 30); const c = k.edit(b.id, { items: [k.line(p, 11, 60), k.line(q, 1)] });
  assert.deepEqual(k.svc.entryDetail({ id: c.id }).entry.items.map((i) => i.cost), [tk(50), tk(30)]); assert.equal(k.profit(), tk(110 + 10));
});
test('A1: a sale with no buying price keeps none, and the late cost still counts for it', () => {
  const k = shop(), p = k.prod('Tea', 60), a = k.sell(null, [k.line(p, 2)]);
  k.do('saveCosts', { rows: [{ productId: p, cost: tk(45) }], from: D0, to: D0 + DAY, apply: true }); assert.equal(k.profit(), tk(30));
  k.do('saveProduct', { id: p, nameEn: 'Tea', nameBn: '', price: tk(60), cost: tk(55) });
  const b = k.edit(a.id); assert.equal(k.svc.entryDetail({ id: b.id }).entry.items[0].cost, 0); assert.equal(k.profit(), tk(30));
});
test('A2: an edit never writes the price of a product that is there', () => {
  const k = shop(), p = k.prod('Soap', 60, 50), a = k.sell(null, [k.line(p, 10)]);
  k.do('saveProduct', { id: p, nameEn: 'Soap', nameBn: '', price: tk(65), cost: tk(58) });
  const b = k.edit(a.id); assert.equal(k.p(p).price, tk(65)); assert.equal(k.p(p).cost, tk(58));
  k.edit(b.id, { items: [k.line(p, 10, 70)] }); assert.equal(k.p(p).price, tk(65));
  // a new sale teaches the price as before; a product first written on an edit is made with its price
  k.sell(null, [k.line(p, 1, 66)]); assert.equal(k.p(p).price, tk(66));
  k.edit(k.sell(null, [k.line(p, 1)]).id, { items: [{ name: 'Matches', qty: 1, price: tk(5) }] }); assert.equal(k.svc.listProducts().find((x) => x.name === 'Matches').price, tk(5));
});
test('A4: a payment made for a sale stays with it after edits', () => {
  const k = shop(), c = k.cust('Rahim'), A = k.sell(c, [{ name: 'a', qty: 1, price: tk(100) }]).id, B = k.sell(c, [{ name: 'b', qty: 1, price: tk(100) }]).id;
  k.do('createPayment', { customerId: c, amount: tk(100), entryId: B, method: 'cash' }); assert.deepEqual([k.left(A), k.left(B)], [tk(100), 0]);
  let id = k.edit(B, { items: [{ name: 'b', qty: 1, price: tk(101) }] }).id;
  assert.deepEqual([k.left(A), k.left(id), k.due(c)], [tk(100), tk(1), tk(101)]);
  for (const v of [103, 90, 120]) id = k.edit(id, { items: [{ name: 'b', qty: 1, price: tk(v) }] }).id; // (90: 10 is over, and goes to the oldest)
  assert.deepEqual([k.left(A), k.left(id), k.due(c)], [tk(100), tk(20), tk(120)]);
});

// ---------- B ----------
test('B: extra money left with the shop goes with its sale: undo, delete, put back', () => {
  for (const how of ['void', 'delete', 'many', 'edited', 'edited twice, void']) {
    const k = shop(), c = k.cust('Rahim'), n0 = k.net();
    let id = k.sell(c, [{ name: 'a', qty: 1, price: tk(80) }], { paid: tk(100) }).id;
    assert.deepEqual([k.due(c), k.net() - n0], [-tk(20), tk(100)], how);
    if (how.startsWith('edited')) { id = k.edit(id).id; assert.deepEqual([k.due(c), k.net() - n0], [-tk(20), tk(100)], how + ': an edit alone changes nothing'); }
    if (how.includes('twice')) { id = k.edit(id, { items: [{ name: 'a', qty: 1, price: tk(85) }] }).id; assert.equal(k.due(c), -tk(15)); }
    if (how === 'void' || how.includes('void')) k.do('voidEntry', { entryId: id, reason: 'x' });
    else if (how === 'many') k.do('txDeleteMany', { entryIds: [id] });
    else {
      const pv = k.do('txDeletePreview', { entryId: id }); assert.deepEqual([pv.due.before, pv.due.after], [-tk(20), 0]);
      const rows = () => JSON.stringify(k.db.all('SELECT * FROM entries ORDER BY rowid')), before = rows();
      const r = k.do('txDelete', { entryId: id }); assert.deepEqual([k.due(c), k.net() - n0], [0, 0]);
      k.do('txUndoDelete', { token: r.token }); assert.deepEqual([k.due(c), k.net() - n0], [-tk(20), tk(100)]); assert.equal(rows(), before);
      k.do('txDelete', { entryId: id });
    }
    assert.deepEqual([k.due(c), k.net() - n0], [0, 0], how);
  }
});
test('B: an old due the extra paid comes back; extra that was handed back is not taken twice', () => {
  { const k = shop(), c = k.cust('Rahim'); k.sell(c, [{ name: 'o', qty: 1, price: tk(30) }]); const id = k.sell(c, [{ name: 'a', qty: 1, price: tk(80) }], { paid: tk(100) }).id; assert.equal(k.due(c), tk(10)); k.do('voidEntry', { entryId: id, reason: 'x' }); assert.equal(k.due(c), tk(30)); }
  for (const how of ['voidEntry', 'txDelete']) for (const back of [20, 5]) {
    const k = shop(), c = k.cust('Rahim'), n0 = k.net(), id = k.sell(c, [{ name: 'a', qty: 1, price: tk(80) }], { paid: tk(100) }).id;
    k.do('giveChange', { customerId: c, amount: tk(back) }); assert.equal(k.due(c), tk(back - 20));
    if (how === 'txDelete') assert.equal(k.do('txDeletePreview', { entryId: id }).due.after, 0);
    const before = JSON.stringify(k.db.all('SELECT * FROM entries ORDER BY rowid')), r = k.do(how, { entryId: id, reason: 'x' });
    assert.deepEqual([k.due(c), k.net() - n0], [0, 0], `${how} after ${back} was handed back`);
    if (how === 'txDelete') { k.do('txUndoDelete', { token: r.token }); assert.equal(JSON.stringify(k.db.all('SELECT * FROM entries ORDER BY rowid')), before); assert.equal(k.due(c), tk(back - 20)); }
  }
  // the customer had 100 with the shop already: the 20 handed back right after the sale is that sale's
  const k = shop(), c = k.cust('Rahim'); k.do('createPayment', { customerId: c, amount: tk(100) }); const id = k.sell(c, [{ name: 'a', qty: 1, price: tk(80) }], { paid: tk(100) }).id;
  k.do('giveChange', { customerId: c, amount: tk(20) }); k.do('voidEntry', { entryId: id, reason: 'x' }); assert.equal(k.due(c), -tk(100));
  // …but money handed back out of a later payment is not
  const j = shop(), d = j.cust('Karim'); j.sell(d, [{ name: 'o', qty: 1, price: tk(30) }]); const x = j.sell(d, [{ name: 'a', qty: 1, price: tk(80) }], { paid: tk(100) }).id;
  j.do('createPayment', { customerId: d, amount: tk(60) }); j.do('giveChange', { customerId: d }); assert.equal(j.due(d), 0); j.do('voidEntry', { entryId: x, reason: 'x' }); assert.equal(j.due(d), tk(20));
});
test('B: rows from before (no link): taken along only when it is certain', () => {
  const old = (k, c, paid = 100) => { const r = k.sell(c, [{ name: 'a', qty: 1, price: tk(80) }], { paid: tk(paid) }); k.db.run("UPDATE entries SET ref_id = NULL WHERE note = '#change'"); return r.id; };
  { const k = shop(), c = k.cust('Rahim'), id = old(k, c); k.do('voidEntry', { entryId: id, reason: 'x' }); assert.equal(k.due(c), 0); }
  { const k = shop(), c = k.cust('Rahim'), id = k.edit(old(k, c)).id; k.do('txDelete', { entryId: id }); assert.equal(k.due(c), 0); }
  { const k = shop(), c = k.cust('Rahim'), id = old(k, c); k.db.run("UPDATE entries SET created_at = created_at + 60000 WHERE note = '#change'"); k.do('voidEntry', { entryId: id, reason: 'x' }); assert.equal(k.due(c), -tk(20)); } // another moment
  { const k = shop(), c = k.cust('Rahim'), id = old(k, c); k.db.run("UPDATE entries SET staff_id = 'other' WHERE note = '#change'"); k.do('voidEntry', { entryId: id, reason: 'x' }); assert.equal(k.due(c), -tk(20)); } // another person
  { const k = shop(), c = k.cust('Rahim'), id = old(k, c); k.now -= 1000; old(k, c, 90); k.do('voidEntry', { entryId: id, reason: 'x' }); assert.equal(k.due(c), -tk(30)); } // two at the same moment: not certain
});

// ---------- C ----------
test('C1: an edited supplier payment or purchase keeps its day', () => {
  const k = shop(D0 - DAY + 9 * 3600e3), s = k.do('saveSupplier', { name: 'ACI' }).id, y = dayOf(k.now);
  const pay = k.do('paySupplier', { supplierId: s, amount: tk(500), method: 'cash' }).id, buy = k.do('createPurchase', { supplierId: s, items: [{ name: 'Rice', qty: 1, cost: tk(70) }], paid: tk(70), method: 'cash' }).id;
  const at = (id) => k.db.getRow('purchases', id).created_at, t1 = at(pay), t2 = at(buy);
  k.now += DAY; const t = dayOf(k.now);
  const p2 = k.do('editPurchase', { purchaseId: pay, amount: tk(500), method: 'cash', note: 'bill 12' }).id, b2 = k.do('editPurchase', { purchaseId: buy, items: [{ name: 'Rice', qty: 1, cost: tk(70) }], paid: tk(70), method: 'cash', note: 'x' }).id;
  assert.deepEqual([k.drawer(y).supplierCash, k.drawer(t).supplierCash], [tk(570), 0]); assert.deepEqual([at(p2), at(b2)], [t1, t2]);
  assert.equal(k.svc.getSupplier({ id: s }).owed, -tk(500));
});
test('C2: the buying price is that of the latest purchase still valid', () => {
  const mk = () => { const k = shop(), s = k.do('saveSupplier', { name: 'ACI' }).id; k.buy = (cost, o = {}) => k.do('createPurchase', { supplierId: s, items: [{ name: 'Rice', qty: 1, cost: tk(cost) }], paid: 0, ...o }).id;
    k.fix = (id, cost) => k.do('editPurchase', { purchaseId: id, items: [{ name: 'Rice', qty: 1, cost: tk(cost) }], paid: 0 }).id; k.cancel = (id) => k.do('voidPurchase', { purchaseId: id, reason: 'x' }); k.rice = () => k.svc.listProducts().find((p) => p.name === 'Rice'); k.type = (c) => k.do('saveProduct', { id: k.rice().id, nameEn: 'Rice', nameBn: '', cost: tk(c) }); return k; };
  { const k = mk(), a = k.buy(50); k.buy(60); k.fix(a, 50); assert.equal(k.rice().cost, tk(60)); k.fix(k.svc.db.get("SELECT id FROM purchases WHERE type = 'purchase' ORDER BY rowid DESC LIMIT 1").id, 52); assert.equal(k.rice().cost, tk(60)); }
  { const k = mk(); k.buy(50); const b = k.buy(500); k.cancel(b); assert.equal(k.rice().cost, tk(50)); }
  { const k = mk(); k.buy(50); const b = k.buy(500), c = k.fix(b, 55); assert.equal(k.rice().cost, tk(55)); k.cancel(c); assert.equal(k.rice().cost, tk(50)); }
  { const k = mk(), a = k.buy(50); k.buy(60); k.cancel(a); assert.equal(k.rice().cost, tk(60)); }
  { const k = mk(); k.buy(50); const b = k.buy(500); k.type(58); k.cancel(b); assert.equal(k.rice().cost, tk(58)); } // typed since: left
  { const k = mk(); k.buy(50); const b = k.buy(500); k.type(58); k.fix(b, 55); assert.equal(k.rice().cost, tk(58)); }
  { const k = mk(), p = k.prod('Rice', 80, 45), b = k.buy(500); assert.equal(k.p(p).cost, tk(500)); k.cancel(k.fix(b, 600)); assert.equal(k.p(p).cost, tk(45)); } // no other purchase: the one before it
  { const k = mk(), b = k.buy(500); k.cancel(b); assert.equal(k.rice().cost, tk(500)); } // nothing before it is known: left (0 would take the profit off what was sold meanwhile)
});

// ---------- D ----------
test('D: the opening cash counts the days that were not closed', () => {
  const k = shop(D0 - 2 * DAY + 9 * 3600e3), cash = (v, o) => k.sell(null, [{ name: 'x', qty: 1, price: tk(v) }], o), d2 = dayOf(k.now);
  cash(300); k.do('closeDay', { counted: tk(1000) }); k.now += DAY; cash(700); cash(55, { method: 'bkash' }); k.now += DAY; cash(200);
  let d = k.drawer(); assert.deepEqual([d.opening, d.expected], [tk(1700), tk(1900)]); assert.deepEqual(d.skipped, { from: d2, days: 1, net: tk(700) });
  assert.equal(k.drawer(d2).skipped, null); assert.equal(k.drawer(d2).closed.expected, tk(300)); // (a closed day keeps what was stored)
  // yesterday is closed now, with only the days before it; today starts from that count
  k.do('closeDay', { day: dayOf(k.now - DAY), counted: tk(1650) }); const y = k.db.getRow('day_closings', 'day:' + dayOf(k.now - DAY)); assert.deepEqual([y.opening, y.expected, y.diff], [tk(1000), tk(1700), -tk(50)]);
  d = k.drawer(); assert.deepEqual([d.opening, d.expected, d.skipped], [tk(1650), tk(1850), null]);
  k.do('reopenDay', { day: dayOf(k.now - DAY) }); assert.equal(k.drawer().expected, tk(1900));
});
test('D: below zero is shown as it is; a shop that never closed a day works as before', () => {
  const k = shop(D0 - 3 * DAY + 9 * 3600e3); k.do('addExpense', { amount: tk(40), category: 'Tea' }); assert.deepEqual([k.drawer().opening, k.drawer().firstTime, k.drawer().skipped], [0, true, null]); k.now += DAY; assert.equal(k.drawer().opening, 0);
  k.do('closeDay', { counted: tk(100), opening: tk(10) }); k.now += DAY; k.do('addExpense', { amount: tk(400), category: 'Rent' }); k.do('addExpense', { amount: tk(9), category: 'Rent', method: 'bkash' }); k.now += DAY;
  const d = k.drawer(); assert.deepEqual([d.opening, d.expected, d.skipped.net], [-tk(300), -tk(300), -tk(400)]); k.do('closeDay', { counted: 0 }); assert.equal(k.drawer().closed.diff, tk(300));
});

// ---------- E ----------
test('E1: sold in 14 days: an edited sale once, cancelled and returned goods not at all', () => {
  const k = shop(), p = k.prod('Egg', 12, 10), s = k.do('saveSupplier', { name: 'ACI' }).id, row = () => k.do('reorderList').groups.flatMap((g) => g.items).find((x) => x.id === p);
  const b = k.do('createPurchase', { supplierId: s, items: [{ productId: p, name: 'Egg', qty: 1, cost: tk(10) }], paid: 0 }).id;
  k.now -= 20 * DAY; const old = k.sell(null, [k.line(p, 30)]).id; k.now += 20 * DAY;
  let id = k.sell(null, [k.line(p, 6)]).id; id = k.edit(id, { items: [k.line(p, 5)] }).id; assert.equal(row().sold14, 5);
  k.edit(old, { items: [k.line(p, 28)] }); assert.equal(row().sold14, 5); // (a sale of 20 days ago, edited today)
  const r = k.do('returnItems', { saleId: id, lines: [{ line: 0, qty: 2 }] }).id; assert.equal(row().sold14, 3); k.do('voidEntry', { entryId: r, reason: 'x' }); assert.equal(row().sold14, 5);
  k.do('voidPurchase', { purchaseId: b, reason: 'x' }); // (a cancelled purchase is no sale)
  k.do('createPurchase', { supplierId: s, items: [{ productId: p, name: 'Egg', qty: 1, cost: tk(10) }], paid: 0 }); assert.equal(row().sold14, 5);
  k.do('voidEntry', { entryId: id, reason: 'x' }); assert.equal(row().sold14, 0);
});
test('E2: a whole bill returned in parts leaves nothing', () => {
  for (const [lines, disc] of [[[[3, 33.33]], 1], [[[1, 10.01], [1, 10.01], [1, 10.01]], 10.01], [[[2, 7.77], [3, 1.11]], 0.05]]) {
    const k = shop(), c = k.cust('Rahim'), id = k.sell(c, lines.map(([qty, p], i) => ({ name: 'p' + i, qty, price: tk(p) })), { discount: tk(disc) }).id; let sum = 0;
    lines.forEach(([qty], line) => { for (let n = 0; n < qty; n++) { sum += k.do('returnItems', { saleId: id, lines: [{ line, qty: 1 }] }).amount; assert.ok(k.due(c) >= 0); } });
    assert.equal(k.due(c), 0); assert.equal(sum, k.db.getRow('entries', id).total);
  }
});

// ---------- 3: an edit that changes nothing ----------
test('an edit with no change: profit, price, cost, due, stock and drawer are exactly the same', () => {
  const k = shop(D0 - 3 * DAY + 9 * 3600e3), c = k.cust('Rahim'), s = k.do('saveSupplier', { name: 'ACI' }).id, p = k.prod('Soap', 60, 50), q = k.prod('Rice', 77.77, 61.5), z = k.prod('Tea', 12);
  k.do('createPurchase', { supplierId: s, items: [{ productId: p, name: 'Soap', qty: 50, cost: tk(50) }, { productId: q, name: 'Rice', qty: 50, cost: tk(61.5) }], paid: tk(10) });
  k.do('saveSettings', { key: 'counter', value: { roundTo: '100' } });
  const ids = [k.sell(null, [k.line(p, 3), k.line(q, 1.375)], { discount: tk(1.23) }).id, k.sell(c, [k.line(q, 2), k.line(z, 1), { ...k.line(q, 1), taka: tk(50) }], { paid: tk(40) }).id,
    k.sell(c, [k.line(p, 1)], { paid: tk(100) }).id, k.sell(c, [k.line(p, 1)], { paid: tk(60), method: 'bkash' }).id, k.sell(c, [{ name: 'Free text', qty: 1, price: tk(9) }]).id];
  k.do('createPayment', { customerId: c, amount: tk(20), entryId: ids[1] });
  k.now += DAY; k.do('saveSettings', { key: 'counter', value: { roundTo: '0' } }); // (the rounding was turned off since)
  k.do('saveProduct', { id: p, nameEn: 'Soap', nameBn: '', price: tk(65), cost: tk(58) }); k.do('saveProduct', { id: q, nameEn: 'Rice', nameBn: '', price: tk(80), cost: tk(66) }); k.do('saveProduct', { id: z, nameEn: 'Tea', nameBn: '', price: tk(15), cost: tk(11) });
  const pic = () => JSON.stringify({ t: ids.map((x) => { const e = k.db.getRow('entries', x); return [e.total, e.paid, e.discount, e.roundoff, e.method, e.items, e.created_at]; }), left: ids.map(k.left), due: k.due(c), end: k.svc.khataStatement({ id: c }).closing, profit: k.profit(),
    days: [3, 2, 1].map((n) => { const d = k.drawer(dayOf(D0 - n * DAY)); return [k.net(d.day), d.digital, d.sales, d.salesCount, d.bakiGiven, d.bakiCollected]; }), prods: k.svc.listProducts({ includeArchived: true }).map((x) => [x.id, x.price, x.cost]), stock: k.svc.stockLevels() });
  const before = pic();
  for (let n = 0; n < 2; n++) for (let i = 0; i < ids.length; i++) { ids[i] = k.edit(ids[i]).id; assert.equal(pic(), before, `sale ${i}, edit ${n + 1}`); }
});

// ---------- 2: a long random shop against a separate plain sum ----------
/** The same shop written down again in the plainest way: lists of what is still valid, everything added up from them each time. */
class Plain {
  constructor() { this.seq = 0; this.sales = []; this.money = []; this.buys = []; this.exp = []; this.counts = []; this.prods = new Map(); this.closed = new Map(); }
  add(list, x) { x.n = ++this.seq; list.push(x); return x; }
  lt(l) { return l.taka || Math.round(l.qty * l.price); }
  gross(s) { return s.lines.reduce((a, l) => a + Math.round(l.qty * l.price), 0); }
  /** a customer's khata, line by line in time: + owes more, − owes less */
  khata(c) {
    const out = [];
    for (const s of this.sales) if (s.c === c) { out.push({ at: s.at, n: s.n, v: s.total - s.paid }); for (const r of s.rets) out.push({ at: r.at, n: r.n, v: -(r.amount - r.refunded) }); }
    for (const m of this.money) if (m.c === c) out.push({ at: m.at, n: m.n, v: m.back ? m.amount : -m.amount, m });
    return out.sort((a, b) => a.at - b.at || a.n - b.n);
  }
  due(c) { return this.khata(c).reduce((a, x) => a + x.v, 0); }
  /** of this extra money: how much was handed back? */
  handed(x, gone) {
    let debt = 0, pile = [], got = 0;
    for (const e of this.khata(x.c).filter((y) => !gone(y))) {
      let v = Math.abs(e.v);
      if (e.v < 0) { const pays = Math.min(debt, v); debt -= pays; if (v > pays) pile.push([e.m === x, v - pays]); }
      else if (e.m && e.m.back) { while (v > 0 && pile.length) { const [mine, h] = pile.pop(), t = Math.min(h, v); v -= t; if (mine) got += t; if (h > t) pile.push([mine, h - t]); } debt += v; }
      else { while (v > 0 && pile.length) { const [mine, h] = pile[0], t = Math.min(h, v); v -= t; if (h > t) pile[0] = [mine, h - t]; else pile = pile.slice(1); } debt += v; }
    }
    return Math.min(got, x.amount);
  }
  /** a sale goes: its extra money too, but not what was handed back of it */
  dropSale(s) {
    this.sales = this.sales.filter((x) => x !== s);
    for (const x of this.money.filter((m) => m.extra === s)) { x.amount = this.handed(x, () => false); x.extra = x.id = null; if (!x.amount) this.money = this.money.filter((m) => m !== x); }
  }
  supplier(s) { return this.buys.reduce((a, b) => a + (b.s === s ? (b.pay ? -b.amount : b.total - b.paid) : 0), 0); }
  stock(p) { // in 1/1000
    let q = 0; const mv = [];
    for (const s of this.sales) for (const l of s.lines) if (l.pid === p) q -= Math.round(l.qty * 1000);
    for (const s of this.sales) for (const r of s.rets) for (const [i, n] of r.lines) if (s.lines[i].pid === p) q += Math.round(n * 1000);
    for (const b of this.buys) if (!b.pay) for (const l of b.lines) if (l.pid === p) q += Math.round(l.qty * 1000);
    for (const c of this.counts) if (c.pid === p) q += c.by;
    return void mv, q;
  }
  net(day) {
    const on = (x) => dayOf(x.at) === day, cash = (x) => x.method === 'cash'; let v = 0;
    for (const s of this.sales) { if (on(s) && cash(s)) v += s.paid; for (const r of s.rets) if (on(r)) v -= r.refunded; }
    for (const m of this.money) if (on(m)) v += m.back ? -m.amount : cash(m) ? m.amount : 0;
    for (const b of this.buys) if (on(b) && cash(b)) v -= b.pay ? b.amount : b.paid;
    for (const e of this.exp) if (on(e) && cash(e)) v -= e.amount;
    return v;
  }
  opening(day) {
    const last = [...this.closed].filter(([d, c]) => d < day && !c.reopened).map(([d]) => d).sort().pop(); if (!last) return 0;
    let v = this.closed.get(last).counted; for (let t = Date.parse(last) + DAY; t < Date.parse(day); t += DAY) v += this.net(new Date(t).toISOString().slice(0, 10));
    return v;
  }
  /** the day's sales and profit (what came back takes its profit off on the day it came) */
  day(day) {
    let billed = 0, n = 0, profit = 0;
    for (const s of this.sales) {
      const g = this.gross(s), off = s.disc, share = (v) => (g > 0 ? Math.round(off * (v / g)) : 0), has = (l) => !!l.pid;
      const cst = (f) => s.lines.reduce((a, l, i) => a + (has(l) ? Math.round(f(l, i) * l.cost) : 0), 0), sold = (f) => s.lines.reduce((a, l, i) => a + (has(l) ? Math.round(f(l, i) * l.price) : 0), 0);
      const made = (f) => sold(f) - share(sold(f)) - cst(f);
      if (dayOf(s.at) === day) { billed += s.total; n++; profit += made((l) => l.qty); }
      const back = s.lines.map(() => 0);
      for (const r of s.rets) { const was = made((l, i) => back[i]); for (const [i, q] of r.lines) { back[i] = Math.round((back[i] + q) * 1000) / 1000; if (Math.round((s.lines[i].qty - back[i]) * 1000) <= 0) back[i] = s.lines[i].qty; } if (dayOf(r.at) === day) profit -= made((l, i) => back[i]) - was; }
    }
    return { billed, n, profit };
  }
}

test('2,400 random actions: dues, statements, stock, drawer, sales and profit equal a separate plain sum', { timeout: 900000 }, () => {
  let sd = 1332026; const R = () => { sd = (sd + 0x6D2B79F5) | 0; let x = Math.imul(sd ^ (sd >>> 15), 1 | sd); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; // (fixed seed)
  const I = (a, b) => a + Math.floor(R() * (b - a + 1)), one = (l) => l[Math.floor(R() * l.length)], maybe = (x) => R() < x;
  const k = shop(D0 - 400 * DAY + 9 * 3600e3), P = new Plain(), cs = ['Rahim', 'Karim', 'Salma', 'Jamal', 'Nasrin'].map((n) => k.cust(n)), sup = ['ACI', 'Akij'].map((name) => k.do('saveSupplier', { name }).id);
  for (let i = 0; i < 8; i++) { const price = I(500, 9000), cost = Math.max(1, Math.round(price * (0.6 + R() * 0.3))), id = k.do('saveProduct', { nameEn: 'Item ' + i, nameBn: '', price, cost, unit: 'pcs' }).id; P.prods.set(id, { price, cost, name: 'Item ' + i }); k.do('adjustStock', { productId: id, qty: 100 }); P.add(P.counts, { pid: id, by: 100000 }); }
  const pids = [...P.prods.keys()], meth = () => (maybe(0.75) ? 'cash' : one(['bkash', 'nagad'])), done = {};
  const mkLines = () => [...new Set(Array.from({ length: I(1, 4) }, () => one(pids)))].map((pid) => { const p = P.prods.get(pid), l = { pid, qty: maybe(0.7) ? I(1, 6) : I(1, 40) / 8, price: maybe(0.8) ? p.price : I(500, 9000), once: maybe(0.3) };
    if (maybe(0.12)) { const t = I(10, 90) * 100; let q = Math.round((t / l.price) * 1e6) / 1e6; if (Math.round(q * l.price) !== t) q = t / l.price; l.qty = q; l.taka = t; } return l; });
  const api = (ls) => ls.map((l) => (l.pid ? { productId: l.pid, name: P.prods.get(l.pid).name, qty: l.qty, price: l.price, oneOff: l.once || undefined, taka: l.taka } : { name: 'typed', qty: 1, price: l.price, amountOnly: true }));
  const live = () => P.sales, pick = (f = () => true) => one(P.sales.slice(-60).filter(f));
  const sell = (c, given) => {
    const lines = mkLines(); if (maybe(0.1)) lines.push({ pid: null, qty: 1, price: I(1, 90) * 100 });
    const g = lines.reduce((a, l) => a + Math.round(l.qty * l.price), 0), disc = maybe(0.3) ? I(0, Math.floor(g / 5)) : 0, total = g - disc, method = meth(), gave = c ? given(total) : total;
    if (!(total > 0)) return;
    const r = k.do('createSale', { customerId: c || CASH, items: api(lines), paid: gave, discount: disc, method });
    for (const l of lines) if (l.pid) { const p = P.prods.get(l.pid); l.cost = p.cost; if (!l.once) p.price = l.price; }
    const s = P.add(P.sales, { id: r.id, c, at: k.now, lines, disc, total, paid: Math.min(gave, total), method, rets: [] });
    if (gave > total) P.add(P.money, { c, at: k.now, amount: gave - total, method, extra: s, id: k.db.get("SELECT id FROM entries WHERE note = '#change' AND ref_id = ?", r.id).id });
  };
  const lastBuy = (pid) => P.buys.filter((b) => !b.pay && b.lines.some((l) => l.pid === pid)).sort((a, b) => a.at - b.at || a.n - b.n).pop();
  const lineOf = (b, pid) => b.lines.find((l) => l.pid === pid);
  const unbuy = (b) => { const ok = b.lines.filter((l) => lastBuy(l.pid) === b && P.prods.get(l.pid).cost === l.cost); P.buys = P.buys.filter((x) => x !== b); return ok; }; // (→ the lines whose price is still the product's)
  const settle = (l) => { const b = lastBuy(l.pid), c = b ? lineOf(b, l.pid).cost : l.was; if (c > 0) P.prods.get(l.pid).cost = c; };
  const buyLines = () => [...new Set(Array.from({ length: I(1, 3) }, () => one(pids)))].map((pid) => ({ pid, qty: I(1, 30), cost: Math.max(1, Math.round(P.prods.get(pid).cost * (0.8 + R() * 0.4))) }));
  const buyApi = (ls) => ls.map((l) => ({ productId: l.pid, name: P.prods.get(l.pid).name, qty: l.qty, cost: l.cost }));
  const A = {
    cash: [12, () => sell(null)], baki: [10, () => sell(one(cs), () => 0)], part: [9, () => sell(one(cs), (t) => I(0, t))], extra: [9, () => sell(one(cs), (t) => t + I(1, 60) * 100)],
    pay: [7, () => { const c = one(cs), amount = I(1, 400) * 50, method = meth(), id = k.do('createPayment', { customerId: c, amount, method }).id; P.add(P.money, { c, at: k.now, amount, method, id }); }],
    payOne: [7, () => { const s = pick((x) => x.c && k.left(x.id) > 0); if (!s) return; const method = meth(), r = k.do('createPayment', { customerId: s.c, amount: I(1, 200) * 100, method, entryId: s.id }); P.add(P.money, { c: s.c, at: k.now, amount: r.amount, method, id: r.id, ref: s }); }],
    change: [5, () => { const c = one(cs.filter((x) => P.due(x) < 0)); if (!c) return; const owed = -P.due(c), amount = maybe(0.5) ? owed : I(1, owed); const id = k.do('giveChange', { customerId: c, amount }).id; P.add(P.money, { c, at: k.now, amount, back: true, method: 'cash', id }); }],
    edit: [11, () => {
      const s = pick((x) => !x.rets.length); if (!s) return; const keep = maybe(0.35), lines = s.lines.map((l) => ({ ...l })); let { disc, paid } = s;
      if (!keep) { const l = one(lines); if (l.pid && !l.taka) { if (maybe(0.5)) l.qty = I(1, 9); else l.price = I(500, 9000); } if (maybe(0.3) && lines.length > 1) lines.splice(I(0, lines.length - 1), 1); if (maybe(0.3)) { const p = one(pids); if (!lines.some((x) => x.pid === p)) lines.push({ pid: p, qty: I(1, 4), price: P.prods.get(p).price }); } disc = Math.min(disc, 50); if (maybe(0.4)) paid = I(0, 20000); }
      const g = lines.reduce((a, l) => a + Math.round(l.qty * l.price), 0), total = g - Math.min(disc, g); if (!(total > 0)) return; paid = s.c ? Math.min(paid, total) : total;
      const r = k.do('editSale', { entryId: s.id, items: api(lines.map((l) => ({ ...l, once: false }))), paid, discount: disc, method: s.method });
      for (const l of lines) if (l.pid) { const o = s.lines.find((x) => x.pid === l.pid); l.cost = o ? o.cost : P.prods.get(l.pid).cost; }
      Object.assign(s, { id: r.id, lines, disc: Math.min(disc, g), total, paid });
    }],
    ret: [8, () => {
      const s = pick((x) => x.lines.some((l, i) => l.qty - x.rets.reduce((a, r) => a + (r.lines.find((y) => y[0] === i) || [0, 0])[1], 0) > 0.0005)); if (!s) return;
      const open = s.lines.map((l, i) => Math.max(0, Math.round((l.qty - s.rets.reduce((a, r) => a + (r.lines.find((y) => y[0] === i) || [0, 0])[1], 0)) * 1000) / 1000)), all = maybe(0.4);
      const lines = open.map((q, i) => [i, all ? q : maybe(0.5) ? Math.min(q, I(1, 3)) : 0]).filter((x) => x[1] > 0); if (!lines.length) return;
      const g = P.gross(s), before = s.rets.reduce((a, r) => a + r.amount, 0), whole = open.every((q, i) => q - (lines.find((x) => x[0] === i) || [0, 0])[1] < 0.0005);
      const amount = whole ? s.total - before : Math.min(s.total - before, Math.round(lines.reduce((a, [i, q]) => a + Math.round(q * s.lines[i].price), 0) * (s.total / g))); if (!(amount > 0)) return;
      const refund = !s.c || maybe(0.3), r = k.do('returnItems', { saleId: s.id, lines: lines.map(([line, qty]) => ({ line, qty })), refund });
      assert.equal(r.amount, amount); s.rets.push({ id: r.id, at: k.now, n: ++P.seq, lines, amount, refunded: refund ? amount : 0 });
    }],
    unret: [3, () => { const s = pick((x) => x.rets.length); if (!s) return; const r = s.rets[s.rets.length - 1]; k.do('voidEntry', { entryId: r.id, reason: 'x' }); s.rets.pop(); }],
    cancel: [6, () => { const s = pick((x) => (maybe(0.5) ? P.money.some((m) => m.extra === x) : true)); if (!s) return; k.do('voidEntry', { entryId: s.id, reason: 'x' }); P.dropSale(s); }],
    cancelPay: [3, () => { const m = one(P.money.slice(-40).filter((x) => !x.back && !x.extra && x.id)); if (!m) return; k.do('voidEntry', { entryId: m.id, reason: 'x' }); P.money = P.money.filter((x) => x !== m); }],
    del: [5, () => {
      const s = pick((x) => (maybe(0.5) ? P.money.some((m) => m.extra === x) : true)); if (!s) return;
      const pv = k.do('txDeletePreview', { entryId: s.id }), r = k.do('txDelete', { entryId: s.id }), back = maybe(0.4); if (back) { k.do('txUndoDelete', { token: r.token }); done.putback = (done.putback || 0) + 1; return; }
      P.money = P.money.filter((m) => m.ref !== s); P.dropSale(s); if (s.c) assert.equal(pv.due.after, P.due(s.c));
    }],
    delMany: [2, () => { const l = [...new Set([pick(), pick(), pick()])].filter(Boolean); if (!l.length) return; k.do('txDeleteMany', { entryIds: l.map((s) => s.id) }); const gone = l; P.money = P.money.filter((m) => !gone.includes(m.ref));
      // (all of them are off the khata before what was handed back is worked out)
      P.sales = P.sales.filter((s) => !gone.includes(s)); const xs = P.money.filter((m) => gone.includes(m.extra)), h = xs.map((x) => P.handed(x, () => false)); xs.forEach((x, i) => { x.amount = h[i]; x.extra = x.id = null; }); P.money = P.money.filter((m) => m.amount > 0); }],
    buy: [6, () => { const s = one(sup), lines = buyLines(), total = lines.reduce((a, l) => a + Math.round(l.qty * l.cost), 0), paid = maybe(0.5) ? I(0, total) : 0, method = meth(); const r = k.do('createPurchase', { supplierId: s, items: buyApi(lines), paid, method }); for (const l of lines) { l.was = P.prods.get(l.pid).cost; P.prods.get(l.pid).cost = l.cost; } P.add(P.buys, { id: r.id, s, at: k.now, lines, total, paid, method }); }],
    paySup: [4, () => { const s = one(sup), amount = I(1, 300) * 100, method = meth(), r = k.do('paySupplier', { supplierId: s, amount, method }); P.add(P.buys, { id: r.id, s, at: k.now, pay: true, amount, method }); }],
    editBuy: [6, () => {
      const b = one(P.buys.slice(-25)); if (!b) return;
      if (b.pay) { const amount = maybe(0.4) ? b.amount : I(1, 300) * 100; b.id = k.do('editPurchase', { purchaseId: b.id, amount, method: b.method, note: 'n' }).id; b.amount = amount; return; }
      const lines = b.lines.map((l) => ({ ...l })); if (!maybe(0.35)) { const l = one(lines); if (maybe(0.5)) l.cost = Math.max(1, Math.round(l.cost * (0.8 + R() * 0.4))); else l.qty = I(1, 30); if (lines.length > 1 && maybe(0.25)) lines.pop(); if (maybe(0.25)) { const p = one(pids); if (!lines.some((x) => x.pid === p)) lines.push({ pid: p, qty: 2, cost: Math.max(1, Math.round(P.prods.get(p).cost * 1.1)) }); } }
      const total = lines.reduce((a, l) => a + Math.round(l.qty * l.cost), 0), paid = Math.min(b.paid, total); b.id = k.do('editPurchase', { purchaseId: b.id, items: buyApi(lines), paid, method: b.method }).id;
      const mine = unbuy(b), old = b.lines; for (const l of lines) { const o = old.find((x) => x.pid === l.pid); l.was = o ? o.was : P.prods.get(l.pid).cost; }
      Object.assign(b, { lines, total, paid }); P.buys.push(b); for (const l of mine) settle(l); for (const l of lines) if (!old.some((x) => x.pid === l.pid) && lastBuy(l.pid) === b) P.prods.get(l.pid).cost = l.cost;
    }],
    cancelBuy: [3, () => { const b = one(P.buys.slice(-25)); if (!b) return; k.do('voidPurchase', { purchaseId: b.id, reason: 'x' }); if (b.pay) P.buys = P.buys.filter((x) => x !== b); else for (const l of unbuy(b)) settle(l); }],
    typed: [2, () => { const id = one(pids), p = P.prods.get(id); p.cost = Math.max(1, Math.round(p.cost * (0.8 + R() * 0.4))); p.price = I(500, 9000); k.do('saveProduct', { id, nameEn: p.name, nameBn: '', price: p.price, cost: p.cost }); }],
    expense: [4, () => { const amount = I(1, 90) * 100, method = meth(), id = k.do('addExpense', { amount, category: 'Tea', method }).id; P.add(P.exp, { id, at: k.now, amount, method }); }],
    unexp: [1, () => { const e = one(P.exp.slice(-20)); if (!e) return; k.do('deleteExpense', { id: e.id }, { approverId: 'x' }); P.exp = P.exp.filter((x) => x !== e); }],
    count: [3, () => { const pid = one(pids), to = I(0, 200); const was = P.stock(pid); k.do('adjustStock', { productId: pid, qty: to }); if (to * 1000 !== was) P.add(P.counts, { pid, by: to * 1000 - was }); }],
    close: [5, () => { const day = dayOf(k.now - (maybe(0.7) ? 0 : I(1, 3) * DAY)), c = P.closed.get(day); if (c && !c.reopened) return; const counted = Math.max(0, I(0, 3000) * 100), opening = P.opening(day), expected = opening + P.net(day); const r = k.do('closeDay', { day, counted }); assert.deepEqual([r.expected, r.diff], [expected, counted - expected]); P.closed.set(day, { counted, opening, expected }); }],
    reopen: [1, () => { const d = one([...P.closed].filter(([, c]) => !c.reopened).slice(-4)); if (!d) return; k.do('reopenDay', { day: d[0] }); d[1].reopened = true; }],
  };
  const bag = Object.entries(A).flatMap(([n, [w]]) => Array(w).fill(n)); let acts = 0, looks = 0;
  const look = (n) => {
    looks++; const at = `after action ${acts} (${n})`;
    for (const c of cs) { assert.equal(k.due(c), P.due(c), at + ' due'); assert.equal(k.svc.khataStatement({ id: c }).closing, P.due(c), at + ' statement');
      const b = allocateBaki(k.svc.entriesOf(c)); assert.equal([...b.debts.values()].reduce((a, d) => a + d.left, 0) - b.advance, P.due(c), at + ' what is open'); }
    for (const s of sup) { assert.equal(k.svc.getSupplier({ id: s }).owed, P.supplier(s), at + ' supplier'); assert.equal(k.svc.supplierStatement({ id: s }).closing, P.supplier(s)); }
    const lv = k.svc.stockLevels(), ps = new Map(k.svc.listProducts({ includeArchived: true }).map((p) => [p.id, p]));
    for (const p of pids) { assert.equal(Math.round(lv[p] * 1000), P.stock(p), at + ' stock'); assert.deepEqual([ps.get(p).price, ps.get(p).cost], [P.prods.get(p).price, P.prods.get(p).cost], at + ' price, cost of ' + P.prods.get(p).name); }
    for (const back of [0, I(1, 20)]) {
      const day = dayOf(k.now - back * DAY), d = k.drawer(day), c = P.closed.get(day), a = Date.parse(day) - 6 * 3600e3, T = k.svc.report({ from: a, to: a + DAY, lite: true }).totals, w = P.day(day);
      assert.equal(k.net(day), P.net(day), at + ' drawer of ' + day); if (c && !c.reopened) assert.deepEqual([d.opening, d.closed.expected, d.closed.counted], [c.opening, c.expected, c.counted], at + ' a closed day'); else assert.deepEqual([d.opening, d.expected], [P.opening(day), P.opening(day) + P.net(day)], at + ' opening of ' + day);
      assert.deepEqual([T.billed, T.sales, T.profit], [w.billed, w.n, w.profit], at + ' sales, profit of ' + day);
    }
  };
  while (acts < 2400) {
    const n = one(bag); A[n][1](); done[n] = (done[n] || 0) + 1; acts++; k.now += I(1, 240) * 1000;
    if (maybe(0.07)) k.now = Math.floor((k.now + 6 * 3600e3) / DAY) * DAY - 6 * 3600e3 + (maybe(0.75) ? 1 : I(2, 4)) * DAY + 9 * 3600e3; // (another day; now and then some days are missed)
    if (acts % 6 === 0) look(n);
  }
  look('end');
  const days = [...new Set(P.sales.flatMap((s) => [dayOf(s.at), ...s.rets.map((r) => dayOf(r.at))]))], T = k.svc.report({ from: 0, to: k.now + DAY, lite: true }).totals, sum = days.map((d) => P.day(d)).reduce((a, d) => [a[0] + d.billed, a[1] + d.n, a[2] + d.profit], [0, 0, 0]);
  assert.deepEqual([T.billed, T.sales, T.profit], sum); for (const n of [...Object.keys(A), 'putback']) assert.ok(done[n] > 5, n + ' was tried'); assert.ok(looks > 390 && live().length > 300);
});
