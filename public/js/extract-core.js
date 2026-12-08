/* LOKI_BOT document extraction — TXT / MD / DOCX / PDF (text layer). Pure JS, no dependencies; shared by server and browser. <LB/> LOKESH B */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LokiExtract = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  class ExtractError extends Error {
    constructor(code, message) { super(message); this.name = 'ExtractError'; this.code = code; }
  }
  const EXTS = { pdf: ['application/pdf'], txt: ['text/plain'], md: ['text/markdown', 'text/x-markdown', 'text/plain'], docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'] };
  const extOf = (n) => (String(n).toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || '';

  /** Validate name / size / declared MIME. Throws ExtractError. */
  function validateUpload(name, size, mime, maxBytes) {
    const ext = extOf(name);
    if (!EXTS[ext]) throw new ExtractError('unsupported', 'Unsupported file type. Please upload a PDF, DOCX, TXT or MD file.');
    if (!size) throw new ExtractError('empty', 'The file is empty.');
    if (maxBytes && size > maxBytes) throw new ExtractError('too_large', 'File is too large (limit ' + Math.round(maxBytes / 1048576) + ' MB).');
    const m = String(mime || '').toLowerCase().split(';')[0].trim();
    if (m && m !== 'application/octet-stream' && !EXTS[ext].includes(m) && !(ext === 'md' && m.startsWith('text/')))
      throw new ExtractError('unsupported', 'File type (' + m + ') does not match its extension (.' + ext + ').');
    return ext;
  }

  const latin1 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return s; };
  const toBytes = (s) => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; };
  const utf8 = (u8) => new TextDecoder('utf-8').decode(u8);

  /* ---------- DOCX (zip) ---------- */
  async function zipEntry(u8, wanted, inflateRaw) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new ExtractError('corrupt', 'This DOCX file looks corrupted (not a valid zip).');
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    for (let n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      const name = utf8(u8.subarray(p + 46, p + 46 + nl));
      if (name === wanted) {
        const lnl = dv.getUint16(off + 26, true), lel = dv.getUint16(off + 28, true);
        const data = u8.subarray(off + 30 + lnl + lel, off + 30 + lnl + lel + csize);
        if (method === 0) return data;
        if (method === 8) return inflateRaw(data);
        throw new ExtractError('corrupt', 'Unsupported compression in DOCX.');
      }
      p += 46 + nl + el + cl;
    }
    return null;
  }
  const xmlDecode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&');
  async function docxText(u8, fx) {
    const xml = await zipEntry(u8, 'word/document.xml', fx.inflateRaw);
    if (!xml) throw new ExtractError('corrupt', 'This file is not a valid DOCX document (word/document.xml missing).');
    let s = utf8(xml).replace(/<w:instrText[^>]*>[\s\S]*?<\/w:instrText>/g, '').replace(/<w:tab\/>/g, '\t').replace(/<w:(br|cr)[^>]*\/>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '');
    return { text: xmlDecode(s), pages: null };
  }

  /* ---------- PDF (text layer only; no OCR) ---------- */
  function balanced(s, start) { // s[start] === '<' (<<) or '[' → returns index after matching close
    const open = s[start] === '[' ? ['[', ']'] : ['<<', '>>'];
    let depth = 0, i = start;
    while (i < s.length) {
      if (s.startsWith(open[0], i)) { depth++; i += open[0].length; }
      else if (s.startsWith(open[1], i)) { depth--; i += open[1].length; if (!depth) return i; }
      else if (s[i] === '(') { let d = 1; i++; while (i < s.length && d) { if (s[i] === '\\') i++; else if (s[i] === '(') d++; else if (s[i] === ')') d--; i++; } }
      else i++;
    }
    return s.length;
  }
  function dictVal(dict, key) {
    const m = new RegExp(key.replace('/', '\\/') + '(?![A-Za-z0-9])\\s*').exec(dict);
    if (!m) return null;
    const i = m.index + m[0].length;
    if (dict.startsWith('<<', i) || dict[i] === '[') return dict.slice(i, balanced(dict, i));
    const r = /^(\d+)\s+(\d+)\s+R/.exec(dict.slice(i, i + 24));
    if (r) return r[0];
    const t = /^[^\s/<>\[\]]+|^\/[^\s/<>\[\]]+/.exec(dict.slice(i, i + 64));
    return t ? t[0] : null;
  }
  const refNum = (v) => { const m = v && /^(\d+)\s+\d+\s+R/.exec(v.trim()); return m ? +m[1] : null; };
  const refsIn = (v) => [...String(v || '').matchAll(/(\d+)\s+\d+\s+R/g)].map((m) => +m[1]);

  function hexToStr(h) { // UTF-16BE hex → string
    h = h.replace(/\s+/g, '');
    if (h.length <= 2) return String.fromCharCode(parseInt(h || '0', 16));
    let s = '';
    for (let i = 0; i + 3 < h.length + 1; i += 4) s += String.fromCharCode(parseInt(h.slice(i, i + 4), 16));
    return s;
  }
  function parseCMap(txt) {
    const map = new Map();
    let codeBytes = 1;
    const cs = /begincodespacerange\s*<([0-9a-fA-F]+)>/.exec(txt);
    if (cs) codeBytes = cs[1].length / 2;
    for (const blk of txt.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
      for (const m of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) { map.set(parseInt(m[1], 16), hexToStr(m[2])); codeBytes = Math.max(codeBytes, m[1].length / 2); }
    for (const blk of txt.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
      for (const m of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(\[[^\]]*\]|<[0-9a-fA-F]*>)/g)) {
        const lo = parseInt(m[1], 16), hi = parseInt(m[2], 16);
        codeBytes = Math.max(codeBytes, m[1].length / 2);
        if (m[3][0] === '[') [...m[3].matchAll(/<([0-9a-fA-F]*)>/g)].forEach((d, k) => map.set(lo + k, hexToStr(d[1])));
        else { const base = hexToStr(m[3].slice(1, -1)); for (let c = lo; c <= hi && c - lo < 65536; c++) map.set(c, base.slice(0, -1) + String.fromCharCode(base.charCodeAt(base.length - 1) + (c - lo))); }
      }
    }
    return { map, codeBytes };
  }

  function tokenize(s) { // content stream → tokens
    const toks = [];
    const re = /\s+|%[^\n\r]*|\(|<<|>>|<[0-9a-fA-F\s]*>|\[|\]|\/[^\s/<>()\[\]]*|[^\s/<>()\[\]]+/g;
    let m;
    while ((m = re.exec(s))) {
      const t = m[0];
      if (/^\s/.test(t) || t[0] === '%') continue;
      if (t === '(') { // literal string
        let d = 1, i = re.lastIndex; const bytes = [];
        while (i < s.length && d) {
          let c = s[i];
          if (c === '\\') {
            const n = s[i + 1];
            if (/[0-7]/.test(n)) { let o = n; let k = 2; while (k < 4 && /[0-7]/.test(s[i + k])) o += s[i + k++]; bytes.push(parseInt(o, 8) & 255); i += k; continue; }
            const map = { n: 10, r: 13, t: 9, b: 8, f: 12 };
            if (n in map) bytes.push(map[n]); else if (n === '\n' || n === '\r') { if (n === '\r' && s[i + 2] === '\n') i++; } else bytes.push(n.charCodeAt(0));
            i += 2; continue;
          }
          if (c === '(') d++;
          else if (c === ')') { d--; if (!d) { i++; break; } }
          bytes.push(s.charCodeAt(i) & 255); i++;
        }
        re.lastIndex = i;
        toks.push({ t: 's', v: bytes });
      } else if (t[0] === '<' && t[1] !== '<') {
        const h = t.slice(1, -1).replace(/\s+/g, '');
        const bytes = []; for (let i = 0; i < h.length; i += 2) bytes.push(parseInt(h.slice(i, i + 2).padEnd(2, '0'), 16));
        toks.push({ t: 's', v: bytes, hex: true });
      } else if (t === '[') toks.push({ t: '[' });
      else if (t === ']') toks.push({ t: ']' });
      else if (t[0] === '/') toks.push({ t: 'n', v: t.slice(1) });
      else if (/^[-+]?[\d.]+$/.test(t)) toks.push({ t: 'd', v: parseFloat(t) });
      else toks.push({ t: 'o', v: t });
    }
    return toks;
  }

  function pageText(content, fontMap, cmaps) {
    const toks = tokenize(content);
    let out = '', stack = [], font = null, lastY = null, arr = null;
    const show = (bytes) => {
      const cm = font && cmaps.get(font);
      if (cm && cm.map.size) {
        const w = cm.codeBytes;
        for (let i = 0; i + w <= bytes.length; i += w) { let c = 0; for (let k = 0; k < w; k++) c = c * 256 + bytes[i + k]; out += cm.map.has(c) ? cm.map.get(c) : ''; }
      } else for (const b of bytes) out += b === 0 ? '' : String.fromCharCode(b);
    };
    for (const tk of toks) {
      if (tk.t === '[') { arr = []; continue; }
      if (tk.t === ']') { stack.push({ t: 'a', v: arr || [] }); arr = null; continue; }
      if (arr) { arr.push(tk); continue; }
      if (tk.t !== 'o') { stack.push(tk); continue; }
      const op = tk.v, a = stack;
      if (op === 'Tf') { const n = a[a.length - 2]; font = n && n.t === 'n' ? fontMap.get(n.v) || null : null; }
      else if (op === 'Tj') { const s = a[a.length - 1]; if (s && s.t === 's') show(s.v); }
      else if (op === "'" || op === '"') { out += '\n'; const s = a[a.length - 1]; if (s && s.t === 's') show(s.v); }
      else if (op === 'TJ') { const ar = a[a.length - 1]; if (ar && ar.t === 'a') for (const e of ar.v) { if (e.t === 's') show(e.v); else if (e.t === 'd' && e.v < -250 && !/\s$/.test(out)) out += ' '; } }
      else if (op === 'Td' || op === 'TD') { const y = a[a.length - 1]; if (y && y.t === 'd' && Math.abs(y.v) > 0.5) out += '\n'; else if (!/\s$/.test(out)) out += ' '; }
      else if (op === 'T*') out += '\n';
      else if (op === 'Tm') { const y = a[a.length - 1]; if (y && y.t === 'd') { if (lastY !== null && Math.abs(y.v - lastY) > 1) out += '\n'; else if (lastY !== null && !/\s$/.test(out)) out += ' '; lastY = y.v; } }
      else if (op === 'ET') { if (!/\n$/.test(out)) out += '\n'; }
      stack = [];
    }
    return out;
  }

  async function pdfText(u8, fx) {
    const s = latin1(u8);
    if (!s.startsWith('%PDF')) throw new ExtractError('corrupt', 'This file does not look like a valid PDF.');
    const objs = new Map(); // num -> {dict, stream:Uint8Array|null}
    const re = /(\d+)\s+(\d+)\s+obj\b/g;
    let m, encrypted = /\/Encrypt\s+\d+\s+\d+\s+R|\/Encrypt\s*<</.test(s);
    const starts = [];
    while ((m = re.exec(s))) starts.push({ num: +m[1], at: re.lastIndex });
    for (let k = 0; k < starts.length; k++) {
      const end = s.indexOf('endobj', starts[k].at);
      const body = s.slice(starts[k].at, end < 0 ? s.length : end);
      const si = body.search(/stream\r?\n/);
      if (si < 0) { objs.set(starts[k].num, { dict: body, stream: null }); continue; }
      const dict = body.slice(0, si);
      let ds = si + body.slice(si).match(/stream\r?\n/)[0].length, de = body.lastIndexOf('endstream');
      if (de < 0) de = body.length;
      if (body[de - 1] === '\n') de--;
      if (body[de - 1] === '\r') de--;
      objs.set(starts[k].num, { dict, raw: body.slice(ds, de) });
    }
    const decoded = new Map();
    const getStream = async (num) => {
      if (decoded.has(num)) return decoded.get(num);
      const o = objs.get(num);
      let out = null;
      if (o && o.raw != null) {
        try {
          out = toBytes(o.raw);
          if (/\/Filter\s*(\[\s*)?\/FlateDecode/.test(o.dict)) out = await fx.inflate(out);
          else if (/\/Filter/.test(o.dict) && !/\/FlateDecode/.test(o.dict)) out = null; // other filters (images, LZW...) unsupported
        } catch { out = null; }
      }
      decoded.set(num, out);
      return out;
    };
    // object streams (PDF 1.5+): expand contained objects' dictionaries
    for (const [num, o] of [...objs]) {
      if (!/\/Type\s*\/ObjStm/.test(o.dict || '')) continue;
      const data = await getStream(num);
      if (!data) continue;
      const txt = latin1(data), n = +(dictVal(o.dict, '/N') || 0), first = +(dictVal(o.dict, '/First') || 0);
      const pairs = txt.slice(0, first).trim().split(/\s+/).map(Number);
      for (let i = 0; i < n; i++) {
        const on = pairs[i * 2], off = pairs[i * 2 + 1], nx = pairs[i * 2 + 3];
        objs.set(on, { dict: txt.slice(first + off, nx === undefined ? txt.length : first + nx), raw: null });
      }
    }
    if (encrypted && ![...objs.values()].some((o) => /\/Type\s*\/Page\b/.test(o.dict) && o.raw !== undefined)) throw new ExtractError('encrypted', 'This PDF is password-protected/encrypted and cannot be read.');
    if (/\/Encrypt\b/.test(s)) throw new ExtractError('encrypted', 'This PDF is password-protected/encrypted and cannot be read.');

    const cmaps = new Map();
    for (const [num, o] of objs) {
      const tu = dictVal(o.dict || '', '/ToUnicode');
      if (!tu || cmaps.has(num)) continue;
      const sn = refNum(tu), st = sn && (await getStream(sn));
      if (st) cmaps.set(num, parseCMap(latin1(st)));
    }
    const resolveDict = (v) => (v && v.trim().startsWith('<<') ? v : refNum(v) && objs.get(refNum(v)) ? objs.get(refNum(v)).dict : '');
    const inherited = (dict, key) => { let d = dict, g = 0; while (d && g++ < 20) { const v = dictVal(d, key); if (v) return v; const p = refNum(dictVal(d, '/Parent')); d = p && objs.get(p) ? objs.get(p).dict : null; } return null; };

    const pages = [];
    const walk = (num, depth = 0) => {
      const o = objs.get(num);
      if (!o || depth > 30) return;
      if (/\/Type\s*\/Page(?![s\w])/.test(o.dict)) pages.push(num);
      else { const kids = dictVal(o.dict, '/Kids'); if (kids) refsIn(kids).forEach((k) => walk(k, depth + 1)); }
    };
    for (const [num, o] of objs) if (/\/Type\s*\/Catalog/.test(o.dict || '')) { const p = refNum(dictVal(o.dict, '/Pages')); if (p) walk(p); break; }
    if (!pages.length) for (const [num, o] of objs) if (/\/Type\s*\/Page(?![s\w])/.test(o.dict || '')) pages.push(num);

    let text = '', count = 0;
    for (const pn of pages) {
      const pd = objs.get(pn).dict;
      const fonts = new Map();
      const fontDict = (() => { const r = resolveDict(inherited(pd, '/Resources')); const f = r && dictVal(r, '/Font'); return f ? resolveDict(f) : ''; })();
      for (const fm of fontDict.matchAll(/\/([^\s/<>\[\]()]+)\s+(\d+)\s+\d+\s+R/g)) fonts.set(fm[1], +fm[2]);
      const contents = dictVal(pd, '/Contents');
      let content = '';
      for (const cn of refsIn(contents)) { const st = await getStream(cn); if (st) content += latin1(st) + '\n'; }
      const t = pageText(content, fonts, cmaps).replace(/[ \t]+\n/g, '\n').trim();
      if (t) { text += (text ? '\n\n' : '') + t; }
      count++;
    }
    return { text, pages: count };
  }

  function cleanText(t) {
    return String(t).replace(/\u0000/g, '').replace(/\r\n?/g, '\n').replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  const readableRatio = (t) => { const sample = t.slice(0, 4000); if (!sample) return 0; const good = (sample.match(/[\p{L}\p{N}\s.,;:'"()\-!?%/&@+*=#’“”]/gu) || []).length; return good / sample.length; };

  /**
   * bytes: Uint8Array. fx: { inflate(u8)->Promise<u8> (zlib), inflateRaw(u8)->Promise<u8> }
   * Resolves { text, kind, pages, warnings[], words, chars }
   */
  async function extractFile(bytes, name, fx, opts = {}) {
    const ext = validateUpload(name, bytes.length, opts.mime, opts.maxBytes);
    const warnings = [];
    let text = '', pages = null;
    if (ext === 'txt' || ext === 'md') {
      if (bytes.subarray(0, 4096).includes(0)) throw new ExtractError('corrupt', 'This file contains binary data and is not a plain-text file.');
      text = utf8(bytes);
    } else if (ext === 'docx') {
      if (!(bytes[0] === 0x50 && bytes[1] === 0x4b)) throw new ExtractError('corrupt', 'This file is not a valid DOCX (zip) document.');
      ({ text, pages } = await docxText(bytes, fx));
    } else {
      if (latin1(bytes.subarray(0, 8)).indexOf('%PDF') < 0) throw new ExtractError('corrupt', 'This file is not a valid PDF.');
      ({ text, pages } = await pdfText(bytes, fx));
    }
    text = cleanText(text);
    if (!text) throw new ExtractError(ext === 'pdf' ? 'scanned' : 'no_text', ext === 'pdf'
      ? 'No selectable text found. This looks like a scanned/image-only PDF, and OCR is not configured, so it cannot be summarised. Paste the text manually or upload a text-based file.'
      : 'No readable text was found in this file.');
    if (ext === 'pdf' && readableRatio(text) < 0.7) throw new ExtractError('no_text', 'Text could not be decoded reliably from this PDF (unusual font encoding). Paste the text manually or export the document as DOCX/TXT.');
    if (text.length < 20) warnings.push('Very little text was extracted — results may be thin.');
    const words = (text.match(/\S+/g) || []).length;
    return { text, kind: ext, pages, warnings, words, chars: text.length };
  }

  return { ExtractError, validateUpload, extractFile, extOf, EXTS };
});
