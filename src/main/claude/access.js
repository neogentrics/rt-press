'use strict';
// Whether Connect Claude is on, and how much Claude may do. It's kept on this computer and never in a project or a book file, so
// a file someone else made can't arrive with its own say in it. One choice stands for every book; a book can be given its own.
const fs = require('node:fs');
const path = require('node:path');
const { DEFAULT_LEVEL, LEVEL_IDS, NEVER_LOCKED } = require('../../shared/claude');
const { writeFileSafely } = require('../storage/keys');

class ClaudeAccess {
  constructor(file) {
    this.file = file;
    this.saved = this.read();
  }

  read() {
    let found = {};
    try {
      found = JSON.parse(fs.readFileSync(this.file, 'utf8')) ?? {};
    } catch {
      // Nothing saved, or a damaged file: Claude is off.
    }
    const levels = Object.fromEntries(Object.entries(found.levels ?? {}).filter(([, level]) => LEVEL_IDS.includes(level)));
    return { on: found.on === true, all: LEVEL_IDS.includes(found.all) ? found.all : DEFAULT_LEVEL, code: found.code === true, codeHelper: found.codeHelper === true, levels };
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    writeFileSafely(this.file, `${JSON.stringify(this.saved, null, 2)}\n`);
  }

  get on() {
    return this.saved.on;
  }

  setOn(on) {
    this.saved.on = on === true;
    this.save();
  }

  // What every book gets that hasn't a choice of its own.
  get all() {
    return this.saved.all;
  }

  setAll(level) {
    if (!LEVEL_IDS.includes(level)) throw new Error('That isn’t a level.');
    this.saved.all = level;
    this.save();
  }

  // Whether the connector was added to Claude Code from here, so Remove knows to take it out.
  get addedToCode() {
    return this.saved.code;
  }

  setAddedToCode(added, { helper = false } = {}) {
    this.saved.code = added === true;
    this.saved.codeHelper = added === true && helper;
    this.save();
  }

  // The level of a kept book, by its id. A book from a locked file is told by `sealed`.
  levelOf(id, sealed = false) {
    if (sealed) return 'off';
    return Object.hasOwn(this.saved.levels, id) ? this.saved.levels[id] : this.saved.all;
  }

  level(session) {
    const id = session?.book?.id;
    return id ? this.levelOf(id, Boolean(session.store.get('sealed'))) : this.saved.all;
  }

  // The book's own choice, or '' where it goes by the choice for every book.
  own(session) {
    const id = session?.book?.id;
    return id && Object.hasOwn(this.saved.levels, id) ? this.saved.levels[id] : '';
  }

  setLevel(session, level) {
    if (level !== '' && !LEVEL_IDS.includes(level)) throw new Error('That isn’t a level.');
    const id = session?.book?.id;
    if (!id) throw new Error('No book is open.');
    if (level && level !== 'off' && session.store.get('sealed')) throw new Error(NEVER_LOCKED);
    if (level) this.saved.levels[id] = level;
    else delete this.saved.levels[id];
    this.save();
  }
}

module.exports = { ClaudeAccess };
