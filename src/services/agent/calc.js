'use strict';
// Safe math evaluator (recursive descent). No eval / Function.
const FN = { sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, ln: Math.log, log: Math.log10, log2: Math.log2, exp: Math.exp, round: Math.round, floor: Math.floor, ceil: Math.ceil, min: Math.min, max: Math.max, pow: Math.pow };
const CONST = { pi: Math.PI, e: Math.E };
function calc(src) {
  const s = String(src).replace(/×/g, '*').replace(/÷/g, '/').replace(/\^/g, '**').replace(/,/g, ',');
  if (s.length > 300) throw new Error('Expression too long');
  let i = 0;
  const ws = () => { while (s[i] === ' ') i++; };
  const peek = () => { ws(); return s[i]; };
  function num() {
    ws();
    const m = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(s.slice(i));
    if (m) { i += m[0].length; return parseFloat(m[0]); }
    const id = /^[a-zA-Z_][a-zA-Z0-9_]*/.exec(s.slice(i));
    if (id) {
      const name = id[0].toLowerCase(); i += id[0].length;
      if (peek() === '(') { i++; const args = []; if (peek() !== ')') { do { args.push(expr()); } while (peek() === ',' && ++i); } if (peek() !== ')') throw new Error('Missing )'); i++; if (!FN[name]) throw new Error('Unknown function ' + name); return FN[name](...args); }
      if (name in CONST) return CONST[name];
      throw new Error('Unknown name ' + name);
    }
    throw new Error('Unexpected input at position ' + i);
  }
  function atom() {
    const c = peek();
    if (c === '(') { i++; const v = expr(); if (peek() !== ')') throw new Error('Missing )'); i++; return v; }
    if (c === '-') { i++; return -pow(); }
    if (c === '+') { i++; return pow(); }
    return num();
  }
  function pct(v) { while (peek() === '%') { i++; v /= 100; } return v; }
  function pow() { let b = pct(atom()); if (s.slice(i).trimStart().startsWith('**')) { ws(); i += 2; return b ** pow(); } return b; }
  function term() { let v = pow(); for (;;) { const c = peek(); if (c === '*' && s[i + 1] !== '*') { i++; v *= pow(); } else if (c === '/') { i++; const d = pow(); v /= d; } else if (c === '%' ) { break; } else return v; } return v; }
  function expr() { let v = term(); for (;;) { const c = peek(); if (c === '+') { i++; v += term(); } else if (c === '-') { i++; v -= term(); } else return v; } }
  const out = expr();
  if (peek() !== undefined) throw new Error('Unexpected input at position ' + i);
  if (!Number.isFinite(out)) throw new Error('Result is not a finite number');
  return out;
}
const fmt = (n) => (Number.isInteger(n) ? String(n) : String(Number(n.toPrecision(12))));
module.exports = { calc, fmt };
