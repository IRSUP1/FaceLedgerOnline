#!/usr/bin/env node
/*
 * Builds FaceLedger Online:
 *   dist/FaceLedgerOnline.htm   ONE file: screens + rules + database engine + face models.
 *                               The shop logs in with an email and password; the licence server and
 *                               its public key (online.config.json) are built into the scrambled engine.
 *
 *   node build.js
 *
 * Tests only: FL_ONLINE_TEST_CONFIG=<file.json> builds dist/FaceLedgerOnline-test.htm against a
 * stand-in server and key instead. That file is never packaged into the app.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.join(__dirname, '..');
const DESK = path.join(ROOT, 'desktop', 'src');
const OUT = path.join(__dirname, 'dist');
const NM = path.join(__dirname, 'node_modules');
const pkg = require('./package.json');
const CONFIG_FILE = path.join(__dirname, 'online.config.json');
const TEST_CONFIG = process.env.FL_ONLINE_TEST_CONFIG ? path.resolve(process.env.FL_ONLINE_TEST_CONFIG) : '';
const config = JSON.parse(fs.readFileSync(TEST_CONFIG || CONFIG_FILE, 'utf8'));
const serverOrigin = new URL(config.serverUrl).origin;
if (!TEST_CONFIG && !/^https:\/\//.test(config.serverUrl)) throw new Error('online.config.json: serverUrl must be https');
if (Buffer.from(String(config.licencePublicKey || ''), 'base64').length !== 32) throw new Error('licencePublicKey must be a base64 32-byte Ed25519 public key');
const OUT_NAME = TEST_CONFIG ? 'FaceLedgerOnline-test.htm' : 'FaceLedgerOnline.htm';
// the big files go next to the page (read when their feature is first used), not inside it
const ASSETS = path.join(OUT, TEST_CONFIG ? 'assets-test' : 'assets');
const read = (p) => fs.readFileSync(p, 'utf8');
const JavaScriptObfuscator = require('javascript-obfuscator');

/** Scramble the engine (rules, licence and the hidden check) so it is hard to read or patch. */
function scramble(code) {
  return JavaScriptObfuscator.obfuscate(code, {
    compact: true,
    selfDefending: true, // stops working if someone reformats the code to study it
    // b103: no base64 on the string table — decoding it on every use made the engine about 3× slower (names stay
    // scrambled, the strings stay in one shuffled, rotated table)
    stringArray: true, stringArrayEncoding: [], stringArrayThreshold: 1, stringArrayRotate: true, stringArrayShuffle: true,
    // b104: short meaningless names in place of _0x1a2b3c ones (as unreadable; the page stays under its 3 MB budget)
    identifierNamesGenerator: 'mangled', renameGlobals: false,
    controlFlowFlattening: false, deadCodeInjection: false, debugProtection: false, // keep it fast and CSP-safe (no eval)
    target: 'browser', seed: 0,
  }).getObfuscatedCode();
}
// (b126: charset utf8 — a Bangla letter as itself (3 bytes), not as \\u09xx (6): ≈ 190 KB less page; the page declares UTF-8)
async function minify(code) { return (await esbuild.transform(code, { minify: true, target: 'chrome80', legalComments: 'none', charset: 'utf8' })).code; } // (older Android web views too)
const b64 = (p) => fs.readFileSync(p).toString('base64');
// The official WhatsApp logo for the "WhatsApp" button. The file must be the unmodified one from WhatsApp's
// brand resources (meta.com/brand/resources/whatsapp), saved as offline/assets/whatsapp-logo.svg or .png.
// When it is not there the button shows the word only: the app never draws its own version of the logo.
function waLogoData() {
  for (const [f, mime] of [['whatsapp-logo.svg', 'image/svg+xml'], ['whatsapp-logo.png', 'image/png']]) {
    const p = path.join(__dirname, 'assets', f);
    if (fs.existsSync(p)) return `data:${mime};base64,${b64(p)}`;
  }
  return '';
}
// Inline <script> blocks must never contain "</script" or "<!--"
const safeJs = (js) => js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const script = (js) => `<script>\n${safeJs(js)}\n</script>`;

async function bundle(entry, globalName) {
  const shim = (p) => path.join(ROOT, 'web', 'src', 'shims', p);
  const r = await esbuild.build({
    entryPoints: [entry], bundle: true, write: false, format: 'iife', globalName, platform: 'browser',
    target: ['chrome80', 'edge80'], minify: true, legalComments: 'none', logLevel: 'warning', nodePaths: [NM],
    // tests build against a stand-in server: swap the config module, never the real file
    plugins: TEST_CONFIG ? [{ name: 'test-config', setup(b) { b.onLoad({ filter: /online\.config\.json$/ }, () => ({ contents: JSON.stringify(config), loader: 'json' })); } }] : [],
    alias: { fs: shim('empty.js'), 'node:fs': shim('empty.js'), path: shim('empty.js'), 'node:path': shim('empty.js'), 'node:sqlite': shim('empty.js'), 'node:crypto': shim('crypto.js'), crypto: shim('crypto.js') },
    inject: [shim('buffer-global.js')],
  });
  return r.outputFiles[0].text;
}

async function main() {
  // every text in Bangla too, the glossary's words, no English written into the code (fails the build)
  require('./test/i18n-check.js');
  fs.mkdirSync(OUT, { recursive: true });

  // ---------- the app's files: the page (code + styles) and its assets ----------
  const fa = path.join(NM, '@vladmandic', 'face-api');
  fs.rmSync(ASSETS, { recursive: true, force: true });
  const put = (rel, src, data) => { const to = path.join(ASSETS, rel); fs.mkdirSync(path.dirname(to), { recursive: true }); if (data != null) fs.writeFileSync(to, data); else fs.copyFileSync(src, to); };
  // the classic face engine: test builds only (the test browser has no phone engine, and the tests move
  // customers saved with it). The app carries only the phone engine; customers saved with the classic
  // engine are moved from their saved photo, and the owner is told about anyone who can't be (see app.js).
  // (The library itself stays: it carries TensorFlow.js, which runs the product model.)
  if (TEST_CONFIG) for (const name of ['tiny_face_detector', 'face_landmark_68', 'face_recognition']) {
    // (already 8-bit: one byte per weight)
    put(`models/face/${name}.json`, null, JSON.stringify(JSON.parse(read(path.join(fa, 'model', `${name}_model-weights_manifest.json`)))));
    put(`models/face/${name}.bin`, path.join(fa, 'model', `${name}_model.bin`));
  }
  put('lib/face-api.js', path.join(fa, 'dist', 'face-api.js'));
  // b131: barcode reading on the camera picture (phones without Google's scanner) and the payment QR, offline: read
  // when first needed (needZXing() in app.js), not inside the page (≈ 336 KB less to run at every start)
  put('lib/zxing.js', path.join(NM, '@zxing', 'library', 'umd', 'index.min.js'));
  put('models/product-net.bin', path.join(__dirname, 'models', 'product-net.bin'));
  put('wasm/sql-wasm.wasm', path.join(NM, 'sql.js', 'dist', 'sql-wasm.wasm'));
  for (const f of ['tfjs-backend-wasm.wasm', 'tfjs-backend-wasm-simd.wasm']) put('wasm/' + f, path.join(NM, '@tensorflow', 'tfjs-backend-wasm', 'dist', f));
  // reading packs: Tesseract for Bangla only (English is read by Google's ML Kit on the phone). Test builds
  // also carry English, because the test browser has no ML Kit.
  for (const f of ['tesseract-core-simd-lstm.js', 'tesseract-core-simd-lstm.wasm']) put('ocr/' + f, path.join(NM, 'tesseract.js-core', f));
  // stored unpacked: Android's packager unpacks ".gz" files itself and drops the ending (the APK is
  // compressed anyway), so the name must not end in .gz
  const zlib = require('zlib');
  put('ocr/ben.traineddata', null, zlib.gunzipSync(fs.readFileSync(path.join(NM, '@tesseract.js-data', 'ben', '4.0.0_best_int', 'ben.traineddata.gz'))));
  if (TEST_CONFIG) put('ocr/eng.traineddata', null, zlib.gunzipSync(fs.readFileSync(path.join(NM, '@tesseract.js-data', 'eng', '4.0.0_best_int', 'eng.traineddata.gz'))));
  // nothing the packager would rename: the page asks for these exact names
  (function noGz(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) noGz(p); else if (/\.gz$/i.test(f)) throw new Error('asset ending in .gz (Android renames it): ' + p); } })(ASSETS);
  for (const f of fs.readdirSync(path.join(__dirname, 'fonts'))) put('fonts/' + f, path.join(__dirname, 'fonts', f));
  // the "টুং" after a save: a short bell made here (no sound file to download; ~10 KB, 16-bit mono WAV)
  put('sounds/tung.wav', null, (() => {
    const rate = 22050, n = Math.round(rate * 0.22), data = Buffer.alloc(44 + n * 2);
    data.write('RIFF', 0); data.writeUInt32LE(36 + n * 2, 4); data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
    data.writeUInt32LE(rate, 24); data.writeUInt32LE(rate * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) {
      const tt = i / rate, env = Math.min(1, tt / 0.004) * Math.exp(-tt * 18);
      const v = env * (0.62 * Math.sin(2 * Math.PI * 1318.5 * tt) + 0.24 * Math.sin(2 * Math.PI * 2637 * tt) + 0.1 * Math.sin(2 * Math.PI * 3955.5 * tt));
      data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 26000), 44 + i * 2);
    }
    return data;
  })());
  // b069/b070: the Bangla clips that read amounts aloud. Drop recordings in offline/audio/bn/ (they become the app's
  // assets/public/audio/bn/): 0–99, sho, hajar, lakh, taka, baki, pelam, mot, thaklo, aj — mono opus in .ogg
  // (.opus / .webm / .m4a / .mp3 / .wav also work). Whatever is there is shipped and listed in voiceBn; the player
  // uses clips only when every clip a sentence needs is present, else the phone's Bangla voice, else silence.
  // Test builds with no recordings carry short tones instead, so the tests can follow the player.
  const VOICE_CLIPS = [...Array(100).keys()].map(String).concat(['sho', 'hajar', 'lakh', 'taka', 'baki', 'pelam', 'mot', 'thaklo', 'aj']);
  const VOICE_EXTS = ['ogg', 'opus', 'webm', 'm4a', 'mp3', 'wav'];
  let voiceBn = null;
  {
    const dirs = [process.env.FL_VOICE_DIR || path.join(__dirname, 'audio', 'bn')].filter((d) => fs.existsSync(d)); // (FL_VOICE_DIR: tests bring their own clips) // (the app's assets/public/audio/bn/ is made from this at every build)
    const exts = {};
    for (const k of VOICE_CLIPS) {
      for (const d of dirs) {
        const ext = VOICE_EXTS.find((x) => fs.existsSync(path.join(d, `${k}.${x}`)));
        if (ext && !exts[k]) { put(`audio/bn/${k}.${ext}`, path.join(d, `${k}.${ext}`)); exts[k] = ext; }
      }
    }
    const clips = VOICE_CLIPS.filter((k) => exts[k]);
    if (clips.length) {
      const count = {}; clips.forEach((k) => { count[exts[k]] = (count[exts[k]] || 0) + 1; });
      const main = Object.keys(count).sort((x, y) => count[y] - count[x])[0];
      voiceBn = { ext: main, clips, exts: Object.fromEntries(clips.filter((k) => exts[k] !== main).map((k) => [k, exts[k]])), missing: VOICE_CLIPS.filter((k) => !exts[k]) };
      console.log(`voice clips: ${clips.length} of ${VOICE_CLIPS.length}${voiceBn.missing.length ? ' (missing: ' + voiceBn.missing.join(', ') + ')' : ''}`);
    } else if (TEST_CONFIG) {
      const tone = (i) => { const rate = 8000, n = Math.round(rate * 0.09), d = Buffer.alloc(44 + n * 2);
        d.write('RIFF', 0); d.writeUInt32LE(36 + n * 2, 4); d.write('WAVEfmt ', 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22);
        d.writeUInt32LE(rate, 24); d.writeUInt32LE(rate * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write('data', 36); d.writeUInt32LE(n * 2, 40);
        for (let j = 0; j < n; j++) d.writeInt16LE(Math.round(Math.sin(2 * Math.PI * (300 + i * 7) * j / rate) * 8000), 44 + j * 2);
        return d; };
      VOICE_CLIPS.forEach((k, i) => put(`audio/bn/${k}.wav`, null, tone(i)));
      voiceBn = { ext: 'wav', clips: VOICE_CLIPS, exts: {}, missing: [], test: true };
    }
  }
  // the logo (brand/): the name lockups as files, the two small icons inline (no Play Store icon in the app)
  const BRAND = path.join(__dirname, '..', 'brand');
  for (const l of ['bn', 'en']) for (const th of ['light', 'dark']) put(`brand/lockup_${l}_${th}.webp`, path.join(BRAND, 'webp', `lockup_${l}_${th}.webp`)); // (b135: lossless, made from brand/png)
  const brandSvg = (n) => { const x = read(path.join(BRAND, 'svg', n)).trim(); if (/<script|on\w+=|href|foreignObject/i.test(x)) throw new Error('brand svg not plain: ' + n); return x; };
  const BRAND_SVG = { primary: brandSvg('icon_primary.svg'), mono: brandSvg('icon_mono_black.svg') };
  const manifest = { faceClassic: !!TEST_CONFIG, tour: !TEST_CONFIG, productNet: true, sounds: { tung: true }, voiceBn, ocr: { core: true, ben: true, eng: !!TEST_CONFIG }, brand: true };
  const engine = scramble(await bundle(path.join(__dirname, 'src', 'main.js')));
  // Fonts travel inside the file (the app is offline): Inter for Latin text, Noto Sans Bengali for Bangla.
  // Inter is listed first in font-family; Bangla letters (and the ৳ sign) fall through to Noto.
  const FONTS = path.join(__dirname, 'fonts');
  const face = (family, file, weight, range) => { if (!fs.existsSync(path.join(FONTS, file))) throw new Error('font missing: ' + file); return `@font-face{font-family:'${family}';font-style:normal;font-weight:${weight};font-display:swap;src:url(assets/fonts/${file}) format('woff2');unicode-range:${range}}`; };
  const fontCss = [400, 500, 600, 700].map((w) => [
    face('Inter', `inter-latin-${w}-normal.woff2`, w, 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'),
    face('Noto Sans Bengali', `noto-sans-bengali-bengali-${w}-normal.woff2`, w, 'U+0951-0952,U+0964-0965,U+0980-09FE,U+1CD0,U+1CD2,U+1CD5-1CD6,U+1CD8,U+1CE1,U+1CEA,U+1CED,U+1CF2,U+1CF5-1CF7,U+200C-200D,U+20B9,U+25CC,U+A8F1'),
  ].join('\n')).join('\n');
  // b122: the stylesheet's comments stay in the source, not in the app (≈ 39 KB; no quoted text in it holds a comment mark)
  const css = fontCss + '\n' + read(path.join(DESK, 'renderer', 'styles.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  // the only internet address the page may talk to is the licence server (login, licence check-in, update check)
  const csp = `default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src 'self' data:${TEST_CONFIG ? ' file:' : ''}; media-src blob: mediastream:; connect-src 'self' data: blob:${TEST_CONFIG ? ' file:' : ''} http://127.0.0.1:47321 ${serverOrigin}; frame-src 'self' data: blob: about:; worker-src blob:; base-uri 'none'`;
  const app = [
    '<!DOCTYPE html>',
    '<html lang="bn">',
    '<head>',
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${csp}">`,
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">', // b109: drawn edge to edge (Android 15/16); the page pads with the insets
    '<title>FaceLedger</title>',
    `<style>\n${css}\n</style>`,
    '</head>',
    '<body>',
    '<div id="root"><div class="center"><div class="card"><div class="brand-big">Face<span>Ledger</span></div><p>Loading… / লোড হচ্ছে…</p></div></div></div>',
    '<div id="toasts"></div>',
    '<dialog id="dlg"><form id="dlgForm" method="dialog"></form></dialog>',
    '<datalist id="productList"></datalist>',
    `<script>window.FL_VERSION = ${JSON.stringify(pkg.version)};window.FL_ASSETS = ${JSON.stringify(manifest)};window.FL_BRAND_SVG = ${JSON.stringify(BRAND_SVG)};</script>`,
    // the page's start-up errors are kept (Settings > About shows nothing of this; the phone checks read it)
    script('window.__flErrors=[];addEventListener("error",function(e){if(window.__flErrors.length<20)window.__flErrors.push(String(e.message)+" @"+String(e.filename||"").slice(-24)+":"+e.lineno+":"+e.colno)});addEventListener("unhandledrejection",function(e){if(window.__flErrors.length<20)window.__flErrors.push("promise: "+String(e.reason&&e.reason.message||e.reason))});'),
    // phones whose web view is older than Chrome 92 (not updated from Play): the one newer call the app needs at start
    script('if(window.crypto&&!crypto.randomUUID){crypto.randomUUID=function(){var b=crypto.getRandomValues(new Uint8Array(16));b[6]=b[6]&15|64;b[8]=b[8]&63|128;var h=Array.prototype.map.call(b,function(x){return(x+256).toString(16).slice(1)}).join("");return h.slice(0,8)+"-"+h.slice(8,12)+"-"+h.slice(12,16)+"-"+h.slice(16,20)+"-"+h.slice(20)}}'),
    // the asset reader first, and the database engine's file starts loading at once (needed to open the books)
    script(await minify(read(path.join(DESK, 'renderer', 'assets.js')))),
    script('FLAssets.bytes("wasm/sql-wasm.wasm").catch(function(){});'),
    ...(await Promise.all(['money.js', 'matcher.js', 'phone.js', 'productmatch.js', 'productscan.js', 'textmatch.js', 'bnvoice.js', 'starter.js', 'calc.js', 'paymsg.js', 'emvqr.js'].map(async (f) => script(await minify(read(path.join(DESK, 'shared', f))))))),
    script(engine),
    ...(await Promise.all(['i18n.js', 'vision.js', 'producteye.js', 'packreader.js', 'importread.js', 'receipt.js', 'illus.js', 'app.js'].map(async (f) => script(await minify(read(path.join(DESK, 'renderer', f)).replace('__WA_LOGO_DATA__', waLogoData())))))),
    '</body>',
    '</html>',
  ].join('\n');
  fs.writeFileSync(path.join(OUT, OUT_NAME), app);
  console.log(`built dist/${OUT_NAME} (${(fs.statSync(path.join(OUT, OUT_NAME)).size / 1048576).toFixed(1)} MB) for ${serverOrigin}${TEST_CONFIG ? '  [TEST BUILD: not for shops]' : ''}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
