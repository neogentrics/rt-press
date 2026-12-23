'use strict';
// Nothing typed is lost when Press closes, a book is put away, or the list of recent books is cleared, and Clear recent deletes
// nothing. Every path, in the real app with a made-up book: the window's X, File Quit, Close book, another book opened, a new book,
// Clear recent, taking one book off the list, and the question about a page being edited (Save and quit, Quit without saving, Keep
// editing). No book text is used: the book is made up by the test and the words typed are made up too.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { tempDir, writeDocx } = require('../helpers/docx.cjs');
const { base, command, gone, launch, madeUpChapters, opened, visible, interiorTab } = require('./harness.cjs');

// A second made-up book, with other words, so it is not taken for the first.
function otherChapters() {
  const dir = tempDir('rtpress-e2e-other-');
  for (let c = 1; c <= 4; c += 1) {
    const paragraphs = [{ text: `Chapter ${c}: Harbour ${c}` }];
    for (let p = 0; p < 6; p += 1) paragraphs.push({ text: `The gull number ${c * 10 + p} circled the quiet harbour twice, and the boats rocked beneath it while the tide turned slowly toward evening.` });
    writeDocx(dir, `Other - Chapter ${c}.docx`, paragraphs);
  }
  return dir;
}

const step = async (name, run) => {
  await run();
  console.log('ok -', name);
};

// The app has to go within a minute of being asked: a hang here would otherwise be the whole job's time.
const exited = (app) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('the app did not quit within a minute')), 60000);
  app.process().once('exit', () => { clearTimeout(timer); resolve(); });
});
// What a person does to leave: the window's X (on a Mac that leaves the app running, so Quit follows), or File, Quit. The app going
// away ends the test's own connection to it, which is not an error here.
const quit = (app) => app.evaluate(({ app: electronApp }) => electronApp.quit()).catch(() => {});
async function closeWindow(app) {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()).catch(() => {});
  if (process.platform === 'darwin') await new Promise((resolve) => setTimeout(resolve, 500)).then(() => quit(app));
}
const dismissTour = async (window) => {
  if (await window.isVisible('#tour-not-now')) await window.click('#tour-not-now');
};

// One profile for the whole run, so the books made in one step are there in the next.
let profile = null;
let chapters = null;
const start = (extra = {}) => launch({ RTPRESS_USER_DATA: profile, RTPRESS_TEST_PICK_FOLDER: chapters, RTPRESS_TEST_START: 'workspace', ...extra });

// The first book kept, opened the way Preferences, Files offers it, with the window drawn again to show it.
async function openFirstBook(window) {
  const [id] = await window.evaluate(async () => (await window.rtPress.filesInfo()).books.map((b) => b.id));
  await window.evaluate((book) => window.rtPress.openRecent(book), id);
  await window.reload();
  await window.waitForSelector('body[data-state="ready"]');
  await dismissTour(window);
  await window.waitForSelector('#chapters li');
}

async function openApp(extra) {
  const app = await start(extra);
  const { window, errors } = await opened(app);
  await dismissTour(window);
  return { app, window, errors };
}

// The whole run is a few minutes; past this it has stopped, and the job should say so rather than wait.
setTimeout(() => {
  console.error('the close suite ran past 15 minutes');
  process.exit(1);
}, 15 * 60 * 1000).unref();

(async () => {
  profile = path.join(base, 'close-profile');
  chapters = madeUpChapters();
  const typed = { title: 'The Lamp Keeper', series: 'The Quiet Shore', author: 'Pat Example' };

  // ---------------------------------------------------------------- the window's X, with the cursor still in a box
  await step('the window’s X keeps what is typed in the box the cursor is still in', async () => {
    const { app, window, errors } = await openApp();
    await window.click('#import-empty');
    await window.waitForSelector('#chapters li');
    await window.click('#tab-book');
    await window.fill('#author', typed.author);
    await window.press('#author', 'Tab');
    await window.fill('#title', typed.title);              // the cursor stays in this box: it has not said "changed" yet
    await window.focus('#title');
    const gone = exited(app);
    await closeWindow(app);
    await gone;
    assert.deepEqual(errors, []);
  });

  await step('it was kept: the book opens with the title that was being typed', async () => {
    const { app, window } = await openApp();
    await window.click('#tab-book');
    assert.equal(await window.inputValue('#title'), typed.title);
    assert.equal(await window.inputValue('#author'), typed.author);
    // File, Quit, with a box not yet changed (the Series box, under More).
    await window.evaluate(() => { document.getElementById('title-more').open = true; });
    await window.fill('#series', typed.series);
    await window.focus('#series');
    const gone = exited(app);
    await quit(app);
    await gone;
  });

  await step('File, Quit kept the Series box too', async () => {
    const { app, window } = await openApp();
    await window.click('#tab-book');
    assert.equal(await window.inputValue('#series'), typed.series);
    await app.close();
  });

  // ---------------------------------------------------------------- Close book, another book, a new book
  await step('Close book keeps what is typed, and the book comes back from Open Recent as it was left', async () => {
    const { app, window } = await openApp({ RTPRESS_TEST_START: '' });
    await dismissTour(window);
    await window.locator('#start-recents .start-book', { hasText: typed.title }).click();
    await window.waitForSelector('#chapters li');
    await window.click('#tab-book');
    await window.fill('#subtitle', 'A Made-Up Subtitle');
    await window.focus('#subtitle');
    await command(window, 'close-book');
    await visible(window, '#start');
    await window.locator('#start-recents .start-book', { hasText: typed.title }).click();
    await window.waitForSelector('#chapters li');
    await window.click('#tab-book');
    assert.equal(await window.inputValue('#subtitle'), 'A Made-Up Subtitle');
    await app.close();
  });

  await step('starting a new book, and opening the first again, keeps what was typed in the first', async () => {
    const { app, window } = await openApp();
    await window.click('#tab-book');
    await window.fill('#subtitle', 'Typed Before A New Book');
    await window.focus('#subtitle');
    await command(window, 'new-book');
    await window.waitForFunction(() => document.getElementById('title').value === '');
    await command(window, 'close-book');
    await visible(window, '#start');
    await window.locator('#start-recents .start-book', { hasText: typed.title }).click();
    await window.waitForSelector('#chapters li');
    await window.click('#tab-book');
    assert.equal(await window.inputValue('#subtitle'), 'Typed Before A New Book');
    await app.close();
  });

  // ---------------------------------------------------------------- Clear recent
  await step('Clear recent: from File, Open Recent, the list empties and no book, layout or backup is deleted', async () => {
    const { app, window } = await openApp();
    await window.click('#tab-book');
    await window.fill('#subtitle', 'Typed Before Clearing');
    await window.focus('#subtitle');
    const files = () => window.evaluate(async () => (await window.rtPress.filesInfo()).books.map((b) => b.id));
    const before = await files();
    const onDisk = () => fs.readdirSync(path.join(profile, 'projects')).filter((name) => /^(main|book-)/.test(name)).sort();
    const folders = onDisk();
    const menuItem = await app.evaluate(({ Menu }) => {
      const file = Menu.getApplicationMenu().items.find((item) => /File/.test(item.label));
      const recent = file.submenu.items.find((item) => item.label === 'Open Recent');
      return recent.submenu.items.map((item) => item.label);
    });
    assert.ok(menuItem.includes('Clear Recent'), `File, Open Recent offers Clear Recent (${menuItem.join(' | ')})`);
    await command(window, 'clear-recent');
    await window.waitForFunction(() => document.getElementById('toast').textContent.includes('No book was deleted'));
    const afterMenu = await app.evaluate(({ Menu }) => {
      const file = Menu.getApplicationMenu().items.find((item) => /File/.test(item.label));
      return file.submenu.items.find((item) => item.label === 'Open Recent').submenu.items.map((item) => item.label);
    });
    assert.deepEqual(afterMenu, ['No books yet']);
    assert.deepEqual(await files(), before, 'every book is still kept (Preferences, Files lists them)');
    assert.deepEqual(onDisk(), folders, 'no project folder was deleted');
    // What was typed before clearing is in the book.
    await command(window, 'close-book');
    await visible(window, '#start');
    assert.equal(await window.locator('#start-recents li').count(), 0, 'the start screen lists nothing');
    assert.equal(await window.isHidden('#start-clear'), true);
    await app.close();
  });

  await step('a book that was cleared is back on the list after it is opened, with what was typed before', async () => {
    const { app, window } = await openApp({ RTPRESS_TEST_START: '' });
    await dismissTour(window);
    assert.equal(await window.locator('#start-recents li').count(), 0, 'the list is still empty after a restart');
    // A cleared book still opens (Preferences, Files offers every book), and is listed again once it has been opened.
    const [id] = await window.evaluate(async () => (await window.rtPress.filesInfo()).books.map((b) => b.id));
    await window.evaluate((book) => window.rtPress.openRecent(book), id);
    await window.reload();
    await window.waitForSelector('body[data-state="ready"]');
    await dismissTour(window);
    await window.waitForSelector('#chapters li');
    await window.click('#tab-book');
    assert.equal(await window.inputValue('#subtitle'), 'Typed Before Clearing');
    await command(window, 'close-book');
    await visible(window, '#start');
    assert.equal(await window.locator('#start-recents li').count(), 1, 'only the book opened since is listed');
    await app.close();
  });

  await step('taking one book off the list leaves the other, and the button on the start screen empties the rest', async () => {
    const { app, window } = await openApp({ RTPRESS_TEST_START: '', RTPRESS_TEST_PICK_FOLDER: otherChapters() });
    await dismissTour(window);
    await window.click('#start-new');
    await window.waitForSelector('#chapters li, #import-empty');
    await window.click('#import-empty');
    await window.waitForSelector('#chapters li');
    await window.click('#tab-book');
    await window.fill('#title', 'The Second Made-Up Book');
    await window.press('#title', 'Tab');
    await command(window, 'close-book');
    await visible(window, '#start');
    assert.equal(await window.locator('#start-recents li').count(), 2);
    await window.locator('#start-recents li', { hasText: 'The Second Made-Up Book' }).locator('.start-forget').click();
    await window.waitForFunction(() => document.querySelectorAll('#start-recents li').length === 1);
    assert.equal(await window.locator('#start-recents li', { hasText: 'The Second Made-Up Book' }).count(), 0);
    const kept = await window.evaluate(async () => (await window.rtPress.filesInfo()).books.length);
    assert.equal(kept, 2, 'the book taken off the list is still kept');
    await window.click('#start-clear');
    await window.waitForFunction(() => document.querySelectorAll('#start-recents li').length === 0);
    assert.equal(await window.isVisible('#start-none'), true);
    await app.close();
  });

  // ---------------------------------------------------------------- the question about a page being edited
  const editPage = async (window, words) => {
    await command(window, 'book-pages');
    await window.click('#pages-list li[data-kind="chapter"] .page-edit');
    await visible(window, '#page-editor');
    await window.fill('#edit-text', words);
  };
  const readPage = async (window) => {
    await command(window, 'book-pages');
    await window.click('#pages-list li[data-kind="chapter"] .page-edit');
    await visible(window, '#page-editor');
    return window.inputValue('#edit-text');
  };

  await step('Escape and Cancel ask before typed words are thrown away', async () => {
    const { app, window } = await openApp({ RTPRESS_TEST_START: '' });
    await dismissTour(window);
    await openFirstBook(window);
    await editPage(window, 'Words typed and not saved.');
    await window.keyboard.press('Escape');
    await visible(window, '#page-discard');
    await window.click('#discard-keep');
    await gone(window, '#page-discard');
    await window.click('#edit-cancel');
    await visible(window, '#page-discard');
    await window.keyboard.press('Escape');
    await gone(window, '#page-discard');
    assert.equal(await window.inputValue('#edit-text'), 'Words typed and not saved.');
    // Throw away closes the page and leaves it as it was; a page nothing was typed in just closes.
    await window.click('#edit-cancel');
    await window.click('#discard-away');
    await gone(window, '#page-editor');
    assert.notEqual(await readPage(window), 'Words typed and not saved.');
    await window.keyboard.press('Escape');
    await gone(window, '#page-editor');
    await app.close();
  });

  const reopened = async () => {
    const next = await openApp({ RTPRESS_TEST_START: '' });
    await openFirstBook(next.window);
    return next;
  };

  for (const [how, close] of [['Quit', (app) => quit(app)], ['Closing the window', (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())]]) {
    await step(`${how} saves a half-typed page and what is in the boxes, without asking`, async () => {
      const { app, window } = await openApp({ RTPRESS_TEST_START: '' });
      await dismissTour(window);
      await openFirstBook(window);
      await window.click('#tab-book');
      await window.fill('#subtitle', `Kept by ${how}`);
      await editPage(window, `Saved by ${how}.`);
      const left = exited(app);
      await close(app);
      await left;
      const next = await reopened();
      await next.window.click('#tab-book');
      assert.equal(await next.window.inputValue('#subtitle'), `Kept by ${how}`);
      assert.equal(await readPage(next.window), `Saved by ${how}.`);
      await next.app.close();
    });
  }

  // Linux only: it is where the system ends an app unasked, and elsewhere a killed app's helpers hold on to its lock for a
  // while, so the next start gives way to them.
  if (process.platform === 'linux') {
    await step('An app ended without being asked, as at a Linux sign-out, saves what was half typed at the next start', async () => {
      const killed = async (app, window) => {
        await window.waitForTimeout(1500);
        const left = exited(app);
        app.process().kill('SIGKILL');
        await left;
        return openApp({ RTPRESS_TEST_START: '' });
      };
      let { app, window } = await openApp({ RTPRESS_TEST_START: '' });
      await dismissTour(window);
      await openFirstBook(window);
      await editPage(window, 'Saved after a sign-out.');
      ({ app, window } = await killed(app, window));
      assert.equal(await readPage(window), 'Saved after a sign-out.');
      await window.keyboard.press('Escape');
      await gone(window, '#page-editor');
      await window.keyboard.press('Escape');
      await gone(window, '#pages');
      await window.click('#tab-book');
      await window.fill('#subtitle', '');
      await window.locator('#subtitle').pressSequentially('Typed and never left');
      ({ app, window } = await killed(app, window));
      await window.click('#tab-book');
      assert.equal(await window.inputValue('#subtitle'), 'Typed and never left');
      await app.close();
    });
  }

  await step('A dialog with something typed asks first, and Keep editing keeps the app open', async () => {
    const { app, window } = await openApp({ RTPRESS_TEST_START: '' });
    await dismissTour(window);
    await openFirstBook(window);
    await interiorTab(window);
    await window.evaluate(() => { for (let at = document.getElementById('theme-save'); at; at = at.parentElement) if (at.tagName === 'DETAILS') at.open = true; });
    await window.click('#theme-save');
    await window.fill('#theme-name', 'Half a name');
    await quit(app);
    await visible(window, '#typed-discard');
    await window.click('#typed-keep');
    await gone(window, '#typed-discard');
    assert.equal(await window.inputValue('#theme-name'), 'Half a name');
    const left = exited(app);
    await quit(app);
    await visible(window, '#typed-discard');
    await window.click('#typed-away');
    await left;
  });

  console.log('close e2e: all passed');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
