'use strict';
// A picture book's pages, set by real Typst: how many pages each layout takes, where it stands, and how large the picture is.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { artChecks } = require('../src/main/checks/art');
const { PAGE_LAYOUTS, validateBook } = require('../src/shared/book-model');
const { typesetBook } = require('../src/main/typeset/typeset-book');
const { finishPdf } = require('../src/main/pdf/finish');
const { readPdf } = require('../src/main/pdf/read');
const { pageMarks } = require('../src/main/pdf/content');
const { findTypst } = require('../src/main/typesetter');
const { FOLDER, prepare, sources } = require('../src/main/typeset/bundled-fonts');
const { TEST_FONTS, fakeBook, fakeTheme } = require('./helpers/fake-book.cjs');
const { grey } = require('./helpers/png.cjs');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rtpress-picture-test-'));
test.after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5 }));
const skip = (!sources().every(({ from }) => fs.existsSync(from)) && 'run "npm install"') || (!fs.existsSync(findTypst()) && 'run "npm run fetch:typst:current"');

const theme = { ...fakeTheme, trim: { width_in: 8.5, height_in: 8.5 } };
const png = grey(1200, 900);
const words = (text) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
const page = (id, layout, extra = {}) => ({
  type: 'page', id, title: `Page ${id}`, own: true, layout, fit: 'bleed', document: words('A made-up fox runs over the hill.'),
  ...(layout === 'words-only' ? {} : { image: { name: `${id}.png`, type: 'image/png', width: 1200, height: 900 } }), ...extra,
});
const book = (sections) => ({ ...fakeBook(), sections });
let runs = 0;
let fonts = null;
async function set(sections, options = {}) {
  fonts ??= prepare({ folder: path.join(scratch, 'fonts') });
  const dir = path.join(scratch, `run-${(runs += 1)}`);
  const images = Object.fromEntries(sections.filter((s) => s.image).map((s) => [s.id, { type: 'image/png', data: png.toString('base64') }]));
  // A page is found by its own id here; a book from Story Tracker finds it by its picture's name.
  return typesetBook({ book: book(sections), theme, workDir: dir, output: path.join(dir, 'book.pdf'), fontPaths: [fonts], fontMap: TEST_FONTS, timestamp: 1794960000, images, bleed_in: 0.125, ...options });
}

test('a page says its layout, its picture, and where its words stand', () => {
  assert.deepEqual(validateBook(book(PAGE_LAYOUTS.map((layout, i) => page(`p${i}`, layout)))), []);
  const bad = validateBook(book([page('p1', 'sideways', { fit: 'wide', focus: { x: 2, y: 0 }, box: { x: 0, y: 0, width: 0 } })]));
  assert.equal(bad.length, 4);
  assert.equal(validateBook(book([page('p2', 'picture-only', { image: undefined })])).length, 1);
});

test('every layout takes one page, and a picture across two starts on a left-hand page', { skip }, async () => {
  const sections = [...PAGE_LAYOUTS.filter((l) => l !== 'spread'), 'spread', 'picture-only'].map((layout, i) => page(`p${i}`, layout));
  for (const fit of ['bleed', 'margins']) {
    const made = await set(sections.map((s) => ({ ...s, fit })));
    assert.equal(made.ok, true, JSON.stringify(made.messages));
    // Six single pages (1 to 6), one left blank, the spread on 8 and 9, and one more on 10.
    assert.deepEqual(made.units.map((u) => u.page), [1, 2, 3, 4, 5, 6, 8, 10]);
    assert.equal(made.contentPages, 10);
    // This theme ends on a blank even page, as a chapter book does.
    assert.equal(made.pages, 12);
  }
});

test('a spread that would start on a right-hand page leaves one page blank before it', { skip }, async () => {
  const made = await set([page('a', 'picture-only'), page('b', 'picture-only'), page('c', 'spread')]);
  assert.equal(made.ok, true, JSON.stringify(made.messages));
  assert.deepEqual(made.units.map((u) => u.page), [1, 2, 4]);
  const first = await set([page('c', 'spread')]);
  assert.equal(first.ok, true, JSON.stringify(first.messages));
  assert.deepEqual(first.units.map((u) => u.page), [2]);
});

test('the picture covers both pages of a spread, and the words stay inside the margins', { skip }, async () => {
  const made = await set([page('a', 'words-below', { focus: { x: 0, y: 1 } }), page('b', 'spread', { document: words('Over the fold.'), box: { x: 0.6, y: 0.95, width: 0.3, panel: 'light' } })], { theme: { ...theme, endOnBlankEven: false } });
  assert.equal(made.ok, true, JSON.stringify(made.messages));
  const doc = readPdf(finishPdf(fs.readFileSync(made.output), { bleed_in: 0.125 }).data);
  const pages = doc.pages();
  assert.equal(pages.length, 3);
  const marks = pages.map((p) => pageMarks(doc, p));
  // The spread is 17.25 in of picture from 1200 pixels, on both its pages: about 70 pixels to the inch.
  for (const n of [1, 2]) assert.ok(Math.abs(marks[n].pictures[0].dpi - 1200 / 17.25) < 2, JSON.stringify(marks[n].pictures));
  for (const n of [0, 2]) {
    const [bx0, by0, bx1, by1] = doc.rect(doc.get(pages[n].dict, 'MediaBox') ?? pages[n].inherited.MediaBox);
    const { x0, y0, x1, y1 } = marks[n].textBox;
    const least = 0.375 * 72 - 1;
    assert.ok(x0 - bx0 >= least && bx1 - x1 >= least && y0 - by0 >= least && by1 - y1 >= least, `page ${n + 1}: words at ${JSON.stringify(marks[n].textBox)}`);
  }
});

test('words stand where the layout says: at the top, the middle or the foot, flush', { skip }, async () => {
  const made = await set([page('a', 'words-above'), page('b', 'words-only'), page('c', 'words-below'), page('d', 'words-below', { fit: 'margins' })], { theme: { ...theme, endOnBlankEven: false } });
  assert.equal(made.ok, true, JSON.stringify(made.messages));
  const doc = readPdf(finishPdf(fs.readFileSync(made.output), { bleed_in: 0.125 }).data);
  // Where the middle of the words is, from the foot of the sheet (0) to its head (1).
  const height = doc.pages().map((p) => {
    const [, y0, , y1] = doc.rect(doc.get(p.dict, 'MediaBox') ?? p.inherited.MediaBox);
    const box = pageMarks(doc, p).textBox;
    assert.ok(box.y0 - y0 >= 0.375 * 72 - 1 && y1 - box.y1 >= 0.375 * 72 - 1, `words off the page or too near its edge: ${JSON.stringify(box)}`);
    return ((box.y0 + box.y1) / 2 - y0) / (y1 - y0);
  });
  assert.ok(height[0] > 0.8 && Math.abs(height[1] - 0.5) < 0.1 && height[2] < 0.2 && height[3] < 0.2, `heights ${height.map((n) => n.toFixed(2))}`);
});

test('words that don’t fit are said, and words past the fold are moved and noted', { skip }, async () => {
  const long = words('A made-up fox runs over the hill and down to the river. '.repeat(200));
  for (const layout of ['words-only', 'words-below', 'words-on-picture']) {
    const made = await set([page('a', layout, { document: long })]);
    assert.equal(made.ok, false, layout);
    assert.match(JSON.stringify(made.messages), /don’t fit on the page/);
  }
  const moved = await set([page('a', 'picture-only'), page('b', 'spread', { box: { x: 0.4, y: 0.5, width: 0.2, panel: 'dark' } })]);
  assert.equal(moved.ok, true, JSON.stringify(moved.messages));
  assert.match(moved.notes.join(' '), /moved in from the edge or the fold/);
});

test('a picture to the edge needs the bleed, on a page or across two', () => {
  const made = artChecks({ book: book([page('a', 'spread', { fit: 'margins' }), page('b', 'words-below', { fit: 'margins' }), page('c', 'words-only')]), bleed_in: 0, units: [] });
  assert.equal(made[0].ok, false);
  assert.equal(made[0].findings.length, 1);
});

test('words wrap round a picture: narrow beside it, then across the page under it', { skip }, async () => {
  const long = { type: 'doc', content: ['A made-up fox runs over the hill and down to the river. ', 'Then it sits and looks at the water for a long time. '].map((t) => ({ type: 'paragraph', content: [{ type: 'text', text: t.repeat(9) }] })) };
  for (const fit of ['margins', 'bleed']) {
    for (const x of [0, 0.45]) {
      // Two of each, so that the picture is met on a right-hand page and on a left-hand one.
      const box = { x, y: 0, width: 0.55 };
      const made = await set([page('a', 'words-around', { document: long, fit, box }), page('b', 'words-around', { document: long, fit, box })], { theme: { ...theme, endOnBlankEven: false } });
      assert.equal(made.ok, true, `${fit} ${x} ${JSON.stringify(made.messages)}`);
      assert.equal(made.pages, 2);
      const doc = readPdf(finishPdf(fs.readFileSync(made.output), { bleed_in: 0.125 }).data);
      for (const p of doc.pages()) {
        const [bx0, by0, bx1, by1] = doc.rect(doc.get(p.dict, 'MediaBox') ?? p.inherited.MediaBox);
        const marks = pageMarks(doc, p);
        const { x0, y0, x1, y1 } = marks.textBox;
        const least = 0.375 * 72 - 1;
        assert.ok(x0 - bx0 >= least && bx1 - x1 >= least && y0 - by0 >= least && by1 - y1 >= least, `${fit} ${x}: words at ${JSON.stringify(marks.textBox)}`);
        // Under the picture the words cross most of the page, whichever side the picture is on.
        assert.ok(x1 - x0 > 0.6 * (bx1 - bx0), `${fit} ${x}: the words are only ${x1 - x0} across`);
        assert.equal(marks.pictures.length, 1);
      }
    }
  }
});

test('a few words stay in the column beside the picture, and too many are said', { skip }, async () => {
  const short = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A made-up ' }, { type: 'text', text: 'fox', marks: [{ type: 'italic' }] }, { type: 'hardBreak' }, { type: 'text', text: 'runs.' }] }] };
  const made = await set([page('a', 'words-around', { document: short, fit: 'margins', box: { x: 0, y: 0, width: 0.55 } })], { theme: { ...theme, endOnBlankEven: false } });
  assert.equal(made.ok, true, JSON.stringify(made.messages));
  const doc = readPdf(finishPdf(fs.readFileSync(made.output), { bleed_in: 0.125 }).data);
  const [p] = doc.pages();
  const [bx0, , bx1] = doc.rect(doc.get(p.dict, 'MediaBox') ?? p.inherited.MediaBox);
  // The picture is on the left, so the words stand in the right-hand half.
  assert.ok(pageMarks(doc, p).textBox.x0 > (bx0 + bx1) / 2, JSON.stringify(pageMarks(doc, p).textBox));
  const long = words('A made-up fox runs over the hill and down to the river. '.repeat(200));
  const over = await set([page('a', 'words-around', { document: long })]);
  assert.equal(over.ok, false);
  assert.match(JSON.stringify(over.messages), /don’t fit on the page/);
});
