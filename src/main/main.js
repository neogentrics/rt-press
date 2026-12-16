'use strict';
const { app, BrowserWindow, clipboard, dialog, ipcMain, nativeTheme, safeStorage, shell } = require('electron');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { AppSettings } = require('./app-settings');
const { readGuides } = require('./help');
const { launchPathFor, sharedFolder } = require('./installed');
const { Linking, linkAllFrom } = require('./linking');
const { SentError, bookFileFrom, checkSentFile, cleanTitle } = require('./sent-book');
const bookFile = require('./core/book-file/book-file');
const { buildMenu, commandList, runCommand } = require('./menu');
const { SharedThemes } = require('./press/shared-themes');
const { hardenWindow } = require('./security');
const { storageSelfCheck } = require('./self-check');
const { keepWindowState, readWindowState, startBounds } = require('./window-state');
const typesetter = require('./typesetter');
const { FOLDER: THEME_FOLDER, readSharedTheme } = require('./theme/loader');
const { RELEASES_URL, Updater, isPortable } = require('./updater');
const { Session } = require('./press/session');
const { ThemeShelf } = require('./press/theme-shelf');
const { openStore } = require('./press/store');
const practice = require('./press/practice');
const { bundledFolder } = require('./typeset/bundled-fonts');
const { fontFolders } = require('./typeset/computer-fonts');
const { detailsText, osName } = require('../shared/about');
const { createTranslator, pickLanguage, translateMenu } = require('../shared/i18n');
const { SYSTEM_THEMES } = require('../shared/themes');

// A test gets its own profile, so it can never touch an author's files.
if (process.env.RTPRESS_USER_DATA) app.setPath('userData', process.env.RTPRESS_USER_DATA);

let mainWindow = null;
let appSettings = null;
let session = null;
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
  const { theme, surface, colorSafe, brand } = appSettings.values;
  const ready = sharedTheme.state === 'ready';
  return {
    state: sharedTheme.state,
    reason: sharedTheme.reason ?? null,
    tag: sharedTheme.tag ?? null,
    themes: ready ? sharedTheme.themes : SYSTEM_THEMES,
    groups: ready ? sharedTheme.groups : [],
    looks: ready ? sharedTheme.looks : [],
    colorSafe: ready ? sharedTheme.colorSafe : false,
    settings: { theme, surface, colorSafe, brand },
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
  return (await showBox(box)) === 0;
}

const REPLACING = {
  corrections: ['Replace your corrections?', 'You have corrected this book here. Bringing it in again takes the words as the file has them. The pages you added stay.'],
  another: ['Replace this book?', 'This is a different book. The pages you wrote and the words you corrected in the book that is here will be gone. Your files are not changed.'],
};
async function askToReplace(kind) {
  const [message, detail] = REPLACING[kind];
  if (testing() && process.env.RTPRESS_TEST_REPLACE_ANSWER) return process.env.RTPRESS_TEST_REPLACE_ANSWER === 'replace';
  return (await showBox({ type: 'warning', message: words(message), detail: words(detail), buttons: [words('Replace'), words('Cancel')], defaultId: 1, cancelId: 1, noLink: true })) === 0;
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
    if (!(await askToOpen({ title, from })) || sent.late) return false;
    let result = session.takeRead(file, got.read);
    if (result.confirm) {
      if (!(await askToReplace(result.confirm)) || sent.late) return false;
      result = session.takeRead(file, got.read, { confirmed: true });
    }
    if (result.error) throw new SentError(result.error.startsWith('Wait') ? 'busy' : 'failed', result.error);
    const { refreshed, removed, removeError, ...state } = result;
    tellWindow({ state, refreshed, removed, removeError });
    return true;
  } finally {
    receiving = false;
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
  const result = session.openFile(lockedBook.file, { confirmed: confirmed === true, bytes: lockedBook.bytes });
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
  return session.hasBook ? { state: 'open', line: 'A book is open' } : { state: 'idle' };
}

// Looks for newer versions in the installed app only, and by itself only while the setting says so.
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
    session = openBook(path.join(userData, 'projects', 'main'), path.join(userData, 'work'));
  } catch (error) {
    sessionError = error;
  }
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
  clearPractice();
  return session.state();
}

// What the menus need to know about the book: whether there is one, and whether there is a file to save.
const menuState = () => ({ hasBook: Boolean(session?.hasBook), building: Boolean(session?.building), canSave: Boolean(session?.canSave), update: updater.status });

function rebuildMenu() {
  if (!app.isReady()) return;
  commands = buildMenu({
    translate: (template) => translateMenu(template, createTranslator(language())),
    send: (id) => send('press:command', id),
    actions: { installUpdate: () => updater.installNow(), changeAppearance },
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
async function bringIn(kind, confirmed) {
  const chosen = confirmed && waiting?.kind === kind ? waiting.chosen : await (kind === 'folder' ? pickFolder() : pickFile());
  waiting = null;
  if (!chosen) return { cancelled: true, state: session.state() };
  if (kind === 'file' && isLockedFile(chosen)) {
    forgetLocked();
    lockedBook = { file: checkSentFile(chosen, { allowLocked: true }).file, bytes: null };
    return { locked: path.basename(chosen) };
  }
  const result = kind === 'folder' ? session.importFolder(chosen, { confirmed }) : session.openFile(chosen, { confirmed });
  if (result.confirm) waiting = { kind, chosen };
  if (result.error) return { error: result.error, state: session.state() };
  if (result.confirm) return { confirm: result.confirm };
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

function registerBook() {
  handleBook('press:state', () => session.state());
  handleBook('press:import', (confirmed) => bringIn('folder', confirmed === true));
  handleBook('press:open-file', (confirmed) => bringIn('file', confirmed === true));
  handleBook('press:open-locked', (password, confirmed) => openLocked(password, confirmed));
  handle('press:forget-locked', () => forgetLocked());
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
  handleBook('press:page-edit', (id, changes) => session.editPage(String(id), changes));
  handleBook('press:page-move', (id, by) => session.movePage(String(id), Number(by)));
  handleBook('press:page-remove', (id) => session.removePage(String(id)));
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
    const file = await pickSaveCover(path.join(saveFolder(), `${bookFileName()} - cover.pdf`), 'Save the cover', ['pdf']);
    if (!file) return { cancelled: true };
    return session.exportCoverTo(file);
  });
  handleBook('press:cover-template', async () => {
    const file = await pickSaveCover(path.join(saveFolder(), `${bookFileName()} - cover template.pdf`), 'Save the cover template', ['pdf', 'png']);
    if (!file) return { cancelled: true };
    return session.exportTemplateTo(file);
  });
  handleBook('press:export-ebook', async () => {
    const file = await pickSaveCover(path.join(saveFolder(), `${bookFileName()}.epub`), 'Save the ebook', ['epub']);
    if (!file) return { cancelled: true };
    return session.exportEbookTo(file, { withCover: appSettings.values.exporting.ebookCover });
  });
  handleBook('press:export', async () => {
    const file = await pickSave(path.join(saveFolder(), `${bookFileName()} - interior.pdf`));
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
  handle('press:app-settings', () => settingsForWindow(appSettings.values));
  // The folder is chosen in the system's own window; the page can clear it but never name one.
  handle('press:choose-save-folder', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, { title: words('Choose a folder'), properties: ['openDirectory', 'createDirectory'] });
    if (!canceled && filePaths[0]) appSettings.save({ exporting: { folder: filePaths[0] } });
    return settingsForWindow(appSettings.values);
  });
  handle('press:save-app-settings', (changes) => {
    // App Link's switch is changed only through press:link-set, which starts or stops listening with it.
    const { appLink: _switch, ...rest } = changes && typeof changes === 'object' ? changes : {};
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
    },
  });
  hardenWindow(window, { openExternal: (url) => shell.openExternal(url) });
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
    registerFrame();
    registerBook();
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

  app.on('before-quit', () => {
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
