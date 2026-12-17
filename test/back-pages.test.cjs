'use strict';
// Pages kept for the back of new books: added once to a book that is new here, never over a page the book has, never twice.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { AppSettings, cleanSettings } = require('../src/main/app-settings');
const { Session } = require('../src/main/press/session');
const { openStore } = require('../src/main/press/store');
const { writeDocx } = require('./helpers/docx.cjs');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rtpress-back-pages-'));
const opened = [];
test.after(() => {
  for (const session of opened) session.close();
  fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5 });
});
function folder(name, words) {
  const dir = path.join(scratch, name);
  fs.mkdirSync(dir);
  for (let i = 1; i <= 3; i += 1) writeDocx(dir, `Chapter ${i}.docx`, [{ text: `Chapter ${i}: ${words} ${i}` }, { text: `Here the ${words} of chapter ${i} goes on for long enough to be told from any other book.` }]);
  return dir;
}
const kept = [
  { kind: 'also-by', title: 'Also by A. Writer', text: 'The First Kettle\n\nThe Second Kettle' },
  { kind: 'other', title: 'Thank you', text: 'If you liked it, tell someone.' },
];
function session() {
  const prefs = { backPages: kept };
  const made = new Session({ store: openStore(path.join(scratch, `project-${opened.length}`)), workDir: path.join(scratch, 'work'), fontFolder: scratch, prefs: () => prefs });
  opened.push(made);
  return { s: made, prefs };
}
const backOf = (s) => s.book.sections.filter((x) => x.type === 'matter' && !x.generated).map((x) => [x.kind, x.title, x.placement]);

test('a new book gets the pages kept for new books, at the back, and the notes say so', () => {
  const { s } = session();
  s.importFolder(folder('kettles', 'kettle'));
  assert.deepEqual(backOf(s), [['also-by', 'Also by A. Writer', 'back'], ['other', 'Thank you', 'back']]);
  assert.match(s.report.warnings.join('\n'), /from your pages for new books in Preferences: Also by A\. Writer, Thank you/);
});

test('reading the same book again neither adds them twice nor brings back one that was taken out', () => {
  const { s } = session();
  const dir = folder('ladders', 'ladder');
  s.importFolder(dir);
  s.removePage(s.book.sections.find((x) => x.kind === 'other').id);
  s.importFolder(dir, { confirmed: true });
  assert.deepEqual(backOf(s).map(([kind]) => kind), ['also-by']);
});

test('a page the book already has is left as the book has it', () => {
  const { s } = session();
  const book = { sections: [{ type: 'chapter', id: 'one', title: 'One', document: { type: 'doc', content: [] } }, { type: 'matter', id: 'theirs', kind: 'also-by', placement: 'back', title: 'Also by someone else', document: { type: 'doc', content: [] } }], schema: 1, id: 'b', title: 'B', language: 'en', source: { type: 'files' } };
  const out = s.withSavedPages(book, { warnings: [] }, [kept[0]], 'en');
  assert.equal(out.book, book);
  assert.deepEqual(out.report, { warnings: [] });
});

test('only a back page with words can be kept', () => {
  const { s, prefs } = session();
  prefs.backPages = [];
  s.importFolder(folder('barrels', 'barrel'));
  const dedication = s.addPage('dedication').page;
  assert.match(s.pageForNewBooks(dedication).error, /Also By, a Stay Connected/);
  const empty = s.addPage('stay-connected').page;
  assert.match(s.pageForNewBooks(empty).error, /no words yet/);
  s.editPage(empty, { text: 'Write to the lighthouse.' });
  assert.deepEqual(s.pageForNewBooks(empty), { kind: 'stay-connected', title: 'Stay Connected', text: 'Write to the lighthouse.' });
});

test('the list is kept with the app’s settings, and what makes no sense is dropped', () => {
  const settings = new AppSettings(path.join(scratch, 'settings'));
  assert.deepEqual(settings.values.backPages, []);
  settings.save({ backPages: [...kept, { kind: 'chapter', title: 'no', text: 'no' }, null] });
  assert.deepEqual(new AppSettings(path.join(scratch, 'settings')).values.backPages, kept);
  assert.deepEqual(cleanSettings({ backPages: 'nonsense' }).backPages, []);
});
