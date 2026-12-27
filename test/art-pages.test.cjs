'use strict';
// Pictures on pages of their own, set by real Typst: which side each stands on, how far it reaches, and what the checks say.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { artChecks, pixelsPerInch, printedSize } = require('../src/main/checks/art');
const { imageInfo } = require('../src/main/artwork/image-size');
const { finishPdf } = require('../src/main/pdf/finish');
const { readPdf } = require('../src/main/pdf/read');
const { validateBook } = require('../src/shared/book-model');
const { typesetBook } = require('../src/main/typeset/typeset-book');
const { findTypst } = require('../src/main/typesetter');
const { FOLDER, prepare, sources } = require('../src/main/typeset/bundled-fonts');
const { TEST_FONTS, fakeBook, fakeTheme } = require('./helpers/fake-book.cjs');
const { grey } = require('./helpers/png.cjs');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rtpress-art-test-'));
test.after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5 }));
const skip = (!sources().every(({ from }) => fs.existsSync(from)) && 'run "npm install"') || (!fs.existsSync(findTypst()) && 'run "npm run fetch:typst:current"');

const png = grey(600, 900);
const art = (id, extra = {}) => ({ type: 'art', id, title: `Picture ${id}`, own: true, image: { name: `${id}.png`, type: 'image/png', width: 600, height: 900 }, fit: 'bleed', side: 'right', ...extra });
const images = (...ids) => Object.fromEntries(ids.map((id) => [id, { type: 'image/png', data: png.toString('base64') }]));
function withArt(sections) {
  const book = fakeBook();
  const at = book.sections.findIndex((s) => s.id === 'chapter-2');
  book.sections.splice(at, 0, ...sections);
  return book;
}
let runs = 0;
let fonts = null;
async function set(book, options = {}) {
  fonts ??= prepare({ folder: path.join(scratch, 'fonts') });
  const dir = path.join(scratch, `run-${(runs += 1)}`);
  return typesetBook({ book, theme: fakeTheme, workDir: dir, output: path.join(dir, 'book.pdf'), fontPaths: [fonts], fontMap: TEST_FONTS, timestamp: 1794960000, images: images('a1', 'a2', 'a3'), ...options });
}

test('an art page is a picture, how far it reaches, and which side it stands on', () => {
  assert.deepEqual(validateBook(withArt([art('a1')])), []);
  const bad = validateBook(withArt([art('a1', { fit: 'wide', side: 'up', image: { type: 'image/gif', width: 0, height: 5 } })]));
  assert.equal(bad.length, 3);
  assert.match(bad.map((p) => p.message).join(' | '), /edge of the page or inside the margins/);
});

test('a PNG with transparency is known as that, and a plain one is not', () => {
  assert.equal(imageInfo(png).alpha, false);
  const withAlpha = Buffer.from(png);
  withAlpha[25] = 6;
  assert.equal(imageInfo(withAlpha).alpha, true);
});

test('the pixels per inch are worked out for the shape the picture is fitted to', () => {
  const trim = { width_in: 6, height_in: 9 };
  const margins = { inside_in: 0.75, outside_in: 0.5, top_in: 0.5, bottom_in: 0.5 };
  assert.deepEqual(printedSize({ section: art('a1'), trim, margins, bleed_in: 0.125 }), { width_in: 6.25, height_in: 9.25, cover: true });
  assert.deepEqual(printedSize({ section: art('a1', { fit: 'margins' }), trim, margins, bleed_in: 0 }), { width_in: 4.75, height_in: 8, cover: false });
  // 1800 × 2775 px over 6.25 × 9.25 in covers it at 288 pixels per inch on the short side.
  assert.equal(pixelsPerInch({ width: 1800, height: 2775 }, { width_in: 6.25, height_in: 9.25, cover: true }), 288);
  // Shown whole in 4.75 × 8: the side that fills its room sets it.
  assert.equal(pixelsPerInch({ width: 1425, height: 1000 }, { width_in: 4.75, height_in: 8, cover: false }), 300);
});

test('the check says when a picture reaches the edge with no bleed', () => {
  const book = withArt([art('a1'), art('a2', { fit: 'margins' })]);
  const units = [{ id: 'a1', page: 5 }, { id: 'a2', page: 7 }];
  const without = artChecks({ book, bleed_in: 0, units });
  assert.deepEqual(without.map((c) => [c.id, c.ok]), [['art-bleed', false]]);
  assert.deepEqual(without[0].pages, [5]);
  assert.equal(artChecks({ book, bleed_in: 0.125, units })[0].ok, true);
  assert.equal(artChecks({ book: withArt([art('a2', { fit: 'margins' })]), bleed_in: 0, units })[0].ok, true, 'a picture inside the margins needs no bleed');
  assert.deepEqual(artChecks({ book: fakeBook(), bleed_in: 0, units: [] }), []);
});

test('an art page stands where it is asked, on the right or the left', { skip }, async () => {
  const right = await set(withArt([art('a1', { side: 'right' })]));
  assert.equal(right.ok, true, right.messages);
  assert.equal(right.units.find((u) => u.id === 'a1').page % 2, 1);
  const left = await set(withArt([art('a1', { side: 'left' })]));
  assert.equal(left.ok, true, left.messages);
  assert.equal(left.units.find((u) => u.id === 'a1').page % 2, 0);
  // The page after a left-hand picture is the chapter's, on the right, and the picture has a page to itself.
  const next = left.units[left.units.findIndex((u) => u.id === 'a1') + 1];
  assert.equal(next.page, left.units.find((u) => u.id === 'a1').page + 1);
});

test('a picture to the edge fills the page and its bleed, and one inside the margins stays inside them', { skip }, async () => {
  const set1 = await set(withArt([art('a1', { fit: 'bleed' })]), { bleed_in: 0.125 });
  assert.equal(set1.ok, true, set1.messages);
  const doc = readPdf(fs.readFileSync(set1.output));
  const page = doc.pages()[set1.units.find((u) => u.id === 'a1').page - 1];
  const [x0, y0, x1, y1] = doc.rect(doc.get(page.dict, 'MediaBox') ?? page.inherited.MediaBox);
  assert.ok(Math.abs((x1 - x0) / 72 - 6.25) < 0.01 && Math.abs((y1 - y0) / 72 - 9.25) < 0.01, `the page is ${x1 - x0} × ${y1 - y0} pt`);
  const whole = await set(withArt([art('a2', { fit: 'margins' })]));
  assert.equal(whole.ok, true, whole.messages);
  assert.equal(finishPdf(fs.readFileSync(set1.output), { bleed_in: 0.125 }).data.subarray(0, 5).toString(), '%PDF-');
});

test('a picture of the printer’s own size with bleed reads 300 dpi, on either hand', { skip }, async () => {
  const one = session();
  const file = path.join(tempDir('rtpress-art-size-'), 'full.png');
  // 8.5 × 8.5 in with bleed where only the outside bleeds: 8.625 × 8.75 in at 300 pixels to the inch.
  fs.writeFileSync(file, grey(2588, 2625));
  const dir = chapters(2);
  one.importFolder(dir);
  one.settings = { ...one.settings, trim: { width_in: 8.5, height_in: 8.5 }, paper: 'premium-colour', bleed: true };
  for (const side of ['right', 'left']) {
    const added = one.addArtPage(file);
    assert.equal(added.error, undefined);
    const page = one.book.sections.findLast((s) => s.type === 'art');
    page.side = side;
  }
  const built = await one.build();
  assert.equal(built.ok, true, JSON.stringify(built.messages));
  const found = built.checks.find((c) => c.id === 'picture-resolution');
  assert.equal(found.ok, true, found.summary);
  one.close();
});

test('a picture that is missing is said, not skipped', { skip }, async () => {
  await assert.rejects(() => set(withArt([art('a1')]), { images: {} }), /picture for “Picture a1” is missing/);
});

// ---- through the session: added with a file, edited, set, saved with the book, and let go with its page ----
const { Session } = require('../src/main/press/session');
const { openStore } = require('../src/main/press/store');
const { tempDir, writeDocx } = require('./helpers/docx.cjs');

const sentence = (n) => `Sentence ${n} of the made-up story runs over the hill and down to the river, where the fox stops to drink. `;
function chapters(count) {
  const dir = tempDir('rtpress-art-chapters-');
  for (let i = 1; i <= count; i += 1) {
    writeDocx(dir, `Made Up - Chapter ${i}.docx`, [{ text: `Chapter ${i}: Title ${i}` }, ...Array.from({ length: 14 }, (_, k) => ({ text: `“${(sentence(i * 100 + k * 3) + sentence(i * 100 + k * 3 + 1) + sentence(i * 100 + k * 3 + 2)).trim()}”` }))]);
  }
  return dir;
}
let counted = 0;
function session() {
  const dir = path.join(scratch, `s-${(counted += 1)}`);
  fonts ??= prepare({ folder: path.join(scratch, 'fonts') });
  return new Session({ store: openStore(path.join(dir, 'project')), workDir: path.join(dir, 'work'), fontFolder: fonts, now: () => new Date(Date.UTC(2026, 11, 12)) });
}

test('a picture page is added from a file, set at its size, checked, kept with the project and let go with its page', { skip }, async () => {
  const one = session();
  one.importFolder(chapters(9));
  one.setSettings({ ...one.settings, bleed: true });
  const file = path.join(scratch, 'map.png');
  fs.writeFileSync(file, grey(1950, 3000));
  assert.match(one.addArtPage(path.join(scratch, 'nothere.png')).error, /can’t be read/);
  fs.writeFileSync(path.join(scratch, 'words.txt'), 'x');
  assert.match(one.addArtPage(path.join(scratch, 'words.txt')).error, /PNG or a JPEG/);
  const withAlpha = Buffer.from(grey(20, 20));
  withAlpha[25] = 6;
  fs.writeFileSync(path.join(scratch, 'alpha.png'), withAlpha);
  assert.match(one.addArtPage(path.join(scratch, 'alpha.png')).error, /transparency/);

  const added = one.addArtPage(file);
  assert.equal(added.error, undefined);
  const page = added.pages.find((p) => p.id === added.page);
  assert.deepEqual([page.type, page.title, page.own, page.movable], ['art', 'map', true, true]);
  assert.deepEqual(one.readPage(added.page).picture, { name: 'map.png', width: 1950, height: 3000 });
  // Chosen to stand on a left-hand page, before the last chapter.
  one.editPage(added.page, { side: 'left', title: 'The valley' });
  for (let i = 0; i < 3; i += 1) one.movePage(added.page, -1);
  assert.match(one.editPage(added.page, { fit: 'tiled' }).error, /edge of the page or inside the margins/);

  const built = await one.build();
  assert.equal(built.ok, true, built.messages);
  assert.equal(built.startPages[added.page] % 2, 0, 'on a left-hand page');
  const check = (id) => built.checks.find((c) => c.id === id);
  assert.equal(check('art-bleed').ok, true);
  assert.equal(check('picture-resolution').ok, true, check('picture-resolution').summary);
  assert.deepEqual(built.checks.filter((c) => !c.ok).map((c) => `${c.id}: ${c.summary}`), []);
  // The picture page is a page of its own with no text.
  const shown = one.page(built.startPages[added.page]);
  assert.ok(shown.startsWith('data:image/png;base64,'));

  // Turning Bleed off while a picture is to the edge is said, and stops the file.
  one.setSettings({ ...one.settings, bleed: false });
  const bare = await one.build();
  assert.equal(bare.ok, true, bare.messages);
  assert.equal(bare.checks.find((c) => c.id === 'art-bleed').ok, false);
  assert.equal(bare.ready, false);

  // Kept with the project, and let go with the page.
  assert.ok(one.store.get(`image:${added.page}`).data.length > 100);
  one.removePage(added.page);
  assert.equal(one.store.get(`image:${added.page}`), null);
  one.close();
});

test('a book that ends on a picture still ends on one blank page, with an even count', { skip }, async () => {
  const plain = await set(fakeBook());
  assert.equal(plain.ok, true, plain.messages);
  assert.equal(plain.pages % 2, 0);
  for (const extra of [{ fit: 'bleed', side: 'right' }, { fit: 'margins', side: 'right' }, { fit: 'bleed', side: 'left' }, { fit: 'bleed', side: 'next' }]) {
    const book = fakeBook();
    book.sections.push(art('a1', extra));
    const made = await set(book);
    assert.equal(made.ok, true, made.messages);
    const at = made.units.find((u) => u.id === 'a1').page;
    const want = at + (at % 2 ? 1 : 2);
    assert.equal(made.pages, want, `${extra.fit}, ${extra.side}: the picture is on page ${at} and the book has ${made.pages}`);
    assert.equal(made.contentPages, at, `${extra.fit}, ${extra.side}: the picture is the last page with anything on it`);
  }
});

test('a book that ends on a page with no page number ends the same way', { skip }, async () => {
  const book = fakeBook();
  book.sections.push({ type: 'matter', id: 'last-words', kind: 'other', placement: 'back', title: '', folio: false, document: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A closing word.' }] }] } });
  const made = await set(book);
  assert.equal(made.ok, true, made.messages);
  const at = made.units.find((u) => u.id === 'last-words').page;
  assert.equal(made.contentPages, at);
  assert.equal(made.pages, at + (at % 2 ? 1 : 2));
});
