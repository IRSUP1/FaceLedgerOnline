'use strict';
// b130: an expense corrected with the owner's PIN (at the end); a return takes its goods' profit off — at the SALE's own prices, on the day it came back; no entry is changed.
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

const DAY = 86400000, seller = nacl.sign.keyPair(), real = Date.now;
const D0 = Math.floor((real() + 6 * 3600e3) / DAY) * DAY - 6 * 3600e3; // today 00:00, Bangladesh
const CASH = 'cash-sale';
function shop() {
  const db = new LocalDB(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fl-ret-')), 'r.db'));
  const lic = createOfflineLicence({ db, nacl, publicKey: seller.publicKey, randomBytes: (n) => crypto.randomBytes(n), trialDays: 365, now: real });
  const be = createBackend({ db, config: {}, appVersion: 't', platform: 'offline', emit: () => {}, log: { info() {}, warn() {}, error() {} }, newId: () => crypto.randomUUID(), offline: true, licenceProvider: lic });
  be.svc.setupOwner({ name: 'Owner', pin: '1234' });
  const s = be.svc, at = (ts, f) => { Date.now = () => ts; try { return f(); } finally { Date.now = real; } };
  const prod = (nameEn, price, cost) => { s.saveProduct({ nameEn, nameBn: '', price, cost, unit: 'pcs' }); return s.listProducts().find((p) => p.name_en === nameEn); };
  const line = (p, qty, price) => ({ productId: p.id, name: p.name, qty, price: price || p.price });
  const sell = (ts, items, o = {}) => at(ts, () => s.createSale({ customerId: CASH, items, paid: null, method: 'cash', ...o }));
  const back = (ts, saleId, lines, refund = true) => at(ts, () => s.returnItems({ saleId, lines, refund }));
  const rep = (a, b, lite) => { const r = s.report({ from: a, to: b, ...(lite ? { lite: true } : {}) }); if (!lite) sums(s, r, a, b); return r; };
  const hash = () => crypto.createHash('sha256').update(JSON.stringify(db.all('SELECT * FROM entries ORDER BY id'))).digest('hex');
  return { db, be, s, at, prod, line, sell, back, rep, hash };
}
/** the totals are the sum of the days, and of the items (an item's profit is before the bill discount); lite = full */
function sums(s, r, a, b) {
  const T = r.totals, add = (l, k) => l.reduce((x, y) => x + y[k], 0);
  assert.equal(add(r.days, 'profit'), T.profit); assert.equal(add(r.days, 'returnsProfit'), T.returnsProfit);
  if (r.items.length < 30) assert.equal(add(r.items, 'profit') - T.costedDiscount, T.profit);
  assert.equal(T.netProfit, T.profit - T.expensesTotal);
  assert.deepEqual(s.report({ from: a, to: b, lite: true }).totals, T);
  assert.ok(T.uncostedRevenue >= 0 && T.amountSales >= 0);
}

test('returned goods come off the profit: all, a part, another day, another month', () => {
  const k = shop(), p = k.prod('Soap', 40000, 30000);
  const a = k.sell(D0 + 1000, [k.line(p, 1)]); assert.equal(k.rep(D0, D0 + DAY).totals.profit, 10000);
  const r1 = k.back(D0 + 2000, a.id, [{ line: 0, qty: 1 }]);
  let R = k.rep(D0, D0 + DAY); assert.equal(R.totals.profit, 0); assert.equal(R.totals.returnsProfit, 10000); assert.equal(R.totals.billed, 40000); assert.equal(R.items.length, 0); assert.equal(R.totals.uncostedRevenue, 0);
  k.s.voidEntry({ entryId: r1.id, reason: 'x' }); R = k.rep(D0, D0 + DAY); assert.equal(R.totals.profit, 10000); assert.equal(R.totals.returnsProfit, 0);
  const b = k.sell(D0 + 3000, [k.line(p, 3)]); k.back(D0 + 4000, b.id, [{ line: 0, qty: 1 }]);
  R = k.rep(D0, D0 + DAY); assert.equal(R.totals.profit, 10000 + 20000); assert.deepEqual(R.items.map((i) => [i.qty, i.amount, i.profit]), [[3, 120000, 30000]]);
  // sold yesterday, back today
  const c = k.sell(D0 - DAY + 1000, [k.line(p, 1)]); const y0 = k.rep(D0 - DAY, D0).totals; k.back(D0 + 5000, c.id, [{ line: 0, qty: 1 }]);
  assert.deepEqual(k.rep(D0 - DAY, D0).totals, y0); assert.equal(y0.profit, 10000); assert.equal(k.rep(D0, D0 + DAY).totals.profit, 20000); assert.equal(k.rep(D0 - 6 * DAY, D0 + DAY).totals.profit, 30000);
  // sold 40 days ago, back 3 days ago: only that day
  const d = k.sell(D0 - 40 * DAY, [k.line(p, 1)]), m0 = k.rep(D0 - 41 * DAY, D0 - 39 * DAY); k.back(D0 - 3 * DAY + 60e3, d.id, [{ line: 0, qty: 1 }]);
  assert.deepEqual(k.rep(D0 - 41 * DAY, D0 - 39 * DAY).totals, m0.totals);
  R = k.rep(D0 - 3 * DAY, D0 - 2 * DAY); assert.equal(R.totals.profit, -10000); assert.equal(R.totals.sales, 0); assert.equal(R.totals.billed, 0); assert.deepEqual(R.days.map((x) => [x.billed, x.profit]), [[0, -10000]]); assert.deepEqual(R.items.map((i) => [i.qty, i.amount, i.profit]), [[-1, -40000, -10000]]);
});

test('a bill with a discount, rounding, in parts: exactly 0 is left', () => {
  const k = shop(), p = k.prod('Oil', 33333, 21111), q = k.prod('Salt', 1777, 0), w = k.prod('Rice', 7001, 6003);
  const a = k.sell(D0 + 1000, [k.line(p, 3), k.line(q, 2), k.line(w, 1.375), { amountOnly: true, name: 'x', qty: 1, price: 999 }], { discount: 1234 });
  const n = k.s.entryDetail({ id: a.id }).returnable.length, T0 = k.rep(D0, D0 + DAY).totals; assert.ok(T0.profit > 0 && T0.uncostedRevenue > 0);
  let ts = D0 + 2000; for (const [line, qty] of [[0, 1], [2, 0.333], [0, 1], [1, 1], [2, 0.333], [0, 1], [1, 1], [2, 0.709]]) { k.back(ts, a.id, [{ line, qty }]); ts += 1000; k.rep(D0, D0 + DAY); }
  let R = k.rep(D0, D0 + DAY); assert.equal(R.totals.profit, 0); assert.equal(R.totals.cogs, 0); assert.equal(R.totals.returnsProfit, T0.profit);
  assert.equal(n, 4); assert.equal(R.totals.amountSales, 999); k.back(ts, a.id, [{ line: 3, qty: 1 }]); R = k.rep(D0, D0 + DAY); assert.equal(R.totals.amountSales, 0); assert.equal(R.totals.uncostedRevenue, 0); assert.equal(R.uncosted.rows.length, 0); assert.equal(R.totals.billed, T0.billed);
  // sold by taka: ৳50 of rice (0.714184… kg), all of it back
  const t1 = k.sell(D0 - 2 * DAY, [{ ...k.line(w, 1), taka: 5000 }]), P = k.rep(D0 - 2 * DAY - 1000, D0 - DAY).totals.profit; assert.ok(P > 0); k.back(D0 - 2 * DAY + 1000, t1.id, [{ line: 0, qty: k.s.entryDetail({ id: t1.id }).returnable[0] }]);
  R = k.rep(D0 - 2 * DAY - 1000, D0 - DAY); assert.equal(R.totals.profit, 0); assert.equal(R.items.length, 0);
});

test('the buying price is the SALE\'s: its own, or a late cost of its time — never today\'s', () => {
  const k = shop(), p = k.prod('Tea', 40000, 30000);
  const a = k.sell(D0 - 5 * DAY, [k.line(p, 1)]);
  k.s.saveProduct({ id: p.id, nameEn: 'Tea', nameBn: '', price: 45000, cost: 38000, unit: 'pcs' });
  k.back(D0 + 1000, a.id, [{ line: 0, qty: 1 }]); assert.equal(k.rep(D0, D0 + DAY).totals.profit, -10000);
  // no price at the sale → a late cost for its days; the return's own day has another price
  const q = k.prod('Sugar', 10000, 0), b = k.sell(D0 - 10 * DAY, [k.line(q, 2)]); k.back(D0 - 2 * DAY + 1000, b.id, [{ line: 0, qty: 1 }]);
  let R = k.rep(D0 - 2 * DAY, D0 - DAY); assert.equal(R.totals.profit, 0); assert.equal(R.totals.returnsProfit, 0);
  k.s.saveCosts({ rows: [{ productId: q.id, cost: 7000 }], from: D0 - 11 * DAY, to: D0 - 9 * DAY, apply: true });
  assert.equal(k.rep(D0 - 11 * DAY, D0 - 9 * DAY).totals.profit, 6000); assert.equal(k.rep(D0 - 2 * DAY, D0 - DAY).totals.profit, -3000);
  k.s.saveProduct({ id: q.id, nameEn: 'Sugar', nameBn: '', price: 10000, cost: 9900, unit: 'pcs' }); assert.equal(k.rep(D0 - 2 * DAY, D0 - DAY).totals.profit, -3000);
});

test('no buying price, an amount, a return with no items', () => {
  const k = shop(), p = k.prod('Salt', 5000, 0), q = k.prod('Soap', 40000, 30000); k.s.saveSettings({ key: 'profit', value: { guessPct: '10' } });
  const a = k.sell(D0 + 1000, [k.line(p, 4)]), b = k.sell(D0 + 1500, [{ amountOnly: true, name: 'Amount', qty: 1, price: 30000 }]); k.sell(D0 + 1600, [k.line(q, 1)]);
  let R = k.rep(D0, D0 + DAY); assert.equal(R.totals.uncostedRevenue, 50000); assert.equal(R.guessProfit, 3000);
  k.back(D0 + 2000, a.id, [{ line: 0, qty: 1 }]); R = k.rep(D0, D0 + DAY); assert.equal(R.totals.profit, 10000); assert.equal(R.totals.uncostedRevenue, 45000); assert.equal(R.uncosted.rows[0].qty, 3); assert.deepEqual(k.s.uncostedProducts({ from: D0, to: D0 + DAY }), R.uncosted);
  k.back(D0 + 3000, b.id, [{ line: 0, qty: 1 }]); R = k.rep(D0, D0 + DAY); assert.equal(R.totals.amountSales, 0); assert.equal(R.guessProfit, 0); assert.equal(R.guessAll, 1500); assert.equal(R.totals.uncostedRevenue, 15000); assert.deepEqual(k.s.uncostedProducts({ from: D0, to: D0 + DAY }), R.uncosted);
  k.back(D0 + 3500, a.id, [{ line: 0, qty: 3 }]); R = k.rep(D0, D0 + DAY); assert.equal(R.uncosted.rows.length, 0); assert.equal(R.totals.uncostedRevenue, 0); assert.equal(R.totals.returnsUnknown, 0);
  const id = k.s.createCustomer({ name: 'Karim' }).id; k.s.createSale({ customerId: id, items: [k.line(q, 2)], paid: 0 }); const P = k.rep(D0, D0 + DAY + 1).totals.profit;
  k.s.createReturn({ customerId: id, amount: 39000, refunded: 0 }); R = k.rep(D0, D0 + DAY + 1); assert.equal(R.totals.profit, P); assert.equal(R.totals.returnsUnknown, 39000);
});

test('cash back or off the baki: the same profit; dues, drawer and stock as before; the entries are not touched', () => {
  const k = shop(), p = k.prod('Soap', 40000, 30000), id = k.s.createCustomer({ name: 'Rafiq' }).id, stock = () => k.s.listProducts().find((x) => x.id === p.id).stock, s0 = stock();
  const a = k.sell(D0 + 1000, [k.line(p, 1)]), b = k.sell(D0 + 2000, [k.line(p, 1)], { customerId: id, paid: 0 });
  k.back(D0 + 3000, a.id, [{ line: 0, qty: 1 }]); let R = k.rep(D0, D0 + DAY); assert.equal(R.totals.profit, 10000); assert.equal(R.cash.refunds, 40000); assert.equal(k.s.getCustomer({ id }).due, 40000);
  k.back(D0 + 4000, b.id, [{ line: 0, qty: 1 }], 0); R = k.rep(D0, D0 + DAY); assert.equal(R.totals.profit, 0); assert.equal(R.cash.refunds, 40000); assert.equal(k.s.getCustomer({ id }).due, 0); assert.equal(stock(), s0);
  assert.equal(R.totals.billed, 80000); assert.equal(R.totals.credit, 40000); assert.equal(R.totals.returns, 80000);
  const row = k.db.all("SELECT * FROM entries WHERE type = 'return'").map((e) => k.db.decode('entries', e))[0]; assert.equal(row.items[0].cost, undefined); // (a return never had a cost in it)
  const h = k.hash(); k.rep(D0 - 40 * DAY, D0 + DAY); k.s.uncostedProducts({ from: D0, to: D0 + DAY }); assert.equal(k.hash(), h);
  // the whole sale cancelled: its returns go with it, nothing is taken off twice
  k.s.voidEntry({ entryId: a.id, reason: 'x' }); assert.equal(k.rep(D0, D0 + DAY).totals.profit, 0); assert.equal(k.rep(D0, D0 + DAY).totals.returnsProfit, 10000); // (b's own)
});

test('many sales and returns over 30 days: every period adds up', () => {
  const k = shop(); let z = 7; const rnd = (n) => { z = (z * 1103515245 + 12345) % 2147483648; return z % n; };
  const ps = Array.from({ length: 12 }, (_, i) => k.prod('P' + i, 1000 + rnd(9000), i % 4 === 3 ? 0 : 500 + rnd(3000)));
  for (let i = 0; i < 80; i++) {
    const ts = D0 - rnd(30) * DAY + 1000 + rnd(80000) * 1000, s = k.sell(ts, Array.from({ length: 1 + rnd(3) }, () => k.line(ps[rnd(12)], 1 + rnd(4) / 4)), rnd(3) ? {} : { discount: 100 + rnd(400) });
    if (rnd(2)) { const back = k.s.entryDetail({ id: s.id }).returnable, r = k.back(Math.min(D0 + DAY - 1, ts + rnd(6) * DAY + 5), s.id, back.map((q, line) => ({ line, qty: rnd(2) ? q : q / 2 }))); if (!rnd(5)) k.s.voidEntry({ entryId: r.id, reason: 'x' }); }
  }
  let sum = 0; for (let d = 29; d >= 0; d--) sum += k.rep(D0 - d * DAY, D0 - (d - 1) * DAY).totals.profit;
  assert.equal(k.rep(D0 - 29 * DAY, D0 + DAY).totals.profit, sum);
});

test('an expense is corrected only with the owner\'s PIN; the report, the cash book and the log follow', async () => {
  const k = shop(), x = k.at(D0 + 1000, () => k.s.addExpense({ amount: 50000, category: 'Rent', note: 'a' })), get = () => k.s.listExpenses({ from: 0 }).find((e) => e.id === x.id), b0 = JSON.stringify(get());
  const good = { id: x.id, amount: 60000, category: 'Salary', note: 'b', method: 'bkash', at: D0 - DAY + 5000 };
  assert.throws(() => k.s.editExpense(good), /Wrong PIN/);
  for (const a of [good, { ...good, pin: '9999' }, { ...good, ticket: 'x' }, { ...good, approverId: 'x', via: 'pin' }]) assert.equal((await k.be.invoke('svc.editExpense', a)).code, 'bad_pin');
  for (const a of [{ ...good, at: real() + 3600e3 }, { ...good, amount: 0 }, { ...good, amount: 1.5 }, { ...good, at: 'x' }]) assert.equal((await k.be.invoke('svc.editExpense', { ...a, pin: '1234' })).code, 'invalid');
  assert.equal(JSON.stringify(get()), b0);
  const row0 = k.db.getRow('expenses', x.id); assert.equal((await k.be.invoke('svc.editExpense', { ...good, pin: '1234' })).ok, true); const row = k.db.getRow('expenses', x.id);
  assert.deepEqual([row.amount, row.category, row.note, row.method, row.at, row.staff_id], [60000, 'Salary', 'b', 'bkash', D0 - DAY + 5000, row0.staff_id]);
  assert.equal(k.rep(D0, D0 + DAY).totals.expensesTotal, 0); const y = k.rep(D0 - DAY, D0); assert.equal(y.totals.netProfit, -60000); assert.equal(y.cash.expenses, 0); assert.deepEqual(y.expensesByCategory, [{ category: 'Salary', amount: 60000 }]);
  const d = JSON.parse(k.s.auditLog({ limit: 9 }).find((a) => a.action === 'expense.edit').detail);
  assert.deepEqual([d.o, d.n, d.via, d.approver], [{ amount: 50000, category: 'Rent', method: 'cash', at: D0 + 1000 }, { amount: 60000, category: 'Salary', method: 'bkash', at: D0 - DAY + 5000 }, 'pin', 'Owner']);
});
