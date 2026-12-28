import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { once } from 'node:events';
import { browserWriteGuard, proxyTrust } from '../src/http-security.js';

test('proxy trust defaults to direct connections and accepts explicit addresses or hop count', () => {
  assert.equal(proxyTrust(undefined), false);
  assert.equal(proxyTrust(' , '), false);
  assert.equal(proxyTrust('0'), false);
  assert.equal(proxyTrust('1'), 1);
  assert.equal(proxyTrust('2'), 2);
  assert.deepEqual(proxyTrust('127.0.0.1, ::1'), ['127.0.0.1', '::1']);
});

test('HTTP boundary rejects cross-site writes and ignores spoofed forwarded IPs', async t => {
  const app = express();
  app.set('trust proxy', proxyTrust(undefined));
  app.use(browserWriteGuard(new Set(['https://store.example.invalid'])));
  app.all('/probe', (req, res) => res.json({ ip: req.ip }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const url = `http://127.0.0.1:${address.port}/probe`;
  for (const headers of [
    { origin: 'https://evil.example.invalid' },
    { 'sec-fetch-site': 'cross-site' },
    { origin: 'null' },
  ]) assert.equal((await fetch(url, { method: 'POST', headers })).status, 403);
  assert.equal((await fetch(url, { method: 'POST', headers: { origin: 'https://store.example.invalid', 'sec-fetch-site': 'cross-site' } })).status, 200);
  assert.equal((await fetch(url, { method: 'POST' })).status, 200);
  const direct = await fetch(url, { headers: { 'X-Forwarded-For': '203.0.113.7' } });
  assert.equal((await direct.json()).ip, '127.0.0.1');
});
