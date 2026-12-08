/* LOKI_BOT tools (1/2): Chat, Study, Content Studio, Career. <LB/> LOKESH B */
(function () {
  const LB = window.LB;
  const { $, $$, esc, icon, toast } = LB.ui;
  const store = LB.store, C = LokiCore;
  const md = (t) => `<div class="md">${C.mdToHtml(t)}</div>`;

  LB.SUGGEST = {
    chat: ['Explain recursion with an example', 'What is SQL injection and how do I prevent it?', 'Write a Python function to check prime numbers', 'Explain Big-O notation simply', 'What is the difference between TCP and UDP?'],
    study: ['Explain hashing vs encryption', 'Closures in JavaScript', 'Database normalization (1NF, 2NF, 3NF)', 'How does a neural network learn?', 'What is the OSI model?'],
    studio: ['Request an internship extension', 'Launched my full-stack AI project', 'Cybersecurity awareness week', 'LOKI_BOT: AI learning workspace'],
  };
  const QC = [['simpler', 'Simpler', 'Explain your previous answer in simpler words for a beginner.'], ['detail', 'More detail', 'Give a more detailed and deeper explanation of your previous answer.'], ['examples', 'Examples', 'Give concrete examples for your previous answer.'], ['steps', 'Step-by-step', 'Re-explain your previous answer step by step as a numbered list.'], ['summary', 'Summary', 'Summarise your previous answer in 3 bullet points.'], ['table', 'As table', 'Reformat your previous answer as a Markdown table.'], ['bullets', 'As bullets', 'Reformat your previous answer as concise bullet points.']];
  LB.QC = QC;
  const qcButtons = () => QC.map(([k, l]) => `<button class="btn sm ghost" data-qc="${k}">${l}</button>`).join('');

  /** renders an error with Retry (+ demo fallback if offered) */
  LB.showError = (box, err, retry, demo) => {
    const showDemo = demo && err.canUseDemo && LB.api.isLive();
    box.innerHTML = `<div class="err-box" role="alert"><b>${esc(err.message || 'Something went wrong.')}</b><div class="row" style="margin-top:12px">${retry ? `<button class="btn sm" data-r>${icon('refresh')} Retry</button>` : ''}${showDemo ? '<button class="btn sm" data-d>Use demo engine instead</button>' : ''}</div></div>`;
    const r = $('[data-r]', box), d = $('[data-d]', box);
    if (r) r.onclick = retry; if (d) d.onclick = demo;
  };
  const raf = (fn) => { let q = 0; return (...a) => { if (q) return; q = requestAnimationFrame(() => { q = 0; fn(...a); }); }; };
  const sugg = (list, attr = 'data-s') => list.map((s) => `<button class="chip" ${attr}="${esc(s)}">${esc(s)}</button>`).join('');

  /* =============================== STUDY =============================== */
  LB.views.study = {
    mount(el) {
      const st = { mode: 'intermediate', action: 'explain', q: '', res: null, seed: 0, ctrl: null };
      const MODES = [['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced'], ['exam', 'Exam prep']];
      const ACTIONS = [['explain', 'Explain concept'], ['simplify', 'Simplify'], ['examples', 'Generate examples'], ['notes', 'Structured notes'], ['revision', 'Revision material'], ['code', 'Programming concept'], ['exam_answer', 'Exam-style answer']];
      el.innerHTML = `<div class="vh"><div><h1>Study Assistant</h1><p>Ask an academic question, then tune the depth: beginner to exam preparation.</p></div><span id="sBadge">${LB.ui.modeBadge(LB.api.engine())}</span></div>
      <div class="split"><form class="card stack" id="sf" novalidate><div><label class="f" for="sq">Topic or question</label><textarea class="in" id="sq" rows="4" maxlength="4000" placeholder="e.g. Explain database normalization"></textarea><div class="err-text" id="sErr" role="alert"></div></div>
        <div><label class="f">Explanation mode</label><div class="seg" id="modeSeg">${MODES.map(([k, l]) => `<button type="button" aria-pressed="${k === st.mode}" data-mode="${k}">${l}</button>`).join('')}</div></div>
        <div><label class="f" for="sa">Task</label><select class="in" id="sa">${ACTIONS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
        <button class="btn primary" type="submit" id="sGo">${icon('wand')} Generate</button>
        <div><label class="f">Smart suggestions</label><div class="suggest">${sugg(LB.SUGGEST.study)}</div></div></form>
        <section class="card out" id="sOut" aria-live="polite">${LB.ui.empty('study', 'Your answer appears here', 'Choose a mode, enter a topic and press Generate.')}</section></div>`;
      const out = $('#sOut', el);
      const bar = () => `<div class="out-bar"><button class="btn sm" data-a="copy">${icon('copy')} Copy</button><button class="btn sm" data-a="export">${icon('download')} Export .md</button><button class="btn sm" data-a="save">${icon('bookmark')} Save</button><button class="btn sm" data-a="regen">${icon('refresh')} Regenerate</button></div><div class="out-bar" style="border:0;margin:0;padding-top:0" aria-label="Response quality controls">${qcButtons()}</div>${st.res.followups && st.res.followups.length ? `<div class="suggest" style="margin-top:12px">${sugg(st.res.followups, 'data-fu')}</div>` : ''}`;
      async function run(over = {}) {
        const q = (over.q || $('#sq', el).value).trim(), err = $('#sErr', el); err.textContent = '';
        if (!q) { err.textContent = 'Enter a topic or question first.'; return; }
        if (st.ctrl) st.ctrl.abort();
        st.q = q; st.mode = over.mode || st.mode; st.action = $('#sa', el).value;
        out.innerHTML = `<div class="row sb"><b>${over.label || 'Generating…'}</b><button class="btn sm" id="stopS">${icon('stop')} Stop</button></div><div id="live" class="md" style="margin-top:12px">${LB.ui.skeleton(5)}</div>`;
        const live = $('#live', out), up = raf((acc) => (live.innerHTML = C.mdToHtml(C.hideFollowups(acc))));
        st.ctrl = new AbortController(); $('#stopS', out).onclick = () => st.ctrl.abort();
        $('#sGo', el).disabled = true;
        try {
          let res;
          if (over.transform) {
            const d = QC.find((x) => x[0] === over.transform);
            res = await LB.api.ai('chat', { messages: [{ role: 'user', content: q }, { role: 'assistant', content: st.res.text }, { role: 'user', content: d[2] }], transform: over.transform }, { signal: st.ctrl.signal, onToken: (t, a) => up(a), forceDemo: over.demo });
          } else res = await LB.api.ai('study', { question: q, mode: st.mode, action: st.action, seed: st.seed }, { signal: st.ctrl.signal, onToken: (t, a) => up(a), forceDemo: over.demo });
          st.res = res; out.innerHTML = `<div class="row sb"><b>${esc(over.label || ACTIONS.find((a) => a[0] === st.action)[1])} · ${MODES.find((m) => m[0] === st.mode)[1]}</b>${LB.ui.modeBadge(res)}</div><div style="margin-top:12px">${md(res.text)}</div>${bar()}`;
          store.log('study', q);
        } catch (e) {
          if (e.code === 'aborted') out.innerHTML = LB.ui.empty('stop', 'Stopped', 'Generation was stopped. Adjust and try again.');
          else LB.showError(out, e, () => run(over), () => run({ ...over, demo: true }));
        }
        $('#sGo', el).disabled = false; st.ctrl = null;
      }
      $('#sf', el).onsubmit = (e) => { e.preventDefault(); run(); };
      $('#modeSeg', el).onclick = (e) => { const b = e.target.closest('[data-mode]'); if (!b) return; st.mode = b.dataset.mode; $$('#modeSeg button', el).forEach((x) => x.setAttribute('aria-pressed', String(x === b))); if (st.res && $('#sq', el).value.trim()) run(); };
      el.onclick = (e) => {
        const s = e.target.closest('[data-s],[data-fu]'); if (s) { $('#sq', el).value = s.dataset.s || s.dataset.fu; return run(); }
        const q = e.target.closest('[data-qc]'); if (q && st.res) { const d = QC.find((x) => x[0] === q.dataset.qc); return run({ transform: q.dataset.qc, q: st.q, label: d[1] + ' version' }); }
        const a = e.target.closest('[data-a]'); if (!a || !st.res) return;
        if (a.dataset.a === 'copy') LB.ui.copy(st.res.text);
        if (a.dataset.a === 'export') LB.ui.download('study_' + st.q.slice(0, 30) + '.md', `# ${st.q}\n\n${st.res.text}\n\n---\nGenerated by LOKI_BOT (<LB/> LOKESH B)`);
        if (a.dataset.a === 'save') LB.saveItem('response', st.q.slice(0, 60), st.res.text, ['study']);
        if (a.dataset.a === 'regen') { st.seed++; run(); }
      };
      this.unmount = () => { if (st.ctrl) st.ctrl.abort(); };
    },
  };

  /* =============================== CONTENT STUDIO =============================== */
  LB.views.studio = {
    mount(el) {
      const TYPES = [['email', 'Professional email'], ['linkedin', 'LinkedIn post'], ['project', 'Project description'], ['blog', 'Blog outline'], ['notes', 'Study notes'], ['presentation', 'Presentation outline'], ['caption', 'Social captions'], ['techdoc', 'Technical docs']];
      const TONES = ['professional', 'friendly', 'creative', 'academic', 'concise'];
      const st = { type: 'email', tone: 'professional', text: '', edit: false, seed: 0, res: null };
      el.innerHTML = `<div class="vh"><div><h1>Content Studio</h1><p>Generate polished writing in five tones, then edit, copy or export it.</p></div><span>${LB.ui.modeBadge(LB.api.engine())}</span></div>
      <div class="split"><form class="card stack" id="cf" novalidate><div><label class="f">Content type</label><div class="suggest" id="tSeg">${TYPES.map(([k, l]) => `<button type="button" class="chip" aria-pressed="${k === st.type}" data-type="${k}">${l}</button>`).join('')}</div></div>
        <div><label class="f">Tone</label><div class="seg" id="toneSeg">${TONES.map((t) => `<button type="button" aria-pressed="${t === st.tone}" data-tone="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div></div>
        <div><label class="f" for="ct">Topic / subject</label><input class="in" id="ct" maxlength="1000" placeholder="e.g. Request an internship extension"><div class="err-text" id="cErr" role="alert"></div></div>
        <div><label class="f" for="cd">Key points (optional, one per line)</label><textarea class="in" id="cd" rows="4" maxlength="3000" placeholder="Built with Node.js&#10;Includes AI quizzes"></textarea></div>
        <button class="btn primary" type="submit" id="cGo">${icon('wand')} Generate</button><div><label class="f">Smart suggestions</label><div class="suggest">${sugg(LB.SUGGEST.studio)}</div></div></form>
        <section class="card out" id="cOut" aria-live="polite">${LB.ui.empty('studio', 'Your content appears here', 'Pick a type and tone, then press Generate.')}</section></div>`;
      const out = $('#cOut', el);
      function paint() {
        const words = (st.text.match(/\S+/g) || []).length;
        out.innerHTML = `<div class="row sb"><b>${TYPES.find((t) => t[0] === st.type)[1]} · ${st.tone}</b>${LB.ui.modeBadge(st.res)}</div><div class="row" style="margin:12px 0"><div class="seg"><button aria-pressed="${!st.edit}" data-v="view">Preview</button><button aria-pressed="${st.edit}" data-v="edit">${icon('edit')} Edit</button></div><small style="color:var(--tx3)" id="wc">${words} words · ${st.text.length} chars</small></div>
        ${st.edit ? `<textarea class="in editor" id="ed" aria-label="Edit generated content">${esc(st.text)}</textarea>` : md(st.text)}
        <div class="out-bar"><button class="btn sm" data-a="copy">${icon('copy')} Copy</button><button class="btn sm" data-a="dl">${icon('download')} Download</button><button class="btn sm" data-a="save">${icon('bookmark')} Save</button><button class="btn sm" data-a="regen">${icon('refresh')} Regenerate</button></div>`;
        const ed = $('#ed', out); if (ed) ed.oninput = () => { st.text = ed.value; $('#wc', out).textContent = `${(st.text.match(/\S+/g) || []).length} words · ${st.text.length} chars`; };
      }
      async function run(demo) {
        const topic = $('#ct', el).value.trim(), err = $('#cErr', el); err.textContent = '';
        if (!topic) { err.textContent = 'Enter a topic first.'; return; }
        out.innerHTML = `<b>Writing…</b><div style="margin-top:12px">${LB.ui.skeleton(6)}</div>`; $('#cGo', el).disabled = true;
        try {
          const res = await LB.api.ai('content', { type: st.type, tone: st.tone, topic, details: $('#cd', el).value, seed: st.seed }, { forceDemo: demo });
          st.res = res; st.text = res.text; st.edit = false; paint(); store.log('content', `${st.type}: ${topic}`);
        } catch (e) { LB.showError(out, e, () => run(), () => run(true)); }
        $('#cGo', el).disabled = false;
      }
      $('#cf', el).onsubmit = (e) => { e.preventDefault(); run(); };
      el.onclick = (e) => {
        const t = e.target.closest('[data-type]'); if (t) { st.type = t.dataset.type; $$('#tSeg .chip', el).forEach((x) => x.setAttribute('aria-pressed', String(x === t))); return; }
        const tn = e.target.closest('[data-tone]'); if (tn) { st.tone = tn.dataset.tone; $$('#toneSeg button', el).forEach((x) => x.setAttribute('aria-pressed', String(x === tn))); return; }
        const s = e.target.closest('[data-s]'); if (s) { $('#ct', el).value = s.dataset.s; $('#ct', el).focus(); return; }
        const v = e.target.closest('[data-v]'); if (v) { st.edit = v.dataset.v === 'edit'; return paint(); }
        const a = e.target.closest('[data-a]'); if (!a || !st.text) return;
        if (a.dataset.a === 'copy') LB.ui.copy(st.text);
        if (a.dataset.a === 'dl') LB.ui.download(`${st.type}_${st.tone}.md`, st.text);
        if (a.dataset.a === 'save') LB.saveItem('response', $('#ct', el).value.slice(0, 60) || st.type, st.text, ['content', st.type]);
        if (a.dataset.a === 'regen') { st.seed++; run(); }
      };
    },
  };

  /* =============================== CAREER =============================== */
  LB.views.career = {
    mount(el) {
      const TABS = [['resume_feedback', 'Resume feedback'], ['resume_improve', 'Improve content'], ['skills', 'Skills'], ['skill_gap', 'Skill gap'], ['interview', 'Interview practice'], ['roadmap', 'Roadmap'], ['projects', 'Project ideas']];
      const prof = store.getPref('careerProfile', { role: store.getPref('role', ''), experience: '', interests: '', skills: '' });
      const st = { tab: 'resume_feedback', resume: store.getPref('resumeDraft', ''), res: null, qs: null, qi: 0, ctrl: null };
      const roles = Object.values(LokiDemo.roles);
      el.innerHTML = `<div class="vh"><div><h1>Career Intelligence</h1><p>Practical, role-aware guidance. Suggestions are advisory and do not guarantee employment outcomes.</p></div><span>${LB.ui.modeBadge(LB.api.engine())}</span></div>
      <div class="split"><section class="card stack"><div><label class="f" for="cr">Target role</label><input class="in" id="cr" list="roles" maxlength="120" placeholder="e.g. Cybersecurity Analyst" value="${esc(prof.role)}"><datalist id="roles">${roles.map((r) => `<option value="${esc(r)}">`).join('')}</datalist></div>
        <div><label class="f" for="ce">Experience level</label><select class="in" id="ce">${['Student / fresher', '0-1 years', '1-3 years', '3+ years'].map((x) => `<option ${prof.experience === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div><label class="f" for="ci">Interests</label><input class="in" id="ci" maxlength="500" placeholder="e.g. AI, security, web apps" value="${esc(prof.interests)}"></div>
        <div><label class="f" for="cs">Your skills</label><input class="in" id="cs" maxlength="1000" placeholder="e.g. Python, React, MySQL, Git" value="${esc(prof.skills)}"></div>
        <div id="resumeBox"><div class="row sb"><label class="f" for="rt" style="margin:0">Resume text</label><button class="btn sm" id="rf" type="button">${icon('upload')} Load file</button><input type="file" id="rfile" accept=".pdf,.docx,.txt,.md" hidden></div><textarea class="in" id="rt" rows="9" maxlength="20000" placeholder="Paste your resume text here, or load a PDF/DOCX/TXT file">${esc(st.resume)}</textarea></div>
        <div class="note-box">Resumes are processed for your request only and are not stored on the server.</div></section>
      <section class="card out"><div class="tabs" role="tablist" id="tabs">${TABS.map(([k, l]) => `<button role="tab" aria-selected="${k === st.tab}" data-tab="${k}">${l}</button>`).join('')}</div><div id="cBody" aria-live="polite"></div></section></div>`;
      const body = $('#cBody', el);
      const grab = () => ({ role: $('#cr', el).value.trim(), experience: $('#ce', el).value, interests: $('#ci', el).value.trim(), skills: $('#cs', el).value.trim(), resumeText: $('#rt', el).value.trim() });
      const saveProf = () => { const g = grab(); store.setPref('careerProfile', { role: g.role, experience: g.experience, interests: g.interests, skills: g.skills }); store.setPref('resumeDraft', g.resumeText.slice(0, 20000)); };
      const DESC = { resume_feedback: 'Scores your resume and lists specific fixes.', resume_improve: 'Rewrites weak bullets with strong verbs and metric placeholders.', skills: 'Finds the skills evident in your resume and inputs.', skill_gap: 'Compares your skills with the target role.', roadmap: 'A phased learning and career plan.', projects: 'Portfolio projects that demonstrate the right skills.' };
      function showTab() {
        $$('#tabs button', el).forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === st.tab)));
        $('#resumeBox', el).hidden = !['resume_feedback', 'resume_improve', 'skills', 'skill_gap'].includes(st.tab);
        if (st.tab === 'interview') return showInterview();
        body.innerHTML = `<p style="color:var(--tx2)">${DESC[st.tab]}</p><button class="btn primary" id="runC">${icon('wand')} ${TABS.find((t) => t[0] === st.tab)[1]}</button><div id="cRes" style="margin-top:18px" aria-live="polite"></div>`;
        $('#runC', el).onclick = () => runTask();
      }
      async function runTask(demo) {
        saveProf(); const g = grab(), box = $('#cRes', el);
        box.innerHTML = LB.ui.skeleton(6); $('#runC', el).disabled = true;
        try {
          const res = await LB.api.ai('career', { task: st.tab, ...g }, { forceDemo: demo });
          st.res = res;
          box.innerHTML = `<div class="row sb"><span class="pill demo" style="visibility:hidden"></span>${LB.ui.modeBadge(res)}</div>${typeof res.score === 'number' ? `<div class="card" style="margin:10px 0"><div class="row sb"><b>Resume strength</b><b class="grad-text" style="font-size:1.6rem">${res.score}/100</b></div><div class="meter" role="meter" aria-valuenow="${res.score}" aria-valuemin="0" aria-valuemax="100"><i id="mt"></i></div></div>` : ''}${md(res.text)}<div class="out-bar"><button class="btn sm" data-a="copy">${icon('copy')} Copy</button><button class="btn sm" data-a="dl">${icon('download')} Export</button><button class="btn sm" data-a="save">${icon('bookmark')} Save</button></div>`;
          const m = $('#mt', box); if (m) requestAnimationFrame(() => (m.style.width = res.score + '%'));
          store.log('career', TABS.find((t) => t[0] === st.tab)[1]);
        } catch (e) { LB.showError(box, e, () => runTask(), () => runTask(true)); }
        $('#runC', el).disabled = false;
      }
      function showInterview() {
        if (!st.qs) { body.innerHTML = `<p style="color:var(--tx2)">Generate role-specific questions, then practise answering each one and get feedback.</p><button class="btn primary" id="genQ">${icon('wand')} Generate interview questions</button><div id="iRes" style="margin-top:16px"></div>`; $('#genQ', el).onclick = () => genQ(); return; }
        const q = st.qs[st.qi];
        body.innerHTML = `<div class="row sb"><b>Question ${st.qi + 1} of ${st.qs.length}</b><div class="row"><button class="btn sm" id="pq" ${st.qi === 0 ? 'disabled' : ''}>${icon('left')}</button><button class="btn sm" id="nq" ${st.qi === st.qs.length - 1 ? 'disabled' : ''}>${icon('right')}</button><button class="btn sm" id="newQ">${icon('refresh')} New set</button></div></div><div class="qprog" style="margin:10px 0"><i style="width:${((st.qi + 1) / st.qs.length) * 100}%"></i></div>
        <div class="card" style="margin-bottom:12px"><h3 style="margin:0">${esc(q.question)}</h3>${q.tip ? `<p style="color:var(--tx3);margin:8px 0 0;font-size:.85rem">Hint: ${esc(q.tip)}</p>` : ''}</div>
        <label class="f" for="ans">Your answer</label><textarea class="in" id="ans" rows="6" maxlength="4000" placeholder="Type your answer as you would say it in an interview. Use real examples (STAR method).">${esc(q.answer || '')}</textarea><div class="err-text" id="aErr" role="alert"></div>
        <div class="row" style="margin-top:10px"><button class="btn primary" id="evalA">${icon('check')} Evaluate my answer</button></div><div id="iRes" style="margin-top:16px" aria-live="polite">${q.feedback ? md(q.feedback) : ''}</div>`;
        $('#pq', el).onclick = () => { st.qi--; showInterview(); }; $('#nq', el).onclick = () => { st.qi++; showInterview(); };
        $('#newQ', el).onclick = () => { st.qs = null; st.qi = 0; showInterview(); };
        $('#ans', el).oninput = (e) => (q.answer = e.target.value);
        $('#evalA', el).onclick = async () => {
          const a = $('#ans', el).value.trim(), er = $('#aErr', el); er.textContent = ''; if (a.split(/\s+/).length < 3) { er.textContent = 'Write at least a short answer first.'; return; }
          const box = $('#iRes', el); box.innerHTML = LB.ui.skeleton(4); $('#evalA', el).disabled = true;
          try { const g = grab(); const r = await LB.api.ai('career', { task: 'interview_eval', role: g.role, experience: g.experience, question: q.question, answer: a }); q.feedback = r.text; box.innerHTML = `<div class="row sb"><span></span>${LB.ui.modeBadge(r)}</div>${md(r.text)}`; store.log('career', 'Interview practice'); }
          catch (e) { LB.showError(box, e, () => $('#evalA', el).click()); }
          $('#evalA', el).disabled = false;
        };
      }
      async function genQ(demo) {
        saveProf(); const g = grab(), box = $('#iRes', el); box.innerHTML = LB.ui.skeleton(4);
        try { const r = await LB.api.ai('career', { task: 'interview_questions', ...g }, { forceDemo: demo }); st.qs = r.questions; st.qi = 0; showInterview(); }
        catch (e) { LB.showError(box, e, () => genQ(), () => genQ(true)); }
      }
      $('#tabs', el).onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) { st.tab = b.dataset.tab; showTab(); } };
      $('#rf', el).onclick = () => $('#rfile', el).click();
      $('#rfile', el).onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try { toast('Reading ' + f.name + '…'); const r = await LB.api.extract(f); $('#rt', el).value = r.text.slice(0, 20000); toast(`Loaded ${r.words} words`, 'ok'); } catch (er) { toast(er.message, 'err', 5000); }
        e.target.value = '';
      };
      el.addEventListener('input', (e) => { if (e.target.id === 'rt') st.resume = e.target.value; });
      body.onclick = (e) => { const a = e.target.closest('[data-a]'); if (!a || !st.res) return; const title = TABS.find((t) => t[0] === st.tab)[1]; if (a.dataset.a === 'copy') LB.ui.copy(st.res.text); if (a.dataset.a === 'dl') LB.ui.download('career_' + st.tab + '.md', st.res.text + '\n\n*Advisory only; not a guarantee of employment outcomes. Generated by LOKI_BOT (<LB/> LOKESH B).*'); if (a.dataset.a === 'save') LB.saveItem('response', title + ': ' + (grab().role || 'career'), st.res.text, ['career']); };
      showTab();
    },
  };
})();
