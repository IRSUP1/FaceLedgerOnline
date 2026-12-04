/*
 * Reading the words on a product pack, on the phone (Scan product).
 *
 * Tesseract (English + Bangla) runs in a worker made from the page itself: its engine and the two
 * language models are inert data in the page (#fl-ocr-core / -eng / -ben), so nothing is fetched and
 * nothing leaves the phone. The worker starts on the first scan and stops after a minute and a half of
 * rest (it holds ~100 MB while it runs).
 *
 *   FLPackReader.available()          true when this phone can run it (WebAssembly SIMD)
 *   await FLPackReader.start()        load it (a few seconds on a phone; the camera keeps going meanwhile)
 *   await FLPackReader.read(canvas, pass)  -> Tesseract's TSV of the picture.  pass: 'gray' (dark words on
 *                                     light) or 'light' (light words on a coloured band)
 */
(function () {
  'use strict';
  const GLUE = `let api, TM;
self.onmessage = async (e) => { const m = e.data; try {
  if (m.type === 'init') {
    TM = await TesseractCore({});
    for (const [lang, gz] of m.langs) {
      const raw = new Uint8Array(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
      TM.FS.writeFile('./' + lang + '.traineddata', raw);
    }
    api = new TM.TessBaseAPI();
    const st = api.Init(null, 'eng+ben', 1, null);
    postMessage({ type: 'ready', ok: st !== -1 });
  } else if (m.type === 'read') {
    TM.FS.writeFile('/input', new Uint8Array(m.img));
    api.SetVariable('tessedit_pageseg_mode', '11');
    api.SetImageFile(1, 0);
    api.Recognize(null);
    postMessage({ type: 'text', id: m.id, tsv: api.GetTSVText() });
  }
} catch (err) { postMessage({ type: 'error', id: m.id, error: String((err && err.message) || err) }); } };`;

  const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
  const el = (id) => document.getElementById(id);
  let worker = null, ready = null, seq = 0, idle = null;
  const waiting = new Map();

  function available() {
    try { return !!(el('fl-ocr-core') && window.Worker && window.DecompressionStream && WebAssembly.validate(SIMD)); } catch (e) { return false; }
  }
  const bytes = (id) => { const s = atob(el(id).textContent.trim()); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

  function start() {
    clearTimeout(idle);
    if (ready) return ready;
    if (!available()) return Promise.resolve(false);
    ready = new Promise((resolve) => {
      try {
        const url = URL.createObjectURL(new Blob([el('fl-ocr-core').textContent, '\n', GLUE], { type: 'text/javascript' }));
        worker = new Worker(url);
        URL.revokeObjectURL(url);
        worker.onmessage = (e) => {
          const m = e.data;
          if (m.type === 'ready') { resolve(!!m.ok); return; }
          const w = waiting.get(m.id); if (!w) return;
          waiting.delete(m.id);
          if (m.type === 'text') w.ok(m.tsv); else w.no(new Error(m.error || 'read failed'));
        };
        worker.onerror = () => { resolve(false); stop(); };
        worker.postMessage({ type: 'init', langs: [['eng', bytes('fl-ocr-eng')], ['ben', bytes('fl-ocr-ben')]] });
      } catch (e) { resolve(false); }
    });
    return ready;
  }

  function stop() {
    clearTimeout(idle);
    for (const w of waiting.values()) w.no(new Error('stopped'));
    waiting.clear();
    if (worker) { try { worker.terminate(); } catch (e) { /* gone */ } }
    worker = null; ready = null;
  }
  /** Let it go after a while of rest (a next scan soon after reuses it). */
  function rest(ms = 90000) { clearTimeout(idle); idle = setTimeout(stop, ms); }

  /** The picture as the reader likes it: grey, or (pass 'light') light letters made dark on white. */
  function prepare(src, pass) {
    const w = src.width, h = src.height;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0);
    const im = g.getImageData(0, 0, w, h), d = im.data, Y = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) Y[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    let out = Y;
    if (pass === 'light') { // ink = clearly lighter than its surroundings (white letters on a red band)
      const I = new Float64Array((w + 1) * (h + 1));
      for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += Y[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; } }
      const r = Math.max(8, Math.round(Math.min(w, h) / 24)); out = new Float32Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
        const mean = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
        out[y * w + x] = Y[y * w + x] > mean + 12 ? 0 : 255;
      }
    }
    for (let i = 0; i < w * h; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = out[i]; }
    g.putImageData(im, 0, 0);
    return c;
  }

  async function read(canvas, pass = 'gray') {
    if (!(await start())) throw new Error('reader unavailable');
    clearTimeout(idle);
    const blob = await new Promise((r) => prepare(canvas, pass).toBlob(r, 'image/png'));
    const img = await blob.arrayBuffer();
    const id = ++seq;
    return new Promise((ok, no) => { waiting.set(id, { ok, no }); worker.postMessage({ type: 'read', id, img }, [img]); });
  }

  window.FLPackReader = { available, start, read, stop, rest };
})();
