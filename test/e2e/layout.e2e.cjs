'use strict';
// The window when it isn't maximised, on the real app: at each size nothing runs off sideways, the toolbar keeps every button in
// one row, the main controls and a whole page are on screen without scrolling, Preferences follows the window, and the window
// comes back where it was left.
//
//   npm run test:e2e        (Linux without a desktop: put xvfb-run -a in front)
//
// The sizes are the window's insides in CSS pixels, which is what the layout sees at any scaling, so they are set on the page
// itself and don't depend on the test machine's screen. It does not try Windows' own scaling, title bar or menu bar.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { GROUPS, base, bookTab, command, gone, interiorTab, launch, madeUpChapters, opened, profile, visible } = require('./harness.cjs');
const measureContrast = require('./contrast.cjs');
const { tempDir, writeDocx } = require('../helpers/docx.cjs');

// A window that isn't maximised, a larger one, and a 1080p laptop at 150% scaling.
const SIZES = [[880, 590], [1166, 773], [1280, 720]];
// The smallest the window can be made. Everything is still there; some of it is a scroll away.
const SMALLEST = [760, 480];
// A 1920 by 1080 screen at 100%, 150% and 200% scaling, less a taskbar and a title bar.
const SCALED = [[1920, 1000], [1280, 640], [960, 470]];

const settle = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms));
const sized = async (window, [width, height]) => {
  await window.setViewportSize({ width, height });
  await window.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height]);
  await settle();
};

// A short story: three chapters, too few pages for KDP, so a build of it has something failed to show.
function shortStory() {
  const folder = tempDir('rtpress-e2e-short-');
  for (let c = 1; c <= 3; c += 1) {
    writeDocx(folder, `Made Up - Chapter ${c}.docx`, [{ text: `Chapter ${c}: The Road ${c}` }, ...Array.from({ length: 9 }, (_, p) => ({ text: `“${Array.from({ length: 4 }, (_, k) => `Line ${c}${p}${k} of the made-up story runs over the hill and down to the river, where the fox stops to drink.`).join(' ')}”` }))]);
  }
  return folder;
}

// Nothing runs off sideways: no box scrolls across, and nothing to be used lies past either edge.
const sideways = (window, only = null) => window.evaluate((within) => {
  const found = [];
  const boxes = within ? [...document.querySelectorAll(`${within}, ${within} #prefs-sections`)]
    : [document.documentElement, document.body, ...document.querySelectorAll('#toolbar, .side, .side-tabs, .side-panel, #main, #results, .pager, dialog[open], #prefs-sections')];
  for (const box of boxes) if (box.offsetParent !== null || box.matches('html, body, dialog')) if (box.scrollWidth > box.clientWidth + 1) found.push(`${box.id || box.className || box.tagName} is ${box.scrollWidth - box.clientWidth} px too wide`);
  for (const el of document.querySelectorAll(`${within ?? ''} :is(button, input, select, summary, .sheet img)`)) {
    if (!el.checkVisibility()) continue;
    const r = el.getBoundingClientRect();
    if (r.left < -0.5 || r.right > innerWidth + 0.5) found.push(`${el.id || el.textContent.trim().slice(0, 30)} runs from ${Math.round(r.left)} to ${Math.round(r.right)} of ${innerWidth}`);
  }
  return found;
}, only);

// What can't be seen whole as things stand: outside the window, or cut off by a box that clips it.
const unseen = (window, selectors) => window.evaluate((wanted) => wanted.flatMap((selector) => {
  const el = document.querySelector(selector);
  if (!el || !el.checkVisibility()) return [`${selector} is not shown`];
  const r = el.getBoundingClientRect();
  let [left, top, right, bottom] = [0, 0, innerWidth, innerHeight];
  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
    if (getComputedStyle(node).overflowY === 'visible') continue;
    const outer = node.getBoundingClientRect();
    [left, top, right, bottom] = [Math.max(left, outer.left), Math.max(top, outer.top), Math.min(right, outer.right), Math.min(bottom, outer.bottom)];
  }
  const whole = r.left >= left - 1 && r.right <= right + 1 && r.top >= top - 1 && r.bottom <= bottom + 1;
  return whole ? [] : [`${selector} is at ${[r.left, r.top, r.right, r.bottom].map(Math.round)}, and ${[left, top, right, bottom].map(Math.round)} shows`];
}), selectors);

// Everything that can be used in a part of the window can be brought wholly into sight.
async function allReachable(window, within, where) {
  const count = await window.evaluate((s) => [...document.querySelectorAll(`${s} :is(button, input, select, summary)`)].filter((el) => el.checkVisibility()).map((el, i) => { el.dataset.reach = i; return el; }).length, within);
  assert.ok(count > 0, `${where}: something to reach in ${within}`);
  for (let i = 0; i < count; i += 1) {
    await window.evaluate((n) => document.querySelector(`[data-reach="${n}"]`).scrollIntoView({ block: 'nearest' }), i);
    assert.deepEqual(await unseen(window, [`[data-reach="${i}"]`]), [], `${where}: it can be reached`);
  }
  await window.evaluate(() => document.querySelectorAll('[data-reach]').forEach((el) => delete el.dataset.reach));
  await window.evaluate(() => { for (const el of document.querySelectorAll('.side-panel, #main')) el.scrollTop = 0; });
}

const TOOLS = ['#import', '#build', '#export', '#tb-goto', '#btn-theme', '#tb-prefs', '#tb-help', '#tb-apps'];
async function toolbar(window, where) {
  assert.deepEqual(await unseen(window, TOOLS), [], `${where}: every toolbar button`);
  const middles = await window.evaluate((tools) => tools.map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return Math.round(r.top + r.height / 2); }), TOOLS);
  assert.ok(Math.max(...middles) - Math.min(...middles) <= 2, `${where}: the toolbar is one row: ${middles}`);
}

async function column(window, where, fits) {
  await bookTab(window);
  assert.deepEqual(await sideways(window), [], `${where}, Book`);
  if (fits) assert.deepEqual(await unseen(window, ['#tab-book', '#tab-interior', '#title', '#subtitle', '#author', '#language', '#pages-open']), [], `${where}: the book's controls, without scrolling`);
  await allReachable(window, '#book', where);
  await interiorTab(window);
  await window.evaluate((groups) => { for (const id of groups) document.getElementById(id).open = false; }, GROUPS);
  await settle(100);
  assert.deepEqual(await sideways(window), [], `${where}, Interior`);
  if (fits) assert.deepEqual(await unseen(window, ['#format', '#trim', '#paper', '#bleed', '#book-theme', '#theme-save', ...GROUPS.map((id) => `#${id} > summary`)]), [], `${where}: the interior's main settings and every group's name, without scrolling`);
  await window.evaluate((groups) => { for (const id of groups) document.getElementById(id).open = true; }, GROUPS);
  await settle(100);
  assert.deepEqual(await sideways(window), [], `${where}, every group open`);
  await allReachable(window, '#settings', where);
  await window.evaluate((groups) => { for (const id of groups) document.getElementById(id).open = false; }, GROUPS);
}

// After a build: the verdict, what failed, the way to the whole list, the page buttons and a whole page, all without scrolling.
async function pages(window, where, { failed, fits }) {
  await command(window, 'first-spread');
  await window.evaluate(() => { document.getElementById('checks-box').open = false; document.getElementById('main').scrollTop = 0; });
  await settle();
  assert.deepEqual(await sideways(window), [], where);
  const wanted = ['#results-title', '#build-summary', '#checks-box > summary', '#first', '#prev', '#next', '#last', '#goto', '#page-right', '#cap-right', ...(failed ? ['#check-failures li:first-child'] : [])];
  if (fits) assert.deepEqual(await unseen(window, wanted), [], `${where}: in sight after a build`);
  const page = await window.evaluate(() => { const img = document.getElementById('page-right'); const r = img.getBoundingClientRect(); return { width: r.width, height: r.height, shape: img.naturalWidth / img.naturalHeight }; });
  assert.ok(page.height >= 200, `${where}: a page tall enough to make out: ${Math.round(page.height)} px`);
  assert.ok(Math.abs(page.width / page.height - page.shape) < 0.01, `${where}: the page keeps its shape: ${JSON.stringify(page)}`);
  // Two facing pages share the width and meet in the middle.
  await command(window, 'next-spread');
  await window.waitForFunction(() => document.getElementById('page-left').naturalWidth > 0 && !document.getElementById('page-left').hidden);
  await settle();
  const [left, right] = await window.evaluate(() => ['page-left', 'page-right'].map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return { left: r.left, right: r.right, height: r.height }; }));
  assert.ok(right.left - left.right >= 0 && right.left - left.right <= 4 && Math.abs(left.height - right.height) < 1, `${where}: a spread: ${JSON.stringify([left, right])}`);
  if (fits) assert.deepEqual(await unseen(window, ['#page-left', '#page-right']), [], `${where}: both pages whole`);
  // The whole list opens and everything stays reachable; a page button in it brings the pages back.
  await window.click('#checks-box > summary');
  assert.deepEqual(await sideways(window), [], `${where}, the whole list open`);
  await allReachable(window, '#main', where);
  await window.evaluate(() => { document.getElementById('checks-box').open = false; document.getElementById('main').scrollTop = 0; });
}

// What each section of Preferences holds, by the id of its tab.
const PREFS = { general: ['#pref-language', '#prefs-tour'], appearance: ['#pref-theme', '#prefs-appearance [data-value="system"]', '#prefs-appearance .rt-add', '#pref-colorsafe', '#prefs-customize'], 'new-books': ['#pref-author', '#pref-new-on'], import: ['#pref-empty', '#pref-matter'], export: ['#pref-folder', '#pref-naming', '#pref-ebook-cover'], proofing: ['#pref-spellcheck', '#pref-book-language'], files: ['#pref-auto-backup', '#pref-backup-now'], updates: ['#pref-updates', '#pref-channel', '#prefs-check'], link: ['#pref-link'], privacy: [], about: ['#prefs-about-open'] };
// `alone` is for a size the window itself can't be made, where only Preferences is asked to fit. Preferences is a window of its own:
// it stays inside the window whatever the size, keeps its head and its foot in sight, and shows a section at a time, scrolling that
// section when there is no room for all of it.
async function preferences(window, size, { alone = false } = {}) {
  const where = `Preferences at ${size.join(' by ')}`;
  await command(window, 'preferences');
  await visible(window, '#preferences[open]');
  await settle();
  assert.deepEqual(await sideways(window, alone ? '#preferences' : null), [], where);
  const found = await window.evaluate(() => {
    const dialog = document.getElementById('preferences');
    const box = dialog.getBoundingClientRect();
    const foot = dialog.querySelector('.rt-prefs-foot').getBoundingClientRect();
    const head = dialog.querySelector('.rt-prefs-head').getBoundingClientRect();
    return { width: box.width, wanted: Math.min(innerWidth - 32, Math.max(0.88 * innerWidth, 720)), inside: box.top >= 0 && box.left >= 0 && box.bottom <= innerHeight && box.right <= innerWidth, headTop: head.top, footBottom: foot.bottom, h: innerHeight };
  });
  assert.ok(Math.abs(found.width - found.wanted) <= 2, `${where}: as wide as the window allows: ${JSON.stringify(found)}`);
  assert.ok(found.inside && found.footBottom <= found.h && found.headTop >= 0, `${where}: inside the window, with Done in sight: ${JSON.stringify(found)}`);
  for (const [tab, controls] of Object.entries(PREFS)) {
    // In a narrow window the list of sections is a menu.
    if (await window.isVisible(`#prefs-tab-${tab}`)) await window.click(`#prefs-tab-${tab}`);
    else await window.selectOption('#preferences .rt-prefs-pick', await window.getAttribute(`#prefs-tab-${tab}`, 'data-section'));
    await settle();
    // Every control of the section can be reached (scrolled to, where the section scrolls) and is in sight once it is.
    for (const id of controls) {
      if (!(await window.locator(id).count())) continue; // Colour-safe colours and Customize Theme come only with the suite's themes
      await window.locator(id).scrollIntoViewIfNeeded();
      assert.deepEqual(await unseen(window, [id]), [], `${where}, ${tab}: ${id} is in sight`);
    }
    const contrast = await measureContrast(app, window);
    assert.deepEqual(contrast.failures, [], `${where}, ${tab}: meets WCAG AA`);
  }
  // The keyboard reaches the tabs, the section's controls and Done, and what has the focus is in sight.
  if (await window.isVisible('#prefs-tab-general')) {
    await window.click('#prefs-tab-general');
    await window.focus('#prefs-tab-general');
  } else {
    await window.selectOption('#preferences .rt-prefs-pick', 'general');
    await window.focus('#preferences .rt-prefs-pick');
  }
  const reached = new Set();
  for (let press = 0; press < 16; press += 1) {
    await window.keyboard.press('Tab');
    const id = await window.evaluate(() => document.activeElement?.id);
    if (!id) continue;
    reached.add(`#${id}`);
    assert.deepEqual(await unseen(window, [`#${id}`]), [], `${where}: the focus is in sight`);
  }
  for (const id of ['#pref-language', '#prefs-tour', '#prefs-help', '#prefs-done']) assert.ok(reached.has(id), `${where}: Tab reaches ${id}: ${[...reached]}`);
  await window.keyboard.press('Escape');
  await gone(window, '#preferences');
}

let app;
async function book(chapters, { failed, another = false }) {
  app = await launch({ RTPRESS_TEST_PICK_FOLDER: chapters });
  try {
    const { window, errors } = await opened(app);
    if (await window.isVisible('#tour-not-now')) await window.click('#tour-not-now');
    await window.click('#import');
    // Both books use one profile, so the second finds the first still open and is asked about before it replaces it.
    if (another) {
      await visible(window, '#replace-book');
      await window.click('#replace-yes');
      await gone(window, '#replace-book');
      await window.waitForFunction(() => document.querySelectorAll('#chapters li').length === 10);
    }
    await window.waitForSelector('#chapters li');
    await window.click('#build');
    await window.waitForSelector(`#results-title:has-text("${failed ? 'Not ready to save' : 'Ready to save'}")`, { timeout: 120000 });
    await window.waitForFunction(() => document.getElementById('page-right').naturalWidth > 0);
    for (const size of [...SIZES, SMALLEST]) {
      const fits = size !== SMALLEST;
      const where = `${failed ? 'a book that fails' : 'a book that passes'}, ${size.join(' by ')}`;
      await sized(window, size);
      await toolbar(window, where);
      await column(window, where, fits);
      await pages(window, where, { failed, fits });
    }
    if (failed) {
      for (const size of SIZES) {
        await sized(window, size);
        await preferences(window, size);
      }
      for (const size of SCALED) {
        await sized(window, size);
        await toolbar(window, `scaled, ${size}`);
        await preferences(window, size);
      }
      // Too narrow for the list beside the section, as only a much enlarged window is: the list runs along the top.
      await sized(window, [560, 700]);
      await preferences(window, [560, 700], { alone: true });
      // The longest of the app's own words still leave the toolbar whole at the smallest size.
      await window.evaluate(() => window.rtPress.saveAppSettings({ language: 'de' }));
      await sized(window, SMALLEST);
      await command(window, 'preferences');
      await window.selectOption('#pref-language', 'de');
      await window.click('#prefs-done');
      await toolbar(window, 'in German, at the smallest size');
      await column(window, 'in German, at the smallest size', false);
      await command(window, 'preferences');
      await window.selectOption('#pref-language', 'en');
      await window.click('#prefs-done');
    }
    assert.deepEqual(errors, [], 'the window reported no errors');
  } finally {
    await app.close();
  }
}

// The window opens inside its screen, and the next time where it was left.
async function remembered() {
  fs.rmSync(path.join(profile, 'window.json'), { force: true });
  const state = () => app.evaluate(({ BrowserWindow, screen }) => {
    const window = BrowserWindow.getAllWindows()[0];
    return { bounds: window.getNormalBounds(), area: screen.getPrimaryDisplay().workArea, least: window.getMinimumSize() };
  });
  app = await launch();
  let left;
  try {
    await opened(app);
    const first = await state();
    assert.ok(first.bounds.width <= first.area.width && first.bounds.height <= first.area.height, `the first window fits the screen: ${JSON.stringify(first)}`);
    assert.ok(first.least[0] <= 760 && first.least[1] <= 480, `it can be made small: ${first.least}`);
    const wanted = { x: first.area.x + 30, y: first.area.y + 40, width: Math.min(900, first.area.width - 60), height: Math.min(600, first.area.height - 80) };
    await app.evaluate(({ BrowserWindow }, bounds) => BrowserWindow.getAllWindows()[0].setBounds(bounds), wanted);
    await settle(600);
    left = (await state()).bounds; // what the system made of it
  } finally {
    await app.close();
  }
  app = await launch();
  try {
    await opened(app);
    await settle(600);
    assert.deepEqual((await state()).bounds, left, 'it opens where it was left');
  } finally {
    await app.close();
  }
}

(async () => {
  const story = shortStory();
  const chapters = madeUpChapters();
  try {
    await book(story, { failed: true });
    await book(chapters, { failed: false, another: true });
    await remembered();
  } finally {
    for (const folder of [base, story, chapters]) fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
  }
  console.log(`layout: passed at ${[...SIZES, SMALLEST].map((s) => s.join('x')).join(', ')}, and Preferences at ${SCALED.map((s) => s.join('x')).join(', ')}`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
