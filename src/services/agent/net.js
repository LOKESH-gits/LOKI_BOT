'use strict';
// SSRF-safe page fetching: every connection address is validated at connect time (defeats DNS rebinding),
// redirects are re-validated, size/time are capped, only http(s) text content is returned.
const http = require('http');
const https = require('https');
const dns = require('dns');
const net = require('net');

function isPrivateIP(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase();
    if (l === '::' || l === '::1') return true;
    const m = l.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (m) return isPrivateIP(m[1]);
    return /^f[cd]/.test(l) || /^fe[89ab]/.test(l);
  }
  return true;
}

class FetchError extends Error { constructor(code, message) { super(message); this.code = code; } }

function guardedLookup(allowPrivate) {
  return (host, opts, cb) => {
    dns.lookup(host, { ...opts, all: true }, (err, addrs) => {
      if (err) return cb(err);
      if (!allowPrivate && addrs.some((a) => isPrivateIP(a.address))) return cb(new FetchError('blocked', 'Address not allowed'));
      if (opts && opts.all) return cb(null, addrs);
      cb(null, addrs[0].address, addrs[0].family);
    });
  };
}

function once(urlStr, { allowPrivate, timeoutMs, maxBytes, signal, headers }) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(urlStr); } catch { return reject(new FetchError('bad_url', 'Invalid URL')); }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return reject(new FetchError('bad_url', 'Only http(s) URLs can be fetched'));
    if (u.username || u.password) return reject(new FetchError('bad_url', 'URLs with credentials are not allowed'));
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (!allowPrivate && (net.isIP(host) ? isPrivateIP(host) : /^(localhost|.*\.local|.*\.internal)$/i.test(host))) return reject(new FetchError('blocked', 'That address is not allowed'));
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.request(u, { method: 'GET', lookup: guardedLookup(allowPrivate), headers: { 'user-agent': 'Mozilla/5.0 (compatible; LOKI_BOT/2.0; +agent)', accept: 'text/html,text/plain,application/json,application/xml;q=0.9,*/*;q=0.1', 'accept-encoding': 'identity', ...headers } }, (res) => {
      const status = res.statusCode;
      if (status >= 300 && status < 400 && res.headers.location) { res.resume(); return resolve({ redirect: new URL(res.headers.location, u).toString() }); }
      const ct = String(res.headers['content-type'] || '').toLowerCase();
      if (!/^(text\/|application\/(json|xml|xhtml|ld\+json|rss|atom))/.test(ct) && ct) { res.resume(); return reject(new FetchError('unsupported', 'Unsupported content type: ' + ct.split(';')[0])); }
      const chunks = []; let size = 0, truncated = false;
      res.on('data', (c) => { size += c.length; if (size > maxBytes) { truncated = true; chunks.push(c.subarray(0, c.length - (size - maxBytes))); req.destroy(); } else chunks.push(c); });
      const end = () => resolve({ status, contentType: ct, body: Buffer.concat(chunks).toString('utf8'), truncated, url: u.toString() });
      res.on('end', end); res.on('close', end);
      res.on('error', () => end());
    });
    const timer = setTimeout(() => req.destroy(new FetchError('timeout', 'The page took too long to respond')), timeoutMs);
    req.on('close', () => clearTimeout(timer));
    req.on('error', (e) => reject(e instanceof FetchError ? e : e.code === 'ABORT_ERR' ? new FetchError('aborted', 'Stopped') : new FetchError(e.code === 'ENOTFOUND' ? 'dns' : 'network', e.code === 'ENOTFOUND' ? 'Could not find that site' : 'Could not reach that site')));
    if (signal) { if (signal.aborted) req.destroy(new FetchError('aborted', 'Stopped')); else signal.addEventListener('abort', () => req.destroy(new FetchError('aborted', 'Stopped')), { once: true }); }
    req.end();
  });
}

async function fetchText(url, opts = {}) {
  const o = { allowPrivate: false, timeoutMs: 10000, maxBytes: 1500000, maxRedirects: 3, ...opts };
  let cur = url;
  for (let i = 0; i <= o.maxRedirects; i++) {
    const r = await once(cur, o);
    if (r.redirect) { cur = r.redirect; continue; }
    if (r.status >= 400) throw new FetchError('http', `The site returned HTTP ${r.status}`);
    return r;
  }
  throw new FetchError('redirects', 'Too many redirects');
}

module.exports = { fetchText, isPrivateIP, FetchError };
