'use strict';
// LOKI_BOT server — zero runtime dependencies (Node >= 22.13). <LB/> LOKESH B
const http = require('http');
const fs = require('fs');
const path = require('path');
const { getConfig } = require('./src/config');
const { openDb } = require('./src/db');
const { createAIService } = require('./src/services/ai/provider');
const { createRouter } = require('./src/routes');
const H = require('./src/http-utils');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json',
};

function serveStatic(req, res, pathname, PUB) {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new H.HttpError(405, 'Method not allowed.', 'method_not_allowed');
  let rel = decodeURIComponent(pathname);
  if (rel === '/') rel = '/index.html';
  if (rel === '/app') rel = '/app.html';
  const file = path.normalize(path.join(PUB, rel));
  if (file !== PUB && !file.startsWith(PUB + path.sep)) throw new H.HttpError(403, 'Forbidden.', 'forbidden');
  let st;
  try { st = fs.statSync(file); } catch { st = null; }
  if (!st || !st.isFile()) throw new H.HttpError(404, 'Not found.', 'not_found');
  const ext = path.extname(file).toLowerCase();
  const type = MIME[ext];
  if (!type) throw new H.HttpError(404, 'Not found.', 'not_found');
  res.writeHead(200, { 'content-type': type, 'content-length': st.size, 'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=300' });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

function createApp(overrides = {}) {
  const cfg = { ...getConfig(), ...overrides };
  const db = openDb(cfg.dbPath);
  const ai = createAIService(cfg);
  const limiter = H.createLimiter();
  const api = createRouter({ cfg, db, ai, limiter });
  const PUB = path.join(cfg.root, 'public');
  const server = http.createServer(async (req, res) => {
    const t0 = Date.now();
    H.securityHeaders(res, cfg);
    if (cfg.log) res.on('finish', () => console.log(`${req.method} ${String(req.url).split('?')[0]} ${res.statusCode} ${Date.now() - t0}ms`));
    try {
      const url = new URL(req.url, 'http://localhost');
      if (!H.corsAndCsrf(req, res, cfg)) return;
      if (url.pathname.startsWith('/api/')) await api(req, res, url);
      else serveStatic(req, res, url.pathname, PUB);
    } catch (e) { H.sendError(res, e); }
  });
  server.requestTimeout = 120000;
  server.on('close', () => { limiter.stop(); try { db.close(); } catch { /* already closed */ } });
  return { server, cfg, db, ai };
}

if (require.main === module) {
  const { server, cfg, ai } = createApp();
  server.listen(cfg.port, () => {
    const i = ai.info();
    console.log(`\n  <LB/> LOKI_BOT by LOKESH B — http://localhost:${cfg.port}`);
    console.log(`  AI mode: ${i.mode.toUpperCase()}${i.mode === 'live' ? ` (${i.provider} · ${i.model})` : ' (no AI_API_KEY configured — clearly-labelled demo engine)'}`);
    console.log(`  Database: ${cfg.dbPath}\n`);
  });
  const stop = () => server.close(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

module.exports = { createApp };
