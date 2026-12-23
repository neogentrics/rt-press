'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { EventEmitter } = require('node:events');
const { Updater, compareVersions, configure, isNewer, newestRelease } = require('../src/main/updater');
const pkg = require('../package.json');

test('versions compare numerically, not as text', () => {
  assert.equal(isNewer('0.0.2', '0.0.1'), true);
  assert.equal(isNewer('v0.10.0', '0.9.0'), true);
  assert.equal(isNewer('0.0.1', '0.0.1'), false);
  assert.equal(isNewer('0.0.1', '0.1.0'), false);
});

test('test builds count: a newer alpha is newer, a beta beats an alpha, and the release beats them all', () => {
  assert.equal(isNewer('0.1.0-alpha.1', '0.1.0-alpha.0'), true);
  assert.equal(isNewer('0.1.0-alpha.10', '0.1.0-alpha.9'), true);
  assert.equal(isNewer('1.0.0-beta.1', '0.1.0-alpha.3'), true);
  assert.equal(isNewer('1.0.0', '1.0.0-beta.2'), true);
  assert.equal(isNewer('1.0.0-beta.2', '1.0.0'), false);
  assert.equal(isNewer('0.1.0-alpha.0', '0.1.0-alpha.0'), false);
  assert.deepEqual(['1.0.0', '0.1.0-alpha.0', '1.0.0-beta.1', '0.2.0'].sort(compareVersions), ['0.1.0-alpha.0', '0.2.0', '1.0.0-beta.1', '1.0.0']);
});

test('nothing is checked outside a packaged app, and a check says it is off', async () => {
  const seen = [];
  const updater = new Updater((status) => seen.push(status));
  assert.deepEqual(await updater.check(), { state: 'off' });
  assert.equal(updater.installNow(), false);
  assert.deepEqual(seen, []);
});

test('turning off "look for new versions by itself" stops the checks the app makes on its own, not the ones a person asks for', async () => {
  let allowed = false;
  const updater = new Updater(() => {}, { autoCheck: () => allowed });
  let asked = 0;
  updater.check = async () => { asked += 1; return { state: 'current' }; };
  assert.deepEqual(await updater.checkByItself(), { state: 'off' });
  assert.equal(asked, 0);
  allowed = true;
  await updater.checkByItself();
  assert.equal(asked, 1);
});

test('the release files describe every version as "latest", which is what the updater reads', () => {
  assert.equal(pkg.build.publish[0].channel, 'latest');
});

// electron-updater's own choosing of a release, with Press's settings, against a made-up list of releases, newest first as GitHub
// lists them. Nothing goes to the network.
test('an installed Windows app or AppImage finds the next test build, then the release, and a finished release is never moved to a beta', async (t) => {
  const { GitHubProvider } = require('electron-updater/out/providers/GitHubProvider');
  const { HttpError } = require('builder-util-runtime');
  const found = async (current, tags, platform) => {
    const settings = {};
    configure(settings, current);
    const entries = tags.map((tag) => `<entry><link href="https://github.com/neogentrics/rt-press/releases/tag/${tag}"/><title>${tag}</title><content>x</content></entry>`);
    const executor = {
      request: async ({ path }) => {
        if (path.endsWith('.atom')) return `<feed xmlns="http://www.w3.org/2005/Atom">${entries.join('')}</feed>`;
        // GitHub's "latest" is the newest release that isn't a pre-release.
        if (path.endsWith('/releases/latest')) return JSON.stringify({ tag_name: tags.find((tag) => !tag.includes('-')) });
        // Press's releases carry only the latest*.yml files.
        const file = /\/download\/([^/]+)\/(latest(?:-linux)?\.yml)$/.exec(path);
        if (!file) throw new HttpError(404);
        return `version: ${file[1].slice(1)}\nfiles:\n  - url: a\n    sha512: x\n    size: 1\npath: a\nsha512: x\n`;
      },
    };
    const provider = new GitHubProvider({ ...pkg.build.publish[0] }, { channel: null, ...settings, currentVersion: current, fullChangelog: false }, { executor, platform });
    return (await provider.getLatestVersion()).version;
  };
  // The library names Linux's file after the processor of the machine it is running on, unless told. Press's Linux builds are
  // for x64, and this test also runs on an Apple silicon Mac.
  const arch = process.env.TEST_UPDATER_ARCH;
  process.env.TEST_UPDATER_ARCH = 'x64';
  t.after(() => {
    if (arch === undefined) delete process.env.TEST_UPDATER_ARCH;
    else process.env.TEST_UPDATER_ARCH = arch;
  });
  for (const platform of ['win32', 'linux']) {
    assert.equal(await found('1.0.0-beta.1', ['v1.0.0-beta.1', 'v0.1.0-alpha.0'], platform), '1.0.0-beta.1');
    assert.equal(await found('1.0.0-beta.1', ['v1.0.0-beta.2', 'v1.0.0-beta.1'], platform), '1.0.0-beta.2');
    assert.equal(await found('1.0.0-beta.2', ['v1.0.0', 'v1.0.0-beta.2'], platform), '1.0.0');
    assert.equal(await found('1.0.0', ['v1.1.0-beta.1', 'v1.0.1', 'v1.0.0'], platform), '1.0.1');
    assert.equal(await found('1.0.0', ['v1.1.0-beta.1', 'v1.0.0'], platform), '1.0.0');
  }
});

// The Mac and the .deb read GitHub's list themselves.
test('the builds that only say a new version exists follow the same rule', () => {
  const list = (...tags) => tags.map((tag) => ({ tag_name: tag, draft: false, prerelease: tag.includes('-') }));
  const newest = (releases, current) => newestRelease(releases, current)?.tag_name;
  assert.equal(newest(list('v1.0.0-beta.2', 'v1.0.0-beta.1', 'v0.1.0-alpha.0'), '1.0.0-beta.1'), 'v1.0.0-beta.2');
  assert.equal(newest(list('v1.0.0', 'v1.0.0-beta.2'), '1.0.0-beta.2'), 'v1.0.0');
  assert.equal(newest(list('v1.1.0-beta.1', 'v1.0.1', 'v1.0.0'), '1.0.0'), 'v1.0.1');
  // A full release marked as a pre-release on GitHub counts as one, and a draft counts for nothing.
  assert.equal(newest([{ tag_name: 'v1.2.0', draft: false, prerelease: true }, ...list('v1.0.0')], '1.0.0'), 'v1.0.0');
  assert.equal(newest([{ tag_name: 'v9.0.0', draft: true, prerelease: false }, ...list('v1.0.0')], '1.0.0'), 'v1.0.0');
  assert.equal(newest(list('v1.1.0-beta.1'), '1.0.0'), undefined);
});

// What electron-updater was seen to do when asked again with the update already downloaded: it says the update is available,
// answers the question, and only afterwards, having looked at the file it has, says it is downloaded.
test('asked again once an update is ready, the answer is still that it is ready, and the window is never told otherwise', async () => {
  const library = new EventEmitter();
  let offered = '1.0.1';
  let finish;
  library.checkForUpdates = async () => {
    const version = offered;
    library.emit('update-available', { version });
    finish = () => library.emit('update-downloaded', { version });
    return { updateInfo: { version } };
  };
  const told = [];
  const updater = new Updater((status) => told.push(`${status.state} ${status.version}`), { version: () => '1.0.0' });
  updater.listen(library);
  Object.assign(updater, { autoUpdater: library, running: true });
  assert.deepEqual(await updater.check(), { state: 'downloading', version: '1.0.1' });
  finish();
  assert.deepEqual(await updater.check(), { state: 'ready', version: '1.0.1' });
  finish();
  assert.deepEqual(told, ['downloading 1.0.1', 'ready 1.0.1', 'ready 1.0.1']);
  // A newer one than the one waiting is a new download, and is said to be.
  offered = '1.0.2';
  assert.deepEqual(await updater.check(), { state: 'downloading', version: '1.0.2' });
  finish();
  assert.equal(told.at(-1), 'ready 1.0.2');
});

test("a computer Press does not support is offered no update, and is told why", async () => {
  const electronPath = require.resolve("electron");
  const real = require.cache[electronPath];
  require.cache[electronPath] = { id: electronPath, filename: electronPath, loaded: true, exports: { app: { isPackaged: true, getVersion: () => "1.0.0" } } };
  try {
    const { Updater } = require("../src/main/updater");
    const updater = new Updater(() => assert.fail("nothing is announced"), { system: () => ({ ok: false, message: "too old" }) });
    updater.start();
    assert.deepEqual(await updater.check(), { state: "unsupported", message: "too old" });
    assert.equal(updater.installNow(), false);
  } finally {
    if (real) require.cache[electronPath] = real; else delete require.cache[electronPath];
  }
});

test("the Linux build has a Fedora package, and its AppImage needs nothing installed by hand", () => {
  const { build } = require("../package.json");
  assert.deepEqual(build.linux.target, ["AppImage", "deb", "rpm"]);
  assert.equal(build.toolsets.appimage, "1.0.3");
  assert.ok(build.rpm.fpm.includes("--rpm-rpmbuild-define=_build_id_links none"));
});
