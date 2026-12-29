/*
 * b134: usage counts and crash notes, for FaceLedger's own server (POST /api/v1/usage). Only after the owner said হ্যাঁ.
 *
 * Kept on the phone, outside the shop's books (localStorage), as counts per day:
 *   fl.usage      { c: { "day|build|event|detail": n }, x: { "day|build|android|kind|place": n }, parts: [{ id, d, rows, crashes }] }
 *   fl.usage.day  { open, sent }   the days the app was counted as opened / a request was answered
 * fl.usage is there only while the answer is yes; turning the switch off removes it at once.
 *
 * At most one answered request a day. What is sent goes into a "part" with a random number of its own, made before the
 * request leaves: if the answer is lost, the same part goes again and the server counts it once. Nothing is awaited by
 * a sale, and a server that does not know the address (or is busy) is simply tried again another day.
 */
const KEY = 'fl.usage', MARK = 'fl.usage.day';
const DAYS = 7, MAX_N = 5000, MAX_ROWS = 60, MAX_BYTES = 8000, PART_ROWS = 48, PART_CRASHES = 8, CRASHES_KEPT = 40;
const read = (k) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v && typeof v === 'object' ? v : null; } catch (e) { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
const drop = (k) => { try { localStorage.removeItem(k); } catch (e) { /* */ } };
export const bdDay = (t = Date.now()) => new Date(t + 6 * 3600000).toISOString().slice(0, 10); // the day in Bangladesh
const bytes = (v) => new TextEncoder().encode(JSON.stringify(v)).length;
const PAGE_ERRORS = ['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'EvalError', 'URIError', 'AggregateError', 'DOMException'];

/** account() → { server, token }; notes() → Android's crash notes since the last time ({ android, notes }); idle() → nobody is using the screen. */
export function createUsage({ build, account, notes, idle }) {
  let busy = false, abort = null, android = '';
  const load = () => { const s = read(KEY); return s ? { c: s.c || {}, x: s.x || {}, parts: Array.isArray(s.parts) ? s.parts : [] } : null; };
  const add = (map, k, n) => { map[k] = Math.min(MAX_N, (map[k] || 0) + n); };

  /** At most 7 days are kept: the oldest go first, wherever they wait. */
  function trim(s) {
    const days = new Set([...Object.keys(s.c), ...Object.keys(s.x)].map((k) => k.slice(0, 10)));
    for (const p of s.parts) for (const r of [...p.rows, ...p.crashes]) days.add(r.day);
    const keep = new Set([...days].sort().slice(-DAYS));
    for (const m of [s.c, s.x]) for (const k of Object.keys(m)) if (!keep.has(k.slice(0, 10))) delete m[k];
    for (const p of s.parts) { p.rows = p.rows.filter((r) => keep.has(r.day)); p.crashes = p.crashes.filter((r) => keep.has(r.day)); }
    s.parts = s.parts.filter((p) => p.rows.length || p.crashes.length);
    const x = Object.keys(s.x).sort(); // (a crash that keeps happening in new places cannot fill the phone)
    for (const k of x.slice(0, Math.max(0, x.length - CRASHES_KEPT))) delete s.x[k];
    return s;
  }

  /** One allowed event (the caller has checked it against the list). params: only 'yes' / 'no' and listed words. */
  function count(event, params) {
    const s = load(); if (!s) return;
    const day = bdDay();
    if (event === 'app_open') { const m = read(MARK) || {}; if (m.open === day) return; write(MARK, { ...m, open: day }); }
    const detail = Object.entries(params || {}).map(([k, v]) => k + '=' + (v === true ? 'yes' : v === false ? 'no' : v)).join(',');
    add(s.c, [day, build, event, detail].join('|'), 1);
    write(KEY, trim(s));
  }

  /** An error of the page itself: its type, line and column. Never its message. */
  function pageError(error, line, col) {
    try {
      const s = load(); if (!s) return;
      const name = error && PAGE_ERRORS.includes(error.name) ? error.name : error && typeof DOMException !== 'undefined' && error instanceof DOMException ? 'DOMException' : 'Error';
      if (!(line > 0)) { const m = /^ +at .*:(\d{1,7}):(\d{1,7})\)?$/m.exec(String((error && error.stack) || '').split(String((error && error.message) || '')).join('')); if (m) { line = +m[1]; col = +m[2]; } }
      add(s.x, [bdDay(), build, android, 'page:' + name, `${Math.min(9999999, line | 0)}:${Math.min(9999999, col | 0)}`].join('|'), 1);
      write(KEY, trim(s));
    } catch (e) { /* never a second error */ }
  }

  /** The saved answer: yes = counting may be stored; anything else = nothing is kept, and a request on its way is stopped. */
  function consent(on) {
    if (on) { if (!load()) write(KEY, { c: {}, x: {}, parts: [] }); return; }
    drop(KEY);
    if (abort) { try { abort.abort(); } catch (e) { /* */ } }
  }

  const asRow = ([k, n]) => { const [day, b, event, detail] = k.split('|'); return { day, build: +b, event, detail, n }; };
  const asCrash = ([k, n]) => { const [day, b, a, kind, place] = k.split('|'); return { day, build: +b, android: a, kind, place, n }; };
  /** The counts so far (oldest first, as many as one request takes) become a part with its own random number. */
  function makePart(s, day) {
    const c = Object.entries(s.c).sort().slice(0, PART_ROWS), x = Object.entries(s.x).sort().slice(0, PART_CRASHES);
    if (!c.length && !x.length) return;
    for (const [k] of c) delete s.c[k];
    for (const [k] of x) delete s.x[k];
    const id = Array.from(crypto.getRandomValues(new Uint8Array(24)), (v) => 'abcdefghijklmnopqrstuvwxyz234567'[v % 32]).join('');
    s.parts.push({ id, d: day, rows: c.map(asRow), crashes: x.map(asCrash) });
  }

  async function send() {
    if (busy || !load()) return false;
    const day = bdDay();
    if ((read(MARK) || {}).sent === day || (typeof navigator !== 'undefined' && navigator.onLine === false) || !idle()) return false;
    const acc = account(); if (!acc.server || !acc.token) return false;
    busy = true;
    try {
      const nat = await Promise.resolve(notes()).catch(() => null);
      let s = load(); if (!s) return false;
      if (nat) {
        android = /^\d{1,2}(\.\d)?$/.test(String(nat.android || '')) ? String(nat.android) : '';
        for (const k of Object.keys(s.x)) { const p = k.split('|'); if (!p[2] && android) { const n = s.x[k]; delete s.x[k]; p[2] = android; add(s.x, p.join('|'), n); } }
        for (const r of Array.isArray(nat.notes) ? nat.notes : []) add(s.x, [r.day, r.build, r.android, r.kind, r.place].join('|'), 1);
      }
      trim(s);
      if (!s.parts.some((p) => p.d === day)) makePart(s, day); // (one new part a day, however often the network fails)
      if (!write(KEY, s) || !s.parts.length) return false; // (written before the request leaves)
      const go = [];
      let rows = 0;
      for (const p of s.parts) {
        const part = { id: p.id, rows: p.rows, crashes: p.crashes }, n = p.rows.length + p.crashes.length;
        if (go.length && (go.length >= 8 || rows + n > MAX_ROWS || bytes({ parts: [...go, part] }) > MAX_BYTES)) break;
        go.push(part); rows += n;
      }
      abort = new AbortController();
      const timer = setTimeout(() => abort && abort.abort(), 30000);
      let status = 0;
      try {
        const r = await fetch(acc.server.replace(/\/+$/, '') + '/api/v1/usage', { method: 'POST', signal: abort.signal,
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + acc.token }, body: JSON.stringify({ parts: go }) });
        status = r.status;
      } catch (e) { /* no answer: the same parts go again later */ }
      clearTimeout(timer); abort = null;
      s = load(); if (!s || !status) return false; // (switched off meanwhile, or no answer)
      write(MARK, { ...(read(MARK) || {}), sent: day }); // the server answered: nothing more today
      if ((status >= 200 && status < 300) || status === 400 || status === 413) { const done = new Set(go.map((p) => p.id)); s.parts = s.parts.filter((p) => !done.has(p.id)); write(KEY, s); }
      return status >= 200 && status < 300;
    } catch (e) { return false; } finally { busy = false; }
  }
  return { count, pageError, consent, send, on: () => !!load() };
}
