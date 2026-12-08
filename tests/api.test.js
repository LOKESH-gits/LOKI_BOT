'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, startFakeUpstream, completion, makeDocx, makePdf } = require('./helpers');

const goodQuiz = { questions: [1, 2, 3].map((i) => ({ type: 'mcq', question: `Live question number ${i}?`, options: ['a', 'b', 'c', 'd'], answer: i % 4, explanation: 'because' })) };

test('health endpoint reports demo mode, security headers, and never leaks secrets', async () => {
  const app = await startApp({ ai: { provider: 'demo', apiKey: '', model: '', baseURL: '', live: false, timeoutMs: 1000, maxTokens: 100 } });
  try {
    const r = await app.call('GET', '/api/health');
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
    assert.equal(r.json.ai.mode, 'demo');
    assert.ok(!/key/i.test(JSON.stringify(r.json)));
    assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('x-powered-by'), null);
  } finally { await app.close(); }
});

test('static files: served, traversal blocked, unknown 404', async () => {
  const app = await startApp();
  try {
    assert.equal((await app.call('GET', '/')).status, 200);
    assert.equal((await app.call('GET', '/app')).status, 200);
    assert.equal((await app.call('GET', '/css/base.css')).status, 200);
    assert.equal((await app.call('GET', '/../server.js')).status, 404);
    assert.equal((await app.call('GET', '/%2e%2e/server.js')).status, 404);
    assert.equal((await app.call('GET', '/nope.html')).status, 404);
    assert.equal((await app.call('GET', '/.env')).status, 404);
    assert.equal((await app.call('GET', '/api/nope')).status, 404);
  } finally { await app.close(); }
});

test('invalid requests: bad JSON, wrong content type, empty prompt, oversize body, wrong method', async () => {
  const app = await startApp({ maxBodyBytes: 2000 });
  try {
    assert.equal((await app.call('POST', '/api/ai/chat', '{not json')).status, 400);
    assert.equal((await app.call('POST', '/api/ai/chat', 'hello', { 'content-type': 'text/plain' })).status, 415);
    assert.equal((await app.call('POST', '/api/ai/chat', { messages: [] })).status, 400);
    const empty = await app.call('POST', '/api/ai/chat', { messages: [{ role: 'user', content: '   ' }] });
    assert.equal(empty.status, 400); assert.equal(empty.json.error.code, 'validation');
    assert.equal((await app.call('POST', '/api/ai/chat', { messages: [{ role: 'assistant', content: 'x' }] })).status, 400);
    assert.equal((await app.call('POST', '/api/ai/study', { question: '' })).status, 400);
    assert.equal((await app.call('POST', '/api/ai/study', { question: 'x', mode: 'godlike' })).status, 400);
    assert.equal((await app.call('POST', '/api/ai/quiz', { count: 3 })).status, 400);
    assert.equal((await app.call('POST', '/api/ai/quiz', { topic: 'x', count: 99 })).status, 400);
    assert.equal((await app.call('POST', '/api/ai/summarize', { text: 'short' })).status, 400);
    assert.equal((await app.call('POST', '/api/ai/career', { task: 'resume_feedback' })).status, 400);
    assert.equal((await app.call('POST', '/api/ai/content', { type: 'email', topic: '' })).status, 400);
    const big = await app.call('POST', '/api/ai/chat', { messages: [{ role: 'user', content: 'x'.repeat(5000) }] });
    assert.equal(big.status, 413);
    assert.equal((await app.call('GET', '/api/ai/chat')).status, 405);
    const e = await app.call('POST', '/api/ai/chat', '{bad');
    assert.ok(!/at .*\.js/.test(e.text), 'no stack traces in error output');
  } finally { await app.close(); }
});

test('demo mode: every AI endpoint works without credentials and is labelled demo', async () => {
  const app = await startApp();
  try {
    const chat = await app.call('POST', '/api/ai/chat', { messages: [{ role: 'user', content: 'Explain recursion' }] });
    assert.equal(chat.status, 200); assert.equal(chat.json.mode, 'demo'); assert.match(chat.json.text, /base case/i);
    assert.equal((await app.call('POST', '/api/ai/study', { question: 'hashing', mode: 'exam' })).json.mode, 'demo');
    const sum = await app.call('POST', '/api/ai/summarize', { text: 'Photosynthesis is how plants make food from light. Chlorophyll is a pigment that absorbs light. Plants release oxygen as a by-product of photosynthesis. The Calvin cycle builds glucose from carbon dioxide.' });
    assert.equal(sum.status, 200); assert.ok(sum.json.short);
    const quiz = await app.call('POST', '/api/ai/quiz', { topic: 'cybersecurity', count: 4, type: 'mixed' });
    assert.equal(quiz.status, 200); assert.equal(quiz.json.questions.length, 4);
    const unk = await app.call('POST', '/api/ai/quiz', { topic: 'underwater basket weaving', count: 4 });
    assert.equal(unk.status, 422); assert.equal(unk.json.error.code, 'demo_topic_unsupported');
    assert.equal((await app.call('POST', '/api/ai/career', { task: 'roadmap', role: 'Data Analyst' })).status, 200);
    assert.equal((await app.call('POST', '/api/ai/content', { type: 'email', topic: 'Leave request', tone: 'friendly' })).status, 200);
  } finally { await app.close(); }
});

test('streaming chat (SSE): tokens then a final event with clean text and follow-ups', async () => {
  const app = await startApp();
  try {
    const r = await app.call('POST', '/api/ai/chat', { stream: true, messages: [{ role: 'user', content: 'what is hashing' }] });
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /event-stream/);
    const events = r.text.split('\n\n').filter(Boolean).map((l) => JSON.parse(l.replace(/^data: /, '')));
    assert.ok(events.filter((e) => e.t).length > 3);
    const done = events.at(-1);
    assert.equal(done.done, true); assert.equal(done.mode, 'demo');
    assert.equal(events.filter((e) => e.t).map((e) => e.t).join(''), done.text);
  } finally { await app.close(); }
});

test('live mode via fake OpenAI-compatible upstream: chat, follow-ups, API key stays server-side, streaming', async () => {
  const up = await startFakeUpstream((req, b, res) => {
    if (b.stream) {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (const t of ['Hel', 'lo ', 'world.\nFOLLOWUPS: a one | b two | c three']) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n\n`);
      return res.end('data: [DONE]\n\n');
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(completion('Live answer.\nFOLLOWUPS: What next? | Why? | How?'));
  });
  const app = await startApp({ ai: { provider: 'custom', kind: 'openai', apiKey: 'sk-test-SECRET', model: 'm1', baseURL: up.url, live: true, timeoutMs: 3000, maxTokens: 100 } });
  try {
    assert.equal((await app.call('GET', '/api/health')).json.ai.mode, 'live');
    assert.ok(!(await app.call('GET', '/api/health')).text.includes('SECRET'));
    const r = await app.call('POST', '/api/ai/chat', { messages: [{ role: 'user', content: 'hi there' }] });
    assert.equal(r.json.mode, 'live'); assert.equal(r.json.text, 'Live answer.'); assert.deepEqual(r.json.followups, ['What next?', 'Why?', 'How?']);
    assert.equal(up.hits[0].headers.authorization, 'Bearer sk-test-SECRET');
    assert.equal(up.hits[0].url, '/chat/completions');
    assert.match(up.hits[0].body.messages[0].content, /LOKI_BOT/);
    const s = await app.call('POST', '/api/ai/chat', { stream: true, messages: [{ role: 'user', content: 'hi there' }] });
    const events = s.text.split('\n\n').filter(Boolean).map((l) => JSON.parse(l.replace(/^data: /, '')));
    assert.equal(events.filter((e) => e.t).map((e) => e.t).join('').startsWith('Hello world.'), true);
    assert.equal(events.at(-1).text, 'Hello world.');
    assert.equal(events.at(-1).followups.length, 3);
  } finally { await app.close(); await up.close(); }
});

test('AI provider errors are classified, safe, and offer demo fallback', async () => {
  const modes = { 401: 'auth', 429: 'rate_limit', 500: 'upstream', 400: 'bad_request' };
  for (const [status, code] of Object.entries(modes)) {
    const up = await startFakeUpstream((req, b, res) => { res.writeHead(+status, { 'content-type': 'application/json' }); res.end('{"error":{"message":"secret upstream detail sk-xyz"}}'); });
    const app = await startApp({ ai: { provider: 'custom', kind: 'openai', apiKey: 'k', model: 'm', baseURL: up.url, live: true, timeoutMs: 2000, maxTokens: 50 } });
    try {
      const r = await app.call('POST', '/api/ai/chat', { messages: [{ role: 'user', content: 'hello' }] });
      assert.equal(r.json.error.code, code, status);
      assert.ok(!r.text.includes('secret upstream') && !r.text.includes('sk-xyz'), 'upstream body must not leak');
      assert.equal(r.json.error.canUseDemo, true);
      assert.equal(r.status, { auth: 502, rate_limit: 429, upstream: 502, bad_request: 502 }[code]);
      const fb = await app.call('POST', '/api/ai/chat', { demo: true, messages: [{ role: 'user', content: 'explain recursion' }] });
      assert.equal(fb.json.mode, 'demo');
    } finally { await app.close(); await up.close(); }
  }
});

test('AI timeout: slow upstream yields 504 timeout; empty completion yields empty error', async () => {
  const slow = await startFakeUpstream(() => { /* never respond */ });
  let app = await startApp({ ai: { provider: 'custom', kind: 'openai', apiKey: 'k', model: 'm', baseURL: slow.url, live: true, timeoutMs: 300, maxTokens: 50 } });
  try {
    const t0 = Date.now();
    const r = await app.call('POST', '/api/ai/study', { question: 'anything' });
    assert.equal(r.status, 504); assert.equal(r.json.error.code, 'timeout');
    assert.ok(Date.now() - t0 < 2500);
  } finally { await app.close(); await slow.close(); }
  const empty = await startFakeUpstream((req, b, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(completion('   ')); });
  app = await startApp({ ai: { provider: 'custom', kind: 'openai', apiKey: 'k', model: 'm', baseURL: empty.url, live: true, timeoutMs: 1000, maxTokens: 50 } });
  try { assert.equal((await app.call('POST', '/api/ai/content', { type: 'email', topic: 'x' })).json.error.code, 'empty'); } finally { await app.close(); await empty.close(); }
  const dead = await startApp({ ai: { provider: 'custom', kind: 'openai', apiKey: 'k', model: 'm', baseURL: 'http://127.0.0.1:9', live: true, timeoutMs: 1000, maxTokens: 50 } });
  try { assert.equal((await dead.call('POST', '/api/ai/chat', { messages: [{ role: 'user', content: 'x y' }] })).json.error.code, 'network'); } finally { await dead.close(); }
});

test('quiz generation (live): validates structure, retries once on bad JSON, rejects persistent garbage', async () => {
  let n = 0;
  const up = await startFakeUpstream((req, b, res) => {
    n++; res.writeHead(200, { 'content-type': 'application/json' });
    const topic = b.messages.at(-1).content;
    if (/GARBAGE/.test(JSON.stringify(b.messages[0]))) return res.end(completion('definitely not json'));
    res.end(completion(n === 1 ? 'Sure! here you go: {broken' : '```json\n' + JSON.stringify(goodQuiz) + '\n```'));
  });
  const app = await startApp({ ai: { provider: 'custom', kind: 'openai', apiKey: 'k', model: 'm', baseURL: up.url, live: true, timeoutMs: 2000, maxTokens: 50 } });
  try {
    const r = await app.call('POST', '/api/ai/quiz', { topic: 'Anything at all', count: 3, type: 'mcq' });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.mode, 'live'); assert.equal(r.json.questions.length, 3);
    assert.equal(up.hits.length, 2, 'retried once after invalid JSON');
    assert.ok(up.hits[0].body.response_format);
  } finally { await app.close(); await up.close(); }
  const bad = await startFakeUpstream((req, b, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(completion('{"questions":[{"question":"no options or answer"}]}')); });
  const app2 = await startApp({ ai: { provider: 'custom', kind: 'openai', apiKey: 'k', model: 'm', baseURL: bad.url, live: true, timeoutMs: 2000, maxTokens: 50 } });
  try { const r = await app2.call('POST', '/api/ai/quiz', { topic: 'T', count: 3 }); assert.equal(r.json.error.code, 'invalid_output'); assert.equal(r.status, 502); } finally { await app2.close(); await bad.close(); }
});

test('summarize (live): long documents are chunked (map-reduce) with coverage reported', async () => {
  const summary = { short: 'S', detailed: 'D', points: ['p'], definitions: [{ term: 't', meaning: 'm' }], actions: [], notes: '# n', questions: ['q?'] };
  const up = await startFakeUpstream((req, b, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(completion(b.response_format ? JSON.stringify(summary) : '- condensed bullet')); });
  const app = await startApp({ ai: { provider: 'custom', kind: 'openai', apiKey: 'k', model: 'm', baseURL: up.url, live: true, timeoutMs: 2000, maxTokens: 50 } });
  try {
    const text = Array.from({ length: 9000 }, (_, i) => `Fact ${i} about topic ${i % 11} is described here.`).join(' ');
    const r = await app.call('POST', '/api/ai/summarize', { text, docName: 'big.txt' });
    assert.equal(r.status, 200, r.text);
    assert.ok(r.json.chunks.total > 10); assert.equal(r.json.chunks.used, 10); assert.ok(r.json.chunks.coveragePercent < 100);
    assert.equal(up.hits.length, 11);
    assert.equal(r.json.short, 'S');
    const small = await app.call('POST', '/api/ai/summarize', { text: 'A short but sufficiently long document sentence repeated for validation. '.repeat(3) });
    assert.equal(small.json.chunks.total, 1);
  } finally { await app.close(); await up.close(); }
});

test('document upload: validation, extraction (TXT/DOCX/PDF), scanned and corrupt handling', async () => {
  const app = await startApp({ maxUploadBytes: 100000 });
  try {
    const up = (name, buf, type = 'application/octet-stream') => app.call('POST', '/api/documents/extract', buf, { 'x-filename': encodeURIComponent(name), 'content-type': type });
    const txt = await up('notes.txt', Buffer.from('Networks connect computers. TCP is reliable.'), 'text/plain');
    assert.equal(txt.status, 200); assert.equal(txt.json.words, 6);
    const docx = await up('a.docx', makeDocx(['Hello from Word.', 'Second line.']), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    assert.equal(docx.status, 200); assert.match(docx.json.text, /Hello from Word\.\nSecond line\./);
    const pdf = await up('p.pdf', makePdf(['Lecture notes about operating systems and scheduling.'], 'flate'), 'application/pdf');
    assert.equal(pdf.status, 200); assert.match(pdf.json.text, /operating systems/); assert.equal(pdf.json.pages, 1);
    assert.equal((await up('x.exe', Buffer.from('MZ'), 'application/x-msdownload')).json.error.code, 'unsupported');
    assert.equal((await up('x.txt', Buffer.from('hi'), 'image/png')).json.error.code, 'unsupported');
    const emptyUp = await up('empty.txt', Buffer.alloc(0), 'text/plain');
    assert.equal(emptyUp.status, 422); assert.equal(emptyUp.json.error.code, 'empty');
    assert.equal((await up('big.txt', Buffer.alloc(200000, 97), 'text/plain')).status, 413);
    const scanned = await up('scan.pdf', makePdf([''], 'plain'), 'application/pdf');
    assert.equal(scanned.status, 422); assert.equal(scanned.json.error.code, 'scanned'); assert.match(scanned.json.error.message, /OCR/);
    assert.equal((await up('fake.pdf', Buffer.from('this is not a pdf'), 'application/pdf')).json.error.code, 'corrupt');
    assert.equal((await up('bad.docx', Buffer.from('PKnot really'), 'application/octet-stream')).status, 422);
    assert.equal((await app.call('POST', '/api/documents/extract', Buffer.from('x'), { 'content-type': 'text/plain' })).status, 400);
  } finally { await app.close(); }
});

test('accounts: register/login/logout, password hashing, validation, sessions', async () => {
  const app = await startApp();
  try {
    assert.equal((await app.call('GET', '/api/auth/me')).json.user, null);
    assert.equal((await app.call('POST', '/api/auth/register', { name: 'L', email: 'bad', password: 'short' })).status, 400);
    assert.equal((await app.call('POST', '/api/auth/register', { name: 'Lokesh', email: 'l@x.com', password: 'onlyletters' })).status, 400);
    const reg = await app.call('POST', '/api/auth/register', { name: 'Lokesh B', email: 'L@X.com', password: 'Passw0rdOK' });
    assert.equal(reg.status, 201); assert.equal(reg.json.user.email, 'l@x.com');
    assert.match(reg.headers.get('set-cookie'), /HttpOnly/); assert.match(reg.headers.get('set-cookie'), /SameSite=Lax/);
    const row = app.db.findByEmail('l@x.com');
    assert.match(row.pass_hash, /^scrypt\$/); assert.ok(!row.pass_hash.includes('Passw0rdOK'));
    assert.equal((await app.call('GET', '/api/auth/me')).json.user.name, 'Lokesh B');
    assert.equal((await app.call('POST', '/api/auth/register', { name: 'Dup', email: 'l@x.com', password: 'Passw0rdOK' })).status, 409);
    await app.call('POST', '/api/auth/logout', {});
    assert.equal((await app.call('GET', '/api/auth/me')).json.user, null);
    assert.equal((await app.call('POST', '/api/auth/login', { email: 'l@x.com', password: 'wrongpass1' })).status, 401);
    assert.equal((await app.call('POST', '/api/auth/login', { email: 'nobody@x.com', password: 'Passw0rdOK' })).status, 401);
    assert.equal((await app.call('POST', '/api/auth/login', { email: 'l@x.com', password: 'Passw0rdOK' })).status, 200);
    app.call; // tampered cookie is rejected
    const bad = await fetch(app.base + '/api/auth/me', { headers: { cookie: 'loki_sid=eyJ1aWQiOjEsImV4cCI6OTk5OTk5OTk5OX0.forged' } });
    assert.equal((await bad.json()).user, null);
  } finally { await app.close(); }
});

test('data persistence: per-user CRUD, isolation, conversation→messages cascade, export, wipe', async () => {
  const app = await startApp();
  const other = await startApp({ dbPath: ':memory:' });
  try {
    assert.equal((await app.call('GET', '/api/data/notes')).status, 401);
    await app.call('POST', '/api/auth/register', { name: 'User One', email: 'one@x.com', password: 'Passw0rd1' });
    assert.equal((await app.call('PUT', '/api/data/notes/n1', { data: { title: 'T', body: 'B' } })).status, 200);
    assert.equal((await app.call('PUT', '/api/data/conversations/c1', { data: { title: 'Chat' } })).status, 200);
    assert.equal((await app.call('PUT', '/api/data/messages/m1', { parentId: 'c1', data: { role: 'user', content: 'hi' } })).status, 200);
    await app.call('PUT', '/api/data/notes/n1', { data: { title: 'T2', body: 'B' } });
    const list = await app.call('GET', '/api/data/notes');
    assert.equal(list.json.items.length, 1); assert.equal(list.json.items[0].data.title, 'T2');
    assert.equal((await app.call('GET', '/api/data/messages')).json.items[0].parentId, 'c1');
    assert.equal((await app.call('PUT', '/api/data/notes/bad id!', { data: {} })).status, 404);
    assert.equal((await app.call('PUT', '/api/data/notes/n2', { data: 'string' })).status, 400);
    assert.equal((await app.call('GET', '/api/data/secrets')).status, 404);
    assert.equal((await app.call('PUT', '/api/data/notes/big', { data: { x: 'y'.repeat(500000) } })).status, 413);
    // second user cannot see first user's data
    await app.call('POST', '/api/auth/logout', {});
    await app.call('POST', '/api/auth/register', { name: 'User Two', email: 'two@x.com', password: 'Passw0rd2' });
    assert.equal((await app.call('GET', '/api/data/notes')).json.items.length, 0);
    await app.call('POST', '/api/auth/logout', {});
    await app.call('POST', '/api/auth/login', { email: 'one@x.com', password: 'Passw0rd1' });
    assert.equal((await app.call('GET', '/api/data/notes')).json.items.length, 1);
    const exp = await app.call('GET', '/api/export');
    assert.equal(exp.json.data.messages.length, 1);
    assert.equal((await app.call('DELETE', '/api/data/conversations/c1')).json.deleted, 1);
    assert.equal((await app.call('GET', '/api/data/messages')).json.items.length, 0, 'messages deleted with their conversation');
    await app.call('DELETE', '/api/data');
    assert.equal((await app.call('GET', '/api/data/notes')).json.items.length, 0);
    assert.equal((await app.call('POST', '/api/account/delete', { password: 'nope' })).status, 401);
    assert.equal((await app.call('POST', '/api/account/delete', { password: 'Passw0rd1' })).json.deleted, true);
    assert.equal(app.db.findByEmail('one@x.com'), undefined);
  } finally { await app.close(); await other.close(); }
});

test('data survives a server restart (SQLite file persistence)', async () => {
  const os = require('os'), path = require('path'), fs = require('fs');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'loki-')), 't.db');
  let app = await startApp({ dbPath: file });
  await app.call('POST', '/api/auth/register', { name: 'Persist Me', email: 'p@x.com', password: 'Passw0rd1' });
  await app.call('PUT', '/api/data/notes/keep', { data: { title: 'kept' } });
  await app.close();
  app = await startApp({ dbPath: file });
  try {
    await app.call('POST', '/api/auth/login', { email: 'p@x.com', password: 'Passw0rd1' });
    assert.equal((await app.call('GET', '/api/data/notes')).json.items[0].data.title, 'kept');
  } finally { await app.close(); }
});

test('rate limiting: AI and auth endpoints return 429 with Retry-After', async () => {
  const app = await startApp({ rate: { windowMs: 60000, api: 1000, ai: 3, auth: 2 } });
  try {
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await app.call('POST', '/api/ai/chat', { messages: [{ role: 'user', content: 'hello' }] })).status);
    assert.deepEqual(codes, [200, 200, 200, 429, 429]);
    const r = await app.call('POST', '/api/ai/chat', { messages: [{ role: 'user', content: 'hello' }] });
    assert.ok(Number(r.headers.get('retry-after')) >= 1);
    const a = [];
    for (let i = 0; i < 4; i++) a.push((await app.call('POST', '/api/auth/login', { email: 'a@b.co', password: 'whatever12' })).status);
    assert.deepEqual(a, [401, 401, 429, 429]);
  } finally { await app.close(); }
});

test('CORS / CSRF: foreign origins cannot mutate, allow-listed origins can', async () => {
  const app = await startApp({ corsOrigins: ['https://good.example'] });
  try {
    const evil = await app.call('POST', '/api/ai/chat', { messages: [{ role: 'user', content: 'hi' }] }, { origin: 'https://evil.example' });
    assert.equal(evil.status, 403);
    const good = await app.call('POST', '/api/ai/chat', { messages: [{ role: 'user', content: 'hi' }] }, { origin: 'https://good.example' });
    assert.equal(good.status, 200); assert.equal(good.headers.get('access-control-allow-origin'), 'https://good.example');
    const evilGet = await app.call('GET', '/api/health', undefined, { origin: 'https://evil.example' });
    assert.equal(evilGet.headers.get('access-control-allow-origin'), null);
  } finally { await app.close(); }
});
