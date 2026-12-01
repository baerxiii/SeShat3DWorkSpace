'use strict';
const fs = require('fs');
const path = require('path');

// Minimal JSON-file store: { users: {username: {...}}, workspaces: {username: {...}} }
class Store {
  constructor(file) {
    this.file = file;
    this.data = { users: {}, workspaces: {} };
    if (file && fs.existsSync(file)) this.data = JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }
  getUser(name) { return Object.prototype.hasOwnProperty.call(this.data.users, name) ? this.data.users[name] : null; }
  putUser(name, user) { this.data.users[name] = user; this.save(); }
  getWorkspace(name) { return this.data.workspaces[name] || null; }
  putWorkspace(name, ws) { this.data.workspaces[name] = ws; this.save(); }
}
module.exports = { Store };
