'use strict';
/*
 * For tests only: runs the real worker.js in Node, with D1 and KV played by node:sqlite and a Map.
 *   const srv = await startWorker();  srv.call(method, path, { token, body, raw, headers }) → { status, body }
 *   srv.sql                 the database, to look inside
 *   srv.fault = (sql) => 'message' | null   makes a query fail the way D1 does (e.g. the free daily limit)
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { DatabaseSync } = require('node:sqlite');

async function startWorker() {
  // a fresh copy each time: the worker keeps what it has set up in module variables
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-worker-'));
  const file = path.join(dir, 'worker.mjs');
  fs.copyFileSync(path.join(__dirname, '..', 'worker.js'), file);
  const worker = (await import(pathToFileURL(file).href)).default;
  fs.rmSync(dir, { recursive: true, force: true });

  const sql = new DatabaseSync(':memory:');
  const srv = { sql, fault: null, queries: [] };
  const run = (q, args) => {
    srv.queries.push(q);
    const bad = srv.fault && srv.fault(q);
    if (bad) throw new Error('D1_ERROR: ' + bad);
    const st = sql.prepare(q);
    if (/^\s*(SELECT|WITH|PRAGMA)/i.test(q)) return { results: st.all(...args).map((r) => ({ ...r })), meta: { changes: 0 } };
    const r = st.run(...args);
    return { results: [], meta: { changes: Number(r.changes) } };
  };
  const stmt = (q, args = []) => ({
    bind: (...a) => stmt(q, a),
    first: async () => run(q, args).results[0] || null,
    all: async () => run(q, args),
    run: async () => run(q, args),
    _run: () => run(q, args),
  });
  const kv = new Map();
  const env = {
    DB: {
      prepare: (q) => stmt(q),
      batch: async (list) => { // one transaction, as D1
        sql.exec('BEGIN');
        try { const out = list.map((s) => s._run()); sql.exec('COMMIT'); return out; } catch (e) { sql.exec('ROLLBACK'); throw e; }
      },
    },
    BACKUPS: {
      put: async (k, v, o) => { kv.set(k, { v: new Uint8Array(v), m: (o && o.metadata) || null }); },
      get: async (k) => (kv.has(k) ? kv.get(k).v.slice().buffer : null),
      getWithMetadata: async (k) => (kv.has(k) ? { value: kv.get(k).v.slice().buffer, metadata: kv.get(k).m } : { value: null, metadata: null }),
      delete: async (k) => { kv.delete(k); },
    },
    ADMIN_TOKEN: 'test-admin-token-0123456789',
  };
  srv.fetch = (req) => worker.fetch(req, env);
  srv.call = async (method, p, { token, body, raw, headers } = {}) => {
    const init = { method, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), 'cf-connecting-ip': '203.0.113.9', ...(headers || {}) } };
    if (method !== 'GET' && (body !== undefined || raw !== undefined)) { init.body = raw !== undefined ? raw : JSON.stringify(body); init.headers['content-type'] = init.headers['content-type'] || 'application/json'; }
    const r = await srv.fetch(new Request('https://licence.test' + p, init));
    const t = await r.text();
    let j = null; try { j = JSON.parse(t); } catch (e) { /* a page or a file */ }
    return { status: r.status, body: j, text: t };
  };
  srv.admin = (method, p, body) => srv.call(method, '/admin/api' + p, { token: env.ADMIN_TOKEN, body });
  return srv;
}
module.exports = { startWorker };
