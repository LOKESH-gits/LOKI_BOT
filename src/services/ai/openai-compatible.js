'use strict';
// Adapter for any OpenAI-compatible /chat/completions API (OpenAI, Groq, Gemini-compat, OpenRouter, Ollama, custom).
const { AIError, postJSON, postSSE } = require('./http');

async function complete(cfg, opts) {
  const url = cfg.baseURL.replace(/\/+$/, '') + '/chat/completions';
  const headers = cfg.apiKey ? { authorization: 'Bearer ' + cfg.apiKey } : {};
  const body = {
    model: cfg.model,
    messages: [{ role: 'system', content: opts.system }, ...opts.messages],
    temperature: opts.temperature == null ? 0.6 : opts.temperature,
    max_tokens: opts.maxTokens || cfg.maxTokens,
  };
  if (opts.json) body.response_format = { type: 'json_object' };
  const base = { url, headers, timeoutMs: cfg.timeoutMs, signal: opts.signal };

  if (opts.onToken) {
    body.stream = true;
    let out = '';
    for await (const d of postSSE({ ...base, body })) {
      let j;
      try { j = JSON.parse(d); } catch { continue; }
      const t = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content;
      if (t) { out += t; opts.onToken(t); }
    }
    if (!out.trim()) throw new AIError('empty');
    return out;
  }
  let data;
  try {
    data = await postJSON({ ...base, body });
  } catch (e) {
    if (opts.json && e.code === 'bad_request') { // some providers reject response_format — retry once without it
      delete body.response_format;
      data = await postJSON({ ...base, body });
    } else throw e;
  }
  const text = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (!text || !String(text).trim()) throw new AIError('empty');
  return String(text);
}

/* ---- agent turn: tool calling + vision, streamed ---- */
const dataUrl = (i) => `data:${i.mime};base64,${i.data}`;
function toWire(system, msgs) {
  const out = [{ role: 'system', content: system }];
  for (const m of msgs) {
    if (m.role === 'user') out.push({ role: 'user', content: m.images && m.images.length ? [{ type: 'text', text: m.content }, ...m.images.map((i) => ({ type: 'image_url', image_url: { url: dataUrl(i) } }))] : m.content });
    else if (m.role === 'assistant') {
      const o = { role: 'assistant', content: m.content || null };
      if (m.toolCalls && m.toolCalls.length) o.tool_calls = m.toolCalls.map((t) => ({ id: t.id, type: 'function', function: { name: t.name, arguments: JSON.stringify(t.args || {}) } }));
      out.push(o);
    } else if (m.role === 'tool') out.push({ role: 'tool', tool_call_id: m.toolCallId, content: m.content });
  }
  return out;
}
async function turn(cfg, opts) {
  const url = cfg.baseURL.replace(/\/+$/, '') + '/chat/completions';
  const headers = cfg.apiKey ? { authorization: 'Bearer ' + cfg.apiKey } : {};
  const body = { model: cfg.model, messages: toWire(opts.system, opts.messages), temperature: opts.temperature == null ? 0.5 : opts.temperature, max_tokens: opts.maxTokens || cfg.maxTokens, stream: true };
  if (opts.tools && opts.tools.length) { body.tools = opts.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })); body.tool_choice = 'auto'; }
  let text = '';
  const calls = [];
  for await (const d of postSSE({ url, headers, body, timeoutMs: cfg.timeoutMs, signal: opts.signal })) {
    let j; try { j = JSON.parse(d); } catch { continue; }
    const delta = j.choices && j.choices[0] && j.choices[0].delta;
    if (!delta) continue;
    if (delta.content) { text += delta.content; opts.onToken && opts.onToken(delta.content); }
    for (const tc of delta.tool_calls || []) {
      const i = tc.index == null ? calls.length - 1 : tc.index;
      const c = (calls[i] = calls[i] || { id: '', name: '', raw: '' });
      if (tc.id) c.id = tc.id;
      if (tc.function) { if (tc.function.name) c.name += tc.function.name; if (tc.function.arguments) c.raw += tc.function.arguments; }
    }
  }
  const toolCalls = calls.filter((c) => c && c.name).map((c, k) => { let args = {}; try { args = c.raw ? JSON.parse(c.raw) : {}; } catch { args = { __invalid: true }; } return { id: c.id || 'call_' + k + '_' + Date.now().toString(36), name: c.name, args }; });
  if (!text.trim() && !toolCalls.length) throw new AIError('empty');
  return { text, toolCalls };
}

module.exports = { complete, turn, name: 'openai-compatible' };
