/*
 * Reading the words on a product pack, on the phone (Scan product).
 *
 * Tesseract (Apache 2.0) runs in a worker made from the page itself: its engine and the language models
 * (tessdata "best") are files of the app (assets/ocr), read from the phone on the first scan; nothing is fetched and
 * nothing leaves the phone. Bangla and English are read in SEPARATE passes (never "eng+ben", which makes
 * the two scripts garble each other). On the phone app, English is read by ML Kit instead (native, see
 * StillCapture.java); the "eng" pass here is for when there is no native camera.
 *
 * Before reading, the picture is made easy to read: scaled so the letters are ~32 px tall, contrast
 * stretched, straightened, then thresholded both ways (dark letters on light, light letters on dark);
 * both are read and kept line by line, the clearer reading winning.
 *
 *   FLPackReader.available()                   true when this phone can run it (WebAssembly SIMD)
 *   await FLPackReader.lines(canvas, 'ben'|'eng', { textHeight })  -> [{ text, conf, x, y, w, h }]
 *                                              (in the canvas's own pixels)
 *   FLPackReader.rest() / stop()               let the worker go (it holds ~100 MB per language)
 */
(function () {
  'use strict';
  const GLUE = `const api = {}; let TM;
self.onmessage = async (e) => { const m = e.data; try {
  if (m.type === 'init') {
    TM = await TesseractCore({ wasmBinary: m.wasm });
    for (const [lang, data] of m.langs) {
      const u = new Uint8Array(data);
      const raw = u[0] === 0x1f && u[1] === 0x8b ? new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) : u;
      TM.FS.writeFile('./' + lang + '.traineddata', raw);
    }
    postMessage({ type: 'ready', ok: true });
  } else if (m.type === 'read') {
    if (!api[m.lang]) { const a = new TM.TessBaseAPI(); if (a.Init(null, m.lang, 1, null) === -1) throw new Error('init ' + m.lang); api[m.lang] = a; }
    const a = api[m.lang];
    TM.FS.writeFile('/input', new Uint8Array(m.img));
    a.SetVariable('tessedit_pageseg_mode', '11');
    a.SetVariable('user_defined_dpi', '300');
    a.SetImageFile(1, 0);
    a.Recognize(null);
    postMessage({ type: 'text', id: m.id, tsv: a.GetTSVText() });
  }
} catch (err) { postMessage({ type: 'error', id: m.id, error: String((err && err.message) || err) }); } };`;

  const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
  const el = (id) => document.getElementById(id);
  let worker = null, ready = null, seq = 0, idle = null, lastError = '';
  const waiting = new Map();
  const PS = () => window.FLProductScan;

  const A = () => window.FLAssets;
  function available() {
    try { return !!(A() && A().has('ocr/core') && window.Worker && window.DecompressionStream && WebAssembly.validate(SIMD)); } catch (e) { return false; }
  }

  function start() {
    clearTimeout(idle);
    if (ready) return ready;
    if (!available()) return Promise.resolve(false);
    ready = new Promise(async (resolve) => {
      try {
        // the reading engine and its Bangla model are read from the app's files only now (first scan)
        const [core, wasm, ben, eng] = await Promise.all([A().text('ocr/tesseract-core-simd-lstm.js'), A().bytes('ocr/tesseract-core-simd-lstm.wasm'),
          A().bytes('ocr/ben.traineddata'), A().has('ocr/eng') ? A().bytes('ocr/eng.traineddata') : null]);
        const url = URL.createObjectURL(new Blob([core, '\n', GLUE], { type: 'text/javascript' }));
        worker = new Worker(url);
        URL.revokeObjectURL(url);
        worker.onmessage = (e) => {
          const m = e.data;
          if (m.type === 'ready') { resolve(!!m.ok); return; }
          if (m.type === 'error' && m.id == null) { lastError = m.error; resolve(false); stop(); return; } // could not start
          const w = waiting.get(m.id); if (!w) return;
          waiting.delete(m.id);
          if (m.type === 'text') w.ok(m.tsv); else w.no(new Error(m.error || 'read failed'));
        };
        worker.onerror = (ev) => { lastError = 'worker: ' + ((ev && ev.message) || 'failed'); resolve(false); stop(); };
        const langs = [['ben', ben.slice(0)]];
        if (eng) langs.push(['eng', eng.slice(0)]);
        worker.postMessage({ type: 'init', langs, wasm: wasm.slice(0) });
      } catch (e) { lastError = String((e && e.message) || e); resolve(false); }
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
  function rest(ms = 90000) { clearTimeout(idle); idle = setTimeout(stop, ms); }

  async function tsvOf(canvas, lang) {
    if (!(await start())) throw new Error('reader unavailable');
    clearTimeout(idle);
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
    const img = await blob.arrayBuffer();
    const id = ++seq;
    return new Promise((ok, no) => { waiting.set(id, { ok, no }); worker.postMessage({ type: 'read', id, lang, img }, [img]); });
  }

  // ---- making the picture easy to read ----
  function grey(src, scale) {
    const w = Math.max(1, Math.round(src.width * scale)), h = Math.max(1, Math.round(src.height * scale));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, Y = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) Y[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    return { Y, w, h };
  }
  /** Contrast stretched: the darkest 1% black, the lightest 1% white (glossy and pale packs). */
  function autoContrast(im) {
    const hist = new Uint32Array(256); for (const v of im.Y) hist[v | 0]++;
    const n = im.Y.length; let lo = 0, hi = 255, acc = 0;
    for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc > n * 0.01) { lo = i; break; } }
    acc = 0; for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc > n * 0.01) { hi = i; break; } }
    const k = hi > lo ? 255 / (hi - lo) : 1;
    for (let i = 0; i < n; i++) im.Y[i] = Math.max(0, Math.min(255, (im.Y[i] - lo) * k));
    return im;
  }
  /** Ink: clearly darker (polarity 'dark') or lighter ('light') than its surroundings -> black on white. */
  function threshold(im, polarity, radius) {
    const { Y, w, h } = im, I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += Y[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; } }
    const r = Math.max(6, radius | 0), out = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        const mean = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
        const v = Y[y * w + x];
        out[y * w + x] = (polarity === 'dark' ? v < mean - 10 : v > mean + 10) ? 0 : 255;
      }
    }
    return { B: out, w, h };
  }
  /** The light taken out (shine, shade: anything wider than the letters), then turned over: light letters dark. */
  function flatInverted(im, radius) {
    const { Y, w, h } = im, I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += Y[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; } }
    const r = Math.max(20, radius | 0), B = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        const mean = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
        B[y * w + x] = 255 - Math.max(0, Math.min(255, 128 + (Y[y * w + x] - mean) * 1.6));
      }
    }
    return { B, w, h };
  }
  /** How much the text leans (degrees), from the rows of ink: the angle where the rows line up best. */
  function skewOf(bin) {
    const { B, w, h } = bin, step = Math.max(1, Math.round(Math.max(w, h) / 500)), pts = [];
    for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (!B[y * w + x]) pts.push(x, y);
    if (pts.length < 200) return 0;
    let best = 0, bestV = -1;
    for (let a = -8; a <= 8; a += 1) {
      const t = (a * Math.PI) / 180, sn = Math.sin(t), cs = Math.cos(t), bins = new Float32Array(Math.ceil((h + w) / step) + 4), off = Math.ceil(w / step) + 2;
      for (let i = 0; i < pts.length; i += 2) bins[Math.round((pts[i + 1] * cs - pts[i] * sn) / step) + off]++;
      let m = 0; for (const v of bins) m += v; m /= bins.length; let vr = 0; for (const v of bins) vr += (v - m) * (v - m);
      if (vr > bestV) { bestV = vr; best = a; }
    }
    return best;
  }
  function toCanvas(bin, angle) {
    const c = document.createElement('canvas'); c.width = bin.w; c.height = bin.h;
    const g = c.getContext('2d'), id = g.createImageData(bin.w, bin.h);
    for (let i = 0; i < bin.B.length; i++) { const v = bin.B[i]; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; }
    g.putImageData(id, 0, 0);
    if (!angle) return c;
    const r = document.createElement('canvas'); r.width = bin.w; r.height = bin.h;
    const rg = r.getContext('2d'); rg.fillStyle = '#fff'; rg.fillRect(0, 0, r.width, r.height);
    rg.translate(r.width / 2, r.height / 2); rg.rotate((-angle * Math.PI) / 180); rg.drawImage(c, -c.width / 2, -c.height / 2);
    return r;
  }

  /**
   * English on the phone: Google's ML Kit (bundled in the app, on the phone) reads it; the app carries no
   * English Tesseract model. Same line format, in the picture's pixels.
   */
  async function mlkitLines(src) {
    const k = Math.min(1, 2400 / Math.max(src.width, src.height));
    const c = document.createElement('canvas'); c.width = Math.round(src.width * k); c.height = Math.round(src.height * k);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    const jpeg = c.toDataURL('image/jpeg', 0.92);
    const r = window.fl && window.fl.call ? await window.fl.call('device.readText', { jpeg }) : null;
    if (!r || !Array.isArray(r.lines)) throw new Error('reader unavailable');
    const out = r.lines.map((l) => ({ text: l.text, conf: l.conf, x: l.x / k, y: l.y / k, w: l.w / k, h: l.h / k, src: 'mlkit' }));
    out.all = out.slice();
    return out;
  }

  /** The lines of one script on a picture (canvas pixels), both polarities read, the clearer line kept. */
  async function lines(src, lang, opts = {}) {
    if (lang === 'eng' && !(window.FLAssets && window.FLAssets.has('ocr/eng'))) return mlkitLines(src);
    const MAX = 4200, maxScale = MAX / Math.max(src.width, src.height);
    let textH = opts.textHeight;
    if (!(textH > 0)) { // not known (no Latin lines to go by): one quick look to measure the letters
      const probe = autoContrast(grey(src, Math.min(1, maxScale)));
      const ls = PS().readTsv(await tsvOf(toCanvas(threshold(probe, 'dark', 20), 0), lang)).filter((l) => l.conf > 40);
      const hs = ls.map((l) => l.h / Math.min(1, maxScale)).sort((a, b) => a - b);
      textH = hs.length ? hs[Math.floor(hs.length / 2)] : 24;
    }
    const scale = Math.max(0.5, Math.min(3, 32 / textH, maxScale));
    const im = autoContrast(grey(src, scale));
    const dark = threshold(im, 'dark', 40);
    // light letters (mostly the big brand on a coloured band): the grey picture turned over, and Tesseract's
    // own thresholding, which copes with big letters better than a small window does
    const light = flatInverted(im, Math.round(Math.max(im.w, im.h) / 10));
    const angle = skewOf(dark);
    const read = async (bin) => PS().readTsv(await tsvOf(toCanvas(bin, angle), lang));
    const a = await read(dark), b = await read(light), c = await read(threshold(im, 'light', 120));
    const back = (l) => ({ text: l.text, conf: l.conf, x: l.x / scale, y: l.y / scale, w: l.w / scale, h: l.h / scale, src: 'tess-' + lang });
    const out = PS().mergeLines(PS().mergeLines(a.map(back), b.map(back)), c.map(back));
    out.all = a.concat(b, c).map(back); // every reading (sizes and prices are looked for in all of them)
    return out;
  }

  window.FLPackReader = { available, start, lines, stop, rest, get lastError() { return lastError; } };
})();
