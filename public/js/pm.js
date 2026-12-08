/* LOKI_BOT: long-term Memory + Projects (+ shared retrieval). <LB/> LOKESH B */
(function () {
  const LB = window.LB;
  const { $, $$, esc, icon, toast } = LB.ui;
  const store = LB.store, C = LokiCore;

  /* ---------- Memory: facts the assistant may use in every chat. Stored in prefs (local, or account database). ---------- */
  const M = (LB.memory = {
    list: () => (store.getPref('memory', []) || []).slice(),
    on: () => store.getPref('memoryOn', true) !== false,
    setOn: (v) => store.setPref('memoryOn', !!v),
    texts: () => (M.on() ? M.list().map((m) => m.text) : []),
    add(text) {
      text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
      if (text.length < 3) return null;
      const all = M.list();
      if (all.some((m) => m.text.toLowerCase() === text.toLowerCase())) return null;
      if (all.length >= 50) all.shift();
      const it = { id: C.uid('mem'), text, ts: Date.now() };
      all.push(it); store.setPref('memory', all); return it;
    },
    update(id, text) { store.setPref('memory', M.list().map((m) => (m.id === id ? { ...m, text: String(text).trim().slice(0, 300) } : m))); },
    remove(id) { store.setPref('memory', M.list().filter((m) => m.id !== id)); },
    forget(text) { // remove the closest remembered fact to the given text
      const t = C.normTokens(text); if (!t.length) return null;
      let best = null, bs = 0;
      for (const m of M.list()) { const mt = new Set(C.normTokens(m.text)); const s = t.filter((w) => mt.has(w)).length / t.length; if (s > bs) { bs = s; best = m; } }
      if (best && bs >= 0.5) { M.remove(best.id); return best; }
      return null;
    },
    clear: () => store.setPref('memory', []),
  });

  /* ---------- keyword retrieval over a list of {name,text} files ---------- */
  LB.retrieve = (files, query, k = 4) => {
    const qt = new Set(C.normTokens(query).filter((w) => w.length > 2));
    if (!qt.size) return [];
    const out = [];
    for (const f of files || []) for (const p of C.splitChunks(f.text || '', 1200, 100)) { const s = C.normTokens(p).filter((w) => qt.has(w)).length; if (s > 0) out.push({ s, t: `(${f.name}) ${p}` }); }
    return out.sort((a, b) => b.s - a.s).slice(0, k).map((x) => x.t);
  };

  /* ================================ MEMORY VIEW ================================ */
  LB.views.memory = {
    mount(el) {
      el.innerHTML = `<div class="vh"><div><h1>Memory</h1><p>Facts LOKI_BOT remembers about you and uses in every chat. You decide what is kept: add, edit or delete anything.</p></div></div>
      <div class="card stack" style="margin-bottom:16px"><label class="row sb" style="cursor:pointer"><span><b>Use memory in chats</b><br><small style="color:var(--tx3)">When off, nothing is sent to the AI and the assistant cannot save new facts.</small></span><input type="checkbox" id="memOn" style="width:22px;height:22px"></label>
        <form class="row" id="memF" novalidate><input class="in" id="memIn" style="flex:1;min-width:200px" maxlength="300" placeholder="e.g. I am an IT student interested in cybersecurity" aria-label="Add a memory"><button class="btn primary" type="submit">${icon('plus')} Remember</button></form><div class="err-text" id="memErr" role="alert"></div></div>
      <div id="memList"></div>
      <p style="color:var(--tx3);font-size:.82rem;margin-top:14px">${store.isAccount && store.isAccount() ? 'Stored in your account.' : 'Stored in this browser only (log in to keep it in your account).'} Memory is sent to the AI provider with each chat while enabled. Never store passwords or payment details here.</p>`;
      const draw = () => {
        const items = M.list().slice().reverse();
        $('#memOn', el).checked = M.on();
        $('#memList', el).innerHTML = items.length ? `<div class="stack">${items.map((m) => `<div class="card row sb mem" data-id="${m.id}"><span style="min-width:0;overflow-wrap:anywhere">${esc(m.text)}<br><small style="color:var(--tx3)">${LB.ui.ago(m.ts)}</small></span><span class="row"><button class="btn ghost icon sm" data-e aria-label="Edit memory">${icon('edit')}</button><button class="btn ghost icon sm" data-d aria-label="Delete memory">${icon('trash')}</button></span></div>`).join('')}</div><div style="margin-top:14px"><button class="btn sm" id="memClr">${icon('trash')} Clear all memory</button></div>` : LB.ui.empty('brain', 'Nothing remembered yet', 'Tell LOKI_BOT things like “remember that I prefer Python examples”, or add a fact above.');
      };
      $('#memOn', el).onchange = (e) => { M.setOn(e.target.checked); toast(e.target.checked ? 'Memory enabled' : 'Memory disabled', 'ok'); };
      $('#memF', el).onsubmit = (e) => { e.preventDefault(); const v = $('#memIn', el).value; const err = $('#memErr', el); err.textContent = ''; if (v.trim().length < 3) { err.textContent = 'Write a short fact (at least 3 characters).'; return; } if (/(password|passcode|api[_ -]?key|secret|card number|\b\d{12,19}\b)/i.test(v)) { err.textContent = 'For your safety, passwords, keys and card numbers cannot be stored.'; return; } if (!M.add(v)) { err.textContent = 'That is already remembered.'; return; } $('#memIn', el).value = ''; draw(); toast('Remembered', 'ok'); };
      el.onclick = async (e) => {
        const row = e.target.closest('.mem');
        if (e.target.closest('#memClr') && await LB.ui.confirm('Delete everything LOKI_BOT remembers about you?', { danger: true, okLabel: 'Clear memory' })) { M.clear(); draw(); toast('Memory cleared', 'ok'); }
        else if (row && e.target.closest('[data-d]')) { M.remove(row.dataset.id); draw(); toast('Forgotten', 'ok'); }
        else if (row && e.target.closest('[data-e]')) { const m = M.list().find((x) => x.id === row.dataset.id); const n = await LB.ui.ask('Edit memory', m.text, 'Fact'); if (n && n.trim().length >= 3) { M.update(m.id, n); draw(); } }
      };
      draw();
    },
  };

  /* ================================ PROJECTS VIEW ================================ */
  const TEXT_EXT = /\.(txt|md|markdown|csv|json|log|py|js|ts|jsx|tsx|java|c|cpp|h|cs|go|rs|rb|php|html|css|sql|sh|yml|yaml|xml)$/i;
  LB.readAnyFile = async (file) => { // text/code read locally; PDF/DOCX/TXT go through the extractor
    if (TEXT_EXT.test(file.name) && !/\.(txt|md)$/i.test(file.name)) {
      if (file.size > 300 * 1024) throw new Error('Code and data files must be under 300 KB.');
      const text = await file.text(); if (/\u0000/.test(text.slice(0, 2000))) throw new Error('That file looks binary.'); return { name: file.name, text };
    }
    const r = await LB.api.extract(file); return { name: file.name, text: r.text };
  };
  LB.views.projects = {
    mount(el) {
      el.innerHTML = `<div class="vh"><div><h1>Projects</h1><p>Group chats under shared instructions and reference files. LOKI_BOT follows the instructions and searches the files when you chat inside a project.</p></div><button class="btn primary" id="pNew">${icon('plus')} New project</button></div><div class="grid3" id="pGrid"></div>`;
      const draw = () => {
        const ps = store.list('projects').slice().sort((a, b) => b.updatedAt - a.updatedAt);
        const chatsOf = (id) => store.list('conversations').filter((c) => c.projectId === id).length;
        $('#pGrid', el).innerHTML = ps.length ? ps.map((p) => `<article class="card spot item" data-id="${p.id}"><div class="row sb"><span class="pill">${icon('folder')} ${chatsOf(p.id)} chat${chatsOf(p.id) === 1 ? '' : 's'}</span><small style="color:var(--tx3)">${LB.ui.ago(p.updatedAt)}</small></div><h4>${esc(p.name)}</h4><p style="color:var(--tx2);font-size:.88rem;margin:0 0 6px">${esc((p.instructions || 'No instructions yet.').slice(0, 140))}</p><small style="color:var(--tx3)">${(p.files || []).length} file${(p.files || []).length === 1 ? '' : 's'}</small><div class="row" style="margin-top:12px"><button class="btn sm primary" data-chat>${icon('chat')} Open chat</button><button class="btn sm" data-edit>${icon('edit')} Edit</button><button class="btn sm ghost" data-del aria-label="Delete project ${esc(p.name)}">${icon('trash')}</button></div></article>`).join('') : `<div style="grid-column:1/-1">${LB.ui.empty('folder', 'No projects yet', 'Create one for a course, a thesis or a codebase. Add instructions and reference files, then chat with that context.')}</div>`;
      };
      async function editWithHolder(p) {
        let holder = null;
        const files = (p && p.files ? p.files : []).map((f) => ({ ...f }));
        const res = await LB.ui.modal({
          title: p ? 'Edit project' : 'New project', wide: true,
          html: `<label class="f" for="pjN">Name</label><input class="in" id="pjN" maxlength="80" value="${esc(p ? p.name : '')}" placeholder="e.g. Cybersecurity coursework"><label class="f" for="pjI" style="margin-top:12px">Instructions for the AI</label><textarea class="in" id="pjI" rows="5" maxlength="4000" placeholder="e.g. Answer like a patient tutor. Keep answers under 300 words.">${esc(p ? p.instructions : '')}</textarea><label class="f" style="margin-top:12px">Reference files (PDF, DOCX, TXT, code)</label><div id="pjF" class="row" style="flex-wrap:wrap"></div><input type="file" id="pjU" multiple style="margin-top:8px"><div class="err-text" id="pjE" role="alert"></div>`,
          buttons: [{ label: 'Cancel', value: null }, { label: 'Save project', value: 'save', variant: 'primary', onClick: (d) => { const n = $('#pjN', d).value.trim(); if (n.length < 2) { $('#pjE', d).textContent = 'Give the project a name (2+ characters).'; return false; } holder = { name: n.slice(0, 80), instructions: $('#pjI', d).value.trim().slice(0, 4000) }; } }],
          onOpen: (d) => {
            const drawF = () => ($('#pjF', d).innerHTML = files.length ? files.map((f, i) => `<span class="chip" style="cursor:default">${esc(f.name)} <button type="button" class="btn ghost icon sm" data-rm="${i}" aria-label="Remove ${esc(f.name)}">${icon('x')}</button></span>`).join('') : '<small style="color:var(--tx3)">No files yet.</small>');
            drawF();
            d.addEventListener('click', (e) => { const r = e.target.closest('[data-rm]'); if (r) { files.splice(+r.dataset.rm, 1); drawF(); } });
            $('#pjU', d).onchange = async (e) => { const err = $('#pjE', d); err.textContent = ''; for (const f of [...e.target.files]) { if (files.length >= 8) { err.textContent = 'A project can hold up to 8 files.'; break; } try { const r = await LB.readAnyFile(f); files.push({ name: r.name, text: r.text.slice(0, 120000) }); } catch (x) { err.textContent = `${f.name}: ${x.message}`; } } e.target.value = ''; drawF(); };
          },
        });
        if (res !== 'save' || !holder) return;
        store.put('projects', { ...(p || {}), ...holder, files });
        draw(); toast(p ? 'Project updated' : 'Project created', 'ok');
      }
      $('#pNew', el).onclick = () => editWithHolder(null);
      el.onclick = async (e) => {
        const card = e.target.closest('[data-id]'); if (!card) return; const p = store.get('projects', card.dataset.id);
        if (e.target.closest('[data-chat]')) LB.go('chat', { newChat: true, project: p.id });
        else if (e.target.closest('[data-edit]')) editWithHolder(p);
        else if (e.target.closest('[data-del]') && await LB.ui.confirm(`Delete project “${p.name}”? Its chats stay, but lose the project context.`, { danger: true, okLabel: 'Delete' })) { store.remove('projects', p.id); draw(); toast('Project deleted', 'ok'); }
      };
      draw();
    },
  };
})();
