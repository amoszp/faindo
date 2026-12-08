// Per-user storage. Every record (a place, an object, a person, a place type,
// a setting) is one JSON item in SQLite. Photos are JPEG files on disk,
// listed in their own table so each user only ever reaches their own.

import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

export const KINDS = ['lugar', 'objeto', 'persona', 'tipo', 'ajuste'];
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
export const PHOTO_RE = /^f_[a-f0-9]{24}$/;
export const MAX_BATCH = 500;
export const MAX_IMPORT_ITEMS = 20_000;

const bad = (msg) => Object.assign(new Error(msg), { status: 400 });
const safeUser = (userId) => String(userId).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64) || '_';

export class Store {
  constructor(dataDir) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.photoDir = path.join(dataDir, 'photos');
    fs.mkdirSync(this.photoDir, { recursive: true });
    this.db = new DatabaseSync(path.join(dataDir, 'faindo.db'));
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS items (
        user_id TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL,
        data TEXT NOT NULL, updated_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, kind, id)
      );
      CREATE TABLE IF NOT EXISTS photos (
        user_id TEXT NOT NULL, id TEXT NOT NULL, size INTEGER NOT NULL, created_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, id)
      );
    `);
  }

  close() { this.db.close(); }

  static validKind(kind) { return KINDS.includes(kind); }
  static validId(id) { return typeof id === 'string' && ID_RE.test(id); }

  allItems(userId) {
    const out = Object.fromEntries(KINDS.map((k) => [k, []]));
    for (const row of this.db.prepare('SELECT kind, data FROM items WHERE user_id = ?').all(String(userId))) {
      if (out[row.kind]) out[row.kind].push(JSON.parse(row.data));
    }
    return out;
  }

  putItem(userId, kind, id, data) {
    const doc = { ...data, id };
    this.db.prepare(`INSERT INTO items (user_id, kind, id, data, updated_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id, kind, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`)
      .run(String(userId), kind, id, JSON.stringify(doc), Date.now());
    return doc;
  }

  deleteItem(userId, kind, id) {
    return this.db.prepare('DELETE FROM items WHERE user_id = ? AND kind = ? AND id = ?').run(String(userId), kind, id).changes > 0;
  }

  static checkOps(ops) {
    if (!Array.isArray(ops) || ops.length > MAX_BATCH) throw bad('bad batch');
    for (const op of ops) {
      const ok = op && Store.validKind(op.kind) && Store.validId(op.id)
        && ((op.op === 'put' && op.data && typeof op.data === 'object' && !Array.isArray(op.data)) || op.op === 'del');
      if (!ok) throw bad('bad operation');
    }
  }

  tx(fn) {
    this.db.exec('BEGIN');
    try {
      const r = fn();
      this.db.exec('COMMIT');
      return r;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  /** Applies many puts and deletes at once, all or nothing. */
  batch(userId, ops) {
    Store.checkOps(ops);
    this.tx(() => {
      for (const op of ops) {
        if (op.op === 'put') this.putItem(userId, op.kind, op.id, op.data);
        else this.deleteItem(userId, op.kind, op.id);
      }
    });
    return ops.length;
  }

  /** Replaces every item of the user with the given ones (a restored backup), all or nothing. */
  replaceAll(userId, items) {
    if (!items || typeof items !== 'object' || Array.isArray(items)) throw bad('items required');
    const rows = [];
    for (const [kind, list] of Object.entries(items)) {
      if (!Store.validKind(kind)) throw bad('unknown kind');
      if (!Array.isArray(list)) throw bad('list required');
      for (const it of list) {
        if (!it || typeof it !== 'object' || Array.isArray(it) || !Store.validId(String(it.id ?? ''))) throw bad('bad item');
        rows.push([kind, String(it.id), it]);
      }
    }
    if (rows.length > MAX_IMPORT_ITEMS) throw bad('too many items');
    this.tx(() => {
      this.db.prepare('DELETE FROM items WHERE user_id = ?').run(String(userId));
      for (const [kind, id, it] of rows) this.putItem(userId, kind, id, it);
    });
    return rows.length;
  }

  /**
   * Deletes photos no item points to any more. A grace period keeps photos that
   * were just uploaded (form not saved yet) or just removed (the change can still be undone).
   */
  prunePhotos(userId, graceMs = 86_400_000) {
    const uid = String(userId);
    const used = new Set();
    for (const r of this.db.prepare('SELECT data FROM items WHERE user_id = ?').all(uid)) {
      for (const m of r.data.matchAll(/f_[a-f0-9]{24}/g)) used.add(m[0]);
    }
    let removed = 0;
    const cutoff = Date.now() - graceMs;
    for (const r of this.db.prepare('SELECT id FROM photos WHERE user_id = ? AND created_at < ?').all(uid, cutoff)) {
      if (!used.has(r.id) && this.deletePhoto(uid, r.id)) removed++;
    }
    return removed;
  }

  // ---------- photos ----------
  photoPath(userId, id) { return path.join(this.photoDir, safeUser(userId), `${id}.jpg`); }

  addPhoto(userId, buf) {
    const id = `f_${randomBytes(12).toString('hex')}`;
    const file = this.photoPath(userId, id);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, buf);
    this.db.prepare('INSERT INTO photos (user_id, id, size, created_at) VALUES (?, ?, ?, ?)').run(String(userId), id, buf.length, Date.now());
    return id;
  }

  hasPhoto(userId, id) {
    return PHOTO_RE.test(String(id)) && !!this.db.prepare('SELECT 1 AS x FROM photos WHERE user_id = ? AND id = ?').get(String(userId), id);
  }

  deletePhoto(userId, id) {
    if (!PHOTO_RE.test(String(id))) return false;
    const gone = this.db.prepare('DELETE FROM photos WHERE user_id = ? AND id = ?').run(String(userId), id).changes > 0;
    try { fs.unlinkSync(this.photoPath(userId, id)); } catch { /* already gone */ }
    return gone;
  }
}
