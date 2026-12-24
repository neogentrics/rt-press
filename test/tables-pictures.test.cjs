'use strict';
// Tables and pictures from RT Story Tracker: read, set, and written back out.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { strToU8, zipSync } = require('fflate');
const { readRtBook } = require('../src/main/import/rtbook');
const { flattenPng } = require('../src/main/artwork/flatten-png');
const { imageInfo } = require('../src/main/artwork/image-size');
const { validateBook } = require('../src/shared/book-model');
const { toText } = require('../src/shared/page-text');
const { writeManuscript } = require('../src/main/export/manuscript');
const { buildEpub } = require('../src/main/epub/write');
const { openZip } = require('../src/main/import/zip');
const { Session } = require('../src/main/press/session');
const { openStore } = require('../src/main/press/store');

// A small RGBA PNG: every pixel black and wholly see-through.
function clear(width, height) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  head[9] = 6;
  const chunk = (type, data) => {
    const out = Buffer.alloc(data.length + 12);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 'latin1');
    data.copy(out, 8);
    return out;
  };
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.alloc(height * (width * 4 + 1)))), chunk('IEND', Buffer.alloc(0))]);
}

const text = (words) => ({ type: 'paragraph', content: [{ type: 'text', text: words }] });
const cell = (words, type = 'tableCell', attrs = {}) => ({ type, attrs, content: [text(words)] });
const table = { type: 'table', content: [
  { type: 'tableRow', content: [cell('Watch', 'tableHeader'), cell('Hours', 'tableHeader')] },
  { type: 'tableRow', content: [cell('Night', 'tableCell', { rowspan: 2 }), cell('Ten')] },
  { type: 'tableRow', content: [cell('Two')] },
] };

function book() {
  const json = { format: 1, id: 'b1', title: 'The Lantern', details: {}, sections: [{ type: 'chapter', id: 'c1', title: 'One', document: { type: 'doc', content: [
    text('Before.'), table,
    { type: 'picture', attrs: { file: 'picture-1.png', alt: 'The harbour' } },
    { type: 'picture', attrs: { file: '../secret.png' } },
    text('After.'),
  ] } }] };
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rtpress-tp-')), 'book.rtbook');
  fs.writeFileSync(file, zipSync({ 'book.json': strToU8(JSON.stringify(json)), 'picture-1.png': new Uint8Array(clear(4, 3)) }));
  return { ...readRtBook(file), file };
}

const made = () => {
  const read = book();
  const images = Object.fromEntries(Object.entries(read.pictures).map(([key, picture]) => [`pic-${key}`, picture]));
  return { read, images, book: { format: 1, id: 'b1', title: 'The Lantern', language: 'en', details: {}, sections: read.sections } };
};

test('a see-through PNG is laid on white', () => {
  const flat = flattenPng(clear(4, 3));
  assert.equal(imageInfo(flat).alpha, false);
  const data = flat.subarray(flat.indexOf('IDAT') + 4, flat.indexOf('IEND') - 8);
  assert.deepEqual([...zlib.inflateSync(data).subarray(0, 4)], [0, 255, 255, 255]);
});

test('tables and pictures come in from an .rtbook, and a picture that is not in the file is said', () => {
  const { read, book: whole } = made();
  const blocks = read.sections.at(-1).document.content;
  assert.deepEqual(blocks.map((b) => b.type), ['paragraph', 'table', 'picture', 'paragraph']);
  assert.equal(blocks[2].attrs.alt, 'The harbour');
  assert.equal(blocks[1].content[1].content[0].attrs.rowspan, 2);
  assert.equal(Object.keys(read.pictures).length, 1);
  assert.match(read.warnings.join(), /could not be read/);
  assert.deepEqual(validateBook(whole), []);
  assert.match(toText({ type: 'doc', content: blocks }), /\[Table 1: Watch, Hours\][\s\S]*\[Picture 2: The harbour\]/);
});

test('both are in the ebook and the exports', () => {
  const { book: whole, images } = made();
  const write = (format) => writeManuscript(format, { book: whole, images }).bytes;
  assert.match(String(write('md')), /\| Watch \| Hours \|\n\| --- \| --- \|\n\| Night \| Ten \|/);
  assert.match(String(write('txt')), /Night \| Ten[\s\S]*\[Picture: The harbour\]/);
  assert.match(String(write('html')), /<th><p>Watch<\/p><\/th>[\s\S]*<td rowspan="2">[\s\S]*<img src="data:image\/png;base64,/);
  const word = openZip(write('docx'), 'file')(['word/document.xml', 'word/media/1.png']);
  assert.equal(word.size, 2);
  assert.match(String(word.get('word/document.xml')), /<w:tbl>[\s\S]*<w:vMerge w:val="restart"\/>[\s\S]*<w:vMerge\/>[\s\S]*r:embed="rIdP1"/);
  const epub = openZip(Buffer.from(buildEpub({ book: whole, images })), 'file')(() => true);
  assert.ok([...epub.keys()].some((name) => /OEBPS\/images\/pic-.*\.png$/.test(name)));
});

test('the project keeps the pictures of the book it holds, and lets them go with it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rtpress-tps-'));
  const session = new Session({ store: openStore(path.join(dir, 'project')), workDir: path.join(dir, 'work'), fontFolder: path.join(dir, 'fonts') });
  const read = book();
  const [key] = Object.keys(read.pictures);
  const opened = session.openFile(read.file, { confirmed: true });
  assert.ok(!opened.error, opened.error);
  assert.deepEqual(Object.keys(session.images()), [`pic-${key}`]);
  const other = { format: 1, source: { type: 'files', key: 'docx:other' }, id: 'b2', title: 'Other', language: 'en', details: {}, sections: [{ type: 'chapter', id: 'c9', title: 'Other', document: { type: 'doc', content: [text('Words.')] } }] };
  session.takeBook({ book: other, details: { title: 'Other' }, confirmed: true });
  assert.deepEqual(session.images(), {});
  assert.ok(!session.store.get(`picture:${key}`));
});
