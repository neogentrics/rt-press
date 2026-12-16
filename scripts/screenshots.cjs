'use strict';
// Makes the README's pictures from the real window, with a made-up book. No real book is ever used.
//
//   npm run build:renderer && xvfb-run -a node scripts/screenshots.cjs      (a desktop needs no xvfb-run)
//
// RTPRESS_SHOTS_EXECUTABLE photographs a packaged build, such as an unpacked release, in place of the source.
//
// Writes docs/screenshots/*.png. "npm run banner" then makes docs/brand/banner.png from one of them.
const { _electron: electron } = require('playwright-core');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { tempDir, writeDocx } = require('../test/helpers/docx.cjs');
const { dusk } = require('../test/helpers/png.cjs');

const root = path.join(__dirname, '..');
const out = path.join(root, 'docs', 'screenshots');
const { ELECTRON_RUN_AS_NODE: _ignored, ...environment } = process.env;
const packaged = process.env.RTPRESS_SHOTS_EXECUTABLE || null;

const TITLES = ['The Long Road', 'A Letter Arrives', 'The Harbour', 'Winter Market', 'The Tower', 'Lanterns', 'Orchard Gate', 'The Bridge', 'Stormwatch', 'Home Again', 'The Quiet Hill', 'Candlelight'];
const WORDS = ['river', 'hill', 'lantern', 'harbour', 'orchard', 'storm', 'letter', 'bridge', 'garden', 'winter', 'market', 'tower', 'road', 'window', 'candle'];
const MOODS = ['quiet', 'bright', 'cold', 'still', 'busy', 'empty', 'warm'];
let count = 0;
const sentence = () => {
  count += 1;
  return `The ${WORDS[count % 15]} was ${MOODS[Math.floor(count / 15) % 7]} when ${WORDS[(count * 7) % 15]} came down to the ${WORDS[(count * 4) % 15]}, and nobody on the ${WORDS[(count * 11) % 15]} said a word about it. `;
};

function madeUp(chapters, paragraphs) {
  const folder = path.join(tempDir('rtpress-shots-'), 'Manuscript');
  fs.mkdirSync(folder);
  for (let c = 0; c < chapters; c += 1) {
    const text = Array.from({ length: paragraphs }, () => ({ text: `“${(sentence() + sentence() + sentence()).trim()}”` }));
    writeDocx(folder, `Made Up - Chapter ${c + 1}.docx`, [{ text: `Chapter ${c + 1}: ${TITLES[c]}` }, ...text]);
  }
  return folder;
}

async function withApp(chapters, title, work) {
  const base = tempDir('rtpress-shots-app-');
  const app = await electron.launch({
    executablePath: packaged ?? require('electron'),
    args: [...(packaged ? [] : [root]), ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
    env: { ...environment, RTPRESS_USER_DATA: path.join(base, 'profile'), XDG_CONFIG_HOME: path.join(base, 'config'), NMR_LINK_DIR: path.join(base, 'shared'), RTPRESS_DISABLE_UPDATES: '1', RTPRESS_TEST_PICK_FOLDER: chapters, RTPRESS_TEST_PICK_DRAWING: path.join(base, 'drawing.txt'), RTPRESS_TEST_PICK_COVER_ART: path.join(base, 'cover-art.txt') },
  });
  try {
    console.log(`Photographing RT Press ${await app.evaluate(({ app: running }) => `${running.getVersion()}${running.isPackaged ? ', packaged' : ', from the source'}`)}`);
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1180, height: 760 });
    await window.waitForSelector('body[data-state="ready"]');
    await window.click('#tour-not-now');
    await window.click('#import');
    await window.waitForSelector('#chapters li');
    await window.fill('#title', title);
    await window.fill('#author', 'A. Writer');
    await window.locator('#author').blur();
    await work(window, (drawing) => fs.writeFileSync(path.join(base, 'drawing.txt'), path.join(root, 'test', 'fixtures', 'art', drawing)), (file) => fs.writeFileSync(path.join(base, 'cover-art.txt'), file));
  } finally {
    await app.close();
    fs.rmSync(base, { recursive: true, force: true });
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 700));
const run = (window, command) => window.evaluate((key) => window.rtPress.runCommand(key), command);
const built = (window, ready) => window.waitForSelector(`#results-title:has-text("${ready}")`, { timeout: 180000 });

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const shot = (target, name) => target.screenshot({ path: path.join(out, `${name}.png`) });
  await withApp(madeUp(12, 12), 'The Lantern Road', async (window) => {
    await window.click('#build');
    await built(window, 'Ready to save');
    await window.fill('#goto', '3');
    await window.locator('#goto').blur();
    await window.waitForFunction(() => document.getElementById('page-right').naturalWidth > 0 && document.getElementById('page-left').naturalWidth > 0);
    await settle();
    await shot(window, 'build');
    await window.click('#tab-interior');
    await settle();
    await shot(window.locator('.side'), 'settings');
    await window.click('#tab-book');
    await shot(window.locator('.spread'), 'spread');
    // The whole list of checks, opened.
    await window.click('#checks-box summary');
    await window.waitForSelector('#checks li');
    await settle();
    await shot(window, 'checks');
    await window.click('#checks-box summary');
    await run(window, 'preferences');
    await window.waitForSelector('#prefs-sections');
    await settle();
    await shot(window, 'preferences');
    await window.keyboard.press('Escape');
    await run(window, 'book-pages');
    await window.waitForSelector('#pages-list li');
    await settle();
    await shot(window, 'pages');
    await window.click('#pages-done');
    await run(window, 'help-center');
    await window.waitForSelector('#help');
    await settle();
    await shot(window, 'help');
    await window.keyboard.press('Escape');
    await run(window, 'command-palette');
    await window.waitForSelector('#palette-list li[role="option"] .pi-detail');
    await settle();
    await shot(window, 'go-to');
    await window.keyboard.press('Escape');
    await run(window, 'tutorial');
    await window.click('#tour-start');
    await window.waitForSelector('#tour-card');
    await settle();
    await shot(window, 'tutorial');
  });
  // The page turn report, with one sentence left split on purpose so that both kinds of row show.
  await withApp(madeUp(12, 12), 'The Lantern Road', async (window) => {
    const build = async () => {
      await window.click('#build');
      await window.waitForFunction(() => !document.getElementById('export').disabled, null, { timeout: 180000 });
    };
    await build();
    await window.click('#turns-box summary');
    await window.locator('#turns-moved button.keep').first().click();
    await build();
    await window.evaluate(() => { document.getElementById('turns-box').open = true; document.getElementById('results').scrollIntoView(); });
    await settle();
    await shot(window, 'page-turns');
  });
  await withApp(madeUp(2, 4), 'A Short Book', async (window) => {
    await window.click('#build');
    await built(window, 'Not ready');
    await settle();
    await shot(window.locator('#results'), 'checks-fail');
  });
  // Two full pages of text facing each other, with the wider margin at the spine on both. The chapters are longer here, so
  // that neither page is a chapter's last.
  await withApp(madeUp(5, 30), 'The Lantern Road', async (window) => {
    await window.click('#build');
    await built(window, 'Ready to save');
    await window.fill('#goto', '4');
    await window.locator('#goto').blur();
    await window.waitForFunction(() => document.getElementById('spread-label').textContent.includes('4–5') && ['page-left', 'page-right'].every((id) => document.getElementById(id).complete && document.getElementById(id).naturalWidth > 0));
    await settle();
    await shot(window.locator('.spread'), 'spread-text');
  });
  // Page frames: two ruled lines on facing pages, then a drawn frame and ornament (the tests' made-up artwork) at a chapter's opening.
  await withApp(madeUp(5, 30), 'The Lantern Road', async (window, choose) => {
    // After a change to the settings the last result is still on screen, so wait for this build to start and then to end.
    const rebuild = async () => {
      await window.click('#build');
      await window.waitForFunction(() => document.getElementById('export').disabled);
      await window.waitForFunction(() => !document.getElementById('export').disabled, null, { timeout: 180000 });
      await built(window, 'Ready to save');
    };
    const spread = async (name) => {
      await rebuild();
      await window.fill('#goto', '1');
      await window.locator('#goto').blur();
      await window.fill('#goto', '4');
      await window.locator('#goto').blur();
      await window.waitForFunction(() => document.getElementById('spread-label').textContent.includes('4–5') && ['page-left', 'page-right'].every((id) => document.getElementById(id).complete && document.getElementById(id).naturalWidth > 0));
      await settle();
      await shot(window.locator('.spread'), name);
    };
    await window.click('#tab-interior');
    await window.click('#frame-box summary');
    await window.selectOption('#frame-style', 'double');
    await settle();
    await window.locator('#frame-box').scrollIntoViewIfNeeded();
    await shot(window.locator('.side'), 'frame-settings');
    await spread('frame-lines');
    choose('frame.svg');
    await window.selectOption('#frame-style', 'drawing');
    await window.waitForFunction(() => document.getElementById('frame-drawing-name').textContent.includes('frame'));
    choose('ornament.svg');
    await window.click('#openers-box summary');
    await window.check('#opener-art-use');
    await window.waitForFunction(() => document.getElementById('opener-art-name').textContent.includes('ornament'));
    await rebuild();
    await window.fill('#goto', '3');
    await window.locator('#goto').blur();
    await window.waitForFunction(() => ['page-left', 'page-right'].every((id) => document.getElementById(id).complete) && document.getElementById('page-right').naturalWidth > 0);
    await settle();
    await shot(window.locator('.spread'), 'frame-opener');
    await run(window, 'customize-theme');
    await window.waitForSelector('#customize-title');
    await settle();
    await shot(window, 'customize');
  });
  // The cover wrap: a made-up dusk picture across the whole wrap, a made-up blurb, and a made-up ISBN.
  await withApp(madeUp(3, 6), 'The Lantern Road', async (window, _choose, chooseCover) => {
    const art = path.join(tempDir('rtpress-shots-art-'), 'dusk.png');
    fs.writeFileSync(art, dusk(3900, 2775));
    chooseCover(art);
    await window.click('#tab-cover');
    await window.fill('#cover-pages', '280');
    await window.locator('#cover-pages').blur();
    await window.fill('#cover-blurb', 'A lantern at the end of a long road, and the one who lit it.\n\nA made-up story, for a made-up picture.');
    await window.locator('#cover-blurb').blur();
    await window.fill('#cover-isbn', '978-3-16-148410-0');
    await window.locator('#cover-isbn').blur();
    await window.selectOption('#cover-art-mode', 'full');
    await window.click('#cover-art-full-choose');
    await window.waitForFunction(() => document.getElementById('cover-art-full-name').textContent.includes('dusk'));
    await window.evaluate(() => { document.getElementById('cover-text').value = '#fbf3e4'; document.getElementById('cover-text').dispatchEvent(new Event('change')); });
    await window.click('#cover-make');
    await window.waitForFunction(() => { const i = document.getElementById('cover-picture'); return !i.hidden && i.naturalWidth > 100 && i.complete; }, null, { timeout: 180000 });
    await settle();
    await shot(window, 'cover');
    await shot(window.locator('.cover-figure'), 'cover-wrap');
  });
  // A picture page: a made-up dusk picture, to the edge of a left-hand page that would otherwise be blank, beside the chapter that follows.
  await withApp(madeUp(5, 30), 'The Lantern Road', async (window, _choose, chooseCover) => {
    const art = path.join(tempDir('rtpress-shots-art-'), 'The Old Road.png');
    fs.writeFileSync(art, dusk(2000, 3000));
    chooseCover(art);
    await window.click('#tab-interior');
    await window.check('#bleed');
    const added = await window.evaluate(() => window.rtPress.addArtPage());
    await window.evaluate(async (id) => {
      await window.rtPress.editPage(id, { side: 'left', fit: 'bleed', title: 'The old road' });
      for (let i = 0; i < 3; i += 1) await window.rtPress.movePage(id, -1);
    }, added.page);
    await window.click('#tab-book');
    await window.click('#build');
    await window.waitForFunction(() => document.getElementById('export').disabled);
    await window.waitForFunction(() => !document.getElementById('export').disabled, null, { timeout: 180000 });
    await built(window, 'Ready to save');
    const start = await window.evaluate(async (id) => (await window.rtPress.getState()).build.startPages[id], added.page);
    await window.fill('#goto', String(start));
    await window.locator('#goto').blur();
    await window.waitForFunction(() => ['page-left', 'page-right'].every((id) => document.getElementById(id).complete && document.getElementById(id).naturalWidth > 0));
    await settle();
    await shot(window.locator('.spread'), 'art-page');
  });
  console.log(`Pictures are in ${out}`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
