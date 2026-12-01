'use strict';
/*
 * Test helper for the page tests that are not about logging in (billing, reports, cameras…).
 *
 * The offline app's tests called personalise(template, out, { trialDays }) and then expected the
 * "create the owner" screen. FaceLedger Online has a login first, so this helper
 *   1. starts the stand-in licence server in its own process (it stops when the test ends),
 *   2. builds the page against it (FL_ONLINE_TEST_CONFIG, never the real server or key),
 *   3. writes the page to `out` with a small TEST-ONLY script added that types the test shop's
 *      email and password into the login screen, so the test arrives at "create the owner" as before.
 * The shop is on the pro plan for `trialDays` days (30 if not given), like the old trial.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

function personalise(templatePath, outPath, { trialDays = 0, plan = 'pro' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-srv-'));
  const infoFile = path.join(dir, 'server.json');
  spawn(process.execPath, [path.join(__dirname, 'mock-licence-daemon.js'), infoFile, String(process.pid), String(trialDays || 30), plan], { detached: true, stdio: 'ignore' }).unref();
  const wait = new Int32Array(new SharedArrayBuffer(4));
  for (let i = 0; i < 200 && !fs.existsSync(infoFile); i++) Atomics.wait(wait, 0, 0, 50);
  if (!fs.existsSync(infoFile)) throw new Error('the stand-in licence server did not start');
  const info = JSON.parse(fs.readFileSync(infoFile, 'utf8'));
  const cfg = path.join(dir, 'config.json');
  fs.writeFileSync(cfg, JSON.stringify({ serverUrl: info.url, licencePublicKey: info.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const html = fs.readFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), 'utf8');
  const auto = `<script>/* TEST ONLY: log the test shop in */setInterval(function(){var f=document.querySelector('#actForm');if(!f||f.dataset.auto||!f.email)return;f.dataset.auto='1';f.email.value=${JSON.stringify(info.email)};f.password.value=${JSON.stringify(info.password)};f.querySelector('button.primary').click();},50);</script>`;
  const end = html.lastIndexOf('</body>'); // the last one: the page's own code contains the text too
  if (end < 0) throw new Error('personalise: page end not found');
  fs.writeFileSync(outPath, html.slice(0, end) + auto + '\n' + html.slice(end));
  return info;
}
module.exports = { personalise };
