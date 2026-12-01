'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createServer } = require('../src/server');
const { Store } = require('../src/store');

async function setup() {
  const server = createServer({ store: new Store(null) });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, cookie) => {
    const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json(), cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
  };
  return { server, call };
}

test('auth required and per-user workspaces', async () => {
  const { server, call } = await setup();
  try {
    assert.strictEqual((await call('GET', '/api/workspace')).status, 401);
    const a = await call('POST', '/api/register', { username: 'alice', password: 'password1' });
    const b = await call('POST', '/api/register', { username: 'bob', password: 'password2' });
    assert.strictEqual(a.status, 201);
    assert.strictEqual((await call('POST', '/api/register', { username: 'Alice', password: 'password1' })).status, 409);
    assert.strictEqual((await call('POST', '/api/login', { username: 'alice', password: 'wrongpass' })).status, 401);

    const ws = { name: 'Garage', units: 'in', dimensions: { width: 100, depth: 80, height: 60 }, items: [{ id: '1', name: 'Box', x: 0, y: 0, z: 0, w: 10, d: 10, h: 10 }] };
    assert.strictEqual((await call('PUT', '/api/workspace', ws, a.cookie)).status, 200);
    assert.strictEqual((await call('GET', '/api/workspace', null, a.cookie)).body.dimensions.width, 100);
    assert.strictEqual((await call('GET', '/api/workspace', null, b.cookie)).body.dimensions.width, 200);

    const bad = { ...ws, items: [{ ...ws.items[0], w: 500 }] };
    assert.strictEqual((await call('PUT', '/api/workspace', bad, a.cookie)).status, 400);
    assert.strictEqual((await call('PUT', '/api/workspace', { ...ws, dimensions: { width: -1, depth: 1, height: 1 } }, a.cookie)).status, 400);

    await call('POST', '/api/logout', {}, a.cookie);
    assert.strictEqual((await call('GET', '/api/me', null, a.cookie)).status, 401);
  } finally { server.close(); }
});
