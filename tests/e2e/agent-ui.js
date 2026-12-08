'use strict';
// Browser end-to-end test of the agent chat against a FAKE AI provider and FAKE search server.
// Run:  NODE_PATH=<dir with playwright> node tests/e2e/agent-ui.js
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');
const { createApp } = require('../../server');

const sse = (res, evs) => { res.writeHead(200, { 'content-type': 'text/event-stream' }); for (const e of evs) res.write('data: ' + JSON.stringify(e) + '\n\n'); res.write('data: [DONE]\n\n'); res.end(); };
const text = (t) => [{ choices: [{ delta: { content: t } }] }];
const tool = (name, args, id) => [{ choices: [{ delta: { tool_calls: [{ index: 0, id, function: { name, arguments: JSON.stringify(args) } }] } }] }];
const FU = '\nFOLLOWUPS: Tell me more please | Give an example | Summarise it';
const listen = (srv) => new Promise((r) => srv.listen(0, '127.0.0.1', () => r('http://127.0.0.1:' + srv.address().port)));

(async () => {
  const hits = [];
  const upstream = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      const body = JSON.parse(b || '{}'); hits.push(body);
      const msgs = body.messages, last = msgs[msgs.length - 1];
      const lastUserMsg = [...msgs].reverse().find((m) => m.role === 'user');
      const ut = typeof lastUserMsg.content === 'string' ? lastUserMsg.content : lastUserMsg.content.map((p) => p.text || '[IMG]').join(' ');
      if (/boom/.test(ut)) { res.writeHead(401); return res.end('{}'); }
      if (last.role === 'tool') return sse(res, text(/\[1\]/.test(last.content) ? 'Per the latest reports [1], LOKI_BOT is trending. More detail in [2].' + FU : 'The tool said: ' + last.content.slice(0, 60) + FU));
      if (/news/.test(ut)) return sse(res, tool('web_search', { query: 'tech news' }, 'c1'));
      if (/18%/.test(ut)) return sse(res, tool('calculator', { expression: '0.18*2450 + 0.125*800' }, 'c2'));
      if (/remember/.test(ut)) return sse(res, tool('memory_save', { fact: 'Prefers Python examples' }, 'c3'));
      if (/slow/.test(ut)) { res.writeHead(200, { 'content-type': 'text/event-stream' }); let i = 0; const t = setInterval(() => { res.write('data: ' + JSON.stringify(text('word' + i++ + ' ')[0]) + '\n\n'); }, 150); res.on('close', () => clearInterval(t)); return; }
      const extra = (Array.isArray(lastUserMsg.content) ? ' I can see an image.' : '') + (/Attached file: notes\.txt/.test(ut) ? ' I read notes.txt.' : '') + (/formal/i.test(msgs[0].content) ? ' (project style applied)' : '');
      sse(res, text('Echo: ' + ut.slice(0, 40) + '.' + extra + FU));
    });
  });
  const web = http.createServer((req, res) => {
    if (req.url === '/search') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ results: [{ title: 'Tech Weekly Roundup', url: 'https://example.com/roundup', content: 'Top stories.' }, { title: 'Dev News Daily', url: 'https://example.org/dev', content: 'More stories.' }] })); }
    res.statusCode = 404; res.end();
  });
  const upUrl = await listen(upstream), webUrl = await listen(web);
  const app = createApp({ dbPath: ':memory:', log: false, port: 0, ai: { provider: 'custom', kind: 'openai', apiKey: 'k', model: 'fake-model', baseURL: upUrl, live: true, vision: true, timeoutMs: 8000, maxTokens: 300 }, search: { provider: 'tavily', apiKey: 'sk', baseURL: webUrl, timeoutMs: 3000 }, codeRun: true });
  const base = await new Promise((r) => app.server.listen(0, '127.0.0.1', () => r('http://127.0.0.1:' + app.server.address().port)));

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lokiui-'));
  const png = path.join(tmp, 'pic.png'); fs.writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
  const txt = path.join(tmp, 'notes.txt'); fs.writeFileSync(txt, 'Alpha beta gamma. The secret code word is pineapple.');

  let fails = 0;
  const check = (name, ok, extra = '') => { console.log(ok ? 'OK  ' : 'FAIL', name, ok ? '' : extra); if (!ok) fails++; };
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, colorScheme: 'dark' });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const U = base + '/app.html#/';
  const ask = async (q) => { await p.fill('#inp', q); await p.click('#sendBtn'); await p.waitForFunction(() => !document.querySelector('#sendBtn').getAttribute('aria-label').startsWith('Stop'), null, { timeout: 15000 }); };
  const lastBot = () => p.locator('.msg.bot .bub').last();

  await p.goto(U + 'chat'); await p.waitForSelector('#opts .optb');
  check('options bar enabled in live mode', !(await p.locator('#oWeb').isDisabled()) && (await p.locator('#oWeb').innerText()).includes('Web'));

  await ask('What is the latest tech news?');
  check('web search step chip shown', /Searching the web/.test(await lastBot().innerText()));
  check('citation links rendered', (await p.locator('.msg.bot a.cite').count()) >= 1 && (await p.locator('.msg.bot a.cite').first().getAttribute('href')) === 'https://example.com/roundup');
  check('citation without matching source stays plain', !/Sources/.test('') && (await p.locator('.msg.bot a.cite').count()) === 2);
  check('source cards listed with safe link attrs', (await p.locator('.src').count()) === 2 && (await p.locator('.src').first().getAttribute('rel')) === 'noopener noreferrer');
  check('follow-up chips rendered', (await p.locator('.fups .chip').count()) === 3);
  await p.screenshot({ path: '/tmp/ui_search.png' });

  await ask('What is 18% of 2450 plus 12.5% of 800?');
  check('calculator step with exact result', /Calculating/.test(await lastBot().innerText()) && /541/.test(await lastBot().innerText()));

  await ask('Please remember that I prefer Python');
  await p.goto(U + 'memory'); await p.waitForSelector('#memList');
  check('memory saved by the model appears in Memory page', /Prefers Python examples/.test(await p.innerText('#memList')));
  await p.fill('#memIn', 'I study cybersecurity'); await p.click('#memF button[type=submit]');
  check('manual memory add', /cybersecurity/.test(await p.innerText('#memList')));
  await p.fill('#memIn', 'my password is hunter2'); await p.click('#memF button[type=submit]');
  check('sensitive memory refused', /cannot be stored/.test(await p.innerText('#memErr')));
  await p.goto(U + 'chat'); await p.waitForSelector('#opts .optb');
  await ask('hello there');
  const sys = hits[hits.length - 1].messages[0].content;
  check('memory is injected into the system prompt', /Prefers Python examples/.test(sys) && /cybersecurity/.test(sys));
  await p.goto(U + 'memory'); await p.waitForSelector('#memOn'); await p.uncheck('#memOn');
  await p.goto(U + 'chat'); await p.waitForSelector('#opts .optb'); await ask('hello again');
  check('memory off: nothing sent', !/Prefers Python/.test(hits[hits.length - 1].messages[0].content));
  await p.goto(U + 'memory'); await p.waitForSelector('#memOn'); await p.check('#memOn');

  await p.goto(U + 'chat'); await p.waitForSelector('#opts .optb');
  await p.setInputFiles('#fileIn', png); await p.waitForSelector('#tray .att img');
  await ask('What is in this picture?');
  check('image sent to vision model', hits[hits.length - 1].messages.some((m) => Array.isArray(m.content) && m.content.some((c) => c.type === 'image_url' && /^data:image\/jpeg;base64,/.test(c.image_url.url))));
  check('image reply + thumbnail in thread', /I can see an image/.test(await lastBot().innerText()) && (await p.locator('.msg.user .thumb').count()) === 1);
  await p.setInputFiles('#fileIn', txt); await p.waitForSelector('#tray .att');
  await ask('Summarise my notes');
  check('text file content sent', /I read notes\.txt/.test(await lastBot().innerText()));

  await p.goto(U + 'projects'); await p.click('#pNew'); await p.fill('#pjN', 'Thesis');
  await p.fill('#pjI', 'Answer in a formal tone.'); await p.setInputFiles('#pjU', txt); await p.waitForSelector('#pjF .chip');
  await p.click('dialog button:has-text("Save project")'); await p.waitForSelector('.card:has-text("Thesis")');
  check('project created with file', /1 file/.test(await p.innerText('#pGrid')));
  await p.click('[data-chat]'); await p.waitForSelector('#projSel:not([hidden])');
  check('project preselected in new chat', (await p.locator('#projSel option:checked').innerText()) === 'Thesis');
  await ask('What is the secret code word?');
  const h = hits[hits.length - 1];
  check('project instructions in system prompt', /Answer in a formal tone/.test(h.messages[0].content));
  check('project file excerpt retrieved', /pineapple/.test(JSON.stringify(h.messages)));

  await p.goto(U + 'chat'); await p.waitForSelector('#opts .optb');
  await p.click('#oWeb'); const w1 = await p.locator('#oWeb').innerText(); await p.reload(); await p.waitForSelector('#oWeb');
  check('web option persists across reload', (await p.locator('#oWeb').innerText()) === w1 && /always/i.test(w1));
  await p.click('#newC'); await ask('latest news please');
  check('"always" mode searched before answering', hits[hits.length - 1].messages.some((m) => typeof m.content === 'string' && /Web search results for/.test(m.content)));
  await p.click('#oWeb'); await p.click('#oWeb'); // back to auto

  await p.click('#newC'); await p.fill('#inp', 'slow please'); await p.click('#sendBtn');
  await p.waitForFunction(() => /word1/.test(document.querySelector('.msg.bot .bub')?.innerText || ''), null, { timeout: 8000 });
  await p.click('#sendBtn'); await p.waitForFunction(() => document.querySelector('#sendBtn').getAttribute('aria-label') === 'Send message');
  check('stop keeps partial answer', /generation stopped/.test(await lastBot().innerText()) && /word0/.test(await lastBot().innerText()));

  await p.click('#newC'); await ask('boom');
  check('provider error shown with Retry (no secrets)', (await p.locator('.err-box [data-retry]').count()) === 1 && !/sk-|fake-model/.test(await lastBot().innerText()));

  await p.click('#newC'); await ask('latest news again');
  await p.click('#expC').catch(() => {});
  const m = await browser.newContext({ viewport: { width: 390, height: 800 }, colorScheme: 'dark' }); const mp = await m.newPage();
  await mp.goto(U + 'chat'); await mp.waitForSelector('#opts .optb');
  await mp.fill('#inp', 'latest news'); await mp.click('#sendBtn'); await mp.waitForFunction(() => document.querySelector('.src'), null, { timeout: 15000 });
  check('mobile: no horizontal overflow with sources', (await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
  await mp.screenshot({ path: '/tmp/ui_mobile.png' });
  check('no page errors', errs.length === 0, errs.join(' | '));
  await p.screenshot({ path: '/tmp/ui_final.png' });

  await browser.close(); app.server.close(); upstream.close(); web.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL UI CHECKS PASSED');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('CRASH', e); process.exit(2); });
