'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { Library } = require('../src/main/press/library');
const { openStore } = require('../src/main/press/store');

const folder = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rtpress-library-')), 'projects');

test('with nothing kept yet, the book to open is main', () => {
  const library = new Library(folder());
  assert.deepEqual(library.ids(), []);
  assert.equal(library.last(), 'main');
});

test('the book opened last comes first, whatever the clock says', () => {
  const library = new Library(folder(), { now: () => new Date(0) });
  const other = library.fresh();
  for (const id of ['main', other]) openStore(library.dir(id)).close();
  library.opened('main');
  library.opened(other);
  assert.equal(library.last(), other);
  library.opened('main');
  assert.equal(library.last(), 'main');
});

test('a book’s title is not in the list kept outside its project', () => {
  const library = new Library(folder());
  const store = openStore(library.dir('main'));
  store.set('details', { title: 'A Made-Up Title' });
  store.close();
  library.opened('main');
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(library.file, 'utf8'))), ['main']);
  assert.doesNotMatch(fs.readFileSync(library.file, 'utf8'), /Made-Up/);
  assert.equal(library.read('main').details.title, 'A Made-Up Title');
});

test('only a book’s own id names a folder', () => {
  const library = new Library(folder());
  for (const id of ['..', '../main', 'book-123', 'book-0123456789abcdef/..', '', null]) assert.throws(() => library.dir(id), /isn’t in the list/);
  assert.match(library.fresh(), /^book-[0-9a-f]{16}$/);
});

test('a project that can’t be read is passed over, and main is never taken away', () => {
  const library = new Library(folder());
  fs.mkdirSync(library.dir('book-0123456789abcdef'), { recursive: true });
  assert.equal(library.read('book-0123456789abcdef'), null);
  openStore(library.dir('main')).close();
  library.discard('main');
  assert.ok(fs.existsSync(library.dir('main')));
  library.discard('book-0123456789abcdef');
  assert.deepEqual(library.ids(), ['main']);
});
