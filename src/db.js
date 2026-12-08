'use strict';
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const COLLECTIONS = ['conversations', 'messages', 'notes', 'documents', 'quizzes', 'activity', 'prefs', 'projects'];

function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(`CREATE TABLE IF NOT EXISTS users(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    pass_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );`);
  for (const c of COLLECTIONS) {
    db.exec(`CREATE TABLE IF NOT EXISTS c_${c}(
      id TEXT NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      parent_id TEXT,
      data TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY(user_id, id)
    );
    CREATE INDEX IF NOT EXISTS i_${c}_parent ON c_${c}(user_id, parent_id);`);
  }
  const q = {
    addUser: db.prepare('INSERT INTO users(email,name,pass_hash,created_at) VALUES(?,?,?,?)'),
    byEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    byId: db.prepare('SELECT id,email,name,created_at FROM users WHERE id = ?'),
    rename: db.prepare('UPDATE users SET name = ? WHERE id = ?'),
    delUser: db.prepare('DELETE FROM users WHERE id = ?'),
  };
  const need = (c) => {
    if (!COLLECTIONS.includes(c)) throw new Error('Unknown collection');
    return c;
  };
  return {
    COLLECTIONS,
    raw: db,
    close: () => db.close(),
    createUser(email, name, hash) {
      const r = q.addUser.run(email, name, hash, Date.now());
      return Number(r.lastInsertRowid);
    },
    findByEmail: (email) => q.byEmail.get(email),
    getUser: (id) => q.byId.get(id),
    renameUser: (id, name) => q.rename.run(name, id),
    list(uid, c) {
      return db.prepare(`SELECT id,parent_id,data,created_at,updated_at FROM c_${need(c)} WHERE user_id = ? ORDER BY created_at ASC`).all(uid)
        .map((r) => ({ id: r.id, parentId: r.parent_id, createdAt: r.created_at, updatedAt: r.updated_at, data: JSON.parse(r.data) }));
    },
    upsert(uid, c, id, parentId, data) {
      const now = Date.now();
      db.prepare(`INSERT INTO c_${need(c)}(id,user_id,parent_id,data,created_at,updated_at) VALUES(?,?,?,?,?,?)
        ON CONFLICT(user_id,id) DO UPDATE SET data=excluded.data, parent_id=excluded.parent_id, updated_at=excluded.updated_at`)
        .run(id, uid, parentId || null, JSON.stringify(data), now, now);
    },
    remove(uid, c, id) {
      need(c);
      if (c === 'conversations') db.prepare('DELETE FROM c_messages WHERE user_id = ? AND parent_id = ?').run(uid, id);
      return Number(db.prepare(`DELETE FROM c_${c} WHERE user_id = ? AND id = ?`).run(uid, id).changes);
    },
    wipe(uid) {
      for (const c of COLLECTIONS) db.prepare(`DELETE FROM c_${c} WHERE user_id = ?`).run(uid);
    },
    deleteUser: (id) => q.delUser.run(id),
    exportAll(uid) {
      const out = {};
      for (const c of COLLECTIONS) out[c] = this.list(uid, c);
      return out;
    },
  };
}

module.exports = { openDb, COLLECTIONS };
