'use strict';
// What RT Story Tracker hands over (docs/design/story-bundle.md): the book's shape, its layout choices, and a file locked with a password.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { strToU8, zipSync } = require('fflate');
const { openBookFile } = require('../src/main/import/open');
const { checkSentFile } = require('../src/main/sent-book');
const bookFile = require('../src/main/core/book-file/book-file');
const { Session } = require('../src/main/press/session');
const { ThemeShelf } = require('../src/main/press/theme-shelf');
const coverWrap = require('../src/main/press/cover');
const { withDefaultSettings } = require('../src/main/press/settings');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rtpress-bundle-test-'));
test.after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5 }));

const text = (words) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: words }] }] });
const json = (bundle) => ({
  format: 1, id: 'made-up', title: 'A Made-Up Book',
  details: { author: 'A. Writer', dedication: 'For nobody.', acknowledgements: 'Thanks.', aboutAuthor: 'Writes.' },
  sections: [
    { type: 'chapter', id: 'p', title: 'Before', role: 'prologue', document: text('Before it began.') },
    { type: 'part', id: 'one', title: 'Part One' },
    { type: 'chapter', id: 'c1', title: 'First', document: text('It began.') },
    { type: 'chapter', id: 'c2', title: 'Second', document: text('It went on.') },
  ],
  ...(bundle ? { bundle } : {}),
});
const zip = (bundle) => Buffer.from(zipSync({ 'book.json': strToU8(JSON.stringify(json(bundle))) }));
let n = 0;
function write(bytes) {
  const file = path.join(scratch, `book-${(n += 1)}.rtbook`);
  fs.writeFileSync(file, bytes);
  return file;
}
const read = (bundle) => openBookFile(write(zip(bundle)), { year: 2026 });
const shape = (got) => got.book.sections.map((s) => (s.type === 'matter' ? s.kind : `${s.type}:${s.title}`));

test('a file with no bundle reads as it always has', () => {
  const got = read(null);
  assert.deepEqual(shape(got), ['copyright', 'dedication', 'acknowledgements', 'chapter:Before', 'part:Part One', 'chapter:First', 'chapter:Second', 'other']);
  assert.equal(got.layout, null);
});

test('the bundle says where the front and back pages go, and what is a prologue', () => {
  const got = read({ version: 1, front: ['dedication', 'copyright'], back: ['about-author', 'acknowledgements'] });
  assert.deepEqual(shape(got), ['dedication', 'copyright', 'prologue', 'part:Part One', 'chapter:First', 'chapter:Second', 'other', 'acknowledgements']);
  assert.equal(got.book.sections.at(-1).placement, 'back');
});

test('a page left out of the order is left out of the book, and a name Press does not know is passed over', () => {
  const got = read({ version: 1, front: ['copyright', 'nonsense'], back: [] });
  assert.deepEqual(shape(got), ['copyright', 'prologue', 'part:Part One', 'chapter:First', 'chapter:Second']);
});

test('part pages can be turned off', () => {
  assert.ok(!shape(read({ version: 1, partPages: false })).some((s) => s.startsWith('part:')));
});

test('a bundle from a newer version is not guessed at', () => {
  const got = read({ version: 99, partPages: false });
  assert.ok(shape(got).includes('part:Part One'));
  assert.equal(got.layout, null);
  assert.match(got.warnings.join(' '), /newer version of RT Story Tracker/);
});

test('layout choices come out as Press\u2019s own settings', () => {
  const got = read({ version: 1, layout: { edition: 'paperback', trim: { width_in: 5.5, height_in: 8.5 }, paper: 'black-cream', bleed: false, chaptersStart: 'next', sceneBreak: '~', contents: true, anythingElse: 'x' } });
  assert.deepEqual(got.layout, { format: 'paperback', trim: { width_in: 5.5, height_in: 8.5 }, paper: 'black-cream', scene_break: '~', titles_on_right: false, bleed: false, contents: true });
});

function sessionWith(book = null) {
  const kept = new Map();
  const session = Object.create(Session.prototype);
  Object.assign(session, {
    store: { get: (k, d = null) => kept.get(k) ?? d, set: (k, v) => kept.set(k, v) }, themes: new ThemeShelf(), now: () => new Date(2026, 11, 15),
    book, settings: withDefaultSettings(), details: { title: '', subtitle: '', author: '' }, keep: [], artIds: [], pictureKeys: [], building: false,
    cover: coverWrap.withDefaultCover(), coverArt: {}, lastCover: null, state: () => ({}), forgetDraft: () => {},
  });
  Object.defineProperty(session, 'hasBook', { get: () => Boolean(session.book) });
  return session;
}

test('a book that is new here is laid out as the bundle says; the same book again keeps what was chosen in Press', () => {
  const bundle = { version: 1, layout: { trim: { width_in: 5.5, height_in: 8.5 }, paper: 'black-cream', chaptersStart: 'next' } };
  const session = sessionWith();
  session.openFile(write(zip(bundle)));
  assert.deepEqual(session.settings.trim, { width_in: 5.5, height_in: 8.5 });
  assert.equal(session.settings.paper, 'black-cream');
  assert.equal(session.settings.titles_on_right, false);
  session.settings = { ...session.settings, paper: 'black-white' };
  session.openFile(write(zip(bundle)));
  assert.equal(session.settings.paper, 'black-white');
});

test('a layout KDP does not print is not applied, and the person is told', () => {
  const session = sessionWith();
  session.openFile(write(zip({ version: 1, layout: { trim: { width_in: 2, height_in: 30 } } })));
  assert.deepEqual(session.settings.trim, withDefaultSettings().trim);
  assert.match(session.report.warnings.join(' '), /layout choices in the file/);
});

test('a file locked with a password opens from memory and is not deleted; a wrong password opens nothing', async () => {
  const sealer = await bookFile.createSealer('made-up password', { logN: 14 });
  const file = write(sealer.seal(zip({ version: 1 })));
  sealer.close();
  assert.throws(() => checkSentFile(file), /locked with a password/);
  if (process.platform !== 'win32') assert.equal(checkSentFile(file, { allowLocked: true }).locked, true);
  await assert.rejects(bookFile.open('not it', fs.readFileSync(file)), /password is wrong/);
  const bytes = await bookFile.open('made-up password', fs.readFileSync(file));
  const session = sessionWith();
  const answer = session.openFile(file, { bytes });
  assert.ok(!answer.error, answer.error);
  assert.equal(session.book.title, 'A Made-Up Book');
  assert.ok(fs.existsSync(file), 'the locked file is still there');
  assert.deepEqual(fs.readdirSync(scratch).filter((f) => !f.endsWith('.rtbook')), [], 'nothing decrypted was written');
});

test('a plain file is still deleted once the book is safe', () => {
  const file = write(zip(null));
  assert.equal(sessionWith().openFile(file).removed, true);
  assert.equal(fs.existsSync(file), false);
});
