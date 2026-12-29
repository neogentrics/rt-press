'use strict';
// A picture book and a short book from RT Story Tracker (.rtbook format 2), opened, built and exported. Everything is made up.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { zipSync, strToU8 } = require('fflate');
const { readRtBook } = require('../src/main/import/rtbook');
const { Session } = require('../src/main/press/session');
const { openStore } = require('../src/main/press/store');
const { findTypst } = require('../src/main/typesetter');
const { prepare, sources } = require('../src/main/typeset/bundled-fonts');
const { grey } = require('./helpers/png.cjs');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rtpress-picture-book-'));
test.after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5 }));
const skip = (!sources().every(({ from }) => fs.existsSync(from)) && 'run "npm install"') || (!fs.existsSync(findTypst()) && 'run "npm run fetch:typst:current"');

const doc = (text) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
// A full 8.5 in page with its bleed (8.625 × 8.75 in) and a spread (17.25 × 8.75 in) at 300 pixels to the inch.
const png = grey(2588, 2625);
const spreadPng = grey(5175, 2625);
const layouts = ['picture-only', 'words-only', 'words-below', 'words-above', 'words-on-picture'];
const pages = [
  ...layouts.map((layout, i) => ({ type: 'page', id: `p${i}`, layout, document: doc(`The made-up fox, page ${i + 1}.`), ...(layout === 'words-only' ? {} : { image: { file: 'fox.png', alt: 'A fox' } }) })),
  { type: 'page', id: 'p5', layout: 'spread', picture: { file: 'pictures/wide.png', focus: { x: 0.2, y: 0.5 } }, box: { x: 0.6, y: 1, width: 0.3, panel: 'light' }, document: doc('Over the hill.') },
  ...[6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22].map((i) => ({ type: 'page', id: `p${i}`, layout: 'words-below', image: { file: 'fox.png' }, document: doc(`Page ${i + 1} of the made-up book.`) })),
];
const layout = { edition: 'paperback', printer: 'kdp', trim: { width_in: 8.5, height_in: 8.5 }, paper: 'premium-colour', bleed: true, fontSize: 20 };
function file(name, extra = {}, bundle = {}) {
  const book = { format: 2, id: name, title: 'The Made-up Fox', details: { author: 'Nobody' }, sections: pages, bundle: { version: 1, kind: 'picture', layout, ...bundle }, ...extra };
  const out = path.join(scratch, `${name}.rtbook`);
  fs.writeFileSync(out, zipSync({ 'book.json': strToU8(JSON.stringify(book)), 'fox.png': new Uint8Array(png), 'pictures/wide.png': new Uint8Array(spreadPng) }, { level: 0 }));
  return out;
}
let counted = 0;
let fonts = null;
function session() {
  const dir = path.join(scratch, `s-${(counted += 1)}`);
  fonts ??= prepare({ folder: path.join(scratch, 'fonts') });
  return new Session({ store: openStore(path.join(dir, 'project')), workDir: path.join(dir, 'work'), fontFolder: fonts, now: () => new Date(Date.UTC(2026, 11, 26)) });
}

test('a picture book is read page by page, with what each page says', () => {
  const read = readRtBook(file('read'));
  assert.equal(read.kind, 'picture');
  const made = read.sections.filter((s) => s.type === 'page');
  assert.equal(made.length, pages.length);
  assert.deepEqual(made.map((s) => s.layout).slice(0, 6), [...layouts, 'spread']);
  assert.deepEqual(made.slice(0, 6).map((s) => s.fit), ['bleed', undefined, 'margins', 'margins', 'bleed', 'bleed']);
  assert.equal(made[5].image.width, 5175);
  assert.deepEqual(made[5].focus, { x: 0.2, y: 0.5 });
  assert.equal(Object.keys(read.pictures).length, 2);
});

test('what this version can’t set is refused, and says why', () => {
  const around = pages.map((p, i) => (i === 2 || i === 6 ? { ...p, layout: 'words-around' } : p));
  const read = readRtBook(file('around', { sections: around })).sections.filter((s) => s.type === 'page');
  assert.deepEqual([read[2].layout, read[2].fit, read[6].layout], ['words-around', 'margins', 'words-around']);
  assert.throws(() => readRtBook(file('later', { format: 3 })), /newer version/);
  assert.throws(() => readRtBook(file('kind', {}, { kind: 'comic' })), /newer version/);
  assert.throws(() => readRtBook(file('layout', { sections: [{ ...pages[0], layout: 'pop-up' }] })), /newer version/);
  assert.throws(() => readRtBook(file('nopicture', { sections: [{ ...pages[0], image: { file: 'gone.png' } }] })), /picture for page 1 could not be read/);
});

test('a picture book opens with its own layout, builds, and passes its checks', { skip }, async () => {
  const one = session();
  const opened = one.openFile(file('built'));
  assert.equal(opened.error, undefined);
  assert.equal(one.settings.body_pt, 20);
  assert.equal(one.settings.bleed, true);
  assert.equal(one.settings.contents, false);
  assert.equal(one.state().returnable, false);
  assert.ok(one.state().pages.every((p) => p.type !== 'page' || !p.editable));
  assert.equal(one.settings.trim.width_in, 8.5);
  assert.equal(Object.keys(one.images()).length, 2);
  const built = await one.build();
  assert.equal(built.error, undefined);
  assert.equal(built.ok, true, JSON.stringify(built.messages));
  assert.deepEqual(built.checks.filter((c) => !c.ok).map((c) => `${c.id}: ${c.summary} (pages ${c.pages})`), []);
});

test('a short book has no chapter headings or contents, and keeps its pictures', { skip }, async () => {
  const one = session();
  const chapter = { type: 'chapter', id: 'c1', title: 'Not printed', document: { type: 'doc', content: [...doc('A short made-up story about a fox.').content, { type: 'picture', attrs: { file: 'fox.png' } }] } };
  const opened = one.openFile(file('short', { sections: [chapter] }, { kind: 'short', layout: { ...layout, bleed: false, fontSize: 16, trim: { width_in: 6, height_in: 9 } } }));
  assert.equal(opened.error, undefined);
  assert.equal(one.book.kind, 'short');
  assert.equal(one.book.sections.find((s) => s.type === 'chapter').title, '');
  assert.equal(one.settings.body_pt, 16);
  const built = await one.build();
  assert.equal(built.ok, true, JSON.stringify(built.messages));
  assert.deepEqual(built.checks.filter((c) => !c.ok && c.id !== 'picture-resolution' && c.id !== 'page-count').map((c) => `${c.id}: ${c.summary}`), []);
});

test('a picture book’s page list names its pages, and back matter goes after them', { skip }, () => {
  const one = session();
  one.openFile(file('listed'));
  const state = one.state();
  assert.equal(state.hasBook, true);
  assert.equal(state.pages.filter((p) => p.type === 'page').length, pages.length);
  assert.ok(state.pages.every((p) => p.type !== 'page' || (!p.removable && !p.movable && !p.editable)));
  assert.ok(state.addable.includes('other') && !state.addable.includes('chapter') && !state.addable.includes('part'), state.addable.join(', '));
  const added = one.addPage('other');
  assert.equal(added.error, undefined);
  assert.equal(one.book.sections.at(-1).kind, 'other');
});

test('the narrator’s files take each page’s words', { skip }, () => {
  const one = session();
  one.openFile(file('said'));
  const folder = path.join(scratch, 'narration');
  assert.equal(one.exportNarrationTo(folder).error, undefined);
  assert.ok(fs.readdirSync(folder).some((name) => /Page 1\.txt$/.test(name)), fs.readdirSync(folder).join(', '));
});

test('the ebook and the other exports take each page’s picture and words', { skip }, async () => {
  const one = session();
  one.openFile(file('out'));
  for (const name of ['out.epub', 'out.md', 'out.html', 'out.docx', 'out.txt']) {
    const format = path.extname(name).slice(1);
    const to = path.join(scratch, name);
    const made = name.endsWith('.epub') ? one.exportEbookTo(to) : one.exportTextTo(to, format);
    assert.equal(made.error, undefined, `${name}: ${made.error}`);
    assert.ok(fs.statSync(to).size > 200, name);
  }
});

test('a picture book made in Press: a page is added, given a picture and a layout, built and exported', { skip }, async () => {
  const one = session();
  const state = one.startPictureBook();
  assert.equal(state.error, undefined);
  assert.equal(one.book.kind, 'picture');
  assert.equal(one.settings.bleed, true);
  assert.deepEqual(one.settings.trim, { width_in: 8.5, height_in: 8.5 });
  assert.equal(one.book.sections.length, 1);
  assert.ok(state.addable.includes('page') && state.addable.includes('title-page') && !state.addable.includes('art') && !state.addable.includes('chapter'), state.addable.join(', '));
  const [first] = one.book.sections;
  assert.equal(one.editPage(first.id, { text: 'The made-up fox wakes.' }).error, undefined);
  assert.match(one.editPage(first.id, { layout: 'words-around' }).error, /Choose a picture for this layout first/);
  const source = path.join(scratch, 'drawn-fox.png');
  fs.writeFileSync(source, png);
  // The first picture turns a page of words only into words under a picture.
  assert.equal(one.replaceArtPicture(first.id, source).error, undefined);
  assert.equal(one.book.sections[0].layout, 'words-below');
  assert.equal(one.editPage(first.id, { layout: 'words-around', fit: 'bleed', box: { x: 0.45, y: 0, width: 0.55 } }).error, undefined);
  const shown = one.readPage(first.id);
  assert.deepEqual([shown.layout, shown.fit, shown.box.x, shown.picture.width], ['words-around', 'bleed', 0.45, 2588]);
  // Enough pages for the print site, each laid out another way.
  const ways = ['picture-only', 'words-above', 'words-on-picture', 'spread', 'words-below'];
  for (let i = 0; i < 24; i += 1) {
    const id = one.addPage('page').page;
    assert.ok(id, `page ${i}`);
    one.editPage(id, { text: `Made-up page ${i + 2}.` });
    one.replaceArtPicture(id, source);
    assert.equal(one.editPage(id, { layout: ways[i % ways.length], fit: 'bleed' }).error, undefined);
  }
  const built = await one.build();
  assert.equal(built.ok, true, JSON.stringify(built.messages ?? built));
  for (const name of ['made.epub', 'made.html']) {
    const to = path.join(scratch, name);
    const made = name.endsWith('.epub') ? one.exportEbookTo(to) : one.exportTextTo(to, 'html');
    assert.equal(made.error, undefined, `${name}: ${made.error}`);
  }
  // Claude can add a picture book's page and its words; the picture and the layout are chosen in the window.
  const { TOOLS } = require('../src/main/claude/tools');
  const added = TOOLS.add_page.run({ session: one }, { kind: 'page', text: 'The made-up fox sleeps.' });
  assert.equal(one.readPage(added.id).text, 'The made-up fox sleeps.');
  assert.equal(one.removePage(added.id).error, undefined);
  // A picture no page uses any more is let go.
  const kept = one.pictureKeys.length;
  assert.equal(kept, 1);
  for (const s of one.book.sections.slice(1)) assert.equal(one.removePage(s.id).error, undefined);
  assert.equal(one.pictureKeys.length, 1);
  assert.match(one.removePage(first.id).error, /at least one page/);
  one.editPage(first.id, { layout: 'words-only' });
});
