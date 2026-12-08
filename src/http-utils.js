'use strict';
const crypto = require('crypto');

class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code || 'error';
    this.expose = true;
  }
}

function send(res, status, body, headers = {}) {
  if (res.headersSent) return;
  const payload = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(payload);
}
const json = (res, status, obj, headers) => send(res, status, obj, headers);

function sendError(res, e) {
  if (e instanceof HttpError) return json(res, e.status, { ok: false, error: { code: e.code, message: e.message } });
  if (e && e.name === 'URIError') return json(res, 400, { ok: false, error: { code: 'bad_request', message: 'Malformed URL.' } });
  console.error('[loki] internal error:', e && e.message); // never expose stack/secrets to clients
  return json(res, 500, { ok: false, error: { code: 'internal', message: 'Something went wrong on the server.' } });
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'] || 0);
    if (declared > limit) { req.resume(); return reject(new HttpError(413, 'Request body is too large.', 'too_large')); }
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new HttpError(413, 'Request body is too large.', 'too_large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', () => reject(new HttpError(400, 'Could not read request body.', 'bad_request')));
  });
}

function parseJSONBody(buf, req) {
  const ct = String(req.headers['content-type'] || '');
  if (!/application\/json/i.test(ct)) throw new HttpError(415, 'Content-Type must be application/json.', 'unsupported_media');
  if (!buf.length) throw new HttpError(400, 'Request body is empty.', 'bad_request');
  try {
    const v = JSON.parse(buf.toString('utf8'));
    if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new Error('shape');
    return v;
  } catch { throw new HttpError(400, 'Request body must be a valid JSON object.', 'bad_request'); }
}

function createLimiter() {
  const hits = new Map();
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  }, 30000);
  timer.unref();
  return {
    check(key, limit, windowMs) {
      const now = Date.now();
      let h = hits.get(key);
      if (!h || h.reset < now) { h = { count: 0, reset: now + windowMs }; hits.set(key, h); }
      h.count++;
      return { ok: h.count <= limit, retryAfter: Math.max(1, Math.ceil((h.reset - now) / 1000)) };
    },
    stop: () => clearInterval(timer),
  };
}

function clientIp(req, cfg) {
  if (cfg.trustProxy) {
    const xf = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (xf) return xf;
  }
  return req.socket.remoteAddress || 'unknown';
}

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function cookie(name, value, { maxAge, secure }) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

function securityHeaders(res, cfg) {
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('X-Powered-By', '');
  res.removeHeader('X-Powered-By');
  if (cfg.production) res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
}

/** CORS allow-list + simple CSRF origin check. Returns false if the request was answered. */
function corsAndCsrf(req, res, cfg) {
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin) {
    let sameOrigin = false;
    try { sameOrigin = new URL(origin).host === host; } catch { /* ignore */ }
    const allowed = sameOrigin || cfg.corsOrigins.includes(origin);
    if (allowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'content-type,x-filename');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    } else if (req.method !== 'GET' && req.method !== 'HEAD') {
      json(res, 403, { ok: false, error: { code: 'forbidden_origin', message: 'Origin not allowed.' } });
      return false;
    }
  }
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return false; }
  return true;
}

const sign = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('base64url');

module.exports = { HttpError, send, json, sendError, readBody, parseJSONBody, createLimiter, clientIp, parseCookies, cookie, securityHeaders, corsAndCsrf, sign };
