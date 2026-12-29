'use strict';
// What the window talks to: the book, the choices, the last build. It holds nothing of Electron's, so it can be tried on its
// own. Everything the window shows comes out of `state()`; everything it can do is a method.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { assembleBook, importChapters } = require('../import/book');
const { openBookFile } = require('../import/open');
const { compareLayouts, layoutOf } = require('./layout');
const { countWords, createBook, textOfNode, pictureKeys, isText } = require('../../shared/book-model');
const { changeKeepList } = require('../../shared/keep-list');
const { DRAWINGS, designOf, sameDesign } = require('../../shared/book-themes');
const { DrawingError, MAX_BYTES, readDrawing } = require('../artwork/svg');
const { BOOK_LANGUAGES, bookLanguage } = require('../../shared/languages');
const { BUNDLED } = require('../../shared/font-catalog');
const computerFonts = require('../typeset/computer-fonts');
const { refusal } = require('../typeset/resolve-fonts');
const bookPages = require('./book-pages');
const sendBack = require('./send-back');
const { findIn, replaceIn } = require('./find-text');
const { buildBook, withFrontMatter } = require('./pipeline');
const { buildEpub } = require('../epub/write');
const { narrationFiles, writeManuscript } = require('../export/manuscript');
const coverWrap = require('./cover');
const { imageInfo } = require('../artwork/image-size');
const { caseOf, needsSpine, wrapFor } = require('../../shared/cover-wrap');
const { freeName } = require('./free-name');
const { PRINTER_IDS, printerOf } = require('../../shared/printers');
const { ThemeShelf } = require('./theme-shelf');
const { BACK_PAGE_KINDS } = require('../app-settings');
const { PAPER_NAMES, choices, limitsFor, validateSettings, withDefaultSettings } = require('./settings');

const SHOWN_ISSUES = 25;
// The lines of the title pages besides the title, the subtitle and the author. One that is empty is not kept at all.
const TITLE_PAGE_FIELDS = ['series', 'book_number', 'edition', 'editor'];
const sameName = (a, b) => Boolean(a) && Boolean(b) && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
const noted = (report, message) => ({ ...report, warnings: [...(report?.warnings ?? []), message], warningCount: (report?.warningCount ?? 0) + 1 });

// Where a drawing can go: the setting that takes it, its name's, and the setting that puts it to use.
const ART_SLOTS = Object.freeze({
  frame: { art: 'frame_art', name: 'frame_art_name', use: { frame_style: 'drawing' } },
  part: { art: 'frame_part_art', name: 'frame_part_art_name', use: { frame_part_style: 'drawing' } },
  scene: { art: 'scene_art', name: 'scene_art_name', use: { scene_art_use: true } },
  opener: { art: 'opener_art', name: 'opener_art_name', use: { opener_art_use: true } },
  'part-art': { art: 'part_art', name: 'part_art_name', use: { part_art_use: true } },
});
const kept = (settings) => Object.fromEntries(DRAWINGS.flatMap(({ art, name }) => [[art, settings[art]], [name, settings[name]]]));

// The Word files in a folder, in chapter order: by the last number in each name where every file has one, otherwise by name.
function chapterFiles(folder) {
  const names = fs.readdirSync(folder).filter((n) => /\.docx$/i.test(n) && !n.startsWith('~$') && !n.startsWith('.'));
  const numbered = names.map((n) => ({ n, num: [...n.replace(/\.docx$/i, '').matchAll(/\d+/g)].map((m) => Number(m[0])).at(-1) }));
  const byNumber = numbered.every((x) => x.num !== undefined) && new Set(numbered.map((x) => x.num)).size === numbered.length;
  const ordered = byNumber ? numbered.sort((a, b) => a.num - b.num) : numbered.sort((a, b) => a.n.localeCompare(b.n, undefined, { numeric: true }));
  return ordered.map((x, i) => ({ number: byNumber ? x.num : i + 1, file: path.join(folder, x.n) }));
}

// How much of two books' text is the same: the part of the smaller one's paragraphs that the other has too. Quotes are left
// out of the comparison, since one reading of a file may have curled them and another not.
function sharedText(a, b) {
  const paragraphs = (book) => new Set(book.sections.filter(isText).flatMap((s) => textOfNode(s.document).split('\n'))
    .map((line) => line.replace(/["'\u2018-\u201F\u00AB\u00BB\u202F]/gu, '').trim()).filter((line) => line.length >= 20));
  const [one, two] = [paragraphs(a), paragraphs(b)];
  const [fewer, more] = one.size <= two.size ? [one, two] : [two, one];
  return fewer.size ? [...fewer].filter((line) => more.has(line)).length / fewer.size : 0;
}
const SAME_BOOK = 0.2;

// Whether a book just read is the one already here, read again. RT Story Tracker says which book it is. A file or a folder
// says only its name, which two books can share, so it must also be in the same place or hold much of the same text. A project
// from before Press kept a book's source is known by its text alone.
function sameBook(before, after) {
  if (!before) return false;
  const [was, is] = [before.source, after.source];
  if (!was?.key) return sharedText(before, after) >= SAME_BOOK;
  if (was.key !== is.key) return false;
  return is.type === 'story-tracker' || (Boolean(was.path) && was.path === is.path) || sharedText(before, after) >= SAME_BOOK;
}

// What a new picture book or short book starts with, over Press's usual settings; null for a chapter book.
function bookKindSettings(book) {
  if (!book.kind) return null;
  const bleed = book.sections.some((s) => s.type === 'page' && (s.fit === 'bleed' || s.layout === 'spread'));
  return { contents: false, titles_on_right: false, end_blank_even: false, drop_cap: false, body_pt: book.kind === 'picture' ? 18 : 14, bleed };
}

// What readFile read, as takeBook takes it.
function asTaken(file, read) {
  if (read.book.source.type === 'files') read.book.source.path = path.resolve(file);
  return {
    book: read.book,
    details: read.details,
    language: read.language,
    cover: read.cover,
    pictures: read.pictures,
    layout: read.layout,
    listed: read.listed,
    sealed: Boolean(read.sealed),
    fileAuthor: read.fileAuthor,
    report: {
      folder: path.basename(file),
      files: 1,
      warnings: read.warnings.slice(0, SHOWN_ISSUES),
      warningCount: read.warnings.length,
      quoteIssues: read.quoteIssues.reduce((n, q) => n + q.count, 0),
      quoteIssueFiles: read.quoteIssues.slice(0, SHOWN_ISSUES),
    },
  };
}

class Session {
  constructor({ store, workDir, fontFolder, computerFontFolders = null, resourcesPath = null, themes = new ThemeShelf(), now = () => new Date(), prefs = () => ({}) }) {
    this.prefs = prefs; // the app's Preferences, asked each time they matter
    this.themes = themes;
    this.computerFontFolders = computerFontFolders; // null: the system's own
    this.store = store;
    this.workDir = workDir;
    this.fontFolder = fontFolder;
    this.resourcesPath = resourcesPath;
    this.now = now;
    this.book = store.get('book');
    this.details = { title: '', subtitle: '', author: '', ...store.get('details') };
    this.settings = withDefaultSettings(store.get('settings'));
    this.report = store.get('report');
    this.keep = store.get('keep_turns', []);
    this.last = null; // the last build, with its PDF
    this.cover = coverWrap.withDefaultCover(store.get('cover_design')); // the cover's choices
    this.coverArt = store.get('cover_art') ?? {}; // the pictures chosen for it: { full, front, back }, each with its name and base64 data
    this.lastCover = null; // the last cover build, with its PDF
    this.coverBuilding = false;
    this.artIds = store.get('art_ids', []); // the art pages whose pictures the project holds
    this.pictureKeys = store.get('picture_keys', []); // the pictures among the words that the project holds
    this.draft = null; // a quick preview made since, of the book as it is now
    this.building = false;
    this.previewing = false;
    this.settled = Promise.resolve(); // done when no preview is being made
    this.leaving = false; // about to be closed, so no preview may start
    this.changes = 0; // counts everything that makes a preview out of date
    // A project from before pages could be arranged has no title or contents page of its own yet.
    if (this.book) this.book = bookPages.followSwitches(this.book, this.settings);
  }

  forgetDraft() {
    this.draft = null;
    this.changes += 1;
  }

  // What the menus ask, without working out the whole state.
  get hasBook() {
    return Boolean(this.book?.sections?.some(isText));
  }

  get outForEditing() {
    return Boolean(this.book?.source?.returnable && this.store.get('sent_back'));
  }

  get canSave() {
    return Boolean(this.last?.ok && this.last.ready);
  }

  state() {
    const chapters = (this.book?.sections ?? []).filter((s) => s.type === 'chapter').map((s) => ({ id: s.id, title: s.title, words: countWords(textOfNode(s.document)) }));
    const theme = this.themes.get(this.settings.book_theme);
    return {
      pages: bookPages.outline(this.book),
      addable: this.hasBook ? bookPages.ADDABLE.filter((kind) => !(this.book.kind === 'picture' ? ['chapter', 'part', 'art'] : ['page']).includes(kind)).filter((kind) => !(bookPages.GENERATED.has(kind) && this.book.sections.some((s) => s.kind === kind)) && !(kind === 'chapter' && bookPages.readOnlySource(this.book))) : [],
      source: this.book?.source?.type ?? null,
      returnable: Boolean(this.book?.source?.returnable),
      sentBack: this.book?.source?.returnable ? this.store.get('sent_back') ?? null : null,
      bookThemes: this.themes.list().map(({ id, name, about = '', own }) => ({ id, name, about, own })),
      themeChanged: theme ? !sameDesign(theme.design, designOf(this.settings)) : true,
      bookLanguages: BOOK_LANGUAGES.map(({ code, name }) => ({ code, name })),
      hasBook: this.hasBook,
      details: this.details,
      chapters,
      // The book as the Book tab lists it: its parts, the chapters under them, and a prologue and an epilogue.
      contents: (this.book?.sections ?? []).filter((s) => s.type === 'part' || s.type === 'chapter' || s.type === 'page' || (s.type === 'matter' && ['prologue', 'epilogue'].includes(s.kind))).map((s) => ({ id: s.id, type: s.type === 'matter' ? s.kind : s.type, title: [s.title, s.subtitle].filter(Boolean).join(': '), words: s.document ? countWords(textOfNode(s.document)) : 0 })),
      emptyChapters: bookPages.emptyChapters(this.book).map((s) => s.title),
      words: (this.book?.sections ?? []).filter(isText).reduce((n, s) => n + countWords(textOfNode(s.document)), 0),
      report: this.report,
      settings: this.settings,
      keepList: this.keep,
      choices: choices(this.settings.printer),
      // Every print site's sizes and papers, so the window can change site before it asks again.
      siteChoices: Object.fromEntries(PRINTER_IDS.map((id) => [id, choices(id)])),
      sites: PRINTER_IDS.map((id) => ({ id, name: printerOf(id).name })),
      paperNames: PAPER_NAMES,
      limits: limitsFor(this.settings),
      build: this.last ? this.summary(this.last) : null,
      cover: this.coverState(),
    };
  }

  summary(build) {
    if (!build.ok) return { ok: false, reason: build.reason, messages: build.messages, parts: build.parts, problems: build.problems ?? [] };
    return { ok: true, pages: build.pages, contentPages: build.contentPages, checks: build.checks, ready: build.ready, timings: build.timings, previewReady: Boolean(build.preview), previewMessages: build.previewMessages, changes: build.changes, notes: build.notes, repair: build.repair, even: build.even, margins: build.margins, fonts: build.fonts, refresh: build.refresh ?? null, builtAt: build.builtAt, startPages: Object.fromEntries((build.units ?? []).map((unit) => [unit.id, unit.page])) };
  }

  // Reads the Word files in a folder as a book. Returns the state, { error }, or { confirm } when words corrected here, or
  // pages written here, would be lost: asking again with `confirmed` goes ahead.
  importFolder(folder, { confirmed = false } = {}) {
    const got = this.readFolder(folder);
    if (got.error) return got;
    if (got.read.levels) return { confirm: 'headings', levels: got.read.levels };
    return this.takeBook({ ...got.read, confirmed });
  }

  // Reads the folder without taking it in, so it can be known which book it is first. Answers { read } or { error }.
  readFolder(folder, { chapterLevel = null } = {}) {
    if (this.building) return { error: 'Wait for the build to finish.' };
    let files;
    try {
      files = chapterFiles(folder);
    } catch (error) {
      return { error: `That folder can't be read: ${error.message}` };
    }
    if (!files.length) return { error: 'There are no Word (.docx) files in that folder.' };
    // One file with several chapters in it is a whole manuscript, not one chapter: it is read as a book.
    if (files.length === 1) {
      const whole = this.readFile(files[0].file, { chapterLevel });
      if (whole.read?.levels) return whole;
      if (whole.read?.book.sections.filter((s) => s.type === 'chapter').length > 1) return { read: asTaken(files[0].file, whole.read) };
    }
    let imported;
    try {
      imported = importChapters(files, { keepQuotes: true });
    } catch (error) {
      return { error: `The chapters could not be read: ${error.message}` };
    }
    if (!imported.chapters.length) return { error: 'None of those files had any text.' };
    // A chapter is named by its file, so that a page of the author's own keeps its place when the folder is brought in again.
    const named = new Map(files.map((f) => [f.number, `file-${crypto.createHash('sha256').update(path.basename(f.file).toLowerCase()).digest('hex').slice(0, 20)}`]));
    for (const chapter of imported.chapters) chapter.section.id = named.get(chapter.number);
    const name = path.basename(folder);
    const key = `word-folder:${name.toLowerCase()}`;
    const book = assembleBook({ title: name, chapters: imported.chapters, language: this.settings.language });
    book.source = { type: 'files', from: 'word-folder', key, name, path: path.resolve(folder) };
    return { read: {
      book,
      details: { title: name },
      report: {
        folder: name,
        files: files.length,
        warnings: imported.reports.flatMap((r) => r.warnings.map((w) => `${r.file}: ${w}`)).slice(0, SHOWN_ISSUES),
        warningCount: imported.reports.reduce((n, r) => n + r.warnings.length, 0),
        quoteIssues: imported.reports.reduce((n, r) => n + r.quoteIssues.length, 0),
        quoteIssueFiles: imported.reports.filter((r) => r.quoteIssues.length).map((r) => ({ file: r.file, count: r.quoteIssues.length })).slice(0, SHOWN_ISSUES),
      },
    } };
  }

  // Opens a book from one file: an .rtbook, or a Word, Markdown or EPUB file. Answers as importFolder does. An .rtbook holds
  // the book unencrypted, so once the book is safe in the project the file is deleted, and the answer says whether it was.
  openFile(file, { confirmed = false, bytes = null, chapterLevel = null } = {}) {
    const got = this.readFile(file, { bytes, chapterLevel });
    if (got.error) return got;
    // Where it isn't clear which headings are the chapters, the person says before anything is taken in.
    if (got.read.levels) return { confirm: 'headings', levels: got.read.levels };
    return this.takeRead(file, got.read, { confirmed });
  }

  // Reads a book file without taking it in, so the person can be told what it is before it is. Answers { read } or { error }.
  readFile(file, { bytes = null, chapterLevel = null } = {}) {
    if (this.building) return { error: 'Wait for the build to finish.' };
    try {
      return { read: openBookFile(file, { year: this.now().getFullYear(), bytes, chapterLevel }) };
    } catch (error) {
      return { error: error.message };
    }
  }

  // Puts what readFile read in the project, and where it was an .rtbook deletes the file once the book is saved there.
  takeRead(file, read, { confirmed = false } = {}) {
    if (this.building) return { error: 'Wait for the build to finish.' };
    const answer = this.takeBook({ ...asTaken(file, read), confirmed });
    // A file locked with a password holds nothing readable, and is the person's to keep.
    if (answer.confirm || answer.error || read.kind !== 'story-tracker' || read.sealed) return answer;
    try {
      fs.rmSync(file);
      return { ...answer, removed: true };
    } catch (error) {
      return { ...answer, removed: false, removeError: error.message };
    }
  }

  // Puts a book that was just read in the project. The same book again is a refresh: the design, the keep list and the pages
  // added here stay. Another book takes the place of the one that is here.
  // The settings with these choices put on them, or null where they don't go together.
  withChoices(settings, changes) {
    const made = withDefaultSettings({ ...settings, ...changes });
    return validateSettings(made).length ? null : made;
  }

  // A book from files, with what Preferences says to leave out of it left out. It is always said in the notes from the import.
  asPreferred(book, report, importing = {}) {
    if (book.source?.type !== 'files') return { book, report };
    let next = book;
    let notes = report;
    if (importing.emptyChapters === 'leave-out') {
      const bare = bookPages.emptyChapters(next);
      if (bare.length) {
        next = bookPages.leaveOut(next, bare);
        notes = noted(notes, `Left out, as Preferences says, because they have no words: ${bare.map((s) => s.title || '(untitled)').join(', ')}`);
      }
    }
    if (importing.matter === 'drop') {
      const matter = next.sections.filter((s) => s.type === 'matter' && !s.own && !s.generated);
      if (matter.length) {
        next = bookPages.leaveOut(next, matter);
        notes = noted(notes, `Left out, as Preferences says, because they are front or back matter: ${matter.map((s) => s.title || s.kind).join(', ')}`);
      }
    }
    return { book: next, report: notes };
  }

  // A new book with the pages Preferences keeps for the back of new books. A page the book already has is left as the book has it.
  withSavedPages(book, report, saved, language) {
    let next = book;
    const added = [];
    for (const page of saved ?? []) {
      if (next.sections.some((s) => s.type === 'matter' && s.kind === page.kind && (page.kind !== 'other' || s.title === page.title))) continue;
      const made = bookPages.addPage(next, page.kind, { language });
      next = bookPages.editPage(made.book, made.id, { title: page.title, text: page.text });
      added.push(page.title || page.kind);
    }
    return { book: next, report: added.length ? noted(report, `Added at the back, from your pages for new books in Preferences: ${added.join(', ')}`) : report };
  }

  // A page of this book as it is kept for new books: { kind, title, text }, or why it can't be.
  pageForNewBooks(id) {
    const page = this.readPage(id);
    if (page.error) return page;
    if (page.type !== 'matter' || !BACK_PAGE_KINDS.includes(page.kind)) return { error: 'New books can be given an Also By, a Stay Connected, a preview or another page of your own.' };
    if (!page.text?.trim()) return { error: 'That page has no words yet. Write it first.' };
    return { kind: page.kind, title: page.title, text: page.text };
  }

  takeBook({ book, details, language = null, cover = null, pictures = {}, layout = null, listed = false, fileAuthor = '', report, confirmed, sealed = false }) {
    const same = sameBook(this.book, book);
    if (!confirmed && this.hasBook) {
      // Corrections that were sent back are in the copy that comes again, so nothing is lost by taking it.
      if (same && this.book.edited && !this.store.get('sent_back')) return { confirm: 'corrections' };
      // Pages, pictures, a cover, a design: whatever was set or added here would go with the book, so it is never replaced unasked.
      if (!same) return { confirm: 'another' };
    }
    const prefs = this.prefs?.() ?? {};
    ({ book, report } = this.asPreferred(book, report, prefs.importing));
    // A book from RT Story Tracker keeps its words as they arrived, to send back what is corrected here. A picture book and a
    // short book are corrected there instead: what comes back holds chapters, not pages, and a short book's headings are left out.
    const arrived = book.source?.type === 'story-tracker' && !book.kind ? sendBack.baseOf(book) : null;
    if (arrived) book = { ...book, source: { ...book.source, returnable: true } };
    let settings = { ...this.settings, ...(language ? { language } : {}) };
    // What Preferences says a new book starts with. A layout the book arrives with comes after, and wins.
    if (!same) {
      // A new book's title page says "By" above nothing but the name; a book from an older version keeps the page it had.
      settings = { ...settings, author_line: 'by' };
      if (!language && prefs.proofing?.language) settings = this.withChoices(settings, { language: prefs.proofing.language }) ?? settings;
      if (prefs.newBooks?.on) {
        const { on, author, body_pt: size, book_theme: asked, ...wanted } = prefs.newBooks;
        if (size) wanted.body_pt = size;
        const theme = this.themes.get(asked);
        const made = theme && this.withChoices(settings, { ...theme.design, book_theme: asked, ...wanted });
        if (made) settings = made;
        else report = noted(report, 'The choices for new books in Preferences aren’t ones RT Press can use together, so they were not applied. Look at Preferences, then New books.');
      }
    }
    // A new book that had a contents list of its own gets the contents page, in place of the list that was left out.
    if (listed && !same) settings = this.withChoices(settings, { contents: true }) ?? settings;
    // A picture book or a short book starts without what a chapter book has: contents, right-hand openings, a blank end.
    const plain = bookKindSettings(book);
    if (plain && !same) settings = this.withChoices(settings, plain) ?? settings;
    // The layout a book arrives with is for a book that is new here. The same book again keeps what was chosen in Press.
    if (layout && !same) {
      const theme = layout.book_theme ? this.themes.get(layout.book_theme) : null;
      const { book_theme: asked, ...choices } = layout;
      const wanted = withDefaultSettings({ ...settings, ...(theme ? { ...theme.design, book_theme: asked, ...plain } : {}), ...choices });
      if ((asked && !theme) || validateSettings(wanted).length) report = { ...report, warnings: [...(report?.warnings ?? []), 'Some of the layout choices in the file aren’t ones RT Press can use, so the choices that were here are kept. Set them on the Interior tab.'], warningCount: (report?.warningCount ?? 0) + 1 };
      else settings = wanted;
    }
    let next;
    if (same) {
      next = bookPages.keepOwnPages(this.book, book);
      // What was built before is what the next build is measured against, to show which pages moved.
      const layout = this.store.get('layout');
      if (layout) this.store.set('compare_with', layout);
    } else {
      next = book;
      if (this.hasBook) {
        // What belonged to the other book goes with it.
        this.keep = [];
        settings.pin_pages = null;
        this.store.set('keep_turns', this.keep);
        this.cover = coverWrap.withDefaultCover();
        this.coverArt = {};
        this.lastCover = null;
        this.store.set('cover_design', this.cover);
        this.store.set('cover_art', this.coverArt);
      }
      this.store.set('layout', null);
      this.store.set('compare_with', null);
    }
    if (!same) ({ book: next, report } = this.withSavedPages(next, report, prefs.backPages, settings.language));
    // What was typed here stays with the same book, and what was typed before the first book came in stays too. Another book
    // has its own title, and takes nothing from the one that was here: not its author's name either.
    const another = this.hasBook && !same;
    const typed = another ? { title: '', subtitle: '', author: '' } : { ...this.details };
    const more = Object.fromEntries(TITLE_PAGE_FIELDS.map((name) => [name, typed[name] || details[name] || '']).filter(([, value]) => value));
    // Versions before 1.3.0 filled in the name from the file's properties. The same book again drops that name, unless it was
    // typed or chosen here.
    if (same && sameName(typed.author, fileAuthor) && typed.author !== this.store.get('author_chosen', null)) {
      typed.author = '';
      report = noted(report, 'The author’s name was taken off, because it had come from the file’s properties. Type the name the book is by in the Author box.');
    }
    // An empty Author box takes the name in Preferences, and never one from a file.
    this.details = { title: typed.title || details.title || '', subtitle: typed.subtitle || details.subtitle || '', author: typed.author || prefs.newBooks?.author || '', ...more };
    // A book that came with its own title page switches keeps them as they are set.
    this.book = bookPages.followSwitches(next, settings);
    this.settings = settings;
    this.report = report;
    this.last = null;
    this.forgetDraft();
    this.store.set('st_base', arrived);
    this.store.set('sealed', sealed); // from a file locked with a password: Connect Claude never reaches it
    this.store.set('sent_back', null);
    for (const [key, picture] of Object.entries(pictures)) this.store.set(`picture:${key}`, picture);
    this.pictureKeys = [...new Set([...this.pictureKeys, ...Object.keys(pictures)])];
    this.store.set('book', this.book);
    this.pruneImages();
    this.store.set('details', this.details);
    this.store.set('settings', this.settings);
    this.store.set('report', this.report);
    if (cover || !same) this.store.set('cover', cover);
    return { ...this.state(), refreshed: same };
  }

  // Writes the file that takes the book back to RT Story Tracker. Gives what App Link says about it, and how many chapters changed.
  writeReturn(file, note = '') {
    const base = this.store.get('st_base');
    if (!this.book?.source?.returnable || !base) return { error: 'Only a book from RT Story Tracker can be sent back. Bring the book in again from there first.' };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, sendBack.returnFile({ book: this.book, base, note }), { mode: 0o600 });
    return { book_id: sendBack.theirs(this.book.id), title: this.book.title, changed: sendBack.changed(this.book, base).length };
  }

  // What RT Author Desk is told about a finished book: what it is and how long, never a word of it.
  finished() {
    if (this.outForEditing) return { error: 'This book is out for re-editing in RT Story Tracker, so it is not sent to RT Author Desk yet.' };
    if (!this.canSave) return { error: 'Build the book first. It is sent when every check passes.' };
    const isbn = String(this.cover.isbn ?? '').trim();
    return {
      book_id: sendBack.theirs(this.book.id),
      title: this.details.title || this.book.title,
      author: this.details.author ?? '',
      format: this.settings.format,
      pages: this.last.pages,
      trim: this.settings.trim,
      printer: this.settings.printer,
      ...(isbn ? { isbn } : {}),
      date: this.last.builtAt.slice(0, 10),
    };
  }

  // The book is out for re-editing until it comes again, or the mark is cleared by hand.
  markSentBack(note = '') {
    this.store.set('sent_back', { at: this.now().toISOString(), note: String(note).slice(0, 2000) });
    return this.state();
  }

  clearSentBack() {
    this.store.set('sent_back', null);
    return this.state();
  }

  // Puts a ready-made book in the project, as an import would: the tutorial's practice book comes in this way.
  loadBook(book, details) {
    this.book = bookPages.followSwitches(book, this.settings);
    this.details = { title: details.title ?? book.title, subtitle: details.subtitle ?? '', author: details.author ?? '' };
    this.report = null;
    this.last = null;
    this.store.set('book', this.book);
    this.pruneImages();
    this.store.set('details', this.details);
    this.store.set('report', this.report);
    return this.state();
  }

  setDetails({ title, subtitle, author, ...rest }) {
    this.forgetDraft();
    const line = (value) => String(value ?? '').slice(0, 200);
    if (line(author) !== this.details.author) this.store.set('author_chosen', line(author));
    const more = TITLE_PAGE_FIELDS.map((name) => [name, line(rest[name] ?? this.details[name]).trim()]).filter(([, value]) => value);
    this.details = { title: line(title), subtitle: line(subtitle), author: line(author), ...Object.fromEntries(more) };
    this.store.set('details', this.details);
    return this.state();
  }

  // The drawings are only changed by choosing them: settings that don't name one keep the one there is.
  setSettings(settings) {
    const merged = withDefaultSettings({ ...kept(this.settings), ...settings });
    const problems = validateSettings(merged);
    if (problems.length) return { error: problems.map((p) => p.message).join('. '), problems };
    this.settings = merged;
    this.forgetDraft();
    this.store.set('settings', this.settings);
    if (this.book) this.keepBook(bookPages.followSwitches(this.book, this.settings));
    return this.state();
  }

  keepBook(book) {
    if (book === this.book) return;
    this.book = book;
    this.store.set('book', book);
    this.pruneImages();
  }

  // The pictures of art pages are kept beside the book, one each; one whose page is gone is let go, so the project doesn't keep it.
  pruneImages() {
    const now = (this.book?.sections ?? []).filter((s) => s.type === 'art').map((s) => s.id);
    const held = new Set([...this.artIds.filter((id) => now.includes(id)), ...now.filter((id) => this.store.get(`image:${id}`))]);
    for (const id of this.artIds) if (!now.includes(id)) this.store.set(`image:${id}`, null);
    this.artIds = [...held];
    this.store.set('art_ids', this.artIds);
    const among = pictureKeys(this.book);
    for (const key of this.pictureKeys) if (!among.includes(key)) this.store.set(`picture:${key}`, null);
    this.pictureKeys = among;
    this.store.set('picture_keys', among);
  }

  // The book's pictures, for the typesetter and the exports: { section id: { type, data } } for art pages, and
  // { 'pic-<name>': { type, data } } for the pictures among the words.
  images() {
    const art = (this.book?.sections ?? []).filter((s) => s.type === 'art').map((s) => [s.id, this.store.get(`image:${s.id}`)]);
    const among = pictureKeys(this.book).map((key) => [`pic-${key}`, this.store.get(`picture:${key}`)]);
    return Object.fromEntries([...art, ...among].filter(([, picture]) => picture));
  }

  // Reads a picture for a page: a PNG or a JPEG that a printer takes. Gives { image: { name, type, width, height }, picture: { type, data } } or { error }.
  readPicture(file) {
    let data;
    try {
      if (fs.statSync(file).size > 40 * 1024 * 1024) return { error: 'That picture is too large: 40 MB is the most.' };
      data = fs.readFileSync(file);
    } catch {
      return { error: 'That picture can’t be read.' };
    }
    const info = imageInfo(data);
    if (!info) return { error: 'A picture on a page is a PNG or a JPEG. That file is neither.' };
    if (info.alpha) return { error: 'That picture has transparency, which KDP can’t print. Save it again without transparency, on a white background.' };
    const type = info.type === 'png' ? 'image/png' : 'image/jpeg';
    return { image: { name: path.basename(file).replace(/[\u0000-\u001f]/g, '').slice(0, 255), type, width: info.width, height: info.height }, picture: { type, data: data.toString('base64') } };
  }

  // Adds a page that is a picture, after the story.
  addArtPage(file) {
    const got = this.readPicture(file);
    if (got.error) return { error: got.error };
    const id = `page-${crypto.randomUUID()}`;
    this.store.set(`image:${id}`, got.picture);
    const title = got.image.name.replace(/\.[^.]+$/, '');
    const result = this.changePages((book) => bookPages.addArtPage(book, { id, image: got.image, title }));
    if (result.error) this.store.set(`image:${id}`, null);
    return result;
  }

  // Puts another picture on an art page, or a picture on a picture book's page.
  replaceArtPicture(id, file) {
    const got = this.readPicture(file);
    if (got.error) return { error: got.error };
    const held = this.book?.sections.find((s) => s.id === id && (s.type === 'art' || (s.type === 'page' && s.own)));
    if (!held) return { error: 'That page is not in the book.' };
    if (held.type === 'page') return this.pagePicture(held, got);
    this.store.set(`image:${id}`, got.picture);
    return this.changePages((book) => bookPages.editPage(book, id, { image: got.image }));
  }

  // A picture book's page keeps its picture as a picture among the words is kept: by what is in it, so the typesetter and the
  // exports find it the same way. A page of words only gets its picture above the words.
  pagePicture(held, got) {
    const file = crypto.createHash('sha256').update(got.picture.data).digest('hex').slice(0, 32);
    this.store.set(`picture:${file}`, got.picture);
    const changes = { image: { file, ...got.image }, ...(held.layout === 'words-only' ? { layout: 'words-below' } : {}) };
    const result = this.changePages((book) => bookPages.editPage(book, held.id, changes));
    if (result.error && !this.pictureKeys.includes(file)) this.store.set(`picture:${file}`, null);
    return result;
  }

  // A new picture book, made here: square pages, large text, bleed on, and one page to start from.
  startPictureBook() {
    if (this.hasBook) return { error: 'Start a new book first.' };
    const empty = createBook({ id: `book-${crypto.randomUUID()}`, title: '', language: this.settings.language });
    const book = bookPages.addPage({ ...empty, kind: 'picture' }, 'page', { language: this.settings.language }).book;
    this.settings = this.withChoices(this.settings, { ...bookKindSettings(book), bleed: true, title_page: false, trim: { width_in: 8.5, height_in: 8.5 } }) ?? this.settings;
    this.store.set('settings', this.settings);
    return this.loadBook(book, {});
  }

  // ---- the book's pages ----

  // Every change to the pages goes through here. It answers with the new state, or { error }.
  changePages(change) {
    if (this.building) return { error: 'Wait for the build to finish.' };
    if (!this.hasBook) return { error: 'There is no book to set yet. Import some chapters first.' };
    let result;
    try {
      result = change(this.book);
    } catch (error) {
      return { error: error.message };
    }
    const { book, id = null } = result.book ? result : { book: result };
    this.keepBook(book);
    this.forgetDraft();
    // The switches say whether the book has these two pages, so taking one out turns its switch off.
    const has = (kind) => book.sections.some((s) => s.kind === kind);
    this.settings = { ...this.settings, title_page: has('title-page'), contents: has('contents') };
    this.store.set('settings', this.settings);
    return { ...this.state(), ...(id ? { page: id } : {}) };
  }

  addPage(kind) {
    return this.changePages((book) => bookPages.addPage(book, kind, { details: this.details, year: this.now().getFullYear(), language: this.settings.language }));
  }

  readPage(id) {
    try {
      return bookPages.readPage(this.book, id);
    } catch (error) {
      return { error: error.message };
    }
  }

  // A change to something that came from the book's file is a correction, which bringing the file in again would undo.
  corrected(book, id, next) {
    const theirs = (b) => b.sections.filter((s) => !s.own);
    const changed = JSON.stringify(theirs(book)) !== JSON.stringify(theirs(next));
    return changed ? { ...next, edited: true } : next;
  }

  find(query, options = {}) {
    return { matches: findIn(this.book, query, { matchCase: options.matchCase === true }) };
  }

  replaceAll(query, replacement, options = {}) {
    if (this.building) return { error: 'Wait for the build to finish.' };
    let done = null;
    const answer = this.changePages((book) => {
      done = replaceIn(book, query, replacement, { matchCase: options.matchCase === true });
      return done.replaced ? { ...done.book, edited: true } : book;
    });
    return answer.error ? answer : { state: answer, replaced: done.replaced, pages: done.pages };
  }

  editPage(id, changes) {
    return this.changePages((book) => this.corrected(book, id, bookPages.editPage(book, id, changes ?? {})));
  }

  movePage(id, by) {
    return this.changePages((book) => this.corrected(book, id, bookPages.movePage(book, id, by)));
  }

  removePage(id) {
    return this.changePages((book) => {
      const next = bookPages.removePage(book, id);
      if (!next.sections.some(isText)) throw new Error(this.book.kind === 'picture' ? 'A book needs at least one page.' : 'A book needs at least one chapter.');
      return this.corrected(book, id, next);
    });
  }

  // Takes out the chapters that are a heading with no words, and keeps their names for the notes from the import. It isn't a
  // correction: no words go with them, and opening the file again brings them back.
  leaveOutEmpty() {
    const gone = bookPages.emptyChapters(this.book);
    if (!gone.length) return this.state();
    const answer = this.changePages((book) => bookPages.leaveOut(book, gone));
    if (answer.error || !this.report) return answer;
    this.report = { ...this.report, leftOut: [...(this.report.leftOut ?? []), ...gone.map((s) => s.title)] };
    this.store.set('report', this.report);
    return this.state();
  }

  // ---- book themes ----

  // Choosing a theme fills in its design; everything else about the interior stays as it was.
  applyBookTheme(id) {
    const theme = this.themes.get(id);
    if (!theme) return { error: 'That book theme is not here.' };
    // A theme with no drawing of its own leaves the author's where it is, unused, to be chosen again.
    const design = { ...theme.design };
    for (const { art, name } of DRAWINGS) if (!design[art]) [design[art], design[name]] = [this.settings[art], this.settings[name]];
    // A design with smaller type than the author's floor is taken at the floor.
    if (this.settings.body_floor_pt && design.body_pt < this.settings.body_floor_pt) design.body_pt = this.settings.body_floor_pt;
    return this.setSettings({ ...this.settings, ...design, book_theme: id });
  }

  // Reads a drawing for one of the places a drawing can go, and puts it there. A drawing Press can't draw, or that doesn't
  // fit, is refused with why, and nothing changes.
  chooseArt(slot, file) {
    const place = Object.hasOwn(ART_SLOTS, slot) ? ART_SLOTS[slot] : null;
    if (!place) return { error: 'There is nowhere for that drawing to go.' };
    let text;
    try {
      // Far more than a drawing may be, so that a large picture is still read and told that it isn't one.
      if (fs.statSync(file).size > 64 * MAX_BYTES) throw new DrawingError('That file is too large to be a drawing for a page.');
      text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
      readDrawing(text);
    } catch (error) {
      return { error: error instanceof DrawingError ? error.message : `That file can’t be read: ${error.message}` };
    }
    return this.setSettings({ ...this.settings, ...place.use, [place.art]: text, [place.name]: path.basename(file).replace(/[\u0000-\u001f]/g, '').slice(0, 255) });
  }

  saveBookTheme(name) {
    try {
      const id = this.themes.save(name, this.settings);
      return this.setSettings({ ...this.settings, book_theme: id });
    } catch (error) {
      return { error: error.message };
    }
  }

  deleteBookTheme(id) {
    try {
      this.themes.remove(id);
    } catch (error) {
      return { error: error.message };
    }
    return this.state();
  }

  // The fonts a book's text can be set in: the ones that come with Press, and the computer's own, each with why it can't be
  // used where it can't. The symbol font sets ornaments, not text, so it isn't offered.
  fontChoices() {
    const own = new Set(BUNDLED.map((f) => f.family.toLowerCase()));
    this.found ??= computerFonts.scan(this.computerFontFolders ?? computerFonts.fontFolders());
    return {
      bundled: BUNDLED.filter((f) => f.kind !== 'symbols').map(({ family, kind, standsInFor = null }) => ({ family, kind, standsInFor })),
      computer: [...this.found.values()].filter((f) => !own.has(f.family.toLowerCase()))
        .map((f) => ({ family: f.family, reason: refusal(computerFonts.pickStyles(f.faces))?.reason ?? null }))
        .sort((a, b) => a.family.localeCompare(b.family)),
    };
  }

  // Puts a sentence on the list of page turns to leave split, or takes it off.
  setKept(sentence, keep) {
    try {
      this.keep = changeKeepList(this.keep, sentence, Boolean(keep));
    } catch (error) {
      return { error: error.message };
    }
    this.store.set('keep_turns', this.keep);
    return this.state();
  }

  async build(onStep = () => {}) {
    if (this.building) return { ok: false, reason: 'busy', messages: 'A build is already running.' };
    this.building = true;
    this.forgetDraft();
    try {
      const result = await buildBook({ book: this.book, settings: this.settings, details: this.details, keep: this.keep, workDir: this.workDir, fontFolder: this.fontFolder, computerFontFolders: this.computerFontFolders, resourcesPath: this.resourcesPath, now: this.now, onStep, images: this.images() });
      this.last = { ...result, builtAt: this.now().toISOString() };
      if (result.ok) this.rememberLayout();
      return this.summary(this.last);
    } finally {
      this.building = false;
    }
  }

  // Where everything fell is kept, and after the book is brought in again, what moved is worked out from it.
  rememberLayout() {
    const layout = layoutOf(this.last);
    const before = this.store.get('compare_with');
    if (before) {
      this.last.refresh = compareLayouts(before, layout);
      this.store.set('compare_with', null);
    }
    this.store.set('layout', layout);
  }

  // The pages as the design stands now, as pictures: set once, with nothing mended or checked, and no file to save. It never
  // stands in the way: the book can be changed or built while it is made, and then what it made is thrown away.
  preview() {
    if (this.building || this.previewing || this.leaving) return Promise.resolve({ ok: false, reason: 'busy' });
    const making = this.makePreview();
    this.settled = making.catch(() => {});
    return making;
  }

  // Waits until no preview is being made, and lets none start after: for before a project and its folders are thrown away.
  async leave() {
    this.leaving = true;
    this.forgetDraft();
    await this.settled;
  }

  async makePreview() {
    this.previewing = true;
    const asked = this.changes;
    try {
      const result = await buildBook({ book: this.book, settings: this.settings, details: this.details, workDir: path.join(this.workDir, 'draft'), fontFolder: this.fontFolder, computerFontFolders: this.computerFontFolders, resourcesPath: this.resourcesPath, now: this.now, quick: true, assumePages: this.last?.pages ?? null, images: this.images() });
      if (asked !== this.changes) return { ok: false, reason: 'out-of-date' };
      if (!result.ok) return { ok: false, reason: result.reason, messages: result.messages, parts: result.parts, problems: result.problems ?? [] };
      this.draft = result;
      return { ok: true, pages: result.pages, startPages: Object.fromEntries(result.units.map((unit) => [unit.id, unit.page])) };
    } finally {
      this.previewing = false;
    }
  }

  // One page of the preview as a picture the window can show.
  page(number) {
    const files = (this.draft ?? this.last)?.preview?.files;
    if (!files || !Number.isInteger(number) || number < 1 || number > files.length) return null;
    return `data:image/png;base64,${fs.readFileSync(files[number - 1]).toString('base64')}`;
  }

  // Writes the finished file where the author chose. Only a file that passed every check is saved.
  exportTo(file) {
    if (!this.last?.ok) return { error: 'There is no finished file yet. Build the book first.' };
    if (!this.last.ready) return { error: `The file did not pass: ${this.last.checks.filter((c) => !c.ok).map((c) => c.summary).join('; ')}` };
    if (/\p{Extended_Pictographic}/u.test(path.basename(file))) return { error: 'KDP refuses a file with emoji in its name. Save it under another name.' };
    fs.writeFileSync(file, this.last.pdf);
    return { ok: true, file, bytes: this.last.pdf.length };
  }

  // The book as an ebook (EPUB 3, what KDP takes for Kindle), written where the author chose. It needs no build first: an ebook
  // has no pages to set. Its cover is the front picture chosen on the Cover tab, or the book's own from RT Story Tracker.
  exportEbookTo(file, { withCover = true } = {}) {
    if (!this.hasBook) return { error: 'There is no book to save yet. Import some chapters first.' };
    if (/\p{Extended_Pictographic}/u.test(path.basename(file))) return { error: 'KDP refuses a file with emoji in its name. Save it under another name.' };
    // An ebook has no half title: it opens on its title page.
    const set = withFrontMatter(this.book, { ...this.settings, half_title: false }, this.details);
    const own = this.store.get('cover');
    const cover = withCover ? this.coverArt.front ?? (own?.data ? own : null) : null;
    let bytes;
    try {
      bytes = buildEpub({ book: set, details: this.details, images: this.images(), cover, sceneBreak: this.settings.scene_break, contentsTitle: bookLanguage(set.language).contents, documentsItalic: this.settings.documents_italic, now: this.now() });
    } catch (error) {
      return { error: error.message };
    }
    fs.writeFileSync(file, bytes);
    return { ok: true, file, bytes: bytes.length, cover: Boolean(cover) };
  }

  // The book's words for another program: Word, Markdown, a web page, plain text, or a narrator's script.
  exportTextTo(file, format) {
    if (!this.hasBook) return { error: 'There is no book to save yet. Import some chapters first.' };
    const set = withFrontMatter(this.book, { ...this.settings, half_title: false }, this.details);
    let made;
    try {
      made = writeManuscript(format, { book: set, details: this.details, images: this.images(), sceneBreak: this.settings.scene_break });
      fs.writeFileSync(file, made.bytes);
    } catch (error) {
      return { error: error.message };
    }
    return { ok: true, file, bytes: made.bytes.length, left: made.left };
  }

  // The audiobook's words for whoever narrates it, a file a chapter, in a folder made for them.
  exportNarrationTo(folder) {
    if (!this.hasBook) return { error: 'There is no book to save yet. Import some chapters first.' };
    const set = withFrontMatter(this.book, { ...this.settings, half_title: false }, this.details);
    try {
      const files = narrationFiles({ book: set, details: this.details, sceneBreak: this.settings.scene_break });
      fs.mkdirSync(folder, { recursive: true });
      for (const file of files) fs.writeFileSync(path.join(folder, file.name), file.text);
      return { ok: true, file: folder, files: files.length };
    } catch (error) {
      return { error: error.message };
    }
  }

  // The square cover an audiobook shop asks for, written as a PNG.
  async exportAudioCoverTo(file) {
    if (!this.hasBook) return { error: 'There is no book to save yet. Import some chapters first.' };
    const made = await coverWrap.buildAudioCover({
      cover: this.cover, details: this.details, art: this.coverArt, bookCover: this.bookCover(), settings: this.settings,
      fontFolder: this.fontFolder, computerFontFolders: this.computerFontFolders, resourcesPath: this.resourcesPath, workDir: path.join(this.workDir, 'audio-cover'),
    });
    if (!made.ok) return { error: made.messages };
    fs.copyFileSync(made.picture, file);
    return { ok: true, file, notes: made.notes };
  }

  // ---- The cover wrap ----

  // The page count the cover is set for: the book's, as last built, or where there is no build yet the one the author gave.
  coverPages() {
    if (this.last?.ok && Number.isInteger(this.last.pages)) return { pages: this.last.pages, from: 'book' };
    return Number.isInteger(this.cover.pages) ? { pages: this.cover.pages, from: 'author' } : { pages: null, from: null };
  }

  // What a cover is made from, as one string, so that a cover made from something else can be told as out of date.
  coverKey() {
    const art = Object.fromEntries(Object.entries(this.coverArt).map(([slot, one]) => [slot, [one.name, one.data.length, one.width, one.height]]));
    const own = this.store.get('cover');
    const { format, trim, paper, body_font: body, title_font: title, subtitle_font: subtitle } = this.settings;
    return JSON.stringify({ format, printer: this.settings.printer, cover: this.cover, art, own: own?.data ? own.data.length : 0, title: this.details.title, subtitle: this.details.subtitle, author: this.details.author, trim, paper, body, title_font: title, subtitle_font: subtitle, pages: this.coverPages().pages });
  }

  // ---------------------------------------------------------------- paperback and hardcover together
  // Each edition's choices, with the sizes its print site offers. A size an edition doesn't have gives way to the nearest one,
  // and says so, so the author can pick another before anything is built.
  editions() {
    const saved = this.store.get('editions') ?? {};
    const { printer, trim, format } = this.settings;
    const offered = choices(printerOf(printer).id);
    const same = (a, b) => a.width_in === b?.width_in && a.height_in === b?.height_in;
    const apart = (a, b) => Math.abs(a.width_in - b.width_in) + Math.abs(a.height_in - b.height_in);
    return {
      covers: saved.covers ?? true,
      list: ['paperback', 'hardcover'].filter((edition) => offered[edition]?.length).map((edition) => {
        const trims = offered[edition];
        const wanted = saved.trim?.[edition] ?? trim;
        const exact = trims.find((t) => same(t, wanted));
        // A custom size stays a paperback's own.
        const custom = !exact && edition === 'paperback' && wanted.custom ? { width_in: wanted.width_in, height_in: wanted.height_in, custom: true } : null;
        const nearest = [...trims].sort((a, b) => apart(a, wanted) - apart(b, wanted))[0];
        const chosen = exact ?? custom ?? nearest;
        return {
          edition,
          on: saved.on?.[edition] ?? true,
          trims: (custom ? [custom, ...trims] : trims).map((t) => ({ width_in: t.width_in, height_in: t.height_in, custom: Boolean(t.custom) })),
          trim: { width_in: chosen.width_in, height_in: chosen.height_in, custom: Boolean(chosen.custom) },
          instead: !exact && !custom ? { width_in: wanted.width_in, height_in: wanted.height_in } : null,
          isbn: saved.isbn?.[edition] ?? (edition === format ? this.cover.isbn : ''),
        };
      }),
    };
  }

  // Changes the choices for making editions together: only what is given.
  setEditions({ edition, on, trim, isbn, covers } = {}) {
    const saved = this.store.get('editions') ?? {};
    const next = { ...saved };
    if (typeof covers === 'boolean') next.covers = covers;
    if (edition === 'paperback' || edition === 'hardcover') {
      if (typeof on === 'boolean') next.on = { ...next.on, [edition]: on };
      if (typeof isbn === 'string') next.isbn = { ...next.isbn, [edition]: isbn.slice(0, 40).trim() };
      if (trim && Number.isFinite(trim.width_in) && Number.isFinite(trim.height_in)) next.trim = { ...next.trim, [edition]: { width_in: trim.width_in, height_in: trim.height_in, custom: Boolean(trim.custom) } };
    }
    this.store.set('editions', next);
    return this.editions();
  }

  // Builds every ticked edition and saves its interior, and its cover, into one folder, each file with the edition in its name.
  // The book's own settings aren't touched. Nothing is written unless all of them pass, so the folder never holds half a set.
  // `free` gives a name no file has, for where earlier files are to be kept.
  async saveEditions(folder, { name = 'book', free = (file) => file } = {}) {
    if (!this.book) return { error: 'There is no book yet.' };
    if (this.building || this.coverBuilding) return { error: 'A build is already running.' };
    const plan = this.editions();
    const wanted = plan.list.filter((e) => e.on);
    if (!wanted.length) return { error: 'Tick at least one edition.' };
    const site = printerOf(this.settings.printer);
    this.building = true;
    this.forgetDraft();
    try {
      const made = [];
      for (const { edition, trim, isbn } of wanted) {
        const stopped = (why) => ({ error: edition === 'hardcover' ? `Hardcover: ${why}` : `Paperback: ${why}` });
        const settings = withDefaultSettings({ ...this.settings, format: edition, trim });
        const problems = validateSettings(settings);
        if (problems.length) return stopped(problems.map((p) => p.message).join('. '));
        const workDir = path.join(this.workDir, 'editions', edition);
        const built = await buildBook({ book: this.book, settings, details: this.details, keep: this.keep, workDir, fontFolder: this.fontFolder, computerFontFolders: this.computerFontFolders, resourcesPath: this.resourcesPath, now: this.now, images: this.images() });
        if (!built.ok) return stopped(built.messages);
        if (!built.ready) return stopped(built.checks.filter((c) => !c.ok).map((c) => c.summary).join('; '));
        made.push({ file: `${name} - ${edition} - interior.pdf`, data: built.pdf });
        if (!plan.covers) continue;
        if (edition === 'hardcover') {
          const limits = caseOf(site.id);
          if (!limits) return stopped(`Press doesn’t make a hardcover cover for ${site.name} yet: untick the covers to save the interiors.`);
          if (built.pages < limits.least_pages || built.pages > limits.most_pages) return stopped(`${site.name} makes a hardcover from ${limits.least_pages} to ${limits.most_pages} pages, and this book has ${built.pages}.`);
        }
        const coverDir = path.join(workDir, 'cover');
        fs.mkdirSync(coverDir, { recursive: true });
        const cover = await coverWrap.buildCover({
          trim: settings.trim, pages: built.pages, paper: settings.paper, cover: { ...this.cover, isbn, spine_in: edition === 'paperback' ? this.cover.spine_in : null },
          details: this.details, art: this.coverArt, bookCover: this.bookCover(), settings, fontFolder: this.fontFolder, computerFontFolders: this.computerFontFolders,
          resourcesPath: this.resourcesPath, workDir: coverDir, output: path.join(coverDir, 'cover.pdf'), preview: false, now: this.now,
        });
        if (!cover.ok) return stopped(cover.messages);
        if (!cover.ready) return stopped(cover.checks.filter((c) => !c.ok).map((c) => c.summary).join('; '));
        for (const part of cover.parts ?? [{ output: cover.output }]) made.push({ file: `${name} - ${edition} - ${part.side ? `${part.side} ` : ''}cover.pdf`, data: fs.readFileSync(part.output) });
      }
      const files = made.map(({ file, data }) => {
        const to = free(path.join(folder, file));
        fs.writeFileSync(to, data);
        return path.basename(to);
      });
      return { ok: true, folder, files };
    } catch (error) {
      return { error: `The files could not be saved: ${error.message}` };
    } finally {
      this.building = false;
    }
  }

  // The book's own cover, from RT Story Tracker, as the cover maker takes it.
  bookCover() {
    const own = this.store.get('cover');
    return own?.data ? { type: own.type, width: own.width, height: own.height, data: own.data } : null;
  }

  // Why no cover can be made for the edition and page count as they stand, or null where one can.
  coverRefusal() {
    const { pages } = this.coverPages();
    if (this.settings.format !== 'hardcover') return null;
    const site = printerOf(this.settings.printer);
    const made = caseOf(site.id);
    if (!made) return `Press doesn’t make a hardcover cover for ${site.name} yet: use its cover template.`;
    if (!pages || (pages >= made.least_pages && pages <= made.most_pages)) return null;
    return `${site.name} makes a hardcover from ${made.least_pages} to ${made.most_pages} pages, and this book has ${pages}.`;
  }

  // What the Cover tab shows: the choices, the pictures (named, never their bytes), the spine, and the last cover build.
  coverState() {
    const settings = this.settings;
    const { pages, from } = this.coverPages();
    const wrap = pages ? wrapFor({ trim: settings.trim, pages, paper: settings.paper, format: settings.format, printer: settings.printer, spine_in: this.cover.spine_in }) : null;
    const built = this.lastCover;
    const art = Object.fromEntries(coverWrap.ART_SLOTS.map((slot) => {
      const one = this.coverArt[slot];
      return [slot, one ? { name: one.name, width: one.width, height: one.height } : null];
    }));
    const kept = this.store.get('cover');
    return {
      supported: this.coverRefusal() === null,
      refusal: this.coverRefusal(),
      cover: this.cover,
      art,
      // The book's own cover, from RT Story Tracker, stands in for the front where none is chosen.
      bookCover: kept?.data ? { width: kept.width, height: kept.height } : null,
      pages,
      pagesFrom: from,
      spine_in: wrap?.spine_in ?? null,
      spineText: wrap ? Boolean(wrap.spineText) : null,
      // A paperback for a site that publishes no spine formula: the width is typed in.
      asksSpine: settings.format === 'paperback' && needsSpine(settings.printer),
      // The front and back go as two files.
      parts: Boolean(wrap?.parts),
      siteName: printerOf(settings.printer).name,
      size: wrap ? { width_in: wrap.width_in, height_in: wrap.height_in, bleed_in: wrap.bleed_in, spine_x_in: wrap.spine.x_in, spine_width_in: wrap.spine.width_in } : null,
      // The book's pages (or its paper) changed since the cover was last built, so its spine is the old width.
      spineMoved: built?.ok && wrap && built.wrap.spine_in !== wrap.spine_in ? { was: built.wrap.pages, now: pages, was_in: built.wrap.spine_in, now_in: wrap.spine_in } : null,
      build: built ? { stale: built.key !== this.coverKey(), ok: built.ok, messages: built.messages ?? null, checks: built.checks ?? [], ready: Boolean(built.ready), bytes: built.bytes ?? 0, pages: built.wrap?.pages ?? null, pictureReady: Boolean(built.picture), builtAt: built.builtAt } : null,
    };
  }

  // Changes the cover's choices: only the ones given. Where a choice is wrong, says so and changes nothing.
  setCover(changes) {
    if (!changes || typeof changes !== 'object') return { error: 'There is nothing to change.' };
    const next = coverWrap.withDefaultCover({ ...this.cover, ...changes, design: { ...this.cover.design, ...(changes.design ?? {}) } });
    if (changes.pages !== undefined) {
      if (changes.pages === null || changes.pages === '') delete next.pages;
      else if (!Number.isInteger(changes.pages) || changes.pages < printerOf(this.settings.printer).marginPages[0] || changes.pages > printerOf(this.settings.printer).marginPages[1]) return { error: `The page count is a whole number from ${printerOf(this.settings.printer).marginPages[0]} to ${printerOf(this.settings.printer).marginPages[1]}.` };
    }
    const problems = coverWrap.validateCover(next);
    if (problems.length) return { error: problems[0].message, problems };
    this.cover = next;
    this.store.set('cover_design', this.cover);
    return this.state();
  }

  // Reads a picture for one place on the cover and keeps it. A file that isn't a PNG or JPEG is refused with why.
  setCoverArt(slot, file) {
    if (!coverWrap.ART_SLOTS.includes(slot)) return { error: 'There is nowhere for that picture to go.' };
    const got = coverWrap.readArt(file);
    if (got.error) return { error: got.error };
    this.coverArt = { ...this.coverArt, [slot]: { ...got.art, name: path.basename(file).replace(/[\u0000-\u001f]/g, '').slice(0, 255) } };
    this.store.set('cover_art', this.coverArt);
    // The photo and the logo are pieces on the cover, and leave the art behind them as it is.
    if (slot === 'photo' || slot === 'logo') return this.state();
    // A picture for a place not yet in use turns that way of placing art on.
    const mode = slot === 'full' ? 'full' : 'split';
    if (this.cover.art_mode !== mode) return this.setCover({ art_mode: mode });
    return this.state();
  }

  removeCoverArt(slot) {
    if (!coverWrap.ART_SLOTS.includes(slot)) return { error: 'There is nowhere for that picture to go.' };
    const { [slot]: gone, ...rest } = this.coverArt;
    this.coverArt = rest;
    this.store.set('cover_art', this.coverArt);
    return this.state();
  }

  // Builds the cover as it stands, with a picture of it for the window. `options` says: the template alone, or the guides over it.
  async buildCover(options = {}) {
    if (this.coverBuilding) return { ok: false, messages: 'A cover is already being made.' };
    const refusal = this.coverRefusal();
    if (refusal) return { ok: false, messages: refusal };
    const { pages } = this.coverPages();
    if (!pages) return { ok: false, messages: 'The spine needs the book’s page count. Build the book first, or give the number of pages in the Cover tab.' };
    this.coverBuilding = true;
    try {
      const output = path.join(this.workDir, 'cover', options.template ? 'template.pdf' : 'cover.pdf');
      fs.mkdirSync(path.dirname(output), { recursive: true });
      const result = await coverWrap.buildCover({
        trim: this.settings.trim, pages, paper: this.settings.paper, cover: this.cover, details: this.details, art: this.coverArt,
        bookCover: this.bookCover(),
        settings: this.settings, fontFolder: this.fontFolder, computerFontFolders: this.computerFontFolders, resourcesPath: this.resourcesPath,
        workDir: path.join(this.workDir, 'cover'), output, template: Boolean(options.template), guides: Boolean(options.guides), preview: options.preview !== false, now: this.now,
      });
      if (options.template) return result.ok ? { ok: true, output: result.output, picture: result.picture } : result;
      this.lastCover = { ...result, key: this.coverKey(), builtAt: this.now().toISOString() };
      return this.coverState().build;
    } finally {
      this.coverBuilding = false;
    }
  }

  // The cover as a picture the window can show, with or without the guides.
  coverPicture() {
    const files = this.lastCover?.picture?.files;
    if (!files?.length) return null;
    return `data:image/png;base64,${fs.readFileSync(files[0]).toString('base64')}`;
  }

  // Writes the finished cover where the author chose. Only a cover that passed every check is saved.
  exportCoverTo(file) {
    if (!this.lastCover?.ok) return { error: 'There is no finished cover yet. Make the cover first.' };
    if (this.lastCover.key !== this.coverKey()) return { error: 'Something has changed since the cover was made. Make the cover again.' };
    if (!this.lastCover.ready) return { error: `The cover did not pass: ${this.lastCover.checks.filter((c) => !c.ok).map((c) => c.summary).join('; ')}` };
    if (/\p{Extended_Pictographic}/u.test(path.basename(file))) return { error: 'KDP refuses a file with emoji in its name. Save it under another name.' };
    if (this.lastCover.parts) {
      // Two files, named from the one chosen, and neither over a file already there.
      const stem = file.replace(/\.pdf$/i, '');
      const saved = this.lastCover.parts.map((part) => {
        const to = freeName(`${stem} - ${part.side}.pdf`);
        fs.copyFileSync(part.output, to);
        return to;
      });
      return { ok: true, file: saved[0], files: saved, bytes: this.lastCover.bytes };
    }
    fs.copyFileSync(this.lastCover.output, file);
    return { ok: true, file, bytes: this.lastCover.bytes };
  }

  // The template for a cover artist: the whole page with the bleed, the trim, the spine and the safe areas marked, as a PDF, or as a
  // PNG at 300 pixels to the inch where the file's name ends in .png.
  async exportTemplateTo(file) {
    if (/\p{Extended_Pictographic}/u.test(path.basename(file))) return { error: 'KDP refuses a file with emoji in its name. Save it under another name.' };
    const made = await this.buildCover({ template: true, preview: /\.png$/i.test(file) });
    if (!made.ok) return { error: made.messages };
    if (/\.png$/i.test(file)) {
      if (!made.picture?.files?.length) return { error: 'The template picture could not be made.' };
      fs.copyFileSync(made.picture.files[0], file);
    } else fs.copyFileSync(made.output, file);
    return { ok: true, file };
  }

  // What is half typed, copied here as it is typed, for a sign-out that ends the app without asking anything (Linux).
  // It is kept in the book's own encrypted project and nowhere else. Null once it is saved or thrown away.
  keepTyped(typed) {
    const text = typed ? JSON.stringify(typed) : '';
    this.store.set('typed', text && text.length < 4_000_000 ? JSON.parse(text) : null);
  }

  typedCopy() {
    return this.store.get('typed') ?? null;
  }

  close() {
    this.store.close();
  }
}

module.exports = { sameBook, Session, chapterFiles };
