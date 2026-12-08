'use strict';
// Runs synchronous JavaScript in a locked-down child process:
//  - Node permission model (no fs, no child processes, no workers, no addons)
//  - code runs inside a fresh vm context that receives NO host objects (no require/process/fetch/timers)
//  - hard wall-clock kill, memory cap, output cap
// Not a substitute for container isolation: keep it disabled on public servers unless you accept that (see README).
const { spawn } = require('child_process');

const PRELUDE = `
const __vm = require('vm');
const __out = [];
const __src = __CODE__;
const __fmt = '(function(){var seen=[];function f(v,d){if(typeof v==="string")return d?JSON.stringify(v):v;if(typeof v==="function")return"[Function]";if(typeof v==="undefined")return"undefined";if(typeof v==="bigint")return v+"n";if(v&&typeof v==="object"){if(seen.indexOf(v)>=0)return"[Circular]";seen.push(v);try{if(v instanceof Error)return v.name+": "+v.message;return JSON.stringify(v,function(k,x){return typeof x==="bigint"?x+"n":x},1)}catch(e){return String(v)}finally{seen.pop()}}return String(v)}return f})()';
const __ctx = __vm.createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false } });
__vm.runInContext('var __o=[];var __f=' + __fmt + ';var console={log:function(){__o.push(Array.prototype.map.call(arguments,function(a){return __f(a)}).join(" "))}};console.info=console.log;console.warn=console.log;console.error=console.log;', __ctx);
let __res;
try {
  const r = __vm.runInContext(__src, __ctx, { timeout: 3000 });
  __res = { ok: true, value: r === undefined ? null : __vm.runInContext('__f', __ctx)(r, true) };
} catch (e) { __res = { ok: false, error: String(e && e.message || e).slice(0, 500) }; }
const lines = __vm.runInContext('__o.join("\\\\n")', __ctx);
process.stdout.write(JSON.stringify({ ...__res, stdout: String(lines).slice(0, 8000) }));
`;

function runJS(code, { timeoutMs = 5000 } = {}) {
  return new Promise((resolve) => {
    if (typeof code !== 'string' || !code.trim()) return resolve({ ok: false, error: 'No code provided.' });
    if (code.length > 20000) return resolve({ ok: false, error: 'Code is too long (max 20000 characters).' });
    const script = PRELUDE.replace('__CODE__', JSON.stringify(code));
    const child = spawn(process.execPath, ['--permission', '--no-warnings', '--max-old-space-size=64', '-e', script], { stdio: ['ignore', 'pipe', 'pipe'], env: {} });
    let out = '', err = '', done = false;
    const finish = (r) => { if (done) return; done = true; clearTimeout(timer); resolve(r); };
    const timer = setTimeout(() => { child.kill('SIGKILL'); finish({ ok: false, error: 'Execution timed out.' }); }, timeoutMs);
    child.stdout.on('data', (d) => { out += d; if (out.length > 40000) { child.kill('SIGKILL'); finish({ ok: false, error: 'Output too large.' }); } });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', () => finish({ ok: false, error: 'The code sandbox is unavailable on this server.' }));
    child.on('close', () => {
      try { finish(JSON.parse(out)); } catch { finish({ ok: false, error: /memory|heap/i.test(err) ? 'Ran out of memory.' : 'The code could not be executed.' }); }
    });
  });
}
module.exports = { runJS };
