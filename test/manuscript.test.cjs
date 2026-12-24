'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { narrationFiles, writeManuscript } = require('../src/main/export/manuscript');
const { fromText } = require('../src/shared/page-text');
const { readMarkdown } = require('../src/main/import/markdown');
const { openZip } = require('../src/main/import/zip');

const section = (type, id, title, text, more = {}) => ({ type, id, title, document: fromText(text), ...more });
const book = {
  id: 'b', title: 'The Lantern', language: 'en', sections: [
    section('matter', 'c', '', 'All rights reserved.', { kind: 'copyright' }),
    section('chapter', 'one', 'One', 'A *quiet* night & a <b>.\n\n* * *\n\n<div align="right">\n\nSigned.\n\n</div>\n\n> A letter.\n\n## Later\n\nAfter.'),
    section('art', 'p', 'Map', ''),
    section('chapter', 'two', 'Two', '**Loud.**'),
  ],
};
const make = (format) => writeManuscript(format, { book, details: { title: 'The Lantern', author: 'A. Writer' }, sceneBreak: '* * *' });
const text = (format) => make(format).bytes.toString('utf8');

test('Markdown comes back in as the same words, marks and sides', () => {
  const read = readMarkdown(text('md'));
  const chapter = read.pieces.find((p) => p.title === 'One');
  assert.deepEqual(chapter.blocks.map((b) => b.type), ['paragraph', 'horizontalRule', 'paragraph', 'document']);
  assert.ok(read.pieces.some((p) => p.title === 'Later' && p.level === 3), 'the heading inside the chapter is a level below it');
  assert.equal(chapter.blocks[0].content[1].marks[0].type, 'italic');
  assert.equal(chapter.blocks[2].attrs.textAlign, 'right');
  assert.equal(make('md').left, 1);
});

test('plain text keeps the words and drops the marks', () => {
  assert.match(text('txt'), /One\n\nA quiet night & a <b>\.\n\n\* \* \*\n\nSigned\./);
  assert.doesNotMatch(text('txt'), /\*\*|<div/);
});

test('the narration is a file a chapter, with credits, a list with word counts, and nothing nobody reads aloud', () => {
  const files = narrationFiles({ book, details: { title: 'The Lantern', author: 'A. Writer' } });
  assert.deepEqual(files.map((f) => f.name), ['00 Opening credits.txt', '01 One.txt', '02 Two.txt', '03 Closing credits.txt', 'Chapter list.txt']);
  assert.equal(files[0].text, 'The Lantern. Written by A. Writer. Narrated by [narrator].\n');
  assert.match(files[1].text, /\[pause\]/);
  assert.doesNotMatch(files.map((f) => f.text).join(), /rights reserved/);
  assert.match(files[4].text, /^00 Opening credits: 9 words\n/);
  assert.match(files[4].text, /02 Two: 2 words\n/);
});

test('the web page is one file, with what looks like a tag kept as words', () => {
  const page = text('html');
  assert.match(page, /<h2>One<\/h2>/);
  assert.match(page, /<em>quiet<\/em> night &amp; a &lt;b&gt;/);
  assert.match(page, /<p class="align-right">Signed\.<\/p>/);
});

test('the Word file holds the headings, the marks and the sides', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'press-docx-')), 'book.docx');
  fs.writeFileSync(file, make('docx').bytes);
  const body = String(openZip(file, 'Word file')(['word/document.xml']).get('word/document.xml'));
  assert.match(body, /<w:pStyle w:val="Heading2"\/><w:pageBreakBefore\/>.*?Two/);
  assert.match(body, /<w:i\/><\/w:rPr><w:t xml:space="preserve">quiet/);
  assert.match(body, /<w:jc w:val="right"\/><\/w:pPr><w:r><w:t xml:space="preserve">Signed\./);
});

test('a kind of file Press does not write is refused', () => {
  assert.throws(() => make('exe'), /does not write/);
});

test('the audiobook cover is square, with the title and author on it', () => {
  const { generateSquareTypst } = require('../src/main/typeset/cover-source');
  const { DEFAULT_COVER } = require('../src/main/press/cover');
  const { source } = generateSquareTypst({ details: { title: 'The Lantern', author: 'A. Writer' }, design: DEFAULT_COVER.design, fonts: { title: 'A', body: 'B' }, art: 'art.jpg', scale: 2 });
  assert.match(source, /width: 10in, height: 10in/);
  assert.match(source, /image\("art\.jpg"/);
  assert.match(source, /size: 88pt, fill: rgb\("#000000"\)\)\[#"The Lantern"\]/);
  assert.match(source, /"A\. Writer"/);
});
