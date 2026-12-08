'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || m[1] in process.env) continue;
    let v = m[2];
    if (/^(".*"|'.*')$/.test(v)) v = v.slice(1, -1);
    process.env[m[1]] = v;
  }
}
loadEnvFile(path.join(ROOT, '.env'));

const num = (v, d) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

const PROVIDERS = {
  openai: { baseURL: 'https://api.openai.com/v1', model: 'gpt-4o-mini', kind: 'openai' },
  groq: { baseURL: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', kind: 'openai' },
  gemini: { baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.0-flash', kind: 'openai' },
  openrouter: { baseURL: 'https://openrouter.ai/api/v1', model: 'meta-llama/llama-3.3-70b-instruct', kind: 'openai' },
  ollama: { baseURL: 'http://localhost:11434/v1', model: 'llama3.2', kind: 'openai', keyless: true },
  anthropic: { baseURL: 'https://api.anthropic.com', model: 'claude-sonnet-5-5', kind: 'anthropic' },
  custom: { baseURL: '', model: '', kind: 'openai' },
};

let warnedSecret = false;
let ephemeralSecret = null;

function getConfig() {
  const e = process.env;
  const key = (e.AI_API_KEY || '').trim();
  let provider = (e.AI_PROVIDER || '').trim().toLowerCase();
  if (!provider) provider = key ? 'openai' : 'demo';
  const preset = PROVIDERS[provider] || PROVIDERS.custom;
  const baseURL = (e.AI_BASE_URL || '').trim() || preset.baseURL;
  const model = (e.AI_MODEL || '').trim() || preset.model;
  const live = provider !== 'demo' && !!baseURL && !!model && (!!key || !!preset.keyless);
  const production = e.NODE_ENV === 'production';
  let secret = (e.SESSION_SECRET || '').trim();
  if (!secret) {
    ephemeralSecret = ephemeralSecret || crypto.randomBytes(32).toString('hex');
    secret = ephemeralSecret;
    if (!warnedSecret && production) {
      warnedSecret = true;
      console.warn('[loki] SESSION_SECRET is not set: using a random per-boot secret (logins reset on restart).');
    }
  }
  const searchProvider = ((e.SEARCH_PROVIDER || '').trim().toLowerCase()) || ((e.SEARCH_API_KEY || '').trim() ? 'tavily' : 'duckduckgo');
  const visionDefault = ['openai', 'gemini', 'anthropic'].includes(provider);
  return {
    root: ROOT,
    port: num(e.PORT, 3000),
    production,
    sessionSecret: secret,
    ai: { provider, kind: preset.kind, apiKey: key, model, baseURL, live, vision: e.AI_VISION ? e.AI_VISION === 'true' : visionDefault, timeoutMs: num(e.AI_TIMEOUT_MS, 60000), maxTokens: num(e.AI_MAX_TOKENS, 3000) },
    search: { provider: searchProvider, apiKey: (e.SEARCH_API_KEY || '').trim(), baseURL: (e.SEARCH_BASE_URL || '').trim(), timeoutMs: 12000 },
    codeRun: e.ENABLE_CODE_RUN ? e.ENABLE_CODE_RUN === 'true' : !production,
    allowPrivateFetch: e.ALLOW_PRIVATE_FETCH === 'true',
    maxAgentBodyBytes: num(e.MAX_AGENT_BODY_BYTES, 9 * 1024 * 1024),
    dbPath: e.DB_PATH ? path.resolve(ROOT, e.DB_PATH) : path.join(ROOT, 'data', 'loki_bot.db'),
    maxBodyBytes: num(e.MAX_BODY_BYTES, 200 * 1024),
    maxSummarizeBytes: 2 * 1024 * 1024,
    maxUploadBytes: num(e.MAX_UPLOAD_BYTES, 5 * 1024 * 1024),
    corsOrigins: (e.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
    rate: { windowMs: 60000, api: num(e.RATE_LIMIT_API, 180), ai: num(e.RATE_LIMIT_AI, 30), auth: num(e.RATE_LIMIT_AUTH, 12) },
    secureCookies: e.COOKIE_SECURE === 'true' || production,
    trustProxy: e.TRUST_PROXY === 'true',
    log: e.LOG !== 'off',
  };
}

module.exports = { getConfig, PROVIDERS };
