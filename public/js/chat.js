/* LOKI_BOT Chat: agent-grade assistant UI (streaming tool steps, citations, web search, images/files, memory, projects, voice). <LB/> LOKESH B */
(function () {
  const LB = window.LB;
  const { $, $$, esc, icon, toast } = LB.ui;
  const store = LB.store, C = LokiCore;
  const md = (t) => `<div class="md">${C.mdToHtml(t)}</div>`;
  const QC = LB.QC;
  const raf = (fn) => { let q = 0; return (...a) => { if (q) return; q = requestAnimationFrame(() => { q = 0; fn(...a); }); }; };
  const sugg = (list, attr = 'data-s') => list.map((s) => `<button class="chip" ${attr}="${esc(s)}">${esc(s)}</button>`).join('');
  const IMG_OK = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  const TOOL_ICON = { web_search: 'globe', fetch_url: 'globe', calculator: 'tool', get_datetime: 'tool', run_code: 'code', memory_save: 'brain', memory_forget: 'brain', save_note: 'bookmark' };

  /** turn [n] into links to the numbered sources, but never inside code */
  function cite(html, sources) {
    if (!sources || !sources.length) return html;
    const map = new Map(sources.map((s) => [s.n, s]));
    return html.split(/(<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>)/).map((seg, i) => (i % 2 ? seg : seg.replace(/\[(\d{1,2})\]/g, (m, n) => { const s = map.get(+n); return s && /^https?:\/\//i.test(s.url) ? `<a class="cite" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" title="${esc(s.title)}">${n}</a>` : m; }))).join('');
  }
  const stepsHtml = (steps) => (steps && steps.length ? `<div class="steps" aria-label="What LOKI_BOT did">${steps.map((s) => `<span class="step-chip ${s.status}" title="${esc(s.summary || s.label)}">${s.status === 'running' ? '<i class="spin"></i>' : icon(TOOL_ICON[s.name] || 'tool')}<span>${esc(s.label)}${s.summary && s.status !== 'running' ? ` <em>· ${esc(s.summary)}</em>` : ''}</span></span>`).join('')}</div>` : '');
  const sourcesHtml = (src) => (src && src.length ? `<div class="sources" aria-label="Sources"><div class="label">Sources</div><div class="src-row">${src.filter((s) => /^https?:\/\//i.test(s.url)).map((s) => `<a class="src" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer"><b>${s.n}</b><span><strong>${esc(s.title)}</strong><small>${esc(s.host || '')}</small></span></a>`).join('')}</div></div>` : '');

  const OPT_DEFAULT = { web: 'auto', tools: true, code: false, memory: true };

  LB.views.chat = {
    mount(el, params) {
      let cur = null, ctrl = null, busy = false, seed = 0, pending = [], rec = null, speaking = false;
      const imgCache = new Map();
      const caps = () => LB.api.caps();
      const agentOn = () => LB.api.agentReady();
      const opts = () => ({ ...OPT_DEFAULT, ...(store.getPref('chatOpts', {}) || {}) });
      const setOpt = (k, v) => store.setPref('chatOpts', { ...opts(), [k]: v });

      el.innerHTML = `<div class="vh"><div><h1>Loki AI Chat</h1><p>An assistant that can search the web, use tools, read images and files, remember you, and cite its sources.</p></div><span id="cBadge"></span></div>
      <div class="chat"><aside class="card convs" aria-label="Conversations"><button class="btn primary" id="newC">${icon('plus')} New conversation</button><input class="in" id="cSearch" placeholder="Search conversations" aria-label="Search conversations"><div class="list" id="cList" role="list"></div></aside>
      <section class="card cpane" aria-label="Conversation"><div class="chead"><h2 id="cTitle">New conversation</h2><select class="in sm" id="projSel" aria-label="Project for this conversation"></select><button class="btn ghost sm" id="expC" aria-label="Export conversation as Markdown">${icon('download')}</button><button class="btn ghost sm" id="ren" aria-label="Rename conversation">${icon('edit')}</button><button class="btn ghost sm" id="clr" aria-label="Clear conversation">${icon('refresh')} Clear</button></div>
        <div class="msgs" id="msgs" aria-live="polite" aria-label="Messages"></div>
        <div class="composer" id="composer"><div class="opts" id="opts" role="group" aria-label="Assistant options"></div><div class="tray" id="tray" aria-label="Attachments"></div><div class="box"><button class="btn ghost icon" id="attBtn" aria-label="Attach images or files" title="Attach images or files">${icon('paperclip')}</button><textarea id="inp" rows="1" placeholder="Ask anything…  (Enter to send, Shift+Enter for new line)" aria-label="Message" maxlength="8000"></textarea><button class="btn ghost icon" id="micBtn" aria-label="Dictate with your microphone" title="Dictate" hidden>${icon('mic')}</button><button class="btn primary icon" id="sendBtn" aria-label="Send message">${icon('send')}</button></div><input type="file" id="fileIn" multiple hidden><div class="err-text" id="inErr" role="alert"></div></div></section></div>`;
      const msgsEl = $('#msgs', el), inp = $('#inp', el), sendBtn = $('#sendBtn', el);
      const convs = () => store.list('conversations').slice().sort((a, b) => b.updatedAt - a.updatedAt);
      const proj = () => (cur && cur.projectId ? store.get('projects', cur.projectId) : null);
      const drawBadge = () => ($('#cBadge', el).innerHTML = LB.ui.modeBadge(LB.api.engine()));
      drawBadge();

      /* ---------- options bar ---------- */
      function drawOpts() {
        const o = opts(), on = agentOn(), c = caps();
        const webLabel = { auto: 'Web: auto', always: 'Web: always', off: 'Web: off' }[o.web];
        const b = (id, ic, label, pressed, extra = '', title = '') => `<button class="optb" id="${id}" aria-pressed="${pressed}" ${on ? '' : 'disabled'} title="${esc(title)}" ${extra}>${icon(ic)}<span>${label}</span></button>`;
        $('#opts', el).innerHTML = b('oWeb', 'globe', webLabel, o.web !== 'off', '', c.search === 'none' ? 'Web search is not configured on the server' : 'Auto: the AI decides when to search. Always: search every message. Off: never.') + b('oTools', 'tool', 'Tools', o.tools, '', 'Let the AI use tools (calculator, notes, memory, code)') + (c.code ? b('oCode', 'code', 'Code', o.code && o.tools, '', 'Allow running sandboxed JavaScript') : '') + b('oMem', 'brain', 'Memory', o.memory && LB.memory.on(), '', 'Use and update long-term memory') + (on ? '' : `<span class="opt-note">Demo mode: web search, tools, memory and image understanding need a live AI key.</span>`);
        $('#attBtn', el).disabled = !on; $('#attBtn', el).title = on ? 'Attach images or files' : 'Attachments need a live AI key';
      }
      function drawProjSel() {
        const ps = store.list('projects').slice().sort((a, b) => a.name.localeCompare(b.name));
        $('#projSel', el).innerHTML = `<option value="">No project</option>${ps.map((p) => `<option value="${p.id}" ${cur && cur.projectId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}`;
        $('#projSel', el).hidden = !ps.length;
      }
      $('#opts', el).onclick = (e) => {
        const b = e.target.closest('.optb'); if (!b || b.disabled) return; const o = opts();
        if (b.id === 'oWeb') { const n = { auto: 'always', always: 'off', off: 'auto' }[o.web]; setOpt('web', n); if (n === 'always' && caps().search === 'none') toast('Web search is not configured on the server.', 'warn'); }
        else if (b.id === 'oTools') setOpt('tools', !o.tools);
        else if (b.id === 'oCode') setOpt('code', !o.code);
        else if (b.id === 'oMem') { const v = !(o.memory && LB.memory.on()); setOpt('memory', v); if (v) LB.memory.setOn(true); }
        drawOpts();
      };

      /* ---------- attachments ---------- */
      const drawTray = () => {
        $('#tray', el).innerHTML = pending.map((a, i) => `<span class="att">${a.kind === 'image' ? `<img src="${a.thumb}" alt="">` : icon('doc')}<span class="an">${esc(a.name)}</span><button class="btn ghost icon sm" data-rm="${i}" aria-label="Remove ${esc(a.name)}">${icon('x')}</button></span>`).join('');
      };
      async function downscale(file) {
        const bmp = await createImageBitmap(file);
        const draw = (max, q) => { const k = Math.min(1, max / Math.max(bmp.width, bmp.height)); const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k)); const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(bmp, 0, 0, cv.width, cv.height); return cv.toDataURL('image/jpeg', q); };
        const full = draw(1280, 0.85), thumb = draw(96, 0.6);
        return { mime: 'image/jpeg', data: full.split(',')[1], thumb };
      }
      async function addFiles(list) {
        const err = $('#inErr', el); err.textContent = '';
        if (!agentOn()) { toast('Attachments need a live AI key.', 'warn'); return; }
        for (const f of [...list]) {
          try {
            if (f.type.startsWith('image/')) {
              if (!IMG_OK.includes(f.type)) throw new Error('Use JPEG, PNG, WebP or GIF images.');
              if (!caps().vision) throw new Error('The connected model cannot read images. Set AI_VISION=true with a vision-capable model on the server.');
              if (pending.filter((a) => a.kind === 'image').length >= 4) throw new Error('You can attach up to 4 images.');
              if (f.size > 15 * 1024 * 1024) throw new Error('That image is too large (max 15 MB).');
              const d = await downscale(f); pending.push({ kind: 'image', name: f.name || 'image', ...d });
            } else {
              if (pending.filter((a) => a.kind === 'file').length >= 3) throw new Error('You can attach up to 3 files.');
              const r = await LB.readAnyFile(f); pending.push({ kind: 'file', name: r.name, text: r.text.slice(0, 30000) });
            }
          } catch (e) { err.textContent = `${f.name || 'File'}: ${e.message || 'could not be attached.'}`; }
        }
        drawTray();
      }
      $('#attBtn', el).onclick = () => $('#fileIn', el).click();
      $('#fileIn', el).onchange = (e) => { addFiles(e.target.files); e.target.value = ''; };
      $('#tray', el).onclick = (e) => { const r = e.target.closest('[data-rm]'); if (r) { pending.splice(+r.dataset.rm, 1); drawTray(); } };
      inp.addEventListener('paste', (e) => { const fs = [...(e.clipboardData ? e.clipboardData.files : [])]; if (fs.length) { e.preventDefault(); addFiles(fs); } });
      const pane = $('.cpane', el);
      pane.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); pane.classList.add('drag'); } });
      pane.addEventListener('dragleave', (e) => { if (e.target === pane) pane.classList.remove('drag'); });
      pane.addEventListener('drop', (e) => { if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); pane.classList.remove('drag'); addFiles(e.dataTransfer.files); } });

      /* ---------- voice ---------- */
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SR) {
        $('#micBtn', el).hidden = false;
        $('#micBtn', el).onclick = () => {
          if (rec) { rec.stop(); return; }
          const base = inp.value ? inp.value.trimEnd() + ' ' : '';
          rec = new SR(); rec.lang = navigator.language || 'en-US'; rec.interimResults = true; rec.continuous = false;
          rec.onresult = (e) => { inp.value = base + [...e.results].map((r) => r[0].transcript).join(''); autosize(); };
          rec.onend = () => { rec = null; $('#micBtn', el).classList.remove('rec'); $('#micBtn', el).setAttribute('aria-label', 'Dictate with your microphone'); };
          rec.onerror = (e) => { if (e.error === 'not-allowed') toast('Microphone permission was denied.', 'warn'); };
          try { rec.start(); $('#micBtn', el).classList.add('rec'); $('#micBtn', el).setAttribute('aria-label', 'Stop dictation'); } catch { rec = null; }
        };
      }
      const speak = (text) => {
        if (!('speechSynthesis' in window)) return toast('Read-aloud is not supported in this browser.', 'warn');
        if (speaking) { speechSynthesis.cancel(); speaking = false; return; }
        const u = new SpeechSynthesisUtterance(C.stripMd(text).replace(/\[\d{1,2}\]/g, '').slice(0, 4000)); u.onend = u.onerror = () => (speaking = false); speaking = true; speechSynthesis.speak(u);
      };

      /* ---------- rendering ---------- */
      const initialsOf = () => (store.getPref('name', 'You').split(/\s+/).map((w) => w[0]).slice(0, 2).join('') || 'U').toUpperCase();
      function botBody(m) {
        if (m.error) return `<div class="err-box" role="alert"><b>${esc(m.content)}</b><div class="row" style="margin-top:10px"><button class="btn sm" data-retry>${icon('refresh')} Retry</button>${m.canUseDemo && LB.api.isLive() ? '<button class="btn sm" data-demo>Use demo engine</button>' : ''}</div></div>`;
        return stepsHtml(m.steps) + (m.notice ? `<div class="notice">${esc(m.notice)}</div>` : '') + md2(m) + sourcesHtml(m.sources);
      }
      const md2 = (m) => `<div class="md">${cite(C.mdToHtml(C.hideFollowups(m.content || '')), m.sources)}</div>`;
      function bubble(m, last) {
        const bot = m.role === 'assistant';
        const att = !bot && ((m.images && m.images.length) || (m.files && m.files.length)) ? `<div class="att-row">${(m.images || []).map((i) => `<img class="thumb" src="${i.thumb}" alt="${esc(i.name)}">`).join('')}${(m.files || []).map((f) => `<span class="att">${icon('doc')}<span class="an">${esc(f.name)}</span></span>`).join('')}</div>` : '';
        return `<div class="msg ${bot ? 'bot' : 'user'}" data-mid="${m.id}"><div class="av">${bot ? '&lt;LB/&gt;' : esc(initialsOf())}</div><div style="min-width:0"><div class="bub">${m.label && !bot ? `<div class="label">${esc(m.label)}</div>` : ''}${bot ? botBody(m) : `${att}<div class="md"><p>${esc(m.label || m.content).replace(/\n/g, '<br>')}</p></div>`}</div>
        ${bot && !m.error && m.content ? `<div class="label" style="margin:6px 0 0 4px">${m.mode ? (m.mode === 'live' ? 'Live · ' + esc(m.model || '') : 'Demo engine') : ''}</div><div class="tools"><button class="btn sm" data-copy>${icon('copy')} Copy</button><button class="btn sm" data-save>${icon('bookmark')} Save</button><button class="btn sm" data-speak>${icon('speaker')} Listen</button>${last ? `<button class="btn sm" data-regen>${icon('refresh')} Regenerate</button>` : ''}</div>${last ? `<div class="tools" aria-label="Response quality controls">${QC.map(([k, l]) => `<button class="btn sm ghost" data-qc="${k}">${l}</button>`).join('')}</div>` : ''}` : ''}</div></div>${bot && last && m.followups && m.followups.length && !m.error ? `<div class="fups" aria-label="Suggested follow-ups">${sugg(m.followups, 'data-fu')}</div>` : ''}`;
      }
      function drawList() {
        const q = $('#cSearch', el).value.trim().toLowerCase();
        const list = convs().filter((c) => !q || c.title.toLowerCase().includes(q) || c.messages.some((m) => (m.content || '').toLowerCase().includes(q)));
        $('#cList', el).innerHTML = list.length ? list.map((c) => `<div class="conv" role="listitem" data-id="${c.id}" aria-current="${cur && cur.id === c.id}"><button class="ct" data-open title="${esc(c.title)}">${c.projectId ? icon('folder') + ' ' : ''}${esc(c.title)}</button><span class="ca"><button class="btn ghost icon sm" data-rn aria-label="Rename ${esc(c.title)}">${icon('edit')}</button><button class="btn ghost icon sm" data-del aria-label="Delete ${esc(c.title)}">${icon('trash')}</button></span></div>`).join('') : `<div class="empty" style="padding:20px 6px">${q ? 'No matching conversations.' : 'No conversations yet.'}</div>`;
      }
      function drawMsgs(scroll = true) {
        $('#cTitle', el).textContent = cur ? cur.title : 'New conversation';
        drawProjSel();
        if (!cur || !cur.messages.length) {
          const p = proj(), on = agentOn();
          const S = on ? ['What happened in tech news this week?', 'Explain recursion with an example', 'Compare PostgreSQL and MongoDB for a student project', 'What is 18% of 2,450 plus 12.5% of 800?', 'Write a Python function to merge two sorted lists'] : LB.SUGGEST.chat;
          msgsEl.innerHTML = `<div class="hero-empty"><div class="orb" aria-hidden="true"></div><h2>${p ? esc(p.name) : 'What shall we explore?'}</h2><p style="color:var(--tx2)">${on ? 'I can search the web, calculate, read images and files, and remember what matters to you.' : 'Ask a question, paste code, or pick a starting point.'}</p><div class="suggest" style="justify-content:center">${sugg(S)}</div></div>`;
          return;
        }
        const last = cur.messages.length - 1;
        msgsEl.innerHTML = cur.messages.map((m, i) => bubble(m, i === last && !busy)).join('');
        if (scroll) msgsEl.scrollTop = msgsEl.scrollHeight;
      }
      function select(id) { cur = store.get('conversations', id) || null; drawList(); drawMsgs(); }
      function create(projectId) { cur = store.put('conversations', { title: 'New conversation', messages: [], projectId: projectId || undefined }); drawList(); drawMsgs(); inp.focus(); return cur; }
      const persist = () => { cur.updatedAt = Date.now(); store.put('conversations', cur); };
      function setBusy(b) { busy = b; sendBtn.innerHTML = b ? icon('stop') : icon('send'); sendBtn.setAttribute('aria-label', b ? 'Stop generating' : 'Send message'); }

      /* ---------- memory / notes events coming from the model ---------- */
      function onClientEvent(ev) {
        if (ev.memory && LB.memory.on()) {
          if (ev.memory.op === 'add') { const it = LB.memory.add(ev.memory.text); if (it) toast('Remembered: ' + it.text.slice(0, 60), 'ok'); }
          else if (ev.memory.op === 'forget') { const f = LB.memory.forget(ev.memory.text); if (f) toast('Forgotten: ' + f.text.slice(0, 60), 'ok'); }
        } else if (ev.note) { LB.saveItem('note', ev.note.title, ev.note.content, ['chat']); }
      }
      const NOTICES = { tools_unsupported: 'This model does not support tools, so it answered without them.', search_unavailable: 'Web search is not configured on the server, so this answer has no web results.' };

      /* ---------- generation ---------- */
      async function generate(extra = {}) {
        const mid = C.uid('m');
        const bot = { id: mid, role: 'assistant', content: '', ts: Date.now(), steps: [], sources: [] };
        cur.messages.push(bot); setBusy(true); drawMsgs();
        const node = $(`[data-mid="${mid}"] .bub`, msgsEl);
        const think = '<span class="typing" aria-label="LOKI_BOT is thinking"><i></i><i></i><i></i></span>';
        node.innerHTML = think;
        const upd = raf(() => { node.innerHTML = (botBody(bot) || '') + (bot.content || bot.steps.length ? '' : think); msgsEl.scrollTop = msgsEl.scrollHeight; });
        ctrl = new AbortController();
        const prior = cur.messages.slice(0, -1).filter((m) => m.content || m.role === 'user');
        const lastUserIdx = prior.map((m) => m.role).lastIndexOf('user');
        const lastUser = prior[lastUserIdx];
        try {
          let res;
          if (agentOn() && !extra.demo) {
            const o = opts(), p = proj();
            const messages = prior.slice(-20).map((m) => {
              const x = { role: m.role, content: m.content };
              if (m.role === 'user' && m.files && m.files.length) x.files = m.files.map((f) => ({ name: f.name, text: f.text }));
              if (m === lastUser && imgCache.has(m.id)) x.images = imgCache.get(m.id);
              return x;
            });
            const payload = { messages, options: { tools: o.tools, search: o.web, code: !!(o.code && caps().code), memory: !!(o.memory && LB.memory.on()) }, memory: o.memory && LB.memory.on() ? LB.memory.texts() : [], userName: store.getPref('name', ''), tz: Intl.DateTimeFormat().resolvedOptions().timeZone };
            if (p) { payload.project = { name: p.name, instructions: p.instructions || '' }; const ex = LB.retrieve(p.files, lastUser ? lastUser.content : '', 4); if (ex.length) payload.context = { docName: p.name + ' files', excerpts: ex.map((e) => e.slice(0, 3000)) }; }
            let acc = '';
            res = await LB.api.agent(payload, {
              signal: ctrl.signal,
              onEvent: (ev) => {
                if (ev.t) { acc += ev.t; bot.content = acc; upd(); }
                else if (ev.tool) { const i = bot.steps.findIndex((s) => s.id === ev.tool.id); if (i >= 0) bot.steps[i] = ev.tool; else bot.steps.push(ev.tool); upd(); }
                else if (ev.sources) { bot.sources = ev.sources; upd(); }
                else if (ev.note && NOTICES[ev.note]) { bot.notice = NOTICES[ev.note]; upd(); }
                else onClientEvent(ev);
              },
            });
            Object.assign(bot, { content: res.text, followups: res.followups || [], sources: res.sources || [], mode: res.mode, model: res.model });
          } else {
            const hist = prior.slice(-20).map((m) => ({ role: m.role, content: m.content }));
            res = await LB.api.ai('chat', { messages: hist, transform: lastUser && lastUser.transform, seed: seed++ }, { signal: ctrl.signal, forceDemo: extra.demo, onToken: (t, acc) => { bot.content = acc; upd(); } });
            Object.assign(bot, { content: res.text || C.splitFollowups(bot.content).text, followups: res.followups || [], mode: res.mode, model: res.model });
          }
          store.log('chat', cur.title);
        } catch (e) {
          if (e.code === 'aborted') { const part = C.hideFollowups(bot.content || ''); if (!part && !bot.steps.length) cur.messages.pop(); else { bot.content = part ? part + '\n\n*(generation stopped)*' : '*(generation stopped)*'; } }
          else Object.assign(bot, { error: true, content: e.message, canUseDemo: e.canUseDemo });
        }
        setBusy(false); ctrl = null; persist(); drawMsgs(); drawList();
      }
      async function send(text, { transform, label } = {}) {
        const err = $('#inErr', el); err.textContent = '';
        text = text.trim();
        if (!text && !pending.length) { err.textContent = 'Type a message first.'; return; }
        if (busy) return;
        if (!cur) create(params.project);
        const m = { id: C.uid('m'), role: 'user', content: text || (pending.some((a) => a.kind === 'image') ? 'Describe and analyse the attached image(s).' : 'Please read the attached file(s) and summarise them.'), ts: Date.now(), transform, label };
        const imgs = pending.filter((a) => a.kind === 'image'), files = pending.filter((a) => a.kind === 'file');
        if (imgs.length) { m.images = imgs.map((i) => ({ name: i.name, thumb: i.thumb })); imgCache.set(m.id, imgs.map((i) => ({ mime: i.mime, data: i.data }))); }
        if (files.length) m.files = files.map((f) => ({ name: f.name, text: f.text }));
        cur.messages.push(m);
        pending = []; drawTray();
        if (cur.title === 'New conversation') cur.title = (text || m.files && m.files[0].name || 'Image chat').replace(/\s+/g, ' ').slice(0, 48);
        inp.value = ''; autosize(); persist(); drawList();
        await generate();
      }
      const autosize = () => { inp.style.height = 'auto'; inp.style.height = Math.min(160, inp.scrollHeight) + 'px'; };

      /* ---------- events ---------- */
      inp.addEventListener('input', autosize);
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(inp.value); } });
      sendBtn.onclick = () => (busy ? ctrl && ctrl.abort() : send(inp.value));
      $('#newC', el).onclick = () => create(params.project);
      $('#cSearch', el).oninput = drawList;
      $('#projSel', el).onchange = (e) => { if (!cur) create(); cur.projectId = e.target.value || undefined; persist(); drawList(); drawMsgs(false); toast(cur.projectId ? 'Project context applied to this chat' : 'Project removed from this chat', 'ok'); };
      $('#ren', el).onclick = async () => { if (!cur) return toast('Start a conversation first.'); const n = await LB.ui.ask('Rename conversation', cur.title, 'Title'); if (n) { cur.title = n.slice(0, 80); persist(); drawList(); drawMsgs(false); toast('Renamed', 'ok'); } };
      $('#clr', el).onclick = async () => { if (!cur || !cur.messages.length) return toast('Nothing to clear.'); if (await LB.ui.confirm('Remove all messages from this conversation? The conversation itself stays.', { danger: true, okLabel: 'Clear messages' })) { cur.messages = []; persist(); drawMsgs(); } };
      $('#expC', el).onclick = () => {
        if (!cur || !cur.messages.length) return toast('Nothing to export yet.');
        const out = [`# ${cur.title}`, `_Exported from LOKI_BOT by LOKESH B on ${new Date().toLocaleString()}_`, ''];
        for (const m of cur.messages) { if (m.error) continue; out.push(m.role === 'user' ? `**You:** ${m.label || m.content}` : `**LOKI_BOT:** ${C.hideFollowups(m.content || '')}`); if (m.sources && m.sources.length) out.push('', 'Sources:', ...m.sources.map((s) => `${s.n}. [${s.title}](${s.url})`)); out.push(''); }
        LB.ui.download((cur.title || 'conversation').slice(0, 40) + '.md', out.join('\n'));
      };
      $('#cList', el).onclick = async (e) => {
        const row = e.target.closest('.conv'); if (!row) return; const id = row.dataset.id, c = store.get('conversations', id);
        if (e.target.closest('[data-open]')) select(id);
        else if (e.target.closest('[data-rn]')) { const n = await LB.ui.ask('Rename conversation', c.title, 'Title'); if (n) { c.title = n.slice(0, 80); store.put('conversations', c); drawList(); if (cur && cur.id === id) drawMsgs(false); } }
        else if (e.target.closest('[data-del]') && await LB.ui.confirm(`Delete “${c.title}”? This cannot be undone.`, { danger: true, okLabel: 'Delete' })) { store.remove('conversations', id); if (cur && cur.id === id) cur = null; drawList(); drawMsgs(); toast('Conversation deleted', 'ok'); }
      };
      msgsEl.onclick = (e) => {
        const s = e.target.closest('[data-s],[data-fu]'); if (s) return send(s.dataset.s || s.dataset.fu);
        const row = e.target.closest('.msg'); const m = row && cur && cur.messages.find((x) => x.id === row.dataset.mid);
        if (e.target.closest('[data-copy]') && m) LB.ui.copy(C.hideFollowups(m.content));
        else if (e.target.closest('[data-speak]') && m) speak(C.hideFollowups(m.content));
        else if (e.target.closest('[data-save]') && m) { const q = cur.messages[cur.messages.indexOf(m) - 1]; const src = (m.sources || []).map((x) => `${x.n}. [${x.title}](${x.url})`).join('\n'); LB.saveItem('response', (q && q.content.slice(0, 60)) || 'AI response', C.hideFollowups(m.content) + (src ? '\n\n**Sources**\n' + src : '')); }
        else if (e.target.closest('[data-regen]') && !busy) { cur.messages.pop(); generate(); }
        else if (e.target.closest('[data-retry]') && !busy) { cur.messages.pop(); generate(); }
        else if (e.target.closest('[data-demo]') && !busy) { cur.messages.pop(); generate({ demo: true }); }
        else { const q = e.target.closest('[data-qc]'); if (q && !busy) { const d = QC.find((x) => x[0] === q.dataset.qc); send(d[2], { transform: d[0], label: '↳ ' + d[1] }); } }
      };
      drawOpts();
      if (params.newChat) create(params.project);
      else if (params.open) select(params.open);
      else { const c = convs()[0]; if (c && !params.project) select(c.id); else if (params.project) create(params.project); else { drawList(); drawMsgs(); } }
      if (params.prompt) send(params.prompt);
      this.unmount = () => { if (ctrl) ctrl.abort(); if (rec) try { rec.stop(); } catch { /* ignore */ } if ('speechSynthesis' in window) speechSynthesis.cancel(); };
    },
  };
})();
