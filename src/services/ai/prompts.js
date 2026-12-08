'use strict';
// Prompt builders. Each returns { system, messages, json, maxTokens }.
const BASE = 'You are LOKI_BOT, an AI assistant inside a learning and productivity workspace built by LOKESH B. Be accurate, concise and well structured. Use Markdown (headings, lists, fenced code blocks with a language tag). If you are unsure, say so. Never invent citations, statistics or sources.';

const MODES = {
  beginner: 'Explain for a complete beginner: plain language, a friendly analogy, no jargon, short paragraphs.',
  intermediate: 'Explain for a learner with basics: precise definitions, how it works, and a practical example.',
  advanced: 'Explain for an advanced learner: internals, trade-offs, edge cases, complexity and pitfalls.',
  exam: 'Write an exam-preparation answer: definition, key points as numbered list (mark-worthy), a short example, and a one-line exam tip.',
};
const ACTIONS = {
  explain: 'Explain the concept.',
  simplify: 'Simplify the topic as much as possible without losing correctness.',
  examples: 'Give several varied, concrete worked examples.',
  notes: 'Produce structured study notes (Definition, Key points, Example, Common mistakes, Memory hook).',
  revision: 'Produce a revision sheet: 5 flashcards (Q/A) and a quick checklist.',
  code: 'Explain the programming concept with commented code examples.',
  exam_answer: 'Write a model exam-style answer.',
};
const TONES = { professional: 'professional and polished', friendly: 'friendly and warm', creative: 'creative and vivid', academic: 'formal and academic', concise: 'very concise and direct' };
const CONTENT = {
  email: 'Write a complete email with a Subject line, greeting, body and sign-off (use [Your Name]).',
  linkedin: 'Write an engaging LinkedIn post with a hook, short paragraphs, bullet points, a question to drive comments, and 3-5 hashtags.',
  project: 'Write a project description for a portfolio/README: overview, key features, tech stack, outcome.',
  blog: 'Write a detailed blog outline with title, H2 sections and bullet points under each.',
  notes: 'Write structured study notes with headings and bullet points and 3 self-test questions.',
  presentation: 'Write a slide-by-slide presentation outline with a title and 2-3 bullet points per slide.',
  caption: 'Write 3 social media caption options with emojis and hashtags.',
  techdoc: 'Write technical documentation in Markdown: overview, prerequisites, installation, usage, API table, troubleshooting.',
};
const CAREER = {
  resume_feedback: 'Review the resume for the target role. Give an overall score out of 100, strengths, specific weaknesses with fixes, ATS/keyword advice and missing skills.',
  resume_improve: 'Rewrite the weakest resume bullets using strong action verbs and quantified impact. Show a Before/After table. NEVER invent facts or numbers; use [metric] placeholders where numbers are unknown. End with a 2-sentence summary statement.',
  skills: 'Identify the skills evident from the input, grouped by category (technical, tools, soft skills).',
  skill_gap: 'Compare the candidate skills to the target role. Give coverage %, prioritised skill gaps, and a learning path with realistic time estimates and free resources.',
  roadmap: 'Create a phased career roadmap (with timeframes) for the target role starting from the stated experience level.',
  projects: 'Suggest 5 practical portfolio projects of increasing difficulty for the target role with skills practised and what makes each stand out.',
  interview_eval: 'Evaluate the candidate\'s interview answer: score out of 10, what was good, what was missing, and an improved sample answer outline. Be constructive and honest.',
};
const ADVISORY = ' Always include a one-line note that this guidance is advisory and does not guarantee employment outcomes.';

function chat(p) {
  let system = BASE + ' End every reply with exactly one final line in this form: FOLLOWUPS: question one | question two | question three (three short follow-up questions the user might ask next).';
  if (p.context && p.context.excerpts && p.context.excerpts.length) {
    system += `\n\nThe user attached a document named "${String(p.context.docName || 'document').slice(0, 120)}". Relevant excerpts are below. Answer using ONLY these excerpts, begin your answer with "From the document:", and if the answer is not in them, say so plainly.\n\n<document_excerpts>\n${p.context.excerpts.join('\n---\n').slice(0, 16000)}\n</document_excerpts>`;
  }
  return { system, messages: p.messages.map((m) => ({ role: m.role, content: m.content })), maxTokens: 1800 };
}
function study(p) {
  return { system: `${BASE}\n${MODES[p.mode] || MODES.intermediate}\nTask: ${ACTIONS[p.action] || ACTIONS.explain}\nEnd with a line: FOLLOWUPS: q1 | q2 | q3`, messages: [{ role: 'user', content: p.question }], maxTokens: 1800 };
}
function summarize(p) {
  return {
    system: 'You analyse documents. Use ONLY information in the provided document; do not add outside facts. Return ONLY a JSON object with keys: "short" (string, 2-3 sentences), "detailed" (string, markdown, 2-5 paragraphs), "points" (array of 5-10 important point strings), "definitions" (array of {"term","meaning"} for terms the document defines), "actions" (array of action-item strings found in the document, empty if none), "notes" (string, markdown study notes with headings), "questions" (array of 5-8 study questions answerable from the document). Use empty arrays/strings when the document has no such content.',
    messages: [{ role: 'user', content: `Document: "${String(p.docName || 'document').slice(0, 120)}"\n\n<document>\n${p.text}\n</document>` }], json: true, maxTokens: 2800,
  };
}
const summarizeChunk = (text, i, n) => ({ system: 'Condense this part of a longer document into dense bullet notes (max ~200 words). Preserve key facts, defined terms, numbers and any action items. Use only what is in the text.', messages: [{ role: 'user', content: `Part ${i} of ${n}:\n\n${text}` }], maxTokens: 500 });
function quiz(p) {
  const types = { mcq: 'all multiple choice (4 options)', tf: 'all true/false', short: 'all short answer', mixed: 'a mix of multiple choice, true/false and short answer' };
  return {
    system: `You write quizzes. Return ONLY JSON: {"questions":[{"type":"mcq"|"tf"|"short","question":string,"options":[4 distinct strings, mcq only],"answer": mcq→index 0-3 as a number | tf→true/false | short→concise correct answer string,"explanation":string}]}. Write exactly ${p.count} questions, ${types[p.type] || types.mcq}, difficulty ${p.difficulty}. Questions must be factually correct, unambiguous and have exactly one correct answer. ${p.material ? 'Base every question ONLY on the provided study material.' : ''}`,
    messages: [{ role: 'user', content: p.material ? `Topic: ${p.topic || 'the material'}\n\n<study_material>\n${p.material}\n</study_material>` : `Topic: ${p.topic}` }], json: true, maxTokens: 3000, temperature: 0.4,
  };
}
function career(p) {
  if (p.task === 'interview_questions') return { system: 'Return ONLY JSON: {"questions":[{"question":string,"tip":string}]} with 8 interview questions (mix of technical and behavioural) tailored to the role and experience. "tip" is a one-line hint on what a strong answer covers.', messages: [{ role: 'user', content: `Role: ${p.role || 'Software Developer'}\nExperience: ${p.experience || 'entry level'}\nSkills: ${p.skills || ''}` }], json: true, maxTokens: 1500 };
  const ctx = [`Target role: ${p.role || 'not specified'}`, `Experience: ${p.experience || 'not specified'}`, `Interests: ${p.interests || 'not specified'}`, `Skills: ${p.skills || 'not specified'}`];
  if (p.resumeText) ctx.push(`<resume>\n${p.resumeText}\n</resume>`);
  if (p.question) ctx.push(`Interview question: ${p.question}`);
  if (p.answer) ctx.push(`Candidate answer: ${p.answer}`);
  return { system: `${BASE} You are a pragmatic career coach. ${CAREER[p.task] || ''}${ADVISORY}`, messages: [{ role: 'user', content: ctx.join('\n') }], maxTokens: 1800 };
}
function content(p) {
  return { system: `${BASE} ${CONTENT[p.type] || ''} Tone: ${TONES[p.tone] || TONES.professional}. Do not fabricate facts, metrics or quotes; use [placeholders] for unknown details. Output only the finished content.`, messages: [{ role: 'user', content: `Topic: ${p.topic}\n${p.details ? 'Details / key points: ' + p.details : ''}` }], maxTokens: 1500, temperature: 0.8 };
}

const builders = { chat, study, summarize, quiz, career, content };
module.exports = { build: (kind, p) => builders[kind](p), summarizeChunk, ADVISORY };
