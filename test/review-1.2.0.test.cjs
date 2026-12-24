'use strict';
// Four things found reviewing 1.2.0 before it was released.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { checkSentFile } = require('../src/main/sent-book');
const { Session } = require('../src/main/press/session');
const coverWrap = require('../src/main/press/cover');
const { placeImages } = require('../src/main/typeset/typeset-book');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rtpress-review-test-'));
test.after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5 }));

test('a link named .rtbook that leads to another kind of file is refused', { skip: process.platform === 'win32' && 'making a link needs a permission on Windows' }, () => {
  const other = path.join(scratch, 'private.docx');
  fs.writeFileSync(other, 'not a book');
  const link = path.join(scratch, 'book.rtbook');
  fs.symlinkSync(other, link);
  assert.throws(() => checkSentFile(link), /only as an \.rtbook file/);
  assert.ok(fs.existsSync(other));
});

test('a cover made before something changed is not saved', () => {
  const session = Object.create(Session.prototype);
  session.lastCover = { ok: true, ready: true, key: 'then', output: 'unused', bytes: 1 };
  session.coverKey = () => 'now';
  assert.match(session.exportCoverTo(path.join(scratch, 'cover.pdf')).error, /Make the cover again/);
  assert.equal(fs.existsSync(path.join(scratch, 'cover.pdf')), false);
});

test('another book does not inherit the blurb or the cover art of the one before; the same book keeps them', () => {
  const kept = new Map();
  const book = (id) => ({ format: 1, id, title: id, language: 'en', source: { type: 'story-tracker', key: id }, sections: [{ type: 'chapter', id: 'c1', title: 'One', document: { type: 'doc', content: [] } }] });
  const session = Object.create(Session.prototype);
  Object.assign(session, {
    store: { get: (k, d = null) => kept.get(k) ?? d, set: (k, v) => kept.set(k, v) },
    book: book('a'), settings: {}, details: { title: 'a', subtitle: '', author: '' }, keep: [], artIds: [], pictureKeys: [],
    cover: { ...coverWrap.withDefaultCover(), blurb: 'about a' }, coverArt: { front: { name: 'a.png' } }, lastCover: { ok: true },
    state: () => ({}), forgetDraft: () => {},
  });
  Object.defineProperty(session, 'hasBook', { value: true });
  session.takeBook({ book: book('a'), details: {}, confirmed: true });
  assert.deepEqual(Object.keys(session.coverArt), ['front']);
  session.takeBook({ book: book('b'), details: {}, confirmed: true });
  assert.deepEqual(session.coverArt, {});
  assert.deepEqual(session.cover, coverWrap.withDefaultCover());
  assert.equal(session.lastCover, null);
});

test('a picture swapped for another of the same size in bytes is written again', () => {
  const as = (text) => ({ p1: { type: 'image/png', data: Buffer.from(text).toString('base64') } });
  const { p1 } = placeImages(scratch, as('first'));
  placeImages(scratch, as('other'));
  assert.equal(fs.readFileSync(path.join(scratch, p1), 'utf8'), 'other');
});
