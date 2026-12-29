'use strict';
// The window's themes and looks in the real app: the picker, the menus, Preferences, what switches a look off, and the contrast of
// the real text in every theme with every look. It runs over whatever a themes folder holds: first the made-up one in
// test/fixtures/theme, which proves the plumbing and that the measurement catches a theme that can't be read, then the suite's own
// in src/theme, once this build carries it. A copy that doesn't match its theme.lock must be refused. With the suite's themes it
// also goes through Customize theme, and measures the window in colours of a person's own at the edge of what Press takes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { FOLDER, readSharedTheme, writeLock } = require('../../src/main/theme/loader');
const { PANEL_REFUSED } = require('../../src/shared/custom-theme');
const { TOKENS, effectiveLook } = require('../../src/shared/themes');
const measureContrast = require('./contrast.cjs');
const { GROUPS, base, command, gone, interiorTab, launch, madeUpChapters, opened, packaged, root, shared, textIs, unnamed, visible } = require('./harness.cjs');

// A copy of the made-up themes, with a lock of its own.
function themesCopy(name) {
  const folder = path.join(base, name);
  fs.cpSync(path.join(root, 'test', 'fixtures', 'theme'), folder, { recursive: true });
  writeLock(folder, { source: 'made up for the tests', tag: 'test' });
  return folder;
}

// The system's settings the window answers to, all set here, because the test machines' own differ (a Mac in CI may ask for less
// transparency, which rightly turns Glass off). Returns a way to change them; what isn't named goes back to the plain value.
async function systemSettings(window) {
  const session = await window.context().newCDPSession(window);
  const system = ({ scheme = 'light', contrast = 'no-preference', transparency = 'no-preference', forced = 'none' } = {}) => session.send('Emulation.setEmulatedMedia', {
    features: Object.entries({ 'prefers-color-scheme': scheme, 'prefers-contrast': contrast, 'prefers-reduced-transparency': transparency, 'forced-colors': forced, 'prefers-reduced-motion': 'reduce' }).map(([name, value]) => ({ name, value })),
  });
  await system();
  return system;
}

// A small screen, as on a laptop or a test machine: the dialogs scroll, and half-hidden text is measured too.
const smallWindow = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1024, 620));

// The attributes the shared themes' guide asks for on the root element. `safe` is whether the colour-safe colours are on.
const ATTRIBUTES = ['data-theme', 'data-tone', 'data-surface', 'data-colors'];
const onRoot = (window) => window.evaluate((names) => names.map((name) => document.documentElement.getAttribute(name)), ATTRIBUTES);
// Each theme's tone, as the list it came from gives it: the suite's, then the made-up one.
const tones = new Map([FOLDER, path.join(root, 'test', 'fixtures', 'theme')].flatMap((folder) => JSON.parse(fs.readFileSync(path.join(folder, 'themes.json'), 'utf8')).themes.map((t) => [t.id, t.tone])));
const rootIs = async (window, theme, look, safe = false) => {
  const wanted = theme ? [theme, tones.get(theme), look, safe ? 'safe' : 'normal'] : [null, null, null, null];
  await window.waitForFunction(([names, values]) => names.every((name, i) => document.documentElement.getAttribute(name) === values[i]), [ATTRIBUTES, wanted], { timeout: 5000 }).catch(() => {});
  assert.deepEqual(await onRoot(window), wanted);
};
const missingTokens = (window) => window.evaluate((tokens) => tokens.filter((t) => !getComputedStyle(document.documentElement).getPropertyValue(t).trim()), TOKENS);
const checked = (app, id) => app.evaluate(({ Menu }, i) => Menu.getApplicationMenu().getMenuItemById(i)?.checked ?? null, id);
// The themes ticked anywhere under View, Theme, once every menu there has been asked to show, as opening it asks.
const ticked = (app) => app.evaluate(({ Menu }) => {
  const all = (menu) => { menu._menuWillShow?.(); return menu.items.flatMap((item) => [item, ...(item.submenu ? all(item.submenu) : [])]); };
  return all(Menu.getApplicationMenu().items.flatMap((m) => m.submenu?.items ?? []).find((i) => i.label === 'Theme').submenu).filter((i) => i.checked && /^theme-/.test(i.id ?? '')).map((i) => i.id);
});
const set = (window, changes) => window.evaluate(async (c) => { await window.rtPress.saveAppSettings(c); }, changes);

// A book on screen, with its checks open, so there is real text of every kind to measure.
async function withBook(window) {
  await window.click('#import');
  await window.waitForSelector('#chapters li');
  await window.click('#build');
  await window.waitForSelector('#results-title:has-text("Ready to save")', { timeout: 120000 });
  await window.waitForFunction(() => document.getElementById('page-right').naturalWidth > 0);
  // The Interior tab with every group open holds the most kinds of text and box; its tabs show both states of a tab.
  await interiorTab(window, ...GROUPS);
  await window.evaluate(() => { for (const id of ['checks-box', 'turns-box']) document.getElementById(id).open = true; });
}

// Every theme with every look, with and without the colour-safe colours, chosen from the menus. Returns what fell short.
async function matrix(app, window, offered, { except = [], windows = [], hinted = false, card = false } = {}) {
  const short = [];
  let combinations = 0;
  for (const entry of offered.themes) {
    const { id: theme } = entry;
    if (except.includes(theme)) continue;
    // The themes added since the shared ten are asked for a margin, as the suite asks: 4.7 to 1 where 4.5 would pass.
    const margin = entry.group && entry.group !== offered.groups?.[0]?.id ? 0.2 : 0;
    // Said as it goes: with every theme and look this takes a long while, and a run that stops should say how far it got.
    console.log(`themes: measuring ${theme}; ${combinations} combinations done, ${short.length} short so far`);
    await command(window, `theme-${theme}`);
    for (const { id: look } of offered.looks) {
      if (offered.looks.length > 1) await command(window, `look-${look}`);
      for (const safe of offered.colorSafe ? [false, true] : [false]) {
        if (offered.colorSafe && (await checked(app, 'color-safe')) !== safe) await command(window, 'color-safe');
        const drawn = effectiveLook(look, entry, offered.looks);
        const where = `${theme}, ${look}${safe ? ', colour-safe' : ''}`;
        await rootIs(window, theme, drawn, safe);
        assert.deepEqual(await missingTokens(window), [], `${where}: the theme defines every token`);
        const found = await measureContrast(app, window, { margin });
        assert.ok(found.measured > 60, `${where}: ${found.measured} pieces of text and icons measured`);
        short.push(...found.failures.map((f) => `${where}: ${f}`));
        combinations += 1;

        // The suite's update card, over the same page, in the same theme and look.
        if (card) {
          const tell = (status) => app.evaluate(({ BrowserWindow }, x) => { BrowserWindow.getAllWindows()[0].webContents.send('press:update', x); }, status);
          await tell({ state: 'ready', version: '9.9.9' });
          await window.waitForSelector('.rt-update-notice:visible');
          const solid = await window.evaluate(() => getComputedStyle(document.querySelector('.rt-update-notice')).backgroundColor);
          if (/^rgba\(.*, 0\)$|^rgba\(.*, 0?\.\d+\)$/.test(solid)) short.push(`${where}: the update card is see-through (${solid})`);
          // The card alone: the page beside it is measured in every other pass, and what peeks out round the card's shadow is not the card's.
          const only = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.insertCSS('body > *:not(.rt-update-notice) { visibility: hidden !important; }'));
          const measured = await measureContrast(app, window, { margin });
          await app.evaluate(({ BrowserWindow }, key) => BrowserWindow.getAllWindows()[0].webContents.removeInsertedCSS(key), only);
          assert.ok(measured.measured >= 3, `${where}: the card's words and buttons were measured (${measured.measured})`);
          short.push(...measured.failures.map((f) => `${where}, update card: ${f}`));
          await tell({ state: 'idle' });
          await window.waitForSelector('.rt-update-notice', { state: 'hidden' });
        }

        // Preferences and the theme button's pop-up are chrome too.
        if (!safe) {
          await command(window, 'preferences');
          await visible(window, '#preferences');
          // Preferences shows a section at a time, so each is measured.
          for (const tab of ['general', 'appearance', 'updates', 'link']) {
            await window.click(`#prefs-tab-${tab}`);
            short.push(...(await measureWholeDialog(app, window, margin)).map((f) => `${where}, Preferences ${tab}: ${f}`));
          }
          if (hinted) {
            const wanted = drawn === 'metallic' && !entry.flat ? 'soft' : 'muted';
            // In a theme where the two tokens are one colour, either name fits.
            for (const colour of await hintColours(window)) if (!colour.split('=').includes(wanted)) short.push(`${where}, Preferences: a hint is ${colour}, not ${wanted}`);
          }
          await window.click('#prefs-done');
          await gone(window, '#preferences');
          for (const [name, open, close] of hinted ? HINTED : []) {
            await open(window);
            await new Promise((resolve) => setTimeout(resolve, 150));
            short.push(...(await measureWholeDialog(app, window, margin)).map((f) => `${where}, ${name}: ${f}`));
            await close(window);
          }
          await window.click('#btn-theme');
          await visible(window, '#theme-menu');
          short.push(...(await measureContrast(app, window, { margin })).failures.map((f) => `${where}, theme pop-up: ${f}`));
          await window.keyboard.press('Escape');
          await window.waitForSelector('#theme-menu', { state: 'hidden' });
          // And the app's other windows, where they're asked for.
          for (const name of windows) {
            await command(window, name);
            await visible(window, 'dialog[open]');
            await new Promise((resolve) => setTimeout(resolve, 150));
            short.push(...(await measureContrast(app, window, { margin })).failures.map((f) => `${where}, ${name}: ${f}`));
            await window.keyboard.press('Escape');
            await gone(window, 'dialog[open]');
          }
        }
      }
    }
  }
  return { short, combinations };
}

// The small grey words in Press's dialogs (.hint). A dialog taller than the window is measured at its top and again scrolled
// to its foot, so that none is passed over for being out of sight.
async function measureWholeDialog(app, window, margin = 0) {
  const failures = (await measureContrast(app, window, { margin })).failures;
  const scrolled = await window.evaluate(() => {
    const dialog = [...document.querySelectorAll('dialog[open]')].at(-1);
    dialog.scrollTop = dialog.scrollHeight;
    return dialog.scrollTop > 0;
  });
  return scrolled ? [...new Set([...failures, ...(await measureContrast(app, window, { margin })).failures])] : failures;
}

// The colour a dialog's hints are given. The suite's themes set them one step stronger in Metallic (a rule for the name
// .hint, from recon-theme v0.2.0); everywhere else they keep Press's own, the quietest.
const hintColours = (window) => window.evaluate(() => {
  const dialog = [...document.querySelectorAll('dialog[open]')].at(-1);
  const probe = dialog.appendChild(document.createElement('i'));
  const token = (name) => {
    probe.style.color = `var(${name})`;
    return getComputedStyle(probe).color;
  };
  const named = { soft: token('--text-soft'), muted: token('--muted') };
  probe.remove();
  return [...new Set([...dialog.querySelectorAll('.hint')].map((hint) => Object.keys(named).filter((key) => named[key] === getComputedStyle(hint).color).join('=') || getComputedStyle(hint).color))];
});

// Press's other dialogs with hints in them: a page being edited, and a design being saved as a theme.
const HINTED = [
  ['the page editor', async (window) => {
    await command(window, 'book-pages');
    await window.click('#pages-list li[data-kind="chapter"] .page-edit');
    await visible(window, '#page-editor');
  }, async (window) => {
    await window.click('#edit-cancel');
    await gone(window, '#page-editor');
    await window.click('#pages-done');
    await gone(window, '#pages');
  }],
  ['Save as my theme', async (window) => {
    await interiorTab(window);
    await window.click('#theme-save');
    await visible(window, '#theme-saving');
  }, async (window) => {
    await window.click('#theme-save-no');
    await gone(window, '#theme-saving');
  }],
];

// Colours of a person's own, as near as Press lets them come to unreadable: the dimmest panel it takes with white words and the
// darkest with black, a button colour with little to spare and one that looks black on, over backgrounds at both ends; and a
// button colour alone, on the theme's own panels.
const OWN = [
  { panel: '#5c5c5c', accent: '#2b8a3e', background: '#000000' },
  { panel: '#808080', accent: '#ffff00', background: '#ffffff' },
  { accent: '#c2255c' },
  { background: '#000000' },
];

const styleOf = (window, selector, property) => window.evaluate(([s, p]) => getComputedStyle(document.querySelector(s)).getPropertyValue(p).trim(), [selector, property]);
const styleIs = async (window, selector, property, wanted) => {
  await window.waitForFunction(([s, p, v]) => getComputedStyle(document.querySelector(s)).getPropertyValue(p).trim() === v, [selector, property, wanted], { timeout: 5000 }).catch(() => {});
  assert.equal(await styleOf(window, selector, property), wanted, `${selector} ${property}`);
};
const savedFiles = () => (fs.existsSync(path.join(shared, 'themes')) ? fs.readdirSync(path.join(shared, 'themes')) : []);
const savedNames = (window) => window.locator('#brand-saved option').allTextContents();
const drag = (window, selector, value) => window.$eval(selector, (input, v) => { input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })); }, value);

// Customize theme, from the theme button and Preferences: colours and fonts, what is refused, saving, loading and deleting.
async function customizing(app, window, pick) {
  // The sweep before this leaves the colour-safe colours on.
  if (await checked(app, 'color-safe')) await command(window, 'color-safe');
  await command(window, 'theme-light');
  await command(window, 'look-solid');
  await rootIs(window, 'light', 'solid');
  const chrome = () => styleOf(window, '.toolbar', '--chrome');
  const plain = await chrome();
  await window.click('#btn-theme');
  await visible(window, '#theme-menu');
  assert.equal(await window.textContent('#btn-customize'), 'Customize colours & fonts…');
  await window.click('#btn-customize');
  await visible(window, '#customize');
  assert.equal(await window.textContent('#customize-title'), 'Customize theme');
  assert.deepEqual(await window.locator('#customize .pop-label').allTextContents(), ['Accent colour', 'Panel colour', 'Background colour']);
  assert.deepEqual(await unnamed(window), []);

  await window.click('#panel-swatches button[data-color="#12355b"]');
  await styleIs(window, '.toolbar', '--chrome', '#12355b');
  assert.equal(await window.getAttribute('#panel-swatches button[data-color="#12355b"]', 'aria-pressed'), 'true');
  // A panel that can't be read under every look is refused, and the one on the window stays.
  await drag(window, '#panel-custom', '#666666');
  await textIs(window, '#brand-problem', /can’t be read under every look/);
  assert.equal(await window.textContent('#brand-problem'), PANEL_REFUSED);
  assert.equal(await chrome(), '#12355b');
  assert.equal(await window.inputValue('#panel-custom'), '#12355b', 'the picker goes back to the colour in use');
  await window.click('#accent-swatches button[data-color="#c2255c"]');
  await styleIs(window, '#build', 'background-color', 'rgb(194, 37, 92)');
  assert.equal(await window.isVisible('#brand-problem'), false);
  await window.fill('#brand-bodyFont', 'Georgia');
  await window.waitForFunction(() => getComputedStyle(document.body).fontFamily.startsWith('Georgia'));

  // High Contrast keeps its own colours.
  await command(window, 'theme-contrast');
  await rootIs(window, 'contrast', 'solid');
  assert.notEqual(await chrome(), '#12355b');
  assert.notEqual(await styleOf(window, '#build', 'background-color'), 'rgb(194, 37, 92)');
  await command(window, 'theme-light');
  await styleIs(window, '.toolbar', '--chrome', '#12355b');

  // Saved once, in the suite's shared folder.
  const before = savedFiles().length;
  await window.fill('#brand-name', 'Harbour');
  await window.click('#brand-save');
  await window.waitForSelector('#brand-saved option', { state: 'attached' });
  assert.deepEqual(await savedNames(window), ['Harbour']);
  assert.equal(savedFiles().length, before + 1);
  await window.click('#brand-reset');
  await styleIs(window, '.toolbar', '--chrome', plain);
  assert.equal(await window.inputValue('#brand-bodyFont'), '');
  await window.click('#brand-use');
  await styleIs(window, '.toolbar', '--chrome', '#12355b');
  await window.waitForFunction(() => document.getElementById('brand-bodyFont').value === 'Georgia');

  // From a file: a good one is kept and put on, a bad one is refused and nothing changes.
  const give = (name, data) => {
    const file = path.join(base, `${name}.json`);
    fs.writeFileSync(file, JSON.stringify({ kind: 'recon-towers-theme', format: 1, name, ...data }));
    fs.writeFileSync(pick, file);
  };
  give('Moss', { panel: '#14432f' });
  await window.click('#brand-load');
  await styleIs(window, '.toolbar', '--chrome', '#14432f');
  assert.deepEqual(await savedNames(window), ['Harbour', 'Moss']);
  give('Fog', { panel: '#777777' });
  await window.click('#brand-load');
  await textIs(window, '#brand-problem', /That theme’s panel colour can’t be read under every look/);
  assert.deepEqual([await savedNames(window), await chrome(), savedFiles().length], [['Harbour', 'Moss'], '#14432f', before + 2]);
  await window.selectOption('#brand-saved', { label: 'Moss' });
  await window.click('#brand-delete');
  await window.waitForFunction(() => document.querySelectorAll('#brand-saved option').length === 1);
  assert.equal(savedFiles().length, before + 1);
  await window.click('#brand-reset');
  await styleIs(window, '.toolbar', '--chrome', plain);
  await window.click('#brand-done');
  await gone(window, '#customize');

  // Preferences leads to it too, and so does the menu.
  await command(window, 'preferences');
  await visible(window, '#preferences');
  await window.click('#prefs-tab-appearance');
  assert.equal(await window.textContent('#prefs-customize'), 'Customize Theme…');
  await window.click('#prefs-customize');
  await visible(window, '#customize');
  await window.click('#brand-done');
  await gone(window, '#customize');
  await window.click('#prefs-done');
  await gone(window, '#preferences');
  assert.equal(await app.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById('customize-theme')?.label), 'Customize Theme…');
}

// The window in those colours, under every look, in a light theme, a dark one and one with coloured panels.
async function ownColours(app, window, offered) {
  const some = { ...offered, themes: offered.themes.filter((t) => ['light', 'dark', 'blue'].includes(t.id)), colorSafe: false };
  const short = [];
  let combinations = 0;
  for (const brand of OWN) {
    await set(window, { brand });
    const found = await matrix(app, window, some, { windows: ['customize-theme'] });
    short.push(...found.short.map((line) => `${JSON.stringify(brand)} ${line}`));
    combinations += found.combinations;
  }
  await set(window, { brand: {} });
  assert.deepEqual(short, [], 'colours of a person’s own that Press takes meet WCAG AA with every look');
  console.log(`themes: ${OWN.length} sets of own colours passed, ${combinations} combinations`);
}

async function fixtureThemes(chapters) {
  const folder = themesCopy('themes');
  const offered = readSharedTheme(folder);
  assert.equal(offered.state, 'ready', offered.reason);
  const own = { RTPRESS_THEME_DIR: folder, RTPRESS_TEST_PICK_FOLDER: chapters, RTPRESS_USER_DATA: path.join(base, 'themed-profile') };
  let app = await launch(own);
  try {
    const { window, errors } = await opened(app);
    // Said in the log, so a difference between the test machines can be seen there.
    console.log(`themes: this machine itself asks for ${await window.evaluate(() => ['(prefers-reduced-transparency: reduce)', '(prefers-contrast: more)', '(forced-colors: active)'].filter((q) => matchMedia(q).matches).join(', ') || 'none of less transparency, more contrast or forced colours')}`);
    const system = await systemSettings(window);
    await visible(window, '#tour-welcome');
    await window.click('#tour-not-now');

    // Auto follows the system: Paper in light, Night in dark.
    await rootIs(window, 'light', 'solid');
    await system({ scheme: 'dark' });
    await rootIs(window, 'dark', 'solid');
    assert.equal(await window.evaluate(() => getComputedStyle(document.documentElement).colorScheme), 'dark', 'the system\'s own parts follow the theme');
    await system();
    await rootIs(window, 'light', 'solid');
    await withBook(window);

    // The theme button, in the suite's words.
    assert.deepEqual([await window.getAttribute('#btn-theme', 'title'), await window.textContent('#btn-theme'), await window.isVisible('#btn-theme span')], ['Theme & layout', 'Theme', true]);
    await window.click('#btn-theme');
    await visible(window, '#theme-menu');
    // The suite's one picker (recon-theme v0.7.0): colours, look and, where the theme carries them, typefaces, each its own section.
    const row = (section) => window.locator(`#theme-menu [data-sec="${section}"] [role="radio"] .rt-name`);
    assert.deepEqual(await row('mode').allTextContents(), ['Light', 'Dark', 'Auto']);
    assert.deepEqual(await row('colours').allTextContents(), ['Paper', 'High Contrast', 'Unreadable']);
    assert.deepEqual(await window.locator('#theme-menu [data-sec="colours"] .rt-group').allTextContents(), ['The shared ten', 'More light themes'], 'each group of themes has its heading');
    assert.equal(await window.locator('#theme-menu [data-sec="colours"] .rt-chip').count(), 3, 'every family shows its colours');
    assert.deepEqual(await row('looks').allTextContents(), ['Solid', 'Metallic', 'Glass']);
    assert.equal(await window.locator('#theme-menu [data-sec="fonts"]').count(), 0, 'the made-up themes carry no typefaces, so there is no section for them');
    assert.equal(await window.getAttribute('#theme-menu [role="radio"][data-value="auto"]', 'aria-checked'), 'true');
    assert.deepEqual(await unnamed(window), []);
    await window.click('#theme-menu [role="radio"][data-value="dark"]');
    await rootIs(window, 'dark', 'solid');
    assert.equal(await window.getAttribute('#theme-menu [role="radio"][data-value="dark"]', 'aria-checked'), 'true');
    assert.equal(await window.evaluate(() => document.activeElement?.dataset.value), 'dark', 'the keyboard stays where it was');
    await window.click('#theme-menu [role="radio"][data-value="metallic"]');
    await rootIs(window, 'dark', 'metallic');
    await window.check('#pop-colorsafe');
    await rootIs(window, 'dark', 'metallic', true);
    await window.keyboard.press('Escape');
    await window.waitForSelector('#theme-menu', { state: 'hidden' });

    // The menus and Preferences show the same choices.
    assert.deepEqual([await checked(app, 'theme-dark'), await checked(app, 'look-metallic'), await checked(app, 'color-safe')], [true, true, true]);
    assert.deepEqual(await ticked(app), ['theme-dark'], 'one theme is ticked, in whatever part of the menu');
    await command(window, 'preferences');
    await visible(window, '#preferences');
    await window.click('#prefs-tab-appearance');
    const on = (value) => window.getAttribute(`#prefs-appearance [role="radio"][data-value="${value}"]`, 'aria-checked');
    assert.deepEqual([await on('dark'), await on('metallic'), await window.isChecked('#pref-colorsafe')], ['true', 'true', true]);
    assert.deepEqual(await window.locator('#prefs-appearance [data-sec="colours"] [role="radio"] .rt-name').allTextContents(), ['Paper', 'High Contrast', 'Unreadable']);
    assert.deepEqual(await window.locator('#prefs-appearance [data-sec="colours"] .rt-group').allTextContents(), ['The shared ten', 'More light themes']);
    await window.click('#prefs-appearance [role="radio"][data-value="light"]');
    await window.click('#prefs-appearance [role="radio"][data-value="glass"]');
    await window.uncheck('#pref-colorsafe');
    await rootIs(window, 'light', 'glass');
    await window.click('#prefs-done');
    await gone(window, '#preferences');
    assert.deepEqual([await checked(app, 'theme-light'), await checked(app, 'look-glass'), await checked(app, 'color-safe')], [true, true, false]);

    // The page in the preview stays plain paper in every theme and look.
    await command(window, 'theme-dark');
    await rootIs(window, 'dark', 'glass');
    assert.equal(await window.evaluate(() => getComputedStyle(document.getElementById('page-right')).backgroundColor), 'rgb(255, 255, 255)');

    // What switches a look off: High Contrast, forced colours, more contrast, and for Glass, less transparency.
    await command(window, 'theme-contrast');
    await rootIs(window, 'contrast', 'solid');
    await command(window, 'theme-light');
    await rootIs(window, 'light', 'glass');
    await system({ contrast: 'more' });
    await rootIs(window, 'light', 'solid');
    await system({ transparency: 'reduce' });
    await rootIs(window, 'light', 'solid');
    await command(window, 'look-metallic');
    await rootIs(window, 'light', 'metallic'); // less transparency has nothing against brushed metal
    await system({ forced: 'active' });
    await rootIs(window, 'light', 'solid');
    await system();
    await rootIs(window, 'light', 'metallic');

    // Contrast, on the real text, in every theme with every look. The theme that can't be read is left for last, and must fail.
    const readable = await matrix(app, window, offered, { except: ['unreadable'], card: true });
    assert.deepEqual(readable.short, [], 'every readable theme meets WCAG AA with every look');
    assert.equal(readable.combinations, 3 * 3 * 2);
    // And again on a small screen, where the dialogs scroll.
    await smallWindow(app);
    const small = await matrix(app, window, { ...offered, themes: offered.themes.filter((t) => ['light', 'dark'].includes(t.id)) });
    assert.deepEqual(small.short, [], 'and on a small screen');

    await command(window, 'theme-unreadable');
    await command(window, 'look-metallic');
    await rootIs(window, 'unreadable', 'metallic', await checked(app, 'color-safe'));
    const bad = await measureContrast(app, window);
    assert.ok(bad.failures.length > 3, `the measurement catches a theme that can't be read: ${bad.failures.length} caught`);

    // In another language, the picker's words are translated.
    await command(window, 'theme-system');
    await command(window, 'preferences');
    await window.selectOption('#pref-language', 'es');
    await textIs(window, '#prefs-title', /^Preferencias$/);
    await window.click('#prefs-tab-appearance');
    assert.deepEqual(await window.locator('#prefs-appearance [data-sec="colours"] [role="radio"] .rt-name').allTextContents(), ['Papel', 'Alto contraste', 'Unreadable']);
    assert.deepEqual(await window.locator('#prefs-appearance [data-sec="mode"] [role="radio"] .rt-name').allTextContents(), ['Claro', 'Oscuro', 'Automático']);
    assert.deepEqual(await window.locator('#prefs-appearance [data-sec="colours"] .rt-group').allTextContents(), ['Los diez comunes', 'Más temas claros']);
    await window.click('#prefs-done');
    await window.click('#btn-theme');
    await textIs(window, '#theme-menu [data-sec="colours"] h3', /^Colores$/);
    assert.deepEqual(await row('looks').allTextContents(), ['Sólido', 'Metálico', 'Cristal']);
    assert.deepEqual((await window.evaluate(() => window.rtPressUntranslated())).filter((t) => t !== 'Unreadable'), [], 'nothing was left in English');
    await window.keyboard.press('Escape');
    await set(window, { language: 'en', theme: 'dark', mode: 'dark', surface: 'metallic', colorSafe: true });
    assert.deepEqual(errors, [], 'the window reported no errors');
  } finally {
    await app.close();
  }

  // Open again: the choices are kept.
  app = await launch(own);
  try {
    const { window, errors } = await opened(app);
    await rootIs(window, 'dark', 'metallic', true);
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }

  // A copy changed after its lock was written is refused whole, and the window says so.
  const tampered = themesCopy('tampered');
  fs.appendFileSync(path.join(tampered, 'theme.css'), ':root { --text: red; }\n');
  app = await launch({ ...own, RTPRESS_THEME_DIR: tampered });
  try {
    const { window, errors } = await opened(app);
    await rootIs(window, null);
    // What is left is the choice there is without the suite's themes: the system's light or dark.
    assert.equal(await app.evaluate(({ Menu }) => Boolean(Menu.getApplicationMenu().getMenuItemById('theme-contrast'))), false, 'none of the refused themes is in the menu');
    assert.match(await window.textContent('#bars'), /The suite’s themes weren’t loaded\.theme\.css does not match theme\.lock/);
    assert.notEqual(await window.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--text').trim()), 'red', 'none of it reached the window');
    await command(window, 'preferences');
    await visible(window, '#preferences');
    await window.click('#prefs-tab-appearance');
    assert.match(await window.textContent('#themes-state'), /theme\.css does not match theme\.lock/);
    assert.deepEqual(await window.locator('#pref-theme option').allTextContents(), ['Follow System', 'Paper', 'Night']);
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
  console.log('themes: the plumbing passed with the made-up themes');
}

// The typefaces: one that comes with the theme, and one a person adds (a made-up copy of a bundled one under another name, and a text
// file that only claims to be a font). Nothing of a person's own is used.
async function typefaces(window, profile) {
  const bodyFont = () => window.evaluate(() => [document.documentElement.dataset.font ?? null, getComputedStyle(document.body).fontFamily.split(',')[0].replaceAll('"', '')]);
  const saved = () => window.evaluate(async () => (await window.rtPress.appearance()).settings.font);
  const open = async () => { await window.click('#btn-theme'); await visible(window, '#theme-menu'); };
  const radio = (value) => `#theme-menu [data-sec="fonts"] [role="radio"][data-value="${value}"]`;
  await open();
  await window.click(radio('lexend'));
  await window.waitForFunction(() => document.documentElement.dataset.font === 'lexend');
  assert.deepEqual(await bodyFont(), ['lexend', 'Lexend'], 'the whole window is set in the typeface chosen');
  assert.equal(await window.evaluate(() => document.fonts.check('16px Lexend')), true, 'and it was loaded from the app\'s own files');
  assert.equal(await saved(), 'lexend');
  await window.click(radio('theme'));
  await window.waitForFunction(() => !document.documentElement.dataset.font);
  assert.equal(await saved(), 'theme');

  // A font a person adds is kept in the app's own data folder, put back when the window is opened again, and can be taken away.
  const mine = path.join(base, 'Test Face.woff2');
  fs.copyFileSync(path.join(FOLDER, 'fonts', 'inter', 'inter-latin-wght-normal.woff2'), mine);
  const fake = path.join(base, 'Not A Font.ttf');
  fs.writeFileSync(fake, 'this is only text');
  const kept = path.join(profile, 'fonts');
  await window.setInputFiles('#theme-menu .rt-file', fake);
  await window.waitForSelector('#theme-menu .rt-error:not([hidden])');
  assert.equal(fs.existsSync(path.join(kept, 'Not A Font.ttf')), false, 'a file that is not a font is not kept');
  await window.setInputFiles('#theme-menu .rt-file', mine);
  await window.waitForFunction(() => document.documentElement.dataset.font === 'user');
  assert.equal(fs.existsSync(path.join(kept, 'Test Face.woff2')), true, 'the font is kept in the data folder');
  assert.deepEqual(await bodyFont(), ['user', 'Test Face']);
  assert.equal(await saved(), 'user:Test Face.woff2');
  assert.match(await window.textContent('#theme-menu .rt-userfonts'), /Test Face/);
  await window.keyboard.press('Escape');
  await window.reload();
  await window.waitForSelector('body[data-state="ready"]');
  if (await window.isVisible('#tour-not-now')) await window.click('#tour-not-now');
  await window.waitForFunction(() => document.documentElement.dataset.font === 'user');
  assert.deepEqual(await bodyFont(), ['user', 'Test Face'], 'put back when the app is opened again');
  await open();
  await window.click('#theme-menu .rt-remove');
  await window.waitForFunction(() => !document.documentElement.dataset.font);
  assert.equal(fs.existsSync(path.join(kept, 'Test Face.woff2')), false, 'taking it away removes the file');
  assert.equal(await saved(), 'theme');
  await window.keyboard.press('Escape');
}

// The suite's own themes, when this build carries them.
async function suiteThemes(chapters) {
  const offered = readSharedTheme(FOLDER);
  if (offered.state === 'absent') {
    console.log('themes: NOT MEASURED, this build carries no shared themes file yet (src/theme)');
    return;
  }
  assert.equal(offered.state, 'ready', `src/theme was refused: ${offered.reason}`);
  const pick = path.join(base, 'pick-theme');
  const app = await launch({ RTPRESS_TEST_PICK_FOLDER: chapters, RTPRESS_TEST_PICK_THEME: pick, RTPRESS_USER_DATA: path.join(base, 'suite-profile') });
  try {
    const { window, errors } = await opened(app);
    await systemSettings(window);
    await visible(window, '#tour-welcome');
    await window.click('#tour-not-now');
    await withBook(window);
    // The book theme's settings are shown in full, so their words are measured too.
    await window.evaluate(() => { for (const id of ['openers-box', 'rules-box']) document.getElementById(id).open = true; });
    // A change of design brings a quick preview and the note about it, which is then measured in every theme with the rest.
    await window.evaluate(() => {
      const mark = document.getElementById('scene-break');
      mark.value = '~ ~';
      mark.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await new Promise((resolve) => setTimeout(resolve, 900));
    await textIs(window, '#preview-note', /^A quick preview/);
    await window.waitForFunction(() => document.getElementById('page-right').naturalWidth > 0);
    // The picker holds the whole list under its headings, and a theme chosen far down it stays in sight there.
    await window.click('#btn-theme');
    await visible(window, '#theme-menu');
    assert.equal(await window.locator('#theme-menu [data-sec="mode"] [role="radio"]').count(), 3);
    assert.equal(await window.locator('#theme-menu [data-sec="colours"] [role="radio"]').count(), offered.families.length);
    assert.deepEqual(await window.locator('#theme-menu [data-sec="colours"] .rt-group').allTextContents(), offered.groups.filter((g) => offered.families.some((f) => f.group === g.id)).map((g) => g.label));
    assert.deepEqual(await window.locator('#theme-menu [data-sec="looks"] [role="radio"]').count(), offered.lists.looks.looks.length);
    assert.equal(await window.locator('#theme-menu [data-sec="fonts"] [role="radio"]').count(), offered.lists.fonts.defaults.length + 1 + offered.lists.fonts.families.length, 'the app\'s three, the theme\'s own and the six that come with the theme');
    // A family far down the list; the system is light here, so its light theme is what shows.
    const family = offered.families.at(-1);
    const last = family.light;
    await window.click(`#theme-menu [data-sec="colours"] [role="radio"][data-value="${family.id}"]`);
    await rootIs(window, last, 'solid');
    // The pop-up's heading stays and its body is the one box that scrolls, and a choice made far down leaves the
    // pop-up where it was.
    assert.deepEqual(await window.evaluate(() => [...document.querySelectorAll('#theme-menu *')].filter((e) => ['auto', 'scroll'].includes(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1).map((e) => e.className || e.tagName)), ['rt-themepop-body'], 'only the pop-up\'s body scrolls');
    assert.equal(await window.evaluate((id) => {
      const menu = document.querySelector('#theme-menu').getBoundingClientRect();
      const button = document.querySelector(`#theme-menu [data-sec="colours"] [role="radio"][data-value="${id}"]`).getBoundingClientRect();
      return button.top >= menu.top - 1 && button.bottom <= menu.bottom + 1;
    }, family.id), true, 'the chosen theme is in sight in the pop-up');
    await window.keyboard.press('Escape');
    await window.waitForSelector('#theme-menu', { state: 'hidden' });
    assert.deepEqual(await ticked(app), [`theme-${last}`]);
    const all = await matrix(app, window, offered, { windows: ['help-center', 'go-to', 'about', 'book-pages'], hinted: true });
    assert.deepEqual(all.short, [], 'every one of the suite\'s themes meets WCAG AA with every look');
    await customizing(app, window, pick);
    await ownColours(app, window, offered);
    // Last: it reloads the window, which closes the panels and takes away the note that the contrast passes above measure.
    await typefaces(window, path.join(base, 'suite-profile'));
    assert.deepEqual(errors, [], 'the window reported no errors');
    console.log(`themes: ${offered.source} ${offered.tag} passed, ${all.combinations} combinations`);
  } finally {
    await app.close();
  }
}

(async () => {
  const chapters = madeUpChapters();
  try {
    // A packaged app reads only the themes it was built with, so the made-up ones are for a run from the source.
    if (!packaged) await fixtureThemes(chapters);
    await suiteThemes(chapters);
  } finally {
    fs.rmSync(base, { recursive: true, force: true, maxRetries: 5 });
    fs.rmSync(chapters, { recursive: true, force: true, maxRetries: 5 });
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
