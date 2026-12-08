// FAINDO server: the static app, sign-in through the accounts service,
// per-user places / objects / people / place types / settings, and photos.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  AccountsUnavailable, clientInfo, login, signup, logout, readToken, forgetToken,
  sessionCookie, clearedCookie, currentUser,
} from './auth.js';
import { Store, KINDS, MAX_BATCH, PHOTO_RE } from './store.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(HERE, '..', 'public');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(HERE, '..', 'data'));

const MAX_JSON = 64 * 1024;
const MAX_BATCH_BYTES = 1024 * 1024;
const MAX_IMPORT_BYTES = 8 * 1024 * 1024;
const MAX_PHOTO = 4 * 1024 * 1024;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

// Inline styles are allowed (the drawn furniture sets sizes per element); scripts are not.
const SECURITY_HEADERS = {
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

function send(res, status, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body);
  const payload = isBuf ? body : typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Cache-Control': 'no-store',
    ...(isBuf || typeof body === 'string' ? {} : { 'Content-Type': 'application/json; charset=utf-8' }),
    ...headers,
  });
  res.end(payload);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(Object.assign(new Error('too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req, limit = MAX_JSON) {
  const buf = await readBody(req, limit);
  try {
    return buf.length ? JSON.parse(buf.toString('utf8')) : {};
  } catch {
    throw Object.assign(new Error('invalid JSON'), { status: 400 });
  }
}

// ---------- static files, fingerprinted so a deploy never mixes old and new ----------
const VERSIONED = ['/app.js', '/style.css', '/theme.js'];
function fingerprint(p) {
  const f = path.join(PUBLIC_DIR, p);
  return fs.existsSync(f) ? createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 12) : null;
}
function withVersions(text) {
  return text.replace(/(["'])(\.?\/[\w.-]+\.(?:js|css))\1/g, (m, q, p) => {
    const clean = p.replace(/^\./, '');
    const v = VERSIONED.includes(clean) ? fingerprint(clean) : null;
    return v ? `${q}${p}?v=${v}${q}` : m;
  });
}

function serveStatic(req, res) {
  const url = new URL(req.url, 'http://x');
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { return send(res, 400, 'bad request', { 'Content-Type': 'text/plain' }); }
  if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    return send(res, 404, 'not found', { 'Content-Type': 'text/plain' });
  }
  const ext = path.extname(file);
  let body = fs.readFileSync(file);
  if (ext === '.html') body = Buffer.from(withVersions(body.toString('utf8')));
  const longCache = url.searchParams.has('v') && VERSIONED.includes(rel);
  send(res, 200, req.method === 'HEAD' ? '' : body, {
    'Content-Type': TYPES[ext] || 'application/octet-stream',
    'Cache-Control': longCache ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
}

// ---------- API ----------
function mustBeApp(req) {
  // Cross-site forms cannot set custom headers: every write needs this one.
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers['x-faindo'] !== '1') {
    throw Object.assign(new Error('missing app header'), { status: 403 });
  }
}

const isJpeg = (buf) => buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;

export function createServer({ store }) {
  async function api(req, res, url) {
    const { pathname } = url;
    mustBeApp(req);
    if (pathname === '/api/health' && req.method === 'GET') return send(res, 200, { ok: true, service: 'faindo' });

    if ((pathname === '/api/auth/login' || pathname === '/api/auth/signup') && req.method === 'POST') {
      const { username, password, displayName } = await readJson(req);
      if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
        return send(res, 400, { error: 'missing' });
      }
      if (username.length > 64 || password.length > 256) return send(res, 401, { error: 'wrong' });
      const isSignup = pathname.endsWith('signup');
      const { status, data } = isSignup
        ? await signup(username.trim(), password, typeof displayName === 'string' ? displayName.slice(0, 80) : '', clientInfo(req))
        : await login(username.trim(), password, clientInfo(req));
      if (status === 200 || status === 201) {
        return send(res, 200, { user: { username: data.user.username, displayName: data.user.displayName } }, { 'Set-Cookie': sessionCookie(data.token) });
      }
      if (status === 429) return send(res, 429, { error: 'too many' });
      if (status === 409) return send(res, 409, { error: 'taken' });
      if (isSignup && status === 400) return send(res, 400, { error: 'invalid', message: data?.message || '' });
      return send(res, 401, { error: 'wrong' });
    }

    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      const token = readToken(req);
      if (token) {
        forgetToken(token);
        await logout(token).catch(() => {});
      }
      return send(res, 204, '', { 'Set-Cookie': clearedCookie() });
    }

    // Everything below needs a signed-in user; each user only reaches their own data.
    const user = await currentUser(req);
    if (!user && pathname === '/api/auth/me' && req.method === 'GET') return send(res, 200, { user: null });
    if (!user) return send(res, 401, { error: 'login required' });
    const uid = user.id ?? user.username;

    if (pathname === '/api/auth/me' && req.method === 'GET') {
      return send(res, 200, { user: { username: user.username, displayName: user.displayName } });
    }

    if (pathname === '/api/data' && req.method === 'GET') {
      store.prunePhotos(uid);
      return send(res, 200, { items: store.allItems(uid) });
    }

    if (pathname === '/api/batch' && req.method === 'POST') {
      const { ops } = await readJson(req, MAX_BATCH_BYTES);
      if (!Array.isArray(ops) || !ops.length || ops.length > MAX_BATCH) return send(res, 400, { error: 'ops required' });
      return send(res, 200, { applied: store.batch(uid, ops) });
    }

    if (pathname === '/api/import' && req.method === 'POST') {
      const { items } = await readJson(req, MAX_IMPORT_BYTES);
      return send(res, 200, { imported: store.replaceAll(uid, items) });
    }

    if (pathname === '/api/photos' && req.method === 'POST') {
      if (!String(req.headers['content-type'] || '').startsWith('image/jpeg')) return send(res, 415, { error: 'jpeg only' });
      const buf = await readBody(req, MAX_PHOTO);
      if (!isJpeg(buf)) return send(res, 415, { error: 'jpeg only' });
      return send(res, 201, { id: store.addPhoto(uid, buf) });
    }

    const pm = pathname.match(/^\/api\/photos\/([A-Za-z0-9_]{1,40})$/);
    if (pm) {
      const id = pm[1];
      if (!PHOTO_RE.test(id)) return send(res, 404, { error: 'not found' });
      if (req.method === 'GET' || req.method === 'HEAD') {
        if (!store.hasPhoto(uid, id)) return send(res, 404, { error: 'not found' });
        const buf = fs.readFileSync(store.photoPath(uid, id));
        return send(res, 200, req.method === 'HEAD' ? '' : buf, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable' });
      }
      if (req.method === 'DELETE') { store.deletePhoto(uid, id); return send(res, 204, ''); }
      return send(res, 405, { error: 'method not allowed' });
    }

    const m = pathname.match(/^\/api\/items\/([a-z]+)\/([A-Za-z0-9_-]{1,64})$/);
    if (m) {
      const [, kind, id] = m;
      if (!Store.validKind(kind)) return send(res, 404, { error: 'unknown kind' });
      if (req.method === 'PUT') {
        const data = await readJson(req);
        if (!data || typeof data !== 'object' || Array.isArray(data)) return send(res, 400, { error: 'object required' });
        return send(res, 200, { item: store.putItem(uid, kind, id, data) });
      }
      if (req.method === 'DELETE') { store.deleteItem(uid, kind, id); return send(res, 204, ''); }
      return send(res, 405, { error: 'method not allowed' });
    }

    return send(res, 404, { error: 'unknown API route' });
  }

  return http.createServer(async (req, res) => {
    let url;
    try { url = new URL(req.url, 'http://x'); } catch { return send(res, 400, { error: 'bad url' }); }
    try {
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method not allowed' });
      return serveStatic(req, res);
    } catch (err) {
      if (res.headersSent) { res.destroy(); return; }
      if (err instanceof AccountsUnavailable) {
        console.error('[faindo] accounts unavailable:', err.message);
        return send(res, 503, { error: 'accounts service unavailable' });
      }
      if (err?.status) return send(res, err.status, { error: err.message });
      console.error('[faindo] error:', err);
      return send(res, 500, { error: 'internal error' });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const store = new Store(DATA_DIR);
  createServer({ store }).listen(PORT, HOST, () => console.log(`[faindo] listening on ${HOST}:${PORT}`));
}

export { KINDS };
