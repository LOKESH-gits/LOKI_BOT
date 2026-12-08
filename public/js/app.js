/* LOKI_BOT app shell: router, dashboard, command palette, notifications, settings, profile, auth. <LB/> LOKESH B */
(function () {
  const LB = window.LB;
  const { $, $$, esc, icon, toast } = LB.ui;
  const store = LB.store, C = LokiCore;

  const NAV = [
    { id: 'dashboard', label: 'Dashboard', ic: 'dashboard' },
    { id: 'chat', label: 'Loki AI Chat', ic: 'chat', d: 'AI assistant with web search, tools, images, files and citations.' },
    { id: 'study', label: 'Study Assistant', ic: 'study', d: 'Explain, simplify and revise any topic at four difficulty levels.' },
    { id: 'docs', label: 'Doc Summarizer', ic: 'doc', d: 'Upload PDF, DOCX or TXT and get summaries, definitions and questions.' },
    { id: 'quiz', label: 'Quiz Laboratory', ic: 'quiz', d: 'Generate, take, score and review quizzes from a topic or your notes.' },
    { id: 'career', label: 'Career Intelligence', ic: 'career', d: 'Resume feedback, skill gaps, interview practice and roadmaps.' },
    { id: 'studio', label: 'Content Studio', ic: 'studio', d: 'Emails, LinkedIn posts, docs and outlines in five tones.' },
    { sep: true },
    { id: 'projects', label: 'Projects', ic: 'folder', d: 'Chats with shared instructions and reference files.' },
    { id: 'memory', label: 'Memory', ic: 'brain', d: 'Facts LOKI_BOT remembers about you. View, edit and delete.' },
    { id: 'workspace', label: 'Knowledge Base', ic: 'bookmark' },
    { id: 'settings', label: 'Settings', ic: 'settings' },
    { id: 'profile', label: 'Profile', ic: 'user' },
  ];
  LB.NAV = NAV;
  LB.views = LB.views || {};
  LB.params = {};
  LB.go = (id, params) => { LB.params = params || {}; if (location.hash === '#/' + id) render(); else location.hash = '#/' + id; };
  LB.saveItem = (type, title, body, tags = []) => { const it = store.put('notes', { type, title: String(title).slice(0, 120) || 'Untitled', body, tags }); toast('Saved to Knowledge Base', 'ok'); store.log('save', 'Saved: ' + it.title); return it; };

  /* ---------- shell ---------- */
  const shellHTML = () => `
  <div class="shell" id="shell">
    <aside class="side" id="side" aria-label="Primary">${LB.ui.brand()}
      <nav class="nav" aria-label="Main navigation">${NAV.map((n) => (n.sep ? '<div class="sep"></div>' : `<a href="#/${n.id}" data-nav="${n.id}" title="${esc(n.label)}">${icon(n.ic)}<span>${esc(n.label)}</span></a>`)).join('')}</nav>
      <div class="side-foot"><span class="lb-tag">&lt;LB/&gt; LOKESH B</span><br><br>LOKI_BOT v1.0</div>
    </aside>
    <div class="scrim" id="scrim"></div>
    <div class="main">
      <header class="top">
        <button class="btn ghost icon" id="menuBtn" aria-label="Open navigation" aria-expanded="false" aria-controls="side">${icon('menu')}</button>
        <button class="btn ghost icon" id="collapseBtn" aria-label="Collapse sidebar">${icon('menu')}</button>
        <span class="title" id="pageTitle">LOKI_BOT</span>
        <button class="search" id="searchBtn" aria-label="Search and commands (Ctrl+K)">${icon('search')}<span>Search tools, chats, notes…</span><kbd>Ctrl K</kbd></button>
        <span class="grow"></span>
        <span id="modePill"></span>
        <div class="menu-wrap"><button class="btn ghost icon" id="bellBtn" aria-label="Notifications" aria-haspopup="true" aria-expanded="false">${icon('bell')}<span class="badge-dot" id="bellDot" hidden>0</span></button><div class="menu" id="bellMenu" hidden role="menu"></div></div>
        <button class="btn ghost icon" id="themeBtn" aria-label="Switch theme"><span data-theme-icon></span></button>
        <div class="menu-wrap"><button class="avatar" id="profBtn" aria-label="Profile menu" aria-haspopup="true" aria-expanded="false"></button><div class="menu" id="profMenu" hidden role="menu"></div></div>
      </header>
      <main id="main" tabindex="-1"></main>
      <footer class="foot"><span class="lb-tag">&lt;LB/&gt; LOKESH B</span> &nbsp; LOKI_BOT · INTELLECT AI — Think Beyond. Learn Smarter. Create Without Limits.</footer>
    </div>
  </div>`;

  const userName = () => store.getPref('name', (store.S.user && store.S.user.name) || 'Learner');
  const initials = () => userName().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || 'LB';
  function refreshChrome() {
    $('#profBtn').textContent = initials();
    const e = LB.api.engine();
    $('#modePill').innerHTML = LB.ui.modeBadge({ mode: e.mode, model: e.model, provider: e.provider });
    $('#modePill').title = e.mode === 'live' ? 'Live AI provider connected' : 'No AI provider configured: running the local demo engine';
    const u = store.S.user;
    $('#profMenu').innerHTML = `<div class="mh">${u ? esc(u.email) : 'Guest (this browser)'}</div><a href="#/profile" role="menuitem">${icon('user')} Profile</a><a href="#/settings" role="menuitem">${icon('settings')} Settings</a><button class="mi" data-theme-cycle role="menuitem"><span data-theme-icon></span> Switch theme</button>${u ? `<button class="mi" id="logoutBtn" role="menuitem">${icon('logout')} Log out</button>` : `<a href="#/auth" role="menuitem">${icon('lock')} Log in / Register</a>`}`;
    LB.ui.theme.apply();
    refreshBell();
  }
  function notifications() {
    const s = store.stats(), out = [], e = LB.api.engine();
    if (e.mode !== 'live') out.push({ ic: 'cpu', t: 'Demo engine active', d: LB.api.isStatic() ? 'Static mode: no server detected. Responses come from the in-browser demo engine.' : 'No AI key configured on the server. Add AI_API_KEY to enable live AI.' });
    if (s.streak > 0 && !s.activeToday) out.push({ ic: 'flame', t: `Keep your ${s.streak}-day streak`, d: 'Complete any activity today to extend it.' });
    else if (s.streak > 0) out.push({ ic: 'flame', t: `${s.streak}-day streak!`, d: 'You are active today. Nice work.' });
    const q = store.list('quizzes').slice(-1)[0];
    if (q) out.push({ ic: 'quiz', t: `Last quiz: ${q.percent}%`, d: `${q.topic} · ${C.esc(String(q.correct))}/${q.total} correct` });
    out.push({ ic: 'shield', t: store.S.mode === 'remote' ? 'Account storage on' : 'Local storage mode', d: store.S.mode === 'remote' ? 'Your data is saved to your account database.' : 'Your data stays in this browser. Log in to save it to your account.' });
    return out;
  }
  function refreshBell() {
    const list = notifications(), sig = list.map((n) => n.t).join('|'), unread = store.getPref('notifSeen', '') !== sig;
    $('#bellMenu').innerHTML = '<div class="mh">Notifications</div>' + list.map((n) => `<div class="act" style="padding:10px 12px">${`<span class="ai">${icon(n.ic)}</span>`}<div><b>${esc(n.t)}</b><br><small style="color:var(--tx3)">${esc(n.d)}</small></div></div>`).join('');
    const dot = $('#bellDot'); dot.hidden = !unread; dot.textContent = list.length;
    $('#bellBtn').dataset.sig = sig;
  }
  function toggleMenu(btn, menu, force) {
    const open = force === undefined ? menu.hidden : force;
    $$('.menu').forEach((m) => { if (m !== menu) { m.hidden = true; m.previousElementSibling && m.previousElementSibling.setAttribute('aria-expanded', 'false'); } });
    menu.hidden = !open; btn.setAttribute('aria-expanded', String(open));
    if (open && btn.id === 'bellBtn') { store.setPref('notifSeen', btn.dataset.sig); $('#bellDot').hidden = true; }
  }
  function bindShell() {
    const shell = $('#shell');
    const openNav = (o) => { shell.classList.toggle('open', o); $('#menuBtn').setAttribute('aria-expanded', String(o)); if (o) $('#side .nav a[aria-current]').focus(); };
    $('#menuBtn').onclick = () => openNav(!shell.classList.contains('open'));
    $('#scrim').onclick = () => openNav(false);
    $('#collapseBtn').onclick = () => { shell.classList.toggle('compact'); store.setPref('compact', shell.classList.contains('compact')); };
    if (store.getPref('compact', false)) shell.classList.add('compact');
    $('#searchBtn').onclick = () => openPalette();
    $('#themeBtn').onclick = () => { LB.ui.theme.cycle(); };
    $('#bellBtn').onclick = (e) => { e.stopPropagation(); toggleMenu($('#bellBtn'), $('#bellMenu')); };
    $('#profBtn').onclick = (e) => { e.stopPropagation(); toggleMenu($('#profBtn'), $('#profMenu')); };
    document.addEventListener('click', (e) => { if (!e.target.closest('.menu-wrap')) $$('.menu').forEach((m) => (m.hidden = true)); const tc = e.target.closest('[data-theme-cycle]'); if (tc) LB.ui.theme.cycle(); if (e.target.closest('#logoutBtn')) doLogout(); if (e.target.closest('.menu a')) $$('.menu').forEach((m) => (m.hidden = true)); });
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
      if (e.key === 'Escape') { openNav(false); $$('.menu').forEach((m) => (m.hidden = true)); }
    });
    $$('#side .nav a').forEach((a) => a.addEventListener('click', () => openNav(false)));
  }
  async function doLogout() { await store.logout(); toast('Logged out. Showing this browser\'s local data.', 'ok'); refreshChrome(); render(); }

  /* ---------- router ---------- */
  let current = null;
  async function render() {
    const id = (location.hash.replace(/^#\//, '').split('?')[0]) || 'dashboard';
    const v = LB.views[id] || LB.views.dashboard;
    const rid = LB.views[id] ? id : 'dashboard';
    if (current && current.unmount) { try { current.unmount(); } catch { /* ignore */ } }
    current = v;
    const main = $('#main');
    main.innerHTML = '';
    const wrap = document.createElement('div'); wrap.className = 'view'; wrap.id = 'view-' + rid; main.appendChild(wrap);
    $$('#side .nav a').forEach((a) => (a.dataset.nav === rid ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
    const n = NAV.find((x) => x.id === rid);
    const t = (n && n.label) || (rid === 'auth' ? 'Account' : 'LOKI_BOT');
    $('#pageTitle').textContent = t; document.title = t + ' — LOKI_BOT by LOKESH B';
    try { await v.mount(wrap, LB.params); } catch (e) { console.error(e); wrap.innerHTML = `<div class="err-box"><b>Something went wrong loading this page.</b><br>${esc(e.message)}<br><br><a class="btn" href="#/dashboard">Back to dashboard</a></div>`; }
    LB.params = {};
    window.scrollTo({ top: 0 });
    const h = $('h1', wrap); if (h) { h.setAttribute('tabindex', '-1'); }
    refreshBell();
  }

  /* ---------- command palette ---------- */
  function openPalette() {
    if ($('dialog.cmd')) return;
    const d = document.createElement('dialog'); d.className = 'cmd'; d.setAttribute('aria-label', 'Command palette');
    d.innerHTML = `<input id="cmdIn" role="combobox" aria-expanded="true" aria-controls="cmdRes" autocomplete="off" placeholder="Type a command, tool, conversation or note…" aria-label="Command search"><div class="res" id="cmdRes" role="listbox"></div><div class="cmd-foot"><span>↑↓ navigate</span><span>↵ select</span><span>esc close</span></div>`;
    document.body.appendChild(d);
    const inp = $('#cmdIn', d), res = $('#cmdRes', d);
    const themeSet = (t) => () => { LB.ui.theme.set(t); toast('Theme: ' + t, 'ok', 1500); };
    const base = [
      ...NAV.filter((n) => n.id).map((n) => ({ g: 'Open', ic: n.ic, t: n.label, k: n.id + ' ' + n.label + ' ' + (n.d || ''), run: () => LB.go(n.id) })),
      { g: 'Actions', ic: 'plus', t: 'New AI conversation', k: 'new chat conversation', run: () => LB.go('chat', { newChat: true }) },
      { g: 'Actions', ic: 'quiz', t: 'Start a quiz', k: 'start quiz test', run: () => LB.go('quiz') },
      { g: 'Actions', ic: 'doc', t: 'Create a new document summary', k: 'new document upload summarise pdf', run: () => LB.go('docs') },
      { g: 'Actions', ic: 'edit', t: 'Add a note to Knowledge Base', k: 'new note save', run: () => LB.go('workspace', { newNote: true }) },
      { g: 'Actions', ic: 'settings', t: 'Open settings', k: 'settings preferences', run: () => LB.go('settings') },
      { g: 'Theme', ic: 'moon', t: 'Switch to dark theme', k: 'theme dark', run: themeSet('dark') },
      { g: 'Theme', ic: 'sun', t: 'Switch to light theme', k: 'theme light', run: themeSet('light') },
      { g: 'Theme', ic: 'monitor', t: 'Use system theme', k: 'theme system auto', run: themeSet('system') },
    ];
    let items = [], sel = 0;
    const build = (q) => {
      q = q.trim().toLowerCase();
      const dyn = [
        ...store.list('conversations').map((c) => ({ g: 'Conversations', ic: 'chat', t: c.title, k: c.title, run: () => LB.go('chat', { open: c.id }) })),
        ...store.list('notes').map((n) => ({ g: 'Knowledge Base', ic: 'bookmark', t: n.title, k: n.title + ' ' + (n.body || '').slice(0, 200), run: () => LB.go('workspace', { view: n.id }) })),
      ];
      const all = [...base, ...dyn];
      items = (q ? all.filter((x) => q.split(/\s+/).every((w) => (x.t + ' ' + x.k).toLowerCase().includes(w))) : all.slice(0, 14)).slice(0, 30);
      sel = 0; draw();
    };
    const draw = () => {
      if (!items.length) { res.innerHTML = '<div class="empty" style="padding:24px">No matches. Try “quiz”, “settings” or part of a chat title.</div>'; return; }
      let g = '';
      res.innerHTML = items.map((x, i) => { const head = x.g !== g ? `<div class="grp">${esc(x.g)}</div>` : ''; g = x.g; return head + `<button class="it" role="option" data-i="${i}" aria-selected="${i === sel}">${icon(x.ic)}<span>${esc(x.t)}</span><small>${i === sel ? '↵' : ''}</small></button>`; }).join('');
      const s = $('[aria-selected="true"]', res); if (s) s.scrollIntoView({ block: 'nearest' });
    };
    const run = (i) => { const it = items[i]; if (!it) return; d.close(); it.run(); };
    inp.addEventListener('input', () => build(inp.value));
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % Math.max(1, items.length); draw(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + items.length) % Math.max(1, items.length); draw(); }
      else if (e.key === 'Enter') { e.preventDefault(); run(sel); }
    });
    res.addEventListener('click', (e) => { const b = e.target.closest('.it'); if (b) run(+b.dataset.i); });
    res.addEventListener('mousemove', (e) => { const b = e.target.closest('.it'); if (b && +b.dataset.i !== sel) { sel = +b.dataset.i; $$('.it', res).forEach((x, i) => x.setAttribute('aria-selected', String(i === sel))); } });
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => d.remove());
    build(''); d.showModal(); inp.focus();
  }
  LB.openPalette = openPalette;

  /* ---------- dashboard ---------- */
  function heatmap(act) {
    const counts = {}; act.forEach((a) => (counts[a.day] = (counts[a.day] || 0) + 1));
    const today = new Date(); today.setHours(12, 0, 0, 0);
    const start = new Date(today); start.setDate(start.getDate() - 83);
    let cells = '<i style="visibility:hidden"></i>'.repeat(start.getDay());
    for (let i = 0; i < 84; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const k = C.dateKey(d), n = counts[k] || 0, l = n === 0 ? '' : n < 2 ? 'l1' : n < 4 ? 'l2' : n < 7 ? 'l3' : 'l4';
      cells += `<i class="${l} ${k === C.dateKey() ? 'today' : ''}" title="${k}: ${n} activit${n === 1 ? 'y' : 'ies'}"></i>`;
    }
    return `<div class="heat" role="img" aria-label="Activity over the last 12 weeks">${cells}</div>`;
  }
  function trendChart(quizzes) {
    const q = quizzes.slice(-10);
    if (!q.length) return LB.ui.empty('quiz', 'No quiz scores yet', 'Take a quiz and your score trend appears here.', '<a class="btn primary sm" href="#/quiz">Start a quiz</a>');
    const W = 600, H = 190, px = 34, py = 18, n = q.length;
    const x = (i) => px + (n === 1 ? (W - px * 2) / 2 : (i * (W - px * 2)) / (n - 1)), y = (v) => H - py - (v / 100) * (H - py * 2);
    const d = q.map((a, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(a.percent).toFixed(1)}`).join(' ');
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Quiz score trend: ${q.map((a) => a.percent + '%').join(', ')}"><defs><linearGradient id="cg" x1="0" x2="1"><stop offset="0" stop-color="#8b5cf6"/><stop offset="1" stop-color="#22d3ee"/></linearGradient></defs>
      ${[0, 50, 100].map((v) => `<line x1="${px}" x2="${W - px}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-dasharray="4 5"/><text x="4" y="${y(v) + 3}">${v}%</text>`).join('')}
      ${n > 1 ? `<path class="ln" d="${d}"/>` : ''}${q.map((a, i) => `<circle cx="${x(i)}" cy="${y(a.percent)}" r="5" fill="var(--solid)" stroke="#22d3ee" stroke-width="3"><title>${esc(a.topic)}: ${a.percent}%</title></circle>`).join('')}</svg>`;
  }
  const ACT_IC = { chat: 'chat', study: 'study', doc: 'doc', quiz: 'quiz', career: 'career', content: 'studio', save: 'bookmark' };
  LB.views.dashboard = {
    mount(el) {
      const s = store.stats(), e = LB.api.engine(), hour = new Date().getHours();
      const hi = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
      const tiles = [['Quizzes completed', s.quizzes, 'quiz', ''], ['Average score', s.avg, 'zap', '%'], ['Documents processed', s.docs, 'doc', ''], ['Study sessions', s.study, 'study', ''], ['Saved notes', s.notes, 'bookmark', ''], ['Day streak', s.streak, 'flame', ' 🔥']];
      el.innerHTML = `
      <section class="hello"><div class="row sb"><div><span class="lb-tag">&lt;LB/&gt; LOKESH B</span><h1 style="margin-top:12px">${hi}, <span class="grad-text">${esc(userName().split(' ')[0])}</span></h1>
        <p style="color:var(--tx2);margin:0;max-width:56ch">Welcome to <b>LOKI_BOT</b>: one workspace to learn, create, analyse and achieve more. ${s.streak ? `You are on a <b>${s.streak}-day</b> streak${s.activeToday ? '' : ' — do something today to keep it'}.` : 'Start any activity to begin your streak.'}</p></div>
        <div class="stack" style="align-items:flex-end">${LB.ui.modeBadge({ mode: e.mode, model: e.model, provider: e.provider })}<small style="color:var(--tx3)">Storage: ${store.S.mode === 'remote' ? 'your account (server database)' : 'this browser (local)'}</small></div></div>
        <div class="row" style="margin-top:18px"><a class="btn primary" href="#/chat" data-new-chat>${icon('plus')} New chat</a><a class="btn" href="#/quiz">${icon('quiz')} Start a quiz</a><a class="btn" href="#/docs">${icon('upload')} Upload document</a><button class="btn" id="qaNote">${icon('edit')} Quick note</button><button class="btn ghost" id="qaCmd">${icon('command')} Commands <kbd style="font:600 .7rem var(--mono)">Ctrl K</kbd></button></div></section>
      ${e.mode !== 'live' ? `<div class="note-box" style="margin-bottom:20px"><b>${LB.api.isStatic() ? 'Static demo mode.' : 'Demo mode.'}</b> Responses come from LOKI_BOT's local rule-based engine and are labelled “Demo engine”. ${LB.api.isStatic() ? 'Run <code>npm start</code> for the full server, then add an AI key for live responses.' : 'Add <code>AI_API_KEY</code> to the server <code>.env</code> to switch to a live AI provider.'}</div>` : ''}
      <div class="stats">${tiles.map(([k, v, ic, suf], i) => `<div class="card stat spot"><div class="k"><span class="${ic === 'flame' && v ? 'flame' : ''}">${icon(ic)}</span>${k}</div><div class="n"><span data-count="${v}">0</span>${suf}</div></div>`).join('')}</div>
      <div class="grid2"><div class="card"><div class="row sb"><h3 style="margin:0">Quiz score trend</h3><small style="color:var(--tx3)">last 10 quizzes</small></div><div style="margin-top:12px">${trendChart(store.list('quizzes'))}</div></div>
        <div class="card"><div class="row sb"><h3 style="margin:0">Activity</h3><small style="color:var(--tx3)">last 12 weeks · best streak ${s.longest}</small></div><div style="margin-top:14px">${heatmap(s.activity)}</div></div></div>
      <h3 style="margin:26px 0 12px">AI tools</h3>
      <div class="grid3">${NAV.filter((n) => n.d).map((n) => `<a class="card tool spot" href="#/${n.id}"><span class="ti">${icon(n.ic)}</span><h3>${esc(n.label)}</h3><p>${esc(n.d)}</p></a>`).join('')}</div>
      <div class="card" style="margin-top:20px"><h3>Recent activity</h3>${s.activity.length ? s.activity.slice(-8).reverse().map((a) => `<div class="act"><span class="ai">${icon(ACT_IC[a.type] || 'zap')}</span><span>${esc(a.title)}</span><time>${LB.ui.ago(a.ts)}</time></div>`).join('') : LB.ui.empty('clock', 'Nothing yet', 'Your real activity (chats, quizzes, documents) will appear here. No fake numbers.')}</div>`;
      $$('[data-count]', el).forEach((n) => LB.ui.animateCount(n, +n.dataset.count));
      $('#qaCmd', el).onclick = openPalette;
      $('#qaNote', el).onclick = () => LB.go('workspace', { newNote: true });
      $('[data-new-chat]', el).onclick = (ev) => { ev.preventDefault(); LB.go('chat', { newChat: true }); };
    },
  };

  /* ---------- auth ---------- */
  LB.views.auth = {
    mount(el) {
      if (LB.api.isStatic()) { el.innerHTML = `<div class="auth-wrap"><div class="card auth-card"><div style="text-align:center;margin-bottom:14px">${LB.ui.mark()}</div><h2>Accounts need the server</h2><p style="color:var(--tx2)">You are running the static demo, so everything is saved in this browser only. Start the Node server (<code>npm start</code>) to register, log in and store data in the database.</p><a class="btn primary" href="#/dashboard">Continue in local mode</a></div></div>`; return; }
      if (store.S.user) { LB.go('settings'); return; }
      let tab = 'login';
      const draw = () => {
        el.innerHTML = `<div class="auth-wrap"><div class="card auth-card glow-card"><div style="text-align:center;margin-bottom:6px">${LB.ui.mark()}</div><div style="text-align:center"><span class="lb-tag">&lt;LB/&gt; LOKESH B</span><h2 style="margin-top:10px">${tab === 'login' ? 'Welcome back' : 'Create your account'}</h2><p style="color:var(--tx2)">${tab === 'login' ? 'Log in to sync your chats, quizzes and notes.' : 'Passwords are hashed with scrypt. Nothing is stored in plain text.'}</p></div>
        <form id="af" class="stack" novalidate>${tab === 'register' ? '<div><label class="f" for="an">Name</label><input class="in" id="an" autocomplete="name" required minlength="2" maxlength="60"></div>' : ''}
        <div><label class="f" for="ae">Email</label><input class="in" id="ae" type="email" autocomplete="email" required></div>
        <div><label class="f" for="ap">Password</label><input class="in" id="ap" type="password" autocomplete="${tab === 'login' ? 'current-password' : 'new-password'}" required minlength="8"><small style="color:var(--tx3)">${tab === 'register' ? '8+ characters with a letter and a number.' : ''}</small></div>
        <div class="err-text" id="ae-err" role="alert"></div><button class="btn primary" type="submit">${tab === 'login' ? 'Log in' : 'Create account'}</button></form>
        <div class="row" style="justify-content:space-between;margin-top:14px"><button class="btn ghost sm" id="sw">${tab === 'login' ? 'Need an account? Register' : 'Have an account? Log in'}</button><a class="btn ghost sm" href="#/dashboard">Continue as guest</a></div></div></div>`;
        $('#sw', el).onclick = () => { tab = tab === 'login' ? 'register' : 'login'; draw(); };
        $('#af', el).onsubmit = async (ev) => {
          ev.preventDefault(); const err = $('#ae-err', el); err.textContent = '';
          const email = $('#ae', el).value.trim(), pw = $('#ap', el).value, name = tab === 'register' ? $('#an', el).value.trim() : '';
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return (err.textContent = 'Enter a valid email address.');
          if (pw.length < 8) return (err.textContent = 'Password must be at least 8 characters.');
          if (tab === 'register' && (name.length < 2 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw))) return (err.textContent = name.length < 2 ? 'Enter your name.' : 'Password needs a letter and a number.');
          const btn = $('button[type=submit]', el); btn.disabled = true;
          try { if (tab === 'login') await store.login(email, pw); else await store.register(name, email, pw); toast('Welcome, ' + store.S.user.name + '!', 'ok'); refreshChrome(); LB.go('dashboard'); }
          catch (e) { err.textContent = e.message; btn.disabled = false; }
        };
      };
      draw();
    },
  };

  /* ---------- settings ---------- */
  LB.views.settings = {
    mount(el) {
      const e = LB.api.engine(), th = LB.ui.theme.get(), u = store.S.user;
      let motion = 'on'; try { motion = localStorage.getItem('loki_bot:motion') || 'on'; } catch { /* ignore */ }
      el.innerHTML = `<div class="vh"><div><h1>Settings</h1><p>Appearance, AI engine, storage and privacy controls.</p></div></div>
      <div class="stack" style="max-width:860px">
      <section class="card"><h3>Appearance</h3><div class="row" style="gap:18px"><div><label class="f">Theme</label><div class="seg" id="thSeg">${['dark', 'light', 'system'].map((t) => `<button aria-pressed="${th === t}" data-t="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div></div>
        <div><label class="f">Animations</label><div class="seg" id="moSeg">${['on', 'off'].map((t) => `<button aria-pressed="${motion === t}" data-m="${t}">${t === 'on' ? 'Full motion' : 'Reduced'}</button>`).join('')}</div></div></div>
        <p style="color:var(--tx3);font-size:.82rem;margin:12px 0 0">Your OS “reduce motion” setting is always respected. Theme is saved in this browser.</p></section>
      <section class="card"><div class="row sb"><h3 style="margin:0">AI engine</h3>${LB.ui.modeBadge({ mode: e.mode, model: e.model, provider: e.provider })}</div>
        <div class="kv"><span>Mode: <b>${e.mode === 'live' ? 'Live provider' : 'Demo engine'}</b></span><span>Provider: <b>${esc(e.provider)}</b></span><span>Model: <b>${esc(e.model)}</b></span><span>Server: <b>${LB.api.isStatic() ? 'none (static)' : 'connected'}</b></span></div>
        <p style="color:var(--tx2)">${e.mode === 'live' ? 'Requests go from this page to the LOKI_BOT server, which calls your provider. The API key never reaches the browser.' : 'No AI provider is configured, so LOKI_BOT uses a clearly-labelled local rule-based engine. To enable live AI, copy <code>.env.example</code> to <code>.env</code>, set <code>AI_PROVIDER</code>, <code>AI_API_KEY</code> and <code>AI_MODEL</code>, then restart the server. Provider free tiers and prices vary: check your provider\'s current limits.'}</p></section>
      <section class="card"><h3>Account &amp; storage</h3><div class="kv"><span>Storage: <b>${store.S.mode === 'remote' ? 'Server database (your account)' : 'This browser (localStorage)'}</b></span>${u ? `<span>Signed in: <b>${esc(u.email)}</b></span>` : ''}</div>
        ${LB.api.isStatic() ? '<p style="color:var(--tx2)">Static mode: data lives only in this browser. Run the Node server for accounts and database storage.</p>' : u ? `<div class="row"><button class="btn" id="imp">${icon('upload')} Import this browser's local data</button><button class="btn" id="lo">${icon('logout')} Log out</button><button class="btn danger" id="da">${icon('trash')} Delete account</button></div>` : `<p style="color:var(--tx2)">You are using local guest storage. Log in to save data to the server database and use it on any device.</p><a class="btn primary" href="#/auth">${icon('lock')} Log in / Register</a>`}</section>
      <section class="card"><h3>Assistant capabilities</h3><div class="kv" style="flex-direction:column;align-items:flex-start;gap:6px">${(() => { const c = LB.api.caps(), on = LB.api.agentReady(); const row = (ok, name, why) => `<span>${ok ? '✅' : '⚪'} <b>${name}</b> <small style="color:var(--tx3)">${esc(why)}</small></span>`; return row(on, 'Tool-using agent', on ? 'calculator, date/time, notes, memory' : 'needs a live AI provider') + row(on && c.search !== 'none', 'Web search with citations', on ? (c.search !== 'none' ? 'provider: ' + c.search : 'not configured (set SEARCH_PROVIDER)') : 'needs a live AI provider') + row(on && c.vision, 'Image understanding', on ? (c.vision ? 'enabled for this model' : 'set AI_VISION=true with a vision model') : 'needs a live AI provider') + row(on && c.code, 'Code sandbox (JavaScript)', on ? (c.code ? 'enabled' : 'disabled on this server') : 'needs a live AI provider') + row(true, 'Memory and Projects', 'always available; stored ' + (store.isAccount() ? 'in your account' : 'in this browser')); })()}</div></section>
      <section class="card"><h3>Data &amp; privacy</h3><ul style="color:var(--tx2);padding-left:1.2em;margin-top:0"><li><b>Uploaded documents are not stored.</b> Text is extracted, used for your request, and discarded; only metadata (name, size, counts) is kept.</li><li>Chats, notes, quiz results and activity are saved ${store.S.mode === 'remote' ? 'in your account database' : 'in this browser only'}.</li><li>With a live provider, the text of your request is sent to that provider to generate a response.</li><li>AI output can be wrong. Career guidance is advisory and does not guarantee outcomes.</li></ul>
        <div class="row"><button class="btn" id="ex">${icon('download')} Export my data (JSON)</button><button class="btn danger" id="cl">${icon('trash')} Delete all my data</button></div></section>
      <section class="card"><h3>Keyboard shortcuts</h3><div class="kv"><span><b>Ctrl/⌘ K</b> command palette</span><span><b>Enter</b> send message</span><span><b>Shift Enter</b> new line</span><span><b>Esc</b> close dialogs and menus</span></div></section></div>`;
      $('#thSeg', el).onclick = (ev) => { const b = ev.target.closest('[data-t]'); if (!b) return; LB.ui.theme.set(b.dataset.t); $$('#thSeg button', el).forEach((x) => x.setAttribute('aria-pressed', String(x === b))); };
      $('#moSeg', el).onclick = (ev) => { const b = ev.target.closest('[data-m]'); if (!b) return; try { localStorage.setItem('loki_bot:motion', b.dataset.m); } catch { /* ignore */ } LB.ui.motion.apply(); $$('#moSeg button', el).forEach((x) => x.setAttribute('aria-pressed', String(x === b))); };
      $('#ex', el).onclick = () => { LB.ui.download('loki_bot_export.json', store.exportAll(), 'application/json'); toast('Exported', 'ok'); };
      $('#cl', el).onclick = async () => { if (await LB.ui.confirm('This permanently deletes your chats, notes, quiz history, documents metadata and activity from ' + (store.S.mode === 'remote' ? 'your account.' : 'this browser.'), { danger: true, okLabel: 'Delete everything', title: 'Delete all data?' })) { try { await store.clearAll(); toast('All data deleted', 'ok'); render(); refreshChrome(); } catch (er) { toast(er.message, 'err'); } } };
      if ($('#lo', el)) $('#lo', el).onclick = doLogout;
      if ($('#imp', el)) $('#imp', el).onclick = async () => { const n = await store.importLocalToAccount(); toast(n ? `Imported ${n} item(s) into your account` : 'Nothing new to import', 'ok'); };
      if ($('#da', el)) $('#da', el).onclick = async () => {
        let pw = '';
        const r = await LB.ui.modal({ title: 'Delete account', html: '<p>This permanently deletes your account and all server-side data. Enter your password to confirm.</p><input class="in" id="dpw" type="password" autocomplete="current-password" aria-label="Password">', buttons: [{ label: 'Cancel', value: false }, { label: 'Delete account', variant: 'danger', value: true, onClick: (d) => { pw = $('#dpw', d).value; } }] });
        if (r) { try { await store.deleteAccount(pw); toast('Account deleted', 'ok'); refreshChrome(); LB.go('dashboard'); } catch (er) { toast(er.message, 'err'); } }
      };
    },
  };

  /* ---------- profile ---------- */
  LB.views.profile = {
    mount(el) {
      const s = store.stats(), u = store.S.user, role = store.getPref('role', ''), bio = store.getPref('bio', '');
      const B = [['🚀', 'First steps', 'Complete any activity', s.activity.length > 0], ['🧠', 'Quiz taker', 'Finish a quiz', s.quizzes > 0], ['🎯', 'Sharp mind', 'Average 80%+ over 3 quizzes', s.quizzes >= 3 && s.avg >= 80], ['📄', 'Doc explorer', 'Process a document', s.docs > 0], ['🔥', 'On fire', '3-day streak', s.longest >= 3], ['🏆', 'Week warrior', '7-day streak', s.longest >= 7], ['📚', 'Curator', 'Save 5 items', s.notes >= 5], ['💬', 'Conversationalist', 'Start 3 chats', s.chats >= 3]];
      el.innerHTML = `<div class="vh"><div><h1>Profile</h1><p>Your identity, progress and achievements — all computed from your real activity.</p></div></div>
      <div class="grid2"><section class="card"><div class="row" style="gap:16px;margin-bottom:16px"><div class="avatar" style="width:72px;height:72px;font-size:1.5rem;border-radius:22px">${esc(initials())}</div><div><h2 style="margin:0">${esc(userName())}</h2><span class="lb-tag">&lt;LB/&gt; LOKESH B · LOKI_BOT</span><div style="color:var(--tx3);font-size:.85rem;margin-top:6px">${u ? esc(u.email) : 'Guest · data stays in this browser'}</div></div></div>
        <form id="pf" class="stack"><div><label class="f" for="pn">Display name</label><input class="in" id="pn" maxlength="60" value="${esc(userName())}"></div><div><label class="f" for="pr">Target role / focus</label><input class="in" id="pr" maxlength="80" placeholder="e.g. Cybersecurity Analyst" value="${esc(role)}"></div><div><label class="f" for="pb">About you</label><textarea class="in" id="pb" maxlength="300" placeholder="A line or two about your goals">${esc(bio)}</textarea></div><div class="err-text" id="pe" role="alert"></div><div><button class="btn primary" type="submit">${icon('check')} Save profile</button></div></form></section>
        <section class="card"><h3>Progress</h3><div class="kv"><span>Streak <b>${s.streak} 🔥</b></span><span>Best <b>${s.longest}</b></span><span>Quizzes <b>${s.quizzes}</b></span><span>Avg <b>${s.avg}%</b></span><span>Docs <b>${s.docs}</b></span><span>Notes <b>${s.notes}</b></span><span>Chats <b>${s.chats}</b></span></div>
        <h3 style="margin-top:18px">Activity</h3>${heatmap(s.activity)}</section></div>
      <h3 style="margin:22px 0 12px">Achievements</h3><div class="badges">${B.map(([i, t, d, on]) => `<div class="bdg ${on ? '' : 'off'}"><div class="bi">${i}</div><b>${t}</b><small>${d}</small></div>`).join('')}</div>`;
      $('#pf', el).onsubmit = async (ev) => {
        ev.preventDefault(); const err = $('#pe', el), nm = $('#pn', el).value.trim();
        if (nm.length < 2) return (err.textContent = 'Name must be at least 2 characters.');
        err.textContent = ''; store.setPref('name', nm); store.setPref('role', $('#pr', el).value.trim()); store.setPref('bio', $('#pb', el).value.trim());
        if (u) { try { await LB.api.json('PUT', '/api/auth/me', { name: nm }); u.name = nm; } catch { /* prefs saved anyway */ } }
        toast('Profile saved', 'ok'); refreshChrome();
      };
    },
  };

  /* ---------- boot ---------- */
  async function boot() {
    const loader = $('#loader');
    const t0 = performance.now();
    await LB.api.detect();
    await store.init();
    $('#app').innerHTML = shellHTML();
    bindShell(); refreshChrome();
    window.addEventListener('hashchange', render);
    await render();
    const wait = Math.max(0, 650 - (performance.now() - t0));
    setTimeout(() => { loader && loader.classList.add('hide'); setTimeout(() => loader && loader.remove(), 600); if (!store.getPref('welcomed', false)) { store.setPref('welcomed', true); toast('Welcome to LOKI_BOT. Press Ctrl+K anytime for commands.', 'ok', 4500); } }, wait);
  }
  LB.refreshChrome = refreshChrome;
  document.addEventListener('DOMContentLoaded', boot);
})();
