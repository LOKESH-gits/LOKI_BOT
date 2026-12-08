'use strict';
const http = require('http');
const zlib = require('zlib');
const { createApp } = require('../server');

async function startApp(overrides = {}) {
  const app = createApp({ dbPath: ':memory:', log: false, port: 0, ...overrides });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const jar = {};
  const call = async (method, path, body, headers = {}) => {
    const h = { ...headers };
    if (body !== undefined && !Buffer.isBuffer(body) && !h['content-type']) h['content-type'] = 'application/json';
    if (jar.c) h.cookie = jar.c;
    const res = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : Buffer.isBuffer(body) ? body : typeof body === 'string' ? body : JSON.stringify(body) });
    const sc = res.headers.get('set-cookie');
    if (sc) jar.c = sc.split(';')[0].includes('=;') || /Max-Age=0/.test(sc) ? '' : sc.split(';')[0];
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch { /* sse or html */ }
    return { status: res.status, json, text, headers: res.headers };
  };
  return { ...app, base, call, close: () => new Promise((r) => { app.server.closeAllConnections && app.server.closeAllConnections(); app.server.close(r); }) };
}

/** Fake OpenAI-compatible upstream. handler(req, bodyObj, res) can customise. */
async function startFakeUpstream(handler) {
  const hits = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      let b = {}; try { b = JSON.parse(Buffer.concat(chunks).toString()); } catch { /* */ }
      hits.push({ url: req.url, headers: req.headers, body: b });
      handler(req, b, res, hits.length);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: 'http://127.0.0.1:' + server.address().port, hits, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) };
}
const completion = (text) => JSON.stringify({ choices: [{ message: { content: text } }] });

/* ---- test file builders ---- */
function crc32(buf) { let c, crc = ~0; for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; crc = (crc >>> 8) ^ c; } return ~crc >>> 0; }
function makeDocx(paragraphs) {
  const xml = '<?xml version="1.0"?><w:document xmlns:w="x"><w:body>' + paragraphs.map((p) => `<w:p><w:r><w:t xml:space="preserve">${p.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</w:t></w:r></w:p>`).join('') + '</w:body></w:document>';
  const data = Buffer.from(xml), comp = zlib.deflateRawSync(data), name = Buffer.from('word/document.xml');
  const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(crc32(data), 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26);
  const local = Buffer.concat([lh, name, comp]);
  const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(crc32(data), 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(0, 42);
  const central = Buffer.concat([ch, name]);
  const eo = Buffer.alloc(22); eo.writeUInt32LE(0x06054b50, 0); eo.writeUInt16LE(1, 8); eo.writeUInt16LE(1, 10); eo.writeUInt32LE(central.length, 12); eo.writeUInt32LE(local.length, 16);
  return Buffer.concat([local, central, eo]);
}
/** Minimal text PDF. mode: 'plain' (literal strings), 'flate' (compressed), 'cid' (Type0 font with ToUnicode, hex glyph ids) */
function makePdf(lines, mode = 'plain') {
  const objs = [];
  const add = (s) => { objs.push(s); return objs.length; };
  let content;
  if (mode === 'cid') {
    const map = {}; let next = 1; const ids = (t) => [...t].map((ch) => { if (!(ch in map)) map[ch] = next++; return map[ch].toString(16).padStart(4, '0'); }).join('');
    content = 'BT /F1 12 Tf 72 720 Td 14 TL\n' + lines.map((l) => `<${ids(l)}> Tj T*`).join('\n') + '\nET';
    const bf = Object.entries(map).map(([ch, id]) => `<${id.toString(16).padStart(4, '0')}> <${ch.codePointAt(0).toString(16).padStart(4, '0')}>`).join('\n');
    var cmap = `/CIDInit /ProcSet findresource begin 12 dict begin begincmap\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${Object.keys(map).length} beginbfchar\n${bf}\nendbfchar\nendcmap end end`;
  } else {
    content = 'BT /F1 12 Tf 72 720 Td 14 TL\n' + lines.map((l) => `(${l.replace(/[()\\]/g, '\\$&')}) Tj T*`).join('\n') + '\nET';
  }
  const stream = (dict, data, flate) => { const d = flate ? zlib.deflateSync(Buffer.from(data, 'latin1')) : Buffer.from(data, 'latin1'); return Buffer.concat([Buffer.from(`<< ${dict}${flate ? ' /Filter /FlateDecode' : ''} /Length ${d.length} >>\nstream\n`), d, Buffer.from('\nendstream')]); };
  const parts = [];
  parts.push(Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'));
  parts.push(Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
  parts.push(Buffer.from('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>'));
  parts.push(stream('', content, mode !== 'plain'));
  if (mode === 'cid') {
    parts.push(Buffer.from('<< /Type /Font /Subtype /Type0 /BaseFont /Test /Encoding /Identity-H /DescendantFonts [6 0 R] /ToUnicode 7 0 R >>'));
    parts.push(Buffer.from('<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Test >>'));
    parts.push(stream('', cmap, true));
  } else parts.push(Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'));
  let out = Buffer.from('%PDF-1.4\n');
  parts.forEach((p, i) => { out = Buffer.concat([out, Buffer.from(`${i + 1} 0 obj\n`), p, Buffer.from('\nendobj\n')]); });
  return Buffer.concat([out, Buffer.from('trailer\n<< /Root 1 0 R >>\n%%EOF')]);
}
const fx = { inflate: async (u8) => new Uint8Array(zlib.inflateSync(u8)), inflateRaw: async (u8) => new Uint8Array(zlib.inflateRawSync(u8)) };

module.exports = { startApp, startFakeUpstream, completion, makeDocx, makePdf, fx };
