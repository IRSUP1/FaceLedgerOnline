'use strict';
// b134: usage counts and crash counts on FaceLedger's own server. Runs the real worker.js (fake-d1.js).
//   node --test cloudflare/test/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { startWorker } = require('./fake-d1.js');

const DAY = 86400000;
const bd = (t = Date.now()) => new Date(t + 6 * 3600000).toISOString().slice(0, 10);
const id = () => crypto.randomBytes(12).toString('hex');
const row = (event, detail = '', n = 1, more = {}) => ({ day: bd(), build: 134, event, detail, n, ...more });
const crash = (kind, place, n = 1, more = {}) => ({ day: bd(), build: 134, android: '14', kind, place, n, ...more });
const part = (rows = [], crashes = [], pid = id()) => ({ id: pid, rows, crashes });
const LIMIT = "Your account has exceeded D1's free tier daily row write limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue.";
const PHONE = '01711000001', PW = 'secret1';

async function shop(srv, phone = PHONE) {
  const r = await srv.admin('POST', '/shops', { name: 'Test Store', phone, ownerName: 'Karim', plan: 'basic', days: 30, maxDevices: 20 });
  assert.equal(r.status, 200, r.text);
  await srv.admin('POST', `/shops/${r.body.shop.id}/reset-password`, { password: PW });
  return r.body.shop;
}
const login = async (srv, phone = PHONE) => srv.call('POST', '/api/v1/activate', { body: { phone, password: PW, deviceName: 'Test phone', appVersion: '1.37.0' } });
const send = (srv, token, parts) => srv.call('POST', '/api/v1/usage', { token, body: { parts } });
const all = (srv, t) => srv.sql.prepare(`SELECT * FROM ${t}`).all().map((r) => ({ ...r }));
/** Login, licence check and online backup (up, list, down) all work. */
async function othersWork(srv, why) {
  const a = await login(srv);
  assert.equal(a.status, 200, why + ': login ' + a.text);
  assert.ok(a.body.licence.sig, why + ': licence');
  const token = a.body.token;
  assert.equal((await srv.call('POST', '/api/v1/sync', { token, body: {} })).status, 200, why + ': licence check-in');
  const data = crypto.randomBytes(500), h = { id: crypto.randomBytes(10).toString('hex'), sizes: [500], ivs: [crypto.randomBytes(12).toString('base64')], salt: crypto.randomBytes(16).toString('base64'), iter: 600000, sha256: 'a'.repeat(64), bytes: 400, appVersion: '1.37.0' };
  const up = await srv.call('POST', '/api/v1/backups', { token, raw: data, headers: { 'x-fl-backup': Buffer.from(JSON.stringify(h)).toString('base64url'), 'content-type': 'application/octet-stream' } });
  assert.equal(up.status, 200, why + ': backup ' + up.text);
  const l = await srv.call('GET', '/api/v1/backups', { token });
  assert.ok(l.body.backups.some((b) => b.id === h.id), why + ': the backup is in the list');
  assert.equal((await srv.call('GET', '/api/v1/backups/' + h.id, { token })).status, 200, why + ': the backup comes back');
  srv.sql.prepare('DELETE FROM backup_uploads').run(); // (8 a day per shop: this test makes more)
}

test('counts are added up per day, build, event and detail', async () => {
  const srv = await startWorker(); await shop(srv);
  const t1 = (await login(srv)).body.token, t2 = (await login(srv)).body.token;
  const y = bd(Date.now() - DAY);
  assert.deepEqual((await send(srv, t1, [part([row('app_open'), row('sale_done', 'mode=cash,by=items', 5), row('sale_done', 'mode=cash,by=items', 2, { day: y })])])).body, { ok: true, stored: 3 });
  assert.deepEqual((await send(srv, t2, [part([row('app_open'), row('sale_done', 'mode=cash,by=items', 7)], [crash('java.lang.NullPointerException', 'FLDevicePlugin:120', 2)])])).body, { ok: true, stored: 3 });
  assert.deepEqual(all(srv, 'usage_days'), [
    { day: y, build: 134, event: 'sale_done', detail: 'mode=cash,by=items', n: 2 },
    { day: bd(), build: 134, event: 'app_open', detail: '', n: 2 },
    { day: bd(), build: 134, event: 'sale_done', detail: 'mode=cash,by=items', n: 12 },
  ]);
  assert.deepEqual(all(srv, 'crashes'), [{ day: bd(), build: 134, android: '14', kind: 'java.lang.NullPointerException', place: 'FLDevicePlugin:120', n: 2 }]);
  await othersWork(srv, 'after counts');
});

test('nothing in the tables says who sent it', async () => {
  const srv = await startWorker(); const s = await shop(srv);
  const a = (await login(srv)).body;
  await send(srv, a.token, [part([row('app_open')], [crash('page:TypeError', '12:3400')])]);
  const text = JSON.stringify([all(srv, 'usage_days'), all(srv, 'crashes'), all(srv, 'usage_calls')]);
  const sha = (x) => crypto.createHash('sha256').update(x).digest('hex');
  for (const bad of [s.id, s.code, a.deviceId, a.token, sha(a.token), sha(a.deviceId), sha(s.id), '01711000001', '203.0.113.9', sha('ip|203.0.113.9'), 'Karim', 'Test Store', 'Test phone'])
    assert.ok(!text.includes(bad), 'found ' + bad);
  // "this phone today" cannot be worked out from what the database holds (it has only the token's hash)
  const th = srv.sql.prepare('SELECT token_hash h FROM devices WHERE id = ?').get(a.deviceId).h;
  for (const x of [th, a.deviceId, s.id]) assert.ok(!text.includes(sha(`usage|${bd()}|${x}`)));
  assert.deepEqual(srv.sql.prepare("SELECT name FROM pragma_table_info('usage_days')").all().map((r) => r.name), ['day', 'build', 'event', 'detail', 'n']);
  assert.deepEqual(srv.sql.prepare("SELECT name FROM pragma_table_info('crashes')").all().map((r) => r.name), ['day', 'build', 'android', 'kind', 'place', 'n']);
  assert.equal(srv.sql.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL AND tbl_name IN ('usage_days','crashes','usage_calls')").get().n, 0, 'no extra index');
});

test('an unknown event, detail or crash shape is dropped, the rest is kept', async () => {
  const srv = await startWorker(); await shop(srv); const { token } = (await login(srv)).body;
  const r = await send(srv, token, [part([
    row('app_open'), row('customer_name', 'name=Rahim'), row('sale_done', 'mode=cash,amount=12000'), row('sale_done', 'mode=01710000003,by=items'), row('sale_done', 'by=items,mode=cash'),
    row('constructor'), row('__proto__'), row('app_open', '', 0), row('app_open', '', 5001), row('app_open', '', 1.5), row('app_open', '', '3'), row('app_open', '', 1, { day: '2020-01-01' }),
    row('app_open', '', 1, { day: bd(Date.now() + 3 * DAY) }), row('app_open', '', 1, { build: -1 }), null, 'x', row('camera_on', '', 5000),
  ], [
    crash('page:TypeError', '3:400'), crash('not_responding', ''), crash('java.lang.IllegalStateException', ''),
    crash('java.lang.Exception: Rahim 01711000001 owes 500', 'X:1'), crash('java.lang.Exception', '/data/user/0/x.db'), crash('page:TypeError', 'Rahim owes'), crash('not_responding', 'Rahim'), crash('java.lang.Error', 'A:1', 1, { android: 'Rahim' }),
  ])]);
  assert.deepEqual(r.body, { ok: true, stored: 5 });
  assert.deepEqual(all(srv, 'usage_days').map((x) => [x.event, x.detail, x.n]), [['app_open', '', 1], ['camera_on', '', 5000]]);
  assert.deepEqual(all(srv, 'crashes').map((x) => x.kind).sort(), ['java.lang.IllegalStateException', 'not_responding', 'page:TypeError']);
  assert.ok(!/Rahim|0171|12000|data\/user/.test(JSON.stringify([all(srv, 'usage_days'), all(srv, 'crashes')])));
  await othersWork(srv, 'unknown event');
});

test('too big: over 8 KB, over 60 rows, too many parts, not JSON', async () => {
  const srv = await startWorker(); await shop(srv); const { token } = (await login(srv)).body;
  assert.equal((await srv.call('POST', '/api/v1/usage', { token, raw: '{"parts":[],"x":"' + 'a'.repeat(8200) + '"}' })).status, 413);
  // no content-length: reading stops at the limit
  let sent = 0;
  const stream = new ReadableStream({ pull(c) { sent += 4096; c.enqueue(new Uint8Array(4096).fill(97)); if (sent > 4e6) c.close(); } });
  assert.equal((await srv.fetch(new Request('https://licence.test/api/v1/usage', { method: 'POST', body: stream, duplex: 'half', headers: { authorization: 'Bearer ' + token } }))).status, 413);
  assert.ok(sent < 100000, 'read only ' + sent);
  assert.equal((await send(srv, token, [part(Array.from({ length: 61 }, (_, i) => ({ day: bd(), build: i, event: 'app_open', detail: '', n: 1 })))])).status, 413);
  assert.equal((await send(srv, token, Array.from({ length: 9 }, () => part([row('app_open')])))).status, 400);
  assert.equal((await srv.call('POST', '/api/v1/usage', { token, raw: 'not json' })).status, 400);
  assert.equal((await srv.call('POST', '/api/v1/usage', { token, raw: 'null' })).status, 400);
  // the biggest allowed one (60 rows, 8 parts) fits in 8 KB and is stored
  const ps = Array.from({ length: 6 }, (_, k) => part(Array.from({ length: 10 }, (_, i) => ({ day: bd(), build: 100 + k * 10 + i, event: 'app_open', detail: '', n: 5000 }))));
  assert.deepEqual((await send(srv, token, ps)).body, { ok: true, stored: 60 });
  await othersWork(srv, 'too big');
});

test('a wrong, missing or removed token: 401 and nothing stored', async () => {
  const srv = await startWorker(); const s = await shop(srv); const { token } = (await login(srv)).body;
  assert.equal((await send(srv, 'wrong', [part([row('app_open')])])).status, 401);
  assert.equal((await srv.call('POST', '/api/v1/usage', { body: { parts: [part([row('app_open')])] } })).status, 401);
  await srv.admin('POST', `/shops/${s.id}/reset-device`, {});
  assert.equal((await send(srv, token, [part([row('app_open')])])).status, 401);
  assert.equal(srv.sql.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name = 'usage_days'").get().n, 0);
  await othersWork(srv, 'wrong token');
});

test('the same request twice counts once, also at the same moment and with new parts beside it', async () => {
  const srv = await startWorker(); await shop(srv); const { token } = (await login(srv)).body;
  const p = part([row('sale_done', 'mode=baki,by=amount', 3)], [crash('not_responding', '')]);
  assert.equal((await send(srv, token, [p])).body.stored, 2);
  assert.deepEqual((await send(srv, token, [p])).body, { ok: true, stored: 0 });
  assert.deepEqual((await send(srv, token, [p, part([row('app_open')])])).body, { ok: true, stored: 1 });
  assert.deepEqual(all(srv, 'usage_days').map((x) => [x.event, x.n]), [['app_open', 1], ['sale_done', 3]]);
  assert.equal(all(srv, 'crashes')[0].n, 1);
  const srv2 = await startWorker(); await shop(srv2); const t2 = (await login(srv2)).body.token;
  const two = await Promise.all([send(srv2, t2, [p]), send(srv2, t2, [p])]);
  assert.ok(two.every((r) => r.status === 200));
  assert.equal(all(srv2, 'usage_days')[0].n, 3);
  await othersWork(srv, 'twice');
});

test('a few requests per phone per day, then 429; another phone is not affected', async () => {
  const srv = await startWorker(); await shop(srv);
  const a = (await login(srv)).body.token, b = (await login(srv)).body.token;
  for (let i = 0; i < 4; i++) assert.equal((await send(srv, a, [part([row('app_open')])])).status, 200);
  assert.equal((await send(srv, a, [part([row('app_open')])])).status, 429);
  assert.equal((await send(srv, b, [part([row('app_open')])])).status, 200);
  assert.equal(all(srv, 'usage_days')[0].n, 5);
  await othersWork(srv, '429');
});

test('the free daily limit: a polite answer, nothing half stored, and login, licence and backup go on', async () => {
  const srv = await startWorker(); await shop(srv); const { token } = (await login(srv)).body;
  // every write of this data fails (its tables cannot even be made)
  srv.fault = (q) => (/usage_|crashes/.test(q) && !/^\s*SELECT/i.test(q) ? LIMIT : null);
  assert.deepEqual((await send(srv, token, [part([row('app_open')])])).body, { ok: true, stored: 0 });
  await othersWork(srv, 'limit (tables)');
  srv.fault = null;
  await send(srv, token, [part([row('app_open')])]);
  srv.fault = (q) => (/INTO crashes/.test(q) ? LIMIT : null); // in the middle of the transaction
  assert.deepEqual((await send(srv, token, [part([row('app_open', '', 9)], [crash('not_responding', '')])])).body, { ok: true, stored: 0 });
  assert.equal(all(srv, 'usage_days')[0].n, 1, 'all or nothing');
  await othersWork(srv, 'limit (half way)');
  // the whole database refuses writes, then reads too: still a polite answer to this call
  srv.fault = (q) => (/^\s*(INSERT|UPDATE|DELETE|CREATE)/i.test(q) ? LIMIT : null);
  assert.deepEqual((await send(srv, token, [part([row('app_open')])])).body, { ok: true, stored: 0 });
  assert.equal((await srv.call('POST', '/api/v1/sync', { token, body: {} })).status, 200, 'the licence check-in needs no write here');
  srv.fault = () => LIMIT;
  assert.deepEqual((await send(srv, token, [part([row('app_open')])])).body, { ok: true, stored: 0 });
  srv.fault = null;
  await othersWork(srv, 'after the limit');
});

test('it stops itself at 30,000 of the 100,000 free row writes a day', async () => {
  const srv = await startWorker(); await shop(srv); const { token } = (await login(srv)).body;
  await send(srv, token, [part([row('app_open')])]);
  const t = "t:" + new Date().toISOString().slice(0, 10);
  assert.equal(srv.sql.prepare('SELECT n FROM usage_calls WHERE k = ?').get(t).n, 6);
  srv.sql.prepare('UPDATE usage_calls SET n = 29996 WHERE k = ?').run(t);
  const before = srv.queries.length;
  assert.deepEqual((await send(srv, token, [part([row('app_open')])])).body, { ok: true, stored: 0 });
  assert.ok(srv.queries.slice(before).every((q) => /^\s*SELECT/i.test(q)), 'no write at all');
  assert.equal(all(srv, 'usage_days')[0].n, 1);
  await othersWork(srv, 'own limit');
});

test('old rows go at most once a day: usage after 400 days, crashes after 90', async () => {
  const srv = await startWorker(); await shop(srv); const { token } = (await login(srv)).body;
  await send(srv, token, [part([row('app_open')])]);
  const put = (t, day) => (t === 'usage_days' ? srv.sql.prepare("INSERT INTO usage_days VALUES (?, 1, 'app_open', '', 1)").run(day) : srv.sql.prepare("INSERT INTO crashes VALUES (?, 1, '9', 'not_responding', '', 1)").run(day));
  const ago = (n) => bd(Date.now() - n * DAY);
  put('usage_days', ago(401)); put('usage_days', ago(400)); put('crashes', ago(91)); put('crashes', ago(90));
  srv.sql.prepare('INSERT INTO usage_calls VALUES (?, ?, 1)').run('p:old', ago(1));
  srv.sql.prepare('INSERT INTO usage_calls VALUES (?, ?, 1)').run('r:old', ago(33));
  srv.sql.prepare('INSERT INTO usage_calls VALUES (?, ?, 1)').run('r:recent', ago(30));
  await send(srv, token, [part([row('app_open')])]);
  assert.equal(all(srv, 'usage_days').length, 3, 'not again on the same day');
  srv.sql.prepare("DELETE FROM usage_calls WHERE k LIKE 't:%'").run(); // = the next day's first request
  await send(srv, token, [part([row('app_open')])]);
  assert.deepEqual(all(srv, 'usage_days').map((r) => r.day), [ago(400), bd()]);
  assert.deepEqual(all(srv, 'crashes').map((r) => r.day), [ago(90)]);
  const k = all(srv, 'usage_calls').map((r) => r.k);
  assert.ok(!k.includes('p:old') && !k.includes('r:old') && k.includes('r:recent'));
});

test('the Usage tab: owner only; days, events, versions and crashes', async () => {
  const srv = await startWorker(); await shop(srv); const { token } = (await login(srv)).body;
  assert.equal((await srv.admin('GET', '/usage')).status, 200, 'works before any phone sent something');
  const ago = (n) => bd(Date.now() - n * DAY);
  await send(srv, token, [part([row('app_open'), row('app_open', '', 4, { day: ago(3), build: 133 }), row('app_open', '', 6, { day: ago(20), build: 133 }), row('sale_done', 'mode=cash,by=items', 9)],
    [crash('java.lang.NullPointerException', 'FLWatchService:88'), crash('not_responding', '', 2, { day: ago(5) })])]);
  const u = (await srv.admin('GET', '/usage')).body;
  assert.equal(u.days.length, 30); assert.equal(u.days[29].day, bd());
  assert.deepEqual([u.days[29].n, u.days[26].n, u.days[9].n, u.days[0].n], [1, 4, 6, 0]);
  assert.deepEqual(u.events.find((e) => e.event === 'app_open'), { event: 'app_open', detail: '', d1: 1, d7: 5, d30: 11 });
  assert.deepEqual(u.builds.filter((b) => b.event === 'app_open').map((b) => [b.build, b.d1, b.d7, b.d30]), [[133, 0, 4, 10], [134, 1, 1, 1]]);
  assert.deepEqual(u.crashes.map((c) => c.kind), ['java.lang.NullPointerException', 'not_responding']);
  const st = (await srv.admin('POST', '/staff', { username: 'rahim', name: 'Rahim' })).body;
  assert.equal((await srv.call('GET', '/admin/api/me', { token: `staff:${st.username}:${st.password}` })).status, 200);
  assert.equal((await srv.call('GET', '/admin/api/usage', { token: `staff:${st.username}:${st.password}` })).status, 403);
  assert.equal((await srv.call('GET', '/admin/api/usage', { token: 'nope' })).status, 401);
  const page = (await srv.call('GET', '/admin')).text;
  assert.ok(page.includes('usagePage') && !/<script[^>]+src=|cdn/i.test(page), 'our own page, no library');
});
