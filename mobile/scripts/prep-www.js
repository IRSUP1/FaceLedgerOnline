/*
 * Prepare mobile/www for the APK.
 *
 * The Android app wraps FaceLedger Online (one self-contained .htm: screens, rules, SQLite engine and
 * face models, persisted in IndexedDB). The licence server address and its public key come from
 * offline/online.config.json and are built into the page; nothing is personalised per shop, because
 * shops log in with their email and password.
 *
 * Environment:
 *   FL_BUILD   the build number shown in Settings > About (e.g. "1.5.0 · b012") and compared with the
 *              server's answer when the app looks for an update. Must go up with every build.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..');

const PAGE = path.join(ROOT, 'offline', 'dist', 'FaceLedgerOnline.htm');
const WWW = path.join(__dirname, '..', 'www');

if (process.env.FL_ONLINE_TEST_CONFIG) throw new Error('FL_ONLINE_TEST_CONFIG is set: a test build must never be packaged into the app');
console.log('building FaceLedger Online…');
execFileSync(process.execPath, [path.join(ROOT, 'offline', 'build.js')], { stdio: 'inherit' });

// show the build number in the app (Settings > About), e.g. "1.5.0 · b012", to match the APK file name
let page = fs.readFileSync(PAGE, 'utf8');
const build = parseInt(process.env.FL_BUILD || '', 10);
if (build > 0) {
  const b = 'b' + String(build).padStart(3, '0');
  const out = page.replace(/window\.FL_VERSION = "([^"]+)";/, (m, v) => `window.FL_VERSION = "${v} · ${b}";`);
  if (out === page) throw new Error('version marker not found in the page');
  page = out;
}

fs.rmSync(WWW, { recursive: true, force: true });
fs.mkdirSync(WWW, { recursive: true });
fs.writeFileSync(path.join(WWW, 'index.html'), page);
// the page's files: models, WebAssembly engines, the Bangla reading model, fonts (+ licence texts).
// Each is read on the phone only when its feature is first used (see desktop/src/renderer/assets.js).
fs.cpSync(path.join(ROOT, 'offline', 'dist', 'assets'), path.join(WWW, 'assets'), { recursive: true });
if (fs.existsSync(path.join(WWW, 'assets', 'ocr', 'eng.traineddata.gz'))) throw new Error('the English Tesseract model must not be in the app (ML Kit reads English)');
console.log(`www/index.html ready — FaceLedger Online${build > 0 ? ', build ' + build : ' (no FL_BUILD: build number not shown)'}.`);
