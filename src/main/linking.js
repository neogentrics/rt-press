'use strict';
// This app's side of App Link: the Preferences switch, the keys, and what the Apps panel shows. App Link stays off until the person
// turns it on, and while it is off nothing listens and nothing is looked for. Finding an app never links it, and nothing here asks on
// a timer: apps are looked at when the panel is opened, or Refresh is pressed.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { APP_ID, APP_NAME, AppLink, LinkError, MIN_PROTOCOL, PROTOCOL, cleanName, sharedFolder } = require('./app-link');
const { launchInstalled, readInstalled, validId, writeInstalled } = require('./installed');
const { SUITE_APPS, appById, linkability, stateOf } = require('../shared/suite-apps');

const LINKS_FILE = 'app-links.bin';
// The yes to "Turn on App Link and link with …?" answers that app's own request, once, and only for this long.
const PRE_ANSWER_MS = 3 * 60 * 1000;

// The one thing taken from another app's start: `--link-all=<its app id>`, also `--link-all <id>` and a bare `--link-all`. Nothing else
// is read. The id is only a claim: it is used only if it is an app of the suite, and its name is then the suite's own, never one typed in.
function linkAllFrom(argv) {
  const list = Array.isArray(argv) ? argv.map(String) : [];
  for (let at = 0; at < list.length; at += 1) {
    const match = /^--link-all(?:=(.*))?$/.exec(list[at]);
    if (!match) continue;
    const given = match[1] !== undefined ? match[1] : (/^[a-z0-9][a-z0-9-]{0,63}$/.test(list[at + 1] ?? '') ? list[at + 1] : '');
    const known = given && given !== APP_ID ? appById(given) : null;
    return { asked: true, id: known ? known.id : '' };
  }
  return { asked: false, id: '' };
}

class Linking {
  // vault is the system's safe store: { available(), seal(text), open(data) }. ask({ id, name }) asks the person, in a window of the
  // app's own. describe() says what the app is doing, as { state, line }. launchPath is where this app starts from, and is null when
  // this isn't an installed copy. startApp starts another installed app, and openPage opens a page in the person's browser.
  constructor({ settings, vault, home, dataDir, folder = dataDir, version, ask, askLinkAll = async () => false, open = null, describe = () => ({ state: 'idle' }), launchPath = null, packaged = false, startApp = launchInstalled, openPage = () => {}, platform = process.platform, askMs }) {
    Object.assign(this, { settings, vault, home, dataDir, version, ask, askLinkAll, open, describe, launchPath, packaged, startApp, openPage, platform, askMs });
    this.file = path.join(folder, LINKS_FILE);
    this.server = null;
    this.preAnswered = null;
  }

  sharedFolder() {
    return sharedFolder({ home: this.home, packaged: this.packaged });
  }

  safe() {
    return Boolean(this.vault.available());
  }

  // The keys are in the system's safe store and nowhere else. Where there is none there are no keys.
  load() {
    // With no links kept there is nothing to unlock. Asking the safe store anyway can raise the system's password box.
    if (!fs.existsSync(this.file) || !this.safe()) return {};
    try {
      const saved = JSON.parse(this.vault.open(fs.readFileSync(this.file)));
      return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
    } catch {
      return {};
    }
  }

  save(links) {
    if (!this.safe()) throw new LinkError('no_safe_store', 'This computer has no safe place to keep a link.');
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const temp = `${this.file}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    const handle = fs.openSync(temp, 'w', 0o600);
    try {
      fs.writeSync(handle, this.vault.seal(JSON.stringify(links)));
      fs.fsyncSync(handle);
    } finally {
      fs.closeSync(handle);
    }
    fs.renameSync(temp, this.file);
  }

  // Starts or stops listening to match the switch. Nothing exists while it is off.
  async apply() {
    if (!this.settings.values.appLink) {
      await this.stop();
      return;
    }
    if (this.server) return;
    const server = new AppLink({
      folder: this.sharedFolder(),
      dataDir: this.dataDir,
      version: this.version,
      load: () => this.load(),
      save: (links) => this.save(links),
      safe: () => this.safe(),
      ask: (who) => this.askOrPreAnswered(who),
      open: this.open,
      status: () => this.describe(),
      askMs: this.askMs,
    });
    await server.start();
    this.server = server;
  }

  async stop() {
    this.preAnswered = null;
    const { server } = this;
    this.server = null;
    await server?.stop();
  }

  async setOn(on) {
    this.settings.save({ appLink: on === true });
    try {
      await this.apply();
      return this.status();
    } catch {
      this.settings.save({ appLink: false });
      return { ...(await this.status()), error: 'App Link couldn’t start.' };
    }
  }

  // The person's yes to Link all's question was their answer to that app's request, so that one request, from that app, is not asked
  // again. Any other app, a second request or a late one is asked as always.
  askOrPreAnswered(who) {
    const pre = this.preAnswered;
    if (pre && Date.now() >= pre.until) this.preAnswered = null;
    if (pre && pre.id === who.id && this.preAnswered) {
      this.preAnswered = null; // once
      return Promise.resolve(true);
    }
    return this.ask(who);
  }

  // Another app's Link all started this one (`--link-all=<id>`, see linkAllFrom). With the switch off nothing could answer its request,
  // so the person is asked once, in one dialog. Only their own click turns the switch on, and it is the same click that links. With no
  // flag this is never called, and with the switch already on there is nothing to ask. Returns whether it was turned on.
  async linkAllAsked({ id = '' } = {}) {
    if (this.settings.values.appLink || this.server) return false;
    if (!this.safe()) return false; // no safe store: a link could not be kept, and the switch says so
    const known = id ? appById(id) : null;
    const name = known ? cleanName(known.name, 'another app') : 'another app';
    if (!(await this.askLinkAll({ id: known?.id ?? '', name }))) return false;
    this.preAnswered = known ? { id: known.id, until: Date.now() + PRE_ANSWER_MS } : null;
    const result = await this.setOn(true);
    if (result.error) this.preAnswered = null;
    return !result.error;
  }

  // Says this app is installed, so the other apps can find it while it is closed. It holds no secrets, so it is written whether or not
  // App Link is on. Nothing connects to anything because of it.
  registerInstalled() {
    if (!this.launchPath) return false;
    try {
      return writeInstalled(this.sharedFolder(), { id: APP_ID, name: APP_NAME, version: this.version, launch: this.launchPath });
    } catch {
      return false;
    }
  }

  // What the person sees: every app in the suite, whether it is on this computer, running or linked, and a line about what a linked
  // app that is running is doing. An app that isn't there is still listed, so it can be got. Something else that left an installed
  // file is listed too, with no button to start it.
  async apps() {
    const rows = new Map();
    const row = (id, name) => {
      if (!rows.has(id)) rows.set(id, { id, name, about: '', version: '', installed: false, running: false, linked: false, known: false, canOpen: false, line: '' });
      return rows.get(id);
    };
    for (const app of SUITE_APPS) {
      if (app.id !== APP_ID) Object.assign(row(app.id, app.name), { about: app.about, known: true });
    }
    for (const item of readInstalled(this.sharedFolder())) {
      if (item.id === APP_ID) continue;
      Object.assign(row(item.id, item.name), { installed: true, version: item.version, known: item.known, protocol: item.protocol, minProtocol: item.minProtocol });
    }
    // Only while App Link is on is anything asked of another app.
    const running = this.server ? await this.server.found() : [];
    for (const item of running) {
      // What a running app says about itself is newer than the file it left, so it wins.
      Object.assign(row(item.id, item.name), { running: true, version: item.version || rows.get(item.id)?.version || '', protocol: item.protocol, minProtocol: item.minProtocol, accepts: item.accepts });
    }
    for (const [id, link] of Object.entries(this.load())) {
      const found = row(id, link.name);
      found.linked = true;
      if (!found.known) found.name = link.name || found.name;
    }
    const list = [...rows.values()];
    for (const item of list) {
      item.canOpen = item.installed && item.known && !item.running;
      item.state = stateOf(item);
      item.canGet = item.known && !item.installed && !item.running;
      // Whether it can be linked at all: only the protocol and the formats of document decide, never its version number.
      const fit = item.protocol ? linkability({ mine: { protocol: PROTOCOL, minProtocol: MIN_PROTOCOL, accepts: [] }, theirs: item }) : { ok: true };
      item.needsUpdate = fit.ok ? '' : fit.who;
      item.canLink = item.state === 'found' && fit.ok;
    }
    await Promise.all(list.filter((item) => item.linked && item.running && this.server).map(async (item) => {
      try {
        item.line = (await this.server.statusOf(item.id)).line;
      } catch {
        // It didn't say, which is no reason to hide it.
      }
    }));
    const place = (item) => (item.known ? SUITE_APPS.findIndex((app) => app.id === item.id) : SUITE_APPS.length);
    return list.sort((a, b) => place(a) - place(b) || a.name.localeCompare(b.name));
  }

  async status() {
    return { on: this.settings.values.appLink, safe: !this.settings.values.appLink || this.safe(), apps: await this.apps() };
  }

  // "Get it": opens the app's page on the store. The address comes from the shared list by id, never from the window.
  getApp(id) {
    const app = appById(id);
    if (!app || app.id === APP_ID || !/^https:\/\//.test(app.page)) throw new Error('That app isn’t known.');
    this.openPage(app.page);
  }

  async openApp(id) {
    if (!validId(id)) throw new Error('That app isn’t known.');
    const entry = readInstalled(this.sharedFolder()).find((item) => item.id === id);
    if (!entry) throw new Error('That app isn’t installed here.');
    if (!this.server || !(await this.server.found()).some((item) => item.id === id)) this.startApp(entry);
    return this.status();
  }

  // Sends a book back to RT Story Tracker. Gives { ok: true } when the person there saw it and the book was found, or { error }
  // in words to show.
  async sendBook(params, timing) {
    return this.hand('rt-story-tracker', () => this.server.sendBack('rt-story-tracker', params), {
      link: 'Link RT Story Tracker first, under Apps.',
      missing: 'RT Story Tracker isn’t installed on this computer.',
      refused: 'RT Story Tracker didn’t take the book.',
      unknown_method: 'This version of RT Story Tracker can’t take a book back yet. Update it when a newer one can.',
      not_found: 'RT Story Tracker didn’t find this book. It was not changed.',
      declined: 'It was not accepted in RT Story Tracker.',
    }, timing);
  }

  // Tells RT Author Desk that a book is finished.
  async sendFinished(params, timing) {
    return this.hand('rt-author-desk', () => this.server.recordMade('rt-author-desk', params), {
      link: 'Link RT Author Desk first, under Apps.',
      missing: 'RT Author Desk isn’t installed on this computer.',
      refused: 'RT Author Desk didn’t take it.',
      unknown_method: 'This version of RT Author Desk can’t take a finished book yet. Update it when a newer one can.',
      declined: 'It was not accepted in RT Author Desk.',
    }, timing);
  }

  // One request to another app of the suite, starting it first if it is installed and closed.
  async hand(app, send, words, { wait = 30000, every = 1000 } = {}) {
    if (!this.server) return { error: 'Turn on App Link first, under Preferences, then Apps.' };
    if (!Object.hasOwn(this.load(), app)) return { error: words.link };
    const running = async () => (await this.server.found()).some((item) => item.id === app);
    try {
      if (!(await running())) {
        const entry = readInstalled(this.sharedFolder()).find((item) => item.id === app);
        if (!entry) return { error: words.missing };
        this.startApp(entry);
        for (let waited = 0; waited < wait && !(await running()); waited += every) await new Promise((resolve) => { setTimeout(resolve, every); });
      }
      const answer = await send();
      return answer?.ok === true ? { ok: true } : { error: words.refused };
    } catch (error) {
      return { error: words[error.code] ?? error.message };
    }
  }

  async pair(id) {
    if (!this.server || !validId(id)) throw new Error('Turn on App Link first.');
    await this.server.pairWith(id);
    return this.status();
  }

  // With App Link off there is nobody to tell, so the link is only forgotten here.
  async unlink(id) {
    if (validId(id)) {
      if (this.server) await this.server.unlink(id);
      else if (Object.hasOwn(this.load(), id)) {
        const links = this.load();
        delete links[id];
        this.save(links);
      }
    }
    return this.status();
  }

  async close() {
    await this.stop();
  }
}

module.exports = { Linking, linkAllFrom };
