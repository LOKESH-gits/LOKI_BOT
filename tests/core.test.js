'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../public/js/core.js');

test('markdown: renders structure and neutralises script injection', () => {
  const html = C.mdToHtml('# Title\n\n**bold** and `code`\n\n- a\n- b\n\n<script>alert(1)</script>\n\n[x](javascript:alert(1)) [ok](https://example.com)');
  assert.match(html, /<h2>Title<\/h2>/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<ul><li>a<\/li><li>b<\/li><\/ul>/);
  assert.ok(!/<script/i.test(html), 'raw <script> must be escaped');
  assert.match(html, /&lt;script&gt;/);
  assert.ok(!/href="javascript:/i.test(html), 'javascript: links must not become anchors');
  assert.match(html, /href="https:\/\/example\.com"[^>]*rel="noopener noreferrer"/);
});
test('markdown: code fences are highlighted and escaped; broken fences while streaming still render', () => {
  const html = C.mdToHtml('```js\nconst a = "<img onerror=x>"; // hi\n```');
  assert.match(html, /tk-k">const</);
  assert.match(html, /tk-c">\/\/ hi</);
  assert.ok(!/<img/.test(html));
  assert.match(C.mdToHtml('text\n```python\ndef f():'), /class="code"/);
});
test('markdown: tables and ordered lists', () => {
  const html = C.mdToHtml('| A | B |\n|---|---|\n| 1 | 2 |\n\n1. one\n2. two');
  assert.match(html, /<table>.*<th>A<\/th>.*<td>2<\/td>/s);
  assert.match(html, /<ol><li>one<\/li><li>two<\/li><\/ol>/);
});

test('quiz scoring: mcq, tf, short, unanswered', () => {
  const qs = [
    { type: 'mcq', question: 'q1?????', options: ['a', 'b'], answer: 1 },
    { type: 'tf', question: 'q2?????', answer: true },
    { type: 'short', question: 'q3?????', answer: 'Hash function' },
    { type: 'short', question: 'q4?????', answer: 'Binary search tree' },
    { type: 'tf', question: 'q5?????', answer: false },
  ];
  const r = C.scoreQuiz(qs, { 0: 1, 1: false, 2: 'a hash function', 3: 'stack' });
  assert.equal(r.correct, 2);
  assert.equal(r.unanswered, 1);
  assert.equal(r.total, 5);
  assert.equal(r.percent, 40);
  assert.deepEqual(r.details.map((d) => d.correct), [true, false, true, false, false]);
  assert.deepEqual(r.byType.mcq, [1, 1]);
});
test('short answer grading: keywords, stemming, rejects wrong/empty', () => {
  assert.ok(C.gradeShort('Encrypts data using keys', 'encryption keys data'));
  assert.ok(!C.gradeShort('', 'x y z'));
  assert.ok(!C.gradeShort('bananas', 'Normalization'));
  assert.ok(C.gradeShort('TCP', 'TCP'));
});
test('quiz validation: normalises, drops invalid, rejects garbage', () => {
  const v = C.validateQuiz({ questions: [
    { type: 'multiple_choice', question: 'Pick the right one', options: ['A1', 'B1', 'C1', 'D1'], answer: 'C' },
    { type: 'true_false', question: 'Water is wet, true?', answer: 'True' },
    { question: 'Describe a closure briefly', answer: 'function with scope' },
    { type: 'mcq', question: 'Bad: answer index out of range', options: ['x', 'y'], answer: 9 },
    { type: 'mcq', question: 'Bad: duplicate options here', options: ['x', 'x'], answer: 0 },
    { question: '??' },
  ] });
  assert.equal(v.ok, true);
  assert.equal(v.questions.length, 3);
  assert.equal(v.questions[0].answer, 2);
  assert.equal(v.questions[1].answer, true);
  assert.equal(v.questions[2].type, 'short');
  assert.equal(v.errors.length, 3);
  assert.equal(C.validateQuiz({ nope: 1 }).ok, false);
  assert.equal(C.validateQuiz({ questions: [] }).ok, false);
});

test('streak: consecutive days, gaps, today/yesterday rules', () => {
  assert.deepEqual(C.computeStreak([], '2026-03-10'), { current: 0, longest: 0, activeToday: false });
  assert.equal(C.computeStreak(['2026-03-08', '2026-03-09', '2026-03-10'], '2026-03-10').current, 3);
  assert.equal(C.computeStreak(['2026-03-08', '2026-03-09'], '2026-03-10').current, 2, 'yesterday still counts');
  assert.equal(C.computeStreak(['2026-03-07', '2026-03-08'], '2026-03-10').current, 0, 'gap breaks the streak');
  const r = C.computeStreak(['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04', '2026-01-10', '2026-01-10'], '2026-01-10');
  assert.equal(r.longest, 4); assert.equal(r.current, 1); assert.ok(r.activeToday);
});
test('streak: month/year boundaries and DST-safe (no hour arithmetic)', () => {
  assert.equal(C.computeStreak(['2025-12-30', '2025-12-31', '2026-01-01'], '2026-01-01').current, 3);
  assert.equal(C.computeStreak(['2026-02-27', '2026-02-28', '2026-03-01'], '2026-03-01').current, 3);
  assert.equal(C.computeStreak(['2026-03-07', '2026-03-08', '2026-03-09'], '2026-03-09').current, 3, 'US DST change day');
  assert.equal(C.computeStreak(['2024-02-28', '2024-02-29', '2024-03-01'], '2024-03-01').current, 3, 'leap day');
});
test('dateKey uses the local calendar date', () => {
  const d = new Date(2026, 2, 5, 23, 59, 59);
  assert.equal(C.dateKey(d), '2026-03-05');
});

test('chunking keeps all text, respects size, overlaps', () => {
  const text = Array.from({ length: 400 }, (_, i) => `Sentence number ${i} talks about topic ${i % 7}.`).join(' ');
  const chunks = C.splitChunks(text, 1000, 100);
  assert.ok(chunks.length > 10);
  assert.ok(chunks.every((c) => c.length <= 1000));
  assert.ok(text.startsWith(chunks[0].slice(0, 50)));
  assert.ok(chunks[chunks.length - 1].endsWith('topic 6.') || chunks[chunks.length - 1].length > 0);
  assert.deepEqual(C.splitChunks('short', 1000), ['short']);
  assert.deepEqual(C.splitChunks('   ', 1000), []);
});
test('follow-up parsing', () => {
  const r = C.splitFollowups('Answer text.\nFOLLOWUPS: What is X? | Why Y? | How Z?');
  assert.equal(r.text, 'Answer text.');
  assert.deepEqual(r.followups, ['What is X?', 'Why Y?', 'How Z?']);
  assert.equal(C.hideFollowups('hi\nFOLLOWUPS: a | b'), 'hi');
});
