'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { fromText, toText } = require('../src/shared/page-text');
const { alignText } = require('../src/main/core/align/align');

test('a paragraph set to a side is read, and written back the same', () => {
  const written = 'Plain.\n\n<div align="right">\n\nOne.\n\n{.Closing} Two.\n\n</div>\n\n<div align="center">\n\n> A letter.\n\n</div>\n\nAfter.';
  const read = fromText(written);
  assert.deepEqual(read.content.map((b) => b.attrs?.textAlign ?? b.content[0].attrs?.textAlign ?? null), [null, 'right', 'right', 'center', null]);
  assert.equal(toText(read), written);
});

test('a passage in two settings keeps both', () => {
  const written = '> <div align="center">\n>\n> To you.\n>\n> </div>\n>\n> The rest.';
  const read = fromText(written);
  assert.equal(read.content[0].content[0].attrs.textAlign, 'center');
  assert.equal(toText(read), written);
});

test('words that look like a wrapper stay words', () => {
  const read = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '<div align="center">' }] }] };
  assert.deepEqual(fromText(toText(read)), read);
});

test('what the buttons write is what the page reads', () => {
  const text = 'First.\n\nSecond.';
  const edit = alignText(text, 9, 9, 'right');
  const after = text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
  assert.deepEqual(fromText(after).content.map((p) => p.attrs?.textAlign ?? null), [null, 'right']);
});

test('a Markdown file’s alignment comes in with it', () => {
  const { readMarkdown } = require('../src/main/import/markdown');
  const read = readMarkdown('## One\n\nPlain.\n\n<div align="right">\n\nSigned, A.\n\n</div>\n\nAfter.\n');
  const blocks = read.pieces.flatMap((p) => p.blocks);
  assert.deepEqual(blocks.map((b) => b.attrs?.textAlign ?? null), [null, 'right', null]);
  assert.ok(!read.warnings.includes('Web page tags were left out.'));
});
