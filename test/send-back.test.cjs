'use strict';
// A book from RT Story Tracker, corrected here and sent back.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { strToU8, zipSync } = require('fflate');
const { Session } = require('../src/main/press/session');
const { openStore } = require('../src/main/press/store');
const { openZip } = require('../src/main/import/zip');
const { restored, toText, fromText } = require('../src/shared/page-text');

const text = (words) => ({ type: 'paragraph', content: [{ type: 'text', text: words }] });
const table = { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [text('Watch')] }] }] };

function rtbook(dir, words) {
  const json = { format: 1, id: 'b1', title: 'The Lantern', details: { dedication: 'For the keeper.' }, sections: [
    { type: 'chapter', id: 'c1', title: 'One', document: { type: 'doc', content: [text(words), table] } },
    { type: 'chapter', id: 'c2', title: 'Two', document: { type: 'doc', content: [text('Unchanged.')] } },
  ] };
  const file = path.join(dir, `${words.length}.rtbook`);
  fs.writeFileSync(file, zipSync({ 'book.json': strToU8(JSON.stringify(json)) }));
  return file;
}

function open() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rtpress-back-'));
  const session = new Session({ store: openStore(path.join(dir, 'project')), workDir: path.join(dir, 'work'), fontFolder: path.join(dir, 'fonts') });
  assert.ok(!session.openFile(rtbook(dir, 'The lamp was lite.'), { confirmed: true }).error);
  return { dir, session };
}

test('a table keeps its place while the words round it are corrected, and goes if its line is taken out', () => {
  const before = { type: 'doc', content: [text('A.'), table, text('B.')] };
  const shown = toText(before);
  assert.match(shown, /\[Table 1: Watch\]/);
  assert.deepEqual(restored(fromText(shown.replace('A.', 'Ay.')), before).content[1], table);
  assert.equal(restored(fromText('Only words.'), before).content.length, 1);
});

test('only the corrected chapter goes back, with what it was, and the pages made from the details stay read-only', () => {
  const { dir, session } = open();
  assert.equal(session.state().returnable, true);
  assert.equal(session.book.sections.find((s) => s.id === 'source-dedication') && session.readPage('source-dedication').editable, false);
  const row = session.state().pages.find((p) => p.id === 'st-c1');
  assert.deepEqual([row.editable, row.removable], [true, false]);
  const page = session.readPage('st-c1');
  assert.equal(page.editable, true);
  const result = session.editPage('st-c1', { text: page.text.replace('lite', 'lit') });
  assert.ok(!result.error, result.error);
  const file = path.join(dir, 'back.rtbook');
  assert.deepEqual(session.writeReturn(file, 'Check chapter one.'), { book_id: 'b1', title: 'The Lantern', changed: 1 });
  const back = JSON.parse(openZip(file, 'file')(['book.json']).get('book.json'));
  assert.deepEqual(back.sections.map((s) => s.id), ['c1']);
  assert.match(JSON.stringify(back.sections[0].document), /lit\./);
  assert.match(JSON.stringify(back.return.base[0].document), /lite\./);
  assert.equal(back.sections[0].document.content[1].type, 'table');
  assert.equal(back.return.note, 'Check chapter one.');
});

test('the book is marked as out until it comes again, and that copy is taken without asking about the corrections', () => {
  const { dir, session } = open();
  session.editPage('st-c1', { text: 'The lamp was lit.' });
  assert.equal(session.openFile(rtbook(dir, 'The lamp was lit!'), {}).confirm, 'corrections');
  session.markSentBack('note');
  assert.equal(session.state().sentBack.note, 'note');
  const again = session.openFile(rtbook(dir, 'The lamp was lit!!'), {});
  assert.ok(!again.confirm && !again.error, JSON.stringify(again.confirm ?? again.error));
  assert.equal(session.state().sentBack, null);
});

test('RT Author Desk is told about a finished book only, with nothing of its words', async () => {
  const { session } = open();
  assert.match(session.finished().error, /Build the book first/);
  session.last = { ok: true, ready: true, pages: 120, builtAt: '2026-12-24T10:00:00.000Z' };
  const made = session.finished();
  assert.deepEqual([made.book_id, made.title, made.pages, made.date], ['b1', 'The Lantern', 120, '2026-12-24']);
  assert.doesNotMatch(JSON.stringify(made), /lamp/);
  session.markSentBack('');
  assert.match(session.finished().error, /out for re-editing/);
  const { Linking } = require('../src/main/linking');
  const link = Object.create(Linking.prototype);
  Object.assign(link, { server: { found: async () => [{ id: 'rt-author-desk' }], recordMade: async () => { throw Object.assign(new Error('x'), { code: 'unknown_method' }); } }, load: () => ({ 'rt-author-desk': { key: 'k' } }) });
  assert.match((await link.sendFinished(made)).error, /can’t take a finished book yet/);
});

test('App Link says in plain words why a book did not go', async () => {
  const { Linking } = require('../src/main/linking');
  const link = (sendBack, links = { 'rt-story-tracker': { key: 'k' } }) => {
    const made = Object.create(Linking.prototype);
    Object.assign(made, { server: { found: async () => [{ id: 'rt-story-tracker' }], sendBack }, load: () => links });
    return made.sendBook({});
  };
  assert.deepEqual(await link(async () => ({ ok: true })), { ok: true });
  assert.match((await link(async () => { throw Object.assign(new Error('x'), { code: 'unknown_method' }); })).error, /can’t take a book back yet/);
  assert.match((await link(async () => ({}), {})).error, /Link RT Story Tracker first/);
});
