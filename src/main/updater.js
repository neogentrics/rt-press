'use strict';
// Update checks against this project's GitHub Releases, from RT Author Desk (cc3c19e; it began in RT Story Tracker), where test
// builds count: while the app is before 1.0.0 every release is a pre-release (0.1.0-alpha.1, ...), so an installed test build looks
// at pre-releases too, and a newer test build is a newer version.
//  - Installed Windows app and Linux AppImage: the update downloads in the background, then "Restart to update".
//  - Mac (the app isn't signed yet), the Linux .deb and the Windows portable .exe don't replace themselves, so they're told a new version exists
//    and given the download page.
// Loaded when first used: under plain Node, requiring 'electron' goes looking for the program, so unit tests mustn't.
const electron = () => require('electron');
const { safeLogger } = require('./crash-guard');
const { checkSystem } = require('./core/system-check/system-check');

const OWNER = 'neogentrics';
const REPO = 'rt-press';
const RELEASES_URL = `https://github.com/${OWNER}/${REPO}/releases`;
const FIRST_CHECK_MS = 8000;
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

// The portable .exe sets PORTABLE_EXECUTABLE_DIR when it starts. It must never run the installer's updater, which would install a second copy.
const isPortable = (env = process.env, platform = process.platform) => platform === 'win32' && Boolean(env.PORTABLE_EXECUTABLE_DIR);

function canSelfUpdate(env = process.env, platform = process.platform) {
  if (platform === 'win32') return !isPortable(env, platform);
  return platform === 'linux' && Boolean(env.APPIMAGE);
}

// Semantic Versioning, including pre-releases: 1.0.0-alpha.2 is newer than 1.0.0-alpha.1, and 1.0.0 is newer than any
// 1.0.0-alpha. Returns a negative number, zero or a positive number.
function compareVersions(a, b) {
  const parse = (value) => {
    const [core, pre = ''] = String(value).replace(/^v/, '').split('+')[0].split(/-(.+)/);
    return { core: core.split('.').map((n) => Number(n) || 0), pre: pre ? pre.split('.') : [] };
  };
  const [x, y] = [parse(a), parse(b)];
  for (let at = 0; at < 3; at += 1) {
    if ((x.core[at] ?? 0) !== (y.core[at] ?? 0)) return (x.core[at] ?? 0) - (y.core[at] ?? 0);
  }
  if (!x.pre.length || !y.pre.length) return x.pre.length === y.pre.length ? 0 : x.pre.length ? -1 : 1; // a release beats its pre-releases
  for (let at = 0; at < Math.max(x.pre.length, y.pre.length); at += 1) {
    const [p, q] = [x.pre[at], y.pre[at]];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    const [pn, qn] = [/^\d+$/.test(p), /^\d+$/.test(q)];
    if (pn && qn) { if (Number(p) !== Number(q)) return Number(p) - Number(q); } else if (pn !== qn) return pn ? -1 : 1;
    else if (p !== q) return p < q ? -1 : 1;
  }
  return 0;
}

const isNewer = (version, current) => compareVersions(version, current) > 0;
// An alpha or a beta: a version with a part after a hyphen.
const isTestBuild = (version) => String(version).split('+')[0].includes('-');

// An installed test build looks at pre-releases, so it finds the next test build and then the release. A finished release looks
// only at finished releases, so nobody is moved to a beta without choosing one.
// The channel is left alone. Naming one ('latest') made electron-updater look only for versions called after it, such as
// 1.0.0-latest.1, so no release matched. The file that describes a release is still latest.yml (the publish settings in
// package.json): for a beta it asks for beta.yml first, then falls back to latest.yml.
function configure(autoUpdater, version, channel = 'stable') {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = isTestBuild(version) || channel === 'test';
  autoUpdater.allowDowngrade = false;
}

// The same rule for the builds that only say a new version exists: the newest release in GitHub's list that this build may be told of.
function newestRelease(releases, current, channel = 'stable') {
  return releases
    .filter((r) => !r.draft && /^v?\d+\.\d+\.\d+/.test(r.tag_name) && (isTestBuild(current) || channel === 'test' || (!r.prerelease && !isTestBuild(r.tag_name))))
    .sort((a, b) => compareVersions(b.tag_name, a.tag_name))[0];
}

class Updater {
  // `autoCheck()` is asked before each check that happens by itself (never before one the person asks for), so turning the setting off
  // takes effect at once and the app then contacts no one.
  constructor(onStatus, { autoCheck = () => true, channel = () => 'stable', version = () => electron().app.getVersion(), system = () => checkSystem({ name: 'RT Press' }) } = {}) {
    this.onStatus = onStatus;
    this.autoCheck = autoCheck;
    this.channel = channel; // 'stable', or 'test' for someone who asked in Preferences to be offered test versions too
    this.version = version;
    this.system = system;
    this.unsupported = null; // why no update is offered or run on this computer
    this.status = { state: 'idle' };
    this.autoUpdater = null;
    this.running = false;
    this.restarting = false; // Restart to update was chosen, and the app is on its way out
  }

  start() {
    if (!electron().app.isPackaged || process.env.RTPRESS_DISABLE_UPDATES) return;
    // A computer Press no longer supports keeps the copy it has, and is neither offered an update nor given one.
    const computer = this.system();
    if (!computer.ok) {
      this.unsupported = computer.message;
      return;
    }
    this.running = true;
    if (canSelfUpdate()) {
      try {
        ({ autoUpdater: this.autoUpdater } = require('electron-updater'));
        // The library's own logger writes to the console, which may be a pipe that has closed.
        this.autoUpdater.logger = safeLogger();
        configure(this.autoUpdater, electron().app.getVersion());
        // The place updates come from is fixed: this project's GitHub Releases, as the publish settings in package.json say. Nothing in the
        // environment or the command line can change it (an earlier copy of this file let a variable name another server, which an
        // installed app has no use for and which could have been used to hand it a different "update").
        this.listen(this.autoUpdater);
        // Restart to update quits first, so anything the app does on its way out is done; the installer starts only once it has quit.
        electron().app.prependListener('quit', () => this.installAfterQuit());
      } catch {
        // The update library couldn't be loaded: this copy is told that a new version exists and given the download page instead.
        this.autoUpdater = null;
      }
    }
    setTimeout(() => this.checkByItself(), FIRST_CHECK_MS);
    setInterval(() => this.checkByItself(), CHECK_EVERY_MS).unref();
  }

  // What the update library says as it looks and downloads.
  listen(autoUpdater) {
    // Asked again, it calls the update already downloaded "available" before it says "downloaded" again: that one stays ready.
    autoUpdater.on('update-available', (info) => {
      if (this.status.state !== 'ready' || this.status.version !== info.version) this.emit({ state: 'downloading', version: info.version });
    });
    autoUpdater.on('update-downloaded', (info) => this.emit({ state: 'ready', version: info.version }));
    autoUpdater.on('error', () => {});
  }

  checkByItself() {
    return this.autoCheck() ? this.check() : Promise.resolve({ state: 'off' });
  }

  emit(status) {
    this.status = status;
    this.onStatus(status);
  }

  async check() {
    if (this.unsupported) return { state: 'unsupported', message: this.unsupported };
    if (!this.running) return { state: 'off' };
    try {
      if (this.autoUpdater) {
        // Asked each time, so a change of channel in Preferences counts at the next check.
        this.autoUpdater.allowPrerelease = this.channel() === 'test' || isTestBuild(this.version());
        const result = await this.autoUpdater.checkForUpdates();
        const latest = result?.updateInfo?.version;
        if (latest && isNewer(latest, this.version())) {
          return this.status.state === 'ready' ? this.status : { state: 'downloading', version: latest };
        }
        return { state: 'current' };
      }
      // GitHub's "latest" release leaves pre-releases out, so ask for the recent ones and take the newest version.
      const response = await electron().net.fetch(`https://api.github.com/repos/${OWNER}/${REPO}/releases?per_page=15`, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': `RTPress/${electron().app.getVersion()}` },
      });
      if (response.status === 404) return { state: 'current' };
      if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
      const newest = newestRelease(await response.json(), electron().app.getVersion(), this.channel());
      if (!newest || !isNewer(newest.tag_name, electron().app.getVersion())) return { state: 'current' };
      const status = { state: 'available', version: String(newest.tag_name).replace(/^v/, ''), url: newest.html_url ?? RELEASES_URL };
      this.emit(status);
      return status;
    } catch (error) {
      return { state: 'error', message: error.message };
    }
  }

  installNow() {
    if (!this.autoUpdater || this.status.state !== 'ready') return false;
    if (this.restarting) return true;
    this.restarting = true;
    // quitAndInstall() on its own starts the installer straight away, and the installer closes a running app, so the app quits
    // first (which asks about a page being edited) and installAfterQuit() runs from its 'quit' event.
    setImmediate(() => electron().app.quit());
    return true;
  }

  // Someone chose to keep a window open: a later quit is an ordinary quit, which doesn't run the installer or reopen the app.
  cancelRestart() {
    this.restarting = false;
  }

  installAfterQuit() {
    if (!this.restarting) return;
    this.restarting = false;
    electron().app.releaseSingleInstanceLock(); // the new version is about to start
    this.autoUpdater.quitAndInstall(true, true); // silent: no installer screens, then reopen
  }
}

module.exports = { RELEASES_URL, Updater, canSelfUpdate, compareVersions, configure, isNewer, isPortable, newestRelease };
