'use strict';
const crypto = require('crypto');

const USERNAME_RE = /^[A-Za-z0-9_.-]{3,32}$/;

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}
function verifyPassword(password, { salt, hash }) {
  const a = Buffer.from(hashPassword(password, salt).hash, 'hex');
  return crypto.timingSafeEqual(a, Buffer.from(hash, 'hex'));
}

class Sessions {
  constructor(ttlMs = 7 * 24 * 3600 * 1000) { this.ttl = ttlMs; this.map = new Map(); }
  create(username) {
    const token = crypto.randomBytes(32).toString('hex');
    this.map.set(token, { username, expires: Date.now() + this.ttl });
    return token;
  }
  get(token) {
    const s = token && this.map.get(token);
    if (!s) return null;
    if (s.expires < Date.now()) { this.map.delete(token); return null; }
    return s.username;
  }
  destroy(token) { this.map.delete(token); }
}

function register(store, username, password) {
  if (typeof username !== 'string' || !USERNAME_RE.test(username)) return { error: 'Username must be 3-32 chars: letters, digits, _ . -' };
  if (typeof password !== 'string' || password.length < 8 || password.length > 200) return { error: 'Password must be 8-200 characters' };
  const key = username.toLowerCase();
  if (store.getUser(key)) return { error: 'Username already taken', status: 409 };
  store.putUser(key, { username, ...hashPassword(password) });
  return { username: key };
}
function login(store, username, password) {
  const u = typeof username === 'string' && typeof password === 'string' ? store.getUser(username.toLowerCase()) : null;
  if (!u || !verifyPassword(password, u)) return null;
  return username.toLowerCase();
}
module.exports = { Sessions, register, login, hashPassword, verifyPassword };
