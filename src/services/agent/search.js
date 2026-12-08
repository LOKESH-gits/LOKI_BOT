'use strict';
// Web search with pluggable providers. All results normalised to {title,url,snippet}.
const { stripTags, decode } = require('./html');

class SearchError extends Error { constructor(code, message) { super(message); this.code = code; } }
const DEFAULT_BASE = { tavily: 'https://api.tavily.com', brave: 'https://api.search.brave.com', duckduckgo: 'https://html.duckduckgo.com', searxng: '' };

function createSearch(cfg) {
  const s = cfg.search || {};
  const provider = s.provider;
  const enabled = !!provider && provider !== 'none' && (provider === 'duckduckgo' || provider === 'searxng' ? true : !!s.apiKey) && (provider !== 'searxng' || !!s.baseURL);
  const base = (s.baseURL || DEFAULT_BASE[provider] || '').replace(/\/+$/, '');

  async function req(url, init, signal) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), s.timeoutMs || 12000);
    const onAbort = () => ctrl.abort();
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    try {
      const res = await fetch(url, { ...init, signal: ctrl.signal });
      if (res.status === 401 || res.status === 403) throw new SearchError('auth', 'The search provider rejected the credentials (check SEARCH_API_KEY).');
      if (res.status === 429) throw new SearchError('rate_limit', 'The search provider rate limit was reached.');
      if (!res.ok) throw new SearchError('upstream', 'The search provider returned an error.');
      return res;
    } catch (e) {
      if (e instanceof SearchError) throw e;
      if (signal && signal.aborted) throw new SearchError('aborted', 'Stopped');
      throw new SearchError(ctrl.signal.aborted ? 'timeout' : 'network', ctrl.signal.aborted ? 'The search timed out.' : 'Could not reach the search provider.');
    } finally { clearTimeout(t); if (signal) signal.removeEventListener('abort', onAbort); }
  }
  const clean = (r) => r.filter((x) => x && /^https?:\/\//i.test(x.url) && x.title).map((x) => ({ title: String(x.title).slice(0, 200), url: String(x.url).slice(0, 1000), snippet: String(x.snippet || '').slice(0, 700) }));

  const impl = {
    async tavily(q, n, signal) {
      const res = await req(base + '/search', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + s.apiKey }, body: JSON.stringify({ query: q, max_results: n, search_depth: 'basic' }) }, signal);
      const j = await res.json();
      return (j.results || []).map((r) => ({ title: r.title, url: r.url, snippet: r.content }));
    },
    async brave(q, n, signal) {
      const res = await req(`${base}/res/v1/web/search?q=${encodeURIComponent(q)}&count=${n}`, { headers: { accept: 'application/json', 'x-subscription-token': s.apiKey } }, signal);
      const j = await res.json();
      return ((j.web && j.web.results) || []).map((r) => ({ title: stripTags(r.title), url: r.url, snippet: stripTags(r.description || '') }));
    },
    async searxng(q, n, signal) {
      const res = await req(`${base}/search?q=${encodeURIComponent(q)}&format=json`, { headers: s.apiKey ? { authorization: 'Bearer ' + s.apiKey } : {} }, signal);
      const j = await res.json();
      return (j.results || []).slice(0, n).map((r) => ({ title: r.title, url: r.url, snippet: r.content }));
    },
    async duckduckgo(q, n, signal) { // keyless, unofficial HTML endpoint: best-effort, may be rate-limited
      const res = await req(`${base}/html/?q=${encodeURIComponent(q)}`, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; LOKI_BOT/2.0)', accept: 'text/html' } }, signal);
      const html = await res.text();
      const out = [];
      const re = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:class="result__snippet"[^>]*>([\s\S]*?)<\/a>)?/gi;
      let m;
      while ((m = re.exec(html)) && out.length < n) {
        let href = decode(m[1]);
        const u = href.match(/[?&]uddg=([^&]+)/);
        if (u) { try { href = decodeURIComponent(u[1]); } catch { continue; } } else if (href.startsWith('//')) href = 'https:' + href;
        out.push({ title: stripTags(m[2]), url: href, snippet: stripTags(m[3] || '') });
      }
      if (!out.length && /anomaly|captcha|unusual traffic/i.test(html)) throw new SearchError('rate_limit', 'The keyless search was temporarily blocked. Set SEARCH_PROVIDER=tavily or brave with a key for reliable search.');
      return out;
    },
  };

  return {
    enabled, provider: enabled ? provider : 'none',
    async search(query, { max = 5, signal } = {}) {
      if (!enabled) throw new SearchError('disabled', 'Web search is not configured on this server.');
      const q = String(query || '').replace(/\s+/g, ' ').trim().slice(0, 300);
      if (!q) throw new SearchError('bad_query', 'Empty search query.');
      const n = Math.min(Math.max(1, max | 0), 8);
      return clean(await impl[provider](q, n, signal)).slice(0, n);
    },
  };
}
module.exports = { createSearch, SearchError };
