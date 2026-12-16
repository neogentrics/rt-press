'use strict';
// The ebook: an EPUB 3 file KDP takes for Kindle.
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { unzipSync, strFromU8 } = require('fflate');
const { buildEpub } = require('../src/main/epub/write');
const { readEpub } = require('../src/main/import/epub');

const text = (t, ...marks) => ({ type: 'text', text: t, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
const p = (...content) => ({ type: 'paragraph', content });
const doc = (...content) => ({ type: 'doc', content });
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const book = {
  format: 1, id: 'made-up', title: 'The Lantern', language: 'en',
  sections: [
    { type: 'matter', id: 't', kind: 'title-page', placement: 'front', title: '', document: doc({ type: 'paragraph', attrs: { role: 'Title' }, content: [text('The Lantern')] }) },
    { type: 'matter', id: 'c', kind: 'contents', placement: 'front', title: 'Contents', document: doc() },
    { type: 'part', id: 'p1', title: 'Part One' },
    { type: 'chapter', id: 'c1', title: 'Salt & Smoke', subtitle: 'Morning', document: doc(p(text('It was '), text('very', 'italic'), text(' <quiet>.')), { type: 'horizontalRule' }, { type: 'document', content: [p(text('A letter.', 'bold'))] }) },
    { type: 'art', id: 'a1', title: 'A map', image: { name: 'map.png', type: 'image/png', width: 1, height: 1 }, fit: 'margins', side: 'next' },
    { type: 'matter', id: 'b', kind: 'also-by', placement: 'back', title: 'Also by', document: doc(p(text('Another book'))) },
  ],
};
const make = (over = {}) => buildEpub({ book, details: { title: 'The Lantern', author: 'A. Writer' }, images: { a1: { type: 'image/png', data: png } }, cover: { type: 'image/png', data: png }, sceneBreak: '❦', now: new Date('2026-01-02T03:04:05Z'), ...over });
const entries = (bytes) => Object.fromEntries(Object.entries(unzipSync(new Uint8Array(bytes))).map(([name, data]) => [name, strFromU8(data)]));

test('the mimetype is first and uncompressed, as a reader expects', () => {
  const bytes = make();
  assert.equal(bytes.subarray(30, 38).toString(), 'mimetype');
  assert.equal(bytes.subarray(38, 58).toString(), 'application/epub+zip');
});

test('text, marks, scene breaks and in-story documents are carried, and markup in the text stays text', () => {
  const chapter = entries(make())['OEBPS/s004.xhtml'];
  assert.match(chapter, /<h2>Salt &amp; Smoke<\/h2>/);
  assert.match(chapter, /It was <em>very<\/em> &lt;quiet&gt;\./);
  assert.match(chapter, /<p class="scene">❦<\/p>/);
  assert.match(chapter, /<blockquote class="document">\n<p><strong>A letter\.<\/strong><\/p>/);
});

test('the contents list is linked, stands where the contents page stands, and puts chapters under their part', () => {
  const files = entries(make());
  const nav = files['OEBPS/nav.xhtml'];
  assert.match(nav, /Part One<\/a>\n<ol>\n<li><a href="s004.xhtml">Salt &amp; Smoke/);
  assert.match(nav, /Also by/);
  assert.doesNotMatch(nav, /A map/);
  assert.match(files['OEBPS/content.opf'], /idref="s1"\/>\n<itemref idref="nav"\/>\n<itemref idref="s3"/);
});

test('the cover and the picture pages go in as pictures', () => {
  const files = entries(make());
  assert.match(files['OEBPS/content.opf'], /properties="cover-image"/);
  assert.ok(files['OEBPS/images/cover.png']);
  assert.match(files['OEBPS/s005.xhtml'], /<img src="images\/art-5.png" alt="A map"\/>/);
  assert.doesNotMatch(entries(make({ cover: null }))['OEBPS/content.opf'], /cover/);
});

test('a picture page whose picture is missing is said, not left out', () => {
  assert.throws(() => make({ images: {} }), /picture for “A map” is missing/);
});

test('the same book saved twice is the same file', () => {
  assert.deepEqual(make(), make());
});

test('Press reads its own ebook back', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'press-ebook-')), 'book.epub');
  fs.writeFileSync(file, make());
  const read = JSON.stringify(readEpub(file));
  assert.match(read, /Salt & Smoke/);
  assert.match(read, /very/);
});

test('epubcheck passes it, where epubcheck is at hand', { skip: !process.env.EPUBCHECK_JAR }, () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'press-ebook-')), 'book.epub');
  fs.writeFileSync(file, make());
  execFileSync('java', ['-jar', process.env.EPUBCHECK_JAR, file], { stdio: 'pipe' });
});

test('the session saves the ebook of the book it holds, with its picture pages', () => {
  const { Session } = require('../src/main/press/session');
  const kept = new Map(Object.entries({ book, details: { title: 'The Lantern', author: 'A. Writer' }, 'image:a1': { type: 'image/png', data: png } }));
  const store = { get: (key, otherwise = null) => kept.get(key) ?? otherwise, set: (key, value) => kept.set(key, value), close() {} };
  const session = new Session({ store, workDir: os.tmpdir(), fontFolder: os.tmpdir() });
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'press-ebook-')), 'book.epub');
  const saved = session.exportEbookTo(file);
  assert.equal(saved.error, undefined);
  assert.ok(Object.keys(entries(fs.readFileSync(file))).some((name) => /images\/art-/.test(name)));
});
