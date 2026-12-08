'use strict';
// Shared HTTP helpers for AI adapters: timeouts, abort, safe error classification.

const SAFE = {
  auth: 'The AI provider rejected the credentials. Check AI_API_KEY on the server.',
  rate_limit: 'The AI provider rate limit was reached. Wait a moment and retry.',
  timeout: 'The AI provider took too long to respond. Please retry.',
  upstream: 'The AI provider is having problems right now. Please retry shortly.',
  bad_request: 'The AI provider could not process this request (check AI_MODEL / AI_BASE_URL).',
  network: 'Could not reach the AI provider from the server.',
  invalid_output: 'The AI returned an unusable response. Please retry.',
  empty: 'The AI returned an empty response. Please retry.',
  aborted: 'Generation stopped.',
};

class AIError extends Error {
  constructor(code, status) {
    super(SAFE[code] || 'AI request failed.');
    this.name = 'AIError';
    this.code = code;
    this.upstreamStatus = status || null;
  }
}
function classifyStatus(status) {
  if (status === 401 || status === 403) return 'auth';
  if (status === 429) return 'rate_limit';
  if (status === 408 || status === 504) return 'timeout';
  if (status >= 500) return 'upstream';
  return 'bad_request';
}

async function request({ url, headers, body, timeoutMs, signal }) {
  const ctrl = new AbortController();
  let timedOut = false, timer;
  const arm = () => { clearTimeout(timer); timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, timeoutMs); };
  const onAbort = () => ctrl.abort();
  const done = () => { clearTimeout(timer); if (signal) signal.removeEventListener('abort', onAbort); };
  if (signal) {
    if (signal.aborted) throw new AIError('aborted');
    signal.addEventListener('abort', onAbort, { once: true });
  }
  arm();
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctrl.signal });
  } catch {
    done();
    if (timedOut) throw new AIError('timeout');
    if (signal && signal.aborted) throw new AIError('aborted');
    throw new AIError('network');
  }
  if (!res.ok) {
    try { await res.arrayBuffer(); } catch { /* ignore */ }
    done();
    throw new AIError(classifyStatus(res.status), res.status);
  }
  return { res, arm, done, timedOut: () => timedOut };
}

async function postJSON(opts) {
  const r = await request(opts);
  try {
    return await r.res.json();
  } catch {
    throw new AIError(r.timedOut() ? 'timeout' : opts.signal && opts.signal.aborted ? 'aborted' : 'invalid_output');
  } finally { r.done(); }
}

async function* postSSE(opts) {
  const r = await request(opts);
  try {
    const dec = new TextDecoder();
    let buf = '';
    for await (const chunk of r.res.body) {
      r.arm();
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (line.startsWith('data:')) {
          const d = line.slice(5).trim();
          if (d && d !== '[DONE]') yield d;
        }
      }
    }
  } catch (e) {
    if (e instanceof AIError) throw e;
    throw new AIError(r.timedOut() ? 'timeout' : opts.signal && opts.signal.aborted ? 'aborted' : 'network');
  } finally { r.done(); }
}

module.exports = { AIError, postJSON, postSSE, SAFE };
