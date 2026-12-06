/*
 * The product camera's picture network, in the page.
 *
 * product-net.bin (a small Vision Transformer, 5.5 million numbers, made by tools/product-model) travels
 * inside the app file. It runs in a background worker so the camera picture never freezes:
 *   - on the processor (WebAssembly), or on the phone's graphics chip (WebGL) when the processor is
 *     slow and the chip is quicker, else in plain JavaScript.
 * "The right answer" is checked, not assumed: at start the network looks at a fixed test picture and
 * must give the feature recorded when the file was made. A chip that computes too roughly is not used.
 *
 * Nothing here talks to the internet. A picture goes in, 192 numbers come out; shared/productmatch.js
 * does the rest.
 */
(function (root) {
  'use strict';

  // The worker: the face library's file (it carries TensorFlow.js) followed by this text.
  const WORKER_MAIN = `
    var tf = faceapi.tf, H = null, RAW = null, W = null, OC = self.OffscreenCanvas, canvas = null, ctx = null;
    function parse(buf) {
      var u8 = new Uint8Array(buf), n = new DataView(buf).getUint32(0, true), txt = '';
      for (var i = 4; i < 4 + n; i++) txt += String.fromCharCode(u8[i]);
      H = JSON.parse(txt); RAW = {};
      var base = 4 + n;
      H.tensors.forEach(function (e) {
        var raw = buf.slice(base + e.offset, base + e.offset + e.bytes);
        RAW[e.name] = { data: e.type === 'i8' ? new Int8Array(raw) : new Float32Array(raw), shape: e.shape };
      });
    }
    // 8-bit weights back to numbers: one scale per output column
    function weight(name) {
      var q = RAW[name], s = RAW[name + '.scale'].data, rows = q.shape[0], cols = q.shape[1], out = new Float32Array(rows * cols);
      for (var r = 0, o = 0; r < rows; r++) for (var c = 0; c < cols; c++, o++) out[o] = q.data[o] * s[c];
      return out;
    }
    function build() {
      if (W) Object.keys(W).forEach(function (k) { W[k].dispose(); });
      W = {};
      var D = H.dim, P = H.patch;
      // the first layer cuts the picture into 16 x 16 squares: stored [3*16*16 (colour, row, column), 192]
      var pw = weight('patch.weight'), filt = new Float32Array(P * P * 3 * D);
      for (var c = 0; c < 3; c++) for (var y = 0; y < P; y++) for (var x = 0; x < P; x++) for (var d = 0; d < D; d++)
        filt[((y * P + x) * 3 + c) * D + d] = pw[((c * P + y) * P + x) * D + d];
      W['patch.weight'] = tf.tensor4d(filt, [P, P, 3, D]);
      H.tensors.forEach(function (e) {
        var name = e.name;
        if (name === 'patch.weight' || name.slice(-6) === '.scale' || name.indexOf('prior.') === 0) return;
        W[name] = e.type === 'i8' ? tf.tensor2d(weight(name), e.shape) : tf.tensor(RAW[name].data, e.shape.length ? e.shape : [1]);
      });
    }
    function norm(x, w, b) {
      var m = tf.moments(x, -1, true);
      return x.sub(m.mean).div(m.variance.add(1e-6).sqrt()).mul(w).add(b);
    }
    // GELU with the error function written out (Abramowitz & Stegun 7.1.26) from + * / exp only,
    // so every engine gives the same numbers:  0.5 * (x + |x| * erf(|x| / sqrt 2))
    function gelu(x) {
      var a = x.abs().mul(0.7071067811865476), u = tf.scalar(1).div(a.mul(0.3275911).add(1));
      var poly = u.mul(1.061405429).sub(1.453152027).mul(u).add(1.421413741).mul(u).sub(0.284496736).mul(u).add(0.254829592).mul(u);
      var erf = tf.scalar(1).sub(poly.mul(a.square().neg().exp()));
      return x.add(x.abs().mul(erf)).mul(0.5);
    }
    // img: [224, 224, 3] numbers 0..255 -> the 192-number feature
    function forward(img) {
      return tf.tidy(function () {
        var D = H.dim, heads = H.heads, hd = D / heads, T = 197;
        var x = img.div(255).sub(0.5).div(0.5).expandDims(0);
        var tok = tf.conv2d(x, W['patch.weight'], H.patch, 'valid').reshape([T - 1, D]).add(W['patch.bias']);
        x = tf.concat([W['cls'].reshape([1, D]), tok], 0).add(W['pos']);
        for (var b = 0; b < H.depth; b++) {
          var p = 'b' + b + '.';
          var y = norm(x, W[p + 'norm1.weight'], W[p + 'norm1.bias']);
          var qkv = y.matMul(W[p + 'attn.qkv.weight']).add(W[p + 'attn.qkv.bias']).reshape([T, 3, heads, hd]).transpose([1, 2, 0, 3]).reshape([3 * heads, T, hd]);
          var q = qkv.slice([0, 0, 0], [heads, T, hd]), k = qkv.slice([heads, 0, 0], [heads, T, hd]), v = qkv.slice([2 * heads, 0, 0], [heads, T, hd]);
          var att = tf.softmax(tf.matMul(q, k, false, true).mul(1 / Math.sqrt(hd)), -1);
          y = tf.matMul(att, v).transpose([1, 0, 2]).reshape([T, D]);
          x = x.add(y.matMul(W[p + 'attn.proj.weight']).add(W[p + 'attn.proj.bias']));
          y = norm(x, W[p + 'norm2.weight'], W[p + 'norm2.bias']);
          y = gelu(y.matMul(W[p + 'mlp.fc1.weight']).add(W[p + 'mlp.fc1.bias']));
          x = x.add(y.matMul(W[p + 'mlp.fc2.weight']).add(W[p + 'mlp.fc2.bias']));
        }
        return norm(x.slice([0, 0], [1, D]), W['norm.weight'], W['norm.bias']).reshape([D]);
      });
    }
    async function feature(img) { var out = forward(img); try { return new Float32Array(await out.data()); } finally { out.dispose(); } }
    // the fixed test picture (the same formula as tools/product-model/export_vit.py)
    function testPicture() {
      var S = H.size, d = new Float32Array(S * S * 3);
      for (var y = 0, o = 0; y < S; y++) for (var x = 0; x < S; x++) for (var c = 0; c < 3; c++, o++) d[o] = (x * 3 + y * 5 + c * 40 + (x * y) % 97) % 256;
      return tf.tensor3d(d, [S, S, 3]);
    }
    async function selfTest() {
      var img = testPicture(), t0 = Date.now(), f;
      try { f = await feature(img); } finally { img.dispose(); }
      var ref = H.selftest, ab = 0, aa = 0, bb = 0;
      for (var i = 0; i < ref.length; i++) { ab += f[i] * ref[i]; aa += f[i] * f[i]; bb += ref[i] * ref[i]; }
      var cos = ab / Math.sqrt(aa * bb);
      return { cos: cos, ok: cos > 0.995, ms: Date.now() - t0 };
    }
    async function start(m) {
      parse(m.net);
      var tried = [];
      if (m.wasm && tf.setWasmPaths) {
        var simd = m.wasm.simd, pl = m.wasm.plain; // blob: addresses of the app's own files
        tf.setWasmPaths({ 'tfjs-backend-wasm.wasm': pl, 'tfjs-backend-wasm-simd.wasm': simd, 'tfjs-backend-wasm-threaded-simd.wasm': simd });
      }
      async function use(name) {
        if (name === 'webgl' && !OC) throw new Error('no offscreen canvas');
        if (!(await tf.setBackend(name))) throw new Error('not available');
        await tf.ready();
        build();
        var r = await selfTest();
        if (!r.ok) throw new Error('wrong answer (' + r.cos.toFixed(4) + ')');
        return (await selfTest()).ms; // the second run is the real speed (the first one sets things up)
      }
      async function attempt(name) { try { return await use(name); } catch (e) { tried.push(name + ': ' + String(e && e.message || e)); return -1; } }
      var best = '', ms = -1;
      if (m.only) { ms = await attempt(m.only); best = m.only; }
      else {
        // the processor engine starts quickly; the graphics chip is asked only when the processor is slow
        var cpuMs = await attempt('wasm'), gpuMs = -1;
        if (cpuMs < 0 || cpuMs > 350) gpuMs = await attempt('webgl');
        if (gpuMs >= 0 && (cpuMs < 0 || gpuMs < cpuMs)) { best = 'webgl'; ms = gpuMs; }
        else if (cpuMs >= 0) { best = 'wasm'; ms = cpuMs; if (gpuMs !== -1 || tf.getBackend() !== 'wasm') ms = await attempt('wasm'); }
        else { best = 'cpu'; ms = await attempt('cpu'); }
      }
      if (ms >= 0) {
        var prior = { mean: RAW['prior.mean'].data, white: RAW['prior.white'].data };
        RAW = null;
        return { type: 'ready', backend: tf.getBackend(), ms: ms, prior: prior, tried: tried };
      }
      throw new Error('no engine could run the product network (' + tried.join('; ') + ')');
    }
    async function look(bitmap) {
      var S = H.size;
      if (!canvas) { canvas = new OC(S, S); ctx = canvas.getContext('2d', { willReadFrequently: true }); }
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, 0, 0, S, S); if (bitmap.close) bitmap.close();
      var img = tf.tidy(function () { return tf.browser.fromPixels(ctx.getImageData(0, 0, S, S)).toFloat(); });
      try { return await feature(img); } finally { img.dispose(); }
    }
    self.onmessage = async function (e) {
      var m = e.data;
      try {
        if (m.type === 'init') self.postMessage(await start(m));
        else if (m.type === 'look') { var t0 = Date.now(), f = await look(m.bitmap); self.postMessage({ type: 'result', id: m.id, feature: f, ms: Date.now() - t0 }, [f.buffer]); }
      } catch (err) { self.postMessage({ type: m.type === 'init' ? 'failed' : 'result', id: m.id, error: String(err && err.message || err) }); }
    };`;


  class ProductEye {
    constructor() { this.w = null; this.ready = null; this.matcher = null; this.backend = ''; this.ms = 0; this.pending = new Map(); this.seq = 0; this.idle = null; }
    /** Can this device run the product camera at all? */
    available() {
      return !!(root.FLAssets && root.FLAssets.has('productNet') && root.FLProductMatch && typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined'
        && typeof createImageBitmap === 'function' && typeof document !== 'undefined');
    }
    /** Start the network (once). Resolves when it has passed its test; rejects when no engine can run it. */
    start() {
      this.touch();
      if (this.ready) return this.ready;
      this.ready = new Promise(async (resolve, reject) => {
        if (!this.available()) return reject(new Error('product camera not available'));
        const A = root.FLAssets;
        // the network and the library that runs it are read from the app's files only now (first use)
        let src, net, wasm;
        try { [src, net, wasm] = await Promise.all([A.text('lib/face-api.js'), A.bytes('models/product-net.bin'), A.tfWasm().catch(() => null)]); }
        catch (e) { reject(e); return; }
        const url = URL.createObjectURL(new Blob([src, '\n;', WORKER_MAIN], { type: 'text/javascript' }));
        const w = new Worker(url);
        this.w = w;
        w.onmessage = (e) => {
          const m = e.data;
          if (m.type === 'ready') {
            this.backend = m.backend; this.ms = m.ms; this.tried = m.tried;
            this.matcher = root.FLProductMatch.create(m.prior);
            URL.revokeObjectURL(url);
            resolve(this);
          } else if (m.type === 'failed') { this.stop(); reject(new Error(m.error)); }
          else if (m.type === 'result') {
            const p = this.pending.get(m.id); this.pending.delete(m.id);
            if (p) { if (m.error) p.reject(new Error(m.error)); else { this.ms = m.ms; p.resolve(m.feature); } }
          }
        };
        w.onerror = (e) => { this.stop(); reject(new Error(e.message || 'product worker failed')); };
        const buf = net.slice(0);
        w.postMessage({ type: 'init', net: buf, wasm, only: root.__flProductBackend || null }, [buf]);
      });
      this.ready.catch(() => { this.ready = null; });
      return this.ready;
    }
    /** A square picture (canvas, image or bitmap) -> its feature (Float32Array of 192). */
    async look(source) {
      await this.start();
      const bitmap = await createImageBitmap(source);
      const id = ++this.seq;
      return new Promise((resolve, reject) => {
        this.pending.set(id, { resolve, reject });
        this.w.postMessage({ type: 'look', id, bitmap }, [bitmap]);
      });
    }
    /** The network takes memory: let it go when the camera has not been used for a while. */
    touch() {
      clearTimeout(this.idle);
      this.idle = setTimeout(() => { if (!this.pending.size) this.stop(); else this.touch(); }, 3 * 60 * 1000);
    }
    stop() {
      clearTimeout(this.idle);
      if (this.w) { try { this.w.terminate(); } catch (e) { /* already gone */ } }
      for (const p of this.pending.values()) p.reject(new Error('stopped'));
      this.pending.clear(); this.w = null; this.ready = null;
    }
  }

  root.FLProductEye = new ProductEye();
})(typeof self !== 'undefined' ? self : this);
