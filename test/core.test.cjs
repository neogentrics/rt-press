'use strict';
// The shared code module (recon-core): the copies under src/main/core are exactly what core.lock says, and the script that takes them
// in only takes a tag. Nothing here reaches for the other repository: it is private, and a test must not need it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..');
const sync = import('../scripts/core-sync.mjs');
const lock = JSON.parse(fs.readFileSync(path.join(root, 'core.lock'), 'utf8'));

test('core: the shared code here is exactly what core.lock says, taken in at a tag', async () => {
  const { verify } = await sync;
  assert.deepEqual(verify(root), []);
  assert.match(lock.tag, /^v\d+\.\d+\.\d+$/);
  assert.match(lock.commit, /^[0-9a-f]{40}$/);
  assert.deepEqual(Object.keys(lock.pieces).sort(), ['align', 'book-file', 'close-guard', 'system-check', 'update-notice', 'whats-new', 'whats-new-notes']);
  assert.deepEqual(Object.keys(lock.pieces['update-notice'].files), ['update-notice.css', 'update-notice.js']);
});

test('core: an edited, missing or added file is caught', async () => {
  const { INTO, LOCK, verify } = await sync;
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'core-drift-'));
  try {
    fs.cpSync(path.join(root, INTO), path.join(copy, INTO), { recursive: true });
    for (const f of [LOCK, 'package.json']) fs.cpSync(path.join(root, f), path.join(copy, f));
    assert.deepEqual(verify(copy), [], 'the copy starts clean');
    const file = path.join(copy, INTO, 'update-notice', 'update-notice.js');
    const original = fs.readFileSync(file);
    fs.writeFileSync(file, Buffer.concat([original, Buffer.from(' ')]));
    assert.ok(verify(copy).some((p) => /update-notice\.js was changed here/.test(p)));
    fs.rmSync(file);
    assert.ok(verify(copy).some((p) => /update-notice\.js is missing/.test(p)));
    fs.writeFileSync(file, original);
    const added = path.join(copy, INTO, 'update-notice', 'mine.js');
    fs.writeFileSync(added, 'x');
    assert.ok(verify(copy).some((p) => p.includes(`update-notice/mine.js isn’t in ${LOCK}`)));
    fs.rmSync(added);
    assert.deepEqual(verify(copy), []);
  } finally {
    fs.rmSync(copy, { recursive: true, force: true });
  }
});

test('core: the script only takes a tag, never a branch', async () => {
  const { sync: take } = await sync;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'core-script-'));
  try {
    assert.throws(() => take({ root: dir, tag: 'main', source: dir }), /isn’t a tag like v1\.2\.3/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the card is in the page\'s styles and the window wires it, and no bar is drawn for a new version', () => {
  assert.match(fs.readFileSync(path.join(root, 'src/renderer/style.css'), 'utf8'), /@import '\.\.\/main\/core\/update-notice\/update-notice\.css'/);
  const app = fs.readFileSync(path.join(root, 'src/renderer/app.js'), 'utf8');
  assert.match(app, /createUpdateNotice\(\{[\s\S]*dotTarget: \(\) => document\.getElementById\('tb-help'\)/);
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'src/renderer/updates.js'), 'utf8'), /update-bar|updateBar/);
});
