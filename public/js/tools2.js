/* LOKI_BOT tools (2/2): Documents, Quiz Lab, Knowledge Base. <LB/> LOKESH B */
(function () {
  const LB = window.LB;
  const { $, $$, esc, icon, toast } = LB.ui;
  const store = LB.store, C = LokiCore;
  const md = (t) => `<div class="md">${C.mdToHtml(t)}</div>`;
  const fmtBytes = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

  /* =============================== DOCUMENTS =============================== */
  const STEPS = ['Upload', 'Validate', 'Extract', 'Process', 'Summarize', 'Results'];
  LB.views.docs = {
    mount(el) {
      const st = { doc: null, res: null, tab: 'short' };
      el.innerHTML = `<div class="vh"><div><h1>Smart Document Summarizer</h1><p>Upload a PDF, DOCX or TXT file: LOKI_BOT extracts the text, summarises it and builds study material. Files are never stored.</p></div><span>${LB.ui.modeBadge(LB.api.engine())}</span></div>
      <div class="split"><section class="card stack"><button class="drop" id="drop" type="button" aria-label="Upload a document: click or drop a file"><span class="ei">${icon('upload')}</span><b>Drop a file here or click to browse</b><small style="color:var(--tx3)">PDF · DOCX · TXT · MD — up to ${fmtBytes(LB.api.server ? LB.api.server.limits.maxUploadBytes : 5 * 1048576)}</small></button><input type="file" id="file" accept=".pdf,.docx,.txt,.md,application/pdf,text/plain" hidden>
        <div><label class="f" for="paste">…or paste text (also use this for scanned PDFs)</label><textarea class="in" id="paste" rows="5" maxlength="200000" placeholder="Paste document text here"></textarea><div class="err-text" id="pErr" role="alert"></div><button class="btn" id="pasteGo" style="margin-top:8px">${icon('wand')} Summarise pasted text</button></div>
        <div class="note-box">${icon('shield')} Text is extracted in memory and discarded after your request. Scanned/image-only PDFs can't be read because OCR is not configured.</div>
        <div><label class="f">Recent documents (metadata only)</label><div id="hist"></div></div></section>
      <section class="card out" id="dOut" aria-live="polite">${LB.ui.empty('doc', 'No document yet', 'Upload a file to see the pipeline and results here.')}</section></div>`;
      const out = $('#dOut', el);
      const drawHist = () => { const h = store.list('documents').slice().reverse().slice(0, 6); $('#hist', el).innerHTML = h.length ? h.map((d) => `<div class="act"><span class="ai">${icon('doc')}</span><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(d.name)}</span><button class="btn ghost icon sm" data-deld="${d.id}" aria-label="Remove ${esc(d.name)} from history">${icon('trash')}</button></div>`).join('') : '<small style="color:var(--tx3)">None yet.</small>'; };
      drawHist();
      const pipe = (active, failed) => `<div class="pipe" role="list" aria-label="Processing pipeline">${STEPS.map((s, i) => `<div class="st ${failed === i ? 'fail' : i < active ? 'done' : i === active ? 'act' : ''}" role="listitem">${i < active && failed !== i ? icon('check') : failed === i ? icon('x') : '<span style="width:1em"></span>'}${s}</div>`).join('')}</div>`;
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const paintRun = (active, extra = '', failed) => (out.innerHTML = `<h3 style="margin:0">${esc(st.doc ? st.doc.name : 'Processing')}</h3>${pipe(active, failed)}<div class="pbar"><i style="width:${Math.min(100, (active / 5) * 100)}%"></i></div>${extra}`);

      async function process(file, pastedText) {
        st.res = null; st.doc = { name: file ? file.name : 'Pasted text' };
        let step = 0;
        try {
          paintRun(0); await sleep(150);
          if (file) {
            step = 1; paintRun(1); await sleep(180);
            LokiExtract.validateUpload(file.name, file.size, file.type, LB.api.server ? LB.api.server.limits.maxUploadBytes : 5 * 1048576);
            step = 2; paintRun(2, `<p style="color:var(--tx2)">Extracting text from ${esc(file.name)} (${fmtBytes(file.size)})…</p>`);
            const x = await LB.api.extract(file);
            st.doc = { name: file.name, kind: x.kind, size: file.size, text: x.text, chars: x.chars, words: x.words, pages: x.pages, chunks: x.chunks, warnings: x.warnings || [] };
          } else {
            const t = pastedText.trim();
            if (t.length < 50) throw Object.assign(new Error('Please paste at least a few sentences (50+ characters).'), { code: 'too_short' });
            st.doc = { name: 'Pasted text', kind: 'text', size: t.length, text: t, chars: t.length, words: (t.match(/\S+/g) || []).length, pages: null, chunks: C.splitChunks(t, 7000, 200).length, warnings: [] };
          }
          step = 3; paintRun(3, `<div class="kv"><span>Words <b>${st.doc.words}</b></span><span>Characters <b>${st.doc.chars}</b></span>${st.doc.pages ? `<span>Pages <b>${st.doc.pages}</b></span>` : ''}<span>Chunks <b>${st.doc.chunks}</b></span></div>`); await sleep(250);
          LB.lastDoc = { name: st.doc.name, text: st.doc.text };
          step = 4; paintRun(4, `<p style="color:var(--tx2)">Summarising${st.doc.chunks > 1 ? ` ${st.doc.chunks} chunks` : ''}…</p>${LB.ui.skeleton(3)}`);
          await summarise();
        } catch (e) {
          const hint = e.code === 'scanned' || e.code === 'no_text' ? '<p style="margin-top:8px">Tip: paste the text into the box on the left, or export the file as DOCX/TXT.</p>' : '';
          paintRun(step, `<div class="err-box" role="alert"><b>${esc(e.message)}</b>${hint}<div class="row" style="margin-top:12px">${file && !['unsupported', 'too_large', 'empty'].includes(e.code) ? '' : ''}<button class="btn sm" id="again">Try another file</button></div></div>`, step);
          const a = $('#again', out); if (a) a.onclick = () => $('#file', el).click();
        }
      }
      async function summarise(demo) {
        try {
          const res = await LB.api.ai('summarize', { text: st.doc.text.slice(0, 1400000), docName: st.doc.name }, { forceDemo: demo });
          st.res = res; st.tab = 'short';
          const meta = store.put('documents', { name: st.doc.name, kind: st.doc.kind, size: st.doc.size, words: st.doc.words, pages: st.doc.pages, chunks: st.doc.chunks, mode: res.mode });
          store.log('doc', 'Summarised ' + st.doc.name); drawHist(); paintResults();
        } catch (e) { paintRun(4, '', 4); const b = document.createElement('div'); out.appendChild(b); LB.showError(b, e, () => { paintRun(4); summarise(); }, () => { paintRun(4); summarise(true); }); }
      }
      const TABS = [['short', 'Short summary'], ['detailed', 'Detailed'], ['points', 'Key points'], ['definitions', 'Definitions'], ['actions', 'Action items'], ['notes', 'Study notes'], ['questions', 'Questions']];
      function tabBody(k) {
        const r = st.res;
        if (k === 'short') return md(r.short || '_No short summary produced._');
        if (k === 'detailed') return md(r.detailed || '_No detailed summary produced._');
        if (k === 'points') return r.points.length ? md(r.points.map((p) => '- ' + p).join('\n')) : LB.ui.empty('list', 'No key points', 'None were identified.');
        if (k === 'definitions') return r.definitions.length ? `<div class="defl">${r.definitions.map((d) => `<div><b>${esc(d.term)}</b>: ${esc(d.meaning)}</div>`).join('')}</div>` : LB.ui.empty('list', 'No definitions found', 'The document does not define terms in a "X is …" form.');
        if (k === 'actions') return r.actions.length ? md(r.actions.map((p) => '- [ ] ' + p).join('\n')) : LB.ui.empty('check', 'No action items found', 'Nothing in this document reads like a task or deadline.');
        if (k === 'notes') return r.notes ? md(r.notes) : LB.ui.empty('study', 'No notes generated', 'The document may be too short.');
        return r.questions.length ? md(r.questions.map((q, i) => `${i + 1}. ${q}`).join('\n')) : LB.ui.empty('quiz', 'No questions generated', '');
      }
      const fullMd = () => { const r = st.res; return `# ${st.doc.name}: LOKI_BOT summary\n\n## Short summary\n${r.short}\n\n## Detailed summary\n${r.detailed}\n\n## Key points\n${r.points.map((p) => '- ' + p).join('\n')}\n\n## Key definitions\n${r.definitions.map((d) => `- **${d.term}**: ${d.meaning}`).join('\n') || '_None found_'}\n\n## Action items\n${r.actions.map((p) => '- [ ] ' + p).join('\n') || '_None found_'}\n\n## Study notes\n${r.notes}\n\n## Questions\n${r.questions.map((q, i) => `${i + 1}. ${q}`).join('\n')}\n\n---\nGenerated by LOKI_BOT (<LB/> LOKESH B) · ${r.mode === 'live' ? 'live AI: ' + r.model : 'demo engine (extractive, not an AI model)'}`; };
      function paintResults() {
        const d = st.doc, r = st.res;
        out.innerHTML = `<div class="row sb"><h3 style="margin:0">${esc(d.name)}</h3>${LB.ui.modeBadge(r)}</div>${pipe(6)}
        <div class="kv"><span>Words <b>${d.words}</b></span>${d.pages ? `<span>Pages <b>${d.pages}</b></span>` : ''}<span>Chunks <b>${d.chunks}</b></span>${r.chunks && r.chunks.coveragePercent < 100 ? `<span style="border-color:var(--warn)">Coverage <b>${r.chunks.coveragePercent}%</b> (long document sampled)</span>` : ''}</div>
        ${(d.warnings || []).map((w) => `<div class="note-box" style="margin-bottom:8px">${esc(w)}</div>`).join('')}
        <div class="tabs" role="tablist" id="rtabs">${TABS.map(([k, l]) => `<button role="tab" aria-selected="${k === st.tab}" data-t="${k}">${l}</button>`).join('')}</div><div id="tbody">${tabBody(st.tab)}</div>
        <div class="out-bar"><button class="btn sm" data-a="copy">${icon('copy')} Copy all</button><button class="btn sm" data-a="dl">${icon('download')} Download .md</button><button class="btn sm" data-a="save">${icon('bookmark')} Save summary</button><button class="btn sm primary" data-a="quiz">${icon('quiz')} Quiz from this document</button></div>
        <div style="margin-top:20px"><label class="f" for="dq">Ask this document a question</label><div class="row"><input class="in" id="dq" style="flex:1;min-width:200px" maxlength="500" placeholder="e.g. What does the document say about…"><button class="btn" id="dqGo">${icon('search')} Ask</button></div><div id="dAns" style="margin-top:12px" aria-live="polite"></div></div>`;
      }
      function excerpts(q) {
        const qt = new Set(C.normTokens(q).filter((w) => w.length > 2)); const paras = C.splitChunks(st.doc.text, 1200, 100);
        return paras.map((p, i) => ({ p, i, s: C.normTokens(p).filter((w) => qt.has(w)).length })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 4).map((x) => x.p);
      }
      async function ask(demo) {
        const q = $('#dq', el).value.trim(), box = $('#dAns', el);
        if (!q) { box.innerHTML = '<div class="err-text">Type a question first.</div>'; return; }
        const ex = excerpts(q);
        if (!ex.length) { box.innerHTML = `<div class="note-box">📄 No passage in <b>${esc(st.doc.name)}</b> matches your question's keywords. Try different words.</div>`; return; }
        box.innerHTML = LB.ui.skeleton(3);
        try { const r = await LB.api.ai('chat', { messages: [{ role: 'user', content: q }], context: { docName: st.doc.name, excerpts: ex } }, { forceDemo: demo }); box.innerHTML = `<div class="card" style="border-left:3px solid var(--c)"><div class="row sb"><span class="pill live" style="color:var(--c);border-color:var(--c)">📄 Document-derived answer</span>${LB.ui.modeBadge(r)}</div>${md(r.text)}</div>`; store.log('doc', 'Asked ' + st.doc.name); }
        catch (e) { LB.showError(box, e, () => ask(), () => ask(true)); }
      }
      el.onclick = (e) => {
        const t = e.target.closest('[data-t]'); if (t && st.res) { st.tab = t.dataset.t; $$('#rtabs button', el).forEach((b) => b.setAttribute('aria-selected', String(b === t))); $('#tbody', el).innerHTML = tabBody(st.tab); return; }
        if (e.target.closest('#dqGo')) return ask();
        const dd = e.target.closest('[data-deld]'); if (dd) { store.remove('documents', dd.dataset.deld); drawHist(); return; }
        const a = e.target.closest('[data-a]'); if (!a || !st.res) return;
        if (a.dataset.a === 'copy') LB.ui.copy(fullMd());
        if (a.dataset.a === 'dl') LB.ui.download(st.doc.name.replace(/\.\w+$/, '') + '_summary.md', fullMd());
        if (a.dataset.a === 'save') LB.saveItem('summary', 'Summary: ' + st.doc.name, fullMd(), ['document']);
        if (a.dataset.a === 'quiz') LB.go('quiz', { useDoc: true });
      };
      el.addEventListener('keydown', (e) => { if (e.target.id === 'dq' && e.key === 'Enter') ask(); });
      const drop = $('#drop', el), fi = $('#file', el);
      drop.onclick = () => fi.click();
      fi.onchange = () => { if (fi.files[0]) process(fi.files[0]); fi.value = ''; };
      ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
      ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
      drop.addEventListener('drop', (e) => { const f = e.dataTransfer.files[0]; if (f) process(f); });
      $('#pasteGo', el).onclick = () => { $('#pErr', el).textContent = ''; const t = $('#paste', el).value; if (t.trim().length < 50) { $('#pErr', el).textContent = 'Paste at least a few sentences (50+ characters).'; return; } process(null, t); };
    },
  };

  /* =============================== QUIZ LAB =============================== */
  LB.views.quiz = {
    mount(el, params) {
      const st = { q: null, timer: null };
      const TYPES = [['mcq', 'Multiple choice'], ['tf', 'True / false'], ['short', 'Short answer'], ['mixed', 'Mixed']];
      const DIFF = ['easy', 'medium', 'hard'];
      const cfg = { difficulty: 'medium', type: 'mcq' };
      const stop = () => { if (st.timer) { clearInterval(st.timer); st.timer = null; } };
      this.unmount = stop;

      function setup(prefill = {}) {
        stop(); st.q = null;
        const hist = store.list('quizzes').slice().reverse();
        const doc = LB.lastDoc;
        el.innerHTML = `<div class="vh"><div><h1>AI Quiz Laboratory</h1><p>Generate a quiz from any topic or your own study material, take it against the clock, and review every answer.</p></div><span>${LB.ui.modeBadge(LB.api.engine())}</span></div>
        <div class="split"><form class="card stack" id="qf" novalidate><div><label class="f" for="qt">Topic</label><input class="in" id="qt" list="qtopics" maxlength="200" placeholder="e.g. Cybersecurity, JavaScript, Networking" value="${esc(prefill.topic || '')}"><datalist id="qtopics">${LokiDemo.quizTopics().map((t) => `<option value="${esc(t)}">`).join('')}</datalist></div>
          <div><label class="f">Difficulty</label><div class="seg" id="dSeg">${DIFF.map((d) => `<button type="button" aria-pressed="${d === cfg.difficulty}" data-d="${d}">${d[0].toUpperCase() + d.slice(1)}</button>`).join('')}</div></div>
          <div><label class="f" for="qn">Number of questions: <b id="qnv">5</b></label><input type="range" id="qn" min="3" max="15" value="5"></div>
          <div><label class="f">Question type</label><div class="seg" id="tSeg">${TYPES.map(([k, l]) => `<button type="button" aria-pressed="${k === cfg.type}" data-ty="${k}">${l}</button>`).join('')}</div></div>
          <div><div class="row sb"><label class="f" for="qm" style="margin:0">Study material (optional)</label>${doc ? `<button class="btn sm" type="button" id="useDoc">${icon('doc')} Use “${esc(doc.name.slice(0, 22))}”</button>` : ''}</div><textarea class="in" id="qm" rows="5" maxlength="60000" placeholder="Paste notes here and questions will be built only from them">${esc(prefill.material || '')}</textarea></div>
          <div class="err-text" id="qErr" role="alert"></div><button class="btn primary" type="submit" id="qGo">${icon('zap')} Generate quiz</button></form>
        <section class="card" id="qSide"><h3>Quiz history</h3>${hist.length ? hist.slice(0, 8).map((h) => `<div class="act"><span class="ai">${icon('quiz')}</span><div style="min-width:0"><b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(h.topic)}</b><small style="color:var(--tx3)">${h.correct}/${h.total} · ${h.percent}% · ${LB.ui.ago(h.ts)}</small></div><span class="row" style="margin-left:auto"><button class="btn sm" data-retake="${h.id}">Retake</button><button class="btn ghost icon sm" data-delq="${h.id}" aria-label="Delete quiz result">${icon('trash')}</button></span></div>`).join('') : LB.ui.empty('quiz', 'No quizzes yet', 'Your completed quizzes and scores are listed here.')}</section></div>`;
        $('#qn', el).oninput = (e) => ($('#qnv', el).textContent = e.target.value);
        if (prefill.material) $('#qm', el).value = prefill.material;
      }
      async function generate(demo) {
        const topic = $('#qt', el).value.trim(), material = $('#qm', el).value.trim(), err = $('#qErr', el); err.textContent = '';
        if (!topic && !material) { err.textContent = 'Enter a topic or paste study material.'; return; }
        const count = +$('#qn', el).value;
        const side = $('#qSide', el); side.innerHTML = `<h3>Generating ${count} question${count > 1 ? 's' : ''}…</h3>${LB.ui.skeleton(7)}`; $('#qGo', el).disabled = true;
        try {
          const res = await LB.api.ai('quiz', { topic, material, count, difficulty: cfg.difficulty, type: cfg.type }, { forceDemo: demo });
          const v = C.validateQuiz(res.questions, { count });
          if (!v.ok) throw Object.assign(new Error('The generated quiz was invalid. Please retry.'), { canUseDemo: true });
          start({ topic: topic || 'Study material', difficulty: cfg.difficulty, type: cfg.type, questions: v.questions, mode: res.mode, model: res.model, note: res.note, partial: v.partial });
        } catch (e) {
          $('#qGo', el).disabled = false;
          if (e.code === 'demo_topic_unsupported') side.innerHTML = `<h3>Topic not in demo mode</h3><div class="note-box">${esc(e.message)}</div><div class="suggest" style="margin-top:12px">${LokiDemo.quizTopics().map((t) => `<button class="chip" data-pick="${esc(t)}">${esc(t)}</button>`).join('')}</div>`;
          else { side.innerHTML = '<h3>Quiz generation failed</h3><div id="qe"></div>'; LB.showError($('#qe', side), e, () => generate(), () => generate(true)); }
        }
      }
      function start(meta) {
        stop();
        st.q = { id: C.uid('qz'), ...meta, answers: {}, idx: 0, t0: Date.now(), seconds: 0 };
        st.timer = setInterval(() => { if (!st.q) return; st.q.seconds = Math.round((Date.now() - st.q.t0) / 1000); const t = $('#timer', el); if (t) t.textContent = C.fmtDuration(st.q.seconds); }, 1000);
        run();
      }
      function run() {
        const q = st.q, item = q.questions[q.idx], n = q.questions.length, ans = q.answers[q.idx];
        const answered = Object.keys(q.answers).filter((k) => q.answers[k] !== '' && q.answers[k] !== undefined).length;
        let input;
        if (item.type === 'mcq') input = item.options.map((o, i) => `<button class="opt" aria-pressed="${ans === i}" data-opt="${i}"><span class="lt">${String.fromCharCode(65 + i)}</span><span>${esc(o)}</span></button>`).join('');
        else if (item.type === 'tf') input = [true, false].map((b) => `<button class="opt" aria-pressed="${ans === b}" data-tf="${b}"><span class="lt">${b ? 'T' : 'F'}</span><span>${b ? 'True' : 'False'}</span></button>`).join('');
        else input = `<label class="f" for="sa" style="margin-top:14px">Your answer</label><input class="in" id="sa" maxlength="300" autocomplete="off" placeholder="Type a short answer" value="${esc(ans || '')}">`;
        el.innerHTML = `<div class="vh"><div><h1>${esc(q.topic)}</h1><p>${q.difficulty} · ${n} questions · ${LB.ui.modeBadge({ mode: q.mode, model: q.model })}</p></div><div class="row"><span class="timer" id="timer" role="timer" aria-label="Elapsed time">${C.fmtDuration(q.seconds)}</span><button class="btn danger sm" id="quit">Quit</button></div></div>
        ${q.note && q.mode === 'demo' ? `<div class="note-box" style="margin-bottom:14px">${esc(q.note)}</div>` : ''}${q.partial ? '<div class="note-box" style="margin-bottom:14px">The provider returned fewer valid questions than requested.</div>' : ''}
        <div class="row sb" style="margin-bottom:8px"><b>Question ${q.idx + 1} of ${n}</b><small style="color:var(--tx3)">${answered}/${n} answered</small></div><div class="qprog" role="progressbar" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${q.idx + 1}"><i style="width:${((q.idx + 1) / n) * 100}%"></i></div>
        <section class="card qcard" style="margin-top:16px"><span class="pill" style="margin-bottom:12px">${{ mcq: 'Multiple choice', tf: 'True / false', short: 'Short answer' }[item.type]}</span><h2>${esc(item.question)}</h2><div role="group" aria-label="Answer options">${input}</div></section>
        <div class="row sb" style="margin-top:16px"><button class="btn" id="prev" ${q.idx === 0 ? 'disabled' : ''}>${icon('left')} Previous</button><div class="qnav" aria-label="Question navigation">${q.questions.map((_, i) => `<button data-go="${i}" class="${q.answers[i] !== undefined && q.answers[i] !== '' ? 'ans' : ''}" aria-current="${i === q.idx}" aria-label="Question ${i + 1}">${i + 1}</button>`).join('')}</div>${q.idx < n - 1 ? `<button class="btn primary" id="next">Next ${icon('right')}</button>` : `<button class="btn primary" id="submit">${icon('check')} Submit quiz</button>`}</div>
        ${q.idx < n - 1 ? `<div style="text-align:right;margin-top:10px"><button class="btn ghost sm" id="submit">Submit now</button></div>` : ''}`;
        const sa = $('#sa', el); if (sa) { sa.oninput = () => (q.answers[q.idx] = sa.value); sa.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); if (q.idx < n - 1) { q.idx++; run(); } } }; sa.focus(); }
      }
      async function submit() {
        const q = st.q, n = q.questions.length;
        const un = q.questions.filter((_, i) => q.answers[i] === undefined || q.answers[i] === '').length;
        if (un && !(await LB.ui.confirm(`${un} question${un > 1 ? 's are' : ' is'} unanswered and will count as incorrect. Submit anyway?`, { okLabel: 'Submit', title: 'Submit quiz?' }))) return;
        stop(); q.seconds = Math.round((Date.now() - q.t0) / 1000);
        q.score = C.scoreQuiz(q.questions, q.answers);
        const rec = store.put('quizzes', { id: q.id, topic: q.topic, difficulty: q.difficulty, type: q.type, questions: q.questions, answers: q.answers, correct: q.score.correct, total: n, percent: q.score.percent, seconds: q.seconds, mode: q.mode, model: q.model, ts: Date.now() });
        store.log('quiz', `${q.topic}: ${q.score.percent}%`, { percent: q.score.percent });
        results();
      }
      function results(filter = 'all') {
        const q = st.q, s = q.score, p = s.percent;
        const msg = p >= 90 ? 'Outstanding! 🏆' : p >= 70 ? 'Great work! 🎯' : p >= 50 ? 'Good effort, keep practising. 💪' : 'Review the explanations and try again. 📚';
        const items = q.questions.map((it, i) => ({ it, i, d: s.details[i] })).filter((x) => filter === 'all' || !x.d.correct);
        const show = (it, d) => it.type === 'mcq' ? (d.user === undefined ? '<i>no answer</i>' : esc(it.options[d.user])) : it.type === 'tf' ? (d.user === undefined ? '<i>no answer</i>' : d.user ? 'True' : 'False') : (d.user ? esc(d.user) : '<i>no answer</i>');
        const exp = (it) => it.type === 'mcq' ? esc(it.options[it.answer]) : it.type === 'tf' ? (it.answer ? 'True' : 'False') : esc(it.answer);
        el.innerHTML = `<div class="vh"><div><h1>Results: ${esc(q.topic)}</h1><p>${msg}</p></div>${LB.ui.modeBadge({ mode: q.mode, model: q.model })}</div>
        <div class="card"><div class="row" style="gap:28px"><div class="ring" role="img" aria-label="Score ${p} percent"><svg viewBox="0 0 160 160"><defs><linearGradient id="rg" x1="0" x2="1"><stop offset="0" stop-color="#8b5cf6"/><stop offset="1" stop-color="#22d3ee"/></linearGradient></defs><circle class="bg" cx="80" cy="80" r="70"/><circle class="fg" cx="80" cy="80" r="70" id="rfg"/></svg><b><span id="rn">0</span>%</b></div>
        <div class="stack" style="flex:1;min-width:220px"><div class="kv"><span>Correct <b>${s.correct}/${s.total}</b></span><span>Time <b>${C.fmtDuration(q.seconds)}</b></span><span>Unanswered <b>${s.unanswered}</b></span><span>Difficulty <b>${q.difficulty}</b></span></div>
        <div class="kv">${Object.entries(s.byType).filter(([, v]) => v[1]).map(([k, v]) => `<span>${{ mcq: 'Multiple choice', tf: 'True/false', short: 'Short answer' }[k]} <b>${v[0]}/${v[1]}</b></span>`).join('')}</div>
        <div class="row"><button class="btn primary" id="retake">${icon('refresh')} Retake</button><button class="btn" id="newq">${icon('plus')} New quiz</button><button class="btn" id="saveq">${icon('bookmark')} Save result</button></div></div></div></div>
        <div class="row sb" style="margin:22px 0 12px"><h3 style="margin:0">Review</h3><div class="seg" id="fSeg"><button aria-pressed="${filter === 'all'}" data-f="all">All (${q.questions.length})</button><button aria-pressed="${filter === 'bad'}" data-f="bad">Incorrect (${q.questions.length - s.correct})</button></div></div>
        ${items.length ? items.map(({ it, i, d }) => `<article class="rev ${d.correct ? '' : 'bad'}"><b>${i + 1}. ${esc(it.question)}</b><div style="margin-top:8px;font-size:.9rem">Your answer: <b style="color:${d.correct ? 'var(--ok)' : 'var(--err)'}">${show(it, d)}</b> ${d.correct ? '✓' : '✗'}</div>${d.correct ? '' : `<div style="font-size:.9rem">Correct answer: <b style="color:var(--ok)">${exp(it)}</b></div>`}${it.explanation ? `<div style="color:var(--tx2);font-size:.86rem;margin-top:6px">💡 ${esc(it.explanation)}</div>` : ''}</article>`).join('') : LB.ui.empty('check', 'Nothing to review', 'You answered every question correctly!')}`;
        requestAnimationFrame(() => { const fg = $('#rfg', el); if (fg) fg.style.strokeDashoffset = String(440 - (440 * p) / 100); LB.ui.animateCount($('#rn', el), p, 1200); });
      }
      function retake(rec) { start({ topic: rec.topic, difficulty: rec.difficulty, type: rec.type, questions: rec.questions, mode: rec.mode, model: rec.model }); }

      el.addEventListener('click', async (e) => {
        const t = e.target;
        if (t.closest('[data-d]')) { cfg.difficulty = t.closest('[data-d]').dataset.d; $$('#dSeg button', el).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.d === cfg.difficulty))); }
        else if (t.closest('[data-ty]')) { cfg.type = t.closest('[data-ty]').dataset.ty; $$('#tSeg button', el).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ty === cfg.type))); }
        else if (t.closest('[data-pick]')) { $('#qt', el).value = t.closest('[data-pick]').dataset.pick; $('#qm', el).value = ''; generate(); }
        else if (t.closest('#useDoc')) { $('#qm', el).value = LB.lastDoc.text.slice(0, 60000); if (!$('#qt', el).value) $('#qt', el).value = LB.lastDoc.name.replace(/\.\w+$/, ''); toast('Document text loaded as study material', 'ok'); }
        else if (t.closest('[data-retake]')) { const r = store.get('quizzes', t.closest('[data-retake]').dataset.retake); if (r) retake(r); }
        else if (t.closest('[data-delq]')) { if (await LB.ui.confirm('Delete this quiz result?', { danger: true, okLabel: 'Delete' })) { store.remove('quizzes', t.closest('[data-delq]').dataset.delq); setup(); } }
        else if (st.q && !st.q.score) {
          const q = st.q;
          if (t.closest('[data-opt]')) { q.answers[q.idx] = +t.closest('[data-opt]').dataset.opt; run(); }
          else if (t.closest('[data-tf]')) { q.answers[q.idx] = t.closest('[data-tf]').dataset.tf === 'true'; run(); }
          else if (t.closest('[data-go]')) { q.idx = +t.closest('[data-go]').dataset.go; run(); }
          else if (t.closest('#prev')) { q.idx--; run(); }
          else if (t.closest('#next')) { q.idx++; run(); }
          else if (t.closest('#submit')) submit();
          else if (t.closest('#quit') && (await LB.ui.confirm('Quit this quiz? Your answers will be lost.', { danger: true, okLabel: 'Quit quiz' }))) setup();
        } else if (st.q && st.q.score) {
          if (t.closest('#retake')) retake(st.q);
          else if (t.closest('#newq')) setup();
          else if (t.closest('#saveq')) { const s = st.q.score; LB.saveItem('quiz', `Quiz: ${st.q.topic} (${s.percent}%)`, `**${st.q.topic}** · ${st.q.difficulty}\n\nScore: **${s.correct}/${s.total} (${s.percent}%)** in ${C.fmtDuration(st.q.seconds)}\n\n` + st.q.questions.map((it, i) => `${i + 1}. ${it.question} → ${s.details[i].correct ? '✓' : '✗'}`).join('\n'), ['quiz']); }
          else if (t.closest('[data-f]')) results(t.closest('[data-f]').dataset.f);
        }
      });
      el.addEventListener('submit', (e) => { if (e.target.id === 'qf') { e.preventDefault(); generate(); } });
      if (params && params.useDoc && LB.lastDoc) setup({ topic: LB.lastDoc.name.replace(/\.\w+$/, ''), material: LB.lastDoc.text.slice(0, 60000) }); else setup();
    },
  };

  /* =============================== KNOWLEDGE BASE =============================== */
  LB.views.workspace = {
    mount(el, params) {
      const TYPES = [['all', 'All'], ['response', 'AI responses'], ['note', 'Notes'], ['summary', 'Summaries'], ['quiz', 'Quiz results'], ['prompt', 'Prompts']];
      let filter = 'all';
      el.innerHTML = `<div class="vh"><div><h1>Knowledge Base</h1><p>Your saved AI responses, notes, summaries, quiz results and prompts. Search, filter and delete.</p></div><button class="btn primary" id="addN">${icon('plus')} New note or prompt</button></div>
      <div class="row" style="margin-bottom:16px"><input class="in" id="wq" style="flex:1;min-width:200px" placeholder="Search saved items" aria-label="Search saved items"><div class="seg" id="wf">${TYPES.map(([k, l]) => `<button aria-pressed="${k === filter}" data-f="${k}">${l}</button>`).join('')}</div></div><div class="grid3" id="wl"></div>`;
      const draw = () => {
        const q = $('#wq', el).value.trim().toLowerCase();
        const items = store.list('notes').slice().sort((a, b) => b.updatedAt - a.updatedAt).filter((n) => (filter === 'all' || n.type === filter) && (!q || (n.title + ' ' + n.body + ' ' + (n.tags || []).join(' ')).toLowerCase().includes(q)));
        $('#wl', el).innerHTML = items.length ? items.map((n) => `<article class="card item spot"><div class="row sb"><span class="pill">${esc(n.type)}</span><small style="color:var(--tx3)">${LB.ui.ago(n.updatedAt)}</small></div><h4>${esc(n.title)}</h4><div class="pv">${esc(C.stripMd(n.body).slice(0, 220))}</div><div class="row" style="margin-top:auto"><button class="btn sm" data-view="${n.id}">Open</button><button class="btn sm ghost" data-cp="${n.id}" aria-label="Copy ${esc(n.title)}">${icon('copy')}</button><button class="btn sm ghost danger" data-rm="${n.id}" aria-label="Delete ${esc(n.title)}">${icon('trash')}</button></div></article>`).join('') : `<div style="grid-column:1/-1">${LB.ui.empty('bookmark', q || filter !== 'all' ? 'No matching items' : 'Nothing saved yet', q || filter !== 'all' ? 'Try a different search or filter.' : 'Use the Save buttons in chat, study, documents and quizzes, or add a note yourself.', '<button class="btn primary sm" id="addN2">Add a note</button>')}</div>`;
      };
      async function openItem(id) {
        const n = store.get('notes', id); if (!n) return;
        await LB.ui.modal({ title: n.title, wide: true, html: `<div class="kv"><span>Type <b>${esc(n.type)}</b></span><span>Saved <b>${LB.ui.ago(n.updatedAt)}</b></span>${(n.tags || []).map((t) => `<span>#${esc(t)}</span>`).join('')}</div>${md(n.body)}`, buttons: [{ label: 'Copy', value: 'c' }, { label: 'Export', value: 'e' }, { label: 'Delete', value: 'd', variant: 'danger' }, { label: 'Close', value: null, variant: 'primary' }] })
          .then(async (v) => { if (v === 'c') LB.ui.copy(n.body); if (v === 'e') LB.ui.download(n.title.slice(0, 40) + '.md', `# ${n.title}\n\n${n.body}`); if (v === 'd') await del(id); });
      }
      async function del(id) { if (await LB.ui.confirm('Delete this saved item permanently?', { danger: true, okLabel: 'Delete' })) { store.remove('notes', id); draw(); toast('Deleted', 'ok'); } }
      async function addNote() {
        let data = null;
        const r = await LB.ui.modal({ title: 'New note or prompt', html: `<div class="stack"><div><label class="f" for="nt">Title</label><input class="in" id="nt" maxlength="120"></div><div><label class="f" for="nk">Type</label><select class="in" id="nk"><option value="note">Note</option><option value="prompt">Useful prompt</option></select></div><div><label class="f" for="nb">Content (Markdown supported)</label><textarea class="in" id="nb" rows="7" maxlength="20000"></textarea></div><div class="err-text" id="ne" role="alert"></div></div>`,
          buttons: [{ label: 'Cancel', value: false }, { label: 'Save', variant: 'primary', value: true, onClick: (d) => { const t = $('#nt', d).value.trim(), b = $('#nb', d).value.trim(); if (!t || !b) { $('#ne', d).textContent = 'Both a title and content are required.'; return false; } data = { type: $('#nk', d).value, title: t, body: b, tags: [] }; } }] });
        if (r && data) { store.put('notes', data); store.log('save', 'Added ' + data.type + ': ' + data.title); draw(); toast('Saved', 'ok'); }
      }
      el.addEventListener('click', (e) => {
        const t = e.target;
        if (t.closest('#addN') || t.closest('#addN2')) addNote();
        else if (t.closest('[data-f]')) { filter = t.closest('[data-f]').dataset.f; $$('#wf button', el).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.f === filter))); draw(); }
        else if (t.closest('[data-view]')) openItem(t.closest('[data-view]').dataset.view);
        else if (t.closest('[data-cp]')) LB.ui.copy(store.get('notes', t.closest('[data-cp]').dataset.cp).body);
        else if (t.closest('[data-rm]')) del(t.closest('[data-rm]').dataset.rm);
      });
      $('#wq', el).oninput = draw;
      draw();
      if (params.newNote) addNote(); else if (params.view) openItem(params.view);
    },
  };
})();
