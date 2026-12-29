'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { collectCommands, commandList, menuTemplate, runCommand } = require('../src/main/menu');

const sent = [];
const make = (options = {}) => menuTemplate({ send: (name) => sent.push(name), version: '1.2.3', platform: 'linux', ...options });
const labels = (menu) => menu.submenu.filter((i) => i.type !== 'separator').map((i) => i.label);
const named = (template, label) => template.find((m) => m.label?.replace('&', '') === label);

test('the menus are File, Edit, View and Help, each short', () => {
  const template = make();
  assert.deepEqual(template.map((m) => m.label.replace('&', '')), ['File', 'Edit', 'View', 'Help']);
  for (const menu of template) assert.ok(menu.submenu.length <= 20, `${menu.label} has ${menu.submenu.length} items`);
});

test('Help is in the suite\'s order, with the version on About', () => {
  assert.deepEqual(labels(named(make(), 'Help')), ['Help Center', 'Tutorial', 'Keyboard Shortcuts', 'Check for Updates…', 'What’s New', 'Report a Problem', 'About RT Press 1.2.3']);
  assert.equal(named(make(), 'Help').submenu[0].accelerator, 'F1');
});

test('an update that is ready turns Check for Updates into Restart to Update', () => {
  let installed = 0;
  const template = make({ state: { update: { state: 'ready', version: '1.3.0' } }, actions: { installUpdate: () => { installed += 1; } } });
  assert.deepEqual(labels(named(template, 'Help'))[3], 'Restart to Update (1.3.0)');
  named(template, 'Help').submenu[3].click();
  assert.equal(installed, 1);
});

test('on a Mac there is an app menu with About and Preferences, and a Window menu', () => {
  const template = make({ platform: 'darwin' });
  assert.equal(template[0].label, 'RT Press');
  assert.ok(labels(template[0]).includes('Preferences…'));
  assert.ok(template.some((m) => m.role === 'windowMenu'));
  assert.equal(labels(named(template, 'File')).includes('Preferences…'), false);
});

test('Preferences is Ctrl+, and Go to is Ctrl+K; nothing reloads the window', () => {
  const commands = collectCommands(make());
  assert.equal(commands.get('preferences').accelerator, 'Ctrl+,');
  assert.equal(commands.get('go-to').accelerator, 'CmdOrCtrl+K');
  assert.equal(JSON.stringify(make()).includes('reload'), false);
});

test('every command in the menus can be run by name, and what can\'t be used now does nothing', () => {
  sent.length = 0;
  const empty = collectCommands(make({ state: {} }));
  assert.deepEqual([...empty.keys()], ['new-book', 'new-picture-book', 'open-book', 'import-story-tracker', 'send-back', 'import-chapters', 'book-details', 'book-pages', 'build', 'save-pdf', 'send-desk', 'export-cover', 'export-template', 'save-ebook', 'export-docx', 'export-md', 'export-html', 'export-txt', 'export-narration', 'export-audio-cover', 'backup-now', 'close-book', 'preferences', 'find-text', 'find-next', 'replace-text', 'go-to', 'command-palette', 'claude', 'first-spread', 'previous-spread', 'next-spread', 'last-spread', 'preview-zoom-in', 'preview-zoom-out', 'preview-fit', 'preview-one', 'preview-two', 'help-center', 'tutorial', 'keyboard-shortcuts', 'check-updates', 'whats-new', 'report-problem', 'about']);
  assert.equal(empty.get('next-spread').path, 'View › Pages');
  assert.equal(runCommand(empty, 'build'), false, 'there is no book');
  assert.equal(runCommand(empty, 'import-chapters'), true);
  assert.equal(runCommand(empty, 'nonsense'), false);
  assert.equal(runCommand(empty, { not: 'a string' }), false);
  const ready = collectCommands(make({ state: { hasBook: true, canSave: true } }));
  assert.equal(runCommand(ready, 'build'), true);
  assert.equal(runCommand(ready, 'save-pdf'), true);
  assert.deepEqual(sent, ['import-chapters', 'build', 'save-pdf']);
  assert.equal(commandList(ready).some((c) => 'click' in c), false, 'the window is not handed the actions');
});

test('File lists the books opened before, and Close Book is off on the start screen', () => {
  sent.length = 0;
  const file = named(make({ state: { atStart: true, recents: [{ id: 'main', title: 'Salt & Stone' }] } }), 'File');
  const recent = file.submenu.find((i) => i.label === 'Open Recent');
  // Clear Recent follows the books, after a line; it empties the list and deletes no book.
  assert.deepEqual(recent.submenu.map((i) => i.label ?? i.type), ['Salt && Stone', 'separator', 'Clear Recent']);
  recent.submenu[0].click();
  recent.submenu[2].click();
  assert.deepEqual(sent, ['open-recent:main', 'clear-recent']);
  assert.equal(file.submenu.find((i) => i.id === 'close-book').enabled, false);
  const open = collectCommands(make({ state: { hasBook: true } }));
  assert.equal(open.get('close-book').accelerator, 'CmdOrCtrl+W');
  assert.equal(open.get('close-book').enabled, true);
  assert.deepEqual(named(make(), 'File').submenu.find((i) => i.label === 'Open Recent').submenu, [{ label: 'No books yet', enabled: false }]);
});

test('this version has notes for the What’s new window, with the few plain points first', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { due } = require('../src/main/core/whats-new-notes/notes.js');
  const changelog = fs.readFileSync(path.join(__dirname, '..', 'CHANGELOG.md'), 'utf8');
  const current = require('../package.json').version;
  const after = due({ changelog, current, seen: '2.3.0' });
  assert.equal(after.notes.versions[0], current);
  assert.ok(after.notes.versions.length > 1 && after.notes.versions.length <= 4, 'the versions since, at most four');
  assert.ok(after.notes.entries.every((entry) => entry.points.length > 0));
  assert.equal(after.remember, current);
  assert.equal(due({ changelog, current, fresh: true }).notes, null, 'nothing on a first run');
});
