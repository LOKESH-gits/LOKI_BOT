/* LOKI_BOT API client: talks ONLY to our own backend; falls back to the in-browser demo engine when no server is present (static mode). <LB/> LOKESH B */
(function () {
  const LB = (window.LB = window.LB || {});
  class APIError extends Error { constructor(message, code, canUseDemo) { super(message); this.code = code || 'error'; this.canUseDemo = !!canUseDemo; } }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const A = { server: null, APIError };

  A.detect = async () => {
    A.server = null;
    if (location.protocol === 'file:') return null;
    try {
      const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 2500);
      const r = await fetch('/api/health', { signal: ctrl.signal, cache: 'no-store' }); clearTimeout(t);
      const j = await r.json();
      if (j && j.ok && j.ai) A.server = j;
    } catch { /* static mode */ }
    return A.server;
  };
  A.isStatic = () => !A.server;
  A.engine = () => (A.server ? A.server.ai : { mode: 'demo', provider: 'static-demo', model: 'loki-demo-engine (in-browser)' });
  A.isLive = () => A.engine().mode === 'live';

  async function fetchJSON(method, path, body, signal) {
    let res;
    try { res = await fetch(path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, signal, credentials: 'same-origin' }); }
    catch (e) { if (e.name === 'AbortError') throw new APIError('Stopped.', 'aborted'); throw new APIError('Cannot reach the LOKI_BOT server. Check that it is running, then retry.', 'network'); }
    let j = null; try { j = await res.json(); } catch { /* non-JSON */ }
    if (!res.ok || !j || j.ok === false) { const er = (j && j.error) || {}; throw new APIError(er.message || `Request failed (${res.status}).`, er.code || 'error', er.canUseDemo); }
    return j;
  }
  A.json = fetchJSON;

  async function streamChat(kind, payload, { signal, onToken }) {
    let res;
    try { res = await fetch('/api/ai/' + kind, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...payload, stream: true }), signal, credentials: 'same-origin' }); }
    catch (e) { if (e.name === 'AbortError') throw new APIError('Stopped.', 'aborted'); throw new APIError('Cannot reach the LOKI_BOT server. Check that it is running, then retry.', 'network'); }
    if (!res.ok || !/event-stream/.test(res.headers.get('content-type') || '')) {
      let j = null; try { j = await res.json(); } catch { /* ignore */ }
      const er = (j && j.error) || {}; throw new APIError(er.message || `Request failed (${res.status}).`, er.code || 'error', er.canUseDemo);
    }
    const dec = new TextDecoder(); let buf = '', final = null, acc = '';
    try {
      for await (const chunk of res.body) {
        buf += dec.decode(chunk, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 2);
          if (!line.startsWith('data:')) continue;
          let ev; try { ev = JSON.parse(line.slice(5)); } catch { continue; }
          if (ev.t) { acc += ev.t; onToken && onToken(ev.t, acc); }
          else if (ev.done) final = ev;
          else if (ev.error) throw new APIError(ev.error.message, ev.error.code, true);
        }
      }
    } catch (e) { if (e instanceof APIError) throw e; if (e.name === 'AbortError' || (signal && signal.aborted)) throw new APIError('Stopped.', 'aborted'); throw new APIError('The connection dropped while generating.', 'network', true); }
    if (!final) { if (signal && signal.aborted) throw new APIError('Stopped.', 'aborted'); throw new APIError('The response ended unexpectedly.', 'network', true); }
    return final;
  }

  /** kind: chat|study|summarize|quiz|career|content.  opts: {signal,onToken,forceDemo} */
  A.ai = async (kind, payload, opts = {}) => {
    const { signal, onToken, forceDemo } = opts;
    if (A.server) {
      const body = forceDemo ? { ...payload, demo: true } : payload;
      if (onToken && (kind === 'chat' || kind === 'study')) return streamChat(kind, body, { signal, onToken });
      return fetchJSON('POST', '/api/ai/' + kind, body, signal);
    }
    // static mode: in-browser demo engine (always labelled demo)
    await sleep(350 + Math.random() * 250);
    if (signal && signal.aborted) throw new APIError('Stopped.', 'aborted');
    let r;
    try { r = LokiDemo.run(kind, payload); }
    catch (e) { throw new APIError(e.message || 'Demo engine error.', e.code || 'error'); }
    r = { ...r, mode: 'demo', provider: 'static-demo', model: 'loki-demo-engine (in-browser)' };
    if (onToken && r.text) {
      const parts = r.text.split(/(\s+)/); let acc = '';
      for (let i = 0; i < parts.length; i += 3) {
        if (signal && signal.aborted) throw new APIError('Stopped.', 'aborted');
        const t = parts.slice(i, i + 3).join(''); acc += t; onToken(t, acc); await sleep(14);
      }
    }
    return r;
  };

  /** Agent chat (live server only): streams events {t, tool, sources, memory, note, done}. Resolves with the final event. */
  A.agent = async (payload, { signal, onEvent } = {}) => {
    let res;
    try { res = await fetch('/api/ai/agent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal, credentials: 'same-origin' }); }
    catch (e) { if (e.name === 'AbortError') throw new APIError('Stopped.', 'aborted'); throw new APIError('Cannot reach the LOKI_BOT server. Check that it is running, then retry.', 'network'); }
    if (!res.ok || !/event-stream/.test(res.headers.get('content-type') || '')) {
      let j = null; try { j = await res.json(); } catch { /* ignore */ }
      const er = (j && j.error) || {}; throw new APIError(er.message || `Request failed (${res.status}).`, er.code || 'error', er.canUseDemo !== false);
    }
    const dec = new TextDecoder(); let buf = '', final = null;
    try {
      for await (const chunk of res.body) {
        buf += dec.decode(chunk, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 2);
          if (!line.startsWith('data:')) continue;
          let ev; try { ev = JSON.parse(line.slice(5)); } catch { continue; }
          if (ev.error) throw new APIError(ev.error.message, ev.error.code, true);
          if (ev.done) final = ev; else onEvent && onEvent(ev);
        }
      }
    } catch (e) { if (e instanceof APIError) throw e; if (e.name === 'AbortError' || (signal && signal.aborted)) throw new APIError('Stopped.', 'aborted'); throw new APIError('The connection dropped while generating.', 'network', true); }
    if (!final) { if (signal && signal.aborted) throw new APIError('Stopped.', 'aborted'); throw new APIError('The response ended unexpectedly.', 'network', true); }
    return final;
  };
  A.caps = () => (A.server && A.server.capabilities) || { agent: false, vision: false, search: 'none', code: false };
  A.agentReady = () => A.isLive() && !!A.caps().agent;

  const browserFx = {
    inflate: async (u8) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()),
    inflateRaw: async (u8) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()),
  };
  /** Validate + extract text from a File. Server does it when available (authoritative), else in-browser. */
  A.extract = async (file, maxBytes = 5 * 1024 * 1024) => {
    LokiExtract.validateUpload(file.name, file.size, file.type, A.server ? A.server.limits.maxUploadBytes : maxBytes);
    if (A.server) {
      let res;
      try { res = await fetch('/api/documents/extract', { method: 'POST', headers: { 'content-type': file.type || 'application/octet-stream', 'x-filename': encodeURIComponent(file.name) }, body: file, credentials: 'same-origin' }); }
      catch { throw new APIError('Upload failed: cannot reach the server.', 'network'); }
      let j = null; try { j = await res.json(); } catch { /* ignore */ }
      if (!res.ok || !j || !j.ok) throw new APIError((j && j.error && j.error.message) || 'Upload failed.', (j && j.error && j.error.code) || 'error');
      return j;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const r = await LokiExtract.extractFile(bytes, file.name, browserFx, { mime: file.type, maxBytes });
    return { name: file.name, ...r, chunks: LokiCore.splitChunks(r.text, 7000, 200).length };
  };
  LB.api = A;
})();
