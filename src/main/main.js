'use strict';
const { isText } = require('../shared/book-model');
const { app, BrowserWindow, clipboard, dialog, ipcMain, nativeTheme, safeStorage, shell, nativeImage } = require('electron');
const { spawn } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs');
const { AppSettings } = require('./app-settings');
const { due } = require('./core/whats-new-notes/notes');
const { readGuides } = require('./help');
const { launchPathFor, sharedFolder } = require('./installed');
const { Linking, linkAllFrom } = require('./linking');
const { readInstalled } = require('./installed');
const { REPO } = require('../shared/about');
const { SentError, bookFileFrom, checkSentFile, cleanTitle } = require('./sent-book');
const bookFile = require('./core/book-file/book-file');
const { refusePortable } = require('./core/system-check/system-check');
const { buildMenu, commandList, runCommand } = require('./menu');
const { SharedThemes } = require('./press/shared-themes');
const { hardenWindow } = require('./security');
const { storageSelfCheck } = require('./self-check');
const { keepWindowState, readWindowState, startBounds } = require('./window-state');
const typesetter = require('./typesetter');
const { FOLDER: THEME_FOLDER, readSharedTheme } = require('./theme/loader');
const { RELEASES_URL, Updater, isPortable } = require('./updater');
const { ignoreClosedPipe } = require('./crash-guard');
const { Session, sameBook } = require('./press/session');
const { Claude } = require('./claude');
const { desktopFiles, findClaudeCode, installable } = require('./claude/setup');
const { createCloseGuard } = require('./core/close-guard/close-guard');
const { Library } = require('./press/library');
const { Backups } = require('./press/backups');
const { freeName } = require('./press/free-name');
const { ThemeShelf } = require('./press/theme-shelf');
const { openStore } = require('./press/store');
const practice = require('./press/practice');
const { bundledFolder } = require('./typeset/bundled-fonts');
const { fontFolders } = require('./typeset/computer-fonts');
const { detailsText, osName } = require('../shared/about');
const { createTranslator, pickLanguage, translateMenu } = require('../shared/i18n');
const { SYSTEM_THEMES } = require('../shared/themes');
const { FORMATS } = require('./export/manuscript');

// A console that has gone away (the program that started this one captured its output and quit) must not freeze the app.
ignoreClosedPipe(process.stdout);
ignoreClosedPipe(process.stderr);

// A portable .exe on a computer Press doesn't support has no installer to turn it away, so it says so here and closes.
if (refusePortable({ app, dialog, name: 'RT Press' })) return;

// A test gets its own profile, so it can never touch an author's files.
if (process.env.RTPRESS_USER_DATA) app.setPath('userData', process.env.RTPRESS_USER_DATA);

let mainWindow = null;
let appSettings = null;
let session = null;
let library = null; // the books kept on this computer
let current = 'main'; // the one `session` holds
let atStart = false; // no book is open in the window: the start screen is showing
let startBeforePractice = false;
let recents = []; // [{ id, title, author }], the last opened first, as the start screen and the File menu list them
let claude = null; // Connect Claude (claude/index.js), off until the person turns it on
let ownBook = null; // the person's own session, set aside while the tutorial's practice book is open
let sessionError = null;
let commands = new Map();
let sharedTheme = { state: 'absent' };
let linking = null;

// With no shared themes, a choice of light or dark is the system's own, asked of Electron. With them, the theme's stylesheet
// does the colouring, and the system is left as it is so that Auto can follow it.
function applySystemColours() {
  const chosen = appSettings.values.theme;
  nativeTheme.themeSource = sharedTheme.state !== 'ready' && ['light', 'dark'].includes(chosen) ? chosen : 'system';
}

// The window's themes and looks: what the suite's shared file offers (if this build carries it), and what is chosen.
function appearance() {
  const { theme, mode, surface, crystal, font, colorSafe, brand } = appSettings.values;
  const ready = sharedTheme.state === 'ready';
  return {
    state: sharedTheme.state,
    reason: sharedTheme.reason ?? null,
    tag: sharedTheme.tag ?? null,
    themes: ready ? sharedTheme.themes : SYSTEM_THEMES,
    groups: ready ? sharedTheme.groups : [],
    families: ready ? sharedTheme.families ?? [] : [],
    looks: ready ? sharedTheme.looks : [],
    colorSafe: ready ? sharedTheme.colorSafe : false,
    // What the shared picker is drawn from: the three lists as the theme gives them, and whether its typefaces came with this copy.
    lists: ready ? sharedTheme.lists : null,
    hasFonts: ready ? sharedTheme.hasFonts : false,
    settings: { theme, mode, surface, crystal, font, colorSafe, brand },
  };
}

function changeAppearance(changes) {
  appSettings.save(changes);
  applySystemColours();
  send('press:appearance', appearance());
  rebuildMenu();
}

const resourcesPath = () => (app.isPackaged ? process.resourcesPath : null);
const send = (channel, value) => mainWindow?.webContents.send(channel, value);

// The language chosen, or the system's when it is one of ours; and the words in it.
const language = () => pickLanguage(appSettings?.values.language, app.getLocale());
const words = (text) => createTranslator(language())(text);
const settingsForWindow = (values) => ({ ...values, resolvedLanguage: language() });

// App Link. The keys it makes are kept in the system's own encrypted storage, and nowhere else. On Linux with no keyring Electron falls
// back to a fixed password, which is no protection at all, so that counts as having none. A test, run from the source, may stand in a
// store of its own, because a test computer has no keyring.
const systemVault = {
  available: () => safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text'),
  seal: (text) => safeStorage.encryptString(text),
  open: (data) => safeStorage.decryptString(data),
};
const testVault = {
  available: () => true,
  seal: (text) => Buffer.from(`test:${text}`),
  open: (data) => data.toString('utf8').replace(/^test:/, ''),
};
const testing = () => !app.isPackaged;

// Another app asks to link. A window of the app's own asks the person, with the other app's name as a claim: anything running as this
// person could give any name. Only a click on Link says yes, and it never links on its own.
async function askToLink({ name }) {
  // A test says what the person answers, and may leave the question unanswered. Only an app run from the source listens.
  const answer = testing() ? process.env.RTPRESS_TEST_LINK_ANSWER : '';
  if (answer === 'link') return true;
  if (answer === 'decline') return false;
  if (answer === 'silent') return new Promise(() => {});
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
  const box = {
    type: 'question',
    message: words(`Link ${name} with RT Press?`),
    detail: `${words('It will be able to see a short line about what RT Press is doing. It can’t read or change your book.')}\n\n${words('Only say yes if you’ve just asked it to link.')}`,
    buttons: [words('Link'), words('Don’t Link')],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  };
  const { response } = await (mainWindow ? dialog.showMessageBox(mainWindow, box) : dialog.showMessageBox(box));
  return response === 0;
}

// Another app's Link all started this one while App Link is off. One question, in a window of the app's own, with the other app's name
// from the suite's list (never a name it typed): Turn on and link, or Not now. Only a click on Turn on and link says yes.
async function askToLinkAll({ name }) {
  const answer = testing() ? process.env.RTPRESS_TEST_LINK_ALL_ANSWER : '';
  if (answer === 'link') return true;
  if (answer === 'decline') return false;
  if (answer === 'silent') return new Promise(() => {});
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
  const box = {
    type: 'question',
    message: words(`Turn on App Link and link with ${name}?`),
    detail: words(`App Link is off. ${name} asked to link with RT Press. Turning it on lets Recon Towers apps on this computer find RT Press and ask to link. You can turn it off in Preferences.`),
    buttons: [words('Turn on and link'), words('Not now')],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  };
  const { response } = await (mainWindow ? dialog.showMessageBox(mainWindow, box) : dialog.showMessageBox(box));
  return response === 0;
}

// A book another app sends, or a file this app is started with. The path is checked before anything is read (sent-book.js), the
// book is read, and then the person is asked, by its title, before it is opened. The file is deleted only after the book is saved in
// the project, by the session, and not when the person says Not now: then it stays where it is. Test hooks: RTPRESS_TEST_OPEN_ANSWER
// (open | decline | silent) and RTPRESS_TEST_OPEN_LOG (a file the question is written to), only in an app run from the source.
let receiving = false;
// What the window is told about a book that was taken in. A book sent while the page is still loading (the program was started with
// it) waits here until the page says it is listening, so it is never told to nobody.
let listening = false;
let unsaid = null;
function tellWindow(payload) {
  if (listening) send('press:book-sent', payload);
  else unsaid = payload;
}

function showWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

async function showBox(box) {
  showWindow();
  const { response } = await (mainWindow ? dialog.showMessageBox(mainWindow, box) : dialog.showMessageBox(box));
  return response;
}

// A question about a book another app sent. The person answers in the box; where they let Claude use Press, Claude can answer
// for them (claude/tools.js, answer_question), which closes the box.
let question = null;
let keepOthers = false; // Claude opened a sent book: it takes a project of its own, and no other book's place
let lastSent = null; // how the last sent book ended, for Claude: { opened, title } or { error }
function askPerson(box, about) {
  showWindow();
  const closing = new AbortController();
  return new Promise((resolve) => {
    let done = false;
    const finish = (yes) => {
      if (done) return;
      done = true;
      question = null;
      resolve(yes);
    };
    question = { ...about, answer: (yes) => { finish(yes); closing.abort(); } };
    const options = { ...box, signal: closing.signal };
    (mainWindow ? dialog.showMessageBox(mainWindow, options) : dialog.showMessageBox(options)).then(({ response }) => finish(response === 0), () => finish(false));
  });
}

async function askToOpen({ title, from }) {
  const box = {
    type: 'question',
    message: title ? words(`Open “${title}” in RT Press?`) : words('Open this book in RT Press?'),
    detail: `${from ? words(`${from.name} sent this book.`) + ' ' : ''}${words('RT Press keeps the book in its own encrypted project, then deletes the .rtbook file, which holds the book unencrypted. If you choose Not now, the file stays where it is.')}`,
    buttons: [words('Open'), words('Not now')],
    defaultId: from ? 1 : 0,
    cancelId: 1,
    noLink: true,
  };
  const answer = testing() ? process.env.RTPRESS_TEST_OPEN_ANSWER : '';
  if (testing() && process.env.RTPRESS_TEST_OPEN_LOG) fs.appendFileSync(process.env.RTPRESS_TEST_OPEN_LOG, `${JSON.stringify({ message: box.message, detail: box.detail, buttons: box.buttons, defaultId: box.defaultId })}\n`);
  if (answer === 'open') return true;
  if (answer === 'decline') return false;
  if (answer === 'silent') return new Promise(() => {});
  return askPerson(box, { kind: 'open', title: title ?? '', from: from?.name ?? '' });
}

const REPLACING = {
  corrections: ['Replace your corrections?', 'You have corrected this book here. Bringing it in again takes the words as the file has them. The pages you added stay.'],
  another: ['Replace this book?', 'This is a different book. It takes the place of the book that is open: that book’s pages, pictures, cover and choices in RT Press will be gone. Your files are not changed.'],
};
async function askToReplace(kind) {
  const [message, detail] = REPLACING[kind];
  if (testing() && process.env.RTPRESS_TEST_REPLACE_ANSWER) return process.env.RTPRESS_TEST_REPLACE_ANSWER === 'replace';
  return askPerson({ type: 'warning', message: words(message), detail: words(detail), buttons: [words('Replace'), words('Cancel')], defaultId: 1, cancelId: 1, noLink: true }, { kind: `replace ${kind === 'another' ? 'another book' : 'corrections'}`, title: session.details.title ?? '', from: '' });
}

// Resolves true when the book was opened, false when the person said Not now (or the other app gave up waiting), and throws a SentError
// that says why not otherwise. `sent.late` is set by App Link when it has told the other app it timed out.
async function receiveSentBook(given, from = null, sent = { late: false }) {
  if (!session) throw new SentError('failed', 'RT Press isn’t ready to open a book.');
  if (receiving) throw new SentError('busy', 'RT Press is already asking about a book.');
  receiving = true;
  try {
    const { file } = checkSentFile(given);
    if (ownBook) throw new SentError('busy', 'Finish the tutorial first, then send the book again.');
    if (session.building) throw new SentError('busy', 'Wait for the build to finish.');
    const got = session.readFile(file);
    if (got.error) throw new SentError('failed', got.error);
    const title = cleanTitle(got.read.details.title || got.read.book.title);
    lastSent = { opened: false, title };
    if (!(await askToOpen({ title, from })) || sent.late) return false;
    let result = await takeIn(got.read.book, () => session.takeRead(file, got.read));
    if (result.confirm) {
      if (!(await askToReplace(result.confirm)) || sent.late) return false;
      result = await takeIn(got.read.book, () => session.takeRead(file, got.read, { confirmed: true }));
    }
    if (result.error) throw new SentError(result.error.startsWith('Wait') ? 'busy' : 'failed', result.error);
    const { refreshed, removed, removeError, ...state } = result;
    tellWindow({ state, refreshed, removed, removeError });
    lastSent = { opened: true, title };
    return true;
  } catch (error) {
    lastSent = { opened: false, error: error.message };
    throw error;
  } finally {
    receiving = false;
    keepOthers = false;
  }
}

// The book file that is waiting for its password. Once the password is right, its decrypted bytes wait here too, in memory only,
// while the person is asked whether to replace the book that is open.
let lockedBook = null;
const isLockedFile = (file) => {
  try {
    return Boolean(checkSentFile(file, { allowLocked: true }).locked);
  } catch {
    return false;
  }
};

async function openLocked(password, confirmed) {
  if (!lockedBook) return { cancelled: true };
  if (ownBook) return { error: 'Finish the tutorial first, then open the book again.' };
  if (!lockedBook.bytes) {
    try {
      lockedBook.bytes = await bookFile.open(String(password ?? ''), fs.readFileSync(lockedBook.file));
    } catch (error) {
      if (error instanceof bookFile.BookFileError) return { wrong: `${error.message}.` };
      return { error: 'That book file couldn’t be read.' };
    }
  }
  if (!lockedBook) return { cancelled: true };
  const got = session.readFile(lockedBook.file, { bytes: lockedBook.bytes });
  if (got.error) {
    forgetLocked();
    return { error: got.error, state: session.state() };
  }
  const { file } = lockedBook;
  const result = await takeIn(got.read.book, () => session.takeRead(file, got.read, { confirmed: confirmed === true }));
  if (result.confirm) return { confirm: result.confirm };
  forgetLocked();
  if (result.error) return { error: result.error, state: session.state() };
  const { refreshed, removed, removeError, ...state } = result;
  return { state, refreshed };
}

function forgetLocked() {
  lockedBook?.bytes?.fill(0);
  lockedBook = null;
}

// A book that did not come over App Link has nobody to be told, so the person is. Not now is not an error.
async function receiveFromOutside(given) {
  try {
    if (isLockedFile(given)) {
      forgetLocked();
      lockedBook = { file: checkSentFile(given, { allowLocked: true }).file, bytes: null };
      showWindow();
      tellWindow({ locked: path.basename(lockedBook.file) });
      return;
    }
    await receiveSentBook(given);
  } catch (error) {
    if (!(error instanceof SentError)) {
      await showBox({ type: 'error', message: words('RT Press couldn’t open that book.'), buttons: [words('OK')], noLink: true });
      return;
    }
    await showBox({ type: 'error', message: words('RT Press couldn’t open that book.'), detail: words(error.message), buttons: [words('OK')], noLink: true });
  }
}

// What a linked app is told: one short line, never any of the book.
function describeForLink() {
  if (!session) return { state: 'idle' };
  if (session.building) return { state: 'busy', line: 'Building the interior' };
  return !atStart && session.hasBook ? { state: 'open', line: 'A book is open' } : { state: 'idle' };
}

// Looks for newer versions in the installed app only, and by itself only while the setting says so.
// Holds every close and quit until the window has saved; made once the app is ready.
let guard = null;
const updater = new Updater((status) => {
  send('press:update', status);
  rebuildMenu();
}, { autoCheck: () => appSettings?.values.autoUpdate !== false, channel: () => appSettings?.values.channel });

// The author's book lives in the app's own folder, in an encrypted project; the fonts and the typesetter come with the app.
function openBook(folder, workDir, themes = new ThemeShelf(app.getPath('userData'))) {
  // A test may add a folder of made-up fonts to the computer's own, in an app run from the source only.
  const extra = !app.isPackaged && process.env.RTPRESS_EXTRA_FONT_FOLDER;
  return new Session({ store: openStore(folder), workDir, fontFolder: bundledFolder({ resourcesPath: resourcesPath() }), computerFontFolders: extra ? [...fontFolders(), extra] : null, resourcesPath: resourcesPath(), themes, prefs: () => appSettings?.values ?? {} });
}

function startSession() {
  try {
    const userData = app.getPath('userData');
    library = new Library(path.join(userData, 'projects'));
    current = library.last();
    session = openBook(library.dir(current), path.join(userData, 'work'));
    // Press opens on the start screen. A test of something else asks for the book straight away.
    // A book with typing left over from a sign-out opens straight away, so that it is saved.
    atStart = process.env.RTPRESS_TEST_START !== 'workspace' && !session.typedCopy();
    listRecents();
  } catch (error) {
    sessionError = error;
  }
}

// The books kept here that have chapters. The start screen and File, Open Recent list the ones not taken off the list; the Files page
// in Preferences (`everyBook`) lists all of them, so a book taken off the list can always still be found.
function listRecents(everyBook = false) {
  const times = library.times();
  const hidden = library.hiddenTimes();
  const ids = new Set([...library.ids(), current]);
  const all = [...ids].sort((a, b) => (times[b] ?? 0) - (times[a] ?? 0)).flatMap((id) => {
    const held = id === current ? { book: session.book, details: session.details } : library.read(id);
    if (!held?.book?.sections?.some(isText)) return [];
    return [{ id, title: String(held.details?.title || held.book.title || ''), author: String(held.details?.author ?? ''), listed: library.isRecent(id, times, hidden) }];
  });
  const shown = all.filter((book) => book.listed).map(({ listed, ...book }) => book);
  recents = shown;
  return everyBook ? all.map(({ listed, ...book }) => book) : shown;
}

// Puts another book's project in the window's hands. Everything in Press is saved as it is made, so the one being left loses
// nothing. A project that was made and never given anything is taken away again.
// A copy of the open book, in Preferences under Backups. `always` is for when the person asks; otherwise one is made only when
// Preferences says so and the book has changed since the last, and a copy that can't be made doesn't stop what was going on.
function backUp({ always = false } = {}) {
  if (ownBook || !session?.book) {
    if (always) throw new Error(ownBook ? 'Finish the tutorial first.' : 'There is no book to back up yet.');
    return;
  }
  try {
    const backups = backupShelf();
    if (!always && (!appSettings.values.autoBackup || !backups.stale(current, library.dir(current)))) return;
    session.store.checkpoint();
    backups.make(current, library.dir(current));
  } catch (error) {
    if (always) throw new Error(`The backup copy could not be made: ${error.message}`);
  }
}
const backupShelf = () => new Backups(path.join(app.getPath('userData'), 'backups'));

async function switchTo(id) {
  if (session.building) throw new Error('Wait for the build to finish.');
  if (ownBook) throw new Error('Finish the tutorial first.');
  if (id !== current) {
    backUp();
    const next = openBook(library.dir(id), path.join(app.getPath('userData'), 'work'));
    const [left, empty] = [current, !session.book && !session.details.title];
    await session.leave();
    session.close();
    session = next;
    current = id;
    if (empty) library.discard(left);
  }
  library.opened(current);
}

// Where a book that was just read belongs: with the same book where Press already has it, in the open project where that is
// empty, and otherwise in a project of its own. With a book open in the window, another book is offered that book's place, as before.
async function goToProjectFor(book) {
  const same = [current, ...library.ids().filter((id) => id !== current)].find((id) => {
    const held = id === current ? session.book : library.read(id)?.book;
    return held?.sections?.some(isText) && sameBook(held, book);
  });
  if (same) return switchTo(same);
  if ((atStart || keepOthers) && session.book) return switchTo(library.fresh());
  return switchTo(current);
}

// Takes a book that was read into the project it belongs in. The start screen stays until the book is really in.
async function takeIn(book, take) {
  const before = current;
  await goToProjectFor(book);
  const result = take();
  if (result.error || result.confirm) {
    // Nothing was taken in, or a question comes first: the project that was open stays the open one, so that "no" changes nothing.
    if (current !== before) await switchTo(before);
    return result;
  }
  atStart = false;
  listRecents();
  return result;
}

// The practice book is a project of its own, made fresh and thrown away, so the tutorial can't touch the person's book.
const practiceFolder = () => path.join(app.getPath('userData'), 'practice');
const clearPractice = () => fs.rmSync(practiceFolder(), { recursive: true, force: true, maxRetries: 5 });

function startPractice() {
  if (ownBook) return session.state();
  if (session.building) throw new Error('Wait for the build to finish.');
  clearPractice();
  // The practice book's themes are kept in memory, so the tutorial can't change the person's own.
  const sample = openBook(path.join(practiceFolder(), 'project'), path.join(practiceFolder(), 'work'), new ThemeShelf());
  sample.loadBook(practice.practiceBook(), practice.DETAILS);
  ownBook = session;
  session = sample;
  startBeforePractice = atStart;
  atStart = false;
  return session.state();
}

async function leavePractice() {
  if (!ownBook) return session.state();
  if (session.building) throw new Error('Wait for the build to finish.');
  // A preview of the practice book may still be writing into its folder.
  await session.leave();
  if (!ownBook) return session.state(); // left already, while this waited
  session.close();
  session = ownBook;
  ownBook = null;
  atStart = startBeforePractice;
  clearPractice();
  return session.state();
}

// What the menus need to know about the book: whether there is one, and whether there is a file to save.
const menuState = () => ({ atStart, recents, canCorrect: Boolean(session?.book?.sections?.some((s) => s.type === 'chapter') && (session.book.source?.type !== 'story-tracker' || session.book.source.returnable)), canSendBack: Boolean(!atStart && session?.book?.source?.returnable), outForEditing: Boolean(session?.outForEditing), hasBook: Boolean(!atStart && session?.hasBook), building: Boolean(session?.building), canSave: Boolean(!atStart && session?.canSave), update: updater.status });

function rebuildMenu() {
  if (!app.isReady()) return;
  commands = buildMenu({
    translate: (template) => translateMenu(template, createTranslator(language())),
    send: (id) => send('press:command', id),
    actions: { installUpdate: () => updater.installNow(), changeAppearance, openLink: (url) => shell.openExternal(url) },
    state: { ...menuState(), appearance: appearance() },
    version: app.getVersion(),
  });
}

// Only the app's own page may ask anything.
const fromApp = (event) => Boolean(event.senderFrame?.url?.startsWith('file:'));

// One handler for each question the window can ask. A failure is an answer, not a crash.
function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    try {
      if (!fromApp(event)) throw new Error('That request did not come from RT Press.');
      return { ok: true, value: await fn(...args) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });
}

function makeClaude() {
  const test = (name) => (app.isPackaged ? '' : process.env[name] ?? '');
  const home = app.getPath('home');
  return new Claude({
    dir: app.getPath('userData'),
    app: claudeApp,
    // What Claude changed shows in the window at once, and in the menus.
    send: (channel, data) => {
      if (data.changed) rebuildMenu();
      send(channel, data);
    },
    exe: process.execPath,
    bridge: path.join(app.getAppPath(), 'src', 'main', 'claude', 'bridge.js'),
    installable: () => installable({
      packaged: app.isPackaged,
      fromSource: test('RTPRESS_CLAUDE_FROM_SOURCE') === '1',
      portable: Boolean(process.env.PORTABLE_EXECUTABLE_DIR),
      appImage: process.env.APPIMAGE,
      execPath: process.execPath,
      platform: process.platform,
    }),
    desktopFiles: () => desktopFiles({ home, override: test('RTPRESS_CLAUDE_DESKTOP_CONFIG') }),
    findCode: () => findClaudeCode({ home, override: test('RTPRESS_CLAUDE_BIN') }),
    spawn,
  });
}

function registerClaude() {
  handle('press:claude-state', () => claude.state());
  handle('press:claude-status', () => claude.status());
  handle('press:claude-on', (on) => claude.setOn(on === true));
  handle('press:claude-add', (target) => claude.add(target));
  handle('press:claude-remove', () => claude.remove());
  handle('press:claude-level', (level) => claude.setLevel(level));
  handle('press:claude-all', (level) => claude.setAll(level));
  handle('press:claude-list', () => claude.list());
  handleBook('press:claude-answer', (what, id) => {
    if (!['accept', 'reject', 'putBack'].includes(what)) throw new Error('That isn’t an answer.');
    return claude.answer(what, id);
  });
}

// A question about the book needs the book's storage, and may change what the menus can do.
function handleBook(channel, fn) {
  handle(channel, async (...args) => {
    if (!session) throw new Error(`RT Press could not open its storage: ${sessionError?.message ?? 'unknown error'}`);
    try {
      return await fn(...args);
    } finally {
      rebuildMenu();
    }
  });
}

// A test sets these so no real dialog opens; they are not a setting a person has.
const pickFolder = async () => {
  if (process.env.RTPRESS_TEST_PICK_FOLDER) return process.env.RTPRESS_TEST_PICK_FOLDER;
  // Windows and Linux have no chooser that takes a folder or a file, so which one is asked first.
  const { response } = await dialog.showMessageBox(mainWindow, {
    type: 'question',
    message: words('Import a folder of chapters, or one manuscript file?'),
    buttons: [words('A folder of chapters'), words('One manuscript file'), words('Cancel')],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
  });
  if (response === 1) return pickFile();
  if (response !== 0) return null;
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, { title: words('Choose the folder of chapters'), properties: ['openDirectory'] });
  return canceled ? null : filePaths[0];
};
const pickThemeFile = async () => {
  // A test names, in this file, the theme file to be chosen next.
  if (process.env.RTPRESS_TEST_PICK_THEME) return fs.readFileSync(process.env.RTPRESS_TEST_PICK_THEME, 'utf8').trim() || null;
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, { title: words('Choose a theme file'), properties: ['openFile'], filters: [{ name: words('Theme file'), extensions: ['json'] }] });
  return canceled ? null : filePaths[0];
};
const pickFile = async () => {
  // A test names, in this file, the book file to be chosen next.
  if (process.env.RTPRESS_TEST_PICK_FILE) return fs.readFileSync(process.env.RTPRESS_TEST_PICK_FILE, 'utf8').trim() || null;
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: words('Open a book file'),
    properties: ['openFile'],
    filters: [{ name: words('Books'), extensions: ['rtbook', 'docx', 'md', 'markdown', 'epub'] }],
  });
  return canceled ? null : filePaths[0];
};

const pickDrawing = async () => {
  // A test names, in this file, the drawing to be chosen next.
  if (process.env.RTPRESS_TEST_PICK_DRAWING) return fs.readFileSync(process.env.RTPRESS_TEST_PICK_DRAWING, 'utf8').trim() || null;
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: words('Choose a drawing'),
    properties: ['openFile'],
    filters: [{ name: words('SVG drawings'), extensions: ['svg'] }, { name: words('All files'), extensions: ['*'] }],
  });
  return canceled ? null : filePaths[0];
};

// A book that is brought in. When Press asks first, what was chosen waits here for the answer: the window never names a file.
let waiting = null;
async function bringIn(kind, confirmed, chapterLevel = null) {
  const chosen = (confirmed || chapterLevel) && waiting?.kind === kind ? waiting.chosen : await (kind === 'folder' ? pickFolder() : pickFile());
  waiting = null;
  if (!chosen) return { cancelled: true, state: session.state() };
  // Import Chapters may have been given one manuscript file: it is read as a book file, and titled from it.
  const asked = kind;
  if (kind === 'folder' && fs.statSync(chosen, { throwIfNoEntry: false })?.isFile()) kind = 'file';
  if (kind === 'file' && isLockedFile(chosen)) {
    forgetLocked();
    lockedBook = { file: checkSentFile(chosen, { allowLocked: true }).file, bytes: null };
    return { locked: path.basename(chosen) };
  }
  const got = kind === 'folder' ? session.readFolder(chosen, { chapterLevel }) : session.readFile(chosen, { chapterLevel });
  if (got.error) return { error: got.error, state: session.state() };
  // Where it isn't clear which headings are the chapters, the person says before anything is taken in or any project changes.
  const result = got.read.levels
    ? { confirm: 'headings', levels: got.read.levels }
    : await takeIn(got.read.book, () => (kind === 'folder' ? session.takeBook({ ...got.read, confirmed }) : session.takeRead(chosen, got.read, { confirmed })));
  if (result.confirm) waiting = { kind: asked, chosen };
  if (result.error) return { error: result.error, state: session.state() };
  if (result.confirm) return { confirm: result.confirm, ...(result.levels ? { levels: result.levels } : {}) };
  const { refreshed, removed, removeError, ...state } = result;
  return { state, refreshed, removed, removeError };
}
const pickSave = async (suggested) => {
  if (process.env.RTPRESS_TEST_SAVE_PATH) return process.env.RTPRESS_TEST_SAVE_PATH;
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, { title: words('Save the interior'), defaultPath: suggested, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  return canceled ? null : filePath;
};

const pickCoverArt = async (title = 'Choose a picture') => {
  // A test names, in this file, the picture to be chosen next.
  if (process.env.RTPRESS_TEST_PICK_COVER_ART) return fs.readFileSync(process.env.RTPRESS_TEST_PICK_COVER_ART, 'utf8').trim() || null;
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: words(title),
    properties: ['openFile'],
    filters: [{ name: words('Pictures'), extensions: ['png', 'jpg', 'jpeg'] }, { name: words('All files'), extensions: ['*'] }],
  });
  return canceled ? null : filePaths[0];
};
const pickSaveCover = async (suggested, title, extensions) => {
  if (process.env.RTPRESS_TEST_SAVE_PATH) return process.env.RTPRESS_TEST_SAVE_PATH;
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, { title: words(title), defaultPath: suggested, filters: extensions.map((e) => ({ name: e.toUpperCase(), extensions: [e] })) });
  return canceled ? null : filePath;
};
const bookFileName = () => {
  const clean = (text) => String(text ?? '').replace(/[^\p{L}\p{N} _-]+/gu, '').trim();
  const { title, author } = session.state().details;
  const [name, by] = [clean(title) || 'book', clean(author)];
  const naming = appSettings.values.exporting.naming;
  if (!by || naming === 'title') return name;
  return naming === 'author-title' ? `${by} - ${name}` : `${name} - ${by}`;
};
// The name a Save window offers. With Preferences as they come, it is one no earlier file has, so an earlier PDF is still there to compare with.
const saveAs = (name) => {
  const file = path.join(saveFolder(), name);
  return appSettings.values.exporting.versions ? freeName(file) : file;
};
// Where a Save window opens: the folder chosen in Preferences while it is still there, otherwise Documents.
const saveFolder = () => {
  const chosen = appSettings.values.exporting.folder;
  try {
    if (chosen && fs.statSync(chosen).isDirectory()) return chosen;
  } catch {
    // It has gone.
  }
  return app.getPath('documents');
};

// The audiobook's square cover, as a JPEG where the name asks for one: the typesetter draws PNG, and shops mostly ask for JPEG.
async function saveAudioCover(file) {
  if (!/\.jpe?g$/i.test(file)) return session.exportAudioCoverTo(file);
  const drawn = path.join(app.getPath('temp'), `rtpress-audio-${process.pid}.png`);
  const made = await session.exportAudioCoverTo(drawn);
  if (made.error) return made;
  try {
    fs.writeFileSync(file, nativeImage.createFromPath(drawn).toJPEG(92));
  } catch (error) {
    return { error: error.message };
  } finally {
    fs.rmSync(drawn, { force: true });
  }
  return { ...made, file };
}
// The narration's folder of files: a folder of its own, and never over one that is there.
function narrationFolder(into, name) {
  let folder = path.join(into, name);
  for (let i = 2; fs.existsSync(folder); i += 1) folder = path.join(into, `${name} ${i}`);
  return folder;
}

async function sendBack(note) {
  const words = String(note ?? '');
  const file = path.join(app.getPath('userData'), 'send-back', 'book.rtbook');
  const made = session.writeReturn(file, words);
  if (made.error) return made;
  try {
    const { changed, ...book } = made;
    const answer = await linking.sendBook({ ...book, note: words.slice(0, 2000), path: file });
    return answer.ok ? { state: session.markSentBack(words), changed } : answer;
  } finally {
    // The file holds the book's words unlocked, so it is not left lying.
    fs.rmSync(file, { force: true });
  }
}

async function sendDesk() {
  const made = session.finished();
  if (made.error) return made;
  const answer = await linking.sendFinished(made);
  return answer.ok ? { sent: true } : answer;
}

// A page kept for new books takes the place of the one of its kind that was kept before.
function keepPage(id) {
  const page = session.pageForNewBooks(String(id));
  if (page.error) return page;
  const others = appSettings.values.backPages.filter((kept) => kept.kind !== page.kind || (page.kind === 'other' && kept.title !== page.title));
  if (others.length >= 12) return { error: 'There are twelve pages for new books already. Remove one in Preferences, then New books.' };
  appSettings.save({ backPages: [...others, page] });
  return { ok: true };
}

async function restoreBackup(id, stamp) {
  if (session.building) return { error: 'Wait for the build to finish.' };
  if (ownBook) return { error: 'Finish the tutorial first.' };
  const fresh = library.fresh();
  backupShelf().restoreTo(String(id), String(stamp), library.dir(fresh));
  await switchTo(fresh);
  atStart = false;
  listRecents();
  return { state: session.state() };
}

// Claude saves where the person's own Save windows open, under the name they would be offered or one asked for, and never over a
// file that is there.
async function claudeExport(kind, asked) {
  const clean = String(asked ?? '').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 100);
  const name = clean || bookFileName();
  const free = (ending) => freeName(path.join(saveFolder(), `${name}${ending}`));
  if (kind === 'interior_pdf') return session.exportTo(free(clean ? '.pdf' : ' - interior.pdf'));
  if (kind === 'cover_pdf') return session.exportCoverTo(free(clean ? '.pdf' : ' - cover.pdf'));
  if (kind === 'cover_template') return session.exportTemplateTo(free(clean ? '.pdf' : ' - cover template.pdf'));
  if (kind === 'ebook') return session.exportEbookTo(free('.epub'), { withCover: appSettings.values.exporting.ebookCover });
  if (kind === 'audiobook_cover') return saveAudioCover(free(clean ? '.jpg' : ' - audiobook cover.jpg'));
  if (kind === 'narration') return session.exportNarrationTo(narrationFolder(saveFolder(), `${name}${FORMATS.narration.suffix}`));
  if (kind === 'editions') return session.saveEditions(saveFolder(), { name, free: freeName });
  return session.exportTextTo(free(`${FORMATS[kind].suffix}.${FORMATS[kind].extension}`), kind);
}

// What Claude may do with the app itself. claude/tools.js has checked how far it was let in before any of these is called.
const claudeApp = {
  // The person's own book while it is on the screen: never the start screen's, and never the tutorial's.
  session: () => (session && !atStart && !ownBook && session.hasBook ? session : null),
  // The books Claude may be told of: not one from a locked file, and not one the writer shut it out of.
  books() {
    return listRecents(true).filter(({ id }) => claude.access.levelOf(...bookKey(id)) !== 'off').map(({ id, title, author }) => ({ id, title, author }));
  },
  summary() {
    const open = claudeApp.session();
    const { newBooks, importing, exporting, proofing, autoBackup } = appSettings.values;
    const shared = open && claude.access.level(open) !== 'off';
    return {
      app: 'RT Press', version: app.getVersion(),
      open_book: shared ? { title: open.details.title || open.book.title, you_may: claude.access.level(open) } : null,
      books: claudeApp.books(),
      you_may_elsewhere: claude.access.all,
      question_waiting: question ? { kind: question.kind, title: question.title, from: question.from, answer_with: 'answer_question' } : null,
      last_sent_book: lastSent,
      preferences: { newBooks, importing, exporting: { naming: exporting.naming, versions: exporting.versions, ebookCover: exporting.ebookCover }, proofing, autoBackup },
    };
  },
  async answer(yes) {
    if (!question) return { nothing_to_answer: true, last_sent_book: lastSent };
    const asked = question.kind;
    if (asked === 'open') keepOthers = true;
    // Corrections made here would be taken over by the sent words: a backup copy holds them first.
    else if (yes) backUp({ always: true });
    question.answer(yes);
    // Until the book is in, or another question comes up.
    for (let i = 0; i < 600 && receiving && !question; i += 1) await new Promise((resolve) => setTimeout(resolve, 100));
    return { answered: asked, yes, question_waiting: question ? { kind: question.kind, title: question.title } : null, book: lastSent };
  },
  async openBook(id) {
    if (!claudeApp.books().some((book) => book.id === id)) return Promise.reject(new Error('That book isn’t one Claude can open. get_app lists them.'));
    if (session.building) throw new Error('Wait for the build to finish.');
    if (ownBook) throw new Error('The writer is in the tutorial.');
    await switchTo(id);
    atStart = false;
    listRecents();
    return { opened: true, title: session.details.title || session.book.title };
  },
  closeBook() {
    if (session.building) throw new Error('Wait for the build to finish.');
    if (ownBook) throw new Error('The writer is in the tutorial.');
    backUp();
    atStart = true;
    listRecents();
    return { closed: true };
  },
  backUp: () => backUp({ always: true }),
  backups: () => backupShelf().list().filter(({ id }) => claude.access.levelOf(...bookKey(id)) !== 'off'),
  async restore(id, stamp) {
    if (!claudeApp.backups().some((copy) => copy.id === id && String(copy.stamp) === stamp)) throw new Error('There is no such copy. list_backups gives them.');
    const answer = await restoreBackup(id, stamp);
    if (answer.error) throw new Error(answer.error);
    return { opened: true, title: session.details.title || session.book?.title };
  },
  setPreferences(changes) {
    const { newBooks, importing, exporting, proofing, autoBackup } = changes;
    // Where files are saved is the person's to choose.
    const { folder, ...naming } = exporting ?? {};
    appSettings.save({ newBooks, importing, exporting: exporting ? naming : undefined, proofing, autoBackup });
    return claudeApp.summary().preferences;
  },
  keepPage,
  exportAs: claudeExport,
  sendDesk,
  sendBack,
  // Whether the page editor is open, whose words would be saved over what Claude changed.
  editing: async () => Boolean(await mainWindow?.webContents.executeJavaScript('Boolean(document.querySelector("dialog.editor[open]"))')),
};
// A kept book's id as the access list knows it (the book's own), and whether it came from a locked file.
function bookKey(project) {
  if (project === current) return [session.book?.id, Boolean(session.store.get('sealed'))];
  const held = library.read(project);
  return [held?.book?.id, Boolean(held?.sealed)];
}

function registerBook() {
  handleBook('press:state', () => session.state());
  handleBook('press:files-info', () => ({ books: listRecents(true), backups: backupShelf().list() }));
  handleBook('press:backup-now', () => {
    backUp({ always: true });
    return { backups: backupShelf().list() };
  });
  // A copy is opened as a book of its own, so restoring one changes no book that is here.
  handleBook('press:backup-restore', restoreBackup);
  handleBook('press:find', (query, options) => session.find(query, options ?? {}));
  handleBook('press:replace', (query, replacement, options) => {
    // What the book said before is kept as a backup copy first: a replacement through a whole book has no Undo.
    backUp({ always: true });
    return session.replaceAll(query, replacement, options ?? {});
  });
  handleBook('press:start-info', () => ({ atStart, recents: atStart ? listRecents() : recents }));
  handleBook('press:close-book', () => {
    if (session.building) return { error: 'Wait for the build to finish.' };
    if (ownBook) return { error: 'Finish the tutorial first.' };
    backUp();
    atStart = true;
    return { atStart, recents: listRecents() };
  });
  // Takes books off the list of recent ones, all of them or one. The projects, layouts and backups are not touched.
  handleBook('press:clear-recent', (id) => {
    try {
      library.hide(id ? [String(id)] : undefined);
    } catch {
      return { error: 'The list could not be changed.' };
    }
    listRecents();
    rebuildMenu();
    return { atStart, recents };
  });
  handleBook('press:open-recent', async (id) => {
    if (!library.ids().includes(String(id))) return { error: 'That book isn’t in the list.' };
    if (session.building) return { error: 'Wait for the build to finish.' };
    if (ownBook) return { error: 'Finish the tutorial first.' };
    await switchTo(String(id));
    atStart = false;
    listRecents();
    return { state: session.state() };
  });
  handleBook('press:new-book', async (kind) => {
    if (session.building) return { error: 'Wait for the build to finish.' };
    if (ownBook) return { error: 'Finish the tutorial first.' };
    await switchTo(session.book ? library.fresh() : current);
    if (kind === 'picture') session.startPictureBook();
    atStart = false;
    listRecents();
    return { state: session.state() };
  });
  handle('press:story-tracker-here', () => ({ installed: readInstalled(linking.sharedFolder()).some((entry) => entry.id === 'rt-story-tracker') }));
  handleBook('press:import', (confirmed) => bringIn('folder', confirmed === true));
  handleBook('press:open-file', (confirmed, level) => bringIn('file', confirmed === true, Number.isInteger(level) && level > 0 && level < 10 ? level : null));
  handleBook('press:open-locked', (password, confirmed) => openLocked(password, confirmed));
  handle('press:forget-locked', () => forgetLocked());
  handleBook('press:send-back', sendBack);
  handleBook('press:send-back-clear', () => ({ state: session.clearSentBack() }));
  handleBook('press:send-desk', sendDesk);
  handleBook('press:details', (details) => session.setDetails(details ?? {}));
  handleBook('press:settings', (settings) => session.setSettings(settings ?? {}));
  handle('press:fonts', () => session?.fontChoices() ?? { bundled: [], computer: [] });
  handleBook('press:keep', (sentence, keep) => session.setKept(sentence, keep));
  handleBook('press:page-add', (kind) => session.addPage(String(kind)));
  handleBook('press:page-add-art', async () => {
    const file = await pickCoverArt('Choose a picture for the page');
    return file ? session.addArtPage(file) : { cancelled: true };
  });
  handleBook('press:page-art-replace', async (id) => {
    const file = await pickCoverArt('Choose a picture for the page');
    return file ? session.replaceArtPicture(String(id), file) : { cancelled: true };
  });
  handleBook('press:page-read', (id) => session.readPage(String(id)));
  // Not handleBook: these come as words are typed, and change nothing the menus show. The tutorial's book keeps nothing.
  handle('press:typed-keep', (typed) => { if (!ownBook && session?.book) session.keepTyped(typed); });
  handle('press:typed-copy', () => (ownBook ? null : session?.typedCopy() ?? null));
  handleBook('press:page-edit', (id, changes) => session.editPage(String(id), changes));
  handleBook('press:page-move', (id, by) => session.movePage(String(id), Number(by)));
  handleBook('press:page-remove', (id) => session.removePage(String(id)));
  handleBook('press:page-keep', keepPage);
  handleBook('press:leave-out-empty', () => session.leaveOutEmpty());
  handleBook('press:drawing', async (slot) => {
    const file = await pickDrawing();
    return file ? session.chooseArt(String(slot), file) : { cancelled: true };
  });
  handleBook('press:theme-apply', (id) => session.applyBookTheme(String(id)));
  handleBook('press:theme-save', (name) => session.saveBookTheme(String(name)));
  handleBook('press:theme-delete', (id) => session.deleteBookTheme(String(id)));
  handleBook('press:build', () => {
    const building = session.build((text) => send('press:step', text));
    rebuildMenu(); // Build is off while one is running
    return building;
  });
  handle('press:preview', () => session?.preview() ?? { ok: false, reason: 'busy' });
  handle('press:page', (number) => session?.page(number) ?? null);
  handle('press:sent-listening', () => {
    listening = true;
    const waiting = unsaid;
    unsaid = null;
    return waiting;
  });
  handle('press:in-practice', () => Boolean(ownBook));
  handleBook('press:practice-start', () => startPractice());
  handleBook('press:practice-leave', () => leavePractice());
  handleBook('press:cover-set', (changes) => session.setCover(changes ?? {}));
  handleBook('press:cover-art', async (slot) => {
    const file = await pickCoverArt();
    if (!file) return { cancelled: true };
    return session.setCoverArt(slot, file);
  });
  handleBook('press:cover-art-remove', (slot) => session.removeCoverArt(slot));
  handleBook('press:cover-build', () => session.buildCover());
  handleBook('press:cover-picture', () => session.coverPicture());
  handleBook('press:cover-export', async () => {
    const file = await pickSaveCover(saveAs(`${bookFileName()} - cover.pdf`), 'Save the cover', ['pdf']);
    if (!file) return { cancelled: true };
    return session.exportCoverTo(file);
  });
  handleBook('press:cover-template', async () => {
    const file = await pickSaveCover(saveAs(`${bookFileName()} - cover template.pdf`), 'Save the cover template', ['pdf', 'png']);
    if (!file) return { cancelled: true };
    return session.exportTemplateTo(file);
  });
  handleBook('press:export-ebook', async () => {
    const file = await pickSaveCover(saveAs(`${bookFileName()}.epub`), 'Save the ebook', ['epub']);
    if (!file) return { cancelled: true };
    return session.exportEbookTo(file, { withCover: appSettings.values.exporting.ebookCover });
  });
  handleBook('press:export-text', async (format) => {
    const kind = Object.hasOwn(FORMATS, format) ? FORMATS[format] : null;
    if (!kind) return { error: 'Press does not write that kind of file.' };
    if (kind.folder) {
      // A test names the folder to save into.
      let into = process.env.RTPRESS_TEST_SAVE_FOLDER;
      if (!into) {
        const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, { title: words('Choose a folder for the narration files'), defaultPath: saveFolder(), properties: ['openDirectory', 'createDirectory'] });
        into = canceled ? null : filePaths[0];
      }
      if (!into) return { cancelled: true };
      return session.exportNarrationTo(narrationFolder(into, `${bookFileName()}${kind.suffix}`));
    }
    const file = await pickSaveCover(saveAs(`${bookFileName()}${kind.suffix}.${kind.extension}`), 'Save the book', [kind.extension]);
    if (!file) return { cancelled: true };
    return session.exportTextTo(file, format);
  });
  handleBook('press:audio-cover', async () => {
    const file = await pickSaveCover(saveAs(`${bookFileName()} - audiobook cover.jpg`), 'Save the audiobook cover', ['jpg', 'png']);
    if (!file) return { cancelled: true };
    return saveAudioCover(file);
  });
  handle('press:editions', () => (session?.book ? session.editions() : null));
  handleBook('press:editions-set', (changes) => session.setEditions(changes ?? {}));
  handleBook('press:editions-save', async () => {
    // A test names the folder to save into.
    let folder = process.env.RTPRESS_TEST_SAVE_FOLDER;
    if (!folder) {
      const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, { title: words('Choose a folder for the editions'), defaultPath: saveFolder(), properties: ['openDirectory', 'createDirectory'] });
      folder = canceled ? null : filePaths[0];
    }
    if (!folder) return { cancelled: true };
    return session.saveEditions(folder, { name: bookFileName(), free: appSettings.values.exporting.versions ? freeName : undefined });
  });
  handleBook('press:export', async () => {
    const file = await pickSave(saveAs(`${bookFileName()} - interior.pdf`));
    if (!file) return { cancelled: true };
    return session.exportTo(file);
  });
}

// The version the program itself reports, so the window can't say Typst is here when it isn't.
async function typstStatus() {
  try {
    const { version } = await typesetter.version({ resourcesPath: resourcesPath() });
    return { ok: true, version };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

async function aboutDetails() {
  const typst = await typstStatus();
  return {
    version: app.getVersion(),
    portable: isPortable(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    typst: typst.ok ? typst.version : 'missing',
    os: osName(process.platform, os.release(), process.arch),
    year: new Date().getFullYear(),
    bookFolder: path.join(app.getPath('userData'), 'projects', 'main'),
  };
}

function registerFrame() {
  handle('app:status', async () => {
    let storage;
    try {
      storage = storageSelfCheck();
    } catch (error) {
      storage = { ok: false, error: error.message };
    }
    return { name: app.getName(), version: app.getVersion(), platform: process.platform, typst: await typstStatus(), storage, update: updater.status };
  });
  handle('press:help', () => readGuides());
  handle('press:appearance', () => appearance());
  // The fonts a person adds (recon-theme v0.7.0): plain files in one folder of the app's own data, never sent anywhere. The folder side is
  // the theme's own module (an ES module, so it is loaded when first asked for), and it checks every file again; the window is not trusted.
  let fontFolder = null;
  const fonts = async () => {
    if (sharedTheme.state !== 'ready' || !sharedTheme.hasFonts) throw new Error('Added fonts need the theme’s typefaces, which this copy doesn’t carry.');
    fontFolder ??= (await import(pathToFileURL(path.join(THEME_FOLDER, 'fonts-folder.mjs')).href)).createFolderStorage(path.join(app.getPath('userData'), 'fonts'));
    return fontFolder;
  };
  handle('fonts:list', async () => (await fonts()).list());
  handle('fonts:read', async (id) => (await fonts()).read(id));
  handle('fonts:write', async (meta, bytes) => (await fonts()).write({ id: String(meta?.id), family: String(meta?.family), format: String(meta?.format) }, new Uint8Array(bytes)));
  handle('fonts:remove', async (id) => (await fonts()).remove(id));
  handle('press:app-settings', () => settingsForWindow(appSettings.values));
  // The folder is chosen in the system's own window; the page can clear it but never name one.
  handle('press:choose-save-folder', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, { title: words('Choose a folder'), properties: ['openDirectory', 'createDirectory'] });
    if (!canceled && filePaths[0]) appSettings.save({ exporting: { folder: filePaths[0] } });
    return settingsForWindow(appSettings.values);
  });
  handle('press:save-app-settings', (changes) => {
    // App Link's switch is changed only through press:link-set, which starts or stops listening with it.
    const { appLink: _switch, seenVersion: _seen, ...rest } = changes && typeof changes === 'object' ? changes : {};
    if (rest.exporting?.folder) delete rest.exporting.folder; // a folder is named only by the system's window
    const values = settingsForWindow(appSettings.save(rest));
    mainWindow?.webContents.session.setSpellCheckerEnabled(appSettings.values.proofing.spellcheck);
    applySystemColours();
    rebuildMenu(); // the menus are in the chosen language
    return values;
  });
  // Customize Theme. A saved theme is a file in the folder the suite's apps share.
  const savedThemes = () => new SharedThemes(sharedFolder({ home: app.getPath('home'), packaged: app.isPackaged }));
  const useSaved = (themes, id) => {
    const theme = themes.get(String(id));
    if (!theme) throw new Error('That theme is no longer there.');
    changeAppearance({ brand: theme.brand });
    return { id: theme.id, list: themes.list() };
  };
  handle('press:saved-themes', () => savedThemes().list());
  handle('press:saved-theme-save', (name) => {
    const themes = savedThemes();
    const id = themes.save(String(name), appSettings.values.brand);
    return { id, list: themes.list() };
  });
  handle('press:saved-theme-use', (id) => useSaved(savedThemes(), id));
  handle('press:saved-theme-delete', (id) => {
    const themes = savedThemes();
    themes.remove(String(id));
    return { list: themes.list() };
  });
  // Loading a theme file keeps it and puts it on. Null when no file was chosen.
  handle('press:saved-theme-load', async () => {
    const file = await pickThemeFile();
    if (!file) return null;
    const themes = savedThemes();
    return useSaved(themes, themes.load(file));
  });
  // Recon Towers apps (App Link). The switch is the person's, and only these questions change it.
  handle('press:link-status', () => linking.status());
  handle('press:link-set', (on) => linking.setOn(on === true));
  handle('press:link-pair', (id) => linking.pair(String(id)));
  handle('press:link-open', (id) => linking.openApp(String(id)));
  handle('press:link-get', (id) => linking.getApp(String(id)));
  handle('press:link-unlink', (id) => linking.unlink(String(id)));
  handle('press:commands', () => commandList(commands));
  handle('press:run-command', (key) => runCommand(commands, key));
  handle('press:about', aboutDetails);
  // The notes of what changed: after an update, or asked for from Help.
  handle('press:whats-new', (options) => {
    let changelog = '';
    try { changelog = fs.readFileSync(path.join(app.getAppPath(), 'CHANGELOG.md'), 'utf8'); } catch { /* nothing to show */ }
    const { notes, remember } = due({ changelog, current: app.getVersion(), seen: appSettings.values.seenVersion, fresh: appSettings.fresh, onStart: options?.onStart !== false });
    if (remember) appSettings.save({ seenVersion: remember });
    return notes;
  });
  handle('press:copy-details', async () => {
    clipboard.writeText(detailsText(await aboutDetails()));
    return true;
  });
  handle('press:check-updates', () => updater.check());
  handle('press:install-update', () => updater.installNow());
  handle('press:open-releases', () => {
    shell.openExternal(updater.status.url ?? RELEASES_URL);
    return true;
  });
}

function createWindow() {
  // Electron lets the screens be asked about only once the app is ready, so they are reached for here.
  const { screen } = require('electron');
  // The screens' own measure, which already takes their scaling into account. The main one comes first.
  const main = screen.getPrimaryDisplay();
  const areas = [main, ...screen.getAllDisplays().filter((display) => display.id !== main.id)].map((display) => display.workArea);
  const start = startBounds(readWindowState(app.getPath('userData')), areas);
  const window = new BrowserWindow({
    ...start.bounds,
    minWidth: start.minWidth,
    minHeight: start.minHeight,
    show: false,
    title: 'RT Press',
    // Windows and Linux take the window's icon from here; macOS takes the app's own.
    icon: path.join(__dirname, '..', '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: appSettings.values.proofing.spellcheck,
    },
  });
  hardenWindow(window, { openExternal: (url) => shell.openExternal(url) });
  // Closing, quitting and Restart to update wait here until the window has saved everything.
  guard.watch(window);
  // Only a copy that matched its theme.lock gets here, and it is put into the window by the app, never fetched by the page.
  window.webContents.on('did-start-loading', () => { listening = false; });
  window.webContents.on('did-finish-load', () => {
    if (sharedTheme.state === 'ready') window.webContents.insertCSS(sharedTheme.css);
  });
  window.once('ready-to-show', () => {
    if (start.maximized) window.maximize();
    window.show();
  });
  keepWindowState(window, app.getPath('userData'));
  window.loadFile(path.join(__dirname, '..', '..', 'dist', 'renderer', 'index.html'));
  return window;
}

// macOS hands over a double-clicked file this way, and may do it before the app is ready.
let earlyFile = null;
app.on('open-file', (event, file) => {
  event.preventDefault();
  if (!mainWindow) earlyFile = file;
  else if (bookFileFrom([file])) receiveFromOutside(file);
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    // Link all starts an app that is already open the same way, as a second start that hands this one its argument.
    const asked = linkAllFrom(argv);
    if (asked.asked && linking) linking.linkAllAsked(asked).then((on) => { if (on) send('press:link-changed'); }).catch(() => {});
    // A book file, from another app starting this one with it, or a file double-clicked while this is open.
    const sentFile = bookFileFrom(argv);
    if (sentFile && mainWindow) receiveFromOutside(sentFile);
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    app.setName('RT Press');
    appSettings = new AppSettings(app.getPath('userData'));
    // A test may point an app run from the source at themes of its own; a packaged app reads only what it was built with.
    sharedTheme = readSharedTheme((!app.isPackaged && process.env.RTPRESS_THEME_DIR) || THEME_FOLDER);
    applySystemColours(); // before the window, so it opens in the chosen one
    clearPractice(); // one left behind by a tutorial that was never closed
    startSession();
    claude = makeClaude();
    registerFrame();
    registerBook();
    registerClaude();
    claude.apply();
    rebuildMenu();
    // Only an installed copy says it is installed. A test names a pretend place to start it from.
    const launch = (testing() && process.env.RTPRESS_INSTALLED_LAUNCH) || (app.isPackaged ? launchPathFor({ execPath: process.execPath, appImage: process.env.APPIMAGE, env: process.env }) : null);
    linking = new Linking({
      settings: appSettings,
      vault: testing() && process.env.RTPRESS_TEST_VAULT === 'memory' ? testVault : systemVault,
      home: app.getPath('home'),
      dataDir: app.getPath('userData'),
      version: app.getVersion(),
      ask: askToLink,
      askLinkAll: askToLinkAll,
      open: ({ from, path: given, sent }) => receiveSentBook(given, from, sent),
      describe: describeForLink,
      launchPath: launch,
      packaged: app.isPackaged,
      openPage: (page) => shell.openExternal(page),
      askMs: testing() && Number(process.env.RTPRESS_TEST_LINK_WAIT_MS) > 0 ? Number(process.env.RTPRESS_TEST_LINK_WAIT_MS) : undefined,
    });
    guard = createCloseGuard({ app, ipcMain, powerMonitor: require('electron').powerMonitor, onCancel: () => updater.cancelRestart() });
    mainWindow = createWindow();
    linking.registerInstalled();
    // Nothing listens unless the person turned App Link on, and a copy that can't start it stays off.
    linking.apply().catch(() => appSettings.save({ appLink: false }));
    // Another app's Link all starts this one with --link-all=<its id>. Without that flag nothing is asked and nothing listens.
    const startedByLinkAll = linkAllFrom(process.argv);
    if (startedByLinkAll.asked) mainWindow.webContents.once('did-finish-load', () => { linking.linkAllAsked(startedByLinkAll).then((on) => { if (on) send('press:link-changed'); }).catch(() => {}); });
    // A book file this app was started with, by another app or by a double-click, or one the system handed over before it was ready.
    const startedWith = bookFileFrom(process.argv) ?? earlyFile;
    earlyFile = null;
    if (startedWith) mainWindow.webContents.once('did-finish-load', () => { receiveFromOutside(startedWith); });
    updater.start();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) mainWindow = createWindow();
    });
  });

  // The book is put away only when the app really is quitting. At before-quit the windows haven't been asked yet, and an answer
  // of Keep editing cancels the quit: the book has to be still there then.
  app.on('will-quit', () => {
    claude?.close();
    linking?.close().catch(() => {});
    try {
      session?.close();
      ownBook?.close();
    } catch {
      // Closing twice, or an already closed file, is not worth stopping the quit for.
    }
    session = null;
    ownBook = null;
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
