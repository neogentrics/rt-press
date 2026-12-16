'use strict';
// Backup copies of books, kept beside the books themselves under the app's own folder: a copy of the book's encrypted project,
// named by when it was made. They are on this computer only, and only this computer's RT Press can open them.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { openStore } = require('./store');

const KEEP = 5; // for each book
const BOOK = /^(?:main|book-[0-9a-f]{16})$/;
const STAMP = /^(\d{13})-[0-9a-f]{6}$/;

class Backups {
  constructor(folder, { now = () => new Date() } = {}) {
    this.folder = folder;
    this.now = now;
  }

  dir(id, stamp) {
    if (!BOOK.test(String(id)) || !STAMP.test(String(stamp))) throw new Error('That backup copy isn’t in the list.');
    return path.join(this.folder, id, stamp);
  }

  stamps(id) {
    try {
      return fs.readdirSync(path.join(this.folder, id)).filter((name) => STAMP.test(name)).sort().reverse();
    } catch {
      return [];
    }
  }

  // Copies a book's project folder. It is written under another name first, so a copy that stopped half way is never offered.
  make(id, projectDir) {
    const at = Math.max(this.now().getTime(), ...this.stamps(id).map((s) => Number(STAMP.exec(s)[1]) + 1));
    const stamp = `${at}-${crypto.randomBytes(3).toString('hex')}`;
    const to = this.dir(id, stamp);
    const partial = `${to}.partial`;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    try {
      fs.cpSync(projectDir, partial, { recursive: true });
      fs.renameSync(partial, to);
    } finally {
      fs.rmSync(partial, { recursive: true, force: true });
    }
    for (const old of this.stamps(id).slice(KEEP)) fs.rmSync(this.dir(id, old), { recursive: true, force: true });
    return stamp;
  }

  // Whether the book has been written to since its newest copy was made.
  stale(id, projectDir) {
    const newest = this.stamps(id)[0];
    if (!newest) return true;
    const times = fs.readdirSync(projectDir, { withFileTypes: true }).filter((e) => e.isFile() && !e.name.endsWith('-shm')).map((e) => fs.statSync(path.join(projectDir, e.name)).mtimeMs);
    return Math.max(0, ...times) > Number(STAMP.exec(newest)[1]);
  }

  // [{ id, stamp, at, title, author }], the newest first. A copy that can't be opened is not listed.
  list() {
    let ids = [];
    try {
      ids = fs.readdirSync(this.folder).filter((name) => BOOK.test(name));
    } catch {
      return [];
    }
    return ids.flatMap((id) => this.stamps(id).flatMap((stamp) => {
      let store = null;
      try {
        store = openStore(this.dir(id, stamp));
        const details = store.get('details', {});
        return [{ id, stamp, at: Number(STAMP.exec(stamp)[1]), title: String(details.title || store.get('book')?.title || ''), author: String(details.author ?? '') }];
      } catch {
        return [];
      } finally {
        store?.close();
      }
    })).sort((a, b) => b.at - a.at);
  }

  // Puts a copy in a folder of its own, to be opened as a book. The copy itself stays as it was.
  restoreTo(id, stamp, projectDir) {
    fs.cpSync(this.dir(id, stamp), projectDir, { recursive: true, errorOnExist: true, force: false });
  }
}

module.exports = { Backups, KEEP };
