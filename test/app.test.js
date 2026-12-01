'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { createApp } = require('../src/app');
const { loadDatabaseUrl, loadPort } = require('../src/config');

const silentLogger = { error() {} };

function fakeDb({ available = true } = {}) {
  let visits = 0;
  const assertAvailable = () => {
    if (!available) {
      throw new Error('connection refused');
    }
  };
  return {
    get visits() {
      return visits;
    },
    async recordVisit() {
      assertAvailable();
      visits += 1;
      return visits;
    },
    async checkReady() {
      assertAvailable();
    },
  };
}

async function startApp(t, db) {
  const server = createApp(db, { hostname: 'test-host', logger: silentLogger });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}`;
}

test('GET / records each visit and shows the total and hostname', async (t) => {
  const url = await startApp(t, fakeDb());

  await fetch(url);
  const res = await fetch(url);
  const body = await res.text();

  assert.equal(res.status, 200);
  assert.match(body, /Total visits: <strong>2<\/strong>/);
  assert.match(body, /Served by: test-host/);
});

test('health checks and unknown routes do not count as visits', async (t) => {
  const db = fakeDb();
  const url = await startApp(t, db);

  assert.equal((await fetch(`${url}/healthz`)).status, 200);
  assert.equal((await fetch(`${url}/readyz`)).status, 200);
  assert.equal((await fetch(`${url}/favicon.ico`)).status, 404);
  assert.equal((await fetch(url, { method: 'HEAD' })).status, 404);
  assert.equal(db.visits, 0);
});

test('database outage: app stays alive but is not ready', async (t) => {
  const url = await startApp(t, fakeDb({ available: false }));

  assert.equal((await fetch(url)).status, 503);
  assert.equal((await fetch(`${url}/readyz`)).status, 503);
  assert.equal((await fetch(`${url}/healthz`)).status, 200);
});

test('config requires a valid DATABASE_URL and does not leak it', () => {
  assert.throws(() => loadDatabaseUrl({}), /required/);
  assert.throws(
    () => loadDatabaseUrl({ DATABASE_URL: 'mysql://user:secret@host/db' }),
    (error) => !error.message.includes('secret'),
  );
  const valid = 'postgresql://user:secret@localhost:5432/db';
  assert.equal(loadDatabaseUrl({ DATABASE_URL: valid }), valid);
});

test('config defaults PORT to 3000 and rejects invalid values', () => {
  assert.equal(loadPort({}), 3000);
  assert.equal(loadPort({ PORT: '8080' }), 8080);
  for (const PORT of ['0', '65536', 'abc', '80.5']) {
    assert.throws(() => loadPort({ PORT }), /PORT/);
  }
});
