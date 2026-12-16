'use strict';
// Customize Theme: what a theme may hold, which panel colours are refused, the theme file, and the folder the saved ones are
// kept in. How they look and read in the window is measured in test/e2e/theme.e2e.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const { AppSettings } = require('../src/main/app-settings');
const { SharedThemes } = require('../src/main/press/shared-themes');
const custom = require('../src/shared/custom-theme');
const { createTranslator } = require('../src/shared/i18n');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rtpress-custom-test-'));
test.after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5 }));
const suite = () => import(pathToFileURL(path.join(__dirname, '..', 'src', 'theme', 'brand.js')).href);

const file = (data) => JSON.stringify({ kind: 'recon-towers-theme', format: 1, name: 'Harbour', ...data });

test('the settings keep colours written #rrggbb and plain font names, and nothing else', () => {
  assert.deepEqual(custom.cleanBrand({ accent: '#C2255C', panel: 'red', background: '#123', bodyFont: ' Georgia"; } body { x ', headingFont: 7, stylesheet: '/home/someone/house.css' }), {
    accent: '#c2255c', panel: '', background: '', bodyFont: 'Georgia body x', headingFont: '7', codeFont: '',
  });
  assert.deepEqual(custom.cleanBrand(null), custom.EMPTY);
  assert.equal(custom.hasBrand(custom.EMPTY), false);
});

test('a panel colour is refused where its words would not read under every look', () => {
  // White words need 6.5 to 1 on the flat colour, black ones 5.3.
  for (const hex of ['#5c5c5c', '#808080', '#000000', '#ffffff', '#e8590c']) assert.equal(custom.panelReads(hex), true, hex);
  for (const hex of ['#5e5e5e', '#666666', '#757575', '#7c7c7c', '#2b8a3e', '#3b5bdb', '#c2255c']) assert.equal(custom.panelReads(hex), false, hex);
  assert.equal(custom.cleanBrand({ panel: '#666666', accent: '#666666' }).panel, '', 'a refused panel is not kept');
  assert.equal(custom.cleanBrand({ panel: '#666666', accent: '#666666' }).accent, '#666666', 'the rest is');
});

test('every panel colour the suite offers is one Press takes, and the ink is the one brand.js writes', async () => {
  const brand = await suite();
  for (const panel of brand.PANELS) assert.equal(custom.panelReads(panel), true, panel);
  const steps = ['00', '33', '55', '66', '77', '80', '99', 'cc', 'ff'];
  for (const r of steps) for (const g of steps) for (const b of steps) {
    const hex = `#${r}${g}${b}`;
    const ink = custom.inkOn(hex).ink === 'white' ? '#ffffff' : '#000000';
    assert.equal(brand.panelTokens(hex).heading, ink, hex);
  }
});

test('Press adds only what its window needs, and nothing for a theme left alone', () => {
  assert.equal(custom.pressCss({}), '');
  assert.match(custom.pressCss({ panel: '#12355b' }), /data-surface\]:not\(\[data-surface="solid"\]\) :is\(\.toolbar, \.tabstrip, \.sidebar\) \{ --text: var\(--heading\)/);
  assert.match(custom.pressCss({ accent: '#2b8a3e' }), /:is\(\.tb-primary, \.big-btn\) \{ background: var\(--accent-fill/, 'little to spare: no gloss');
  assert.match(custom.pressCss({ accent: '#c2255c' }), /^[^\n]*:is\(button\.primary[^\n]*var\(--accent-fill\)[^\n]*\n/, 'enough to spare: the filled buttons take the colour, and the look draws them');
  assert.doesNotMatch(custom.pressCss({ accent: '#c2255c' }), /tb-primary/, 'enough to spare: the main button keeps its gloss');
  assert.match(custom.pressCss({ background: '#000000' }), /\[data-surface="glass"\] :is\(\.page, dialog, \.popover\)/);
  assert.match(custom.pressCss({ accent: '#2b8a3e' }), /\[data-surface="crystal"\] :is\(\.seg button\.active, \.row-selected\) \{ background: var\(--accent-fill\)/, 'Crystal: the chosen item is the accent, flat');
  assert.match(custom.pressCss({ background: '#000000' }), /\[data-surface="crystal"\] \{ --btn-base: var\(--accent\)/, 'Crystal: a background alone leaves the buttons the theme\u2019s accent');
  assert.doesNotMatch(custom.pressCss({ accent: '#2b8a3e', background: '#000000' }), /--btn-base/);
  assert.match(custom.pressCss({ bodyFont: 'Georgia', headingFont: 'Inter' }), /font-family: "Georgia"[\s\S]*h4\) \{ font-family: "Inter"/);
  for (const rule of custom.pressCss({ panel: '#12355b', accent: '#2b8a3e', background: '#000000' }).split('\n')) assert.match(rule, /:not\(\[data-theme="contrast"\]\)/, 'High Contrast keeps its own');
});

test('a theme file is read back as it was written', () => {
  const brand = { accent: '#c2255c', panel: '#12355b', headingFont: 'Inter' };
  const text = custom.writeThemeFile('  Harbour   lights ', brand);
  assert.deepEqual(JSON.parse(text), { kind: 'recon-towers-theme', format: 1, name: 'Harbour lights', ...brand });
  assert.deepEqual(custom.readThemeFile(`﻿${text}`), { name: 'Harbour lights', brand: custom.cleanBrand(brand) });
});

test('a theme file that is wrong is refused, and told why in all four languages', () => {
  const cases = [
    ['not json', /isn’t a theme file/],
    ['[]', /isn’t a theme file/],
    [JSON.stringify({ name: 'Harbour', accent: '#000000' }), /isn’t a theme file/],
    [file({ accent: '#000000', note: 'x'.repeat(5000) }), /isn’t a theme file/],
    [file({ format: 2, accent: '#000000' }), /doesn’t know/],
    [file({ accent: '#000000', stylesheet: 'body { display: none }' }), /more than colours and font names/],
    [file({ name: ' ', accent: '#000000' }), /no name/],
    [file({ accent: 'blue' }), /#rrggbb/],
    [file({ bodyFont: 'x"; } * { display: none' }), /font name/],
    [file({ panel: '#666666' }), /can’t be read under every look/],
    [file({}), /no colour and no font/],
  ];
  const messages = [custom.PANEL_REFUSED];
  for (const [text, why] of cases) {
    assert.throws(() => custom.readThemeFile(text), (error) => {
      assert.ok(error instanceof custom.ThemeFileError, error.stack);
      assert.match(error.message, why);
      messages.push(error.message);
      return true;
    });
  }
  for (const language of ['es', 'fr', 'de']) {
    const t = createTranslator(language);
    for (const message of messages) assert.notEqual(t(message), message, `${language}: ${message}`);
  }
});

test('saved themes are kept once, in themes/ in the shared folder', () => {
  const shared = path.join(scratch, 'shared');
  const themes = new SharedThemes(shared);
  assert.deepEqual(themes.list(), []);
  const first = themes.save('Harbour', { accent: '#c2255c' });
  assert.deepEqual(fs.readdirSync(path.join(shared, 'themes')), [`${first}.json`]);
  assert.equal(themes.save(' harbour ', { accent: '#0b7285' }), first, 'a name already used is that theme, saved again');
  assert.deepEqual(themes.list(), [{ id: first, name: 'harbour', brand: custom.cleanBrand({ accent: '#0b7285' }) }]);
  assert.throws(() => themes.save('', { accent: '#c2255c' }), /Give the theme a name/);
  assert.throws(() => themes.save('Nothing', { panel: '#666666' }), /Choose a colour or a font first/);
});

test('loading a file keeps it once, and never replaces a theme', () => {
  const themes = new SharedThemes(path.join(scratch, 'loading'));
  const mine = themes.save('Harbour', { accent: '#c2255c' });
  const given = path.join(scratch, 'given.json');
  fs.writeFileSync(given, file({ accent: '#c2255c' }));
  assert.equal(themes.load(given), mine, 'the same theme is not kept twice');
  fs.writeFileSync(given, file({ accent: '#0b7285' }));
  const other = themes.load(given);
  assert.notEqual(other, mine);
  assert.deepEqual(themes.list().map((t) => t.name), ['Harbour', 'Harbour (2)']);
  assert.equal(themes.load(given), other, 'nor is one kept under a number');
  fs.writeFileSync(given, file({ panel: '#666666' }));
  assert.throws(() => themes.load(given), /can’t be read under every look/);
  fs.writeFileSync(given, Buffer.alloc(10_000, 32));
  assert.throws(() => themes.load(given), /isn’t a theme file/);
  assert.equal(themes.list().length, 2);
});

test('what another program left in the folder is passed over, and never changed or deleted', () => {
  const themes = new SharedThemes(path.join(scratch, 'strangers'));
  const id = themes.save('Harbour', { accent: '#c2255c' });
  const left = { 'broken.json': '{', 'unreadable.json': file({ panel: '#666666' }), 'notes.txt': 'hello', 'UPPER.json': file({ accent: '#000000' }) };
  for (const [name, text] of Object.entries(left)) fs.writeFileSync(path.join(themes.folder, name), text);
  assert.deepEqual(themes.list().map((t) => t.id), [id]);
  for (const wrong of ['broken', 'unreadable', '../strangers/themes/notes', 'UPPER']) assert.throws(() => themes.remove(wrong), /no longer there/);
  themes.remove(id);
  assert.deepEqual(fs.readdirSync(themes.folder).sort(), Object.keys(left).sort());
  for (const [name, text] of Object.entries(left)) assert.equal(fs.readFileSync(path.join(themes.folder, name), 'utf8'), text, name);
});

test('app settings keep the person\'s colours and fonts, as a whole', () => {
  const dir = path.join(scratch, 'settings');
  const settings = new AppSettings(dir);
  assert.deepEqual(settings.values.brand, custom.EMPTY);
  settings.save({ brand: { accent: '#c2255c', bodyFont: 'Georgia' } });
  settings.save({ theme: 'sepia' });
  assert.deepEqual(new AppSettings(dir).values.brand, custom.cleanBrand({ accent: '#c2255c', bodyFont: 'Georgia' }));
  settings.save({ brand: 'blue' });
  assert.equal(settings.values.brand.accent, '#c2255c');
  settings.save({ brand: {} });
  assert.deepEqual(new AppSettings(dir).values.brand, custom.EMPTY);
});
