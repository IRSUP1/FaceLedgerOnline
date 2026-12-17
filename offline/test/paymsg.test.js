#!/usr/bin/env node
'use strict';
// b117: reading a bKash / Nagad / Rocket "money received" message (shared/paymsg.js). node test/paymsg.test.js
const test = require('node:test');
const assert = require('node:assert');
const { parsePayMsg } = require('../../shared/paymsg.js');

const OWN = ['01711-223344', '01811556677'];
const at = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h, mi).getTime();
const ok = (text, want, own = OWN) => {
  const r = parsePayMsg(text, own);
  assert.ok(r, 'parsed: ' + text);
  for (const [k, v] of Object.entries(want)) assert.deepStrictEqual(r[k], v, `${k} of: ${text}`);
  return r;
};
const none = (text) => assert.strictEqual(parsePayMsg(text, OWN), null, 'must be null: ' + text);

test('bKash: received (English)', () => {
  ok('You have received Tk 500.00 from 01712345678. Ref 12. Fee Tk 0.00. Balance Tk 1,234.56. TrxID 9GH7A2B3C4 at 12/12/2026 14:30',
    { provider: 'bkash', amount: 50000, sender: '01712345678', trxId: '9GH7A2B3C4', at: at(2026, 12, 12, 14, 30) });
});
test('bKash: received payment (merchant), amount with commas', () => {
  ok('You have received payment Tk 1,250.00 from 01912345678. Fee Tk 0.00. Balance Tk 15,000.00. TrxID BLC2D3E4F5 at 01/11/2026 09:05',
    { amount: 125000, sender: '01912345678', trxId: 'BLC2D3E4F5', at: at(2026, 11, 1, 9, 5) });
});
test('bKash: received (Bangla, Bangla digits)', () => {
  ok('আপনি ০১৭১২৩৪৫৬৭৮ থেকে ৳৫০০.০০ পেয়েছেন। ফি ৳০.০০। ব্যালেন্স ৳১,২৩৪.৫৬। TrxID 9GH7A2B3C5 সময় ১২/১২/২০২৬ ১৪:৩০',
    { provider: 'bkash', amount: 50000, sender: '01712345678', trxId: '9GH7A2B3C5', at: at(2026, 12, 12, 14, 30) });
});
test('bKash: Bangla words, the name written (বিকাশ)', () => {
  ok('বিকাশ: আপনার অ্যাকাউন্টে ০১৫৫৫১২৩৪৫৬ থেকে ১,২০০ টাকা জমা হয়েছে। ব্যালেন্স ৫,০০০ টাকা। TrxID AB12CD34EF', { provider: 'bkash', amount: 120000, sender: '01555123456', trxId: 'AB12CD34EF' });
});
test('Nagad: Money Received', () => {
  ok('Money Received.\nAmount: Tk 500.00\nSender: 01812345678\nRef: N/A\nTxnID: 71ABCD12\nBalance: Tk 2,500.00\n12/12/2026 18:45',
    { provider: 'nagad', amount: 50000, sender: '01812345678', trxId: '71ABCD12', at: at(2026, 12, 12, 18, 45) });
});
test('Nagad: Cash In received (Bangla name)', () => {
  ok('নগদ: Cash In Received. Amount: Tk 2,000 Customer: 01612345678 TxnID: 7ZXY1234 Balance: Tk 3,000', { provider: 'nagad', amount: 200000, sender: '01612345678', trxId: '7ZXY1234' });
});
test('Rocket: 12-digit sender, Tk500 with no space', () => {
  ok('Tk500.00 received from A/C:017123456780 Fee:Tk0, Your A/C Balance: Tk1,500.00 TxnId:1234567890 Date:12-DEC-26 02:30:00 pm.',
    { provider: 'rocket', amount: 50000, sender: '01712345678', trxId: '1234567890', at: at(2026, 12, 12, 14, 30) });
});
test('Rocket: the name in it (DBBL)', () => {
  ok('DBBL Rocket: Tk 1,000.00 received from 019876543210. TxnId: 9876543210', { provider: 'rocket', amount: 100000, sender: '01987654321' });
});
test('the Balance line comes before the amount: never the balance', () => {
  ok('Balance Tk 9,999.00. You have received Tk 250.00 from 01712345678. TrxID QWER1234TY', { amount: 25000 });
  ok('Your balance is Tk 4,500.50 after you received Tk 300 from 01712345678 TrxID QWER1234TZ', { amount: 30000 });
});
test('the Fee / Charge number is never the amount', () => {
  ok('Fee Tk 5.00 charged. Money Received. Amount: Tk 750.00 Sender: 01812345678 TxnID: 71ABCD13', { amount: 75000 });
});
test('no TrxID: still read, trxId empty', () => {
  ok('You have received Tk 80.00 from 01712345678.', { amount: 8000, trxId: '', at: null });
});
test('the shop\'s own number in the text is not the sender', () => {
  ok('01711223344: You have received Tk 500.00 from 01712345678. TrxID 9GH7A2B3D1', { sender: '01712345678' });
  ok('To 01711-223344 received Tk 120 from 01698765432 TrxID 9GH7A2B3D2', { sender: '01698765432' });
});
test('amount with decimals and Bangla taka word', () => {
  ok('আপনি ০১৭১২৩৪৫৬৭৮ থেকে ২৫০.৫০ টাকা গ্রহণ করেছেন। TrxID 9GH7A2B3D3', { amount: 25050 });
});
test('must be null: sending, cash out, payment, bill pay, recharge, agent cash in', () => {
  none('Send Money Tk 500.00 to 01712345678 successful. Ref 1. Fee Tk 0.00. Balance Tk 1,000.00. TrxID 9GH7A2B3E1 at 12/12/2026 14:30');
  none('Cash Out Tk 1,000.00 to 01712345678 successful. Fee Tk 18.50. Balance Tk 500.00. TrxID 9GH7A2B3E2 at 12/12/2026 14:30');
  none('Payment Tk 300.00 to ABC Store (01712345678) successful. Balance Tk 700.00. TrxID 9GH7A2B3E3');
  none('Bill payment Tk 1,200 to DESCO successful. TrxID 9GH7A2B3E4');
  none('Recharge Tk 50.00 to 01712345678 successful. Balance Tk 950.00. TrxID 9GH7A2B3E5');
  none('Cash In Tk 2,000.00 from 01712345678 successful. Fee Tk 0.00. Balance Tk 2,500.00. TrxID 9GH7A2B3E6');
  none('আপনি ০১৭১২৩৪৫৬৭৮ নম্বরে ৳৫০০ পাঠিয়েছেন। TrxID 9GH7A2B3E7');
});
test('must be null: OTP and offers', () => {
  none('Your bKash verification code is 123456. Do not share it. It will expire in 2 minutes.');
  none('Get 10% cashback up to Tk 50 on payment! Offer valid till 31/12/2026. You have received an offer.');
  none('আপনার ওটিপি ৪৫৬৭৮৯। কাউকে বলবেন না।');
});
test('nothing about money', () => {
  none('Hi, I will come tomorrow.');
  none('');
  assert.strictEqual(parsePayMsg('You have received Tk 0.00 from 01712345678', OWN), null, 'an amount ≤ 0');
});
