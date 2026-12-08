/* LOKI_BOT data layer: write-through cache. Local mode = this browser's localStorage; Account mode = server SQLite. <LB/> LOKESH B */
(function () {
  const LB = (window.LB = window.LB || {});
  const C = LokiCore;
  const COLS = ['conversations', 'notes', 'documents', 'quizzes', 'activity', 'projects'];
  const S = { mode: 'local', user: null, cache: {}, prefs: {}, synced: new Map() };
  const KEY = 'loki_bot:v1:';
  const lsGet = (k, d) => { try { const v = localStorage.getItem(KEY + k); return v ? JSON.parse(v) : d; } catch { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(KEY + k, JSON.stringify(v)); return true; } catch { LB.ui && LB.ui.toast('Browser storage is full or blocked: changes may not persist.', 'err'); return false; } };
  let queue = Promise.resolve();
  const enqueue = (fn) => { queue = queue.then(fn).catch(() => LB.ui && LB.ui.toast('Could not save to your account. Check your connection.', 'err')); return queue; };
  const rj = (m, p, b) => LB.api.json(m, p, b);

  function loadLocal() { S.mode = 'local'; S.user = null; COLS.forEach((c) => (S.cache[c] = lsGet(c, []))); S.prefs = lsGet('prefs', {}); }
  async function loadRemote() {
    const [cols, msgs, prefs] = await Promise.all([Promise.all(COLS.map((c) => rj('GET', '/api/data/' + c))), rj('GET', '/api/data/messages'), rj('GET', '/api/data/prefs')]);
    COLS.forEach((c, i) => (S.cache[c] = cols[i].items.map((r) => ({ ...r.data, id: r.id, createdAt: r.data.createdAt || r.createdAt, updatedAt: r.data.updatedAt || r.updatedAt }))));
    S.synced = new Map();
    const by = {};
    msgs.items.forEach((m) => { (by[m.parentId] = by[m.parentId] || []).push({ ...m.data, id: m.id }); });
    S.cache.conversations.forEach((cv) => {
      cv.messages = (by[cv.id] || []).sort((a, b) => (a.ts || 0) - (b.ts || 0));
      S.synced.set(cv.id, new Map(cv.messages.map((m) => [m.id, JSON.stringify(m)])));
    });
    const p = prefs.items.find((x) => x.id === 'main');
    S.prefs = p ? p.data : {};
    S.mode = 'remote';
  }
  async function init() {
    COLS.forEach((c) => (S.cache[c] = []));
    if (LB.api.server) { try { const me = await rj('GET', '/api/auth/me'); if (me.user) { S.user = me.user; await loadRemote(); return S; } } catch { /* fall back to local */ } }
    loadLocal();
    return S;
  }

  const list = (c) => S.cache[c];
  const get = (c, id) => S.cache[c].find((x) => x.id === id);
  function persist(c, obj) {
    if (S.mode === 'local') return lsSet(c, S.cache[c]);
    return enqueue(async () => {
      if (c === 'conversations') {
        const { messages = [], ...rest } = obj;
        await rj('PUT', `/api/data/conversations/${obj.id}`, { data: rest });
        const seen = S.synced.get(obj.id) || new Map(), now = new Map();
        for (const m of messages) { const js = JSON.stringify(m); now.set(m.id, js); if (seen.get(m.id) !== js) await rj('PUT', `/api/data/messages/${m.id}`, { parentId: obj.id, data: m }); }
        for (const id of seen.keys()) if (!now.has(id)) await rj('DELETE', `/api/data/messages/${id}`);
        S.synced.set(obj.id, now);
      } else { const { id, ...rest } = obj; await rj('PUT', `/api/data/${c}/${id}`, { data: rest }); }
    });
  }
  function put(c, obj) {
    const now = Date.now();
    obj.id = obj.id || C.uid(c.slice(0, 3));
    obj.createdAt = obj.createdAt || now; obj.updatedAt = now;
    const i = S.cache[c].findIndex((x) => x.id === obj.id);
    if (i >= 0) S.cache[c][i] = obj; else S.cache[c].push(obj);
    persist(c, obj);
    return obj;
  }
  function remove(c, id) {
    S.cache[c] = S.cache[c].filter((x) => x.id !== id);
    if (S.mode === 'local') return lsSet(c, S.cache[c]);
    S.synced.delete(id);
    return enqueue(() => rj('DELETE', `/api/data/${c}/${id}`));
  }
  const getPref = (k, d) => (S.prefs[k] === undefined ? d : S.prefs[k]);
  function setPref(k, v) {
    S.prefs[k] = v;
    if (S.mode === 'local') lsSet('prefs', S.prefs); else enqueue(() => rj('PUT', '/api/data/prefs/main', { data: S.prefs }));
  }
  function log(type, title, meta = {}) { return put('activity', { type, title: String(title).slice(0, 120), meta, ts: Date.now(), day: C.dateKey() }); }

  function stats() {
    const q = S.cache.quizzes, act = S.cache.activity;
    const avg = q.length ? Math.round(q.reduce((a, x) => a + x.percent, 0) / q.length) : 0;
    const st = C.computeStreak(act.map((a) => a.day));
    return { quizzes: q.length, avg, docs: S.cache.documents.length, study: act.filter((a) => a.type === 'study').length, notes: S.cache.notes.length, streak: st.current, longest: st.longest, activeToday: st.activeToday, chats: S.cache.conversations.length, activity: act };
  }
  const exportAll = () => JSON.stringify({ app: 'LOKI_BOT', exportedAt: new Date().toISOString(), storage: S.mode, user: S.user && { name: S.user.name, email: S.user.email }, prefs: S.prefs, data: Object.fromEntries(COLS.map((c) => [c, S.cache[c]])) }, null, 2);
  async function clearAll() {
    COLS.forEach((c) => (S.cache[c] = []));
    if (S.mode === 'local') { COLS.forEach((c) => lsSet(c, [])); S.prefs = {}; lsSet('prefs', {}); S.synced = new Map(); return; }
    S.synced = new Map(); S.prefs = {};
    await rj('DELETE', '/api/data');
  }
  async function login(email, password) { const r = await rj('POST', '/api/auth/login', { email, password }); S.user = r.user; await loadRemote(); return r.user; }
  async function register(name, email, password) { const r = await rj('POST', '/api/auth/register', { name, email, password }); S.user = r.user; await loadRemote(); return r.user; }
  async function logout() { await rj('POST', '/api/auth/logout', {}); loadLocal(); }
  async function importLocalToAccount() {
    const local = {}; COLS.forEach((c) => (local[c] = lsGet(c, []))); const lp = lsGet('prefs', {});
    let n = 0;
    for (const c of COLS) for (const o of local[c]) { if (!get(c, o.id)) { S.cache[c].push(o); await persist(c, o); n++; } }
    if (Object.keys(lp).length) { S.prefs = { ...lp, ...S.prefs }; setPref('imported', true); }
    await queue;
    return n;
  }
  async function deleteAccount(password) { await rj('POST', '/api/account/delete', { password }); loadLocal(); }

  LB.store = { S, isAccount: () => S.mode === "remote", init, list, get, put, remove, getPref, setPref, log, stats, exportAll, clearAll, login, register, logout, importLocalToAccount, deleteAccount, COLS, flush: () => queue };
})();
