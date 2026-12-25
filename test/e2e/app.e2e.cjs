'use strict';
// Starts the real app and uses it the way a person would, through every part of the frame. On Linux this runs under xvfb-run.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const pkg = require('../../package.json');
const { TYPST_VERSION } = require('../../src/shared/typst-version');
const { readPdf } = require('../../src/main/pdf/read');
const { textItems } = require('../../src/main/pdf/text');
const { readSharedTheme } = require('../../src/main/theme/loader');
const measureContrast = require('./contrast.cjs');
const { strToU8, zipSync } = require('fflate');
const { practiceBook } = require('../../src/main/press/practice');
const { toText } = require('../../src/shared/page-text');
const { fileIn, prepare } = require('../../src/main/typeset/bundled-fonts');
const { bundledFamily } = require('../../src/shared/font-catalog');
const { madeUpFont } = require('../helpers/font.cjs');
const { pageMarks } = require('../../src/main/pdf/content');
const { AppLink, call } = require('../../src/main/app-link');
const { GROUPS, base, bookTab, command, configHome, crowdedLabels, gone, interiorTab, launch, madeUpChapters, opened, packaged, profile, root, shared, textIs, unnamed, visible } = require('./harness.cjs');

// A book from one file, in a profile of its own: opened, corrected, opened again, replaced by an .rtbook, and refreshed.
async function bookFiles() {
  const folder = path.join(base, 'book-files');
  fs.mkdirSync(folder, { recursive: true });
  const choice = path.join(folder, 'choice.txt');
  const choose = (file) => fs.writeFileSync(choice, file);
  const markdown = path.join(folder, 'The Lantern Road.md');
  const practice = practiceBook();
  fs.writeFileSync(markdown, `---\nauthor: A. Practice\n---\n\n${practice.sections.map((s) => `# ${s.title}\n\n${toText(s.document)}`).join('\n\n')}\n\n[a link](https://example.invalid)\n`);
  const rtbook = path.join(folder, 'orchard.rtbook');
  const send = (extra = '') => {
    const book = { id: 'e2e-1', title: 'The Iron Orchard', language: 'en', details: { author: 'A. Grower' }, sections: practice.sections.map(({ type, id, title, document }, i) => ({ type, id, title, document: i === 2 && extra ? { ...document, content: [...document.content, { type: 'paragraph', content: [{ type: 'text', text: extra }] }] } : document })) };
    fs.writeFileSync(rtbook, Buffer.from(zipSync({ 'book.json': strToU8(JSON.stringify(book)) })));
    choose(rtbook);
  };
  const app = await launch({ RTPRESS_TEST_PICK_FILE: choice, RTPRESS_USER_DATA: path.join(folder, 'profile') });
  try {
    const { window, errors } = await opened(app);
    await window.click('#tour-not-now');
    const rebuild = async () => {
      await window.click('#build');
      await window.waitForSelector('#results:not([hidden])');
      await window.waitForFunction(() => !document.getElementById('export').disabled, null, { timeout: 120000 });
    };
    // Choosing nothing changes nothing.
    choose('');
    await window.click('#open-empty');
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.equal(await window.locator('#chapters li').count(), 0);
    choose(markdown);
    await window.click('#open-empty');
    await window.waitForSelector('#chapters li');
    assert.deepEqual([await window.locator('#chapters li').count(), await window.inputValue('#title'), await window.inputValue('#author')], [8, 'The Lantern Road', ''], 'the name in the file does not fill the Author box');
    await window.evaluate(() => { document.getElementById('import-notes').open = true; });
    assert.match(await window.textContent('#import-notes-list'), /Links are not printed/);
    await rebuild();

    // A chapter corrected here; bringing the file in again asks before undoing it.
    const firstText = async () => {
      await command(window, 'book-pages');
      await window.click('#pages-list li[data-kind="chapter"] .page-edit');
      await visible(window, '#page-editor');
      return window.inputValue('#edit-text');
    };
    const closePages = async () => {
      await window.click('#pages-done');
      await gone(window, '#pages');
    };
    const original = await firstText();
    await window.fill('#edit-text', `Corrected here.\n\n${original}`);
    await window.click('#edit-save');
    await gone(window, '#page-editor');
    await closePages();
    await command(window, 'open-book');
    await visible(window, '#replace-book');
    assert.match(await window.textContent('#replace-book'), /Replace your corrections\?/);
    assert.deepEqual((await measureContrast(app, window)).failures, [], 'the question meets WCAG AA');
    assert.deepEqual(await unnamed(window), []);
    await window.click('#replace-no');
    await gone(window, '#replace-book');
    assert.match(await firstText(), /^Corrected here\./, 'saying no keeps the corrections');
    await window.click('#edit-cancel');
    await closePages();
    await command(window, 'open-book');
    await window.click('#replace-yes');
    await textIs(window, '#step', /^The book was brought in again/);
    assert.equal(await firstText(), original);
    await window.click('#edit-cancel');
    await closePages();

    // An .rtbook: read-only, deleted once read, and a newer copy of it says what moved.
    send();
    await command(window, 'open-book');
    // It is another book than the one that is open, so it is asked about first, and the file is still there until the answer.
    await visible(window, '#replace-book');
    assert.match(await window.textContent('#replace-book'), /Replace this book\?/);
    assert.equal(fs.existsSync(rtbook), true, 'asking deletes nothing');
    await window.click('#replace-yes');
    await textIs(window, '#step', /The \.rtbook file was deleted, because it held your book unencrypted/);
    assert.equal(fs.existsSync(rtbook), false);
    await visible(window, '#source-note');
    await command(window, 'book-pages');
    await visible(window, '#pages');
    // Its chapters can be corrected and sent back, but not taken out.
    assert.equal(await window.locator('#pages-list li[data-kind="chapter"] .page-edit').count(), 8);
    assert.equal(await window.locator('#pages-list li[data-kind="chapter"] .page-remove').count(), 0);
    assert.equal(await window.locator('#pages-list li[data-kind="title-page"] .page-edit').count(), 1);
    assert.equal(await window.locator('#page-kind option[value="chapter"]').count(), 0);
    await closePages();
    await rebuild();
    assert.equal(await window.isVisible('#refresh-note'), false);
    send('A new last line, sent from where the words live.');
    await command(window, 'open-book');
    await textIs(window, '#step', /^The book was brought in again/);
    await rebuild();
    await visible(window, '#refresh-note');
    assert.match(await window.textContent('#refresh-note'), /^Since the book was brought in again, \d+ of \d+ pages changed: [\d–, ]+\./);
    assert.deepEqual((await measureContrast(app, window)).failures, []);

    // And in Spanish, with nothing left in English: the same refresh, and the question about another book.
    await window.evaluate(() => window.rtPress.saveAppSettings({ language: 'es' }));
    await command(window, 'preferences');
    await window.selectOption('#pref-language', 'es');
    await textIs(window, '#prefs-title', /^Preferencias$/);
    await window.click('#prefs-done');
    send('Another line again.');
    await command(window, 'open-book');
    await textIs(window, '#step', /El libro se ha traído de nuevo.*El archivo \.rtbook se ha eliminado/);
    await rebuild();
    await textIs(window, '#refresh-note', /Desde que el libro se trajo de nuevo/);
    await command(window, 'book-pages');
    await window.selectOption('#page-kind', 'note');
    await window.click('#page-add');
    await visible(window, '#page-editor');
    await window.fill('#edit-text', 'Mine.');
    await window.click('#edit-save');
    await gone(window, '#page-editor');
    await closePages();
    choose(markdown);
    await command(window, 'open-book');
    await visible(window, '#replace-book');
    await textIs(window, '#replace-title', /^¿Sustituir este libro\?$/);
    await window.click('#replace-yes');
    await window.waitForFunction(() => document.getElementById('title').value === 'The Lantern Road');
    await textIs(window, '#import-summary', /The Lantern Road\.md/);

    // Headings with nothing under them are named in the notes, and left out only when that is chosen.
    const bare = path.join(folder, 'Bare Headings.md');
    fs.writeFileSync(bare, '# One\n\nWords here.\n\n# Notes\n\n# Two\n\nMore words.\n\n# Further Reading\n');
    choose(bare);
    await command(window, 'open-book');
    await visible(window, '#replace-book');
    await window.click('#replace-yes');
    await textIs(window, '#import-summary', /Bare Headings\.md/);
    await bookTab(window);
    await visible(window, '#leave-out-empty');
    assert.equal(await window.locator('#chapters li').count(), 4, 'nothing is taken out unasked');
    await textIs(window, '#empty-chapters-text', /^Capítulos sin texto: 2\./);
    assert.match(await window.textContent('#import-notes-list'), /“Notes”, “Further Reading”/);
    assert.deepEqual((await measureContrast(app, window)).failures, [], 'the offer meets WCAG AA');
    assert.deepEqual(await unnamed(window), []);
    await window.focus('#leave-out-empty');
    await window.keyboard.press('Enter');
    await window.waitForSelector('#empty-chapters', { state: 'hidden' });
    assert.equal(await window.locator('#chapters li').count(), 2);
    assert.match(await window.textContent('#import-notes-list'), /Omitidos.*“Notes”, “Further Reading”/s);
    assert.equal(await window.evaluate(() => document.activeElement.id), 'import-notes-summary', 'the keyboard goes to the notes');
    assert.deepEqual(await window.evaluate(() => window.rtPressUntranslated()), [], 'nothing was left in English');
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
}

// The start screen and Close book: each book keeps a project of its own, and a question answered no changes nothing.
async function startScreen() {
  const folder = path.join(base, 'start-screen');
  fs.mkdirSync(folder, { recursive: true });
  const choice = path.join(folder, 'choice.txt');
  const choose = (file) => fs.writeFileSync(choice, file);
  const made = (title, words) => {
    const file = path.join(folder, `${title}.md`);
    fs.writeFileSync(file, `---\ntitle: ${title}\n---\n\n# One\n\n${Array.from({ length: 8 }, (_, i) => `The ${words} reached paragraph ${i} of the made-up story and waited there.`).join('\n\n')}\n`);
    return file;
  };
  const first = made('First Made Up', 'ferryman');
  const second = made('Second Made Up', 'lighthouse keeper');
  const app = await launch({ RTPRESS_TEST_START: '', RTPRESS_TEST_PICK_FILE: choice, RTPRESS_USER_DATA: path.join(folder, 'profile') });
  try {
    const { window, errors } = await opened(app);
    await visible(window, '#start');
    if (await window.isVisible('#tour-not-now')) await window.click('#tour-not-now');
    const isOpen = (title) => window.waitForFunction((t) => document.getElementById('start').hidden && document.getElementById('title').value === t, title);
    const heldTitle = () => window.evaluate(async () => (await window.rtPress.getState()).details.title);
    const closeBook = async () => {
      await command(window, 'close-book');
      await visible(window, '#start');
    };
    assert.equal(await window.isVisible('#start-none'), true);
    assert.deepEqual((await measureContrast(app, window)).failures, [], 'the start screen meets WCAG AA');
    assert.deepEqual(await unnamed(window), []);
    await window.click('#start-tracker');
    await visible(window, '#tracker');
    await window.click('#tracker-cancel');
    await gone(window, '#tracker');

    choose(first);
    await window.click('#start-open');
    await isOpen('First Made Up');
    await visible(window, '#tb-close');
    // A correction, so that bringing this file in again has a question to ask later.
    const editFirstPage = async () => {
      await command(window, 'book-pages');
      await window.click('#pages-list li[data-kind="chapter"] .page-edit');
      await visible(window, '#page-editor');
    };
    await editFirstPage();
    // A small correction, as a person's is: most of the words stay, so the file is still known as this book.
    await window.fill('#edit-text', `Corrected here.\n\n${await window.inputValue('#edit-text')}`);
    await window.click('#edit-save');
    await gone(window, '#page-editor');
    await window.click('#pages-done');
    await gone(window, '#pages');

    await closeBook();
    assert.equal(await window.locator('#start-recents li').count(), 1);
    assert.equal(await window.isVisible('#tb-close'), false);
    // Another book, from the start screen: a project of its own, so there is nothing to replace and nothing to ask.
    choose(second);
    await window.click('#start-open');
    await isOpen('Second Made Up');

    // The first book's file again, from inside the second: it has corrections, so Press asks. No leaves the second book open.
    choose(first);
    await command(window, 'open-book');
    await visible(window, '#replace-book');
    assert.match(await window.textContent('#replace-book'), /Replace your corrections\?/);
    await window.click('#replace-no');
    await gone(window, '#replace-book');
    assert.equal(await heldTitle(), 'Second Made Up', 'answering no leaves the open book as the open book');

    await closeBook();
    assert.equal(await window.locator('#start-recents li').count(), 2);
    await window.locator('#start-recents .start-book', { hasText: 'First Made Up' }).click();
    await isOpen('First Made Up');
    await editFirstPage();
    assert.match(await window.inputValue('#edit-text'), /^Corrected here\.\n\nThe ferryman/, 'the correction was kept while another book was open');

    // Closing the book over a half-typed page saves it, without asking.
    await window.fill('#edit-text', 'Not saved yet.');
    await command(window, 'close-book');
    await visible(window, '#start');
    await window.locator('#start-recents .start-book', { hasText: 'First Made Up' }).click();
    await isOpen('First Made Up');
    await editFirstPage();
    assert.equal(await window.inputValue('#edit-text'), 'Not saved yet.', 'closing the book saved it');
    await window.click('#edit-cancel');
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
}

// Preferences in use: what a new book starts with, find and replace, a backup copy opened again, and the page preview.
async function preferencesInUse() {
  const folder = path.join(base, 'preferences-in-use');
  fs.mkdirSync(folder, { recursive: true });
  const choice = path.join(folder, 'choice.txt');
  const file = path.join(folder, 'Kettles.md');
  const chapter = (n) => `# Chapter ${n}\n\n${Array.from({ length: 30 }, (_, i) => `The kettle of chapter ${n} reached paragraph ${i} of the made-up story, waited there a while, and then went on down the road.`).join('\n\n')}\n`;
  fs.writeFileSync(file, `---\ntitle: Kettles\n---\n\n${[1, 2, 3, 4, 5, 6].map(chapter).join('\n')}`);
  fs.writeFileSync(choice, file);
  const app = await launch({ RTPRESS_TEST_PICK_FILE: choice, RTPRESS_USER_DATA: path.join(folder, 'profile') });
  try {
    const { window, errors } = await opened(app);
    if (await window.isVisible('#tour-not-now')) await window.click('#tour-not-now');
    const settings = () => window.evaluate(() => window.rtPress.appSettings());
    const state = () => window.evaluate(() => window.rtPress.getState());
    const until = async (check, what) => {
      for (let tries = 0; tries < 100; tries += 1) {
        if (await check()) return;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      assert.fail(what);
    };
    await command(window, 'preferences');
    await visible(window, '#preferences[open]');
    for (const tab of ['general', 'appearance', 'new-books', 'import', 'export', 'proofing', 'files', 'updates', 'link', 'privacy', 'about']) {
      await window.click(`#prefs-tab-${tab}`);
      assert.deepEqual((await measureContrast(app, window)).failures, [], `Preferences, ${tab}: meets WCAG AA`);
      assert.deepEqual(await unnamed(window), [], `Preferences, ${tab}: every control has a name`);
    }
    await window.click('#prefs-tab-new-books');
    assert.equal(await window.isDisabled('#pref-body'), true, 'the choices wait for the switch');
    await window.fill('#pref-author', 'A. Pen Name');
    await window.locator('#pref-author').dispatchEvent('change');
    await window.check('#pref-new-on');
    await window.selectOption('#pref-body', '13');
    await until(async () => (await settings()).newBooks.body_pt === 13, 'the text size is kept');
    await window.keyboard.press('Escape');
    await gone(window, '#preferences');

    await window.click('#open-empty');
    await window.waitForSelector('#chapters li', { state: 'attached' });
    let now = await state();
    assert.deepEqual([now.details.author, now.settings.body_pt], ['A. Pen Name', 13], 'the new book starts with what Preferences says');

    await command(window, 'find-text');
    await visible(window, '#find');
    await window.fill('#find-query', 'kettle of chapter 3');
    await window.press('#find-query', 'Enter');
    await textIs(window, '#find-said', /^Found: 30$/);
    assert.equal(await window.locator('#find-results li').count(), 1);
    assert.deepEqual((await measureContrast(app, window)).failures, []);
    await window.click('#find-done');
    await gone(window, '#find');
    await command(window, 'replace-text');
    await window.fill('#find-query', 'kettle');
    await window.fill('#find-replacement', 'teapot');
    await window.click('#find-replace');
    await textIs(window, '#find-said', /^Replaced: 180$/);
    await window.click('#find-done');
    await gone(window, '#find');

    // A page kept for new books is listed in Preferences, and can be taken off the list.
    await command(window, 'book-pages');
    await visible(window, '#pages');
    await window.selectOption('#page-kind', 'also-by');
    await window.click('#page-add');
    await visible(window, '#page-editor');
    await window.fill('#edit-title', 'Also by the kettle');
    await window.fill('#edit-text', 'A second kettle.');
    await window.click('#edit-save');
    await gone(window, '#page-editor');
    await window.click('.page-keep');
    await until(async () => (await settings()).backPages.length === 1, 'the page is kept for new books');
    await window.click('#pages-done');
    await gone(window, '#pages');
    await command(window, 'preferences');
    await visible(window, '#preferences[open]');
    await window.click('#prefs-tab-new-books');
    await textIs(window, '#pref-back-pages', /Also by the kettle/);
    assert.deepEqual((await measureContrast(app, window)).failures, [], 'the list of pages for new books meets WCAG AA');
    assert.deepEqual(await unnamed(window), []);
    await window.click('.pref-back-remove');
    await until(async () => (await settings()).backPages.length === 0, 'and can be taken off the list');
    await window.keyboard.press('Escape');
    await gone(window, '#preferences');

    // Before it replaced anything it saved a backup copy, and that copy opens as a book of its own with the old words.
    await command(window, 'preferences');
    await window.click('#prefs-tab-files');
    await window.waitForSelector('#pref-backups li');
    assert.equal(await window.locator('#pref-backups li').count(), 1);
    await window.locator('#pref-backups .pref-restore').click();
    await gone(window, '#preferences');
    const count = (query) => window.evaluate(async (q) => (await window.rtPress.findText(q, {})).matches.reduce((n, m) => n + m.count, 0), query);
    await until(async () => (await count('teapot')) === 0 && (await count('kettle')) === 180, 'the copy holds the words as they were');
    now = await window.evaluate(() => window.rtPress.startInfo());
    assert.equal(now.atStart, false);

    // The page preview: one page at a time and larger, then back.
    await window.click('#build');
    await window.waitForSelector('#results:not([hidden])');
    await window.waitForFunction(() => document.getElementById('page-right').naturalWidth > 0, null, { timeout: 120000 });
    await command(window, 'preview-one');
    await textIs(window, '#spread-label', /^Pages 1 of \d+$/);
    await window.click('#next');
    await textIs(window, '#spread-label', /^Pages 2 of \d+$/);
    assert.equal(await window.isVisible('.sheet.left'), false);
    const before = await window.locator('#page-right').boundingBox();
    await command(window, 'preview-zoom-in');
    await command(window, 'preview-zoom-in');
    await until(async () => (await window.locator('#page-right').boundingBox()).width > before.width * 1.2, 'the page is larger');
    await command(window, 'preview-fit');
    await command(window, 'preview-two');
    await textIs(window, '#spread-label', /^Pages 2–3 of \d+$/);
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
}

// Made-up fonts added to the computer's own: one that may go in a PDF, and one for every reason a font may not. A machine's
// real fonts don't have them all, and some have none. [family, embedding flag, style, why it is refused]
const PRETEND = [
  ['Zz Open Face', 0, 'Regular', null],
  ['Zz Locked Face', 2, 'Regular', 'Its embedding flag forbids putting it in a document.'],
  ['Zz Subset Face', 0x108, 'Regular', 'Its embedding flag forbids putting in only some of its letters, which is how a PDF holds a font.'],
  ['Zz Picture Face', 0x208, 'Regular', 'Its embedding flag allows only pictures of its letters to be put in a document.'],
  ['Zz Unflagged Face', 'none', 'Regular', 'It has no embedding flag to say that it may be put in a document.'],
  ['Zz Heavy Face', 0, 'Bold', 'It has no regular style that can be used.'],
];
function pretendFonts() {
  const folder = path.join(base, 'pretend-fonts');
  fs.mkdirSync(folder, { recursive: true });
  const from = prepare();
  for (const [family, fsType, style] of PRETEND) {
    for (const each of family === 'Zz Open Face' ? ['Regular', 'Italic'] : [style]) {
      const source = fileIn(from, bundledFamily('Libre Baskerville'), each.toLowerCase());
      fs.writeFileSync(path.join(folder, `${family}-${each}.ttf`), madeUpFont(source, { family, style: each, fsType }));
    }
  }
  return folder;
}

// The Settings window: sections listed on the left and one shown on the right, as tall as the tallest needs and no taller than the screen,
// closed by Escape, Done, the cross and a click on the page beside it, but not by a click inside it or by letting go outside it.
async function settingsWindow() {
  const app = await launch({ RTPRESS_USER_DATA: path.join(base, 'settings-window'), RTPRESS_TEST_VAULT: 'memory' });
  try {
    const { window, errors } = await opened(app);
    if (await window.isVisible('#tour-not-now')) await window.click('#tour-not-now');
    const IDS = ['general', 'appearance', 'new-books', 'import', 'export', 'proofing', 'privacy', 'about', 'files', 'link', 'updates'];
    const shown = () => window.evaluate(() => [...document.querySelectorAll('#preferences .rt-prefs-pane > section')].filter((s) => !s.hidden).map((s) => s.id || s.querySelector('[id^="prefs-"]').id));
    await command(window, 'preferences');
    await visible(window, '#preferences[open]');
    assert.deepEqual(await window.locator('#preferences .rt-prefs-nav button').allTextContents(), ['General', 'Appearance', 'New books', 'Import', 'Export', 'Proofing', 'Privacy', 'AI and Claude', 'About', 'Backups', 'Linked Apps', 'Updates']);
    assert.deepEqual(await shown(), ['prefs-general'], 'it opens on General');
    // Moving between sections never changes the size of the window.
    const size = () => window.evaluate(() => { const r = document.getElementById('preferences').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
    const first = await size();
    for (const id of IDS) {
      await window.click(`#prefs-tab-${id}`);
      assert.deepEqual(await shown(), [`prefs-${id}`]);
      assert.equal(await window.getAttribute(`#prefs-tab-${id}`, 'aria-current'), 'true');
      assert.deepEqual(await size(), first, `${id}: the window keeps its size`);
    }
    // The list is gone through with Tab, and Enter chooses.
    await window.click('#prefs-tab-general');
    await window.focus('#prefs-tab-general');
    await window.keyboard.press('Tab');
    assert.equal(await window.evaluate(() => document.activeElement.id), 'prefs-tab-appearance');
    await window.keyboard.press('Enter');
    assert.deepEqual(await shown(), ['prefs-appearance']);
    // What the sections hold is still reached by Tab, and only the chosen section's controls are.
    await window.click('#prefs-tab-updates');
    assert.equal(await window.locator('#pref-updates').isVisible(), true);
    assert.equal(await window.locator('#pref-language').isVisible(), false, 'a section that is not chosen is not drawn');
    assert.deepEqual(await unnamed(window), []);
    // It fits the screen: a window too short for the tallest section keeps the head and the foot and scrolls the section.
    for (const [width, height] of [[960, 470], [760, 480], [560, 700], [1280, 720]]) {
      await window.setViewportSize({ width, height });
      await new Promise((resolve) => setTimeout(resolve, 200));
      const fit = await window.evaluate(() => {
        const box = document.getElementById('preferences').getBoundingClientRect();
        const foot = document.querySelector('#preferences .rt-prefs-foot').getBoundingClientRect();
        return { top: box.top, bottom: box.bottom, left: box.left, right: box.right, footBottom: foot.bottom, w: innerWidth, h: innerHeight };
      });
      assert.ok(fit.top >= 0 && fit.bottom <= fit.h && fit.left >= 0 && fit.right <= fit.w, `${width}x${height}: inside the window ${JSON.stringify(fit)}`);
      assert.ok(fit.footBottom <= fit.h, `${width}x${height}: Done is in sight`);
    }
    await window.setViewportSize({ width: 1280, height: 720 });
    // A click inside it does not close it, and letting go outside after pressing inside does not either.
    await window.click('#preferences h2');
    assert.equal(await window.locator('#preferences[open]').count(), 1);
    const box = await window.evaluate(() => { const r = document.getElementById('preferences').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    await window.mouse.move(box.x + 40, box.y + 20);
    await window.mouse.down();
    await window.mouse.move(5, 5);
    await window.mouse.up();
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(await window.locator('#preferences[open]').count(), 1, 'a drag that ends outside is not a click outside');
    // A click on the page beside it closes it, and so do Escape, the cross and Done.
    await window.mouse.click(5, 5);
    await gone(window, '#preferences');
    for (const how of ['Escape', '#prefs-x', '#prefs-done']) {
      await command(window, 'preferences');
      await visible(window, '#preferences[open]');
      if (how === 'Escape') await window.keyboard.press('Escape');
      else await window.click(how);
      await gone(window, '#preferences');
    }
    // Reopened, it is on General again, and Help Center is one click away.
    await command(window, 'preferences');
    await window.click('#prefs-tab-link');
    await window.click('#prefs-done');
    await gone(window, '#preferences');
    // Preferences reads its settings before it opens, so it is waited for.
    await command(window, 'preferences');
    await visible(window, '#preferences[open]');
    assert.deepEqual(await shown(), ['prefs-general']);
    await window.click('#prefs-help');
    await gone(window, '#preferences');
    await visible(window, '#help[open]');
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
}

// The suite's one update card: a made-up update is announced to the window; the card shows at the bottom without taking the keyboard,
// meets contrast, says Later with Escape and leaves a dot on Help, and a version that can't replace itself gets the download page.
async function updateCard() {
  const app = await launch({ RTPRESS_USER_DATA: path.join(base, 'update-card') });
  try {
    const { window, errors } = await opened(app);
    if (await window.isVisible('#tour-not-now')) await window.click('#tour-not-now');
    const tell = (status) => app.evaluate(({ BrowserWindow }, s) => { BrowserWindow.getAllWindows()[0].webContents.send('press:update', s); }, status);
    assert.equal(await window.locator('.rt-update-notice:visible').count(), 0, 'no card while there is nothing to say');
    await tell({ state: 'downloading', version: '9.9.9' });
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await window.locator('.rt-update-notice:visible').count(), 0, 'no card while it downloads');
    const before = await window.evaluate(() => document.activeElement?.id ?? '');
    await tell({ state: 'ready', version: '9.9.9' });
    await window.waitForSelector('.rt-update-notice:visible');
    assert.match(await window.textContent('.rt-update-notice'), /Version 9\.9\.9 is ready to install\./);
    assert.deepEqual(await window.locator('.rt-update-notice button').allTextContents(), ['Restart to update', 'Later']);
    assert.equal(await window.evaluate(() => document.activeElement?.id ?? ''), before, 'the card does not take the keyboard');
    const box = await window.evaluate(() => { const c = document.querySelector('.rt-update-notice').getBoundingClientRect(); const t = document.querySelector('.toolbar').getBoundingClientRect(); return { top: c.top, bottomOfToolbar: t.bottom, width: c.width, window: innerWidth }; });
    assert.ok(box.top > box.bottomOfToolbar, 'the card does not cover the toolbar');
    assert.deepEqual((await measureContrast(app, window)).failures, [], 'the update card meets WCAG AA');
    // Restart to update asks the app to restart (what it does then is the updater's, tested on its own); the card stays up.
    await app.evaluate(({ ipcMain }) => {
      global.__restarts = 0;
      ipcMain.removeHandler('press:install-update');
      ipcMain.handle('press:install-update', () => { global.__restarts += 1; return { ok: true, value: true }; });
    });
    await window.click('.rt-update-primary');
    assert.equal(await app.evaluate(() => global.__restarts), 1, 'Restart to update asks the app once');
    // In a narrow window the card still fits.
    await window.setViewportSize({ width: 560, height: 780 });
    await new Promise((r) => setTimeout(r, 300));
    const narrow = await window.evaluate(() => { const c = document.querySelector('.rt-update-notice').getBoundingClientRect(); return { left: c.left, right: c.right }; });
    assert.ok(narrow.left >= 0 && narrow.right <= 560, `fits in 560px (${Math.round(narrow.left)} to ${Math.round(narrow.right)})`);
    await window.setViewportSize({ width: 1180, height: 780 });
    // Later, with Escape on the card: gone, a dot on Help, focus back where it was.
    await window.focus('.rt-update-later');
    await window.keyboard.press('Escape');
    await window.waitForSelector('.rt-update-notice', { state: 'hidden' });
    assert.equal(await window.getAttribute('#tb-help', 'data-update-dot'), '', 'a dot on Help');
    await tell({ state: 'ready', version: '9.9.9' });
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await window.locator('.rt-update-notice:visible').count(), 0, 'Later holds for that version');
    await tell({ state: 'available', version: '9.9.10' });
    await window.waitForSelector('.rt-update-notice:visible');
    assert.deepEqual(await window.locator('.rt-update-notice button').allTextContents(), ['Open the download page', 'Later'], 'a newer version brings it back, with the download page');
    assert.match(await window.textContent('.rt-update-notice'), /Version 9\.9\.10 is available\./);
    assert.equal(await window.locator('[data-update-dot]').count(), 0, 'the dot gives way to the card');
    // The download page is this project's Releases page, opened in the person's browser.
    await app.evaluate(({ shell }) => { global.__opened = []; shell.openExternal = async (url) => { global.__opened.push(url); }; });
    await window.click('.rt-update-primary');
    await window.waitForFunction(() => true);
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(await app.evaluate(() => global.__opened), ['https://github.com/neogentrics/rt-press/releases'], 'Open the download page opens Press’s Releases page');
    // In Spanish it is the same card in the window's words.
    await command(window, 'preferences');
    await visible(window, '#preferences[open]');
    await window.selectOption('#pref-language', 'es');
    await window.click('#prefs-done');
    await gone(window, '#preferences');
    await window.waitForFunction(() => /Abrir la página de descarga/.test(document.querySelector('.rt-update-notice')?.textContent ?? ''));
    assert.match(await window.textContent('.rt-update-notice'), /La versión 9\.9\.10 está disponible\./);
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
}

// Link all: another app starts this one with --link-all=<its id>. With the switch off, one question; only a click turns it on, the same
// click links that app (it is not asked again), and without the flag nothing is asked and nothing listens. From the source only.
async function linkAll() {
  if (packaged) return;
  const folder = path.join(base, 'link-all');
  fs.mkdirSync(folder, { recursive: true });
  const mine = path.join(shared, 'rt-press.json');
  const environment = (answer) => ({ RTPRESS_USER_DATA: path.join(folder, 'profile'), RTPRESS_TEST_VAULT: 'memory', RTPRESS_TEST_LINK_ALL_ANSWER: answer, RTPRESS_TEST_LINK_ANSWER: 'silent' });
  const open = async (answer, argv) => {
    const app = await launch(environment(answer), argv);
    const { window } = await opened(app);
    if (await window.isVisible('#tour-not-now')) await window.click('#tour-not-now');
    return { app, window };
  };
  const waitFor = async (check, what) => {
    for (let tries = 0; tries < 100; tries += 1) {
      if (await check()) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.fail(`never: ${what}`);
  };
  fs.rmSync(mine, { force: true });
  // No flag: no question and no listener, even though the test would say yes.
  let { app, window } = await open('link', []);
  try {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    assert.equal(fs.existsSync(mine), false, 'no flag, nothing listens');
    await command(window, 'preferences');
    await visible(window, '#preferences[open]');
    await window.click('#prefs-tab-link');
    assert.equal(await window.isChecked('#pref-link'), false);
  } finally {
    await app.close();
  }
  // Not now: nothing is turned on.
  ({ app, window } = await open('decline', ['--link-all=rt-story-tracker']));
  try {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    assert.equal(fs.existsSync(mine), false, 'Not now: nothing listens');
  } finally {
    await app.close();
  }
  // Turn on and link: it listens, and that app's own request is answered by that yes, once.
  ({ app, window } = await open('link', ['--link-all', 'rt-story-tracker']));
  try {
    await waitFor(() => fs.existsSync(mine), 'listening after Turn on and link');
    const endpoint = JSON.parse(fs.readFileSync(mine, 'utf8')).endpoint;
    const { key } = await call(endpoint, 'pair', { app: 'rt-story-tracker', name: 'RT Story Tracker' });
    assert.match(key, /^[0-9a-f]{64}$/, 'linked by the one yes');
    await window.click('#tb-apps');
    await window.waitForSelector('#linked-apps .app-row');
    assert.equal(await window.$eval('[data-app="rt-story-tracker"]', (row) => row.dataset.state), 'linked');
    assert.equal(await window.getAttribute('#tb-apps .apps-dot', 'data-dot'), 'green', 'the icon caught up');
    await window.keyboard.press('Escape');
    // The yes was for that one request: another app asks, and the person is asked (the test leaves that unanswered).
    await assert.rejects(call(endpoint, 'pair', { app: 'rt-audio-studio', name: 'RT Audio Studio' }, 1500), () => true);
  } finally {
    await app.close();
  }
  fs.rmSync(path.join(folder, 'profile'), { recursive: true, force: true });
}

// App Link and the Apps panel, with a made-up app of the suite beside the real one: off until the switch is ticked, then the person
// answers when another app asks, and asks another app, and a link survives the app being closed and opened again.
// A book sent from RT Story Tracker, played by scripts/play-story-tracker.cjs: by start-up path, by a second start, and over App Link.
async function sentBook() {
  if (packaged) return;
  const { spawn } = require('node:child_process');
  const { writeMadeUp } = require('../../scripts/play-story-tracker.cjs');
  const folder = path.join(base, 'sent-book');
  fs.mkdirSync(folder, { recursive: true });
  const log = path.join(folder, 'questions.log');
  const questions = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const environment = (answer, profileName) => ({ RTPRESS_USER_DATA: path.join(folder, profileName), RTPRESS_TEST_VAULT: 'memory', RTPRESS_TEST_LINK_ANSWER: 'link', RTPRESS_TEST_OPEN_ANSWER: answer, RTPRESS_TEST_OPEN_LOG: log, RTPRESS_TEST_REPLACE_ANSWER: 'replace' });
  const make = (name, options = {}) => writeMadeUp(path.join(folder, name), options);
  const waitFor = async (check, what) => {
    for (let tries = 0; tries < 150; tries += 1) {
      if (await check()) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.fail(`never: ${what}`);
  };
  const settle = (ms = 1500) => new Promise((resolve) => setTimeout(resolve, ms));
  const open = async (answer, profileName, argv = []) => {
    const app = await launch(environment(answer, profileName), argv);
    const { window, errors } = await opened(app);
    if (await window.isVisible('#tour-not-now')) await window.click('#tour-not-now');
    return { app, window, errors };
  };
  const chapters = (window) => window.locator('#chapters li').count();
  fs.rmSync(log, { force: true });

  // 1. Started with the path as the only argument, and the person says Not now: the file stays, nothing is opened, and the question
  //    named the book by its title with the control characters cleaned off.
  const first = make('first.rtbook', { title: 'The \u0007Made‮-Up Orchard', id: 'sent-1' });
  let { app, window } = await open('decline', 'p1', [first]);
  try {
    await waitFor(() => questions().length === 1, 'the question about the book');
    assert.equal(questions()[0].message, 'Open “The Made-Up Orchard” in RT Press?');
    assert.deepEqual(questions()[0].buttons, ['Open', 'Not now']);
    assert.match(questions()[0].detail, /deletes the \.rtbook file/);
    await settle();
    assert.equal(await chapters(window), 0, 'Not now opens nothing');
    assert.equal(fs.existsSync(first), true, 'Not now leaves the file');
  } finally {
    await app.close();
  }

  // 2. The same start, and Open: the book is in the project, the file is deleted, and the window says so.
  ({ app, window } = await open('open', 'p2', [first]));
  try {
    await window.waitForSelector('#chapters li');
    assert.equal(await window.inputValue('#title'), 'The Made\u202e-Up Orchard');
    await waitFor(() => !fs.existsSync(first), 'the file deleted once the book was saved');
    await textIs(window, '#step', /The \.rtbook file was deleted/);

    // 3. A second start while this one is open hands it the path of another book; it is asked and taken the same way.
    const second = make('second.rtbook', { title: 'A Second Made-Up Book', id: 'sent-2' });
    const { ELECTRON_RUN_AS_NODE: _unused, ...plainEnv } = process.env;
    void _unused;
    const child = spawn(require('electron'), [root, ...(process.platform === 'linux' ? ['--no-sandbox'] : []), second], { env: { ...plainEnv, NMR_LINK_DIR: shared, ...environment('open', 'p2') }, stdio: 'ignore' });
    await new Promise((resolve) => child.on('exit', resolve));
    await waitFor(() => questions().some((q) => q.message === 'Open “A Second Made-Up Book” in RT Press?'), 'the second book asked about');
    await waitFor(() => !fs.existsSync(second), 'the second file deleted');
    await window.waitForFunction(() => document.getElementById('title').value === 'A Second Made-Up Book');
  } finally {
    await app.close();
  }

  // 4. Over App Link: linked, then open_document with a path. Open answers opened, Not now answers not opened, and the file stays.
  ({ app, window } = await open('open', 'p3'));
  try {
    await command(window, 'preferences');
    await visible(window, '#preferences[open]');
    await window.click('#prefs-tab-link');
    await window.check('#pref-link');
    const presence = path.join(shared, 'rt-press.json');
    await waitFor(() => fs.existsSync(presence), 'listening');
    await window.click('#prefs-done');
    await gone(window, '#preferences');
    const endpoint = JSON.parse(fs.readFileSync(presence, 'utf8')).endpoint;
    assert.deepEqual((await call(endpoint, 'hello', {})).accepts, ['rtbook']);
    const { key } = await call(endpoint, 'pair', { app: 'rt-story-tracker', name: 'RT Story Tracker' });
    const send = (params) => call(endpoint, 'open_document', { app: 'rt-story-tracker', key, ...params }, 20000).then((r) => r, (e) => ({ code: e.code }));
    // Refusals first: each one leaves everything as it was.
    const locked = path.join(folder, 'locked.rtbook');
    fs.writeFileSync(locked, Buffer.concat([Buffer.from('RTBK'), Buffer.alloc(64)]));
    assert.deepEqual(await send({ path: '//server/share/a.rtbook' }), { code: 'not_allowed' });
    assert.deepEqual(await send({ path: 'relative.rtbook' }), { code: 'not_allowed' });
    assert.deepEqual(await send({ path: path.join(folder, 'missing.rtbook') }), { code: 'not_found' });
    assert.deepEqual(await send({ path: locked }), { code: 'failed' });
    assert.deepEqual(await send({ text: 'a whole book' }), { code: 'not_allowed' });
    assert.deepEqual(await send({}), { code: 'bad_request' });
    assert.equal(await chapters(window), 0);
    const linkedBook = make('linked.rtbook', { title: 'Sent Over The Link', id: 'sent-3' });
    assert.deepEqual(await send({ path: linkedBook, name: 'Sent Over The Link' }), { opened: true });
    assert.equal(await window.inputValue('#title'), 'Sent Over The Link');
    assert.equal(fs.existsSync(linkedBook), false, 'deleted once saved');
    const ask = questions().at(-1);
    assert.equal(ask.message, 'Open “Sent Over The Link” in RT Press?');
    assert.match(ask.detail, /^RT Story Tracker sent this book\./);
    assert.equal(ask.defaultId, 1, 'Not now is the default for a book sent over the link');
  } finally {
    await app.close();
  }
  ({ app, window } = await open('decline', 'p3'));
  try {
    const presence = path.join(shared, 'rt-press.json');
    await waitFor(() => fs.existsSync(presence), 'listening again');
    const endpoint = JSON.parse(fs.readFileSync(presence, 'utf8')).endpoint;
    const kept = make('kept.rtbook', { title: 'Not Now Book', id: 'sent-4' });
    // The link was made in memory only, so it is made again.
    const { key } = await call(endpoint, 'pair', { app: 'rt-story-tracker', name: 'RT Story Tracker' });
    assert.deepEqual(await call(endpoint, 'open_document', { app: 'rt-story-tracker', key, path: kept }, 20000), { opened: false });
    assert.equal(fs.existsSync(kept), true, 'Not now leaves the file');
    assert.notEqual(await window.inputValue('#title'), 'Not Now Book');
  } finally {
    await app.close();
  }
}

// The Cover tab: the spine from the book's pages, the words and the ISBN, a picture, the made cover with its checks and its picture,
// the cover out of date when something changes, the files saved, and the same in another language.
async function coverTab() {
  if (packaged) return;
  const { grey } = require('../helpers/png.cjs');
  const folder = path.join(base, 'cover-tab');
  fs.mkdirSync(folder, { recursive: true });
  const art = path.join(folder, 'wrap.png');
  const choice = path.join(folder, 'choice.txt');
  const saved = path.join(folder, 'saved.pdf');
  fs.writeFileSync(art, grey(900, 600));
  fs.writeFileSync(choice, art);
  const app = await launch({ RTPRESS_USER_DATA: path.join(folder, 'profile'), RTPRESS_TEST_PICK_FOLDER: madeUpChapters(), RTPRESS_TEST_PICK_COVER_ART: choice, RTPRESS_TEST_SAVE_PATH: saved });
  try {
    const { window, errors } = await opened(app);
    if (await window.isVisible('#tour-not-now')) await window.click('#tour-not-now');
    await window.click('#import');
    await window.waitForSelector('#chapters li');
    await window.fill('#title', 'The Made-Up Orchard');
    await window.fill('#author', 'A. Grower');
    await window.press('#author', 'Tab');

    // The tab takes the main area, and gives it back.
    await window.click('#tab-cover');
    await visible(window, '#cover-view');
    assert.equal(await window.getAttribute('body', 'data-view'), 'cover');
    assert.equal(await window.isVisible('#preview'), false);
    assert.match(await window.textContent('#cover-spine'), /follows the book’s page count/);
    assert.equal(await window.isDisabled('#cover-export'), true);
    assert.match(await window.textContent('#cover-export-why'), /before saving/);
    assert.equal(await window.isVisible('.cover-figure'), false, 'no empty card before a cover exists');

    // Before the book is built the page count is the author's.
    await window.fill('#cover-pages', '300');
    await window.press('#cover-pages', 'Tab');
    await textIs(window, '#cover-spine', /0\.\d+ in wide for 300 pages, the count you gave/);
    await window.fill('#cover-blurb', 'A made-up orchard, a made-up fox.\n\nA second paragraph on the back.');
    await window.press('#cover-blurb', 'Tab');
    await window.fill('#cover-isbn', '978-3-16-148410-0');
    await window.press('#cover-isbn', 'Tab');
    await window.click('#cover-make');
    await window.waitForFunction(() => document.querySelectorAll('#cover-checks li').length > 5, null, { timeout: 120000 });
    assert.match(await window.textContent('#cover-summary'), /passed every check/);
    await window.waitForFunction(() => { const img = document.getElementById('cover-picture'); return !img.hidden && img.naturalWidth > 100; });
    const shape = await window.evaluate(() => { const img = document.getElementById('cover-picture'); return img.naturalWidth / img.naturalHeight; });
    assert.ok(Math.abs(shape - (13 / 9.25)) < 0.05, `the picture is the shape of the wrap: ${shape}`);
    assert.equal(await window.isDisabled('#cover-export'), false);
    assert.equal(await window.isVisible('#cover-export-why'), false);
    assert.equal(await window.locator('#cover-checks li.fail').count(), 0);

    // The whole wrap is in the window until zoomed, and lines can show where it is trimmed.
    const pictureSize = () => window.evaluate(() => { const r = document.getElementById('cover-picture').getBoundingClientRect(); return { width: r.width, height: r.height, room: window.innerHeight }; });
    const fitted = await pictureSize();
    assert.ok(fitted.height <= fitted.room, `the wrap fits the window: ${JSON.stringify(fitted)}`);
    await window.click('#cover-zoom-in');
    assert.ok((await pictureSize()).width > fitted.width * 1.4);
    await window.click('#cover-zoom-fit');
    assert.ok(Math.abs((await pictureSize()).width - fitted.width) < 2);
    await window.check('#cover-show-trim');
    await visible(window, '#cover-trim');
    const over = await window.evaluate(() => { const a = document.getElementById('cover-trim').getBoundingClientRect(); const b = document.getElementById('cover-picture').getBoundingClientRect(); return Math.abs(a.width - b.width) + Math.abs(a.height - b.height); });
    assert.ok(over < 2, `the lines lie over the picture: ${over}`);
    if (process.env.PRESS_SHOT) await window.screenshot({ path: process.env.PRESS_SHOT });
    await window.uncheck('#cover-show-trim');

    // A change makes the cover out of date, and out of date it can't be saved.
    await window.fill('#cover-blurb', 'Another set of words.');
    await window.press('#cover-blurb', 'Tab');
    await textIs(window, '#cover-summary', /make the cover again/);
    assert.equal(await window.isDisabled('#cover-export'), true);

    // A picture that is too small for the wrap fails its check, and says how sharp it is.
    await window.selectOption('#cover-art-mode', 'full');
    await window.click('#cover-art-full-choose');
    await textIs(window, '#cover-art-full-name', /wrap\.png \(900 × 600 px\)/);
    await window.click('#cover-make');
    await window.waitForSelector('#cover-checks li.fail[data-check="art-wrap-ppi"]', { timeout: 120000 });
    assert.match(await window.textContent('#cover-summary'), /1 check did not pass/);
    assert.equal(await window.isDisabled('#cover-export'), true);
    await window.click('#cover-art-full-remove');
    // Front art can be shown whole instead of filling, and moving it makes the cover again.
    await window.selectOption('#cover-art-mode', 'split');
    await window.click('#cover-art-front-choose');
    await visible(window, '#cover-front-place');
    await window.selectOption('#cover-front-fit', 'fit');
    await textIs(window, '#cover-checks', /the whole picture shows/);
    if (process.env.PRESS_SHOT) await window.screenshot({ path: process.env.PRESS_SHOT.replace('.png', '-art.png') });
    await window.selectOption('#cover-front-fit', 'fill');
    await window.click('#cover-art-front-remove');
    await window.selectOption('#cover-art-mode', 'none');
    await window.click('#cover-make');
    await textIs(window, '#cover-summary', /passed every check/);
    await window.waitForFunction(() => !document.getElementById('cover-export').disabled);

    // The cover is saved as a PDF, and so is the template.
    await window.click('#cover-export');
    await textIs(window, '#step', /Saved .* MB to /);
    assert.equal(fs.readFileSync(saved).subarray(0, 5).toString(), '%PDF-');
    fs.rmSync(saved);
    await window.click('#cover-template');
    for (let tries = 0; tries < 150 && !fs.existsSync(saved); tries += 1) await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(fs.readFileSync(saved).subarray(0, 5).toString(), '%PDF-');

    // Building the book makes the spine follow it, and says where the spine was built for another count.
    await window.click('#tab-book');
    assert.equal(await window.getAttribute('body', 'data-view'), 'book');
    await window.click('#build');
    await window.waitForSelector('#results:not([hidden])');
    await window.waitForFunction(() => !document.getElementById('export').disabled, null, { timeout: 120000 });
    await window.click('#tab-cover');
    await visible(window, '#cover-spine-moved');
    assert.match(await window.textContent('#cover-spine'), /the book as last built/);
    assert.match(await window.textContent('#cover-spine-moved'), /The book is now \d+ pages, not 300/);
    assert.equal(await window.isVisible('#cover-pages-row'), false);

    // A hardcover gets a case wrap where KDP makes one of that many pages, and is told why not where it doesn't.
    await interiorTab(window);
    await window.selectOption('#format', 'hardcover');
    await window.waitForFunction(async () => (await window.rtPress.getState()).settings.format === 'hardcover');
    await window.click('#tab-cover');
    const { pages } = await window.evaluate(async () => (await window.rtPress.getState()).cover);
    if (pages >= 75 && pages <= 550) {
      await window.click('#cover-make');
      await textIs(window, '#cover-checks', /fold over the boards/);
    } else {
      await visible(window, '#cover-unsupported');
      assert.match(await window.textContent('#cover-unsupported'), /75 to 550 pages/);
      assert.equal(await window.isDisabled('#cover-make'), true);
    }
    assert.deepEqual(await unnamed(window), []);
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
}

// A picture page: chosen from a file, put in the list, set on a left-hand page, given another picture, built and checked, and taken
// out again.
async function artPage() {
  if (packaged) return;
  const { grey } = require('../helpers/png.cjs');
  const folder = path.join(base, 'art-page');
  fs.mkdirSync(folder, { recursive: true });
  const art = path.join(folder, 'The Old Map.png');
  const other = path.join(folder, 'Another.png');
  const choice = path.join(folder, 'choice.txt');
  fs.writeFileSync(art, grey(2000, 3000));
  fs.writeFileSync(other, grey(2100, 3100));
  fs.writeFileSync(choice, art);
  const app = await launch({ RTPRESS_USER_DATA: path.join(folder, 'profile'), RTPRESS_TEST_PICK_FOLDER: madeUpChapters(), RTPRESS_TEST_PICK_COVER_ART: choice });
  try {
    const { window, errors } = await opened(app);
    if (await window.isVisible('#tour-not-now')) await window.click('#tour-not-now');
    await window.click('#import');
    await window.waitForSelector('#chapters li');
    await window.fill('#title', 'The Made-Up Orchard');
    await window.fill('#author', 'A. Grower');
    await window.press('#author', 'Tab');
    await bookTab(window);
    await window.click('#pages-open');
    await visible(window, '#pages');
    const rows = () => window.$$eval('#pages-list li', (all) => all.map((li) => li.dataset.kind));
    const before = (await rows()).length;

    // Adding one takes the picture first, and opens the page to be named and placed.
    await window.selectOption('#page-kind', 'art');
    await window.click('#page-add');
    await visible(window, '#page-editor');
    assert.equal(await window.inputValue('#edit-title'), 'The Old Map');
    assert.match(await window.textContent('#edit-picture-name'), /The Old Map\.png \(2000 × 3000 px\)/);
    assert.equal(await window.inputValue('#edit-fit'), 'bleed');
    assert.equal(await window.inputValue('#edit-side'), 'right');
    assert.deepEqual(await unnamed(window), []);
    await window.fill('#edit-title', 'The valley');
    await window.selectOption('#edit-side', 'left');
    await window.click('#edit-save');
    await gone(window, '#page-editor');
    assert.equal((await rows()).length, before + 1);
    assert.ok((await rows()).includes('art'));
    await window.waitForFunction(() => [...document.querySelectorAll('#pages-list li')].some((li) => li.dataset.kind === 'art' && /The valley/.test(li.textContent)));

    // Another picture can be chosen for the same page, and its size is shown.
    fs.writeFileSync(choice, other);
    await window.click('#pages-list li[data-kind="art"] .page-edit');
    await visible(window, '#page-editor');
    assert.equal(await window.inputValue('#edit-side'), 'left');
    await window.click('#edit-picture');
    await textIs(window, '#edit-picture-name', /Another\.png \(2100 × 3100 px\)/);
    await window.click('#edit-cancel');
    await gone(window, '#page-editor');
    await window.click('#pages-done');
    await gone(window, '#pages');

    // Built, the book has the picture on a left-hand page, and every check holds.
    await window.click('#build');
    await window.waitForSelector('#results:not([hidden])');
    await window.waitForFunction(() => !document.getElementById('export').disabled, null, { timeout: 180000 });
    assert.equal(await window.locator('#checks li.fail').count(), 0, 'no check fails with a picture page in the book');
    assert.deepEqual(await unnamed(window), []);

    // Taken out, the page and its picture go.
    await window.click('#pages-open');
    await visible(window, '#pages');
    await window.click('#pages-list li[data-kind="art"] .page-remove');
    await window.waitForFunction((n) => document.querySelectorAll('#pages-list li').length === n, before);
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
}


async function appLink() {
  const folder = path.join(base, 'app-link');
  fs.mkdirSync(folder, { recursive: true });
  // The built app ignores NMR_LINK_DIR; on Linux it follows XDG_CONFIG_HOME, which the harness points at its own folder.
  const mine = path.join(packaged && process.platform === 'linux' ? path.join(configHome, 'Recon Towers', 'app-link') : shared, 'rt-press.json');
  const presence = () => fs.existsSync(mine);
  const environment = { RTPRESS_USER_DATA: path.join(folder, 'profile'), RTPRESS_TEST_VAULT: 'memory', RTPRESS_TEST_LINK_ANSWER: 'link' };
  const open = async (extra = {}) => {
    const app = await launch({ ...environment, ...extra });
    const { window, errors } = await opened(app);
    if (await window.isVisible('#tour-not-now')) await window.click('#tour-not-now');
    return { app, window, errors };
  };
  const endpoint = () => JSON.parse(fs.readFileSync(mine, 'utf8')).endpoint;
  const waitFor = async (check, what) => {
    for (let tries = 0; tries < 100; tries += 1) {
      if (await check()) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.fail(`never: ${what}`);
  };

  let lastEndpoint = '';
  // 1. Off: nothing listens, the icon says so, and the panel offers to turn it on.
  let { app, window, errors } = await open();
  try {
    assert.equal(presence(), false, 'no presence file while App Link is off');
    assert.equal(await window.getAttribute('#tb-apps', 'aria-label'), 'Recon Towers apps: App Link is off');
    assert.equal(await window.getAttribute('#tb-apps .apps-dot', 'data-dot'), 'off');
    await window.click('#tb-apps');
    await visible(window, '#apps-dialog[open]');
    await window.waitForSelector('#linked-apps .app-row');
    assert.deepEqual(await window.$$eval('#linked-apps .app-row', (rows) => rows.map((r) => [r.dataset.app, r.dataset.state])), [['rt-markdown-reader', 'missing'], ['rt-story-tracker', 'missing'], ['rt-author-desk', 'missing'], ['rt-audio-studio', 'missing'], ['recon-browser', 'missing']]);
    assert.equal(await window.isVisible('#apps-off'), true);
    assert.deepEqual(await window.$$eval('#linked-apps .app-buttons', (boxes) => [...new Set(boxes.map((b) => b.textContent))]), ['Get it']);
    assert.deepEqual((await measureContrast(app, window)).failures, [], 'the Apps panel meets WCAG AA');
    assert.deepEqual(await unnamed(window), []);
    // Get it opens a page in the browser, never in the window; nothing here can open one, so it only has to not fail.
    await window.keyboard.press('Escape');
    await gone(window, '#apps-dialog');

    // 2. Preferences holds the switch. Ticking it starts listening, and the person can still say no to an app that asks.
    await command(window, 'preferences');
    await visible(window, '#preferences[open]');
    await window.click('#prefs-tab-link');
    assert.equal(await window.isChecked('#pref-link'), false, 'off by default');
    // The built app has no test stand-ins (a made-up safe store, a made-up answer), and a build machine may have no safe store at all, so
    // listening and linking are tried from the source only; the built app is shown the switch, off, and nothing listening.
    if (packaged) {
      assert.equal(presence(), false, 'nothing listens in the built app while the switch is off');
      return;
    }
    await window.check('#pref-link');
    await waitFor(presence, 'the presence file');
    assert.equal(await window.getAttribute('#tb-apps .apps-dot', 'data-dot'), 'grey');
    assert.deepEqual(await call(endpoint(), 'hello', {}), { protocol: 1, minProtocol: 1, app: 'rt-press', name: 'RT Press', version: pkg.version, accepts: ['rtbook'] });
    await window.click('#prefs-done');
    await gone(window, '#preferences');
  } finally {
    await app.close();
  }
  // Closing the app took the presence file with it; the switch is remembered, so the next start listens again by itself.
  assert.equal(presence(), false, 'closing removes the file');

  // 3. Answers: no, then yes. The key is made only on yes, and it is kept across a restart.
  ({ app, window, errors } = await open({ RTPRESS_TEST_LINK_ANSWER: 'decline' }));
  let key;
  try {
    await waitFor(presence, 'listening again after a restart');
    await assert.rejects(call(endpoint(), 'pair', { app: 'rt-story-tracker', name: 'RT Story Tracker' }), (e) => e.code === 'declined');
  } finally {
    await app.close();
  }
  ({ app, window, errors } = await open());
  try {
    await waitFor(presence, 'listening');
    // Another process answers only as the person does: with the asking app's name cleaned of control characters.
    key = (await call(endpoint(), 'pair', { app: 'rt-story-tracker', name: 'RT Story\u0007 Tracker' })).key;
    assert.match(key, /^[0-9a-f]{64}$/);
    assert.equal((await call(endpoint(), 'status', { app: 'rt-story-tracker', key })).state, 'idle', 'no book is open');
    await window.click('#tb-apps');
    await window.waitForSelector('#linked-apps .app-row');
    assert.deepEqual(await window.$eval('[data-app="rt-story-tracker"]', (row) => [row.dataset.state, row.textContent.includes('RT Story Tracker')]), ['linked', true]);
    assert.equal(await window.getAttribute('#tb-apps .apps-dot', 'data-dot'), 'green');
    await window.keyboard.press('Escape');
  } finally {
    await app.close();
  }
  ({ app, window, errors } = await open());
  try {
    await waitFor(presence, 'listening after the link was made');
    assert.equal((await call(endpoint(), 'status', { app: 'rt-story-tracker', key })).state, 'idle', 'the link outlived the restart');
    await assert.rejects(call(endpoint(), 'status', { app: 'rt-story-tracker', key: key.replace(/.$/, (c) => (c === '0' ? '1' : '0')) }), (e) => e.code === 'not_linked');
    assert.equal((await call(endpoint(), 'unlink', { app: 'rt-story-tracker', key })).unlinked, true);

    // 4. A made-up app is found running, and the person presses Link: the person answers over there, and both keep a key.
    let theirs = {};
    const stranger = new AppLink({ folder: shared, dataDir: path.join(folder, 'other'), version: '3.9.0', id: 'rt-story-tracker', name: 'RT Story Tracker', load: () => theirs, save: (next) => { theirs = next; }, safe: () => true, ask: async () => true, status: () => ({ state: 'open', line: 'Open: “A chapter”' }) });
    fs.mkdirSync(path.join(folder, 'other'), { recursive: true });
    await stranger.start();
    try {
      await window.click('#tb-apps');
      await window.waitForSelector('[data-app="rt-story-tracker"][data-state="found"]');
      assert.equal(await window.getAttribute('#tb-apps .apps-dot', 'data-dot'), 'amber');
      assert.deepEqual(Object.keys(theirs), [], 'finding an app does not link it');
      await window.click('[data-app="rt-story-tracker"] button[aria-label="Link RT Story Tracker"]');
      await window.waitForSelector('[data-app="rt-story-tracker"][data-state="linked"]');
      assert.deepEqual(Object.keys(theirs), ['rt-press']);
      await window.waitForSelector('[data-app="rt-story-tracker"] .app-line');
      assert.equal(await window.textContent('[data-app="rt-story-tracker"] .app-line'), 'Open: “A chapter”');
      assert.deepEqual((await measureContrast(app, window)).failures, [], 'the Apps panel with a linked app meets WCAG AA');
      await window.click('[data-app="rt-story-tracker"] button[aria-label="Remove the link to RT Story Tracker"]');
      await window.waitForSelector('[data-app="rt-story-tracker"][data-state="found"]');
      assert.deepEqual(theirs, {}, 'the other app was told');
    } finally {
      await stranger.stop();
    }
    // 5. Turning it off stops the listening.
    await window.keyboard.press('Escape');
    await command(window, 'preferences');
    await visible(window, '#preferences[open]');
    lastEndpoint = endpoint();
    await window.click('#prefs-tab-link');
    await window.uncheck('#pref-link');
    await waitFor(() => !presence(), 'the presence file gone');
    await assert.rejects(call(lastEndpoint, 'hello', {}), (e) => e.code === 'not_running');
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
}

(async () => {
  const chapters = madeUpChapters();
  const saved = path.join(base, 'saved.pdf');
  const extraFonts = packaged ? {} : { RTPRESS_EXTRA_FONT_FOLDER: pretendFonts() };
  // Names the drawing to be chosen next.
  const drawingChoice = path.join(base, 'drawing-choice.txt');
  fs.writeFileSync(drawingChoice, '');
  const withDialogs = { RTPRESS_TEST_PICK_FOLDER: chapters, RTPRESS_TEST_SAVE_PATH: saved, RTPRESS_TEST_PICK_DRAWING: drawingChoice, ...extraFonts };
  let app = await launch(withDialogs);
  try {
    const { window, errors } = await opened(app);
    assert.equal(await window.title(), 'RT Press');

    // The first start offers the tutorial. "Not now" asks again next time.
    await visible(window, '#tour-welcome');
    assert.match(await window.textContent('#tour-welcome'), /Welcome to RT Press.*practice book/s);
    await window.click('#tour-not-now');
    await gone(window, '#tour-welcome');

    assert.equal(await window.evaluate(() => typeof window.require), 'undefined', 'no Node in the window');
    assert.equal(await window.evaluate(() => typeof window.process), 'undefined', 'no Node in the window');
    assert.equal(await window.evaluate(() => Object.keys(window.rtPress).join()),
      'status,getState,startInfo,closeBook,openRecent,clearRecent,newBook,storyTrackerHere,filesInfo,backupNow,restoreBackup,findText,replaceText,importChapters,openBookFile,openLockedBook,forgetLockedBook,setDetails,setSettings,setKept,fontChoices,addPage,addArtPage,replaceArtPicture,readPage,keepTyped,typedCopy,editPage,movePage,removePage,keepPageForNewBooks,leaveOutEmpty,chooseDrawing,applyBookTheme,saveBookTheme,deleteBookTheme,build,preview,getPage,getEditions,setEditions,saveEditions,exportPdf,exportEbook,exportText,exportAudioCover,sendBack,clearSentBack,sendToDesk,setCover,chooseCoverArt,removeCoverArt,buildCover,getCoverPicture,exportCover,exportCoverTemplate,inPractice,startPractice,leavePractice,help,appearance,appSettings,saveAppSettings,chooseSaveFolder,savedThemes,saveCustomTheme,useCustomTheme,deleteCustomTheme,loadCustomTheme,linkStatus,setLink,pairApp,openApp,getApp,unlinkApp,commands,runCommand,about,whatsNew,copyDetails,checkUpdates,installUpdate,openReleases,onStep,onCommand,onUpdate,onClosing,reportUnsaved,onLinkChanged,onBookSent,sentListening,onAppearance,claudeState,claudeStatus,claudeSetOn,claudeAdd,claudeRemove,claudeLevel,claudeAll,claudeList,claudeAnswer,onClaude',
      'the window gets these calls and no more');
    const status = await window.evaluate(() => window.rtPress.status());
    assert.deepEqual([status.version, status.typst.version, status.storage.ok], [pkg.version, TYPST_VERSION, true], 'the bundled typesetter and the encrypted storage work');

    // The menus: File, Edit, View and Help, with Help in the suite's order.
    const menus = await app.evaluate(({ Menu }) => Menu.getApplicationMenu().items.map((i) => ({ label: i.label.replace('&', ''), items: (i.submenu?.items ?? []).filter((x) => x.type !== 'separator').map((x) => x.label) })));
    const named = menus.map((m) => m.label).filter((l) => !['RT Press', 'Window'].includes(l));
    assert.deepEqual(named, ['File', 'Edit', 'View', 'Help']);
    assert.deepEqual(menus.find((m) => m.label === 'Help').items, ['Help Center', 'Tutorial', 'Keyboard Shortcuts', 'Check for Updates…', 'What’s New', 'Report a Problem', `About RT Press ${pkg.version}`]);

    // The installed list says RT Press is here.
    const listFolder = packaged ? path.join(configHome, 'Recon Towers', 'app-link') : shared;
    if (!packaged || process.platform === 'linux') {
      const entry = JSON.parse(fs.readFileSync(path.join(listFolder, 'installed', 'rt-press.json'), 'utf8'));
      assert.deepEqual([entry.id, entry.name, entry.version, entry.protocol], ['rt-press', 'RT Press', pkg.version, 1]);
    }

    // The theme button and View → Theme are always there. Without the suite's themes they offer Auto, Paper and Night, which
    // are the system's own light and dark (theme.e2e.cjs tries the suite's).
    const themed = readSharedTheme().state === 'ready';
    assert.equal(await window.isVisible('#btn-theme'), true);
    assert.equal(await app.evaluate(({ Menu }) => Boolean(Menu.getApplicationMenu().getMenuItemById('theme-system'))), true);
    if (!themed) {
      await window.emulateMedia({ colorScheme: null }); // so the app's own choice shows, not the test tool's
      const dark = () => window.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches);
      const source = () => app.evaluate(({ nativeTheme }) => nativeTheme.themeSource);
      await window.click('#btn-theme');
      await visible(window, '#theme-menu');
      assert.deepEqual(await window.locator('#theme-menu .seg button').allTextContents(), ['Auto', 'Paper', 'Night']);
      assert.equal(await window.locator('#theme-menu input').count(), 0, 'no looks or colour-safe colours without the suite\'s themes');
      for (const [choice, expected] of [['dark', true], ['light', false]]) {
        await window.click(`#theme-menu button[data-value="${choice}"]`);
        await window.waitForFunction((d) => matchMedia('(prefers-color-scheme: dark)').matches === d, expected);
        assert.deepEqual([await source(), await dark(), await window.getAttribute('html', 'data-theme')], [choice, expected, null]);
        assert.equal(await window.getAttribute(`#theme-menu button[data-value="${choice}"]`, 'aria-pressed'), 'true');
        assert.deepEqual((await measureContrast(app, window)).failures, [], `${choice}: the pop-up meets WCAG AA`);
      }
      await window.click('#theme-menu button[data-value="system"]');
      await window.waitForFunction(async () => (await window.rtPress.appSettings()).theme === 'system');
      assert.equal(await source(), 'system');
      await window.keyboard.press('Escape');
      await window.waitForSelector('#theme-menu', { state: 'hidden' });
      // The same choice from the menu.
      assert.equal(await command(window, 'theme-dark'), true);
      await window.waitForFunction(() => matchMedia('(prefers-color-scheme: dark)').matches);
      assert.equal(await source(), 'dark');
      await command(window, 'theme-system');
    }

    // Nothing to build until a book is in.
    assert.equal(await window.isDisabled('#build'), true);
    assert.equal(await window.isDisabled('#export'), true);
    assert.equal(await command(window, 'build'), false, 'the menu command is off too');
    assert.match(await window.textContent('#empty'), /Import your chapters/);
    assert.deepEqual(await unnamed(window), []);
    for (const title of await window.$$eval('.tool', (tools) => tools.map((t) => t.title))) assert.ok(title.length > 2, 'each toolbar button has a name on hover');

    // Import from the toolbar, name the book, build, look.
    await window.click('#import');
    await window.waitForSelector('#chapters li');
    assert.equal(await window.locator('#chapters li').count(), 10);
    assert.match(await window.textContent('#import-summary'), /^10 chapters, /);
    await bookTab(window);
    await window.fill('#title', 'A Made-Up Book');
    await window.fill('#author', 'A. Writer');
    await window.locator('#author').blur();
    assert.equal(await window.isVisible('#unbuilt'), true, 'a book that has not been built says where its pages will be');
    await window.click('#build-empty');
    await window.waitForSelector('#results-title:has-text("Ready to save")', { timeout: 120000 });
    assert.equal(await window.isVisible('#unbuilt'), false);
    assert.match(await window.textContent('#build-summary'), /all 22 checks passed/);
    assert.match(await window.textContent('#build-summary'), /(No page turn splits a sentence|Page turns that split a sentence: \d+ before repair, \d+ after)/);
    assert.equal(await window.inputValue('#page-turns'), 'keep', 'page turns are mended without adding pages unless the author says otherwise');
    assert.equal(await window.isEnabled('#export'), true);
    await visible(window, '#preview');
    await window.waitForFunction(() => document.getElementById('page-right').naturalWidth > 0);
    assert.equal(await window.textContent('#cap-right'), 'Page 1', 'the first page stands alone on the right');
    await command(window, 'next-spread');
    await window.waitForFunction(() => document.getElementById('cap-left').textContent === 'Page 2' && document.getElementById('page-left').naturalWidth > 0);

    // Go to: a chapter by name, then a command by name.
    await command(window, 'go-to');
    await visible(window, '#palette');
    await window.fill('#palette-input', 'Title 7');
    await textIs(window, '#palette-list li[aria-selected="true"] .pi-label', /^Title 7$/);
    const startPage = Number((await window.textContent('#palette-list li[aria-selected="true"] .pi-detail')).replace(/\D+/g, ''));
    assert.ok(startPage > 2 && startPage % 2 === 1, `Title 7 starts on page ${startPage}`);
    await window.press('#palette-input', 'Enter');
    await textIs(window, '#cap-right', new RegExp(`^Page ${startPage}$`));
    await command(window, 'command-palette');
    await visible(window, '#palette-input');
    // Closed and opened again before the closed one has finished going (seen on macOS): the new box must be the one that answers.
    await window.evaluate(() => new Promise((resolve) => {
      document.getElementById('palette').close();
      document.getElementById('tb-goto').click();
      setTimeout(resolve, 100);
    }));
    assert.deepEqual(await window.evaluate(() => [document.querySelectorAll('#palette').length, document.getElementById('palette').open]), [1, true]);
    await window.fill('#palette-input', '>pref');
    await textIs(window, '#palette-list li[aria-selected="true"] .pi-label', /^Preferences…$/);
    await window.press('#palette-input', 'Enter');

    // Preferences holds the app's settings, and keeps them.
    await visible(window, '#preferences');
    assert.deepEqual(await unnamed(window), []);
    await window.click('#prefs-tab-appearance');
    if (themed) assert.equal(await window.getAttribute('#prefs-appearance [role="radio"][data-value="system"]', 'aria-checked'), 'true');
    else assert.equal(await window.inputValue('#pref-theme'), 'system');
    if (!themed) {
      assert.deepEqual(await window.locator('#pref-theme option').allTextContents(), ['Follow System', 'Paper', 'Night']);
      assert.match(await window.textContent('#themes-state'), /your system’s own light and dark colours/);
    }
    await window.click('#prefs-tab-updates');
    assert.equal(await window.isChecked('#pref-updates'), true, 'looking for new versions is on until turned off');
    await window.uncheck('#pref-updates');
    await window.waitForFunction(async () => (await window.rtPress.appSettings()).autoUpdate === false);
    await window.click('#prefs-done');
    await gone(window, '#preferences');

    // About: the version, the four links and the copied details.
    await command(window, 'about');
    await visible(window, '#about');
    assert.equal(await window.textContent('#about-version'), `Version ${pkg.version}`);
    assert.match(await window.textContent('#about-tech'), new RegExp(`Electron .* Typst ${TYPST_VERSION.replace(/\./g, '\\.')}`));
    const links = await window.$$eval('#about a', (as) => as.map((a) => a.href));
    assert.equal(links.length, 6);
    assert.ok(links.every((href) => href.startsWith('https://')), links.join(' '));
    assert.ok(await window.evaluate(() => document.querySelector('#about img').naturalWidth > 0), 'the icon is shown');
    // The support button: those words, and that address, handed to the browser and not opened in the window.
    assert.equal(await window.textContent('#about-patreon'), 'Support us on Patreon');
    await app.evaluate(({ shell }) => { shell.openExternal = async (url) => { global.openedOutside = url; }; });
    await window.focus('#about-patreon');
    await window.keyboard.press('Enter');
    await window.waitForTimeout(500);
    assert.equal(await app.evaluate(() => global.openedOutside), 'https://www.patreon.com/ReconTowersSoftware');
    await window.click('#about-copy');
    await window.waitForFunction(() => /copied/i.test(document.getElementById('toast').textContent));
    assert.match(await app.evaluate(({ clipboard }) => clipboard.readText()), new RegExp(`^RT Press ${pkg.version.replace(/\./g, '\\.')}\\n`));
    await window.keyboard.press('Escape');
    await gone(window, '#about');

    // Updates: this copy doesn't look, and says so.
    await command(window, 'check-updates');
    await visible(window, '#update-check');
    assert.equal(await window.textContent('#update-title'), 'Check for Updates');
    await window.keyboard.press('Escape');
    await gone(window, '#update-check');

    // The Help Center: home, a guide, a link between guides, and a search.
    await command(window, 'help-center');
    await visible(window, '#help');
    assert.match(await window.textContent('#help-page'), /New here\?.*Why can’t I save my book\?|New here\?.*Why can't I save my book\?/s);
    await window.click('.help-nav button:text-is("Getting started")');
    await textIs(window, '#help-page h2', /Getting started/);
    await window.click('#help-page button.link:text-is("Page turns")');
    await textIs(window, '#help-page h2', /^Page turns$/);
    await window.fill('#help-search', 'tour again');
    await textIs(window, '#help-page h2', /Common questions/);
    assert.deepEqual(await unnamed(window), []);
    await window.click('#help-close');
    await gone(window, '#help');

    // The page turn report: what moved, each with its page. A sentence kept split stays split at the next build.
    const rebuild = async () => {
      await window.click('#build');
      await window.waitForFunction(() => !document.getElementById('export').disabled, null, { timeout: 120000 });
    };
    assert.equal(await window.isVisible('#turns-box'), true);
    await window.click('#turns-box summary');
    const moved = window.locator('#turns-moved li');
    assert.ok(await moved.count() >= 1, 'the made-up book has sentences that were moved');
    const sentence = await moved.first().locator('q').textContent();
    // The report adds quotation marks only round a sentence that has none at either end: never a second one beside the book's own.
    const marks = await window.$$eval('#turns-report q', (all) => all.map((q) => ({ text: q.textContent.trim(), added: [getComputedStyle(q, '::before').content, getComputedStyle(q, '::after').content].some((c) => c !== 'none') })));
    assert.ok(marks.some((m) => /[“”"]$|^[“”"]/.test(m.text)), 'the made-up book has a sentence with a mark of its own');
    assert.deepEqual(marks.filter((m) => m.added && /[“”"]$|^[“”"]/.test(m.text)), []);
    const there = (await moved.first().locator('button.to-page').textContent()).replace('Page ', '');
    await moved.first().locator('button.to-page').click();
    await window.waitForFunction((n) => ['cap-left', 'cap-right'].some((id) => document.getElementById(id).textContent === `Page ${n}`), there);
    assert.deepEqual(await unnamed(window), []);
    await moved.first().locator('button.keep').click();
    await textIs(window, '#step', /^Your list changed\. Build again/);
    assert.equal(await window.isDisabled('#export'), true, 'a changed list needs a new build before saving');
    assert.equal(await moved.first().locator('button.keep').textContent(), 'Mend it again');
    assert.equal(await window.evaluate(() => document.activeElement?.textContent), 'Mend it again', 'the keyboard stays where it was');
    await rebuild();
    assert.match(await window.textContent('#build-summary'), /Left split on purpose: 1\./);
    const kept = window.locator('#turns-kept li');
    assert.equal(await kept.count(), 1);
    assert.equal(await kept.locator('q').textContent(), sentence);
    await kept.locator('button.keep').click();
    await rebuild();
    assert.equal(await window.locator('#turns-kept').count(), 0);
    assert.deepEqual((await window.evaluate(() => window.rtPress.getState())).keepList, []);

    // A choice KDP doesn't allow can't be made: hardcover has no standard colour.
    await interiorTab(window);
    await window.selectOption('#format', 'hardcover');
    assert.equal(await window.locator('#paper option[value="standard-colour"]').count(), 0);
    await window.selectOption('#format', 'paperback');
    assert.equal(await window.isDisabled('#export'), true, 'a changed setting needs a new build before saving');
    await window.click('#build');
    await window.waitForFunction(() => !document.getElementById('export').disabled, null, { timeout: 120000 });

    await window.click('#export');
    await window.waitForFunction(() => /^Saved /.test(document.getElementById('step').textContent));
    const pdf = readPdf(fs.readFileSync(saved));
    assert.deepEqual(pdf.rect(pdf.pages()[0].inherited.MediaBox), [0, 0, 441, 666], 'the saved file is the finished one, 6.125 by 9.25 in');
    assert.ok(pdf.pages().length >= 24);

    // A size of the author's own, inside what KDP prints: its limits are said to be Press's, and the file comes out that size.
    assert.match(await window.textContent('#build-summary'), /Inside margin: 0\.75 in, from the page count\./);
    await window.selectOption('#trim', 'custom');
    await visible(window, '#custom-trim');
    assert.deepEqual([await window.inputValue('#trim-width'), await window.inputValue('#trim-height')], ['6', '9'], 'it starts from the size that was chosen');
    await window.fill('#trim-width', '5.5');
    await window.locator('#trim-width').blur();
    await window.fill('#trim-height', '8.25');
    await window.locator('#trim-height').blur();
    await textIs(window, '#limits', /^Press holds this custom size to 24 to 828 pages: KDP publishes no limits for it/);
    assert.equal(await window.inputValue('#trim'), 'custom', 'still custom');
    await window.fill('#trim-width', '3');
    await window.locator('#trim-width').blur();
    await visible(window, '#settings-error');
    assert.match(await window.textContent('#settings-error'), /a custom size is for a paperback, 4 to 8\.5 in wide/);
    await window.fill('#trim-width', '5.5');
    await window.locator('#trim-width').blur();
    await window.waitForSelector('#settings-error', { state: 'hidden' });
    await rebuild();
    await window.click('#export');
    await window.waitForFunction(() => /^Saved /.test(document.getElementById('step').textContent));
    const own = readPdf(fs.readFileSync(saved));
    assert.deepEqual(own.rect(own.pages()[0].inherited.MediaBox), [0, 0, 405, 612], '5.5 by 8.25 in, with bleed');
    // A hardcover comes in the listed sizes only.
    await window.selectOption('#format', 'hardcover');
    await window.waitForSelector('#custom-trim', { state: 'hidden' });
    assert.equal(await window.locator('#trim option[value="custom"]').count(), 0);
    await window.selectOption('#format', 'paperback');
    await window.selectOption('#trim', '6 × 9 in');
    await window.waitForFunction(async () => !(await window.rtPress.getState()).settings.trim.custom);
    await rebuild();

    // Fonts: the ones that come with RT Press are offered, with the computer's own, and the book is set in the one chosen.
    const offered = await window.evaluate(() => window.rtPress.fontChoices());
    assert.deepEqual(offered.bundled.map((f) => f.family), ['EB Garamond', 'TeX Gyre Pagella', 'Crimson Pro', 'Libre Baskerville', 'Source Serif 4', 'Source Sans 3', 'Cinzel', 'Playfair Display', 'Courier Prime']);
    console.log(`fonts: this computer offers ${offered.computer.length} families of its own, ${offered.computer.filter((f) => f.reason).length} of which may not be put in a PDF`);
    await window.waitForSelector('#body-font optgroup', { state: 'attached' });
    assert.equal(await window.inputValue('#body-font'), 'EB Garamond');
    assert.equal(await window.locator('#body-font option[value="TeX Gyre Pagella"]').textContent(), 'TeX Gyre Pagella (stands in for Book Antiqua)');
    assert.equal(await window.locator('#body-font option[value="Noto Sans Symbols 2"]').count(), 0, 'the symbol font sets ornaments, not a book\'s text');
    // A font that may not go in a PDF is listed, can't be chosen, and says why. One that may is put in the PDF.
    await interiorTab(window, 'fonts-box');
    if (!packaged) {
      for (const [family, , , why] of PRETEND) {
        const found = await window.$eval(`#body-font option[value="${family}"]`, (o) => [o.textContent, o.disabled, o.title]);
        assert.deepEqual(found, why ? [`${family} (can’t be put in a PDF)`, true, why] : [family, false, ''], family);
      }
      await window.selectOption('#body-font', 'Zz Open Face');
      await window.waitForFunction(async () => (await window.rtPress.getState()).settings.body_font === 'Zz Open Face');
      await rebuild();
      assert.match(await window.textContent('#build-summary'), /Zz Open Face is set from the copy on this computer\./);
    }
    await window.selectOption('#body-font', 'TeX Gyre Pagella');
    await window.selectOption('#title-font', 'Playfair Display');
    await window.waitForFunction(async () => (await window.rtPress.getState()).settings.title_font === 'Playfair Display');
    await rebuild();
    await window.click('#export');
    await window.waitForFunction(() => /^Saved /.test(document.getElementById('step').textContent));
    const inPagella = readPdf(fs.readFileSync(saved));
    const embedded = new Set(inPagella.pages().flatMap((page) => textItems(inPagella, page).map((item) => item.font.split('-')[0])));
    assert.ok([...embedded].some((n) => /Pagella/.test(n)) && [...embedded].some((n) => /Playfair/.test(n)) && ![...embedded].some((n) => /Garamond/.test(n)), [...embedded].join(', '));
    // A book that names one of the owner's fonts, on a computer without it, is set in the stand-in and says so.
    if (!offered.computer.some((f) => f.family === 'Book Antiqua')) {
      await window.evaluate(async () => { const { settings } = await window.rtPress.getState(); await window.rtPress.setSettings({ ...settings, body_font: 'Book Antiqua' }); });
      await window.evaluate(() => window.rtPress.build());
      const said = await window.evaluate(async () => (await window.rtPress.getState()).build.fonts.find((f) => f.asked === 'Book Antiqua'));
      assert.deepEqual([said.source, said.family, said.why], ['stand-in', 'TeX Gyre Pagella', 'not-here']);
    }
    await window.selectOption('#body-font', 'EB Garamond');
    await window.selectOption('#title-font', 'EB Garamond');
    await window.waitForFunction(async () => (await window.rtPress.getState()).settings.body_font === 'EB Garamond');
    await rebuild();

    // Book themes: choosing one fills in the design, and the pages that are showing change without a build.
    const settings = () => window.evaluate(async () => (await window.rtPress.getState()).settings);
    const previewed = () => textIs(window, '#preview-note', /^A quick preview/);
    assert.deepEqual(await window.$$eval('#book-theme option', (all) => all.map((o) => o.textContent)), ['Classic', 'Inscription', 'Literary', 'Modern', 'Plain']);
    await window.selectOption('#book-theme', 'modern');
    await window.waitForFunction(async () => (await window.rtPress.getState()).settings.chapter_label === 'number');
    assert.deepEqual([await window.inputValue('#body-font'), await window.inputValue('#running-heads'), await window.isChecked('#drop-cap')], ['Source Serif 4', 'chapter', false]);
    await previewed();
    assert.equal(await window.isDisabled('#export'), true, 'a quick preview is not a file to save');
    await window.waitForFunction(() => document.getElementById('page-right').naturalWidth > 0);
    // Changed, it can be saved under a name of the author's own, chosen again, and deleted.
    await window.evaluate(() => { for (const id of ['openers-box', 'rules-box']) document.getElementById(id).open = true; });
    assert.doesNotMatch(await window.textContent('#theme-about'), /Changed since/);
    await interiorTab(window, 'openers-box');
    await window.selectOption('#chapter-label', 'roman');
    await textIs(window, '#theme-about', /Changed since you chose it/);
    assert.equal(await window.isVisible('#theme-delete'), false, 'a theme that comes with the app stays');
    await window.click('#theme-save');
    assert.deepEqual(await crowdedLabels(window, '#theme-saving'), [], 'nor in the question that saves a theme');
    for (const [tab, panel] of [['#tab-book', '#book'], ['#tab-interior', '#settings']]) {
      await window.evaluate((groups) => { for (const id of groups) document.getElementById(id).open = true; }, GROUPS);
      // The question that saves a theme is open over the window, so the tab is chosen without the pointer.
      await window.evaluate((id) => document.querySelector(id).click(), tab);
      assert.deepEqual(await crowdedLabels(window, panel), [], `nor beside the book, on ${panel}`);
    }
    await window.fill('#theme-name', 'Plain');
    await window.click('#theme-save-yes');
    await textIs(window, '#theme-saving .problem', /Choose another/);
    await window.fill('#theme-name', 'My look');
    await window.press('#theme-name', 'Enter');
    await gone(window, '#theme-saving');
    await visible(window, '#theme-delete');
    const mine = await window.inputValue('#book-theme');
    assert.match(mine, /^own-/);
    await window.selectOption('#book-theme', 'classic');
    await window.waitForFunction(async () => (await window.rtPress.getState()).settings.chapter_label === 'none');
    await window.selectOption('#book-theme', mine);
    await window.waitForFunction(async () => (await window.rtPress.getState()).settings.chapter_label === 'roman');
    assert.equal(JSON.parse(fs.readFileSync(path.join(profile, 'book-themes.json'), 'utf8'))[0].name, 'My look', 'kept for every book');
    await window.click('#theme-delete');
    await window.waitForSelector('#theme-delete', { state: 'hidden' });
    assert.equal((await settings()).chapter_label, 'roman', 'deleting a theme changes no book');
    await window.selectOption('#book-theme', 'classic');
    await window.waitForFunction(async () => (await window.rtPress.getState()).settings.chapter_label === 'none');
    await previewed();

    // A page frame, chosen in the window: its own settings come with it, a choice KDP won't take is refused beside them, and
    // the build sets it, says what it did to the margin, and saves it in the file.
    const typed = async (box, value) => {
      await window.fill(box, value);
      await window.press(box, 'Tab');
    };
    await interiorTab(window, 'frame-box');
    assert.equal(await window.isVisible('#frame-weight'), false, 'nothing to set until there is a frame');
    await window.selectOption('#frame-style', 'double');
    await visible(window, '#frame-weight');
    assert.deepEqual([await window.inputValue('#frame-weight'), await window.inputValue('#frame-spine'), await window.inputValue('#frame-edge'), await window.isChecked('#frame-on-blank')], ['1', '0.625', '0.375', true]);
    await typed('#frame-edge', '0.25');
    await textIs(window, '#settings-error', /KDP keeps everything at least 0\.375 in/);
    assert.equal(await window.isVisible('#frame-edge'), true, 'the settings stay while the choice is put right');
    await typed('#frame-edge', '0.4');
    await window.waitForSelector('#settings-error', { state: 'hidden' });
    await typed('#frame-weight', '2');
    await typed('#frame-spine', '0.7');
    await window.uncheck('#frame-on-blank');
    await window.waitForFunction(async () => {
      const s = (await window.rtPress.getState()).settings;
      return [s.frame_style, s.frame_weight_pt, s.frame_spine_in, s.frame_edge_in, s.frame_on_blank].join() === 'double,2,0.7,0.4,false';
    });
    // The quick preview of those changes begins a moment after the last one. Nothing is measured until it has been shown, since
    // the note about it changes as it goes.
    await new Promise((resolve) => setTimeout(resolve, 900));
    await previewed();
    assert.deepEqual(await unnamed(window), []);
    assert.deepEqual(await crowdedLabels(window, '#settings'), [], 'no focus ring among the frame’s settings reaches a name');
    assert.deepEqual((await measureContrast(app, window)).failures, [], 'the frame’s settings meet WCAG AA');
    await rebuild();
    assert.match(await window.textContent('#build-summary'), /all 23 checks passed.*Inside margin: [\d.]+ in, to clear the frame\./s);
    await window.click('#export');
    await window.waitForFunction(() => /^Saved /.test(document.getElementById('step').textContent));
    const framed = readPdf(fs.readFileSync(saved));
    const drawn = framed.pages().map((page) => pageMarks(framed, page).strokes.length);
    assert.ok(drawn.filter((count) => count === 2).length > 20 && drawn.every((count) => count === 2 || count === 0) && drawn.includes(0), `two lines on every page but the blank ones: ${drawn.join('')}`);
    await window.selectOption('#frame-style', 'none');
    await window.waitForSelector('#frame-weight', { state: 'hidden' });
    await window.waitForFunction(async () => (await window.rtPress.getState()).settings.frame_style === 'none');
    // Part pages alone may have a frame, and then its settings are there to set.
    await window.selectOption('#frame-part', 'corners');
    await visible(window, '#frame-weight');
    await window.waitForFunction(async () => (await window.rtPress.getState()).settings.frame_part_style === 'corners');
    await window.selectOption('#frame-part', 'same');
    await window.waitForSelector('#frame-weight', { state: 'hidden' });
    await window.waitForFunction(async () => (await window.rtPress.getState()).settings.frame_part_style === 'same');

    // A frame from a drawing. Choosing it asks for the file at once: nothing chosen, or a picture, leaves the frame as it was.
    await window.selectOption('#frame-style', 'drawing');
    await window.waitForFunction(() => document.getElementById('frame-style').value === 'none');
    const picture = path.join(base, 'frame.png');
    fs.writeFileSync(picture, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    fs.writeFileSync(drawingChoice, picture);
    await window.selectOption('#frame-style', 'drawing');
    await textIs(window, '#settings-error', /That isn’t an SVG drawing\. Press can’t read the lines in a picture/);
    assert.deepEqual([await window.inputValue('#frame-style'), (await settings()).frame_style], ['none', 'none']);
    fs.writeFileSync(drawingChoice, path.join(__dirname, '..', 'fixtures', 'art', 'frame.svg'));
    await window.selectOption('#frame-style', 'drawing');
    await window.waitForFunction(async () => (await window.rtPress.getState()).settings.frame_style === 'drawing');
    await window.waitForSelector('#settings-error', { state: 'hidden' });
    await textIs(window, '#frame-drawing-name', /^frame\.svg$/);
    assert.deepEqual(await Promise.all(['#frame-weight', '#frame-spine', '#frame-mirror', '#frame-drawing-choose'].map((id) => window.isVisible(id))), [false, true, true, true], 'a drawing has its own lines');
    await new Promise((resolve) => setTimeout(resolve, 900));
    await previewed();
    assert.deepEqual(await unnamed(window), []);
    assert.deepEqual(await crowdedLabels(window, '#settings'), []);
    assert.deepEqual((await measureContrast(app, window)).failures, [], 'a drawing frame’s settings meet WCAG AA');
    await rebuild();
    assert.match(await window.textContent('#build-summary'), /all 23 checks passed.*Inside margin: [\d.]+ in, to clear the frame\./s);
    fs.rmSync(saved, { force: true });
    await window.click('#export');
    await window.waitForFunction(() => /^Saved /.test(document.getElementById('step').textContent));
    const drawnBook = readPdf(fs.readFileSync(saved));
    const lines = drawnBook.pages().map((page) => pageMarks(drawnBook, page).strokes);
    // The drawing's ten shapes each have a line; blank pages are still turned off.
    const counts = lines.map((page) => page.length);
    assert.ok(counts.filter((count) => count === 10).length > 20 && counts.every((count) => count === 10 || count === 0), `the drawing is on every page but the blank ones: ${counts.join()}`);
    assert.ok(lines.every((page) => page.every((line) => line.widthPt >= 0.745)), 'no line is under 0.75 pt');
    // Asking for another drawing and choosing none changes nothing.
    fs.writeFileSync(drawingChoice, '');
    await window.click('#frame-drawing-choose');
    await window.waitForFunction(() => document.getElementById('frame-style').value === 'drawing');
    assert.equal((await settings()).frame_art_name, 'frame.svg');
    await window.selectOption('#frame-style', 'none');
    await window.waitForFunction(async () => (await window.rtPress.getState()).settings.frame_style === 'none');
    assert.equal((await settings()).frame_art_name, 'frame.svg', 'the drawing is kept, to be chosen again');

    // Ornaments from drawings: ticking one with none yet asks for it, and choosing none leaves the box clear.
    await interiorTab(window, 'openers-box');
    fs.writeFileSync(drawingChoice, '');
    await window.click('#scene-art-use');
    await window.waitForFunction(() => !document.getElementById('scene-art-use').checked);
    assert.equal(await window.isVisible('#scene-art-choose'), false);
    fs.writeFileSync(drawingChoice, path.join(__dirname, '..', 'fixtures', 'art', 'ornament.svg'));
    for (const box of ['scene-art', 'opener-art', 'part-art']) {
      await window.click(`#${box}-use`);
      await textIs(window, `#${box}-name`, /^ornament\.svg$/);
    }
    await typed('#scene-art-width', '1.5');
    await window.waitForFunction(async () => {
      const s = (await window.rtPress.getState()).settings;
      return [s.scene_art_use, s.opener_art_use, s.part_art_use, s.scene_art_width_in].join() === 'true,true,true,1.5';
    });
    await new Promise((resolve) => setTimeout(resolve, 900));
    await previewed();
    assert.deepEqual(await unnamed(window), []);
    assert.deepEqual(await crowdedLabels(window, '#settings'), []);
    assert.deepEqual((await measureContrast(app, window)).failures, [], 'the ornaments’ settings meet WCAG AA');
    await rebuild();
    assert.match(await window.textContent('#build-summary'), /all 22 checks passed/);
    for (const box of ['scene-art', 'opener-art', 'part-art']) await window.click(`#${box}-use`);
    await window.waitForFunction(async () => {
      const s = (await window.rtPress.getState()).settings;
      return !s.scene_art_use && !s.opener_art_use && !s.part_art_use;
    });
    assert.equal(await window.isVisible('#scene-art-choose'), false);
    await rebuild();
    assert.match(await window.textContent('#build-summary'), /from the page count\./, 'without it the margin is the page count’s again');
    // The design as the theme has it, for what follows.
    await window.selectOption('#book-theme', 'modern');
    await window.waitForFunction(async () => (await window.rtPress.getState()).settings.chapter_label === 'number');
    await window.selectOption('#book-theme', 'classic');
    await window.waitForFunction(async () => (await window.rtPress.getState()).settings.chapter_label === 'none');
    await previewed();

    // The book's pages: added where such a page goes, written, moved and taken out.
    const rows = () => window.$$eval('#pages-list li', (all) => all.map((li) => li.dataset.kind));
    await bookTab(window);
    await window.click('#pages-open');
    await visible(window, '#pages');
    assert.deepEqual((await rows()).slice(0, 2), ['title-page', 'chapter']);
    assert.equal((await rows()).length, 11);
    await window.selectOption('#page-kind', 'dedication');
    await window.click('#page-add');
    await visible(window, '#page-editor');
    assert.deepEqual(await unnamed(window), []);
    assert.deepEqual(await crowdedLabels(window, '#page-editor'), [], 'no focus ring in the page editor reaches a name');
    await window.fill('#edit-text', 'For *the ferryman*, who waited.');
    assert.equal(await window.isChecked('#edit-folio'), false, 'a dedication has no page number');
    await window.click('#edit-save');
    await gone(window, '#page-editor');
    assert.deepEqual((await rows()).slice(0, 3), ['title-page', 'dedication', 'chapter']);
    const dedicationButton = (action) => `#pages-list li[data-kind="dedication"] .page-${action}`;
    await window.click(dedicationButton('edit'));
    assert.equal(await window.inputValue('#edit-text'), 'For *the ferryman*, who waited.');
    await window.click('#edit-cancel');
    await gone(window, '#page-editor');
    await window.focus(dedicationButton('down'));
    await window.keyboard.press('Enter');
    await window.waitForFunction(() => document.querySelectorAll('#pages-list li')[2].dataset.kind === 'dedication');
    assert.equal(await window.evaluate(() => document.activeElement?.className), 'page-down', 'the keyboard stays with the page that moved');
    await window.keyboard.press('Shift+Tab');
    await window.keyboard.press('Enter');
    await window.waitForFunction(() => document.querySelectorAll('#pages-list li')[1].dataset.kind === 'dedication');
    assert.deepEqual(await unnamed(window), []);
    await window.click('#pages-done');
    await gone(window, '#pages');
    await rebuild();
    await window.click('#export');
    await window.waitForFunction(() => /^Saved /.test(document.getElementById('step').textContent));
    const dedicated = readPdf(fs.readFileSync(saved));
    assert.ok(textItems(dedicated, dedicated.pages()[2]).map((item) => item.text).join('').replace(/\s/g, '').includes('theferryman'), 'the dedication is on page 3');
    // A page with words asks before it goes.
    await command(window, 'book-pages');
    await window.click(dedicationButton('remove'));
    await visible(window, '#page-remove');
    await window.click('#remove-yes');
    await window.waitForFunction(() => document.querySelectorAll('#pages-list li').length === 11);
    await window.click('#pages-done');
    await gone(window, '#pages');
    // The title page's switch and its place in the list are one thing.
    await interiorTab(window, 'turns-settings');
    await window.uncheck('#title-page');
    await window.waitForFunction(async () => !(await window.rtPress.getState()).pages.some((p) => p.kind === 'title-page'));
    await window.check('#title-page');
    await window.waitForFunction(async () => (await window.rtPress.getState()).pages[0].kind === 'title-page');
    await rebuild();

    // Contrast, measured on the real text in light and in dark: the main window, then each of the frame's own windows.
    for (const colorScheme of ['light', 'dark']) {
      await window.emulateMedia({ colorScheme });
      await window.evaluate(() => { for (const id of ['checks-box', 'turns-box']) document.getElementById(id).open = true; });
      for (const tab of ['#tab-book', '#tab-interior']) {
        await window.click(tab);
        const main = await measureContrast(app, window);
        assert.ok(main.measured > 60, `${colorScheme} ${tab}: ${main.measured} pieces of text measured`);
        assert.deepEqual(main.failures, [], `${colorScheme} ${tab}: the window meets WCAG AA`);
      }
      for (const name of ['about', 'preferences', 'help-center', 'go-to', 'check-updates', 'book-pages']) {
        await command(window, name);
        await visible(window, 'dialog[open]');
        await new Promise((resolve) => setTimeout(resolve, 300));
        const dialog = await measureContrast(app, window);
        assert.ok(dialog.measured >= 3, `${colorScheme} ${name}: ${dialog.measured} measured`);
        assert.deepEqual(dialog.failures, [], `${colorScheme}: ${name} meets WCAG AA`);
        await window.keyboard.press('Escape');
        await gone(window, 'dialog[open]');
      }
      // The page editor opens over the list of pages.
      await command(window, 'book-pages');
      await window.click('#pages-list li[data-kind="chapter"] .page-edit');
      await visible(window, '#page-editor');
      await new Promise((resolve) => setTimeout(resolve, 300));
      assert.deepEqual((await measureContrast(app, window)).failures, [], `${colorScheme}: the page editor meets WCAG AA`);
      await window.click('#edit-cancel');
      await gone(window, '#page-editor');
      await window.click('#pages-done');
      await gone(window, '#pages');
    }
    await window.emulateMedia({ colorScheme: null });

    // What is being typed in a box stays there while the answer to another change comes back.
    await window.focus('#pin-pages');
    await window.keyboard.type('15');
    await window.evaluate(() => {
      const box = document.getElementById('hyphenate');
      box.checked = false;
      box.dispatchEvent(new Event('change'));
    });
    await window.waitForFunction(async () => (await window.rtPress.getState()).settings.hyphenate === false);
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(await window.inputValue('#pin-pages'), '15', 'the half-typed number is still there');
    await window.fill('#pin-pages', '');
    await window.locator('#pin-pages').blur();
    await window.evaluate(() => {
      const box = document.getElementById('hyphenate');
      box.checked = true;
      box.dispatchEvent(new Event('change'));
    });
    await window.waitForFunction(async () => { const { settings } = await window.rtPress.getState(); return settings.hyphenate === true && settings.pin_pages === null; });

    // A broken rule is shown on the page it's on: a button for each page, and the page marked in the preview. Page numbers on
    // the pages of this book are broken by an inside margin too narrow for KDP.
    await window.fill('#inside-margin', '0.375');
    await window.fill('#pin-pages', '152');
    await window.locator('#pin-pages').blur();
    await window.waitForFunction(async () => (await window.rtPress.getState()).settings.pin_pages === 152);
    await window.click('#build');
    await window.waitForSelector('#results-title:has-text("Not ready to save")', { timeout: 120000 });
    assert.equal(await window.isDisabled('#export'), true, 'a file with a broken rule can\'t be saved');
    // What failed shows without opening anything, the whole list stays closed, and in it what failed comes first.
    assert.equal(await window.evaluate(() => document.getElementById('checks-box').open), false);
    assert.equal(await window.isVisible('#check-failures'), true);
    const kinds = await window.$$eval('#checks li', (all) => all.map((li) => li.className));
    assert.deepEqual(kinds, [...kinds].sort((a, b) => ['fail', 'advice', 'pass'].indexOf(a) - ['fail', 'advice', 'pass'].indexOf(b)), 'failures first, then what to look at');
    assert.deepEqual(await window.$$eval('#check-failures li', (all) => all.map((li) => li.dataset.check)), await window.$$eval('#checks li.fail', (all) => all.map((li) => li.dataset.check)));
    const broken = window.locator('#check-failures li[data-check="inside-margin"]');
    assert.equal(await broken.getAttribute('class'), 'fail');
    assert.ok(await broken.locator('button.to-page').count() >= 1);
    const target = (await broken.locator('button.to-page').nth(1).textContent()).replace('Page ', '');
    await broken.locator('button.to-page').nth(1).click();
    await window.waitForFunction((n) => ['left', 'right'].some((side) => document.getElementById(`cap-${side}`).textContent === `Page ${n}` && /Inside margin fits the page count/.test(document.getElementById(`flags-${side}`).textContent) && document.getElementById(`page-${side}`).parentElement.classList.contains('flagged')), target);
    // A warning is shown the same way, and stops nothing: 152 pages of a short book leave a great many blank at the end.
    const warned = window.locator('#checks li[data-check="blank-pages"]');
    assert.equal(await warned.getAttribute('class'), 'advice', JSON.stringify(await window.evaluate(async () => { const { build, settings } = await window.rtPress.getState(); return { pin: settings.pin_pages, inside: settings.inside_in, pages: build.pages, content: build.contentPages, checks: build.checks.filter((c) => !c.ok || c.advice || c.id === 'blank-pages').map((c) => `${c.id}: ${c.summary.slice(0, 160)}`), shown: document.getElementById('build-summary').textContent }; })));
    assert.equal(await warned.locator('[aria-label="to look at"]').count(), 1);
    assert.deepEqual(await unnamed(window), []);
    for (const colorScheme of ['light', 'dark']) {
      await window.emulateMedia({ colorScheme });
      assert.deepEqual((await measureContrast(app, window)).failures, [], `${colorScheme}: a failed build meets WCAG AA`);
      await window.click('#checks-box summary');
      assert.equal(await window.isVisible('#check-failures'), false, 'open, the whole list holds the same rows');
      assert.deepEqual((await measureContrast(app, window)).failures, [], `${colorScheme}: the whole list of a failed build meets WCAG AA`);
      await window.click('#checks-box summary');
    }
    await window.emulateMedia({ colorScheme: null });
    await window.fill('#inside-margin', '');
    await window.fill('#pin-pages', '');
    await window.locator('#pin-pages').blur();
    await window.waitForFunction(async () => (await window.rtPress.getState()).settings.pin_pages === null);
    await rebuild();

    // Everything can be reached with the keyboard: Tab goes through the toolbar, the open tab and the pages, and the arrow keys
    // choose the other tab without turning the pages.
    const tabbed = async () => {
      await window.evaluate(() => document.activeElement?.blur());
      const reached = new Set();
      for (let press = 0; press < 140; press += 1) {
        await window.keyboard.press('Tab');
        reached.add(await window.evaluate(() => document.activeElement?.id || document.activeElement?.tagName));
      }
      return reached;
    };
    const has = (reached, ids) => { for (const id of ids) assert.ok(reached.has(id), `Tab reaches #${id}: ${[...reached].join(' ')}`); };
    await bookTab(window);
    has(await tabbed(), ['import', 'build', 'export', 'tb-goto', 'tb-prefs', 'tb-help', 'tab-book', 'title', 'subtitle', 'author', 'language', 'pages-open', 'next', 'last', 'goto']);
    await command(window, 'first-spread');
    await window.focus('#tab-book');
    const spreadBefore = await window.textContent('#spread-label');
    await window.keyboard.press('ArrowRight');
    assert.deepEqual(await window.evaluate(() => [document.activeElement.id, document.getElementById('settings').hidden, document.getElementById('book').hidden]), ['tab-interior', false, true]);
    assert.equal(await window.textContent('#spread-label'), spreadBefore, 'the arrow that chose a tab turned no page');
    await interiorTab(window, ...GROUPS);
    has(await tabbed(), ['tab-interior', 'format', 'trim', 'paper', 'bleed', 'book-theme', 'theme-save', 'body-font', 'running-heads', 'dash-stays', 'page-turns', 'pin-pages', 'next']);
    await window.focus('#tab-interior');
    await window.keyboard.press('Home');
    assert.equal(await window.evaluate(() => document.activeElement.id), 'tab-book');

    assert.deepEqual(errors, [], 'the window reported no errors');

    // A choice of dark, to be found again at the next start.
    await window.evaluate(() => window.rtPress.saveAppSettings({ theme: 'dark' }));

    // The window can't be steered somewhere else.
    const before = window.url();
    await window.evaluate(() => { window.location.href = 'https://example.invalid/'; });
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.equal(window.url(), before, 'navigation is blocked');
  } finally {
    await app.close();
  }

  // Open again: the book is still there, the tutorial is offered again, and it can be refused for good.
  app = await launch(withDialogs);
  try {
    const { window, errors } = await opened(app);
    assert.equal(await app.evaluate(({ nativeTheme }) => nativeTheme.themeSource), readSharedTheme().state === 'ready' ? 'system' : 'dark', 'the chosen light or dark is back');
    await window.evaluate(() => window.rtPress.saveAppSettings({ theme: 'system' }));
    await visible(window, '#tour-welcome');
    await window.click('#tour-never');
    await gone(window, '#tour-welcome');
    assert.equal(await window.locator('#chapters li').count(), 10);
    assert.equal(await window.inputValue('#title'), 'A Made-Up Book');
    assert.equal(await window.inputValue('#author'), 'A. Writer');
    assert.equal((await window.evaluate(() => window.rtPress.appSettings())).autoUpdate, false, 'the preference was kept');

    // Help → Tutorial: the whole tour, on the practice book.
    await command(window, 'tutorial');
    await window.click('#tour-start');
    await visible(window, '#tour-card');
    await textIs(window, '#tour-count', /^Step 1 of 10$/);
    assert.match(await window.textContent('#bars'), /A practice book/);
    assert.equal(await window.locator('#chapters li').count(), 8, 'the practice book is open');
    assert.equal(await window.inputValue('#title'), 'The Lantern Road');
    for (let step = 2; step <= 4; step += 1) {
      await window.click('#tour-next');
      await textIs(window, '#tour-count', new RegExp(`^Step ${step} of 10$`));
    }
    assert.equal(await window.evaluate(() => document.querySelector('#build').classList.contains('tour-target')), true, 'the step points at Build');
    await window.click('#build');
    await window.waitForSelector('#results-title:has-text("Ready to save")', { timeout: 120000 });

    // Left while a quick preview of it is still being made: the practice book is thrown away with no complaint, and nothing
    // of its preview reaches the person's own book.
    await window.evaluate(() => {
      const mark = document.getElementById('scene-break');
      mark.value = '~ ~ ~';
      mark.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await textIs(window, '#preview-note', /^Updating the preview…$/);

    // Put aside, and picked up where it was left.
    await window.click('#tour-later');
    await gone(window, '#tour-card');
    await window.waitForFunction(() => document.querySelectorAll('#chapters li').length === 10);
    assert.equal(await window.inputValue('#title'), 'A Made-Up Book', 'the person\'s own book is back, unchanged');
    await new Promise((resolve) => setTimeout(resolve, 3000));
    // Hidden or not, the note holds no complaint.
    assert.deepEqual([await window.isVisible('#preview-note'), /ENOENT|Error|no such/i.exec(await window.textContent('#preview-note'))?.input ?? null], [false, null]);
    assert.equal(fs.existsSync(path.join(profile, 'practice')), false, 'nothing was written back into the thrown-away folder');
    assert.deepEqual((await window.evaluate(() => window.rtPress.appSettings())).tutorial, { state: 'later', step: 3 });
    await command(window, 'tutorial');
    assert.equal(await window.textContent('#tour-start'), 'Pick up where I left off');
    await window.click('#tour-start');
    await textIs(window, '#tour-count', /^Step 4 of 10$/);
    for (let step = 5; step <= 10; step += 1) {
      await window.click('#tour-next');
      await textIs(window, '#tour-count', new RegExp(`^Step ${step} of 10$`));
    }
    await window.click('#tour-next'); // Finish
    await gone(window, '#tour-card');
    await window.waitForFunction(() => document.querySelectorAll('#chapters li').length === 10);
    assert.deepEqual((await window.evaluate(() => window.rtPress.appSettings())).tutorial, { state: 'done', step: 0 });
    assert.equal(fs.existsSync(path.join(profile, 'practice')), false, 'the practice book was thrown away');
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }

  // Once finished, it isn't offered again.
  app = await launch(extraFonts);
  try {
    const { window, errors } = await opened(app);
    await new Promise((resolve) => setTimeout(resolve, 1000));
    assert.equal(await window.locator('#tour-welcome').count(), 0);
    assert.equal(await window.locator('#chapters li').count(), 10);

    // Spanish, chosen in Preferences: the menus and the window change at once, and nothing is left in English.
    await command(window, 'preferences');
    await window.selectOption('#pref-language', 'es');
    await textIs(window, '#prefs-title', /^Preferencias$/);
    await window.click('#prefs-done');
    const spanish = await app.evaluate(({ Menu }) => Menu.getApplicationMenu().items.map((i) => i.label.replace('&', '')).filter((l) => !['RT Press', 'Window'].includes(l)));
    assert.deepEqual(spanish, ['Archivo', 'Edición', 'Ver', 'Ayuda']);
    assert.equal(await window.getAttribute('html', 'lang'), 'es');
    assert.deepEqual([await window.textContent('#tb-prefs'), await window.textContent('#tb-help')], ['Preferencias', 'Ayuda']);
    assert.match(await window.getAttribute('#tb-prefs', 'title'), /^Preferencias \(/);
    assert.match(await window.textContent('.side'), /Interior.*Edición.*Tapa blanda.*Tamaño de corte/s);
    assert.match(await window.textContent('#chapters'), /Title 1.*palabras/s, 'the person\'s own words are left alone');
    await window.click('#build');
    await window.waitForSelector('#results-title:has-text("Listo para guardar")', { timeout: 120000 });
    await window.waitForFunction(() => document.getElementById('page-right').naturalWidth > 0);
    // So is the reason a font can't be chosen, which shows when it is pointed at.
    if (!packaged) assert.equal(await window.$eval('#body-font option[value="Zz Locked Face"]', (o) => o.title), 'Su indicador de incrustación prohíbe incluirla en un documento.');
    // The font lists' headings are words too, though they are written as attributes.
    assert.deepEqual(await window.$$eval('#body-font optgroup', (groups) => groups.map((g) => g.label)), ['Incluidas con RT Press', 'En este equipo']);
    // The page turn report, in Spanish too, with a sentence put on the list.
    await window.evaluate(() => { document.getElementById('turns-box').open = true; });
    await window.locator('#turns-moved button.keep').first().click();
    await textIs(window, '#step', /^Su lista ha cambiado/);
    await window.locator('#turns-moved button.keep').first().click();
    await textIs(window, '#turns-moved button.keep', /^Dejar cortada$/);
    for (const name of ['go-to', 'command-palette', 'about', 'preferences', 'help-center', 'check-updates', 'tutorial']) {
      await command(window, name);
      await visible(window, 'dialog[open]');
      await new Promise((resolve) => setTimeout(resolve, 400));
      await window.keyboard.press('Escape');
      await gone(window, 'dialog[open]');
    }
    await window.click('#btn-theme');
    await visible(window, '#theme-menu');
    await window.keyboard.press('Escape');
    await window.waitForSelector('#theme-menu', { state: 'hidden' });
    // The book's themes and pages, in Spanish too.
    await interiorTab(window);
    await window.click('#theme-save');
    await visible(window, '#theme-saving');
    await window.click('#theme-save-yes');
    await textIs(window, '#theme-saving .problem', /^Ponle un nombre al tema\.$/);
    await window.click('#theme-save-no');
    await gone(window, '#theme-saving');
    await window.evaluate(() => { for (const id of ['openers-box', 'frame-box', 'rules-box']) document.getElementById(id).open = true; });
    await window.selectOption('#frame-style', 'corners');
    await visible(window, '#frame-more');
    await window.selectOption('#running-heads', 'book');
    await textIs(window, '#theme-about', /Ha cambiado desde que lo elegiste/);
    await textIs(window, '#preview-note', /^Vista previa rápida/);
    await bookTab(window);
    await window.click('#pages-open');
    await visible(window, '#pages');
    await window.selectOption('#page-kind', 'note');
    await window.click('#page-add');
    await visible(window, '#page-editor');
    await window.fill('#edit-text', 'Read slowly.');
    await window.click('#edit-save');
    await gone(window, '#page-editor');
    await window.click('#pages-list li[data-kind="note"] .page-remove');
    await visible(window, '#page-remove');
    await window.click('#remove-yes');
    await window.waitForFunction(() => !document.querySelector('#pages-list li[data-kind="note"]'));
    await window.click('#pages-done');
    await gone(window, '#pages');
    await interiorTab(window, 'openers-box');
    await window.selectOption('#running-heads', 'off');
    await command(window, 'tutorial');
    await window.click('#tour-start');
    await visible(window, '#tour-card');
    for (let step = 2; step <= 10; step += 1) {
      await window.click('#tour-next');
      await textIs(window, '#tour-count', new RegExp(`^Paso ${step} de 10$`));
    }
    await window.click('#tour-next');
    await gone(window, '#tour-card');
    assert.deepEqual(await window.evaluate(() => window.rtPressUntranslated()), [], 'nothing was left in English');

    // A language written right to left would turn the window round, but never the book's pages.
    await window.click('#build');
    await window.waitForSelector('#results-title:has-text("Listo para guardar")', { timeout: 120000 });
    await command(window, 'next-spread');
    await window.waitForFunction(() => document.getElementById('page-left').naturalWidth > 0);
    const sides = () => window.evaluate(() => {
      const x = (selector) => Math.round(document.querySelector(selector).getBoundingClientRect().x);
      return { book: x('.side'), pages: x('.main'), leftPage: x('#page-left'), rightPage: x('#page-right'), first: x('#import'), help: x('#tb-help') };
    });
    const ltr = await sides();
    assert.ok(ltr.book < ltr.pages && ltr.first < ltr.help && ltr.leftPage < ltr.rightPage, JSON.stringify(ltr));
    await window.evaluate(() => { document.documentElement.dir = 'rtl'; });
    const rtl = await sides();
    assert.ok(rtl.book > rtl.pages && rtl.first > rtl.help, `the window turned round: ${JSON.stringify(rtl)}`);
    assert.ok(rtl.leftPage < rtl.rightPage, 'the printed pages keep their sides');
    await window.evaluate(() => { document.documentElement.dir = 'ltr'; });

    // And back to English.
    await command(window, 'preferences');
    await window.selectOption('#pref-language', 'en');
    await textIs(window, '#prefs-title', /^Preferences$/);
    await window.click('#prefs-done');
    assert.equal(await window.textContent('#tb-prefs'), 'Preferences');
    assert.match(await window.textContent('#settings'), /Edition.*Paperback/s);
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }

  try {
    await bookFiles();
    await startScreen();
    await preferencesInUse();
    await settingsWindow();
    await updateCard();
    await appLink();
    await linkAll();
    await sentBook();
    await coverTab();
    await artPage();
  } finally {
    fs.rmSync(base, { recursive: true, force: true, maxRetries: 5 });
    fs.rmSync(chapters, { recursive: true, force: true, maxRetries: 5 });
  }
  console.log('e2e passed');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
