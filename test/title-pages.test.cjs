'use strict';
// The two title pages: a half title with no name on it, and the full page with the series lines, the author and the editor.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { strToU8, zipSync, unzipSync, strFromU8 } = require('fflate');
const { openBookFile } = require('../src/main/import/open');
const { withFrontMatter } = require('../src/main/press/pipeline');
const { Session } = require('../src/main/press/session');
const { openStore } = require('../src/main/press/store');
const { themeFromSettings, withDefaultSettings } = require('../src/main/press/settings');
const { generateTypst } = require('../src/main/typeset/typst-source');
const { buildEpub } = require('../src/main/epub/write');
const { textOfNode } = require('../src/shared/book-model');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rtpress-title-'));
const opened = [];
test.after(() => {
  for (const s of opened) s.close();
  fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5 });
});
function session() {
  const dir = fs.mkdtempSync(path.join(scratch, 's-'));
  const made = new Session({ store: openStore(path.join(dir, 'project')), workDir: path.join(dir, 'work'), fontFolder: scratch });
  opened.push(made);
  return made;
}
const para = (text) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
const book = { format: 1, id: 'b', title: 'Kettles', details: {}, language: 'en', cover: null, sections: [{ type: 'chapter', id: 'c1', title: 'One', document: para('Words.') }] };
const all = { title: 'Kettles', subtitle: 'A Winter Book', author: 'A. Pen Name', series: 'The Copper Years', book_number: '3', edition: '1st Edition', editor: 'E. Reader' };
const set = (details, settings = {}) => withFrontMatter(book, withDefaultSettings(settings), details);
const lines = (section) => section.document.content.map((b) => `${b.attrs.role}: ${textOfNode(b)}`);

test('the full title page: title, subtitle, series, number, edition, a rule, the author and the editor', () => {
  const [page] = set(all, { author_line: 'written-by' }).sections;
  assert.deepEqual(lines(page), ['Title: Kettles', 'Subtitle: A Winter Book', 'Series: The Copper Years', 'SeriesLine: Book 3', 'SeriesLine: 1st Edition', 'TitleRule: ', 'Author: Written by: A. Pen Name', 'Editor: Edited by E. Reader']);
});

test('a line that is empty is not there, and a book with no series is the title and the name', () => {
  assert.deepEqual(lines(set({ title: 'Kettles', author: 'A. Pen Name' }, { author_line: 'by' }).sections[0]), ['Title: Kettles', 'TitleFoot: ', 'Author: By A. Pen Name']);
  assert.deepEqual(lines(set({ ...all, subtitle: '', edition: '', editor: '' }).sections[0]), ['Title: Kettles', 'Series: The Copper Years', 'SeriesLine: Book 3', 'TitleRule: ', 'Author: A. Pen Name']);
});

test('a book from before these fields existed has the title page it had', () => {
  assert.deepEqual(lines(set({ title: 'Kettles', subtitle: 'A Winter Book', author: 'A. Pen Name' }).sections[0]), ['Title: Kettles', 'Subtitle: A Winter Book', 'Author: A. Pen Name']);
});

test('a number typed with words of its own is printed as typed', () => {
  assert.match(JSON.stringify(set({ ...all, book_number: 'Book Three' })), /"Book Three"/);
  assert.match(JSON.stringify(set(all, { language: 'de' })), /"Band 3"/);
});

test('the half title comes first, with the series lines and no name, and the edition only when asked', () => {
  const pages = set(all, { half_title: true, contents: true }).sections;
  assert.deepEqual(pages.map((s) => s.id), ['half-title', 'title-page', 'contents', 'c1']);
  assert.deepEqual(lines(pages[0]), ['Title: Kettles', 'Subtitle: A Winter Book', 'Series: The Copper Years', 'SeriesLine: Book 3']);
  assert.deepEqual(lines(set(all, { half_title: true, half_title_edition: true }).sections[0]).at(-1), 'SeriesLine: 1st Edition');
  assert.equal(set(all).sections.some((s) => s.id === 'half-title'), false);
});

test('the foot of the page is set at the foot, with a rule, and an ebook draws the rule', () => {
  const made = set(all, { author_line: 'by' });
  const { source } = generateTypst({ book: made, theme: themeFromSettings(withDefaultSettings()) });
  assert.match(source, /#v\(1fr\)\n#align\(center, line\(length: 30%/);
  const files = unzipSync(new Uint8Array(buildEpub({ book: made, details: all, images: {}, sceneBreak: '*', now: new Date('2026-01-02') })));
  assert.match(strFromU8(files[Object.keys(files).find((n) => n.endsWith('s001.xhtml'))]), /hr class="title-rule"/);
});

test('series, number and edition come in from an .rtbook, stay editable, and empty ones are not kept', () => {
  const file = path.join(scratch, 'kettles.rtbook');
  fs.writeFileSync(file, Buffer.from(zipSync({ 'book.json': strToU8(JSON.stringify({ id: 'k', title: 'Kettles', language: 'en', details: { seriesName: 'The Copper Years', seriesNumber: '3', edition: '1st Edition' }, sections: [{ type: 'chapter', id: 'c1', title: 'One', document: para('Words.') }] })) })));
  assert.deepEqual(openBookFile(file).details, { title: 'Kettles', subtitle: '', author: '', series: 'The Copper Years', book_number: '3', edition: '1st Edition' });
  const s = session();
  let state = s.openFile(file);
  assert.deepEqual([state.details.series, state.details.book_number, state.details.edition, state.settings.author_line], ['The Copper Years', '3', '1st Edition', 'by']);
  state = s.setDetails({ ...state.details, edition: '', editor: 'E. Reader' });
  assert.deepEqual(state.details, { title: 'Kettles', subtitle: '', author: '', series: 'The Copper Years', book_number: '3', editor: 'E. Reader' });
});
