const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');
const { parse } = require('dotenv');
const { spawnSync } = require('node:child_process');
(async () => {
  const root = path.resolve(__dirname, '../../..');
  const source = parse(fs.readFileSync(path.join(root, '.env.test'))).TEST_DATABASE_URL;
  const url = new URL(source);
  if (!['localhost', '127.0.0.1'].includes(url.hostname) || !/^\/thebeebasket_(test|audit)_[a-z0-9_]+$/.test(url.pathname)) throw new Error('Dedicated local test database required');
  const client = new Client({ connectionString: url.href }); await client.connect();
  const database = 'thebeebasket_test_payments_' + Date.now();
  await client.query('CREATE DATABASE "' + database + '"'); await client.end();
  url.pathname = '/' + database;
  fs.writeFileSync(path.join(root, '.env.lifecycle'), 'TEST_DATABASE_URL=' + url.href + '\nDATABASE_URL=' + url.href + '\n');
  const result = spawnSync(process.execPath, [path.join(root, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy'], { cwd: path.join(root, 'apps/api'), env: { ...process.env, DATABASE_URL: url.href }, encoding: 'utf8' });
  console.log(result.stdout); console.log(result.stderr); process.exitCode = result.status;
  if (result.status === 0) {
    const generated = spawnSync(process.execPath, [path.join(root, 'node_modules/prisma/build/index.js'), 'generate'], { cwd: path.join(root, 'apps/api'), env: { ...process.env, DATABASE_URL: url.href }, encoding: 'utf8' });
    console.log(generated.stdout); console.log(generated.stderr); process.exitCode = generated.status;
  }
})().catch(e => { console.error(e.code || e.name); process.exitCode = 1; });
