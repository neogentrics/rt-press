'use strict';
// Reads the suite's shared themes file as Press carries it: the files "npm run theme:sync" copied from neogentrics/recon-theme at
// a tag, and the theme.lock it wrote beside them. A copy that doesn't match its lock is refused whole: a file changed by hand,
// added, or missing would otherwise change the window without anyone saying so. A theme is data only, so a stylesheet that
// reaches for anything outside itself is refused too. The build runs the same check, and so does a test.
//
// theme.lock: { "source": "neogentrics/recon-theme", "tag": "<tag>", "hash": "<sha256 over the list below>",
//               "files": { "<path>": "<sha256 of the file>" } }
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { orderLooks, readThemeList } = require('../../shared/themes');

const LOCK = 'theme.lock';
const LIST = 'themes.json';
const FOLDER = path.join(__dirname, '..', '..', 'theme');
const MAX_FILE = 2 * 1024 * 1024;

const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');
const listHash = (files) => sha256(Object.keys(files).sort().map((name) => `${name}  ${files[name]}\n`).join(''));
const safeName = (name) => typeof name === 'string' && /^[A-Za-z0-9_][A-Za-z0-9_.-]*(\/[A-Za-z0-9_][A-Za-z0-9_.-]*)*$/.test(name) && name !== LOCK;

// Every file in the folder but the lock, as paths with forward slashes. A link of any kind is reported as such.
function listFiles(folder, within = '') {
  const out = [];
  for (const entry of fs.readdirSync(path.join(folder, within), { withFileTypes: true })) {
    const name = within ? `${within}/${entry.name}` : entry.name;
    if (entry.isSymbolicLink()) out.push({ name, link: true });
    else if (entry.isDirectory()) out.push(...listFiles(folder, name));
    else if (name !== LOCK) out.push({ name });
  }
  return out;
}

class Refused extends Error {}
const refuse = (reason) => { throw new Refused(reason); };

function checkStylesheet(name, css) {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  if (/@import\b/i.test(bare)) refuse(`${name} imports another file`);
  for (const [, target] of bare.matchAll(/url\(\s*['"]?([^'")]*)/gi)) {
    if (!/^(data:|#)/i.test(target.trim())) refuse(`${name} reaches for something outside itself`);
  }
}

// The typefaces that come with the theme (v0.7.0). Their stylesheets are the one place a theme file may name another file, because a font
// is a file: fonts.css may import each family's font.css, and a font.css may name the font files beside it. Each must be a file in the lock
// (so it is checked against its hash too), and nothing may reach further than that. They are not put into the window by the app: the page links
// fonts.css itself, from the folder this copy is in.
const isFontSheet = (name) => name === 'fonts.css' || /^fonts\/[^/]+\/font\.css$/.test(name);
function checkFontSheet(name, css, files) {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const here = path.posix.dirname(name);
  const inLock = (target) => {
    const resolved = path.posix.normalize(path.posix.join(here, target.trim()));
    return !resolved.startsWith('..') && !/^[a-z]+:/i.test(target.trim()) && Object.hasOwn(files, resolved);
  };
  for (const [, target] of bare.matchAll(/@import\s+url\(\s*['"]?([^'")]*)/gi)) {
    if (name !== 'fonts.css' || !/^fonts\/[^/]+\/font\.css$/.test(target.trim()) || !inLock(target)) refuse(`${name} imports something that is not a typeface of the theme`);
  }
  if (/@import\b/i.test(bare.replace(/@import\s+url\(\s*['"]?[^'")]*['"]?\s*\)\s*;/gi, ''))) refuse(`${name} imports another file`);
  for (const [, target] of bare.matchAll(/(?<!@import\s+)url\(\s*['"]?([^'")]*)/gi)) {
    if (/^(data:|#)/i.test(target.trim())) continue;
    if (name === 'fonts.css' || !/\.woff2?$/i.test(target.trim()) || target.includes('/') || !inLock(target)) refuse(`${name} reaches for something outside itself`);
  }
}

// looks.css (from recon-theme v0.8.0) is one line for a page that links its styles: it only imports the others. Press puts every
// sheet in the window itself, so it is checked (it may import sheets of this copy and nothing else) and not put in twice.
const INDEX = 'looks.css';
function checkIndexSheet(name, css, files) {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rest = bare.replace(/@import\s+url\(\s*"([A-Za-z0-9_][A-Za-z0-9_.-]*\.css)"\s*\)\s*;/g, (line, target) => (Object.hasOwn(files, target) ? '' : line));
  if (rest.trim()) refuse(`${name} imports another file`);
}

// What the stylesheets offer, read from the selectors the theming file prescribes on the root element.
function offered(css) {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const values = (attribute) => [...bare.matchAll(new RegExp(`\\[data-${attribute}\\s*[~|^]?=\\s*["']?([a-z0-9][a-z0-9-]{0,39})["']?\\s*\\]`, 'g'))].map((m) => m[1]);
  return { coloured: new Set(values('theme')), looks: orderLooks(values('surface')), colorSafe: values('colors').includes('safe') };
}

// A look may draw with a picture of the theme's own (foil.svg, from recon-theme v0.12.0). The sheets are put into the window as
// text, where a file's name would be looked for beside the page, so the picture goes in with them: only an SVG that is in the
// lock, and so checked against its hash. An SVG drawn as a CSS picture can run nothing and fetch nothing.
const withPictures = (css, contents) => css.replace(/url\(\s*(["']?)([A-Za-z0-9_][A-Za-z0-9_.-]*\.svg)\1\s*\)/g,
  (whole, quote, name) => (contents.has(name) ? `url("data:image/svg+xml;base64,${contents.get(name).toString('base64')}")` : whole));

// Returns { state: 'absent' } when Press carries no themes yet, { state: 'refused', reason } when what it carries can't be
// trusted, or { state: 'ready', source, tag, css, themes, groups, looks, colorSafe }. The themes on offer are those the list
// (themes.json) names, in its order; each has to have its colours.
function readSharedTheme(folder = FOLDER) {
  if (!fs.existsSync(folder)) return { state: 'absent' };
  try {
    const present = listFiles(folder);
    const lockFile = path.join(folder, LOCK);
    if (!fs.existsSync(lockFile)) return present.length ? { state: 'refused', reason: 'there is no theme.lock' } : { state: 'absent' };
    let lock;
    try {
      lock = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
    } catch {
      refuse('theme.lock can’t be read');
    }
    const files = lock?.files;
    if (typeof lock?.source !== 'string' || typeof lock?.tag !== 'string' || typeof lock?.hash !== 'string' || !files || typeof files !== 'object' || !Object.keys(files).length) refuse('theme.lock is not complete');
    for (const [name, hash] of Object.entries(files)) if (!safeName(name) || !/^[0-9a-f]{64}$/.test(hash)) refuse('theme.lock lists something that is not a theme file');
    if (listHash(files) !== lock.hash) refuse('theme.lock does not match its own list');
    const link = present.find((f) => f.link);
    if (link) refuse(`${link.name} is a link, not a file`);
    const extra = present.find((f) => !Object.hasOwn(files, f.name));
    if (extra) refuse(`${extra.name} is not in theme.lock`);
    const contents = new Map();
    for (const [name, hash] of Object.entries(files)) {
      const file = path.join(folder, name);
      if (!present.some((f) => f.name === name)) refuse(`${name} is missing from the themes`);
      if (fs.statSync(file).size > MAX_FILE) refuse(`${name} is too large`);
      const data = fs.readFileSync(file);
      if (sha256(data) !== hash) refuse(`${name} does not match theme.lock`);
      contents.set(name, data);
    }
    // theme.css (the tokens and the themes) first, then fonts.css (from recon-theme v0.7.0), then the looks in name order so each can
    // build on the themes, then backdrop.css and picker.css (v0.7.0) that build on the looks, and buttons.css last of all (v0.5.0):
    // it is what gives buttons their colour, and has to come after the looks.
    const ORDER = { 'theme.css': 0, 'backdrop.css': 3, 'shape.css': 3, 'picker.css': 3, 'settings.css': 3, 'shell.css': 3, 'buttons.css': 4 };
    const place = (n) => ORDER[path.basename(n)] ?? 2;
    const names = [...contents.keys()].filter((n) => n.endsWith('.css'));
    for (const name of names.filter(isFontSheet)) checkFontSheet(name, contents.get(name).toString('utf8'), files);
    const index = contents.has(INDEX) && /@import\b/i.test(contents.get(INDEX).toString('utf8').replace(/\/\*[\s\S]*?\*\//g, ''));
    if (index) checkIndexSheet(INDEX, contents.get(INDEX).toString('utf8'), files);
    const sheets = names.filter((n) => !isFontSheet(n) && !(index && n === INDEX)).sort((a, b) => place(a) - place(b) || a.localeCompare(b));
    if (!sheets.length) refuse('it holds no stylesheet');
    const css = sheets.map((name) => { const text = withPictures(contents.get(name).toString('utf8'), contents); checkStylesheet(name, text); return `/* ${name} */\n${text}`; }).join('\n');
    const { coloured, ...found } = offered(css);
    if (!contents.has(LIST)) refuse('it holds no list of themes');
    const list = readThemeList(contents.get(LIST).toString('utf8'));
    if (list.problem) refuse(list.problem);
    const bare = list.themes.find((t) => !coloured.has(t.id));
    if (bare) refuse(`${bare.id} is listed in themes.json and has no colours`);
    // What the shared picker is built from: the three lists as they are in the files, and whether the typefaces came with this copy.
    const asJson = (name) => (contents.has(name) ? JSON.parse(contents.get(name).toString('utf8')) : null);
    const lists = { themes: asJson(LIST), looks: asJson('looks.json'), fonts: asJson('fonts.json') };
    return { state: 'ready', source: lock.source, tag: lock.tag, css, themes: list.themes, groups: list.groups, ...(list.families ? { families: list.families } : {}), ...found, lists, hasFonts: contents.has('fonts.css') && Boolean(lists.fonts) };
  } catch (error) {
    return { state: 'refused', reason: error instanceof Refused ? error.message : `it can’t be read (${error.code ?? error.message})` };
  }
}

// Writes the lock for the files in a folder, as they are now.
function writeLock(folder, { source, tag }) {
  const files = {};
  for (const { name, link } of listFiles(folder).sort((a, b) => a.name.localeCompare(b.name))) {
    if (link || !safeName(name)) throw new Error(`${name} can't be a theme file.`);
    files[name] = sha256(fs.readFileSync(path.join(folder, name)));
  }
  fs.writeFileSync(path.join(folder, LOCK), `${JSON.stringify({ source, tag, hash: listHash(files), files }, null, 2)}\n`);
}

module.exports = { FOLDER, LOCK, readSharedTheme, writeLock };
