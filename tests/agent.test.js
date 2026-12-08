'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { startApp, startFakeUpstream } = require('./helpers');
const { calc } = require('../src/services/agent/calc');
const { isPrivateIP, fetchText } = require('../src/services/agent/net');
const { runJS } = require('../src/services/agent/sandbox');
const { htmlToText } = require('../src/services/agent/html');

const sse = (res, events) => { res.writeHead(200, { 'content-type': 'text/event-stream' }); for (const e of events) res.write('data: ' + JSON.stringify(e) + '\n\n'); res.write('data: [DONE]\n\n'); res.end(); };
const oaText = (t) => [{ choices: [{ delta: { content: t.slice(0, Math.ceil(t.length / 2)) } }] }, { choices: [{ delta: { content: t.slice(Math.ceil(t.length / 2)) } }] }];
const oaTool = (name, args, id = 'call_1') => [{ choices: [{ delta: { tool_calls: [{ index: 0, id, function: { name, arguments: JSON.stringify(args).slice(0, 8) } }] } }] }, { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: JSON.stringify(args).slice(8) } }] } }] }];
const events = (text) => text.split('\n\n').filter((l) => l.startsWith('data:')).map((l) => JSON.parse(l.slice(5)));
const liveCfg = (url, extra = {}) => ({ ai: { provider: 'custom', kind: 'openai', apiKey: 'k', model: 'm', baseURL: url, live: true, vision: false, timeoutMs: 4000, maxTokens: 200 }, codeRun: true, allowPrivateFetch: true, ...extra });

/** tiny web server: search API (tavily-shaped) + a content page */
async function startWeb() {
  const hits = [];
  const server = http.createServer((req, res) => {
    hits.push(req.url);
    if (req.url === '/search') { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ results: [{ title: 'Loki Docs', url: base + '/page', content: 'LOKI_BOT launched in 2026.' }, { title: 'Other', url: 'https://example.org/x', content: 'More.' }] })); }); return; }
    if (req.url === '/page') { res.setHeader('content-type', 'text/html'); return res.end('<html><head><title>Loki Page</title><script>evil()</script></head><body><nav>menu</nav><main><h1>Hello</h1><p>The answer is 42 &amp; more.</p>' + 'x'.repeat(900) + '</main></body></html>'); }
    if (req.url === '/redir') { res.writeHead(302, { location: 'http://127.0.0.1:1/secret' }); return res.end(); }
    res.statusCode = 404; res.end('nope');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  return { base, hits, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) };
}

test('calculator is exact and refuses code', () => {
  assert.equal(calc('12*(7+3)'), 120);
  assert.equal(calc('2^10'), 1024);
  assert.equal(calc('200*15%'), 30);
  assert.equal(calc('sqrt(144)+3'), 15);
  assert.throws(() => calc('process.exit()'));
  assert.throws(() => calc('1/0'));
  assert.throws(() => calc('constructor'));
});

test('SSRF guard: private ranges, literals, redirects and credentials are blocked', async () => {
  for (const ip of ['127.0.0.1', '10.0.0.5', '192.168.1.1', '169.254.169.254', '172.16.0.1', '::1', 'fd00::1', '::ffff:127.0.0.1', '100.64.0.1']) assert.equal(isPrivateIP(ip), true, ip);
  for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700::1111']) assert.equal(isPrivateIP(ip), false, ip);
  await assert.rejects(() => fetchText('http://127.0.0.1:9/'), { code: 'blocked' });
  await assert.rejects(() => fetchText('http://localhost/'), { code: 'blocked' });
  await assert.rejects(() => fetchText('http://[::1]/'), { code: 'blocked' });
  await assert.rejects(() => fetchText('file:///etc/passwd'), { code: 'bad_url' });
  await assert.rejects(() => fetchText('ftp://example.com/'), { code: 'bad_url' });
  await assert.rejects(() => fetchText('http://user:pw@example.com/'), { code: 'bad_url' });
  const web = await startWeb();
  try {
    const ok = await fetchText(web.base + '/page', { allowPrivate: true });
    assert.match(ok.body, /Loki Page/);
    await assert.rejects(() => fetchText(web.base + '/redir', { allowPrivate: false }), { code: 'blocked' }); // blocked at first hop (127.0.0.1)
    await assert.rejects(() => fetchText(web.base + '/missing', { allowPrivate: true }), { code: 'http' });
  } finally { await web.close(); }
});

test('html to text drops scripts/nav, decodes entities, finds the title', () => {
  const r = htmlToText('<html><head><title>T &amp; U</title></head><body><script>bad()</script><nav>menu</nav><article><p>Hello &amp; welcome</p>' + 'y'.repeat(900) + '</article></body></html>');
  assert.equal(r.title, 'T & U');
  assert.match(r.text, /Hello & welcome/);
  assert.doesNotMatch(r.text, /bad\(\)|menu/);
});

test('code sandbox runs JS, times out, and cannot reach process / fs / network / Function', async () => {
  const ok = await runJS('console.log("hi"); [1,2,3].map(x => x * 2)');
  assert.equal(ok.ok, true); assert.equal(ok.stdout, 'hi'); assert.match(ok.value, /6/);
  assert.equal((await runJS('while(true){}', { timeoutMs: 4500 })).ok, false);
  for (const evil of ['process.exit(1)', 'require("fs").readFileSync("/etc/passwd","utf8")', 'fetch("http://127.0.0.1")', '(function(){}).constructor("return process")()', 'this.constructor.constructor("return process")()']) {
    const r = await runJS(evil); assert.equal(r.ok, false, evil); assert.doesNotMatch(JSON.stringify(r), /root:|pid/, evil);
  }
  assert.equal((await runJS('')).ok, false);
});

test('agent: model calls web_search, result is fed back, answer cites sources, events stream in order', async () => {
  const web = await startWeb();
  const up = await startFakeUpstream((req, b, res, n) => {
    if (n === 1) return sse(res, oaTool('web_search', { query: 'loki bot launch' }));
    sse(res, oaText('LOKI_BOT launched in 2026 [1].\nFOLLOWUPS: What is it? | Who made it? | Is it free?'));
  });
  const app = await startApp({ ...liveCfg(up.url), search: { provider: 'tavily', apiKey: 'SEARCHKEY123', baseURL: web.base, timeoutMs: 3000 } });
  try {
    const r = await app.call('POST', '/api/ai/agent', { messages: [{ role: 'user', content: 'When did LOKI_BOT launch?' }], options: { tools: true } });
    assert.equal(r.status, 200);
    const ev = events(r.text);
    const toolEv = ev.filter((e) => e.tool);
    assert.equal(toolEv[0].tool.status, 'running'); assert.equal(toolEv[0].tool.name, 'web_search'); assert.match(toolEv[0].tool.label, /Searching the web/);
    assert.equal(toolEv[1].tool.status, 'done'); assert.match(toolEv[1].tool.summary, /2 results/);
    const done = ev.find((e) => e.done);
    assert.match(done.text, /launched in 2026 \[1\]/); assert.doesNotMatch(done.text, /FOLLOWUPS/);
    assert.deepEqual(done.followups, ['What is it?', 'Who made it?', 'Is it free?']);
    assert.equal(done.sources[0].url, web.base + '/page'); assert.equal(done.sources[0].n, 1);
    // first upstream call carried tool definitions; second carried the tool result
    assert.ok(up.hits[0].body.tools.some((t) => t.function.name === 'web_search'));
    const toolMsg = up.hits[1].body.messages.find((m) => m.role === 'tool');
    assert.match(toolMsg.content, /\[1\] Loki Docs/); assert.equal(toolMsg.tool_call_id, 'call_1');
    assert.ok(up.hits[1].body.messages.some((m) => m.role === 'assistant' && m.tool_calls));
    assert.doesNotMatch(JSON.stringify(up.hits) + r.text, /SEARCHKEY123/); // search key never reaches the model provider or the client
  } finally { await app.close(); await up.close(); await web.close(); }
});

test('agent: calculator, fetch_url, tool errors are survivable, and loop stops at the step limit', async () => {
  const web = await startWeb();
  let calls = 0;
  const up = await startFakeUpstream((req, b, res, n) => {
    calls++;
    if (n === 1) return sse(res, oaTool('calculator', { expression: '2^10 + 1' }, 'c1'));
    if (n === 2) return sse(res, oaTool('fetch_url', { url: web.base + '/page' }, 'c2'));
    if (n === 3) return sse(res, oaTool('fetch_url', { url: 'file:///etc/passwd' }, 'c3'));
    if (n === 4) return sse(res, oaTool('no_such_tool', {}, 'c4'));
    sse(res, oaText('Done: 1025.\nFOLLOWUPS: a long one | b long | c long'));
  });
  const app = await startApp({ ...liveCfg(up.url), search: { provider: 'none' } });
  try {
    const r = await app.call('POST', '/api/ai/agent', { messages: [{ role: 'user', content: 'compute' }] });
    const done = events(r.text).find((e) => e.done);
    assert.match(done.text, /1025/);
    const msgs = up.hits[4].body.messages.filter((m) => m.role === 'tool');
    assert.match(msgs[0].content, /= 1025/);
    assert.match(msgs[1].content, /The answer is 42 & more/); assert.doesNotMatch(msgs[1].content, /evil\(\)|menu/);
    assert.match(msgs[2].content, /^Error:/); assert.match(msgs[3].content, /not available/);
    assert.deepEqual(done.sources.map((s) => s.url), [web.base + '/page']);
  } finally { await app.close(); await up.close(); await web.close(); }
  // endless tool-calling model: must terminate and still produce a final answer
  let n2 = 0;
  const up2 = await startFakeUpstream((req, b, res) => { n2++; if (b.tools && b.tools.length) return sse(res, oaTool('calculator', { expression: '1+1' }, 'c' + n2)); sse(res, oaText('Final answer after limit.\nFOLLOWUPS: one more | two more | three more')); });
  const app2 = await startApp(liveCfg(up2.url));
  try {
    const r = await app2.call('POST', '/api/ai/agent', { messages: [{ role: 'user', content: 'loop' }] });
    assert.match(events(r.text).find((e) => e.done).text, /Final answer after limit/);
    assert.ok(n2 <= 7, 'bounded loop, got ' + n2);
  } finally { await app2.close(); await up2.close(); }
});

test('agent: "always search" injects results even when tools are off; search off disables it', async () => {
  const web = await startWeb();
  const up = await startFakeUpstream((req, b, res) => sse(res, oaText('Per the results [1] yes.\nFOLLOWUPS: aaa bbb | ccc ddd | eee fff')));
  const app = await startApp({ ...liveCfg(up.url), search: { provider: 'tavily', apiKey: 'k', baseURL: web.base, timeoutMs: 3000 } });
  try {
    const r = await app.call('POST', '/api/ai/agent', { messages: [{ role: 'user', content: 'latest on loki' }], options: { tools: false, search: 'always' } });
    const done = events(r.text).find((e) => e.done);
    assert.ok(done.sources.length >= 1);
    assert.equal(up.hits[0].body.tools, undefined);
    assert.match(JSON.stringify(up.hits[0].body.messages), /Web search results for/);
    assert.match(JSON.stringify(up.hits[0].body.messages), /Loki Docs/);
    const before = web.hits.length;
    await app.call('POST', '/api/ai/agent', { messages: [{ role: 'user', content: 'x' }], options: { search: 'off' } });
    assert.equal(web.hits.length, before);
    assert.ok(!up.hits[up.hits.length - 1].body.tools.some((t) => t.function.name === 'web_search'));
  } finally { await app.close(); await up.close(); await web.close(); }
});

test('agent: provider that rejects tool schemas falls back to a plain answer with a note', async () => {
  const up = await startFakeUpstream((req, b, res) => { if (b.tools) { res.writeHead(400); return res.end('{"error":"tools unsupported"}'); } sse(res, oaText('Plain answer.\nFOLLOWUPS: more please | and this | and that')); });
  const app = await startApp(liveCfg(up.url));
  try {
    const r = await app.call('POST', '/api/ai/agent', { messages: [{ role: 'user', content: 'hi' }] });
    const ev = events(r.text);
    assert.ok(ev.some((e) => e.note === 'tools_unsupported'));
    assert.match(ev.find((e) => e.done).text, /Plain answer/);
  } finally { await app.close(); await up.close(); }
});

test('agent: memory + notes tools emit client events; sensitive memory is refused; memory reaches the prompt', async () => {
  let n = 0;
  const up = await startFakeUpstream((req, b, res) => { n++; if (n === 1) return sse(res, [...oaTool('memory_save', { fact: 'Prefers Python examples' }, 'm1'), ...oaTool('memory_save', { fact: 'my password is hunter2' }, 'm2').map((e) => ({ choices: [{ delta: { tool_calls: [{ ...e.choices[0].delta.tool_calls[0], index: 1 }] } }] }))]); sse(res, oaText('Noted.\nFOLLOWUPS: first thing | second thing | third thing')); });
  const app = await startApp(liveCfg(up.url));
  try {
    const r = await app.call('POST', '/api/ai/agent', { messages: [{ role: 'user', content: 'remember I like Python' }], memory: ['Studies IT'], options: { memory: true }, project: { name: 'Thesis', instructions: 'Answer formally.' }, userName: 'Lokesh' });
    const ev = events(r.text);
    assert.deepEqual(ev.filter((e) => e.memory).map((e) => e.memory), [{ op: 'add', text: 'Prefers Python examples' }]);
    const sys = up.hits[0].body.messages[0].content;
    assert.match(sys, /Studies IT/); assert.match(sys, /Answer formally/); assert.match(sys, /Lokesh/);
    assert.match(up.hits[1].body.messages.filter((m) => m.role === 'tool')[1].content, /Refused/);
  } finally { await app.close(); await up.close(); }
});

test('agent: images need a vision model; valid images are forwarded; bad ones are rejected', async () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]).toString('base64');
  const up = await startFakeUpstream((req, b, res) => sse(res, oaText('I see an image.\nFOLLOWUPS: what else | and more | next thing')));
  const noVision = await startApp(liveCfg(up.url));
  const vision = await startApp({ ...liveCfg(up.url), ai: { ...liveCfg(up.url).ai, vision: true } });
  try {
    const body = (images) => ({ messages: [{ role: 'user', content: 'what is this?', images }] });
    const a = await noVision.call('POST', '/api/ai/agent', body([{ mime: 'image/png', data: png }]));
    assert.equal(a.status, 422); assert.equal(a.json.error.code, 'vision_unsupported');
    const b = await vision.call('POST', '/api/ai/agent', body([{ mime: 'image/png', data: png }]));
    assert.equal(b.status, 200);
    const content = up.hits[0].body.messages[1].content;
    assert.equal(content[1].type, 'image_url'); assert.match(content[1].image_url.url, /^data:image\/png;base64,/);
    assert.equal((await vision.call('POST', '/api/ai/agent', body([{ mime: 'image/png', data: Buffer.from('not a png at all......').toString('base64') }]))).status, 400);
    assert.equal((await vision.call('POST', '/api/ai/agent', body([{ mime: 'image/svg+xml', data: png }]))).status, 400);
    assert.equal((await vision.call('POST', '/api/ai/agent', body(Array(5).fill({ mime: 'image/png', data: png })))).status, 400);
    const f = await vision.call('POST', '/api/ai/agent', { messages: [{ role: 'user', content: 'summarise', files: [{ name: 'notes.txt', text: 'Alpha beta gamma.' }] }] });
    assert.equal(f.status, 200); assert.match(up.hits[up.hits.length - 1].body.messages[1].content, /\[Attached file: notes\.txt\]\nAlpha beta gamma\./);
  } finally { await noVision.close(); await vision.close(); await up.close(); }
});

test('agent: validation, demo-mode refusal, upstream errors reported in-band without leaking secrets', async () => {
  const demo = await startApp({ ai: { provider: 'demo', apiKey: '', model: '', baseURL: '', live: false, timeoutMs: 1000, maxTokens: 100 } });
  try {
    const r = await demo.call('POST', '/api/ai/agent', { messages: [{ role: 'user', content: 'hi' }] });
    assert.equal(r.status, 503); assert.equal(r.json.error.code, 'agent_unavailable');
    assert.equal((await demo.call('POST', '/api/ai/agent', { messages: [] })).status, 400);
    assert.equal((await demo.call('POST', '/api/ai/agent', { messages: [{ role: 'assistant', content: 'x' }] })).status, 400);
    assert.equal((await demo.call('POST', '/api/ai/agent', { messages: [{ role: 'user', content: 'x' }], options: { search: 'sometimes' } })).status, 400);
    const h = await demo.call('GET', '/api/health');
    assert.equal(h.json.capabilities.agent, false);
  } finally { await demo.close(); }
  const up = await startFakeUpstream((req, b, res) => { res.writeHead(401); res.end('{"error":"bad key sk-SECRET123"}'); });
  const app = await startApp(liveCfg(up.url));
  try {
    const r = await app.call('POST', '/api/ai/agent', { messages: [{ role: 'user', content: 'hi' }] });
    const err = events(r.text).find((e) => e.error);
    assert.equal(err.error.code, 'auth'); assert.doesNotMatch(r.text, /SECRET123/);
    const h = await app.call('GET', '/api/health');
    assert.equal(h.json.capabilities.agent, true); assert.equal(h.json.capabilities.vision, false);
    assert.doesNotMatch(JSON.stringify(h.json), /"apiKey"/);
  } finally { await app.close(); await up.close(); }
});

test('agent: Anthropic adapter streams tool_use and sends tool_result back', async () => {
  const up = await startFakeUpstream((req, b, res, n) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const w = (o) => res.write('data: ' + JSON.stringify(o) + '\n\n');
    if (n === 1) { w({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'tu_1', name: 'calculator' } }); w({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"expression":' } }); w({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '"6*7"}' } }); }
    else w({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'It is 42.\nFOLLOWUPS: why 42 | other maths | next one' } });
    res.end();
  });
  const app = await startApp({ ai: { provider: 'anthropic', kind: 'anthropic', apiKey: 'k', model: 'claude-x', baseURL: up.url, live: true, vision: true, timeoutMs: 4000, maxTokens: 200 } });
  try {
    const r = await app.call('POST', '/api/ai/agent', { messages: [{ role: 'user', content: '6*7?' }] });
    assert.match(events(r.text).find((e) => e.done).text, /It is 42/);
    assert.equal(up.hits[0].url, '/v1/messages'); assert.ok(up.hits[0].body.tools[0].input_schema);
    const last = up.hits[1].body.messages;
    assert.equal(last[1].role, 'assistant'); assert.equal(last[1].content[0].type, 'tool_use'); assert.deepEqual(last[1].content[0].input, { expression: '6*7' });
    assert.equal(last[2].role, 'user'); assert.equal(last[2].content[0].type, 'tool_result'); assert.match(last[2].content[0].content, /= 42/);
  } finally { await app.close(); await up.close(); }
});

test('agent: client disconnect aborts the upstream call', async () => {
  let closed = false;
  const up = await startFakeUpstream((req, b, res) => { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write('data: ' + JSON.stringify(oaText('partial')[0]) + '\n\n'); res.on('close', () => { closed = true; }); });
  const app = await startApp(liveCfg(up.url));
  try {
    const ctrl = new AbortController();
    const p = fetch(app.base + '/api/ai/agent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }), signal: ctrl.signal });
    const res = await p; const rd = res.body.getReader(); await rd.read(); ctrl.abort();
    for (let i = 0; i < 40 && !closed; i++) await new Promise((r) => setTimeout(r, 50));
    assert.equal(closed, true);
  } finally { await app.close(); await up.close(); }
});

test('projects collection is persisted per account', async () => {
  const app = await startApp();
  try {
    await app.call('POST', '/api/auth/register', { email: 'p@example.com', password: 'Str0ng-pass-1', name: 'Pat' });
    const put = await app.call('PUT', '/api/data/projects/p1', { data: { name: 'Thesis', instructions: 'Be formal', files: [] } });
    assert.equal(put.status, 200);
    const list = await app.call('GET', '/api/data/projects');
    assert.equal(list.json.items[0].data.name, 'Thesis');
  } finally { await app.close(); }
});
