'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { Store } = require('./store');
const { Sessions, register, login } = require('./auth');
const { validateWorkspace, DEFAULT_WORKSPACE } = require('./workspace');

const PUBLIC = path.join(__dirname, '..', 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const COOKIE = 'sid';

function createServer({ store = new Store(process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'db.json')), sessions = new Sessions() } = {}) {
  const attempts = new Map(); // ip -> {count, reset}; simple brute-force throttle for login/register
  const throttled = (ip) => {
    const now = Date.now();
    let a = attempts.get(ip);
    if (!a || a.reset < now) { a = { count: 0, reset: now + 60000 }; attempts.set(ip, a); }
    return ++a.count > 20;
  };

  const send = (res, status, body, headers = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', ...headers });
    res.end(JSON.stringify(body));
  };
  const readJson = (req) => new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > 1e6) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString() || '{}')); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
  const tokenOf = (req) => (/(?:^|;\s*)sid=([a-f0-9]+)/.exec(req.headers.cookie || '') || [])[1];
  const cookie = (token, maxAge) => `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}`;

  async function api(req, res, pathname) {
    const ip = req.socket.remoteAddress;
    if (req.method !== 'GET' && !/^application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'JSON required' });
    let body = {};
    if (req.method === 'POST' || req.method === 'PUT') {
      try { body = await readJson(req); } catch { return send(res, 400, { error: 'Invalid JSON' }); }
    }
    if (pathname === '/api/register' && req.method === 'POST') {
      if (throttled(ip)) return send(res, 429, { error: 'Too many attempts' });
      const r = register(store, body.username, body.password);
      if (r.error) return send(res, r.status || 400, { error: r.error });
      store.putWorkspace(r.username, DEFAULT_WORKSPACE());
      return send(res, 201, { username: r.username }, { 'Set-Cookie': cookie(sessions.create(r.username), 604800) });
    }
    if (pathname === '/api/login' && req.method === 'POST') {
      if (throttled(ip)) return send(res, 429, { error: 'Too many attempts' });
      const u = login(store, body.username, body.password);
      if (!u) return send(res, 401, { error: 'Invalid username or password' });
      return send(res, 200, { username: u }, { 'Set-Cookie': cookie(sessions.create(u), 604800) });
    }
    if (pathname === '/api/logout' && req.method === 'POST') {
      sessions.destroy(tokenOf(req));
      return send(res, 200, { ok: true }, { 'Set-Cookie': cookie('', 0) });
    }
    const user = sessions.get(tokenOf(req));
    if (!user) return send(res, 401, { error: 'Not authenticated' });
    if (pathname === '/api/me' && req.method === 'GET') return send(res, 200, { username: user });
    if (pathname === '/api/workspace' && req.method === 'GET') return send(res, 200, store.getWorkspace(user) || DEFAULT_WORKSPACE());
    if (pathname === '/api/workspace' && req.method === 'PUT') {
      const v = validateWorkspace(body);
      if (v.error) return send(res, 400, { error: v.error });
      store.putWorkspace(user, v.value);
      return send(res, 200, v.value);
    }
    return send(res, 404, { error: 'Not found' });
  }

  return http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://x').pathname;
    if (pathname.startsWith('/api/')) return api(req, res, pathname).catch(() => send(res, 500, { error: 'Server error' }));
    if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
    const file = path.join(PUBLIC, pathname === '/' ? 'index.html' : pathname);
    if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, { error: 'Forbidden' });
    fs.readFile(file, (err, data) => {
      if (err) return send(res, 404, { error: 'Not found' });
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
      res.end(data);
    });
  });
}

if (require.main === module) {
  const port = process.env.PORT || 3000;
  createServer().listen(port, () => console.log(`SeShat 3D WorkSpace on http://localhost:${port}`));
}
module.exports = { createServer };
