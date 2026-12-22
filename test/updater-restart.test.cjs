'use strict';
// Restart to update: the app quits first (which asks about a page being edited), and the installer starts only once it has quit.
// Keeping a window open cancels it, so a later ordinary quit neither runs the installer nor reopens the app.
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');

const calls = [];
const app = {
  quit: () => calls.push('quit'),
  releaseSingleInstanceLock: () => calls.push('release'),
  getVersion: () => '1.9.0',
};
// Under plain Node there is no Electron to ask: the stand-in stays in place for the whole file.
const load = Module._load;
Module._load = function (id, ...rest) { return id === 'electron' ? { app, net: {} } : load.call(this, id, ...rest); };
const { Updater } = require('../src/main/updater.js');

function ready() {
  calls.length = 0;
  const updater = new Updater(() => {}, { version: () => '1.9.0' });
  updater.autoUpdater = { quitAndInstall: (silent, run) => calls.push(`install ${silent} ${run}`) };
  updater.status = { state: 'ready', version: '9.9.9' };
  return updater;
}
const tick = () => new Promise((resolve) => setImmediate(resolve));

test('choosing Restart to update only quits; the installer waits for the quit', async () => {
  const updater = ready();
  assert.equal(updater.installNow(), true);
  await tick();
  assert.deepEqual(calls, ['quit']);
  updater.installAfterQuit();
  assert.deepEqual(calls, ['quit', 'release', 'install true true']);
});

test('keeping a window open cancels the restart: a later quit is an ordinary quit', async () => {
  const updater = ready();
  updater.installNow();
  await tick();
  updater.cancelRestart();
  updater.installAfterQuit();
  assert.deepEqual(calls, ['quit']);
});

test('Restart to update works again after it was cancelled', async () => {
  const updater = ready();
  updater.installNow();
  await tick();
  updater.cancelRestart();
  assert.equal(updater.installNow(), true);
  await tick();
  assert.deepEqual(calls, ['quit', 'quit']);
  updater.installAfterQuit();
  assert.deepEqual(calls, ['quit', 'quit', 'release', 'install true true']);
});

test('asking twice quits once, and an ordinary quit never calls Restart to update', async () => {
  const updater = ready();
  updater.installNow();
  updater.installNow();
  await tick();
  assert.deepEqual(calls, ['quit']);
  ready().installAfterQuit();
  assert.deepEqual(calls, []);
});

test.after(() => { Module._load = load; });

test('if the update library can’t be loaded, the app still starts and falls back to telling of a new version', () => {
  const [realTimeout, realInterval, realAppImage] = [global.setTimeout, global.setInterval, process.env.APPIMAGE];
  const stand = Module._load;
  Module._load = function (id, ...rest) {
    if (id === 'electron-updater') throw new Error('Cannot find module');
    return id === 'electron' ? { app: { ...app, isPackaged: true, prependListener: () => {} }, net: {} } : load.call(this, id, ...rest);
  };
  global.setTimeout = () => ({ unref() {} });
  global.setInterval = () => ({ unref() {} });
  process.env.APPIMAGE = '/tmp/x.AppImage';
  try {
    const updater = new Updater(() => {}, { version: () => '1.9.0' });
    // Only where a copy could update itself (Windows installed, Linux AppImage) does it try the library at all.
    if (process.platform === 'linux' || process.platform === 'win32') {
      assert.doesNotThrow(() => updater.start());
      assert.equal(updater.autoUpdater, null);
      assert.equal(updater.running, true);
    }
  } finally {
    [global.setTimeout, global.setInterval, Module._load] = [realTimeout, realInterval, stand];
    if (realAppImage === undefined) delete process.env.APPIMAGE; else process.env.APPIMAGE = realAppImage;
  }
});
