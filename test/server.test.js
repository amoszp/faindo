import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

// A stand-in for the accounts service.
const users = new Map();
const tokens = new Map();
const accounts = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const b = body ? JSON.parse(body) : {};
    const reply = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(data === undefined ? '' : JSON.stringify(data)); };
    if (req.headers['x-service-token'] !== 'test-token') return reply(403, { error: 'bad token' });
    const pub = (u) => ({ id: u.id, username: u.username, displayName: u.displayName, isAdmin: false });
    if (req.url === '/v1/signup') {
      if (users.has(b.username)) return reply(409, { error: 'username taken' });
      const u = { id: users.size + 1, username: b.username, password: b.password, displayName: b.displayName || '' };
      users.set(u.username, u);
      const token = randomBytes(16).toString('hex'); tokens.set(token, u.username);
      return reply(201, { token, user: pub(u) });
    }
    if (req.url === '/v1/login') {
      const u = users.get(b.username);
      if (!u || u.password !== b.password) return reply(401, { error: 'wrong' });
      const token = randomBytes(16).toString('hex'); tokens.set(token, u.username);
      return reply(200, { token, user: pub(u) });
    }
    if (req.url === '/v1/verify') {
      const name = tokens.get(b.token);
      return name ? reply(200, { user: pub(users.get(name)) }) : reply(401, { error: 'expired' });
    }
    if (req.url === '/v1/logout') { tokens.delete(b.token); return reply(204); }
    reply(404, {});
  });
});

let base, server, store, dataDir;
before(async () => {
  await new Promise((r) => accounts.listen(0, '127.0.0.1', r));
  process.env.ACCOUNTS_URL = `http://127.0.0.1:${accounts.address().port}`;
  process.env.ACCOUNTS_SERVICE_TOKEN = 'test-token';
  process.env.COOKIE_SECURE = 'false';
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'faindo-test-'));
  const { createServer } = await import('../server/server.js');
  const { Store } = await import('../server/store.js');
  store = new Store(dataDir);
  server = createServer({ store });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); accounts.close(); store.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

async function call(method, p, { body, cookie, header = true, raw, type } = {}) {
  const h = {};
  if (header) h['x-faindo'] = '1';
  if (cookie) h.cookie = cookie;
  let payload;
  if (raw !== undefined) { h['content-type'] = type || 'image/jpeg'; payload = raw; }
  else if (body !== undefined) { h['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(base + p, { method, headers: h, body: payload });
  const buf = Buffer.from(await res.arrayBuffer());
  let data = null;
  try { data = buf.length ? JSON.parse(buf.toString('utf8')) : null; } catch { data = buf; }
  return { status: res.status, data, headers: res.headers, buf };
}
async function signupAs(username) {
  const r = await call('POST', '/api/auth/signup', { body: { username, password: 'clave1', displayName: username } });
  assert.equal(r.status, 200);
  return r.headers.get('set-cookie').split(';')[0];
}

test('health, static page and security headers', async () => {
  const h = await call('GET', '/api/health');
  assert.equal(h.status, 200);
  assert.equal(h.data.service, 'faindo');
  const page = await fetch(base + '/');
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /app\.js\?v=[a-f0-9]{12}/);
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal((await fetch(base + '/../server/server.js')).status, 404);
});

test('data needs a session; writes need the app header', async () => {
  assert.equal((await call('GET', '/api/data')).status, 401);
  const cookie = await signupAs('ana');
  assert.equal((await call('PUT', '/api/items/lugar/casa', { cookie, header: false, body: { name: 'Casa' } })).status, 403);
  const me = await call('GET', '/api/auth/me', { cookie });
  assert.equal(me.data.user.username, 'ana');
});

test('items: put, batch, read back, delete', async () => {
  const cookie = await signupAs('bea');
  assert.equal((await call('PUT', '/api/items/lugar/casa', { cookie, body: { name: 'Casa', parent: null, pos: 0 } })).status, 200);
  const b = await call('POST', '/api/batch', { cookie, body: { ops: [
    { op: 'put', kind: 'lugar', id: 'cuarto', data: { name: 'Mi cuarto', parent: 'casa', pos: 1 } },
    { op: 'put', kind: 'objeto', id: 'o-1', data: { name: 'Mando', place: 'cuarto', tags: ['tv'] } },
    { op: 'put', kind: 'persona', id: 'p-yo', data: { name: 'Yo', me: true } },
  ] } });
  assert.equal(b.data.applied, 3);
  let d = await call('GET', '/api/data', { cookie });
  assert.equal(d.data.items.lugar.length, 2);
  assert.equal(d.data.items.objeto[0].name, 'Mando');
  await call('DELETE', '/api/items/objeto/o-1', { cookie });
  d = await call('GET', '/api/data', { cookie });
  assert.equal(d.data.items.objeto.length, 0);
  // A bad operation rejects the whole batch.
  const bad = await call('POST', '/api/batch', { cookie, body: { ops: [
    { op: 'put', kind: 'lugar', id: 'x', data: { name: 'X' } },
    { op: 'put', kind: 'nope', id: 'y', data: {} },
  ] } });
  assert.equal(bad.status, 400);
  d = await call('GET', '/api/data', { cookie });
  assert.equal(d.data.items.lugar.length, 2);
});

test('each user only sees their own data and photos', async () => {
  const a = await signupAs('carla');
  const b = await signupAs('dani');
  await call('PUT', '/api/items/objeto/o-1', { cookie: a, body: { name: 'Taladro' } });
  const jpg = fs.readFileSync(path.join(FIX, 'photo.jpg'));
  const up = await call('POST', '/api/photos', { cookie: a, raw: jpg });
  assert.equal(up.status, 201);
  assert.match(up.data.id, /^f_[a-f0-9]{24}$/);
  const mine = await call('GET', `/api/photos/${up.data.id}`, { cookie: a });
  assert.equal(mine.status, 200);
  assert.equal(mine.headers.get('content-type'), 'image/jpeg');
  assert.ok(mine.buf.equals(jpg));
  assert.equal((await call('GET', `/api/photos/${up.data.id}`, { cookie: b })).status, 404);
  assert.equal((await call('GET', '/api/data', { cookie: b })).data.items.objeto.length, 0);
});

test('photos: only real JPEGs, and they can be deleted', async () => {
  const cookie = await signupAs('eva');
  assert.equal((await call('POST', '/api/photos', { cookie, raw: Buffer.from('not a picture'), type: 'image/jpeg' })).status, 415);
  assert.equal((await call('POST', '/api/photos', { cookie, raw: Buffer.from([0x89, 0x50, 0x4e, 0x47]), type: 'image/png' })).status, 415);
  const up = await call('POST', '/api/photos', { cookie, raw: fs.readFileSync(path.join(FIX, 'photo.jpg')) });
  assert.equal((await call('DELETE', `/api/photos/${up.data.id}`, { cookie })).status, 204);
  assert.equal((await call('GET', `/api/photos/${up.data.id}`, { cookie })).status, 404);
  assert.equal((await call('GET', '/api/photos/..%2F..%2Fetc', { cookie })).status, 404);
});

test('unused photos are cleaned up only after the grace period', async () => {
  const cookie = await signupAs('fede');
  const jpg = fs.readFileSync(path.join(FIX, 'photo.jpg'));
  const kept = (await call('POST', '/api/photos', { cookie, raw: jpg })).data.id;
  const loose = (await call('POST', '/api/photos', { cookie, raw: jpg })).data.id;
  await call('PUT', '/api/items/objeto/o-1', { cookie, body: { name: 'Bici', photo: kept } });
  // Fresh unused photos survive (a form may still be open, or a delete may be undone).
  await call('GET', '/api/data', { cookie });
  assert.equal((await call('GET', `/api/photos/${loose}`, { cookie })).status, 200);
  const uid = users.get('fede').id;
  assert.equal(store.prunePhotos(uid, -1), 1);
  assert.equal((await call('GET', `/api/photos/${loose}`, { cookie })).status, 404);
  assert.equal((await call('GET', `/api/photos/${kept}`, { cookie })).status, 200);
});

test('import replaces everything, all or nothing', async () => {
  const cookie = await signupAs('gema');
  await call('PUT', '/api/items/lugar/viejo', { cookie, body: { name: 'Viejo' } });
  const ok = await call('POST', '/api/import', { cookie, body: { items: {
    lugar: [{ id: 'casa', name: 'Casa' }], objeto: [{ id: 'o-9', name: 'Llaves', place: 'casa' }],
  } } });
  assert.equal(ok.data.imported, 2);
  let d = await call('GET', '/api/data', { cookie });
  assert.deepEqual(d.data.items.lugar.map((l) => l.id), ['casa']);
  const bad = await call('POST', '/api/import', { cookie, body: { items: { lugar: [{ id: 'bad id!', name: 'X' }] } } });
  assert.equal(bad.status, 400);
  d = await call('GET', '/api/data', { cookie });
  assert.deepEqual(d.data.items.lugar.map((l) => l.id), ['casa']);
});

test('logout ends the session', async () => {
  const cookie = await signupAs('hugo');
  assert.equal((await call('POST', '/api/auth/logout', { cookie })).status, 204);
  assert.equal((await call('GET', '/api/data', { cookie })).status, 401);
});
