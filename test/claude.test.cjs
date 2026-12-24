'use strict';
// Connect Claude: what it lets in, what it refuses, and that nothing changes until the writer accepts.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { Claude } = require('../src/main/claude');
const { TOOLS, askApp, respond } = require('../src/main/claude/bridge');
const { addToDesktop, inDesktop, removeFromDesktop, serverEntry } = require('../src/main/claude/setup');
const { writeHelper } = require('../src/main/claude/helper');
const { Session } = require('../src/main/press/session');
const { openStore } = require('../src/main/press/store');
const { writeDocx } = require('./helpers/docx.cjs');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rtpress-claude-test-'));
const opened = [];
const made = [];
test.after(() => {
  for (const claude of made) claude.close();
  for (const session of opened) session.close();
  fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5 });
});

function book(name) {
  const dir = path.join(scratch, name);
  fs.mkdirSync(dir);
  for (let i = 1; i <= 2; i += 1) writeDocx(dir, `Chapter ${i}.docx`, [{ text: `Chapter ${i}: The Kettle ${i}` }, { text: `The kettle of chapter ${i} was blue. The cat was blue too.` }]);
  const session = new Session({ store: openStore(path.join(scratch, `${name}-project`)), workDir: path.join(scratch, 'work'), fontFolder: scratch });
  opened.push(session);
  session.importFolder(dir);
  return session;
}

// The window's side of what a person does, as far as these tests go.
const appFor = (session) => ({ session: () => session, editing: async () => false, backUp: () => {}, summary: () => ({ app: 'RT Press' }), keepPage: () => ({ ok: true }) });

function connector(session, name, app = appFor(session)) {
  const told = [];
  const claude = new Claude({ dir: path.join(scratch, `${name}-app`), app, send: (channel, data) => told.push({ channel, data }), exe: '/opt/press', bridge: '/opt/bridge.js', installable: () => ({ ok: true }), desktopFiles: () => [], findCode: () => null, platform: 'linux' });
  made.push(claude);
  return { claude, told, call: (tool, args) => claude.server.handle(tool, args) };
}

const chapter = (session) => session.book.sections.find((s) => s.type === 'chapter');

test('it is off until turned on; then the choice in Preferences holds unless a book has its own', async () => {
  const session = book('off');
  const { claude, call } = connector(session, 'off');
  await assert.rejects(call('get_book'), /hasn’t let Claude/);
  assert.equal(claude.server.running, false);
  await claude.setOn(true);
  assert.equal(claude.server.running, true);
  assert.equal(claude.state().level, 'full');
  claude.setLevel('off');
  await assert.rejects(call('get_book'), /hasn’t let Claude/);
  claude.setLevel('read');
  const got = await call('get_book');
  assert.equal(got.you_may, 'read');
  assert.equal(got.pages_in_order.every((p) => p.can_change_words === false), true);
  await assert.rejects(call('suggest_edit', { id: chapter(session).id, old_text: 'was blue too', new_text: 'was red too' }), /hasn’t let Claude/);
  claude.setLevel('suggest');
  await assert.rejects(call('edit_text', { id: chapter(session).id, old_text: 'was blue too', new_text: 'was red too' }), /hasn’t let Claude/);
  await assert.rejects(call('set_settings', { settings: { paper: 'black-cream' } }), /hasn’t let Claude/);
  claude.setLevel('');
  assert.equal(claude.state().level, 'full');
  claude.setAll('read');
  assert.equal(claude.state().level, 'read');
  await claude.setOn(false);
  await assert.rejects(call('get_book'), /hasn’t let Claude/);
});

test('allowed to use Press, Claude changes the book itself, each change of words can be put back, and nothing deletes', async () => {
  const session = book('full');
  const { claude, call, told } = connector(session, 'full');
  await claude.setOn(true);
  const { id } = chapter(session);
  const before = (await call('read_text', { id })).text;
  await call('edit_text', { id, old_text: 'The cat was blue too.', new_text: 'The cat was ginger.' });
  assert.match((await call('read_text', { id })).text, /ginger/);
  assert.equal(told.at(-1).data.changed, true);
  const { changes } = await call('put_back');
  await call('put_back', { id: changes[0].id });
  assert.equal((await call('read_text', { id })).text, before);
  await call('set_details', { details: { title: 'The Kettle' } });
  await call('set_details', { details: { author: 'Pat Example' } });
  assert.equal(session.details.title, 'The Kettle', 'what isn’t given stays');
  assert.equal(session.details.author, 'Pat Example');
  await call('set_settings', { settings: { author_line: 'by' } });
  await call('set_settings', { settings: { paper: 'black-cream' } });
  assert.equal(session.settings.author_line, 'by', 'what isn’t given stays');
  assert.equal(session.settings.paper, 'black-cream');
  await assert.rejects(call('set_settings', { settings: { paper: 'papyrus' } }), /./);
  const added = await call('add_page', { kind: 'dedication', text: 'For the cat.' });
  assert.equal((await call('read_text', { id: added.id })).text, 'For the cat.');
  await call('rename_page', { id, title: 'The Blue Kettle' });
  assert.equal(chapter(session).title, 'The Blue Kettle');
  const second = session.book.sections.filter((s) => s.type === 'chapter')[1].id;
  const moved = await call('move_page', { id: second, places: -1 });
  assert.ok(moved.order.findIndex((p) => p.id === second) < moved.order.findIndex((p) => p.id === id));
  assert.equal((await call('replace_all', { find: 'kettle', replace_with: 'pot' })).replaced > 0, true);
  assert.equal(TOOLS.some((t) => /delete|remove|clear|leave_out/.test(t.name)), false);
  const options = await call('get_options');
  assert.ok(options.sites.length && options.page_kinds_to_add.length);
});

test('a suggestion waits; accepting changes the words and they can be put back', async () => {
  const session = book('suggest');
  const { claude, call, told } = connector(session, 'suggest');
  await claude.setOn(true);
  claude.setLevel('suggest');
  const { id } = chapter(session);
  const read = await call('read_text', { id });
  assert.equal(read.can_change_words, true);
  await assert.rejects(call('suggest_edit', { id, old_text: 'blue', new_text: 'red' }), /more than once/);
  await assert.rejects(call('suggest_edit', { id, old_text: 'was green', new_text: 'red' }), /aren’t there/);
  await call('suggest_edit', { id, old_text: 'The cat was blue too.', new_text: 'The cat was ginger.', reason: 'Cats are rarely blue.' });
  assert.equal((await call('read_text', { id })).text, read.text, 'nothing changes by suggesting');
  assert.equal(claude.state().waiting, 1);
  assert.equal(told.at(-1).data.suggested, true);
  const [waiting] = claude.list().suggestions;
  assert.equal(waiting.stale, false);
  claude.answer('accept', waiting.id);
  assert.match((await call('read_text', { id })).text, /The cat was ginger\./);
  assert.equal(session.book.edited, true, 'it counts as a correction, as one typed here does');
  const [accepted] = claude.list().suggestions;
  assert.equal(accepted.canPutBack, true);
  claude.answer('putBack', accepted.id);
  assert.equal((await call('read_text', { id })).text, read.text);
});

test('a suggestion whose words have since changed is not accepted', async () => {
  const session = book('stale');
  const { claude, call } = connector(session, 'stale');
  await claude.setOn(true);
  claude.setLevel('suggest');
  const { id } = chapter(session);
  await call('suggest_edit', { id, old_text: 'The cat was blue too.', new_text: 'The cat was ginger.' });
  session.editPage(id, { text: 'Something else altogether.' });
  const [waiting] = claude.list().suggestions;
  assert.equal(waiting.stale, true);
  assert.throws(() => claude.answer('accept', waiting.id), /changed since/);
  claude.answer('reject', waiting.id);
  assert.equal(claude.state().waiting, 0);
});

test('words for the cover are suggested whole, and only take effect when accepted', async () => {
  const session = book('cover');
  const { claude, call } = connector(session, 'cover');
  await claude.setOn(true);
  claude.setLevel('suggest');
  await assert.rejects(call('suggest_cover_text', { field: 'design', text: 'x' }), /field is one of/);
  await assert.rejects(call('suggest_cover_text', { field: 'headline', text: 'x'.repeat(201) }), /at most 200/);
  await call('suggest_cover_text', { field: 'blurb', text: 'A kettle, a cat, and a long night.' });
  assert.equal(session.cover.blurb, '');
  claude.answer('accept', claude.list().suggestions[0].id);
  assert.equal(session.cover.blurb, 'A kettle, a cat, and a long night.');
});

test('a book from a locked file is never let in', async () => {
  const session = book('locked');
  const { claude, call } = connector(session, 'locked');
  await claude.setOn(true);
  session.store.set('sealed', true);
  assert.equal(claude.state().level, 'off');
  assert.equal(claude.state().locked, true);
  await assert.rejects(call('get_book'), /locked with a password/);
  assert.throws(() => claude.setLevel('read'), /password/);
});

test('the helper reaches the running app only with its key, and says so when the app is closed', async () => {
  const session = book('helper');
  const { claude } = connector(session, 'helper');
  await claude.setOn(true);
  claude.setLevel('read');
  const ask = (name, args) => askApp(claude.dir, name, args);
  const reply = await respond({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_book', arguments: {} } }, ask);
  assert.equal(reply.result.isError, undefined);
  assert.match(reply.result.content[0].text, /pages_in_order/);
  const info = JSON.parse(fs.readFileSync(path.join(claude.dir, 'connector.json'), 'utf8'));
  fs.writeFileSync(path.join(claude.dir, 'connector.json'), JSON.stringify({ ...info, token: 'wrong' }));
  await assert.rejects(ask('get_book', {}), /isn’t reachable/);
  claude.close();
  await assert.rejects(ask('get_book', {}), /isn’t reachable/);
  const unknown = await respond({ id: 2, method: 'tools/call', params: { name: 'delete_book' } }, ask);
  assert.equal(unknown.result.isError, true);
  assert.deepEqual(TOOLS.map((t) => t.name).sort(), Object.keys(require('../src/main/claude/tools').TOOLS).sort(), 'every tool offered is one the app answers');
});

test('Claude Desktop’s settings keep everything else, with a copy from before', async () => {
  const file = path.join(scratch, 'claude_desktop_config.json');
  const before = `${JSON.stringify({ theme: 'dark', mcpServers: { other: { command: 'x' } } }, null, 2)}\n`;
  fs.writeFileSync(file, before);
  const entry = serverEntry({ exe: '/opt/press', bridge: '/opt/bridge.js', dir: '/data', platform: 'linux' });
  addToDesktop([file], entry);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { theme: 'dark', mcpServers: { other: { command: 'x' }, 'rt-press': entry } });
  assert.equal(fs.readFileSync(`${file}.before-rt-press`, 'utf8'), before);
  assert.equal(inDesktop([file]), true);
  removeFromDesktop([file]);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), JSON.parse(before));
  const windows = serverEntry({ exe: 'C:\\press.exe', bridge: 'b', dir: 'C:\\data', platform: 'win32', env: { SystemRoot: 'C:\\Windows' } });
  assert.match(windows.command, /powershell\.exe$/);
  const helpers = path.join(scratch, 'helpers');
  await writeHelper(helpers);
  assert.match(fs.readFileSync(path.join(helpers, 'claude-helper.ps1'), 'utf8'), /RT Press/);
  assert.match(fs.readFileSync(path.join(helpers, 'claude-helper.json'), 'utf8'), /get_book/);
});
