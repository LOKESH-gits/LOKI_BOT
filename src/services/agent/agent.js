'use strict';
// The agent loop: model <-> tools, streamed to the client as events. Provider-independent via adapter.turn().
const { createTools } = require('./tools');
const { AIError } = require('../ai/http');

const MAX_STEPS = 6;

function systemPrompt({ date, tz, userName, memory, project, tools, preSearched, noTools }) {
  const parts = [
    `You are LOKI_BOT, a capable, honest AI assistant built by LOKESH B. Today is ${date} (${tz}).`,
    'Be accurate, direct and well structured. Use Markdown (headings, lists, tables, fenced code blocks with a language tag). Match the depth of the answer to the question. If you are unsure or lack information, say so plainly instead of guessing. Never invent facts, quotes, statistics, links or sources.',
  ];
  if (userName) parts.push(`The user's name is ${userName}.`);
  if (tools.length) {
    parts.push(`You can use tools: ${tools.join(', ')}. Use them when they genuinely help, and never describe a tool call you did not make.`);
    if (tools.includes('web_search')) parts.push('For anything that may have changed recently or that you are unsure of (news, prices, versions, people in roles, sports, laws), search the web first, read a page with fetch_url when a snippet is not enough, then answer.');
    if (tools.includes('calculator')) parts.push('Use the calculator for non-trivial arithmetic instead of doing it in your head.');
    if (tools.includes('memory_save')) parts.push('Only call memory_save when the user shares a lasting personal fact or asks you to remember something.');
  } else if (noTools) parts.push('You have no tools available in this reply; answer from your own knowledge and state when something may be out of date.');
  if (preSearched || tools.includes('web_search')) parts.push('When you use information from web results, cite it inline with the source number in square brackets, like [1] or [2][3], matching the numbered sources you were given. Only cite numbers that were provided. Do not add a separate sources list; the app shows it.');
  if (memory && memory.length) parts.push('What you remember about the user (use it naturally when relevant, never recite it unprompted):\n' + memory.map((m) => '- ' + m).join('\n'));
  if (project) parts.push(`The user is working in the project "${project.name}".${project.instructions ? '\nProject instructions (follow them):\n' + project.instructions : ''}`);
  parts.push('End every final reply with exactly one last line in this form: FOLLOWUPS: question one | question two | question three (short follow-up questions the user might ask next). Do not put anything after it.');
  return parts.join('\n\n');
}

function buildMessages(payload) {
  const msgs = payload.messages.map((m, i) => {
    const isLast = i === payload.messages.length - 1;
    let content = m.content;
    for (const f of m.files || []) content += `\n\n[Attached file: ${f.name}]\n${f.text}`;
    if (isLast && payload.context && payload.context.excerpts.length) content += `\n\n[Relevant excerpts from "${payload.context.docName}" in the user's workspace]\n` + payload.context.excerpts.map((e, k) => `(${k + 1}) ${e}`).join('\n');
    return { role: m.role, content, images: isLast ? m.images : undefined };
  });
  return msgs;
}

async function runAgent({ cfg, adapter, search, payload, emit, signal }) {
  const tz = payload.tz || 'UTC';
  const ctx = { sources: [], emit, tz, signal, allow: { web: payload.options.search !== 'off', code: payload.options.code && cfg.codeRun && payload.options.tools, memory: payload.options.memory && payload.options.tools, notes: payload.options.tools } };
  const tools = createTools({ cfg, search, ctx });
  const messages = buildMessages(payload);
  const stepsLog = [];
  let toolsOn = payload.options.tools;
  let preSearched = false;
  let nid = 0;
  const step = async (name, args, fn) => {
    const id = 't' + ++nid;
    emit({ tool: { id, name, label: tools.label(name, args), status: 'running' } });
    const r = await fn();
    emit({ tool: { id, name, label: tools.label(name, args), status: r.isError ? 'error' : 'done', summary: r.summary } });
    stepsLog.push({ name, ok: !r.isError });
    return r;
  };

  /* "Always search" mode: deterministic pre-search so it works even with models that cannot call tools */
  if (payload.options.search === 'always' && search.enabled) {
    const lastUser = messages[messages.length - 1];
    const q = payload.options.query || String(lastUser.content).split('\n')[0].slice(0, 200);
    try {
      const r = await step('web_search', { query: q }, () => tools.run('web_search', { query: q, max_results: 6 }));
      if (!r.isError) {
        preSearched = true;
        const top = ctx.sources.slice(0, 2);
        if (search.provider !== 'tavily') {
          await Promise.all(top.map((s) => step('fetch_url', { url: s.url }, () => tools.run('fetch_url', { url: s.url })).then((x) => { if (!x.isError) r.content += '\n\n--- Page content ---\n' + x.content.slice(0, 5000); })));
        }
        lastUser.content += `\n\n[Web search results for "${q}" — cite as [n]]\n${r.content}`;
      }
    } catch (e) { if (e && e.code === 'aborted') throw e; }
  } else if (payload.options.search === 'always' && !search.enabled) {
    emit({ note: 'search_unavailable' });
  }

  let finalText = '';
  for (let iter = 0; iter < MAX_STEPS; iter++) {
    const defs = toolsOn && iter < MAX_STEPS - 1 ? tools.defs() : [];
    const sys = systemPrompt({ date: new Date().toISOString().slice(0, 10), tz, userName: payload.userName, memory: payload.memory, project: payload.project, tools: defs.map((d) => d.name), preSearched, noTools: !defs.length });
    let turn;
    const onToken = (t) => emit({ t });
    if (finalText && !finalText.endsWith('\n')) emit({ t: '\n\n' });
    try {
      turn = await adapter.turn(cfg.ai, { system: sys, messages, tools: defs, onToken, signal });
    } catch (e) {
      if (e instanceof AIError && e.code === 'bad_request' && defs.length && iter === 0) { // model/provider rejected tool schemas: continue without tools
        toolsOn = false; emit({ note: 'tools_unsupported' });
        turn = await adapter.turn(cfg.ai, { system: systemPrompt({ date: new Date().toISOString().slice(0, 10), tz, userName: payload.userName, memory: payload.memory, project: payload.project, tools: [], preSearched, noTools: true }), messages, tools: [], onToken, signal });
      } else throw e;
    }
    if (turn.text) finalText += (finalText && !finalText.endsWith('\n') ? '\n\n' : '') + turn.text;
    if (!turn.toolCalls.length) break;
    messages.push({ role: 'assistant', content: turn.text, toolCalls: turn.toolCalls });
    for (const tc of turn.toolCalls) {
      const r = await step(tc.name, tc.args, () => tools.run(tc.name, tc.args));
      messages.push({ role: 'tool', toolCallId: tc.id, name: tc.name, content: r.content });
    }
  }
  return { text: finalText, sources: ctx.sources, steps: stepsLog };
}

module.exports = { runAgent, systemPrompt, MAX_STEPS };
