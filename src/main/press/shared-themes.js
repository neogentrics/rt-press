'use strict';
// The window themes a person has saved or loaded from a file, kept once in the folder the Recon Towers apps share, in
// `themes/`, one file each (shared/custom-theme.js says what a file holds). Any program running as this person can write there,
// so every file is read as a stranger's: one that doesn't pass is passed over, and Press never changes or deletes it.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { MAX_BYTES, ThemeFileError, cleanBrand, hasBrand, readThemeFile, themeName, writeThemeFile } = require('../../shared/custom-theme');

const FOLDER = 'themes';
const MAX_THEMES = 200;
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

// A file's text, if it is an ordinary file small enough to be a theme.
function textOf(file) {
  const stat = fs.statSync(file);
  if (!stat.isFile() || stat.size > MAX_BYTES) throw new ThemeFileError('That isn’t a theme file.');
  return fs.readFileSync(file, 'utf8');
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

class SharedThemes {
  constructor(sharedFolder) {
    this.folder = path.join(sharedFolder, FOLDER);
  }

  // [{ id, name, brand }] by name.
  list() {
    let names = [];
    try {
      names = fs.readdirSync(this.folder).filter((name) => name.endsWith('.json') && ID.test(name.slice(0, -5))).sort();
    } catch {
      return [];
    }
    const found = [];
    for (const name of names) {
      if (found.length >= MAX_THEMES) break;
      try {
        found.push({ id: name.slice(0, -5), ...readThemeFile(textOf(path.join(this.folder, name))) });
      } catch {
        // Not a theme, or one that is refused.
      }
    }
    return found.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  }

  get(id) {
    return this.list().find((theme) => theme.id === id) ?? null;
  }

  write(id, name, brand) {
    fs.mkdirSync(this.folder, { recursive: true });
    const file = path.join(this.folder, `${id}.json`);
    const temp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temp, writeThemeFile(name, brand));
    fs.renameSync(temp, file);
    return id;
  }

  add(name, brand) {
    if (this.list().length >= MAX_THEMES) throw new Error('There is no room for another theme. Delete one first.');
    return this.write(`theme-${crypto.randomUUID()}`, name, brand);
  }

  // Saves the colours and fonts under a name. A name already used is that theme, saved again.
  save(name, brand) {
    const clean = themeName(name);
    if (!clean) throw new Error('Give the theme a name.');
    if (!hasBrand(cleanBrand(brand))) throw new Error('Choose a colour or a font first.');
    const old = this.list().find((theme) => theme.name.toLowerCase() === clean.toLowerCase());
    return old ? this.write(old.id, clean, brand) : this.add(clean, brand);
  }

  // Keeps a theme from a file. One already kept is not kept twice, and one whose name another has takes a number after it, so
  // that loading a file never replaces a theme.
  load(file) {
    const { name, brand } = readThemeFile(textOf(file));
    const kept = this.list();
    const plain = (text) => text.replace(/ \(\d+\)$/, '').toLowerCase();
    const twin = kept.find((theme) => plain(theme.name) === plain(name) && same(theme.brand, brand));
    if (twin) return twin.id;
    const taken = new Set(kept.map((theme) => theme.name.toLowerCase()));
    let free = name;
    for (let n = 2; taken.has(free.toLowerCase()); n += 1) free = `${themeName(name.slice(0, 54))} (${n})`;
    return this.add(free, brand);
  }

  // Deletes one of the themes listed, and nothing else.
  remove(id) {
    if (!this.get(id)) throw new Error('That theme is no longer there.');
    fs.unlinkSync(path.join(this.folder, `${id}.json`));
  }
}

module.exports = { FOLDER, SharedThemes };
