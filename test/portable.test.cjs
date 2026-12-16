'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { canSelfUpdate, isPortable } = require('../src/main/updater');
const { launchPathFor, sharedFolder } = require('../src/main/installed');
const pkg = require('../package.json');

const env = { PORTABLE_EXECUTABLE_DIR: 'D:\\', PORTABLE_EXECUTABLE_FILE: 'D:\\RTPress-1.2.0-Portable.exe', APPDATA: 'C:\\Users\\a\\AppData\\Roaming' };

test('the portable build has the suite\u2019s file name, and the release workflow publishes it', () => {
  assert.ok(pkg.build.win.target.includes('portable'));
  assert.equal(pkg.build.portable.artifactName, 'RTPress-${version}-Portable.exe');
  assert.match(pkg.scripts['dist:win'], /--win nsis portable/);
  const workflow = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'release.yml'), 'utf8');
  assert.ok(workflow.includes('release/RTPress-*-Portable.exe'));
  assert.ok(workflow.includes('.sha256'));
});

test('a portable copy is known by its environment, and never updates itself', () => {
  assert.equal(isPortable(env, 'win32'), true);
  assert.equal(isPortable({}, 'win32'), false);
  assert.equal(isPortable(env, 'linux'), false);
  assert.equal(canSelfUpdate(env, 'win32'), false);
  assert.equal(canSelfUpdate({}, 'win32'), true);
});

test('a portable copy is found by the .exe it runs from, and keeps its data where an installed one does', () => {
  assert.equal(launchPathFor({ platform: 'win32', execPath: 'C:\\Temp\\x\\RT Press.exe', env }), env.PORTABLE_EXECUTABLE_FILE);
  assert.equal(sharedFolder({ env, platform: 'win32', home: 'C:\\Users\\a', packaged: true }), sharedFolder({ env: { APPDATA: env.APPDATA }, platform: 'win32', home: 'C:\\Users\\a', packaged: true }));
});
