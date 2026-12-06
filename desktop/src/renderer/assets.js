/*
 * The app's big files (face and product models, WebAssembly engines, the Bangla reading model) live
 * next to the page as separate files (assets/…), not inside it: the page opens fast, and each file is
 * read from the phone only when its feature is first used. Nothing is downloaded: they ship in the app.
 *
 *   FLAssets.bytes('models/product-net.bin')  -> Promise<ArrayBuffer>
 *   FLAssets.text('lib/face-api.js')          -> Promise<string>
 *   FLAssets.blobUrl('wasm/x.wasm', type)     -> Promise<string> (a blob: address, usable in workers)
 *   FLAssets.faceModels()                     -> Promise<{ name: { manifest, bin: ArrayBuffer } }>
 *   FLAssets.script('lib/face-api.js')        -> Promise (runs it on this page, once)
 *   FLAssets.has('ocr/eng')                   -> whether this build carries it (window.FL_ASSETS)
 */
(function (root) {
  'use strict';
  const base = () => new URL('assets/', document.baseURI).href;
  const cache = new Map();
  // XMLHttpRequest (not fetch): it also reads files next to the page when it is opened from disk (tests)
  const get = (path, type) => new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    x.open('GET', base() + path);
    x.responseType = type;
    x.onload = () => ((x.status === 200 || x.status === 0) && x.response != null ? ok(x.response) : no(new Error('asset ' + path + ': ' + x.status)));
    x.onerror = () => no(new Error('asset ' + path + ' could not be read'));
    x.send();
  });
  const once = (key, make) => {
    if (!cache.has(key)) cache.set(key, make().catch((e) => { cache.delete(key); throw e; }));
    return cache.get(key);
  };
  const A = {
    has: (key) => { const m = root.FL_ASSETS || {}; return key.split('/').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), m) === true; },
    bytes: (p) => once('b:' + p, () => get(p, 'arraybuffer')),
    text: (p) => once('t:' + p, () => get(p, 'text')),
    blobUrl: (p, type) => once('u:' + p, async () => URL.createObjectURL(new Blob([await A.bytes(p)], { type: type || 'application/octet-stream' }))),
    /** The classic face engine's three models (manifest + weights each). */
    faceModels: () => once('faces', async () => {
      const out = {};
      await Promise.all(['tiny_face_detector', 'face_landmark_68', 'face_recognition'].map(async (n) => {
        const [manifest, bin] = await Promise.all([A.text(`models/face/${n}.json`), A.bytes(`models/face/${n}.bin`)]);
        out[n] = { manifest: JSON.parse(manifest), bin };
      }));
      return out;
    }),
    /** TensorFlow.js's WebAssembly files, as addresses a worker can load. */
    tfWasm: () => once('tfwasm', async () => ({ plain: await A.blobUrl('wasm/tfjs-backend-wasm.wasm', 'application/wasm'), simd: await A.blobUrl('wasm/tfjs-backend-wasm-simd.wasm', 'application/wasm') })),
    /** Run a script file on this page (once). */
    script: (p) => once('s:' + p, async () => {
      const src = await A.text(p);
      const s = document.createElement('script');
      s.textContent = src;
      document.head.appendChild(s);
    }),
  };
  root.FLAssets = A;
})(typeof window !== 'undefined' ? window : globalThis);
