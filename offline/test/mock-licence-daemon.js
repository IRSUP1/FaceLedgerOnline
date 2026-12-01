#!/usr/bin/env node
'use strict';
// Runs the stand-in licence server as its own process for the page tests (see personalise.js).
// Usage: node mock-licence-daemon.js <info-file> <parent-pid> <days> <plan>
// Writes { url, publicKey, phone, password } to <info-file>, then stops when the test process is gone
// (or after 30 minutes).
const fs = require('fs');
const { startMockServer } = require('./mock-licence-server');
const [, , infoFile, parentPid, days, plan] = process.argv;
(async () => {
  const srv = await startMockServer();
  const phone = '01711223344', password = 'test-12345';
  srv.addShop({ phone, password, name: 'Test Shop', ownerName: 'Owner', plan: plan || 'pro', days: +days || 30, maxDevices: 50 });
  fs.writeFileSync(infoFile + '.tmp', JSON.stringify({ url: srv.url, publicKey: srv.publicKey, phone, password }));
  fs.renameSync(infoFile + '.tmp', infoFile);
  const stop = () => srv.close().then(() => process.exit(0));
  setInterval(() => { try { process.kill(+parentPid, 0); } catch (e) { stop(); } }, 2000);
  setTimeout(stop, 30 * 60000);
})();
