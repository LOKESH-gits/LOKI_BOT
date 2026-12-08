'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('../public/js/extract-core.js');
const { makeDocx, makePdf, fx } = require('./helpers');
const u8 = (b) => new Uint8Array(b);

test('TXT extraction and binary rejection', async () => {
  const r = await X.extractFile(u8(Buffer.from('Hello world.\n\n\n\nSecond   paragraph here.')), 'a.txt', fx);
  assert.equal(r.text, 'Hello world.\n\nSecond paragraph here.');
  assert.equal(r.words, 5);
  await assert.rejects(X.extractFile(u8(Buffer.from([1, 2, 0, 0, 5])), 'b.txt', fx), { code: 'corrupt' });
});
test('validation: extension, MIME mismatch, size, empty', async () => {
  await assert.rejects(X.extractFile(u8(Buffer.from('x')), 'evil.exe', fx), { code: 'unsupported' });
  await assert.rejects(X.extractFile(u8(Buffer.from('x')), 'a.txt', fx, { mime: 'image/png' }), { code: 'unsupported' });
  await assert.rejects(X.extractFile(u8(Buffer.alloc(0)), 'a.txt', fx), { code: 'empty' });
  await assert.rejects(X.extractFile(u8(Buffer.alloc(50)), 'a.txt', fx, { maxBytes: 10 }), { code: 'too_large' });
  assert.doesNotThrow(() => X.validateUpload('a.PDF', 10, 'application/pdf', 100));
});
test('DOCX extraction (deflate zip), entities, paragraphs', async () => {
  const r = await X.extractFile(u8(makeDocx(['First paragraph & more.', 'Second <b> paragraph.'])), 'd.docx', fx);
  assert.equal(r.text, 'First paragraph & more.\nSecond <b> paragraph.');
  await assert.rejects(X.extractFile(u8(Buffer.from('not a zip at all, definitely')), 'd.docx', fx), { code: 'corrupt' });
  await assert.rejects(X.extractFile(u8(Buffer.concat([Buffer.from('PK'), Buffer.alloc(40)])), 'd.docx', fx), { code: 'corrupt' });
});
test('PDF: plain text layer, compressed streams and Identity-H fonts with ToUnicode', async () => {
  const lines = ['Photosynthesis converts light energy into chemical energy.', 'Chlorophyll absorbs mostly red and blue light (not green).'];
  for (const mode of ['plain', 'flate', 'cid']) {
    const r = await X.extractFile(u8(makePdf(lines, mode)), 'p.pdf', fx);
    assert.equal(r.pages, 1, mode);
    assert.ok(r.text.includes('Photosynthesis converts light energy into chemical energy.'), mode + ': ' + r.text);
    assert.ok(r.text.includes('(not green)'), mode);
  }
});
test('PDF: no text layer is reported as scanned, never silently empty; invalid PDF rejected', async () => {
  const scanned = makePdf([''], 'plain');
  await assert.rejects(X.extractFile(u8(scanned), 's.pdf', fx), { code: 'scanned' });
  await assert.rejects(X.extractFile(u8(Buffer.from('%PDF-1.4 garbage')), 'g.pdf', fx), (e) => e.code === 'scanned' || e.code === 'corrupt');
  await assert.rejects(X.extractFile(u8(Buffer.from('hello not a pdf')), 'h.pdf', fx), { code: 'corrupt' });
});
test('encrypted PDF is rejected with a clear message', async () => {
  const enc = Buffer.concat([makePdf(['secret text here for you'], 'plain').subarray(0, -20), Buffer.from('/Encrypt 9 0 R\n%%EOF')]);
  await assert.rejects(X.extractFile(u8(enc), 'e.pdf', fx), { code: 'encrypted' });
});
