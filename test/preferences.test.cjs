'use strict';
// What Preferences changes: what a new book starts with, what an import leaves out, backup copies, the update channel; and find and
// replace through a book. Everything here is made up.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { cleanSettings } = require('../src/main/app-settings');
const { Backups, KEEP } = require('../src/main/press/backups');
const { Session } = require('../src/main/press/session');
const { openStore } = require('../src/main/press/store');
const { configure, newestRelease } = require('../src/main/updater');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rtpress-prefs-'));
const opened = [];
test.after(() => {
  for (const session of opened) {
    try {
      session.close();
    } catch {
      // Closed already.
    }
  }
  fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5 });
});
let n = 0;
function session(prefs = {}) {
  const dir = path.join(scratch, `s-${(n += 1)}`);
  const made = new Session({ store: openStore(path.join(dir, 'project')), workDir: path.join(dir, 'work'), fontFolder: scratch, prefs: () => cleanSettings(prefs) });
  opened.push(made);
  return made;
}
const file = (name, text) => {
  const at = path.join(scratch, name);
  fs.writeFileSync(at, text);
  return at;
};
const plain = file('plain.md', '# One\n\nThe kettle sang. *The kettle* waited.\n\n# Two\n\nNo KETTLE here but that one.\n');

test('a new book starts with the author and the text size from Preferences, and the same book again keeps what was chosen since', () => {
  const s = session({ newBooks: { on: true, author: 'A. Pen Name', body_pt: 13 } });
  const state = s.openFile(plain);
  assert.deepEqual([state.details.author, state.settings.body_pt], ['A. Pen Name', 13]);
  s.setSettings({ ...s.settings, body_pt: 12 });
  assert.equal(s.openFile(plain).settings.body_pt, 12);
});

test('with the switch off, the choices for new books do nothing but the author’s name', () => {
  const state = session({ newBooks: { on: false, body_pt: 14 } }).openFile(plain);
  assert.notEqual(state.settings.body_pt, 14);
  assert.equal(state.details.author, '');
});

test('an empty Author box takes the name in Preferences, whatever name the file gives', () => {
  const state = session({ newBooks: { author: 'A. Pen Name' } }).openFile(file('named.md', '---\nauthor: B. Other\n---\n# One\n\nWords.\n'));
  assert.equal(state.details.author, 'A. Pen Name');
});

test('Preferences can leave empty chapters out of an import, and says which', () => {
  const bare = file('bare.md', '# One\n\nWords.\n\n# Nothing Yet\n\n# Two\n\nMore words.\n');
  assert.equal(session().openFile(bare).chapters.length, 3);
  const state = session({ importing: { emptyChapters: 'leave-out' } }).openFile(bare);
  assert.equal(state.chapters.length, 2);
  assert.match(state.report.warnings.join('\n'), /as Preferences says.*Nothing Yet/);
});

test('find lists the pages that hold the words, and replace changes them without touching the styles', () => {
  const s = session();
  s.openFile(plain);
  assert.deepEqual(s.find('kettle').matches.map((m) => [m.title, m.count]), [['One', 2], ['Two', 1]]);
  assert.deepEqual(s.find('kettle', { matchCase: true }).matches.map((m) => [m.title, m.count]), [['One', 2]]);
  assert.deepEqual(s.find('(').matches, [], 'what is typed is words, not a pattern');
  const done = s.replaceAll('kettle', 'teapot $1', { matchCase: true });
  assert.deepEqual([done.replaced, done.pages], [2, 1]);
  const one = s.book.sections.find((x) => x.title === 'One');
  assert.match(s.readPage(one.id).text, /The teapot \$1 sang\. \*The teapot \$1\* waited\./);
  assert.equal(s.book.edited, true, 'a replacement is a correction, so bringing the file in again asks first');
});

test('a backup copy opens as the book was when it was made, and only the newest few are kept', () => {
  const s = session();
  s.openFile(plain);
  s.setDetails({ ...s.details, title: 'As It Was' });
  const project = path.join(scratch, `s-${n}`, 'project');
  let clock = Date.UTC(2026, 11, 16);
  const backups = new Backups(path.join(scratch, 'backups'), { now: () => new Date((clock += 60000)) });
  assert.equal(backups.stale('main', project), true);
  s.store.checkpoint();
  const first = backups.make('main', project);
  s.setDetails({ ...s.details, title: 'As It Is' });
  assert.deepEqual(backups.list().map((b) => [b.id, b.title]), [['main', 'As It Was']]);
  const to = path.join(scratch, 'restored');
  backups.restoreTo('main', first, to);
  const store = openStore(to);
  assert.equal(store.get('details').title, 'As It Was');
  store.close();
  for (let i = 0; i < KEEP + 2; i += 1) backups.make('main', project);
  assert.equal(backups.stamps('main').length, KEEP);
  assert.throws(() => backups.dir('main', '../../elsewhere'), /isn’t in the list/);
  assert.throws(() => backups.dir('..', first), /isn’t in the list/);
});

test('test versions are offered only to someone who asked for them', () => {
  const releases = [{ tag_name: 'v1.6.0-beta.1', prerelease: true }, { tag_name: 'v1.5.0', prerelease: false }];
  assert.equal(newestRelease(releases, '1.4.0').tag_name, 'v1.5.0');
  assert.equal(newestRelease(releases, '1.4.0', 'test').tag_name, 'v1.6.0-beta.1');
  const updater = {};
  configure(updater, '1.4.0');
  assert.equal(updater.allowPrerelease, false);
  configure(updater, '1.4.0', 'test');
  assert.equal(updater.allowPrerelease, true);
});
