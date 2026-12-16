'use strict';
// The print formatting options of 1.6: each is a choice, and left alone a book is set as it was before.
const assert = require('node:assert/strict');
const test = require('node:test');
const { freeName } = require('../src/main/press/free-name');
const { previewerNotes, withFrontMatter } = require('../src/main/press/pipeline');
const { themeFromSettings, validateSettings, withDefaultSettings } = require('../src/main/press/settings');

const text = (words) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: words }] }] });
const book = { schema: 1, id: 'made-up', title: 'Made Up', language: 'en', sections: [
  { type: 'chapter', id: 'one', title: 'One', document: text('The first words.') },
  { type: 'chapter', id: 'two', title: 'Two', document: text('The last words.') },
  { type: 'matter', id: 'thanks', kind: 'acknowledgements', placement: 'back', title: 'Thanks', document: text('Thanks to the kettle.') },
] };

test('a closing line goes under the last paragraph of the last chapter, not after the back matter, and none is added unasked', () => {
  const find = (made, id) => made.sections.find((s) => s.id === id).document.content;
  assert.equal(find(withFrontMatter(book, withDefaultSettings({}), {}), 'two').length, 1);
  const made = withFrontMatter(book, withDefaultSettings({ closing_line: '  To Be   Continued... ' }), {});
  assert.deepEqual(find(made, 'two').at(-1).attrs, { role: 'Closing' });
  assert.match(find(made, 'two').at(-1).content[0].text, /^To Be Continued/);
  assert.equal(find(made, 'one').length, 1);
  assert.equal(find(made, 'thanks').length, 1);
  assert.equal(book.sections[1].document.content.length, 1, 'the book itself is not changed');
});

test('letters, logs and signs are italic as before unless the author says upright', () => {
  assert.equal(themeFromSettings(withDefaultSettings({}), {}).document.italic, true);
  assert.equal(themeFromSettings(withDefaultSettings({ documents_italic: false }), {}).document.italic, false);
});

test('a smallest text size is kept to', () => {
  const paths = (s) => validateSettings(withDefaultSettings(s)).map((p) => p.path);
  assert.deepEqual(paths({ body_pt: 11 }), []);
  assert.deepEqual(paths({ body_pt: 11, body_floor_pt: 13 }), ['body_pt']);
  assert.deepEqual(paths({ body_pt: 13, body_floor_pt: 13 }), []);
  assert.deepEqual(paths({ body_floor_pt: 3 }), ['body_floor_pt']);
});

test('the note about the previewer is given only to a book with a frame', () => {
  assert.deepEqual(previewerNotes({ frame: { style: 'none' } }, { bleed: true }), []);
  const [note] = previewerNotes({ frame: { style: 'rule' } }, { bleed: true });
  assert.deepEqual([note.id, note.ok, note.advice], ['previewer-frame', true, true]);
  assert.match(note.summary, /outside the margins/);
});

test('a file that is already there is not offered again: the next save is v2, then v3', () => {
  const there = new Set(['/books/Kettles - interior.pdf', '/books/Kettles - interior v2.pdf']);
  assert.equal(freeName('/books/Kettles - interior.pdf', (f) => there.has(f)), '/books/Kettles - interior v3.pdf');
  assert.equal(freeName('/books/Kettles.epub', (f) => there.has(f)), '/books/Kettles.epub');
});

test('the ebook keeps to both: letters upright when asked, and the closing line centred', () => {
  const { unzipSync, strFromU8 } = require('fflate');
  const { buildEpub } = require('../src/main/epub/write');
  const set = withFrontMatter(book, withDefaultSettings({ closing_line: 'To Be Continued...' }), {});
  const files = (options) => unzipSync(buildEpub({ book: set, ...options }));
  assert.match(strFromU8(files({})['OEBPS/book.css']), /blockquote\.document \{ font-style: italic/);
  assert.doesNotMatch(strFromU8(files({ documentsItalic: false })['OEBPS/book.css']), /blockquote\.document/);
  const pages = Object.entries(files({})).filter(([name]) => name.endsWith('.xhtml')).map(([, data]) => strFromU8(data)).join('');
  assert.match(pages, /<p class="role-closing">To Be Continued\.\.\.<\/p>/);
});
