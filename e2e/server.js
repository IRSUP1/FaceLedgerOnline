'use strict';
// e2e only: the real worker.js behind http on localhost:8788 (reached from the emulator with adb reverse)
const http = require('http');
const { startWorker } = require('../cloudflare/test/fake-d1.js');
(async () => {
  const srv = await startWorker();
  const s = (await srv.admin('POST', '/shops', { name: 'জয়তুন স্টোর', phone: '01711000001', ownerName: 'করিম', plan: 'standard', days: 200, maxDevices: 20 })).body.shop;
  await srv.admin('POST', `/shops/${s.id}/reset-password`, { password: 'start-1234' });
  http.createServer((req, res) => {
    const c = []; req.on('data', (d) => c.push(d)); req.on('end', async () => {
      if (req.url === '/__db') { const all = (t) => { try { return srv.sql.prepare('SELECT * FROM ' + t).all(); } catch (e) { return []; } }; res.end(JSON.stringify({ usage: all('usage_days'), crashes: all('crashes'), calls: all('usage_calls').length, backups: all('backups').length })); return; }
      if (req.url === '/__newday') { try { srv.sql.exec('DELETE FROM usage_calls'); } catch (e) { /* */ } res.end('ok'); return; }
      const b = Buffer.concat(c), h = {}; for (const [k, v] of Object.entries(req.headers)) if (k !== 'host' && k !== 'connection' && k !== 'transfer-encoding' && k !== 'expect') h[k] = v;
      const r = await srv.fetch(new Request('http://localhost:8788' + req.url, { method: req.method, headers: h, body: ['GET', 'HEAD'].includes(req.method) ? undefined : b }));
      console.log(req.method, req.url, r.status);
      res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
    });
  }).listen(8788, '127.0.0.1', async () => { const k = (await srv.admin('GET', '/config')).body.licencePublicKey; require('fs').writeFileSync('/tmp/e2e-key.txt', k); console.log('key', k); });
})();
