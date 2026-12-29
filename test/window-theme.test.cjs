'use strict';
// The window's themes: the loader that refuses a copy not matching its theme.lock, the script that takes a copy in, the rules for
// which theme and look are drawn, and the stylesheet's use of the suite's tokens. Everything runs on made-up themes; the suite's own
// are checked too once Press carries them.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { syncTheme } = require('../scripts/theme-copy.cjs');
const { menuTemplate } = require('../src/main/menu');
const { FOLDER, LOCK, readSharedTheme, writeLock } = require('../src/main/theme/loader');
const { createTranslator } = require('../src/shared/i18n');
const { SYSTEM_THEMES, TOKENS, effectiveLook, effectiveTheme, orderLooks, resolveTheme } = require('../src/shared/themes');

const root = path.join(__dirname, '..');
const fixture = path.join(__dirname, 'fixtures', 'theme');
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rtpress-theme-test-'));
test.after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5 }));

let made = 0;
function copy({ lock = true } = {}) {
  const folder = path.join(scratch, `copy-${made += 1}`);
  fs.cpSync(fixture, folder, { recursive: true });
  if (lock) writeLock(folder, { source: 'made up', tag: 'test' });
  return folder;
}
// Changes a copy's list of themes, and locks it again.
function relist(folder, change) {
  const file = path.join(folder, 'themes.json');
  const list = JSON.parse(fs.readFileSync(file, 'utf8'));
  change(list);
  fs.writeFileSync(file, JSON.stringify(list));
  writeLock(folder, { source: 'x', tag: 't' });
}
const readLock = (folder) => JSON.parse(fs.readFileSync(path.join(folder, LOCK), 'utf8'));
const writeJson = (folder, value) => fs.writeFileSync(path.join(folder, LOCK), JSON.stringify(value));

test('no themes at all is not a fault', () => {
  assert.deepEqual(readSharedTheme(path.join(scratch, 'not-there')), { state: 'absent' });
  const empty = path.join(scratch, 'empty');
  fs.mkdirSync(empty);
  assert.deepEqual(readSharedTheme(empty), { state: 'absent' });
});

test('a copy that matches its lock offers the themes its list names, in its order and under its headings', () => {
  const read = readSharedTheme(copy());
  assert.equal(read.state, 'ready', read.reason);
  assert.deepEqual([read.source, read.tag, read.colorSafe], ['made up', 'test', true]);
  assert.deepEqual(read.themes.map((t) => [t.id, t.label, t.group]), [['light', 'Paper', 'shared'], ['dark', 'Night', 'shared'], ['contrast', 'High Contrast', 'shared'], ['unreadable', 'Unreadable', 'light']]);
  assert.deepEqual(read.groups.map((g) => g.label), ['The shared ten', 'More light themes']);
  assert.deepEqual(read.looks.map((l) => l.id), ['solid', 'metallic', 'glass']);
  assert.ok(read.css.startsWith('/* theme.css */'), 'the themes come before the looks that build on them');
});

// Every way a copy can be wrong, with the reason the window gives.
const WRONG = [
  ['a changed file', (f) => fs.appendFileSync(path.join(f, 'looks.css'), ' '), 'looks.css does not match theme.lock'],
  ['an added file', (f) => fs.writeFileSync(path.join(f, 'extra.css'), 'a {}'), 'extra.css is not in theme.lock'],
  ['a missing file', (f) => fs.rmSync(path.join(f, 'looks.css')), 'looks.css is missing from the themes'],
  ['no lock', (f) => fs.rmSync(path.join(f, LOCK)), 'there is no theme.lock'],
  ['a lock that is not JSON', (f) => fs.writeFileSync(path.join(f, LOCK), '{'), 'theme.lock can’t be read'],
  ['a lock with parts left out', (f) => writeJson(f, { source: 'x', files: {} }), 'theme.lock is not complete'],
  ['a lock naming a file outside the folder', (f) => writeJson(f, { ...readLock(f), files: { '../escape.css': 'a'.repeat(64) } }), 'theme.lock lists something that is not a theme file'],
  ['a lock whose list was edited', (f) => { const lock = readLock(f); lock.files['looks.css'] = 'a'.repeat(64); writeJson(f, lock); }, 'theme.lock does not match its own list'],
  ['a file too large', (f) => { fs.writeFileSync(path.join(f, 'looks.css'), ' '.repeat(2 * 1024 * 1024 + 1)); writeLock(f, { source: 'x', tag: 't' }); }, 'looks.css is too large'],
  ['no stylesheet', (f) => { for (const name of fs.readdirSync(f)) fs.rmSync(path.join(f, name)); fs.writeFileSync(path.join(f, 'notes.json'), '{}'); writeLock(f, { source: 'x', tag: 't' }); }, 'it holds no stylesheet'],
  ['an import', (f) => { fs.appendFileSync(path.join(f, 'looks.css'), '@import "more.css";'); writeLock(f, { source: 'x', tag: 't' }); }, 'looks.css imports another file'],
  ['a call to the internet', (f) => { fs.appendFileSync(path.join(f, 'looks.css'), 'a { background: url("https://example.invalid/x.png"); }'); writeLock(f, { source: 'x', tag: 't' }); }, 'looks.css reaches for something outside itself'],
  ['no list of themes', (f) => { fs.rmSync(path.join(f, 'themes.json')); writeLock(f, { source: 'x', tag: 't' }); }, 'it holds no list of themes'],
  ['a list that is not JSON', (f) => { fs.writeFileSync(path.join(f, 'themes.json'), '{'); writeLock(f, { source: 'x', tag: 't' }); }, 'themes.json can’t be read'],
  ['a list of a later shape', (f) => relist(f, (list) => { list.version = 3; }), 'themes.json is a version RT Press doesn’t read'],
  ['a theme with a name that is not one', (f) => relist(f, (list) => { list.themes[0].id = 'Pa"per'; }), 'themes.json lists something that is not a theme'],
  ['a colour that is not one', (f) => relist(f, (list) => { list.themes[0].swatch.page = 'url(x)'; }), 'themes.json lists something that is not a theme'],
  ['a theme in no group of the list', (f) => relist(f, (list) => { list.themes[0].group = 'nowhere'; }), 'themes.json lists something that is not a theme'],
  ['a listed theme with no colours', (f) => relist(f, (list) => { list.themes[3].id = 'unwritten'; for (const f of list.families) for (const k of ['light', 'dark']) if (f[k] === 'unreadable') f[k] = 'unwritten'; }), 'unwritten is listed in themes.json and has no colours'],
];

for (const [what, damage, reason] of WRONG) {
  test(`${what} is refused, with the reason`, () => {
    const folder = copy();
    damage(folder);
    assert.deepEqual(readSharedTheme(folder), { state: 'refused', reason });
  });
}

test('every reason for refusing is said in every language', () => {
  for (const code of ['es', 'fr', 'de']) {
    const say = createTranslator(code);
    for (const reason of [...WRONG.map((w) => w[2]), 'looks.css is a link, not a file', 'it can’t be read (EACCES)']) assert.notEqual(say(reason), reason, `${code}: ${reason}`);
  }
});

test('a link is refused', { skip: process.platform === 'win32' && 'making a link needs a right Windows may not give' }, () => {
  const folder = copy();
  fs.symlinkSync(path.join(fixture, 'theme.css'), path.join(folder, 'linked.css'));
  assert.deepEqual(readSharedTheme(folder), { state: 'refused', reason: 'linked.css is a link, not a file' });
});

test('what stays inside the stylesheet is allowed: data, a part of itself, and a comment that mentions an import', () => {
  const folder = copy();
  fs.appendFileSync(path.join(folder, 'looks.css'), '/* @import "no"; url(https://example.invalid) */ a { background: url("data:image/png;base64,AA=="); mask: url(#shape); }');
  writeLock(folder, { source: 'x', tag: 't' });
  assert.equal(readSharedTheme(folder).state, 'ready');
});

test('the stylesheets are read with theme.css first and buttons.css last, whatever their names', () => {
  const folder = copy();
  fs.writeFileSync(path.join(folder, 'buttons.css'), '/* the buttons */ .x { color: red; }');
  fs.writeFileSync(path.join(folder, 'zzz.css'), '.y { color: red; }');
  writeLock(folder, { source: 'x', tag: 't' });
  const marks = [...readSharedTheme(folder).css.matchAll(/^\/\* ([a-z.]+) \*\/$/gm)].map((m) => m[1]);
  assert.equal(marks[0], 'theme.css');
  assert.equal(marks.at(-1), 'buttons.css');
  assert.ok(marks.indexOf('zzz.css') < marks.indexOf('buttons.css'));
});

// ---- the typefaces that come with the theme (recon-theme v0.7.0) ----

// A copy with one made-up typeface: fonts.css names its font.css, which names a font file beside it.
function withFonts(change = () => {}) {
  const folder = copy();
  fs.mkdirSync(path.join(folder, 'fonts', 'made'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'fonts', 'made', 'made.woff2'), 'wOF2 not a real font');
  fs.writeFileSync(path.join(folder, 'fonts', 'made', 'font.css'), '@font-face { font-family: "Made"; src: url("made.woff2") format("woff2"); }');
  fs.writeFileSync(path.join(folder, 'fonts.css'), '@import url("fonts/made/font.css");\n:root[data-font="made"] { --font-reading: "Made", var(--font-sans); }');
  fs.writeFileSync(path.join(folder, 'fonts.json'), JSON.stringify({ version: 1, defaults: [], families: [{ id: 'made', label: 'Made', stack: '"Made"' }] }));
  change(folder);
  writeLock(folder, { source: 'x', tag: 't' });
  return folder;
}

test('a typeface may be named by the theme\'s font stylesheets, and is not put into the window by the app', () => {
  const read = readSharedTheme(withFonts());
  assert.equal(read.state, 'ready', read.reason);
  assert.equal(read.hasFonts, true);
  assert.deepEqual(read.lists.fonts.families.map((f) => f.id), ['made']);
  assert.deepEqual(read.lists.looks.looks.map((l) => l.id), ['solid', 'metallic', 'glass']);
  assert.ok(!read.css.includes('fonts/made') && !read.css.includes('@font-face'), 'the page links fonts.css itself');
  assert.equal(readSharedTheme(copy()).hasFonts, false, 'a copy without typefaces says so');
});

const WRONG_FONTS = [
  ['a font stylesheet that imports a file outside the typefaces', (f) => fs.appendFileSync(path.join(f, 'fonts.css'), '\n@import url("looks.css");'), 'fonts.css imports something that is not a typeface of the theme'],
  ['one that imports from the internet', (f) => fs.appendFileSync(path.join(f, 'fonts.css'), '\n@import url("https://example.invalid/x.css");'), 'fonts.css imports something that is not a typeface of the theme'],
  ['one that imports a typeface that is not in the lock', (f) => fs.appendFileSync(path.join(f, 'fonts.css'), '\n@import url("fonts/other/font.css");'), 'fonts.css imports something that is not a typeface of the theme'],
  ['a font file from the internet', (f) => fs.writeFileSync(path.join(f, 'fonts', 'made', 'font.css'), '@font-face { font-family: "Made"; src: url("https://example.invalid/m.woff2"); }'), 'fonts/made/font.css reaches for something outside itself'],
  ['a font file in another folder', (f) => fs.writeFileSync(path.join(f, 'fonts', 'made', 'font.css'), '@font-face { font-family: "Made"; src: url("../../theme.css"); }'), 'fonts/made/font.css reaches for something outside itself'],
  ['a picture named by fonts.css', (f) => fs.appendFileSync(path.join(f, 'fonts.css'), '\na { background: url(x.png); }'), 'fonts.css reaches for something outside itself'],
];
for (const [name, change, reason] of WRONG_FONTS) {
  test(`${name} is refused, with the reason`, () => {
    assert.deepEqual(readSharedTheme(withFonts(change)), { state: 'refused', reason });
  });
}

test('a font stylesheet may not be used to get around the rule against imports in the others', () => {
  const folder = withFonts((f) => fs.appendFileSync(path.join(f, 'looks.css'), '@import url("fonts.css");'));
  assert.deepEqual(readSharedTheme(folder), { state: 'refused', reason: 'looks.css imports another file' });
});

test('what Press carries in src/theme matches its lock and defines the looks and themes it names', () => {
  const read = readSharedTheme(FOLDER);
  assert.notEqual(read.state, 'refused', read.reason);
});

test('Press carries every theme the suite\'s list names, all nine looks and the colour-safe colours, as they were tagged', () => {
  const read = readSharedTheme(FOLDER);
  assert.deepEqual([read.state, read.source], ['ready', 'neogentrics/recon-theme'], read.reason);
  assert.match(read.tag, /^v\d+\.\d+\.\d+$/);
  const list = JSON.parse(fs.readFileSync(path.join(FOLDER, 'themes.json'), 'utf8'));
  assert.deepEqual(read.themes.map((t) => t.id), list.themes.map((t) => t.id));
  assert.deepEqual(read.groups, list.groups);
  assert.ok(read.themes.length >= 26);
  assert.deepEqual(read.looks.map((l) => l.id), ['solid', 'metallic', 'glass', 'crystal', 'neon', 'matte', 'retro', 'holographic', 'carbon']);
  assert.equal(read.colorSafe, true);
  // Every theme name RT Press 1.0 could have saved still means a theme: its own, or the one the suite folded it into.
  for (const saved of ['light', 'sepia', 'mist', 'dark', 'forest', 'dusk', 'blue', 'red', 'yellow', 'contrast']) assert.ok(resolveTheme(saved, read.themes), saved);
  assert.equal(resolveTheme('dusk', read.themes), 'plum');
  // Each colour family has a light and a dark theme, and Light, Dark or Auto picks between them.
  const { families, themes } = read;
  assert.equal(families.length, 14);
  for (const family of families) {
    assert.equal(effectiveTheme(family.light, themes, true, { mode: 'auto', families }), family.dark, family.id);
    assert.equal(effectiveTheme(family.dark, themes, true, { mode: 'light', families }), family.light, family.id);
    assert.equal(effectiveTheme(family.dark, themes, false, { families }), family.dark, 'a choice saved without a mode keeps its theme');
  }
  assert.deepEqual(read.themes.filter((t) => t.flat).map((t) => t.id), ['contrast-light', 'contrast']);
});

test('the made-up themes define every one of the suite\'s tokens', () => {
  const css = fs.readFileSync(path.join(fixture, 'theme.css'), 'utf8');
  const blocks = [...css.matchAll(/:root\[data-theme="([a-z]+)"\] \{([^}]*)\}/g)];
  assert.equal(blocks.length, 4);
  for (const [, name, body] of blocks) assert.deepEqual([...body.matchAll(/(--[a-z0-9-]+):/g)].map((m) => m[1]).sort(), [...TOKENS].sort(), name);
});

test('Auto follows the system, and a theme the set no longer has falls back the same way', () => {
  const { themes } = readSharedTheme(copy());
  assert.equal(effectiveTheme('system', themes, false), 'light');
  assert.equal(effectiveTheme('system', themes, true), 'dark');
  assert.equal(effectiveTheme('unreadable', themes, true), 'unreadable');
  assert.equal(effectiveTheme('gone', themes, true), 'dark');
  assert.equal(effectiveTheme('night-before', themes, false), 'dark', 'an older name the list gives a theme still means it');
  assert.equal(effectiveTheme('system', themes.filter((t) => t.id === 'contrast'), false), null);
  assert.equal(effectiveTheme('system', [], false), null);
  assert.equal(effectiveTheme('system', SYSTEM_THEMES, true), 'dark', 'without the suite’s themes there are the system’s two');
});

test('a look is switched off where the theming file says', () => {
  const looks = orderLooks(['glass', 'metallic']);
  assert.deepEqual(looks.map((l) => l.id), ['solid', 'metallic', 'glass']);
  const plain = { id: 'any', flat: false };
  assert.equal(effectiveLook('glass', plain, looks), 'glass');
  for (const [theme, media] of [[{ id: 'any', flat: true }, {}], [plain, { forcedColors: true }], [plain, { moreContrast: true }], [plain, { reducedTransparency: true }], [null, {}]]) {
    assert.equal(effectiveLook('glass', theme, looks, media), 'solid', `${JSON.stringify(theme)} ${JSON.stringify(media)}`);
  }
  assert.equal(effectiveLook('metallic', plain, looks, { reducedTransparency: true }), 'metallic');
  assert.equal(effectiveLook('velvet', plain, looks), 'solid');
});

// The View menu for a copy of the themes, with one chosen.
function themeMenu(read, theme, chosen = []) {
  const appearance = { themes: read.themes, groups: read.groups, looks: read.looks, colorSafe: read.colorSafe, settings: { theme, surface: 'solid', colorSafe: false } };
  return menuTemplate({ send: () => {}, actions: { changeAppearance: (c) => chosen.push(c) }, platform: 'linux', state: { appearance } }).find((m) => m.label === '&View').submenu;
}
const everyItem = (items) => items.flatMap((item) => [item, ...everyItem(item.submenu ?? [])]);

test('a theme added to the suite’s list is offered with no change to RT Press', () => {
  const folder = copy();
  fs.appendFileSync(path.join(folder, 'theme.css'), ':root[data-theme="brand-new"] { --text: #000000; }\n');
  relist(folder, (list) => {
    list.groups.push({ id: 'later', label: 'A later group' });
    list.themes.push({ ...list.themes[0], id: 'brand-new', label: 'Brand New', group: 'later' });
  });
  const read = readSharedTheme(folder);
  assert.equal(read.state, 'ready', read.reason);
  const theme = themeMenu(read, 'brand-new').find((i) => i.label === 'Theme').submenu;
  assert.deepEqual(theme.find((i) => i.label === 'A later group').submenu.map((i) => [i.label, i.checked]), [['Brand New', true]]);
});

test('the View menu offers themes only when there are some: the suite’s first group, then each other group under its heading', () => {
  const labels = (items) => items.map((i) => i.label);
  assert.ok(!labels(menuTemplate({ send: () => {}, state: { appearance: { themes: [], looks: [], settings: {} } }, platform: 'linux' }).find((m) => m.label === '&View').submenu).includes('Theme'));
  const chosen = [];
  const view = themeMenu(readSharedTheme(copy()), 'dark', chosen);
  const theme = view.find((i) => i.label === 'Theme').submenu;
  assert.deepEqual(theme.map((i) => (i.type === 'separator' ? '—' : i.label)), ['Follow System', '—', 'Paper', '—', 'Night', 'High Contrast', '—', 'More light themes']);
  // Ticks, never radio buttons: a menu about to show would tick the first radio button of each part with none ticked.
  const choices = everyItem(theme).filter((i) => /^theme-/.test(i.id ?? ''));
  assert.deepEqual(choices.map((i) => i.type), choices.map(() => 'checkbox'));
  assert.deepEqual(choices.filter((i) => i.checked).map((i) => i.id), ['theme-dark']);
  assert.deepEqual(labels(view.find((i) => i.label === 'Look').submenu), ['Solid', 'Metallic', 'Glass']);
  view.find((i) => i.label === 'Colour-Safe Colours').click();
  view.find((i) => i.label === 'Look').submenu[1].click();
  choices.at(-1).click();
  assert.deepEqual([chosen.slice(0, 2), Object.keys(chosen[2]), chosen[2].theme], [[{ colorSafe: true }, { surface: 'metallic' }], ['theme', 'mode'], 'unreadable']);
});

test('the window\'s stylesheet takes every colour from the suite\'s tokens', () => {
  const css = fs.readFileSync(path.join(root, 'src', 'renderer', 'style.css'), 'utf8');
  const start = css.indexOf('/* interim colours: start');
  const end = css.indexOf('/* interim colours: end */');
  assert.ok(start > 0 && end > start);
  // Until a theme is on the window, every token has a value from the system, and only then.
  const interim = css.slice(start, end);
  assert.match(interim, /:root:not\(\[data-theme\]\) \{/);
  assert.deepEqual([...interim.matchAll(/^\s*(--[a-z0-9-]+):/gm)].map((m) => m[1]).sort(), [...TOKENS].sort());
  const rest = (css.slice(0, start) + css.slice(end)).replace(/\/\*[\s\S]*?\*\//g, '');
  // The one setting of a look that Press changes: how much of a Glass pane is its own colour. It is a share, not a colour.
  assert.deepEqual([...rest.matchAll(/^\s*(--[a-z0-9-]+):\s*([^;]+);/gm)].map((m) => `${m[1]}: ${m[2]}`), ['--g-pane: 94%'], 'no colour is defined anywhere else');
  assert.match(fs.readFileSync(path.join(root, 'src', 'theme', 'glass.css'), 'utf8'), /var\(--g-pane\)/, 'the Glass look still has that setting');
  // The typeface chosen in the picker is set from the theme's font tokens (recon-theme v0.7.0), which are not colours either.
  // Two variables are measures, not colours: the printed page's width to its height, which the window sets from the page itself,
  // and how large the person has made the page preview.
  for (const [, name] of rest.matchAll(/var\((--[a-z0-9-]+)/g)) assert.ok(TOKENS.includes(name) || name === '--page-ratio' || name === '--preview-zoom' || /^--font-(sans|serif|mono|reading)$/.test(name), `${name} is not one of the suite's tokens`);
  // The colours written out are on the printed page, which no theme colours: the paper under its picture, and the two dashed
  // lines that show where a cover is trimmed and folded, one dark and one light so that they show on any art.
  const literal = [...rest.matchAll(/#[0-9a-fA-F]{3,8}\b(?![^{};]*\{)|\b(?:rgba?|hsla?|oklch|oklab)\(|\b(?:Canvas|CanvasText|Mark)\b/g)].map((m) => m[0]);
  assert.deepEqual(literal, ['#fff', '#d1004b', '#ffffff']);
});

// ---- taking a copy in ----

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: 'pipe' });

function themeRepo() {
  const repo = path.join(scratch, 'repo');
  fs.mkdirSync(repo);
  git(repo, 'init', '--quiet');
  const commit = (tag) => { git(repo, 'add', '-A'); git(repo, 'commit', '--quiet', '-m', tag); git(repo, 'tag', tag); };
  fs.writeFileSync(path.join(repo, 'README.md'), '# Themes\n');
  commit('v0');
  // Laid out as the suite's theme repo is: the files an app copies are in theme/ and named in modules.json; the rest stays.
  fs.mkdirSync(path.join(repo, 'theme'));
  fs.mkdirSync(path.join(repo, 'test'));
  for (const name of fs.readdirSync(fixture)) fs.writeFileSync(path.join(repo, 'theme', name), fs.readFileSync(path.join(fixture, name), 'utf8').replace(/\r?\n/g, '\r\n'));
  const list = (files) => fs.writeFileSync(path.join(repo, 'modules.json'), JSON.stringify({ theme: { files } }));
  list(fs.readdirSync(fixture));
  fs.writeFileSync(path.join(repo, 'theme', 'README.md'), '# How to use them\n');
  fs.writeFileSync(path.join(repo, 'test', 'reference.css'), 'a {}\n');
  fs.writeFileSync(path.join(repo, 'package.json'), '{}\n');
  commit('v1');
  fs.appendFileSync(path.join(repo, 'theme', 'looks.css'), '@import "elsewhere.css";\r\n');
  commit('v2');
  list(['../package.json']);
  commit('v3');
  list(['missing.css']);
  commit('v4');
  return repo;
}

test('taking themes in copies one version, with LF lines and a lock that holds, and a bad version changes nothing', () => {
  const repo = themeRepo();
  const into = path.join(scratch, 'taken');
  assert.throws(() => syncTheme({ repo, tag: 'v0', into }), /There are no theme files at v0 yet/);
  assert.equal(fs.existsSync(into), false);
  const result = syncTheme({ repo, tag: 'v1', into });
  assert.deepEqual([result.tag, result.files], ['v1', 5]);
  assert.deepEqual(fs.readdirSync(into).sort(), ['colorsafe.css', 'looks.css', 'looks.json', LOCK, 'theme.css', 'themes.json'].sort(), 'only what modules.json lists');
  assert.ok(!fs.readFileSync(path.join(into, 'theme.css'), 'utf8').includes('\r'));
  const read = readSharedTheme(into);
  assert.deepEqual([read.state, read.tag, read.source], ['ready', 'v1', 'neogentrics/recon-theme']);
  const held = crypto.createHash('sha256').update(fs.readFileSync(path.join(into, LOCK))).digest('hex');
  assert.throws(() => syncTheme({ repo, tag: 'v2', into }), /Press can't use these themes: looks\.css imports another file/);
  assert.throws(() => syncTheme({ repo, tag: 'v3', into }), /lists something that is not a theme file/);
  assert.throws(() => syncTheme({ repo, tag: 'v4', into }), /lists missing\.css, which isn't a file/);
  assert.throws(() => syncTheme({ repo, tag: 'v9', into }), /couldn't be fetched at v9/);
  assert.throws(() => syncTheme({ repo, tag: '--upload-pack=x', into }), /Say which version/);
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(into, LOCK))).digest('hex'), held, 'the copy already there is kept');
});

test('the shared stylesheets are put together in the order recon-theme asks for: theme, the looks, the backdrop and picker, then buttons last', () => {
  const read = readSharedTheme();
  assert.equal(read.state, 'ready');
  const at = (name) => read.css.indexOf(`/* ${name} */`);
  for (const name of ['theme.css', 'glass.css', 'metallic.css', 'crystal.css', 'carbon.css', 'backdrop.css', 'picker.css', 'buttons.css']) assert.ok(at(name) >= 0, `${name} is in`);
  assert.ok(at('theme.css') < at('glass.css'));
  assert.ok(Math.max(at('glass.css'), at('metallic.css'), at('crystal.css'), at('carbon.css')) < at('backdrop.css'), 'the backdrop builds on the looks');
  assert.ok(at('backdrop.css') < at('buttons.css') && at('picker.css') < at('buttons.css'), 'buttons.css is last');
});

test('looks.css as a list of this copy’s stylesheets is not put in twice, and may name nothing else', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { readSharedTheme, writeLock } = require('../src/main/theme/loader');
  const made = (looks) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rtpress-index-'));
    fs.writeFileSync(path.join(dir, 'theme.css'), ':root[data-theme="light"] { --bg: #fff; }\n');
    fs.writeFileSync(path.join(dir, 'themes.json'), fs.readFileSync(path.join(__dirname, '..', 'src', 'theme', 'themes.json')));
    fs.writeFileSync(path.join(dir, 'looks.css'), looks);
    writeLock(dir, { source: 'x/y', tag: 'v1.0.0' });
    return readSharedTheme(dir);
  };
  assert.match(made('@import url("theme.css");\n').reason ?? '', /has no colours/); // read as a list: only the missing themes stop it
  assert.match(made('@import url("elsewhere.css");\n').reason ?? '', /imports another file/);
  assert.match(made('@import url("https://example.com/a.css");\n').reason ?? '', /imports another file/);
  const real = readSharedTheme();
  assert.equal(real.state, 'ready');
  assert.doesNotMatch(real.css, /@import url\("glass\.css"\)/);
});

