'use strict';
/*
 * Test helper for the page tests that are not about logging in (billing, reports, cameras…).
 *
 * The offline app's tests called personalise(template, out, { trialDays }) and then expected the
 * "create the owner" screen. FaceLedger Online has a login first, so this helper
 *   1. starts the stand-in licence server in its own process (it stops when the test ends),
 *   2. builds the page against it (FL_ONLINE_TEST_CONFIG, never the real server or key),
 *   3. writes the page to `out` with a small TEST-ONLY script added that opens the login screen and types the test
 *      shop's mobile number and password, so the test arrives at "create the owner" as before.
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
  // TEST ONLY, added to the copy the test opens: go from the welcome screen to "Log in", type the test
  // shop's number and password, on the PIN screen add the two boxes (shop, name) the older tests
  // fill in, and answer "Not now" to the fingerprint offer.
  const auto = `<script>/* TEST ONLY */setInterval(function(){
    var lg=document.querySelector('#langGo'); if(lg&&!lg.dataset.auto){lg.dataset.auto='1';lg.click();return;}
    var w=document.querySelector('#obLogin'); if(w&&!w.dataset.auto){w.dataset.auto='1';w.click();return;}
    var f=document.querySelector('#actForm'); if(f&&!f.dataset.auto&&f.phone){f.dataset.auto='1';f.phone.value=${JSON.stringify(info.phone)};f.password.value=${JSON.stringify(info.password)};document.querySelector('#obGo').click();return;}
    var s=document.querySelector('#setupForm'); if(s&&!s.dataset.auto){s.dataset.auto='1';['shop','name'].forEach(function(n){if(!s[n]){var i=document.createElement('input');i.name=n;i.style.cssText='width:40px;height:20px;font-size:10px';s.insertBefore(i,s.firstChild);}});s.classList.add('primary-compat');var b=s.querySelector('button');b.classList.add('primary');}
    var l=document.querySelector('#fpLater'); if(l&&!l.dataset.auto){l.dataset.auto='1';l.click();}
  },50);</script>`;
  const end = html.lastIndexOf('</body>'); // the last one: the page's own code contains the text too
  if (end < 0) throw new Error('personalise: page end not found');
  fs.writeFileSync(outPath, html.slice(0, end) + auto + '\n' + html.slice(end));
  fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(path.dirname(outPath), 'assets'), { recursive: true });
  return info;
}
module.exports = { personalise };
