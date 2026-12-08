/* LOKI_BOT landing page: particles, reveal, scramble, live demo-engine preview. <LB/> LOKESH B */
(function () {
  const { $, $$, esc, icon } = window.LB.ui;
  const C = LokiCore;
  const reduce = () => document.documentElement.dataset.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* static content blocks */
  $('#brandSlot').innerHTML = LB.ui.brand('#');
  $('#footBrand').innerHTML = LB.ui.brand('#');
  $('#burger').innerHTML = icon('menu');
  $('#pvGo').innerHTML = icon('send');
  $('#yr').textContent = new Date().getFullYear();
  $('#trust').innerHTML = [['shield', 'API keys stay server-side'], ['lock', 'Documents never stored'], ['zap', 'Works in demo mode, no key needed']].map(([i, t]) => `<span>${icon(i)}${t}</span>`).join('');
  $('#fl1').innerHTML = icon('flame') + 'Real streak tracking';
  $('#fl2').innerHTML = icon('shield') + 'Safe markdown rendering';
  $('#fl3').innerHTML = icon('quiz') + 'Auto-scored quizzes';
  const FEATS = [['chat', 'Loki AI Chat', 'An agent-style assistant with web search and citations.', ['Searches the web, cites numbered sources', 'Calculator, notes, sandboxed code', 'Understands images, PDFs, DOCX and code files']], ['brain', 'Memory & Projects', 'It remembers you and works inside your projects.', ['Editable long-term memory, never secrets', 'Project instructions and reference files', 'Voice dictation and read-aloud']], ['study', 'Study Assistant', 'Explain, simplify and revise at four depths.', ['Beginner → exam preparation', 'Notes and revision sheets', 'Copy and export as Markdown']], ['doc', 'Document Summarizer', 'PDF, DOCX and TXT to structured insight.', ['Short and detailed summaries', 'Definitions, actions, questions', 'Chunking for long documents']], ['quiz', 'Quiz Laboratory', 'Generate, take, score and review quizzes.', ['MCQ, true/false, short answer', 'Timer, scoring, explanations', 'History and retakes']], ['career', 'Career Intelligence', 'Resume feedback, skill gaps and interview practice.', ['Resume strength score', 'Roadmaps and project ideas', 'Advisory, never guaranteed']], ['studio', 'Content Studio', 'Emails, posts, docs and outlines in five tones.', ['Edit, copy, regenerate', 'Eight content types', 'Save to Knowledge Base']]];
  $('#fgrid').innerHTML = FEATS.map(([i, t, d, l], k) => `<article class="card spot rv d${k % 3}"><div class="fi">${icon(i)}</div><h3>${t}</h3><p>${d}</p><ul>${l.map((x) => `<li>${x}</li>`).join('')}</ul></article>`).join('');
  $('#flow').innerHTML = [['1', 'Ask or upload', 'Type a question or drop in a PDF, DOCX or TXT.'], ['2', 'Understand', 'Get explanations and summaries in the depth you choose.'], ['3', 'Practise', 'Turn material into quizzes and track real scores.'], ['4', 'Create & grow', 'Draft content, polish your resume and save what matters.']].map(([n, t, d], k) => `<div class="step rv d${k % 3}"><div class="n">${n}</div><h3>${t}</h3><p>${d}</p></div>`).join('');
  $('#caps').innerHTML = [[8, 'Built-in agent tools'], [3, 'Document formats'], [6, 'AI providers'], [3, 'Theme modes']].map(([n, l]) => `<div class="card rv"><b class="grad-text" data-n="${n}">0</b><span style="color:var(--tx2)">${l}</span></div>`).join('');
  $('#chips').innerHTML = ['OpenAI-compatible', 'Groq', 'Gemini', 'OpenRouter', 'Ollama (local)', 'Anthropic', 'Demo engine'].map((x) => `<span class="chip" style="cursor:default">${x}</span>`).join('');
  $('#secg').innerHTML = [['lock', 'Server-side secrets', 'Provider keys live in environment variables, never in frontend code.'], ['shield', 'Safe rendering', 'AI output is escaped before it is formatted, so injected scripts cannot run.'], ['cpu', 'Rate limits & validation', 'Every endpoint validates input, caps request size and rate-limits clients.'], ['upload', 'Upload restrictions', 'Type, extension, content signature and size are checked; files are never saved.'], ['user', 'Hashed passwords', 'Accounts use scrypt with per-user salts and HttpOnly session cookies.'], ['trash', 'You control your data', 'Export or delete everything from Settings at any time.']].map(([i, t, d], k) => `<div class="card rv d${k % 3}"><div class="fi">${icon(i)}</div><div><h4>${t}</h4><p>${d}</p></div></div>`).join('');
  const M = ['AI Chat', 'Study Assistant', 'Document Summarizer', 'Quiz Laboratory', 'Career Intelligence', 'Content Studio', 'Knowledge Base', 'Learning Analytics'];
  $('#marq').innerHTML = [...M, ...M].map((m) => `<span>${icon('zap')}${m}</span>`).join('');

  /* theme + nav */
  $('#lTheme').onclick = () => LB.ui.theme.cycle();
  const nav = $('#lnav');
  const onScroll = () => nav.classList.toggle('stuck', scrollY > 20);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  $('#burger').onclick = () => { const o = nav.classList.toggle('open'); $('#burger').setAttribute('aria-expanded', String(o)); };
  $$('#lmenu a').forEach((a) => a.addEventListener('click', () => { nav.classList.remove('open'); $('#burger').setAttribute('aria-expanded', 'false'); }));

  /* reveal + counters */
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('on'); const n = $('[data-n]', e.target); if (n && !n.dataset.done) { n.dataset.done = 1; LB.ui.animateCount(n, +n.dataset.n, 1000); } io.unobserve(e.target); } }), { threshold: 0.12 });
  $$('.rv').forEach((e) => io.observe(e));
  setTimeout(() => $$('.rv').forEach((e) => { if (e.getBoundingClientRect().top < innerHeight) e.classList.add('on'); }), 60);

  /* headline scramble */
  (function scramble() {
    if (reduce()) return;
    const el = $('#h1a'), final = el.textContent, glyphs = '01<>/{}[]#$%';
    let f = 0;
    const t = setInterval(() => { f++; el.textContent = final.split('').map((ch, i) => (ch === ' ' || i < f / 2 ? ch : glyphs[Math.floor(Math.random() * glyphs.length)])).join(''); if (f > final.length * 2) { el.textContent = final; clearInterval(t); } }, 38);
  })();

  /* preview card tilt */
  const pv = $('#pv');
  pv.parentElement.addEventListener('pointermove', (e) => { if (reduce() || innerWidth < 980) return; const r = pv.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5; pv.style.transform = `perspective(900px) rotateY(${x * 7}deg) rotateX(${-y * 7}deg)`; });
  pv.parentElement.addEventListener('pointerleave', () => (pv.style.transform = ''));

  /* live preview powered by the real demo engine */
  const body = $('#pvBody'), qIn = $('#pvQ'), pvIn = $('#pvIn');
  let tab = 'chat', typing = 0;
  const SAMPLE = 'Photosynthesis is the process by which plants convert light energy into chemical energy. Chlorophyll is a green pigment that absorbs light mostly in the red and blue wavelengths. The Calvin cycle uses ATP and NADPH to convert carbon dioxide into glucose. Plants release oxygen as a by-product of splitting water molecules. Students should review the stages of photosynthesis before the exam.';
  const typeInto = (el, md) => { const id = ++typing; const words = md.split(/(\s+)/); let i = 0, acc = ''; if (reduce()) { el.innerHTML = `<div class="md">${C.mdToHtml(md)}</div>`; return; } (function step() { if (id !== typing) return; acc += words.slice(i, i + 4).join(''); i += 4; el.innerHTML = `<div class="md">${C.mdToHtml(acc)}</div>`; body.scrollTop = body.scrollHeight; if (i < words.length) setTimeout(step, 28); })(); };
  function chatSend(q) {
    q = (q || qIn.value).trim(); if (!q) { qIn.focus(); return; }
    qIn.value = '';
    const r = LokiDemo.chat({ messages: [{ role: 'user', content: q }] });
    body.insertAdjacentHTML('beforeend', `<div class="pv-msg u">${esc(q)}</div><div class="pv-msg b"></div>`);
    typeInto(body.lastElementChild, r.text.replace(/\n\n> 🧪[\s\S]*$/, '') + '\n\n*Demo engine reply*');
    body.scrollTop = body.scrollHeight;
  }
  function showTab(t) {
    tab = t; typing++;
    $$('[data-pv]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pv === t)));
    pvIn.hidden = t !== 'chat';
    if (t === 'chat') { body.innerHTML = '<div class="pv-msg b">Hi! I\'m <b>LOKI_BOT</b>. Ask me to explain a topic like <i>recursion</i>, <i>SQL injection</i> or <i>Big-O</i>, or pick one:<div class="suggest" style="margin-top:10px">' + ['Explain recursion', 'What is hashing?', 'What is 12 * (7 + 3)?'].map((s) => `<button class="chip" data-q="${esc(s)}">${esc(s)}</button>`).join('') + '</div></div>'; }
    if (t === 'quiz') {
      const qs = LokiDemo.quiz({ topic: 'JavaScript', count: 3, type: 'mcq', seed: Date.now() % 997 }).questions; let i = 0, score = 0;
      const draw = () => { if (i >= qs.length) { body.innerHTML = `<div class="pv-msg b" style="align-self:center;text-align:center"><b style="font-size:1.6rem" class="grad-text">${score}/${qs.length}</b><br>Auto-scored. The full Quiz Lab adds timers, review and history.<br><br><button class="btn sm primary" data-pv="quiz">Try again</button></div>`; return; } const q = qs[i]; body.innerHTML = `<div><small style="color:var(--tx3)">Question ${i + 1} of ${qs.length}</small><h3 style="font-size:1.05rem;margin:6px 0 8px">${esc(q.question)}</h3>${q.options.map((o, k) => `<button class="opt" data-o="${k}"><span class="lt">${String.fromCharCode(65 + k)}</span>${esc(o)}</button>`).join('')}</div>`; $$('.opt', body).forEach((b) => (b.onclick = () => { const k = +b.dataset.o; const ok = k === q.answer; if (ok) score++; $$('.opt', body).forEach((x, j) => { x.disabled = true; x.classList.toggle('right', j === q.answer); x.classList.toggle('wrong', j === k && !ok); }); body.insertAdjacentHTML('beforeend', `<div class="note-box" style="margin-top:8px">${ok ? '✓ Correct. ' : '✗ Not quite. '}${esc(q.explanation)}</div>`); setTimeout(() => { i++; draw(); }, 1700); })); };
      draw();
    }
    if (t === 'sum') {
      const s = LokiDemo.summarize(SAMPLE);
      body.innerHTML = `<div class="pv-msg u" style="max-width:100%"><small style="color:var(--tx3)">Sample document</small><br>${esc(SAMPLE)}</div><div class="pv-msg b"></div>`;
      typeInto(body.lastElementChild, `**Short summary**\n${s.short}\n\n**Definitions found**\n${s.definitions.map((d) => `- **${d.term}**: ${d.meaning}`).join('\n') || '- none'}\n\n**Action items**\n${s.actions.map((a) => '- ' + a).join('\n') || '- none'}\n\n*Extractive demo summary*`);
    }
  }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-pv]'); if (b) showTab(b.dataset.pv); const q = e.target.closest('[data-q]'); if (q) chatSend(q.dataset.q); });
  $('#pvGo').onclick = () => chatSend();
  qIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') chatSend(); });
  showTab('chat');

  /* particle network (cursor-reactive, paused when hidden / reduced motion / small screens get fewer nodes) */
  (function particles() {
    const cv = $('#fx'), ctx = cv.getContext('2d'); if (!ctx) return;
    let W, H, pts = [], mx = -999, my = -999, run = !reduce(), dpr = Math.min(2, devicePixelRatio || 1);
    const size = () => { W = cv.width = innerWidth * dpr; H = cv.height = innerHeight * dpr; const n = Math.round(Math.min(90, innerWidth / 16)); pts = Array.from({ length: n }, () => ({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - 0.5) * 0.35 * dpr, vy: (Math.random() - 0.5) * 0.35 * dpr })); };
    size(); addEventListener('resize', size);
    addEventListener('pointermove', (e) => { mx = e.clientX * dpr; my = e.clientY * dpr; }, { passive: true });
    const light = () => document.documentElement.dataset.theme === 'light';
    function frame() {
      if (!run) return;
      ctx.clearRect(0, 0, W, H);
      const col = light() ? '79,70,229' : '139,125,255', link = 150 * dpr;
      for (const p of pts) {
        p.x += p.vx; p.y += p.vy; if (p.x < 0 || p.x > W) p.vx *= -1; if (p.y < 0 || p.y > H) p.vy *= -1;
        const dx = p.x - mx, dy = p.y - my, d = Math.hypot(dx, dy); if (d < 140 * dpr && d > 0) { p.x += (dx / d) * 1.4; p.y += (dy / d) * 1.4; }
        ctx.beginPath(); ctx.arc(p.x, p.y, 1.6 * dpr, 0, 6.283); ctx.fillStyle = `rgba(${col},.8)`; ctx.fill();
      }
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) { const d = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y); if (d < link) { ctx.strokeStyle = `rgba(${col},${(1 - d / link) * 0.35})`; ctx.lineWidth = dpr; ctx.beginPath(); ctx.moveTo(pts[i].x, pts[i].y); ctx.lineTo(pts[j].x, pts[j].y); ctx.stroke(); } }
      for (const p of pts) { const d = Math.hypot(p.x - mx, p.y - my); if (d < 170 * dpr) { ctx.strokeStyle = `rgba(34,211,238,${(1 - d / (170 * dpr)) * 0.6})`; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(mx, my); ctx.stroke(); } }
      requestAnimationFrame(frame);
    }
    document.addEventListener('visibilitychange', () => { run = !document.hidden && !reduce(); if (run) frame(); });
    if (run) frame(); else { ctx.clearRect(0, 0, W, H); }
  })();
})();
