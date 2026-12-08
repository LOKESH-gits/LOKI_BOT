'use strict';
// Adapter for Anthropic's Messages API (different request/response shape from OpenAI).
const { AIError, postJSON, postSSE } = require('./http');

async function complete(cfg, opts) {
  const url = cfg.baseURL.replace(/\/+$/, '') + '/v1/messages';
  const headers = { 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01' };
  const body = {
    model: cfg.model,
    max_tokens: opts.maxTokens || cfg.maxTokens,
    temperature: opts.temperature == null ? 0.6 : opts.temperature,
    system: opts.system + (opts.json ? '\n\nRespond with a single valid JSON object only, no prose.' : ''),
    messages: opts.messages,
  };
  const base = { url, headers, timeoutMs: cfg.timeoutMs, signal: opts.signal };
  if (opts.onToken) {
    body.stream = true;
    let out = '';
    for await (const d of postSSE({ ...base, body })) {
      let j;
      try { j = JSON.parse(d); } catch { continue; }
      if (j.type === 'content_block_delta' && j.delta && j.delta.text) { out += j.delta.text; opts.onToken(j.delta.text); }
    }
    if (!out.trim()) throw new AIError('empty');
    return out;
  }
  const data = await postJSON({ ...base, body });
  const text = data && Array.isArray(data.content) ? data.content.filter((b) => b.type === 'text').map((b) => b.text).join('') : '';
  if (!text.trim()) throw new AIError('empty');
  return text;
}

/* ---- agent turn: tool use + vision, streamed ---- */
function toWire(msgs) {
  const out = [];
  const push = (role, blocks) => { const last = out[out.length - 1]; if (last && last.role === role) last.content.push(...blocks); else out.push({ role, content: blocks }); };
  for (const m of msgs) {
    if (m.role === 'user') push('user', [...(m.images || []).map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.mime, data: i.data } })), { type: 'text', text: m.content || '(no text)' }]);
    else if (m.role === 'assistant') push('assistant', [...(m.content && m.content.trim() ? [{ type: 'text', text: m.content }] : []), ...(m.toolCalls || []).map((t) => ({ type: 'tool_use', id: t.id, name: t.name, input: t.args || {} }))]);
    else if (m.role === 'tool') push('user', [{ type: 'tool_result', tool_use_id: m.toolCallId, content: m.content }]);
  }
  return out;
}
async function turn(cfg, opts) {
  const url = cfg.baseURL.replace(/\/+$/, '') + '/v1/messages';
  const headers = { 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01' };
  const body = { model: cfg.model, max_tokens: opts.maxTokens || cfg.maxTokens, temperature: opts.temperature == null ? 0.5 : opts.temperature, system: opts.system, messages: toWire(opts.messages), stream: true };
  if (opts.tools && opts.tools.length) body.tools = opts.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
  let text = '';
  const blocks = {};
  for await (const d of postSSE({ url, headers, body, timeoutMs: cfg.timeoutMs, signal: opts.signal })) {
    let j; try { j = JSON.parse(d); } catch { continue; }
    if (j.type === 'content_block_start' && j.content_block && j.content_block.type === 'tool_use') blocks[j.index] = { id: j.content_block.id, name: j.content_block.name, raw: '' };
    else if (j.type === 'content_block_delta' && j.delta) {
      if (j.delta.type === 'text_delta' && j.delta.text) { text += j.delta.text; opts.onToken && opts.onToken(j.delta.text); }
      else if (j.delta.type === 'input_json_delta' && blocks[j.index]) blocks[j.index].raw += j.delta.partial_json || '';
    }
  }
  const toolCalls = Object.values(blocks).map((b) => { let args = {}; try { args = b.raw ? JSON.parse(b.raw) : {}; } catch { args = { __invalid: true }; } return { id: b.id, name: b.name, args }; });
  if (!text.trim() && !toolCalls.length) throw new AIError('empty');
  return { text, toolCalls };
}

module.exports = { complete, turn, name: 'anthropic' };
