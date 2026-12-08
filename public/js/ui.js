/* LOKI_BOT UI helpers: icons, brand, toasts, dialogs, theme. <LB/> LOKESH B */
(function () {
  const LB = (window.LB = window.LB || {});
  const esc = LokiCore.esc;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  const P = {
    paperclip: '<path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    globe: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
    tool: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
    code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
    brain: '<path d="M9.5 2A2.5 2.5 0 0 0 7 4.5v0A2.5 2.5 0 0 0 4.5 7v0A2.5 2.5 0 0 0 3 9.5v0A2.5 2.5 0 0 0 4 12a3 3 0 0 0 1 5.5A2.5 2.5 0 0 0 9.5 20V2z"/><path d="M14.5 2A2.5 2.5 0 0 1 17 4.5v0A2.5 2.5 0 0 1 19.5 7v0A2.5 2.5 0 0 1 21 9.5v0A2.5 2.5 0 0 1 20 12a3 3 0 0 1-1 5.5 2.5 2.5 0 0 1-4.5 2.5V2z"/>',
    folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    mic: '<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/>',
    speaker: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
    dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    study: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
    doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
    quiz: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    career: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    studio: '<path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.6 7.6"/><circle cx="11" cy="11" r="2"/>',
    bookmark: '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
    settings: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
    sun: '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>',
    moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
    monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>',
    menu: '<line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m5 0V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v2"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
    stop: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
    send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
    zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
    left: '<polyline points="15 18 9 12 15 6"/>', right: '<polyline points="9 18 15 12 9 6"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    cpu: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/><line x1="20" y1="9" x2="23" y2="9"/><line x1="20" y1="14" x2="23" y2="14"/><line x1="1" y1="9" x2="4" y2="9"/><line x1="1" y1="14" x2="4" y2="14"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
    command: '<path d="M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3z"/>',
    wand: '<path d="M15 4V2M15 16v-2M8 9h2M20 9h2M17.8 11.8L19 13M17.8 6.2L19 5M3 21l9-9M12.2 6.2L11 5"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
  };
  const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`;

  let mid = 0;
  const mark = () => { const id = 'mk' + ++mid; return `<svg class="mark" viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8b5cf6"/><stop offset=".5" stop-color="#6366f1"/><stop offset="1" stop-color="#22d3ee"/></linearGradient></defs><path d="M32 3 56 17v30L32 61 8 47V17z" fill="#0d1026" stroke="url(#${id})" stroke-width="3" stroke-linejoin="round"/><path d="M32 9 51 20v24L32 55 13 44V20z" fill="none" stroke="url(#${id})" stroke-opacity=".4"/><text x="32" y="37" text-anchor="middle" font-family="JetBrains Mono,ui-monospace,monospace" font-weight="800" font-size="14" fill="url(#${id})">&lt;LB/&gt;</text></svg>`; };
  const brand = (href = '#/dashboard') => `<a class="brand" href="${href}" aria-label="LOKI_BOT by LOKESH B">${mark()}<span class="bt"><b>LOKESH B</b><i>INTELLECT AI</i></span></a>`;

  /* toasts */
  function toast(msg, type = 'info', ms = 3400) {
    let box = $('#toasts');
    if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
    const t = document.createElement('div');
    t.className = 'toast ' + (type === 'ok' || type === 'success' ? 'ok' : type === 'err' || type === 'error' ? 'err' : '');
    t.innerHTML = (type === 'err' ? icon('x') : type === 'ok' ? icon('check') : icon('zap')) + `<span>${esc(msg)}</span>`;
    box.appendChild(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 260); }, ms);
  }

  /* dialogs: modal({title, html, buttons, wide, onOpen}) → Promise(value) */
  function modal({ title, html = '', buttons = [{ label: 'Close', value: null }], wide = false, onOpen, hideX = false }) {
    return new Promise((resolve) => {
      const d = document.createElement('dialog');
      if (wide) d.className = 'wide';
      d.setAttribute('aria-label', title || 'Dialog');
      d.innerHTML = `<div class="dlg-h"><h3>${esc(title || '')}</h3>${hideX ? '' : `<button type="button" class="btn ghost icon sm" data-close aria-label="Close dialog">${icon('x')}</button>`}</div><div class="dlg-b">${html}</div><div class="dlg-f">${buttons.map((b, i) => `<button type="button" class="btn ${b.variant || ''}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div>`;
      document.body.appendChild(d);
      let val = null, done = false;
      const finish = (v) => { if (done) return; done = true; val = v; d.close(); };
      d.addEventListener('close', () => { d.remove(); resolve(val); });
      d.addEventListener('click', (e) => {
        const b = e.target.closest('[data-i]');
        if (b) { const def = buttons[+b.dataset.i]; if (def.onClick) { const r = def.onClick(d); if (r === false) return; } finish(def.value === undefined ? true : def.value); }
        else if (e.target.closest('[data-close]') || e.target === d) finish(null);
      });
      d.showModal();
      if (onOpen) onOpen(d, finish);
      const f = $('input,textarea,select', d); if (f) f.focus();
    });
  }
  const confirmBox = (message, { okLabel = 'Confirm', danger = false, title = 'Are you sure?' } = {}) => modal({ title, html: `<p>${esc(message)}</p>`, buttons: [{ label: 'Cancel', value: false }, { label: okLabel, value: true, variant: danger ? 'danger' : 'primary' }] });
  async function ask(title, value = '', label = 'Name') {
    let typed = null;
    const r = await modal({ title, html: `<label class="f" for="pv">${esc(label)}</label><input class="in" id="pv" value="${esc(value)}" maxlength="100">`,
      buttons: [{ label: 'Cancel', value: false }, { label: 'Save', variant: 'primary', value: true, onClick: (d) => { typed = $('#pv', d).value.trim(); if (!typed) return false; } }],
      onOpen: (d, fin) => $('#pv', d).addEventListener('keydown', (e) => { if (e.key === 'Enter') { typed = e.target.value.trim(); if (typed) fin(true); } }) });
    return r ? typed : null;
  }

  async function copy(text, msg = 'Copied to clipboard') {
    try { await navigator.clipboard.writeText(text); toast(msg, 'ok'); return true; } catch {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch { /* ignore */ } ta.remove(); toast(ok ? msg : 'Copy failed — select the text manually.', ok ? 'ok' : 'err'); return ok;
    }
  }
  function download(name, text, mime = 'text/markdown') {
    const url = URL.createObjectURL(new Blob([text], { type: mime + ';charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = name.replace(/[^\w.-]+/g, '_'); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* theme: dark | light | system, persisted */
  const T = { key: 'loki_bot:theme', mq: window.matchMedia ? matchMedia('(prefers-color-scheme: light)') : null };
  T.get = () => { try { return localStorage.getItem(T.key) || 'system'; } catch { return 'system'; } };
  T.apply = () => { const p = T.get(); const eff = p === 'system' ? (T.mq && T.mq.matches ? 'light' : 'dark') : p; document.documentElement.dataset.theme = eff; document.documentElement.dataset.themePref = p; $$('[data-theme-icon]').forEach((e) => { e.innerHTML = icon(p === 'system' ? 'monitor' : eff === 'light' ? 'sun' : 'moon'); }); };
  T.set = (p) => { try { localStorage.setItem(T.key, p); } catch { /* storage blocked: applies for this session only */ } T.apply(); };
  T.cycle = () => { const o = ['dark', 'light', 'system']; const n = o[(o.indexOf(T.get()) + 1) % 3]; T.set(n); toast('Theme: ' + n, 'ok', 1500); return n; };
  if (T.mq) T.mq.addEventListener('change', () => { if (T.get() === 'system') T.apply(); });
  T.apply();
  const M = { key: 'loki_bot:motion' };
  M.apply = () => { let v = 'on'; try { v = localStorage.getItem(M.key) || 'on'; } catch { /* ignore */ } document.documentElement.dataset.motion = v; };
  M.apply();

  /* cursor spotlight for .spot elements (delegated, rAF-throttled) */
  let raf = 0;
  document.addEventListener('pointermove', (e) => {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; const el = e.target.closest && e.target.closest('.spot'); if (!el) return; const r = el.getBoundingClientRect(); el.style.setProperty('--mx', e.clientX - r.left + 'px'); el.style.setProperty('--my', e.clientY - r.top + 'px'); });
  }, { passive: true });
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-act="copy-code"]'); if (b) { const code = b.closest('.code').querySelector('code').textContent; copy(code, 'Code copied'); } });

  const animateCount = (el, to, ms = 900) => {
    if (document.documentElement.dataset.motion === 'off' || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) { el.textContent = to; return; }
    const dec = String(to).includes('.') ? 1 : 0, t0 = performance.now();
    const step = (t) => { const p = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - p, 3); el.textContent = (to * e).toFixed(dec); if (p < 1) requestAnimationFrame(step); else el.textContent = to; };
    requestAnimationFrame(step);
  };
  const empty = (ic, title, desc, extra = '') => `<div class="empty"><div class="ei">${icon(ic)}</div><h4>${esc(title)}</h4><p>${desc}</p>${extra}</div>`;
  const skeleton = (n = 4) => Array.from({ length: n }, (_, i) => `<div class="skeleton" style="width:${95 - i * 13}%"></div>`).join('');
  const ago = (ts) => { const s = Math.max(1, Math.round((Date.now() - ts) / 1000)); if (s < 60) return 'just now'; if (s < 3600) return Math.round(s / 60) + 'm ago'; if (s < 86400) return Math.round(s / 3600) + 'h ago'; return Math.round(s / 86400) + 'd ago'; };
  const modeBadge = (r) => !r ? '' : r.mode === 'live' ? `<span class="pill live"><span class="dot"></span>Live · ${esc(r.model || r.provider)}</span>` : `<span class="pill demo" title="Generated by LOKI_BOT's local rule-based demo engine, not a live AI model">Demo engine</span>`;

  LB.ui = { $, $$, esc, icon, mark, brand, toast, modal, confirm: confirmBox, ask, copy, download, theme: T, motion: M, animateCount, empty, skeleton, ago, modeBadge };
  document.addEventListener('DOMContentLoaded', T.apply);
})();
