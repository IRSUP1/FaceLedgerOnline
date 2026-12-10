/*
 * b083: ভয়েস নোট — where the audio lives and how it is recorded.
 *
 *  Audio store: Android app → files in the app's private storage (FLDevice.vnRead/vnWrite/vnDelete);
 *               a browser   → this page's IndexedDB ("vn:<id>").
 *  Recorder:    Android app → VoiceNoteService (AAC/M4A mono 32 kbps, foreground service: keeps recording with
 *               the screen off, pauses for a phone call, 10 minutes at most); a browser → MediaRecorder.
 *  Backups:     the phone file backup carries every note's audio (table voice_audio, only inside the file);
 *               the online backup carries NO voice notes and no audio of any kind (see main.js plainBytes).
 */
export const MAX_MS = 10 * 60 * 1000;
const MIN_MS = 1000;

export function sniffMime(u8) {
  if (!u8 || u8.length < 12) return 'application/octet-stream';
  const s = String.fromCharCode(...u8.subarray(4, 8));
  if (s === 'ftyp') return 'audio/mp4';
  if (u8[0] === 0x1a && u8[1] === 0x45 && u8[2] === 0xdf && u8[3] === 0xa3) return 'audio/webm';
  if (String.fromCharCode(...u8.subarray(0, 4)) === 'RIFF') return 'audio/wav';
  if (String.fromCharCode(...u8.subarray(0, 4)) === 'OggS') return 'audio/ogg';
  return 'audio/mp4';
}
const b64of = (u8) => { let bin = ''; for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(bin); };
const u8of = (b64) => { const bin = atob(b64 || ''); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };

export function createVoiceNotes({ nativeApp, idbGet, idbPut, idbDel, store, svc, onChange }) {
  const dev = () => { const c = nativeApp(); return c ? (m, o) => c.nativePromise('FLDevice', m, o || {}) : null; };

  // ---------- the audio store ----------
  const audio = {
    async get(id) {
      const d = dev();
      if (d) { const r = await d('vnRead', { id }).catch(() => null); if (!r || !r.base64) return null; const u = u8of(r.base64); return { bytes: u, mime: sniffMime(u) }; }
      const v = await idbGet(store, 'vn:' + id).catch(() => null);
      if (!v) return null;
      const u = v instanceof Uint8Array ? v : new Uint8Array(v.bytes || v);
      return { bytes: u, mime: (v && v.mime) || sniffMime(u) };
    },
    async put(id, bytes) {
      const d = dev();
      if (d) { await d('vnWrite', { id, base64: b64of(bytes) }); return; }
      await idbPut(store, 'vn:' + id, { bytes, mime: sniffMime(bytes) });
    },
    async del(id) { const d = dev(); if (d) await d('vnDelete', { id }).catch(() => {}); else await idbDel(store, 'vn:' + id).catch(() => {}); },
    async size(ids) {
      const d = dev();
      if (d) { const r = await d('vnSize').catch(() => null); return { bytes: (r && r.bytes) || 0, count: (r && r.count) || 0 }; }
      let bytes = 0, count = 0;
      for (const id of ids) { const v = await idbGet(store, 'vn:' + id).catch(() => null); if (v) { bytes += (v.bytes || v).length || 0; count++; } }
      return { bytes, count };
    },
  };

  // ---------- the recorder ----------
  // web: MediaRecorder + an analyser for the live waveform
  const W = { mr: null, stream: null, chunks: [], ctx: null, an: null, buf: null, acc: 0, seg: 0, paused: false, id: '', limitT: null };
  const webMs = () => W.acc + (W.mr && !W.paused ? performance.now() - W.seg : 0);
  function webAmp() {
    if (!W.an || W.paused) return 0;
    W.an.getByteTimeDomainData(W.buf);
    let s = 0; for (let i = 0; i < W.buf.length; i++) { const x = (W.buf[i] - 128) / 128; s += x * x; }
    return Math.min(1, Math.sqrt(s / W.buf.length) * 4);
  }
  let pending = null; // a finished web recording: {id, ms, blob}
  let lastDone = null; // the note made from the last recording (the toast opens it)

  async function webStart(id) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    const type = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((x) => window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(x)) || '';
    const mr = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32000 });
    Object.assign(W, { mr, stream, chunks: [], acc: 0, seg: performance.now(), paused: false, id });
    mr.ondataavailable = (e) => { if (e.data && e.data.size) W.chunks.push(e.data); };
    try {
      W.ctx = new (window.AudioContext || window.webkitAudioContext)();
      W.an = W.ctx.createAnalyser(); W.an.fftSize = 512; W.buf = new Uint8Array(W.an.fftSize);
      W.ctx.createMediaStreamSource(stream).connect(W.an);
    } catch (e) { W.an = null; }
    mr.start(1000);
    clearTimeout(W.limitT);
    W.limitT = setInterval(() => { if (W.mr && webMs() >= MAX_MS) finish(false, 'limit').catch(() => {}); }, 500);
  }
  function webStop(discard) {
    return new Promise((resolve) => {
      const mr = W.mr; if (!mr) { resolve(null); return; }
      const ms = Math.min(MAX_MS, Math.round(webMs())), id = W.id;
      clearInterval(W.limitT);
      mr.onstop = () => {
        const blob = new Blob(W.chunks, { type: mr.mimeType || 'audio/webm' });
        try { W.stream.getTracks().forEach((t) => t.stop()); } catch (e) { /* */ }
        try { W.ctx && W.ctx.close(); } catch (e) { /* */ }
        Object.assign(W, { mr: null, stream: null, chunks: [], ctx: null, an: null, paused: false });
        resolve(discard || ms < MIN_MS ? { id, ms: 0 } : { id, ms, blob });
      };
      try { mr.stop(); } catch (e) { resolve({ id, ms: 0 }); }
    });
  }

  /** Make the note for a finished recording (once). */
  async function keep(id, ms, reason) {
    if (!id || !(ms >= MIN_MS)) return null;
    const n = svc().createVoiceNote({ id, ms, file: id });
    lastDone = { id: n.id, ms: n.ms, reason: reason || '' };
    onChange();
    return n;
  }

  async function finish(discard, reason) {
    const d = dev();
    if (d) {
      const r = await d('vnStop', { discard: !!discard });
      if (!r || !r.id || !(r.ms > 0)) return { id: (r && r.id) || '', ms: 0, kept: false };
      const n = await keep(r.id, r.ms, reason);
      await d('vnAck', { id: r.id }).catch(() => {});
      return { id: r.id, ms: r.ms, kept: !!n };
    }
    const r = await webStop(discard);
    if (!r || !r.blob) return { id: (r && r.id) || '', ms: 0, kept: false };
    await audio.put(r.id, new Uint8Array(await r.blob.arrayBuffer()));
    const n = await keep(r.id, r.ms, reason);
    return { id: r.id, ms: r.ms, kept: !!n };
  }

  /** A recording that finished while the page was asleep (stopped from the notification, or the 10-minute
   *  limit): make its note now. */
  async function adopt(st) {
    const d = dev();
    if (!d || !st || !st.done || !st.done.id) return;
    const { id, ms, reason } = st.done;
    try { if (!svc().getVoiceNote({ id }).id) throw new Error('x'); } catch (e) { if (ms > 0) await keep(id, ms, reason).catch(() => {}); }
    await d('vnAck', { id }).catch(() => {});
  }

  const api = {
    audio,
    /** {state: granted | denied | prompt} — request: ask (Android shows its own dialog). */
    async mic(request) {
      const d = dev();
      if (d) return d('vnMic', { request: !!request });
      try {
        const p = navigator.permissions && (await navigator.permissions.query({ name: 'microphone' }));
        if (p && p.state === 'granted') return { state: 'granted' };
        if (p && p.state === 'denied') return { state: 'denied' };
      } catch (e) { /* no permissions API */ }
      if (!request) return { state: 'prompt' };
      try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach((t) => t.stop()); return { state: 'granted' }; } catch (e) { return { state: 'denied' }; }
    },
    async start({ text, stop, paused } = {}) {
      svc().requireVoice();
      const id = svc().newVoiceNoteId();
      const d = dev();
      if (d) {
        const st = await d('vnStatus').catch(() => null);
        if (st && st.state !== 'idle') return api.status();
        await adopt(st);
        await d('vnStart', { id, text: text || '', stop: stop || '', paused: paused || '' });
      } else {
        if (W.mr) return api.status();
        await webStart(id);
      }
      lastDone = null;
      return api.status();
    },
    async pause() { const d = dev(); if (d) await d('vnPause'); else if (W.mr && !W.paused && W.mr.pause) { W.mr.pause(); W.acc += performance.now() - W.seg; W.paused = true; } return api.status(); },
    async resume() { const d = dev(); if (d) await d('vnResume'); else if (W.mr && W.paused && W.mr.resume) { W.mr.resume(); W.seg = performance.now(); W.paused = false; } return api.status(); },
    /** ■ save (or ✕ discard). → {id, ms, kept} */
    stop: ({ discard } = {}) => finish(!!discard, 'stop'),
    /** {state: idle | rec | paused, id, ms, amp, canPause, call, last} — and adopts a recording finished while away. */
    async status() {
      const d = dev();
      if (d) {
        const st = (await d('vnStatus').catch(() => null)) || { state: 'idle' };
        if (st.state === 'idle' && st.done) await adopt(st);
        return { state: st.state, id: st.id || '', ms: st.ms || 0, amp: st.amp || 0, canPause: !!st.canPause, call: !!st.call, last: lastDone, error: st.error || '' };
      }
      return { state: W.mr ? (W.paused ? 'paused' : 'rec') : 'idle', id: W.id, ms: W.mr ? Math.round(webMs()) : 0, amp: webAmp(), canPause: !!(W.mr && W.mr.pause), call: false, last: lastDone };
    },
    /** A note's audio as a playable URL (the caller revokes it). */
    async url(id) { const a = await audio.get(id); if (!a) return ''; return URL.createObjectURL(new Blob([a.bytes], { type: a.mime })); },
    async remove(file) { await audio.del(file); },
    /** Remove the audio of notes deleted earlier (an undo is no longer possible). */
    async purgeDeleted() { try { for (const f of svc().deletedVoiceFiles()) await audio.del(f); } catch (e) { /* not signed in */ } },
    async size() {
      let ids = []; try { ids = svc().db.all('SELECT file, id FROM voice_notes WHERE deleted = 0').map((r) => r.file || r.id); } catch (e) { ids = []; }
      const s = await audio.size(ids);
      return { ...s, notes: ids.length };
    },
    /** The phone file backup: this database + every note's audio (table voice_audio, only in the file). */
    async withAudio(bytes, SqlJsDriver, SQL) {
      let rows = []; try { rows = svc().db.all('SELECT id, file FROM voice_notes WHERE deleted = 0'); } catch (e) { rows = []; }
      if (!rows.length) return bytes;
      const c = new SqlJsDriver(SQL, bytes, () => {});
      try {
        c.exec('CREATE TABLE IF NOT EXISTS voice_audio (id TEXT PRIMARY KEY, mime TEXT, b BLOB)');
        const ins = c.prepare('INSERT OR REPLACE INTO voice_audio (id, mime, b) VALUES (?, ?, ?)');
        for (const r of rows) { const a = await audio.get(r.file || r.id); if (a && a.bytes.length) ins.run(r.file || r.id, a.mime, a.bytes); }
        return c.export();
      } finally { c.close(); }
    },
    /** Restoring a phone file backup: put its notes' audio on this phone, and take the table out of the file. */
    async takeAudio(test) {
      let rows = [];
      try { if (!test.get("SELECT 1 x FROM sqlite_master WHERE name = 'voice_audio'")) return 0; rows = test.all('SELECT id, b FROM voice_audio'); } catch (e) { return 0; }
      let n = 0;
      for (const r of rows) { try { if (r.b && r.b.length) { await audio.put(r.id, r.b instanceof Uint8Array ? r.b : new Uint8Array(r.b)); n++; } } catch (e) { /* the note stays, without its audio */ } }
      try { test.db.exec('DROP TABLE voice_audio'); } catch (e) { /* */ }
      return n;
    },
    /** The page was away (screen off / background): a recording may have finished meanwhile. */
    async wake() { const d = dev(); if (!d) return; const st = await d('vnStatus').catch(() => null); if (st && st.state === 'idle' && st.done) { await adopt(st); } },
    get last() { return lastDone; },
  };
  return api;
}
