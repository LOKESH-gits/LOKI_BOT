'use strict';
// Validates & normalises structured AI output before it reaches the UI.
const Core = require('../../../public/js/core.js');

function parseJSON(text) {
  let s = String(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) s = s.slice(a, b + 1);
  try { return JSON.parse(s); } catch { return null; }
}
const strArr = (v, max = 12, len = 600) => (Array.isArray(v) ? v.map((x) => String(x == null ? '' : x).trim()).filter(Boolean).slice(0, max).map((x) => x.slice(0, len)) : []);

function validateSummary(o) {
  if (!o || typeof o !== 'object') return null;
  const s = {
    short: String(o.short || '').trim().slice(0, 1500),
    detailed: String(o.detailed || '').trim().slice(0, 8000),
    points: strArr(o.points),
    definitions: (Array.isArray(o.definitions) ? o.definitions : []).map((d) => ({ term: String((d && d.term) || '').trim().slice(0, 100), meaning: String((d && d.meaning) || '').trim().slice(0, 500) })).filter((d) => d.term && d.meaning).slice(0, 12),
    actions: strArr(o.actions),
    notes: String(o.notes || '').trim().slice(0, 8000),
    questions: strArr(o.questions),
  };
  return s.short || s.detailed || s.points.length ? s : null;
}
function validateInterview(o) {
  const arr = o && Array.isArray(o.questions) ? o.questions : null;
  if (!arr) return null;
  const qs = arr.map((q) => ({ question: String((q && (q.question || q.q)) || '').trim().slice(0, 400), tip: String((q && q.tip) || '').trim().slice(0, 300) })).filter((q) => q.question.length > 8).slice(0, 12);
  return qs.length ? qs : null;
}
module.exports = { parseJSON, validateSummary, validateInterview, validateQuiz: Core.validateQuiz };
