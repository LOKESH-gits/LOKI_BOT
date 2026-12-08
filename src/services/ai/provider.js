'use strict';
// Provider-independent AI service: picks the live adapter (or the demo provider), builds prompts, validates output.
const Core = require('../../../public/js/core.js');
const prompts = require('./prompts');
const V = require('./response-validator');
const demo = require('./demo-provider');
const openai = require('./openai-compatible');
const anthropic = require('./anthropic');
const { AIError } = require('./http');
const { HttpError } = require('../../http-utils');
const { runAgent } = require('../agent/agent');
const { createSearch } = require('../agent/search');

const MAX_CHUNKS = 10, CHUNK_SIZE = 7000;

function createAIService(cfg) {
  const live = cfg.ai.live;
  const adapter = cfg.ai.kind === 'anthropic' ? anthropic : openai;
  const info = () => (live ? { mode: 'live', provider: cfg.ai.provider, model: cfg.ai.model } : { mode: 'demo', provider: 'demo', model: 'loki-demo-engine' });
  const call = (opts) => adapter.complete(cfg.ai, opts);
  const search = createSearch(cfg);
  const agent = (payload, { emit, signal }) => runAgent({ cfg, adapter, search, payload, emit, signal });

  async function jsonCall(built, validate, signal) {
    let lastText = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      const msgs = attempt === 0 ? built.messages : [...built.messages, { role: 'assistant', content: lastText.slice(0, 2000) }, { role: 'user', content: 'That was not valid JSON for the required schema. Reply again with ONLY the corrected JSON object.' }];
      lastText = await call({ ...built, messages: msgs, signal });
      const ok = validate(V.parseJSON(lastText));
      if (ok) return ok;
    }
    throw new AIError('invalid_output');
  }

  async function summarizeLive(p, signal) {
    let text = p.text.trim(), coverage = 100, chunksUsed = 1, chunksTotal = 1;
    if (text.length > CHUNK_SIZE * 1.4) {
      let chunks = Core.splitChunks(text, CHUNK_SIZE, 200);
      chunksTotal = chunks.length;
      if (chunks.length > MAX_CHUNKS) { // evenly sample so the whole document is represented
        const step = chunks.length / MAX_CHUNKS;
        chunks = Array.from({ length: MAX_CHUNKS }, (_, i) => chunks[Math.floor(i * step)]);
      }
      chunksUsed = chunks.length;
      coverage = Math.round((chunksUsed / chunksTotal) * 100);
      const parts = [];
      for (let i = 0; i < chunks.length; i++) { const b = prompts.summarizeChunk(chunks[i], i + 1, chunks.length); parts.push(await call({ ...b, signal })); }
      text = parts.map((x, i) => `[Part ${i + 1}]\n${x}`).join('\n\n');
    }
    const result = await jsonCall(prompts.build('summarize', { ...p, text }), V.validateSummary, signal);
    return { ...result, chunks: { total: chunksTotal, used: chunksUsed, coveragePercent: coverage } };
  }

  async function run(kind, p, { signal, onToken, forceDemo } = {}) {
    if (!live || forceDemo) {
      const r = demo.run(kind, p);
      return { ...r, ...{ mode: 'demo', provider: 'demo', model: 'loki-demo-engine' } };
    }
    const meta = info();
    let out;
    if (kind === 'chat' || kind === 'study' || kind === 'content' || (kind === 'career' && p.task !== 'interview_questions')) {
      const raw = await call({ ...prompts.build(kind, p), signal, onToken: kind === 'chat' || kind === 'study' ? onToken : undefined });
      out = kind === 'chat' || kind === 'study' ? Core.splitFollowups(raw) : { text: raw.trim() };
    } else if (kind === 'summarize') {
      out = await summarizeLive(p, signal);
    } else if (kind === 'quiz') {
      const b = prompts.build('quiz', p);
      const qs = await jsonCall(b, (o) => { const v = Core.validateQuiz(o, { count: p.count, type: p.type }); return v.ok ? v : null; }, signal);
      out = { questions: qs.questions, partial: qs.partial };
    } else if (kind === 'career') {
      out = { questions: await jsonCall(prompts.build('career', p), V.validateInterview, signal) };
    } else throw new HttpError(400, 'Unknown tool.', 'bad_request');
    return { ...out, ...meta };
  }
  const capabilities = () => ({ agent: live, vision: live && !!cfg.ai.vision, search: search.enabled ? search.provider : 'none', code: live && !!cfg.codeRun });
  return { info, run, live, agent, search, capabilities };
}

module.exports = { createAIService };
