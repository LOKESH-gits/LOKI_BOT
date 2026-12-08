'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../public/js/demo-engine.js');
const C = require('../public/js/core.js');

const DOC = `Photosynthesis is the process by which plants convert light energy into chemical energy. Chlorophyll is a green pigment that absorbs light mostly in the red and blue wavelengths. The light-dependent reactions take place in the thylakoid membranes and produce ATP and NADPH. The Calvin cycle uses ATP and NADPH to convert carbon dioxide into glucose. Students should review the stages of photosynthesis before the exam on Friday. Plants release oxygen as a by-product of splitting water molecules. Temperature, light intensity and carbon dioxide concentration all affect the rate of photosynthesis. Farmers must ensure crops receive enough light and water to maximise photosynthesis. Chloroplasts are organelles that contain chlorophyll and carry out photosynthesis in plant cells.`;

test('extractive summary: real sentences from the source, definitions and actions found', () => {
  const s = D.summarize(DOC);
  assert.ok(s.short.length > 40);
  for (const p of s.points) assert.ok(DOC.includes(p.replace(/\.$/, '')) || DOC.includes(p), 'point must come from the document: ' + p);
  assert.ok(s.definitions.some((d) => /Photosynthesis/.test(d.term)));
  assert.ok(s.actions.some((a) => /should review|must ensure/.test(a)));
  assert.ok(s.questions.length >= 4);
  assert.ok(s.notes.includes('###'));
});
test('summary refuses tiny/empty text instead of inventing content', () => {
  assert.throws(() => D.summarize('Hi.'), { code: 'too_short' });
  assert.throws(() => D.summarize(''), { code: 'too_short' });
});
test('quiz from topic bank passes validation for every type and count', () => {
  for (const type of ['mcq', 'tf', 'short', 'mixed']) {
    const r = D.quiz({ topic: 'JavaScript', count: 8, type, difficulty: 'easy' });
    const v = C.validateQuiz(r.questions);
    assert.equal(v.questions.length, 8, type);
    assert.equal(v.errors.length, 0, type + ' ' + v.errors.join());
  }
  const mcq = D.quiz({ topic: 'python', count: 3, type: 'mcq' }).questions;
  for (const q of mcq) assert.ok(q.options[q.answer], 'answer index points at an option');
});
test('quiz from material yields cloze questions grounded in the material; unknown topic is refused honestly', () => {
  const r = D.quiz({ topic: 'bio', material: DOC, count: 4, type: 'mixed' });
  const v = C.validateQuiz(r.questions);
  assert.ok(v.questions.length >= 3);
  assert.ok(v.questions.every((q) => /study material/.test(q.question)));
  assert.throws(() => D.quiz({ topic: 'quantum chromodynamics', count: 3 }), { code: 'demo_topic_unsupported' });
});
test('quiz scoring pipeline end-to-end on generated quiz', () => {
  const qs = D.quiz({ topic: 'networking', count: 5, type: 'mcq' }).questions;
  const perfect = Object.fromEntries(qs.map((q, i) => [i, q.answer]));
  assert.equal(C.scoreQuiz(qs, perfect).percent, 100);
  assert.equal(C.scoreQuiz(qs, {}).percent, 0);
});
test('chat: concepts, code, math, honesty fallback, document Q&A, transforms', () => {
  assert.match(D.chat({ messages: [{ role: 'user', content: 'Explain recursion' }] }).text, /base case/i);
  assert.match(D.chat({ messages: [{ role: 'user', content: 'write a python function to reverse a string' }] }).text, /def reverse/);
  assert.match(D.chat({ messages: [{ role: 'user', content: 'what is 12 * (7 + 3)?' }] }).text, /= 120/);
  const fb = D.chat({ messages: [{ role: 'user', content: 'Who won the cricket world cup in 2011?' }] });
  assert.match(fb.text, /demo mode/i);
  const qa = D.chat({ messages: [{ role: 'user', content: 'What absorbs red and blue light?' }], context: { docName: 'bio.txt', excerpts: [DOC] } });
  assert.match(qa.text, /From the document/); assert.match(qa.text, /Chlorophyll/);
  const t = D.chat({ messages: [{ role: 'user', content: 'Explain recursion' }, { role: 'assistant', content: 'x' }, { role: 'user', content: 'simpler' }], transform: 'simpler' });
  assert.match(t.text, /beginner/i);
  assert.ok(!/eval|Function\(/.test(D.chat({ messages: [{ role: 'user', content: 'alert(1)+process.exit()' }] }).text));
});
test('study modes produce distinct output', () => {
  const b = D.study({ question: 'sql injection', mode: 'beginner' }).text;
  const e = D.study({ question: 'sql injection', mode: 'exam' }).text;
  assert.notEqual(b, e);
  assert.match(e, /marks/);
  assert.match(D.study({ question: 'zebra migration patterns', mode: 'beginner' }).text, /isn't in the demo engine/);
});
const RESUME = `Lokesh B\nlokesh@example.com | github.com/lokesh | +91 98765 43210\n\nSummary\nIT undergraduate interested in web development.\n\nEducation\nB.Tech Information Technology, RGCET, Pondicherry University\n\nProjects\n- Built a MERN stack task manager used by 150 students with JWT authentication\n- Worked on a REST API in Node.js and Express with MongoDB\n- Responsible for writing tests\n\nSkills\nJavaScript, React, Node.js, Express, MongoDB, MySQL, Git, Python`;
test('career: resume feedback is heuristic, deterministic and explains itself', () => {
  const a = D.career({ task: 'resume_feedback', resumeText: RESUME, role: 'Full Stack Developer' });
  assert.ok(a.score > 40 && a.score <= 100, 'score ' + a.score);
  assert.match(a.text, /Resume strength/);
  assert.deepEqual(a, D.career({ task: 'resume_feedback', resumeText: RESUME, role: 'Full Stack Developer' }));
  const weak = D.career({ task: 'resume_feedback', resumeText: 'I am a student. I worked on stuff. I like computers a lot and want a job soon please.', role: 'Full Stack Developer' });
  assert.ok(weak.score < a.score);
  const imp = D.career({ task: 'resume_improve', resumeText: RESUME });
  assert.match(imp.text, /Built a REST API|Led writing tests/i);
  assert.throws(() => D.career({ task: 'resume_feedback', resumeText: '' }), { code: 'too_short' });
});
test('career: skills, gap, roadmap, projects, interview generation and evaluation', () => {
  const g = D.career({ task: 'skill_gap', role: 'Cybersecurity Analyst', skills: 'Python, Linux, Networking' });
  assert.match(g.text, /Wireshark|Nmap|OWASP/);
  assert.match(g.text, /coverage: \d+%/i);
  assert.match(D.career({ task: 'roadmap', role: 'Data Analyst' }).text, /SQL/);
  const iq = D.career({ task: 'interview_questions', role: 'AI/ML Engineer' });
  assert.ok(iq.questions.length >= 5 && iq.questions.every((q) => q.question && q.keywords));
  const good = D.career({ task: 'interview_eval', role: 'AI/ML Engineer', question: iq.questions[0].question, answer: iq.questions[0].keywords.join(' ') + ' with a longer explanation of the idea and an example result of 90%' });
  const poor = D.career({ task: 'interview_eval', role: 'AI/ML Engineer', question: iq.questions[0].question, answer: 'I do not know really' });
  const sc = (r) => +r.text.match(/(\d+)\/10/)[1];
  assert.ok(sc(good) > sc(poor));
});
test('content studio: all types × tones work, tone changes output, topic required', () => {
  for (const type of ['email', 'linkedin', 'project', 'blog', 'notes', 'presentation', 'caption', 'techdoc'])
    for (const tone of ['professional', 'friendly', 'creative', 'academic', 'concise']) assert.ok(D.content({ type, tone, topic: 'My AI project', details: 'Uses Node.js; Has quizzes' }).text.length > 80);
  assert.notEqual(D.content({ type: 'email', tone: 'friendly', topic: 'Leave request' }).text, D.content({ type: 'email', tone: 'academic', topic: 'Leave request' }).text);
  assert.throws(() => D.content({ type: 'email', topic: '' }), { code: 'bad_request' });
});
