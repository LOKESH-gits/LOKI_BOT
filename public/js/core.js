/* LOKI_BOT core — pure, shared (browser + Node) helpers: safe markdown, highlighting, quiz scoring, streaks. <LB/> LOKESH B */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LokiCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = (p = 'id') => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  /* ---------- syntax highlighting (escape-safe) ---------- */
  const KW = new Set(('const let var function return if else for while do class new import export from async await try catch finally throw switch case break continue default typeof instanceof this null undefined true false of in yield extends super static ' +
    'def elif lambda None True False and or not is pass with as raise global self print ' +
    'int void float double char string bool boolean public private protected final struct enum interface package namespace using include ' +
    'select from where insert into values update delete create table join on group by order limit having distinct primary key foreign references null not ' +
    'echo fi then done').split(' '));
  function highlight(code, lang) {
    lang = String(lang || '').toLowerCase();
    const hash = /^(py|python|sh|bash|shell|yaml|yml|ruby|rb)$/.test(lang);
    const sql = lang === 'sql';
    const comment = hash ? '#.*' : sql ? '--.*|\\/\\*[\\s\\S]*?\\*\\/' : '\\/\\/.*|\\/\\*[\\s\\S]*?\\*\\/';
    const re = new RegExp('(' + comment + ')|("(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\'|`(?:\\\\.|[^`\\\\])*`)|\\b(\\d+(?:\\.\\d+)?)\\b|\\b([A-Za-z_]\\w*)(\\s*\\()?', 'g');
    let out = '', last = 0, m;
    while ((m = re.exec(code))) {
      out += esc(code.slice(last, m.index));
      if (m[1]) out += '<span class="tk-c">' + esc(m[1]) + '</span>';
      else if (m[2]) out += '<span class="tk-s">' + esc(m[2]) + '</span>';
      else if (m[3]) out += '<span class="tk-n">' + esc(m[3]) + '</span>';
      else if (m[4]) {
        const w = m[4];
        if (KW.has(sql ? w.toLowerCase() : w)) out += '<span class="tk-k">' + esc(w) + '</span>' + esc(m[5] || '');
        else if (m[5]) out += '<span class="tk-f">' + esc(w) + '</span>' + esc(m[5]);
        else out += esc(w);
      }
      last = re.lastIndex;
      if (m[0].length === 0) re.lastIndex++;
    }
    return out + esc(code.slice(last));
  }

  /* ---------- safe markdown → HTML (escape first, then format) ---------- */
  function inline(s) {
    const codes = [];
    s = s.replace(/`([^`\n]+)`/g, (_, c) => { codes.push(c); return '\u0001' + (codes.length - 1) + '\u0001'; });
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1<em>$2</em>')
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)"'<>]+|mailto:[^\s)"'<>]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    return s.replace(/\u0001(\d+)\u0001/g, (_, i) => '<code>' + codes[i] + '</code>');
  }
  function codeBlock(lang, src) {
    const l = esc((lang || 'text').slice(0, 20));
    return '<div class="code"><div class="code-h"><span>' + l + '</span><button type="button" class="code-copy" data-act="copy-code" aria-label="Copy code">Copy</button></div><pre><code>' + highlight(src.replace(/\n$/, ''), lang) + '</code></pre></div>';
  }
  function mdToHtml(md) {
    md = String(md == null ? '' : md).replace(/\r\n?/g, '\n');
    const blocks = [];
    let text = md.replace(/```([\w+-]*)[ \t]*\n([\s\S]*?)```/g, (_, l, c) => { blocks.push(codeBlock(l, c)); return '\n\u0002' + (blocks.length - 1) + '\u0002\n'; });
    text = text.replace(/```([\w+-]*)[ \t]*\n([\s\S]*)$/, (_, l, c) => { blocks.push(codeBlock(l, c)); return '\n\u0002' + (blocks.length - 1) + '\u0002\n'; }); // unfinished fence while streaming
    text = esc(text);
    const lines = text.split('\n');
    const out = [];
    let i = 0;
    const isBlockStart = (l) => /^(#{1,5}\s|\s*[-*+]\s+|\s*\d+[.)]\s+|&gt;|-{3,}\s*$|\u0002\d+\u0002|\s*\|)/.test(l);
    while (i < lines.length) {
      const l = lines[i];
      let m;
      if (/^\s*$/.test(l)) { i++; continue; }
      if ((m = l.match(/^\u0002(\d+)\u0002$/))) { out.push(blocks[+m[1]]); i++; continue; }
      if ((m = l.match(/^(#{1,5})\s+(.*)$/))) { const n = Math.min(m[1].length + 1, 5); out.push('<h' + n + '>' + inline(m[2]) + '</h' + n + '>'); i++; continue; }
      if (/^-{3,}\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
      if (/^&gt;/.test(l)) {
        const q = [];
        while (i < lines.length && /^&gt;/.test(lines[i])) q.push(lines[i++].replace(/^&gt;\s?/, ''));
        out.push('<blockquote>' + q.map(inline).join('<br>') + '</blockquote>');
        continue;
      }
      if (/^\s*\|/.test(l) && i + 1 < lines.length && /^\s*\|?[\s:|-]*-[\s:|-]*\|?\s*$/.test(lines[i + 1])) {
        const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        const head = cells(l);
        i += 2;
        const rows = [];
        while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(cells(lines[i++]));
        out.push('<div class="tbl"><table><thead><tr>' + head.map((c) => '<th>' + inline(c) + '</th>').join('') + '</tr></thead><tbody>' +
          rows.map((r) => '<tr>' + r.map((c) => '<td>' + inline(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>');
        continue;
      }
      if (/^\s*[-*+]\s+/.test(l) || /^\s*\d+[.)]\s+/.test(l)) {
        const ordered = /^\s*\d+[.)]\s+/.test(l);
        const re = ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*+]\s+/;
        const items = [];
        while (i < lines.length && re.test(lines[i])) items.push(lines[i++].replace(re, ''));
        const tag = ordered ? 'ol' : 'ul';
        out.push('<' + tag + '>' + items.map((t) => '<li>' + inline(t) + '</li>').join('') + '</' + tag + '>');
        continue;
      }
      const p = [];
      while (i < lines.length && !/^\s*$/.test(lines[i]) && (p.length === 0 || !isBlockStart(lines[i]))) p.push(lines[i++]);
      out.push('<p>' + p.map(inline).join('<br>') + '</p>');
    }
    return out.join('\n');
  }
  const stripMd = (s) => String(s).replace(/```[\s\S]*?```/g, ' ').replace(/[#>*_`|]/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();

  /* ---------- follow-ups ---------- */
  function splitFollowups(text) {
    const m = String(text).match(/\n?\s*FOLLOWUPS:\s*(.*)$/is);
    if (!m) return { text: String(text).trim(), followups: [] };
    const followups = m[1].split('|').map((s) => s.replace(/^[\s\-*\d.]+/, '').trim()).filter((s) => s.length > 3).slice(0, 4);
    return { text: String(text).slice(0, m.index).trim(), followups };
  }
  const hideFollowups = (t) => String(t).replace(/\n?\s*FOLLOWUPS:[\s\S]*$/i, '').replace(/\n?\s*FOLLOWUP?S?$/i, '');

  /* ---------- quiz: validation & scoring ---------- */
  function normType(t) {
    t = String(t || '').toLowerCase().replace(/[\s_-]+/g, '');
    if (/^(mcq|multiplechoice|multiple|choice)$/.test(t)) return 'mcq';
    if (/^(tf|truefalse|boolean|trueorfalse)$/.test(t)) return 'tf';
    if (/^(short|shortanswer|text|fillblank|open)$/.test(t)) return 'short';
    return null;
  }
  function validateQuiz(input, { count, type } = {}) {
    const errors = [];
    let arr = Array.isArray(input) ? input : input && Array.isArray(input.questions) ? input.questions : null;
    if (!arr) return { ok: false, questions: [], errors: ['Response has no questions array.'] };
    const questions = [];
    arr.forEach((q, idx) => {
      if (!q || typeof q !== 'object') return errors.push('Q' + (idx + 1) + ': not an object');
      let t = normType(q.type) || (Array.isArray(q.options) ? 'mcq' : typeof q.answer === 'boolean' ? 'tf' : 'short');
      const question = String(q.question || q.q || '').trim();
      if (question.length < 5 || question.length > 600) return errors.push('Q' + (idx + 1) + ': bad question text');
      const explanation = String(q.explanation || '').trim().slice(0, 800);
      if (t === 'mcq') {
        const options = (Array.isArray(q.options) ? q.options : []).map((o) => String(o).trim()).filter(Boolean);
        if (options.length < 2 || options.length > 6 || new Set(options.map((o) => o.toLowerCase())).size !== options.length) return errors.push('Q' + (idx + 1) + ': bad options');
        let a = q.answer;
        if (typeof a === 'string' && /^[A-Fa-f]$/.test(a.trim())) a = a.trim().toUpperCase().charCodeAt(0) - 65;
        else if (typeof a === 'string' && /^\d+$/.test(a.trim())) a = Number(a.trim());
        else if (typeof a === 'string') a = options.findIndex((o) => o.toLowerCase() === a.trim().toLowerCase());
        if (!Number.isInteger(a) || a < 0 || a >= options.length) return errors.push('Q' + (idx + 1) + ': answer not in options');
        questions.push({ type: 'mcq', question, options, answer: a, explanation });
      } else if (t === 'tf') {
        let a = q.answer;
        if (typeof a === 'string') a = /^(true|t|yes)$/i.test(a.trim()) ? true : /^(false|f|no)$/i.test(a.trim()) ? false : null;
        if (typeof a !== 'boolean') return errors.push('Q' + (idx + 1) + ': true/false answer missing');
        questions.push({ type: 'tf', question, answer: a, explanation });
      } else {
        const a = String(q.answer == null ? '' : q.answer).trim();
        if (!a || a.length > 300) return errors.push('Q' + (idx + 1) + ': short answer missing');
        questions.push({ type: 'short', question, answer: a, explanation });
      }
    });
    let qs = questions;
    if (type && type !== 'mixed') qs = qs.filter((q) => q.type === type);
    if (count) qs = qs.slice(0, count);
    return { ok: qs.length > 0, questions: qs, errors, partial: !!count && qs.length < count };
  }

  const STOP = new Set('a an the of and or to in on is are was were be for with as by at it this that from its into which'.split(' '));
  const normTokens = (s) => String(s).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  const stem = (w) => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w);
  function gradeShort(user, expected) {
    const u = normTokens(user), e = normTokens(expected);
    if (!u.length || !e.length) return false;
    if (u.join(' ') === e.join(' ')) return true;
    const key = e.filter((w) => !STOP.has(w));
    if (!key.length) return false;
    const us = new Set(u.map(stem));
    return key.filter((w) => us.has(stem(w))).length / key.length >= 0.6;
  }
  function scoreQuiz(questions, answers) {
    let correct = 0, unanswered = 0;
    const byType = { mcq: [0, 0], tf: [0, 0], short: [0, 0] };
    const details = questions.map((q, i) => {
      const a = answers[i];
      const answered = !(a === undefined || a === null || (typeof a === 'string' && !a.trim()));
      let ok = false;
      if (!answered) unanswered++;
      else if (q.type === 'mcq') ok = a === q.answer;
      else if (q.type === 'tf') ok = a === q.answer;
      else ok = gradeShort(a, q.answer);
      if (ok) correct++;
      byType[q.type][1]++;
      if (ok) byType[q.type][0]++;
      return { index: i, correct: ok, answered, user: a, expected: q.answer };
    });
    const total = questions.length;
    return { correct, total, unanswered, percent: total ? Math.round((correct / total) * 100) : 0, byType, details };
  }

  /* ---------- dates & streaks (timezone-safe: local calendar day keys, day numbers via UTC arithmetic) ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const dateKey = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const dayNum = (k) => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
  function computeStreak(keys, today) {
    today = today || dateKey();
    const days = [...new Set(keys)].filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).map(dayNum).sort((a, b) => a - b);
    if (!days.length) return { current: 0, longest: 0, activeToday: false };
    let longest = 1, run = 1;
    for (let i = 1; i < days.length; i++) { run = days[i] - days[i - 1] === 1 ? run + 1 : 1; longest = Math.max(longest, run); }
    const t = dayNum(today), last = days[days.length - 1];
    let current = 0;
    if (last === t || last === t - 1) {
      current = 1;
      for (let i = days.length - 2; i >= 0 && days[i + 1] - days[i] === 1; i--) current++;
    }
    return { current, longest, activeToday: last === t };
  }

  /* ---------- text chunking ---------- */
  function splitChunks(text, size = 6000, overlap = 200) {
    text = String(text).trim();
    if (text.length <= size) return text ? [text] : [];
    const chunks = [];
    let pos = 0;
    while (pos < text.length) {
      let end = Math.min(pos + size, text.length);
      if (end < text.length) {
        const cut = Math.max(text.lastIndexOf('\n\n', end), text.lastIndexOf('. ', end));
        if (cut > pos + size * 0.5) end = cut + 1;
      }
      chunks.push(text.slice(pos, end).trim());
      if (end >= text.length) break;
      pos = Math.max(end - overlap, pos + 1);
    }
    return chunks;
  }
  const fmtDuration = (s) => pad(Math.floor(s / 60)) + ':' + pad(s % 60);

  return { esc, uid, highlight, mdToHtml, stripMd, splitFollowups, hideFollowups, validateQuiz, gradeShort, scoreQuiz, dateKey, dayNum, computeStreak, splitChunks, fmtDuration, normTokens };
});
