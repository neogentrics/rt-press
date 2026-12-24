'use strict';
// The books kept on this computer: one encrypted project folder each, under the app's own folder. The first is called "main",
// which is where the one book of earlier versions already is. The order they were last opened in is kept beside them, as ids
// and times only: a book's title and author stay inside its encrypted project.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { openStore } = require('./store');

const valid = (id) => typeof id === 'string' && /^(?:main|book-[0-9a-f]{16})$/.test(id);

class Library {
  constructor(folder, { now = () => new Date() } = {}) {
    this.folder = folder;
    this.now = now;
    this.file = path.join(folder, 'recent.json');
    // Books taken off the list of recent ones, with the time each was last opened when it went. Only the list changes: the
    // project, its layout and its backups are left exactly as they were, and a book comes back onto the list when it is opened again.
    this.hiddenFile = path.join(folder, 'recent-hidden.json');
  }

  ids() {
    if (!fs.existsSync(this.folder)) return [];
    return fs.readdirSync(this.folder, { withFileTypes: true }).filter((entry) => entry.isDirectory() && valid(entry.name)).map((entry) => entry.name);
  }

  dir(id) {
    if (!valid(id)) throw new Error('That book isn’t in the list.');
    return path.join(this.folder, id);
  }

  fresh() {
    return `book-${crypto.randomBytes(8).toString('hex')}`;
  }

  times() {
    try {
      const read = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return Object.fromEntries(Object.entries(read ?? {}).filter(([id, at]) => valid(id) && Number.isFinite(at)));
    } catch {
      return {};
    }
  }

  hiddenTimes() {
    try {
      const read = JSON.parse(fs.readFileSync(this.hiddenFile, 'utf8'));
      return Object.fromEntries(Object.entries(read ?? {}).filter(([id, at]) => valid(id) && Number.isFinite(at)));
    } catch {
      return {};
    }
  }

  // Whether a book is on the list of recent ones: it is, unless it was taken off and has not been opened since.
  isRecent(id, times = this.times(), hidden = this.hiddenTimes()) {
    return !(id in hidden) || (times[id] ?? 0) > hidden[id];
  }

  // Takes books off the list of recent ones (all of them, where none are named). Nothing else is touched. Says so if it can't.
  hide(ids = this.ids()) {
    const [times, hidden] = [this.times(), this.hiddenTimes()];
    for (const id of ids) if (valid(id)) hidden[id] = times[id] ?? 0;
    this.write(this.hiddenFile, hidden);
  }

  write(file, value) {
    fs.mkdirSync(this.folder, { recursive: true });
    fs.writeFileSync(`${file}.new`, JSON.stringify(value));
    fs.renameSync(`${file}.new`, file);
  }

  // Remembers that a book was opened now. A list that can't be written costs only the order it is shown in.
  opened(id) {
    const times = this.times();
    times[id] = Math.max(this.now().getTime(), ...Object.values(times).map((at) => at + 1));
    try {
      this.write(this.file, times);
    } catch {
      // See above.
    }
  }

  // The book opened last, or "main" where none has been.
  last() {
    const times = this.times();
    const ids = this.ids().filter((id) => times[id]).sort((a, b) => times[b] - times[a]);
    return ids[0] ?? 'main';
  }

  // What a project holds, read and closed again: { book, details }, or null where it can't be opened.
  read(id) {
    let store = null;
    try {
      if (!fs.existsSync(this.dir(id))) return null;
      store = openStore(this.dir(id));
      return { book: store.get('book'), details: store.get('details', {}), sealed: Boolean(store.get('sealed')) };
    } catch {
      return null;
    } finally {
      store?.close();
    }
  }

  // Takes away a project that was made and never given anything. "main" stays.
  discard(id) {
    if (id === 'main') return;
    fs.rmSync(this.dir(id), { recursive: true, force: true, maxRetries: 5 });
  }
}

module.exports = { Library };
