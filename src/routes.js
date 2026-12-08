'use strict';
const zlib = require('zlib');
const H = require('./http-utils');
const A = require('./auth');
const { AIError } = require('./services/ai/http');
const Extract = require('../public/js/extract-core.js');
const Core = require('../public/js/core.js');

const { HttpError } = H;
const bad = (m) => new HttpError(400, m, 'validation');
const str = (v, name, { min = 0, max = 4000, req = true } = {}) => {
  if (v === undefined || v === null || v === '') { if (req) throw bad(`${name} is required.`); return ''; }
  if (typeof v !== 'string') throw bad(`${name} must be text.`);
  const t = v.trim();
  if (req && t.length < Math.max(min, 1)) throw bad(`${name} cannot be empty.`);
  if (t.length < min) throw bad(`${name} must be at least ${min} characters.`);
  if (t.length > max) throw bad(`${name} is too long (max ${max} characters).`);
  return t;
};
const oneOf = (v, list, name, dflt) => { if (v === undefined || v === '') return dflt; if (!list.includes(v)) throw bad(`${name} must be one of: ${list.join(', ')}.`); return v; };
const flags = (b) => ({ seed: Number.isFinite(+b.seed) ? Math.abs(+b.seed) % 1000 : 0 });

const VALIDATORS = {
  chat(b) {
    if (!Array.isArray(b.messages) || !b.messages.length) throw bad('messages must be a non-empty array.');
    if (b.messages.length > 40) throw bad('Too many messages in one request (max 40).');
    let total = 0;
    const messages = b.messages.map((m) => {
      if (!m || !['user', 'assistant'].includes(m.role) || typeof m.content !== 'string') throw bad('Each message needs a role (user/assistant) and text content.');
      total += m.content.length;
      return { role: m.role, content: m.content.slice(0, 8000) };
    });
    if (total > 60000) throw bad('Conversation is too long. Start a new conversation.');
    const last = messages[messages.length - 1];
    if (last.role !== 'user' || !last.content.trim()) throw bad('The last message must be a non-empty user message.');
    const out = { messages, ...flags(b) };
    if (b.transform !== undefined) out.transform = oneOf(b.transform, ['simpler', 'detail', 'examples', 'steps', 'summary', 'table', 'bullets'], 'transform');
    if (b.context) {
      if (typeof b.context !== 'object' || !Array.isArray(b.context.excerpts)) throw bad('context.excerpts must be an array.');
      out.context = { docName: String(b.context.docName || 'document').slice(0, 120), excerpts: b.context.excerpts.slice(0, 8).map((e) => String(e).slice(0, 3000)) };
    }
    return out;
  },
  study(b) {
    return { question: str(b.question, 'question', { max: 4000 }), mode: oneOf(b.mode, ['beginner', 'intermediate', 'advanced', 'exam'], 'mode', 'intermediate'), action: oneOf(b.action, ['explain', 'simplify', 'examples', 'notes', 'revision', 'code', 'exam_answer'], 'action', 'explain'), ...flags(b) };
  },
  summarize(b) {
    const text = str(b.text, 'text', { min: 50, max: 1500000 });
    return { text, docName: str(b.docName, 'docName', { req: false, max: 120 }) || 'document' };
  },
  quiz(b) {
    const topic = str(b.topic, 'topic', { req: false, max: 200 });
    const material = str(b.material, 'material', { req: false, max: 60000 });
    if (!topic && !material) throw bad('Provide a topic or study material.');
    const count = b.count === undefined ? 5 : Number(b.count);
    if (!Number.isInteger(count) || count < 1 || count > 20) throw bad('count must be a whole number from 1 to 20.');
    return { topic, material, count, difficulty: oneOf(b.difficulty, ['easy', 'medium', 'hard'], 'difficulty', 'medium'), type: oneOf(b.type, ['mcq', 'tf', 'short', 'mixed'], 'type', 'mcq'), ...flags(b) };
  },
  career(b) {
    const task = oneOf(b.task, ['resume_feedback', 'resume_improve', 'skills', 'skill_gap', 'interview_questions', 'interview_eval', 'roadmap', 'projects'], 'task');
    if (!task) throw bad('task is required.');
    const o = { task, role: str(b.role, 'role', { req: false, max: 120 }), experience: str(b.experience, 'experience', { req: false, max: 500 }), interests: str(b.interests, 'interests', { req: false, max: 500 }), skills: str(b.skills, 'skills', { req: false, max: 1000 }), resumeText: str(b.resumeText, 'resumeText', { req: false, max: 20000 }), question: str(b.question, 'question', { req: false, max: 500 }), answer: str(b.answer, 'answer', { req: false, max: 4000 }) };
    if (['resume_feedback', 'resume_improve'].includes(task) && !o.resumeText) throw bad('Paste your resume text first.');
    if (task === 'interview_eval' && !o.answer) throw bad('Write an answer first.');
    return o;
  },
  content(b) {
    return { type: oneOf(b.type, ['email', 'linkedin', 'project', 'blog', 'notes', 'presentation', 'caption', 'techdoc'], 'type') || (() => { throw bad('type is required.'); })(), topic: str(b.topic, 'topic', { max: 1000 }), details: str(b.details, 'details', { req: false, max: 3000 }), tone: oneOf(b.tone, ['professional', 'friendly', 'creative', 'academic', 'concise'], 'tone', 'professional'), ...flags(b) };
  },
};

const IMG_MIME = { 'image/jpeg': [0xff, 0xd8], 'image/png': [0x89, 0x50], 'image/webp': [0x52, 0x49], 'image/gif': [0x47, 0x49] };
function validateAgent(b) {
  if (!Array.isArray(b.messages) || !b.messages.length) throw bad('messages must be a non-empty array.');
  if (b.messages.length > 40) throw bad('Too many messages in one request (max 40).');
  let total = 0;
  const messages = b.messages.map((m, idx) => {
    if (!m || !['user', 'assistant'].includes(m.role) || typeof m.content !== 'string') throw bad('Each message needs a role (user/assistant) and text content.');
    const o = { role: m.role, content: m.content.slice(0, 12000) };
    total += o.content.length;
    if (m.role === 'user' && Array.isArray(m.files)) {
      o.files = m.files.slice(0, 3).map((f) => { if (!f || typeof f.name !== 'string' || typeof f.text !== 'string') throw bad('Invalid file attachment.'); const t = f.text.slice(0, 30000); total += t.length; return { name: f.name.replace(/[\r\n]/g, ' ').slice(0, 120), text: t }; });
    }
    if (m.role === 'user' && idx === b.messages.length - 1 && Array.isArray(m.images) && m.images.length) {
      if (m.images.length > 4) throw bad('You can attach up to 4 images.');
      o.images = m.images.map((im) => {
        if (!im || !IMG_MIME[im.mime] || typeof im.data !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(im.data) || im.data.length > 3500000) throw bad('Unsupported or oversized image (JPEG, PNG, WebP or GIF up to ~2.5 MB).');
        const head = Buffer.from(im.data.slice(0, 24), 'base64');
        if (head[0] !== IMG_MIME[im.mime][0] || head[1] !== IMG_MIME[im.mime][1]) throw bad('The image content does not match its type.');
        return { mime: im.mime, data: im.data };
      });
    }
    return o;
  });
  if (total > 200000) throw bad('Conversation is too long. Start a new conversation.');
  const last = messages[messages.length - 1];
  if (last.role !== 'user' || (!last.content.trim() && !(last.files && last.files.length) && !(last.images && last.images.length))) throw bad('The last message must be a non-empty user message.');
  if (!last.content.trim()) last.content = last.images && last.images.length ? 'Describe and analyse the attached image(s).' : 'Please read the attached file(s) and summarise them.';
  const o = b.options && typeof b.options === 'object' ? b.options : {};
  const out = {
    messages,
    options: { tools: o.tools !== false, search: oneOf(o.search, ['auto', 'always', 'off'], 'options.search', 'auto'), code: o.code === true, memory: o.memory !== false },
    memory: Array.isArray(b.memory) ? b.memory.filter((x) => typeof x === 'string').slice(0, 50).map((x) => x.trim().slice(0, 300)).filter(Boolean) : [],
    userName: typeof b.userName === 'string' ? b.userName.replace(/[\r\n]/g, ' ').trim().slice(0, 60) : '',
    tz: 'UTC',
  };
  if (typeof b.tz === 'string') { try { new Intl.DateTimeFormat('en', { timeZone: b.tz }); out.tz = b.tz; } catch { /* keep UTC */ } }
  if (b.project && typeof b.project === 'object') out.project = { name: String(b.project.name || 'Project').slice(0, 80), instructions: String(b.project.instructions || '').slice(0, 4000) };
  if (b.context) {
    if (typeof b.context !== 'object' || !Array.isArray(b.context.excerpts)) throw bad('context.excerpts must be an array.');
    out.context = { docName: String(b.context.docName || 'document').slice(0, 120), excerpts: b.context.excerpts.slice(0, 8).map((e) => String(e).slice(0, 3000)) };
  }
  return out;
}

const AI_STATUS = { auth: 502, rate_limit: 429, timeout: 504, upstream: 502, bad_request: 502, network: 502, invalid_output: 502, empty: 502, aborted: 499 };

function createRouter({ cfg, db, ai, limiter }) {
  const routes = [];
  const add = (method, path, cls, handler, opt = {}) => routes.push({ method, re: new RegExp('^' + path + '$'), cls, handler, opt });
  const ok = (res, body, status = 200, headers) => H.json(res, status, { ok: true, ...body }, headers);
  const userOf = (req) => A.userFromRequest(req, cfg, db);
  const needUser = (req) => { const u = userOf(req); if (!u) throw new HttpError(401, 'Please log in to use account storage.', 'unauthorized'); return u; };
  const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email });
  const body = async (req, limit) => H.parseJSONBody(await H.readBody(req, limit || cfg.maxBodyBytes), req);
  const setSession = (res, uid) => res.setHeader('Set-Cookie', H.cookie(A.COOKIE, A.makeToken(cfg.sessionSecret, uid), { maxAge: A.MAX_AGE, secure: cfg.secureCookies }));

  /* ---- health & config ---- */
  add('GET', '/api/health', 'api', (req, res) => {
    const i = ai.info();
    ok(res, { status: 'ok', uptime: Math.round(process.uptime()), time: new Date().toISOString(), ai: i, accounts: true, capabilities: ai.capabilities(), limits: { maxUploadBytes: cfg.maxUploadBytes, maxBodyBytes: cfg.maxBodyBytes }, version: '2.0.0' });
  });

  /* ---- Agent endpoint: streaming chat with tools, web search, vision, memory ---- */
  add('POST', '/api/ai/agent', 'ai', async (req, res) => {
    const raw = await body(req, cfg.maxAgentBodyBytes);
    const payload = validateAgent(raw);
    if (!ai.live) throw new HttpError(503, 'Agent features (web search, tools, image understanding) need a live AI provider. Add AI_PROVIDER, AI_MODEL and AI_API_KEY on the server, or use the demo chat.', 'agent_unavailable');
    const hasImages = payload.messages.some((m) => m.images && m.images.length);
    if (hasImages && !cfg.ai.vision) throw new HttpError(422, 'The configured model is not set up for images. Use a vision-capable model and set AI_VISION=true.', 'vision_unsupported');
    const ctrl = new AbortController();
    res.on('close', () => { if (!res.writableEnded) ctrl.abort(); });
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
    const send = (o) => { if (!res.writableEnded) res.write('data: ' + JSON.stringify(o) + '\n\n'); };
    try {
      const r = await ai.agent(payload, { emit: send, signal: ctrl.signal });
      const parsed = Core.splitFollowups(r.text);
      if (!parsed.text) throw new AIError('empty');
      send({ done: true, text: parsed.text, followups: parsed.followups, sources: r.sources, steps: r.steps, ...ai.info() });
      res.end();
    } catch (e) {
      const code = e instanceof AIError ? e.code : e && e.code ? e.code : 'internal';
      if (cfg.log && e instanceof AIError) console.warn(`[loki] agent failed: ${e.code}${e.upstreamStatus ? ' (upstream ' + e.upstreamStatus + ')' : ''}`);
      send({ error: { code, message: e instanceof AIError ? e.message : 'Generation failed.' } });
      res.end();
    }
  });

  /* ---- AI endpoints ---- */
  for (const kind of Object.keys(VALIDATORS)) {
    add('POST', '/api/ai/' + kind, 'ai', async (req, res) => {
      const raw = await body(req, kind === 'summarize' ? cfg.maxSummarizeBytes : cfg.maxBodyBytes);
      const payload = VALIDATORS[kind](raw);
      const forceDemo = raw.demo === true;
      const ctrl = new AbortController();
      res.on('close', () => { if (!res.writableEnded) ctrl.abort(); });
      const wantStream = raw.stream === true && (kind === 'chat' || kind === 'study');
      try {
        if (wantStream) {
          res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
          const send = (o) => { if (!res.writableEnded) res.write('data: ' + JSON.stringify(o) + '\n\n'); };
          let streamed = false;
          const result = await ai.run(kind, payload, { signal: ctrl.signal, forceDemo, onToken: (t) => { streamed = true; send({ t }); } });
          if (!streamed) { // demo / non-streaming result: pace it out so the UI streams consistently
            const words = result.text.split(/(\s+)/);
            for (let i = 0; i < words.length; i += 3) { if (ctrl.signal.aborted) break; send({ t: words.slice(i, i + 3).join('') }); await new Promise((r) => setTimeout(r, 12)); }
          }
          send({ done: true, text: result.text, followups: result.followups || [], mode: result.mode, provider: result.provider, model: result.model });
          return res.end();
        }
        const result = await ai.run(kind, payload, { signal: ctrl.signal, forceDemo });
        ok(res, result);
      } catch (e) {
        if (res.headersSent) { // already streaming → report in-band
          const code = e instanceof AIError ? e.code : e && e.code ? e.code : 'internal';
          if (!res.writableEnded) { res.write('data: ' + JSON.stringify({ error: { code, message: e instanceof AIError || e instanceof HttpError ? e.message : 'Generation failed.' } }) + '\n\n'); res.end(); }
          return;
        }
        if (e instanceof AIError) {
          if (cfg.log) console.warn(`[loki] AI ${kind} failed: ${e.code}${e.upstreamStatus ? ' (upstream ' + e.upstreamStatus + ')' : ''}`);
          const headers = e.code === 'rate_limit' ? { 'retry-after': '30' } : {};
          return H.json(res, AI_STATUS[e.code] || 502, { ok: false, error: { code: e.code, message: e.message, canUseDemo: true } }, headers);
        }
        throw e;
      }
    });
  }

  /* ---- document extraction (nothing is stored) ---- */
  add('POST', '/api/documents/extract', 'ai', async (req, res) => {
    const buf = await H.readBody(req, cfg.maxUploadBytes);
    let name = '';
    try { name = decodeURIComponent(String(req.headers['x-filename'] || '')).replace(/[\\/\0]/g, '_').slice(0, 200); } catch { name = ''; }
    if (!name) throw bad('Missing file name (x-filename header).');
    try {
      const fx = { inflate: async (u8) => new Uint8Array(zlib.inflateSync(u8)), inflateRaw: async (u8) => new Uint8Array(zlib.inflateRawSync(u8)) };
      const r = await Extract.extractFile(new Uint8Array(buf.buffer, buf.byteOffset, buf.length), name, fx, { mime: req.headers['content-type'], maxBytes: cfg.maxUploadBytes });
      ok(res, { name, kind: r.kind, text: r.text, chars: r.chars, words: r.words, pages: r.pages, warnings: r.warnings, chunks: Core.splitChunks(r.text, 7000, 200).length });
    } catch (e) {
      if (e instanceof Extract.ExtractError) throw new HttpError(e.code === 'too_large' ? 413 : 422, e.message, e.code);
      throw new HttpError(422, 'This file could not be read. It may be corrupted.', 'corrupt');
    }
  }, { raw: true });

  /* ---- auth ---- */
  add('POST', '/api/auth/register', 'auth', async (req, res) => {
    const c = A.validateCredentials(await body(req), { register: true });
    if (db.findByEmail(c.email)) throw new HttpError(409, 'An account with this email already exists.', 'exists');
    const id = db.createUser(c.email, c.name, A.hashPassword(c.password));
    setSession(res, id);
    ok(res, { user: { id, name: c.name, email: c.email } }, 201);
  });
  add('POST', '/api/auth/login', 'auth', async (req, res) => {
    const c = A.validateCredentials(await body(req), { register: false });
    const u = db.findByEmail(c.email);
    const good = u ? A.verifyPassword(c.password, u.pass_hash) : (A.verifyPassword(c.password, 'scrypt$00$00'), false); // uniform-ish timing
    if (!good) throw new HttpError(401, 'Incorrect email or password.', 'bad_credentials');
    setSession(res, u.id);
    ok(res, { user: publicUser(u) });
  });
  add('POST', '/api/auth/logout', 'api', (req, res) => {
    res.setHeader('Set-Cookie', H.cookie(A.COOKIE, '', { maxAge: 0, secure: cfg.secureCookies }));
    ok(res, {});
  });
  add('GET', '/api/auth/me', 'api', (req, res) => { const u = userOf(req); ok(res, { user: u ? publicUser(u) : null }); });
  add('PUT', '/api/auth/me', 'api', async (req, res) => {
    const u = needUser(req);
    const nm = str((await body(req)).name, 'name', { min: 2, max: 60 });
    db.renameUser(u.id, nm);
    ok(res, { user: { ...publicUser(u), name: nm } });
  });
  add('POST', '/api/account/delete', 'auth', async (req, res) => {
    const u = needUser(req);
    const b = await body(req);
    const full = db.findByEmail(u.email);
    if (!A.verifyPassword(String(b.password || ''), full.pass_hash)) throw new HttpError(401, 'Password is incorrect.', 'bad_credentials');
    db.deleteUser(u.id);
    res.setHeader('Set-Cookie', H.cookie(A.COOKIE, '', { maxAge: 0, secure: cfg.secureCookies }));
    ok(res, { deleted: true });
  });

  /* ---- per-user data (CRUD over whitelisted collections) ---- */
  const col = (c) => { if (!db.COLLECTIONS.includes(c)) throw new HttpError(404, 'Unknown collection.', 'not_found'); return c; };
  add('GET', '/api/data/([a-z]+)', 'api', (req, res, m) => { const u = needUser(req); ok(res, { items: db.list(u.id, col(m[1])) }); });
  add('PUT', '/api/data/([a-z]+)/([A-Za-z0-9_-]{1,64})', 'api', async (req, res, m) => {
    const u = needUser(req);
    const b = await body(req, 400 * 1024);
    if (!b.data || typeof b.data !== 'object' || Array.isArray(b.data)) throw bad('data must be an object.');
    const parent = b.parentId == null ? null : String(b.parentId);
    if (parent !== null && !/^[A-Za-z0-9_-]{1,64}$/.test(parent)) throw bad('Invalid parentId.');
    db.upsert(u.id, col(m[1]), m[2], parent, b.data);
    ok(res, { id: m[2] });
  });
  add('DELETE', '/api/data/([a-z]+)/([A-Za-z0-9_-]{1,64})', 'api', (req, res, m) => { const u = needUser(req); ok(res, { deleted: db.remove(u.id, col(m[1]), m[2]) }); });
  add('DELETE', '/api/data', 'api', (req, res) => { const u = needUser(req); db.wipe(u.id); ok(res, { wiped: true }); });
  add('GET', '/api/export', 'api', (req, res) => { const u = needUser(req); ok(res, { user: publicUser(u), exportedAt: new Date().toISOString(), data: db.exportAll(u.id) }); });

  return async function handle(req, res, url) {
    const path = url.pathname.replace(/\/+$/, '') || '/';
    let matched = null, pathExists = false;
    for (const r of routes) {
      const m = r.re.exec(path);
      if (!m) continue;
      pathExists = true;
      if (r.method === req.method) { matched = { r, m }; break; }
    }
    if (!matched) throw pathExists ? new HttpError(405, 'Method not allowed.', 'method_not_allowed') : new HttpError(404, 'Endpoint not found.', 'not_found');
    const ip = H.clientIp(req, cfg);
    const lim = cfg.rate;
    for (const [cls, limit] of [['api', lim.api], ...(matched.r.cls !== 'api' ? [[matched.r.cls, lim[matched.r.cls]]] : [])]) {
      const c = limiter.check(`${ip}:${cls}`, limit, lim.windowMs);
      if (!c.ok) return H.json(res, 429, { ok: false, error: { code: 'rate_limited', message: 'Too many requests. Please slow down and try again shortly.' } }, { 'retry-after': String(c.retryAfter) });
    }
    await matched.r.handler(req, res, matched.m);
  };
}

module.exports = { createRouter, VALIDATORS };
