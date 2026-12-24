'use strict';
// Connect Claude, tied together: on or off, how much each book lets in, the channel Claude's helper uses, adding it to Claude's apps,
// and the writer's side of suggestions. Taken from RT Story Tracker's connector, so the two behave the same way.
const path = require('node:path');
const { ClaudeAccess } = require('./access');
const suggestions = require('./suggestions');
const { ConnectorServer } = require('./server');
const { writeHelper } = require('./helper');
const { addToCode, addToDesktop, inDesktop, removeFromCode, removeFromDesktop, serverEntry } = require('./setup');
const { createTools } = require('./tools');

class Claude {
  // `app` is what a person does in the window, as Claude may (main.js); its `session()` gives the open book, or nothing. `send`
  // tells the window. `installable`, `desktopFiles` and `findCode` say where this copy and Claude's apps are.
  constructor({ dir, app, send, exe, bridge, installable, desktopFiles, findCode, spawn, platform = process.platform }) {
    Object.assign(this, { dir, app, send, exe, bridge, installable, desktopFiles, findCode, spawn, platform });
    this.book = () => app.session();
    this.access = new ClaudeAccess(path.join(dir, 'claude.json'));
    this.startError = '';
    this.server = new ConnectorServer({ dir, handle: createTools({ app, access: this.access, tell: (event) => this.tell(event) }) });
  }

  // The channel follows the switch.
  async apply() {
    this.startError = '';
    if (!this.access.on) {
      this.server.stop();
      return;
    }
    try {
      if (this.platform === 'win32') await writeHelper(this.dir);
      await this.server.start();
    } catch (error) {
      this.startError = `Connect Claude couldn’t start. ${error.message}`;
    }
  }

  async setOn(on) {
    this.access.setOn(on);
    await this.apply();
    this.tell({});
    return this.status();
  }

  // What the window needs to know about the open book.
  state() {
    const session = this.book();
    return {
      on: this.access.on,
      open: Boolean(session),
      locked: Boolean(session?.store.get('sealed')),
      level: session ? this.access.level(session) : this.access.all,
      own: session ? this.access.own(session) : '',
      all: this.access.all,
      waiting: session ? suggestions.waiting(session) : 0,
    };
  }

  // What Preferences shows.
  status() {
    const files = this.desktopFiles();
    return {
      ...this.state(),
      running: this.server.running,
      error: this.startError,
      install: this.installable(),
      desktop: { found: files.length > 0, added: inDesktop(files) },
      code: { found: Boolean(this.findCode()), added: this.access.addedToCode },
    };
  }

  // What every book gets that hasn't a choice of its own.
  setAll(level) {
    this.access.setAll(level);
    this.tell({});
    return this.status();
  }

  // The open book's own choice; '' goes by the choice for every book.
  setLevel(level) {
    this.access.setLevel(this.book(), level);
    this.tell({});
    return this.state();
  }

  entry() {
    return serverEntry({ exe: this.exe, bridge: this.bridge, dir: this.dir, platform: this.platform });
  }

  async add(target) {
    const install = this.installable();
    if (!install.ok) throw new Error(install.why);
    if (this.platform === 'win32') await writeHelper(this.dir);
    if (target === 'desktop') addToDesktop(this.desktopFiles(), this.entry());
    else if (target === 'code') {
      await addToCode({ spawn: this.spawn, bin: this.findCode(), entry: this.entry() });
      this.access.setAddedToCode(true, { helper: this.platform === 'win32' });
    } else throw new Error('That isn’t one of Claude’s apps.');
    return this.status();
  }

  // Takes the connector out of Claude's settings, wherever it was added.
  async remove() {
    removeFromDesktop(this.desktopFiles());
    if (this.access.addedToCode) {
      await removeFromCode({ spawn: this.spawn, bin: this.findCode() });
      this.access.setAddedToCode(false);
    }
    return this.status();
  }

  tell(event) {
    this.send('press:claude', { ...event, state: this.state() });
  }

  // The writer's side: what waits is theirs to deal with whether or not Claude is on.
  list() {
    const session = this.book();
    return { suggestions: session ? suggestions.list(session) : [], state: this.state() };
  }

  // `what` is accept, reject or putBack.
  answer(what, id) {
    const session = this.book();
    if (!session) throw new Error('No book is open.');
    suggestions[what](session, String(id));
    return { ...this.list(), book: session.state() };
  }

  close() {
    this.server.stop();
  }
}

module.exports = { Claude };
