'use strict';
// How this person likes the app, kept in settings.json in the app's own folder, beside the projects and not inside one, so it is right
// before anything is opened. It holds no part of a book. The way of keeping it is RT Author Desk's (cc3c19e).
const fs = require('node:fs');
const path = require('node:path');
const { EMPTY, cleanBrand } = require('../shared/custom-theme');

const LANGUAGE_CHOICES = ['system', 'en', 'es', 'fr', 'de'];
// The tutorial: 'new' hasn't been offered or finished; 'later' was started and put aside; 'never' was refused for good; 'done' was
// finished. People who update from a version without it have no entry, so they are offered it too.
const TUTORIAL_STATES = ['new', 'later', 'never', 'done'];
// The window's theme, look and colour-safe choice, under the names the suite's theming file gives them. 'system' is Follow System
// (Auto). Which themes and looks exist comes from the suite's shared file, so any well-formed name is kept, even one this build
// doesn't carry: it isn't lost if the themes are briefly missing.
const THEME_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
// The pattern alone isn't enough: test() would turn a missing value into the word "undefined" and accept it.
const isThemeName = (value) => typeof value === 'string' && THEME_NAME.test(value);
// The typeface (recon-theme v0.7.0): 'theme' (the theme's own), one of the names in its list, or 'user:<file name>' for a font the person
// added. The list is the suite's, so any well-formed name is kept; one this build doesn't carry just falls back to the theme's own.
const isFontChoice = (value) => typeof value === 'string' && (THEME_NAME.test(value) || /^user:[\p{L}\p{N}][\p{L}\p{N} .]{0,75}\.(woff2|woff|ttf|otf)$/u.test(value));
// What a new book starts with, how books are brought in and saved, and whether words are spell-checked. The interior's own rules
// (which sizes go with which paper) are checked when the choices are put on a book, so here only the shape is.
const NEW_BOOKS = Object.freeze({ on: false, author: '', trim: Object.freeze({ width_in: 6, height_in: 9 }), paper: 'black-white', bleed: true, book_theme: 'classic', titles_on_right: true, inside_in: null, body_pt: null });
const IMPORTING = Object.freeze({ emptyChapters: 'ask', matter: 'keep' });
const EXPORTING = Object.freeze({ folder: '', naming: 'title', ebookCover: true, versions: true });
const PROOFING = Object.freeze({ spellcheck: true, language: '' });
const CHANNELS = ['stable', 'test'];
const NAMINGS = ['title', 'title-author', 'author-title'];

function cleanNewBooks(value = {}) {
  const size = (n) => typeof n === 'number' && n > 0 && n < 100;
  return {
    on: value.on === true,
    author: typeof value.author === 'string' ? value.author.replace(/\s+/gu, ' ').trim().slice(0, 200) : '',
    body_pt: typeof value.body_pt === 'number' && value.body_pt >= 8 && value.body_pt <= 16 ? value.body_pt : null,
    trim: size(value.trim?.width_in) && size(value.trim?.height_in) ? { width_in: value.trim.width_in, height_in: value.trim.height_in } : { ...NEW_BOOKS.trim },
    paper: typeof value.paper === 'string' && /^[a-z-]{1,40}$/.test(value.paper) ? value.paper : NEW_BOOKS.paper,
    bleed: value.bleed !== false,
    book_theme: typeof value.book_theme === 'string' && value.book_theme.length > 0 && value.book_theme.length <= 100 ? value.book_theme : NEW_BOOKS.book_theme,
    titles_on_right: value.titles_on_right !== false,
    inside_in: typeof value.inside_in === 'number' && value.inside_in >= 0.375 && value.inside_in <= 2 ? value.inside_in : null,
  };
}
const cleanImporting = (value = {}) => ({ emptyChapters: value.emptyChapters === 'leave-out' ? 'leave-out' : 'ask', matter: value.matter === 'drop' ? 'drop' : 'keep' });
const cleanExporting = (value = {}) => ({
  folder: typeof value.folder === 'string' && path.isAbsolute(value.folder) ? value.folder : '',
  naming: NAMINGS.includes(value.naming) ? value.naming : 'title',
  ebookCover: value.ebookCover !== false,
  versions: value.versions !== false,
});
const cleanProofing = (value = {}) => ({ spellcheck: value.spellcheck !== false, language: typeof value.language === 'string' && /^[a-zA-Z-]{2,15}$/.test(value.language) ? value.language : '' });

// Pages the person has said every new book gets at the back: their Also By, their Stay Connected. One of each kind, and as many of
// "another page" as have different titles.
const BACK_PAGE_KINDS = ['preview', 'also-by', 'stay-connected', 'other'];
function cleanBackPages(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((page) => page && BACK_PAGE_KINDS.includes(page.kind) && typeof page.title === 'string' && typeof page.text === 'string' && page.text.length <= 20000)
    .slice(0, 12)
    .map((page) => ({ kind: page.kind, title: page.title.replace(/\s+/gu, ' ').trim().slice(0, 300), text: page.text }));
}

const MODES = ['light', 'dark', 'auto'];
const DEFAULTS = Object.freeze({ seenVersion: '', backPages: Object.freeze([]), newBooks: NEW_BOOKS, importing: IMPORTING, exporting: EXPORTING, proofing: PROOFING, channel: 'stable', autoBackup: true, language: 'system', autoUpdate: true, theme: 'system', surface: 'solid', crystal: false, font: 'theme', colorSafe: false, brand: EMPTY, appLink: false, tutorial: Object.freeze({ state: 'new', step: 0 }) });

function cleanTutorial(value) {
  const state = TUTORIAL_STATES.includes(value?.state) ? value.state : DEFAULTS.tutorial.state;
  const step = Number.isInteger(value?.step) && value.step >= 0 && value.step < 100 ? value.step : 0;
  return { state, step };
}

function cleanSettings(source = {}) {
  return {
    language: LANGUAGE_CHOICES.includes(source.language) ? source.language : DEFAULTS.language,
    autoUpdate: source.autoUpdate !== false, // on unless it was turned off
    theme: isThemeName(source.theme) ? source.theme : DEFAULTS.theme,
    // Light, dark or auto within the theme's colour family; '' is a choice from before there was one, which keeps its theme.
    mode: MODES.includes(source.mode) ? source.mode : '',
    surface: isThemeName(source.surface) ? source.surface : DEFAULTS.surface,
    crystal: source.crystal === true,
    font: isFontChoice(source.font) ? source.font : DEFAULTS.font,
    colorSafe: source.colorSafe === true,
    brand: cleanBrand(source.brand),
    appLink: source.appLink === true, // off until the person turns it on
    tutorial: cleanTutorial(source.tutorial),
    // The version whose "What's new" was last seen. Only the app writes it: the window can't.
    seenVersion: typeof source.seenVersion === 'string' && /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(source.seenVersion) ? source.seenVersion : '',
    backPages: cleanBackPages(source.backPages),
    newBooks: cleanNewBooks(source.newBooks ?? {}),
    importing: cleanImporting(source.importing ?? {}),
    exporting: cleanExporting(source.exporting ?? {}),
    proofing: cleanProofing(source.proofing ?? {}),
    channel: CHANNELS.includes(source.channel) ? source.channel : DEFAULTS.channel,
    autoBackup: source.autoBackup !== false,
  };
}

class AppSettings {
  constructor(folder) {
    this.file = path.join(folder, 'settings.json');
    // Whether this is a first run: asked before anything has had a chance to write the file.
    this.fresh = !fs.existsSync(this.file);
    this.values = cleanSettings(this.read());
  }

  read() {
    try {
      return JSON.parse(fs.readFileSync(this.file, 'utf8')) ?? {};
    } catch {
      return {};
    }
  }

  // Anything the window sends is checked one setting at a time: a value that makes no sense is ignored and the setting keeps what it
  // had. The file is written whole or not at all.
  save(changes) {
    const next = { ...this.values };
    for (const [key, raw] of Object.entries(changes && typeof changes === 'object' ? changes : {})) {
      if (key === 'language' && LANGUAGE_CHOICES.includes(raw)) next.language = raw;
      if (key === 'autoUpdate' && typeof raw === 'boolean') next.autoUpdate = raw;
      if ((key === 'theme' || key === 'surface') && isThemeName(raw)) next[key] = raw;
      if (key === 'mode' && MODES.includes(raw)) next.mode = raw;
      if (key === 'colorSafe' && typeof raw === 'boolean') next.colorSafe = raw;
      if (key === 'crystal' && typeof raw === 'boolean') next.crystal = raw;
      if (key === 'font' && isFontChoice(raw)) next.font = raw;
      // The person's own colours and fonts, as a whole: what isn't given is the theme's own again.
      if (key === 'brand' && raw && typeof raw === 'object') next.brand = cleanBrand(raw);
      if (key === 'appLink' && typeof raw === 'boolean') next.appLink = raw;
      if (key === 'tutorial' && TUTORIAL_STATES.includes(raw?.state)) next.tutorial = cleanTutorial(raw);
      // These come in part by part: what isn't named keeps what it had.
      if (['newBooks', 'importing', 'exporting', 'proofing'].includes(key) && raw && typeof raw === 'object') next[key] = { ...next[key], ...raw };
      // The list of pages for new books comes whole.
      if (key === 'backPages' && Array.isArray(raw)) next.backPages = raw;
      if (key === 'channel' && CHANNELS.includes(raw)) next.channel = raw;
      if (key === 'autoBackup' && typeof raw === 'boolean') next.autoBackup = raw;
      if (key === 'seenVersion' && typeof raw === 'string') next.seenVersion = raw;
    }
    this.values = cleanSettings(next);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const temp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(temp, `${JSON.stringify(this.values, null, 2)}\n`);
    fs.renameSync(temp, this.file);
    return this.values;
  }
}

module.exports = { AppSettings, BACK_PAGE_KINDS, DEFAULTS, LANGUAGE_CHOICES, TUTORIAL_STATES, cleanSettings };
