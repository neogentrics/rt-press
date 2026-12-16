'use strict';
// A book another app sends is only a path from outside. These check what is let through before anything is read.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { strToU8, zipSync } = require('fflate');
const { SentError, bookFileFrom, checkSentFile, cleanTitle } = require('../src/main/sent-book');
const { openBookFile } = require('../src/main/import/open');
const { madeUpBook, writeMadeUp } = require('../scripts/play-story-tracker.cjs');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rtpress-sent-'));
test.after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5 }));
const refused = (given, options) => {
  try {
    checkSentFile(given, options);
  } catch (error) {
    assert.ok(error instanceof SentError, `${given}: ${error.message}`);
    return error;
  }
  return assert.fail(`${given} was let through`);
};

test('a made-up .rtbook on this computer is let through, as the real path of the file', () => {
  const file = writeMadeUp(path.join(scratch, 'good.rtbook'), {});
  assert.deepEqual(checkSentFile(file), { file: fs.realpathSync.native(file) });
  assert.equal(checkSentFile(file.replace(/\.rtbook$/, '.RTBOOK'.toLowerCase())).file, fs.realpathSync.native(file));
  // The same file reads as a book, with Story Tracker's own words for what is in it.
  assert.equal(openBookFile(file).details.title, 'The Made-Up Orchard');
});

test('a path that is not a full name on this computer is not_allowed, and nothing is looked up', () => {
  const never = new Proxy({}, { get: () => () => assert.fail('the file system was touched') });
  const on = (platform, ...given) => given.map((g) => refused(g, { platform, fsApi: never }));
  for (const error of on('linux', 'book.rtbook', './book.rtbook', '../book.rtbook', '//server/share/book.rtbook', 'https://example.invalid/book.rtbook', 'file:///etc/x.rtbook', '~/book.rtbook')) assert.equal(error.code, 'not_allowed');
  for (const error of on('win32', '\\\\server\\share\\book.rtbook', '//server/share/book.rtbook', '\\\\?\\UNC\\server\\share\\book.rtbook', '\\\\.\\pipe\\x.rtbook', 'book.rtbook', '\\book.rtbook', 'https://example.invalid/book.rtbook')) assert.equal(error.code, 'not_allowed');
  assert.equal(refused('', { platform: 'linux', fsApi: never }).code, 'bad_request');
  assert.equal(refused(42, { platform: 'linux', fsApi: never }).code, 'bad_request');
  assert.equal(refused(`/a/${'b'.repeat(5000)}.rtbook`, { platform: 'linux', fsApi: never }).code, 'bad_request');
  assert.equal(refused('/a/b\0.rtbook', { platform: 'linux', fsApi: never }).code, 'bad_request');
});

test('only an .rtbook is taken, and a missing file, a folder or a link out to another computer is refused', () => {
  const doc = path.join(scratch, 'plain.docx');
  fs.writeFileSync(doc, 'x');
  assert.equal(refused(doc).code, 'not_allowed');
  assert.equal(refused(path.join(scratch, 'gone.rtbook')).code, 'not_found');
  const folder = path.join(scratch, 'folder.rtbook');
  fs.mkdirSync(folder);
  assert.equal(refused(folder).code, 'not_allowed');
  // Where the real file turns out to be on another computer, the name given does not matter.
  const fake = { realpathSync: () => '//server/share/book.rtbook', statSync: () => ({ isFile: () => true, size: 10 }) };
  assert.equal(refused('/home/a/book.rtbook', { platform: 'linux', fsApi: fake }).code, 'not_allowed');
});

test('a locked file and a file that is too big are refused with a plain message, and left alone', () => {
  const locked = path.join(scratch, 'locked.rtbook');
  fs.writeFileSync(locked, Buffer.concat([Buffer.from('RTBK'), Buffer.alloc(40)]));
  const error = refused(locked);
  assert.equal(error.code, 'failed');
  assert.match(error.message, /locked/);
  assert.ok(fs.existsSync(locked));
  const big = { realpathSync: (f) => f, statSync: () => ({ isFile: () => true, size: 301 * 1024 * 1024 }), openSync: () => assert.fail('a big file is not opened') };
  const tooBig = refused('/home/a/big.rtbook', { platform: 'linux', fsApi: big });
  assert.equal(tooBig.code, 'failed');
  assert.match(tooBig.message, /too big/);
});

test('the file Press is started with is the first argument that names an .rtbook, and a flag is never a file', () => {
  assert.equal(bookFileFrom(['electron', '.', '/home/a/b.rtbook']), '/home/a/b.rtbook');
  assert.equal(bookFileFrom(['/home/a/RT Press', '--link-all=rt-story-tracker', 'C:\\Books\\B.RTBOOK']), 'C:\\Books\\B.RTBOOK');
  assert.equal(bookFileFrom(['--no-sandbox', '--user-data-dir=/x/y.rtbook']), null);
  assert.equal(bookFileFrom(['/a/book.docx', '/a/book.epub']), null);
  assert.equal(bookFileFrom(undefined), null);
});

test('the title the person is asked about has no control characters or text-reversing marks, and is not endless', () => {
  assert.equal(cleanTitle('The \u0007Iron\u202e Orchard\u2067'), 'The Iron Orchard');
  assert.equal(cleanTitle('Line\none\r\ntwo'), 'Lineonetwo');
  assert.equal(cleanTitle(undefined), '');
  assert.equal(cleanTitle(42), '');
  assert.ok(cleanTitle('x'.repeat(1000)).length <= 80);
});

test('the made-up book carries both kinds of blockquote, so a test can tell them apart', () => {
  const kinds = madeUpBook().sections[0].document.content.filter((n) => n.type === 'blockquote').map((n) => n.attrs?.kind ?? null);
  assert.deepEqual(kinds, ['document', null]);
  const file = path.join(scratch, 'kinds.rtbook');
  fs.writeFileSync(file, Buffer.from(zipSync({ 'book.json': strToU8(JSON.stringify(madeUpBook())) })));
  const blocks = openBookFile(file).book.sections.filter((s) => s.type === 'chapter').flatMap((s) => s.document.content).filter((b) => b.type === 'document');
  assert.deepEqual(blocks.map((b) => Boolean(b.quote)), [false, true]);
});
