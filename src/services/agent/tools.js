'use strict';
// Tool registry for the agent. Each tool returns plain text for the model plus a short UI summary.
const { calc, fmt } = require('./calc');
const { fetchText } = require('./net');
const { htmlToText } = require('./html');
const { runJS } = require('./sandbox');

const clip = (s, n) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) + '\n…[truncated]' : s; };
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

/** ctx: { sources:[], emit(ev), tz, signal, allow:{web,code,memory,notes}, cfg } */
function createTools({ cfg, search, ctx }) {
  const addSource = (r) => {
    let i = ctx.sources.findIndex((s) => s.url === r.url);
    if (i < 0) { ctx.sources.push({ n: ctx.sources.length + 1, title: r.title || host(r.url), url: r.url, snippet: (r.snippet || '').slice(0, 300), host: host(r.url) }); i = ctx.sources.length - 1; }
    return ctx.sources[i].n;
  };

  const T = {
    web_search: {
      enabled: () => ctx.allow.web && search.enabled,
      description: 'Search the web for current or factual information. Returns numbered results; cite them as [n]. Use for news, prices, recent events, anything you are not certain about.',
      parameters: { type: 'object', properties: { query: { type: 'string', description: 'A concise search query' }, max_results: { type: 'integer', description: '1-8, default 5' } }, required: ['query'] },
      label: (a) => 'Searching the web: ' + clip(a.query, 80),
      async run(a) {
        const rs = await search.search(a.query, { max: a.max_results || 5, signal: ctx.signal });
        if (!rs.length) return { content: 'No results found. Try different keywords.', summary: 'No results' };
        const lines = rs.map((r) => `[${addSource(r)}] ${r.title}\n${r.url}\n${r.snippet}`);
        ctx.emit({ sources: ctx.sources });
        return { content: lines.join('\n\n'), summary: `${rs.length} result${rs.length > 1 ? 's' : ''}` };
      },
    },
    fetch_url: {
      enabled: () => ctx.allow.web,
      description: 'Open a web page and read its text. Use after web_search to read a result in full, or when the user gives a URL. Cite as [n].',
      parameters: { type: 'object', properties: { url: { type: 'string', description: 'Full http(s) URL' } }, required: ['url'] },
      label: (a) => 'Reading ' + host(String(a.url || '')),
      async run(a) {
        const r = await fetchText(String(a.url || ''), { allowPrivate: cfg.allowPrivateFetch, signal: ctx.signal });
        const isHtml = /html|xml/.test(r.contentType) || /^\s*<(!doctype|html)/i.test(r.body);
        const { title, text } = isHtml ? htmlToText(r.body, 12000) : { title: '', text: clip(r.body, 12000) };
        if (!text.trim()) return { content: 'The page had no readable text.', summary: 'No text' };
        const n = addSource({ url: r.url, title: title || host(r.url), snippet: text.slice(0, 200) });
        ctx.emit({ sources: ctx.sources });
        return { content: `[${n}] ${title || host(r.url)}\n${r.url}\n\n${text}`, summary: `${text.length.toLocaleString()} characters` };
      },
    },
    calculator: {
      enabled: () => true,
      description: 'Evaluate a math expression exactly (supports + - * / ^ % parentheses, sqrt, sin, cos, tan, ln, log, abs, round, min, max, pi, e). Use for any non-trivial arithmetic.',
      parameters: { type: 'object', properties: { expression: { type: 'string' } }, required: ['expression'] },
      label: (a) => 'Calculating ' + clip(a.expression, 60),
      async run(a) { const v = calc(a.expression); return { content: `${a.expression} = ${fmt(v)}`, summary: '= ' + fmt(v) }; },
    },
    get_datetime: {
      enabled: () => true,
      description: 'Get the current date and time.',
      parameters: { type: 'object', properties: {} },
      label: () => 'Checking the date and time',
      async run() {
        let s; try { s = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeStyle: 'long', timeZone: ctx.tz || 'UTC' }).format(new Date()); } catch { s = new Date().toISOString(); }
        return { content: s, summary: s };
      },
    },
    run_code: {
      enabled: () => ctx.allow.code,
      description: 'Run synchronous JavaScript in an isolated sandbox (no network, no files, no timers) to compute results, test logic or process data. Print with console.log; the last expression value is returned.',
      parameters: { type: 'object', properties: { code: { type: 'string' } }, required: ['code'] },
      label: () => 'Running code',
      async run(a) {
        const r = await runJS(String(a.code || ''));
        const parts = [];
        if (r.stdout) parts.push('stdout:\n' + r.stdout);
        if (r.ok && r.value != null) parts.push('result: ' + r.value);
        if (!r.ok) parts.push('error: ' + r.error);
        return { content: parts.join('\n') || '(no output)', summary: r.ok ? 'Done' : 'Error: ' + clip(r.error, 60), isError: !r.ok };
      },
    },
    memory_save: {
      enabled: () => ctx.allow.memory,
      description: 'Save a durable fact about the user (name, preferences, goals, ongoing projects) to long-term memory, but only when the user clearly shares it or asks you to remember it. Never save secrets, passwords or payment details.',
      parameters: { type: 'object', properties: { fact: { type: 'string', description: 'One short third-person fact, e.g. "Prefers Python examples"' } }, required: ['fact'] },
      label: () => 'Saving to memory',
      async run(a) {
        const f = String(a.fact || '').trim().slice(0, 300);
        if (f.length < 3) return { content: 'Nothing to save.', summary: 'Skipped', isError: true };
        if (/(password|passcode|api[_ -]?key|secret|credit card|card number|\b\d{12,19}\b)/i.test(f)) return { content: 'Refused: sensitive data is never stored in memory.', summary: 'Refused', isError: true };
        ctx.emit({ memory: { op: 'add', text: f } });
        return { content: 'Saved to memory.', summary: clip(f, 70) };
      },
    },
    memory_forget: {
      enabled: () => ctx.allow.memory,
      description: 'Remove a remembered fact when the user asks you to forget it.',
      parameters: { type: 'object', properties: { fact: { type: 'string', description: 'Text identifying the fact to remove' } }, required: ['fact'] },
      label: () => 'Updating memory',
      async run(a) { ctx.emit({ memory: { op: 'forget', text: String(a.fact || '').slice(0, 300) } }); return { content: 'Requested removal from memory.', summary: 'Forgotten' }; },
    },
    save_note: {
      enabled: () => ctx.allow.notes,
      description: 'Save a note to the user\'s Knowledge Base when they ask you to save or keep something.',
      parameters: { type: 'object', properties: { title: { type: 'string' }, content: { type: 'string', description: 'Markdown content' } }, required: ['title', 'content'] },
      label: (a) => 'Saving note: ' + clip(a.title, 50),
      async run(a) {
        const title = String(a.title || '').trim().slice(0, 120), content = String(a.content || '').trim().slice(0, 20000);
        if (!title || !content) return { content: 'A title and content are required.', summary: 'Skipped', isError: true };
        ctx.emit({ note: { title, content } });
        return { content: 'Note saved to the Knowledge Base.', summary: title };
      },
    },
  };

  return {
    names: () => Object.keys(T).filter((k) => T[k].enabled()),
    defs: () => Object.entries(T).filter(([, t]) => t.enabled()).map(([name, t]) => ({ name, description: t.description, parameters: t.parameters })),
    has: (n) => !!T[n] && T[n].enabled(),
    label: (n, a) => (T[n] ? T[n].label(a || {}) : n),
    async run(name, args) {
      const t = T[name];
      if (!t || !t.enabled()) return { content: `Tool "${name}" is not available.`, summary: 'Unavailable', isError: true };
      if (args && args.__invalid) return { content: 'The tool arguments were not valid JSON. Try again with valid arguments.', summary: 'Bad arguments', isError: true };
      try { const r = await t.run(args || {}); return { ...r, content: clip(r.content, 14000) }; }
      catch (e) {
        if (e && e.code === 'aborted') throw e;
        const msg = e && e.message ? String(e.message).slice(0, 200) : 'Tool failed';
        return { content: 'Error: ' + msg, summary: clip(msg, 80), isError: true };
      }
    },
    addSource,
  };
}
module.exports = { createTools };
