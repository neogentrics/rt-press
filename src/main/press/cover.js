'use strict';
// The cover wrap: what the author chooses (the words on the back, the ISBN, the art, the colours and the sizes of type), and the build
// that sets it. The numbers are shared/cover-wrap.js; the drawing is typeset/cover-source.js; the checks are checks/cover.js.
const fs = require('node:fs');
const path = require('node:path');
const { coverChecks } = require('../checks/cover');
const { imageInfo } = require('../artwork/image-size');
const { compile, evaluate, renderPages } = require('../typesetter');
const { seriesWords } = require('./pipeline');
const { FIT_QUESTION, generateCoverTypst, generateSquareTypst } = require('../typeset/cover-source');
const { needsSpine, wrapFor } = require('../../shared/cover-wrap');
const { printerOf } = require('../../shared/printers');
const { normalizeIsbn } = require('../../shared/barcode');
const { prepareFonts } = require('./pipeline');
const { themeFromSettings, withDefaultSettings } = require('./settings');

const MAX_ART_BYTES = 40 * 1024 * 1024;
const MAX_BLURB = 4000;
// The author's photo is a square of this side; a logo's room is this much as tall as it is wide.
const PHOTO_IN = 1.1;
const LOGO_TALL = 0.6;
// The last two are pieces laid on the cover, not art behind it: the author's photo and a series or title logo.
const ART_SLOTS = ['full', 'front', 'back', 'photo', 'logo'];
const ART_MODES = ['none', 'full', 'split'];

const DEFAULT_COVER = {
  // The spine width from the print site's template, for a site that publishes no formula.
  spine_in: null,
  blurb: '',
  headline: '',
  website: '',
  // A few lines about the author, beside their photo on the back.
  bio: '',
  isbn: '',
  art_mode: 'none',
  design: { back_place: 'top', background: '#ffffff', text: '#000000', spine_background: '', title_pt: 44, subtitle_pt: 18, author_pt: 20, blurb_pt: 11, spine_pt: 20, spine_text: true, front_fit: 'fill', front_across: 0, front_down: 0, title_font: '', author_font: '', spine_font: '', spine_color: '', spine_number_color: '', logo_at: 'back', logo_width: 1, barcode_box: false, title_color: '', author_color: '', outline_color: '', shadow_color: '', back_center: false, title_at: 'middle', author_at: 'bottom', front_series: false, spine_series: false, front_title: true, front_subtitle: true, front_author: true },
};
const LIMITS = { title_pt: [12, 120], subtitle_pt: [8, 60], author_pt: [8, 60], blurb_pt: [7, 20], spine_pt: [6, 48] };
const HEX = /^#[0-9a-fA-F]{6}$/;

const withDefaultCover = (given) => ({ ...DEFAULT_COVER, ...(given ?? {}), design: { ...DEFAULT_COVER.design, ...(given?.design ?? {}) } });

// What is wrong with a cover's choices, as sentences; none when they are fine.
const SIZE_MESSAGES = {
  title_pt: 'The title size is 12 to 120 pt.',
  subtitle_pt: 'The subtitle size is 8 to 60 pt.',
  author_pt: 'The author size is 8 to 60 pt.',
  blurb_pt: 'The size of the back-cover words is 7 to 20 pt.',
  spine_pt: 'The spine type size is 6 to 48 pt.',
};
function validateCover(cover) {
  const problems = [];
  const need = (path, ok, message) => { if (!ok) problems.push({ path, message }); };
  need('blurb', typeof cover.blurb === 'string' && cover.blurb.length <= MAX_BLURB, 'The back-cover words are at most 4000 characters.');
  need('isbn', typeof cover.isbn === 'string' && cover.isbn.length <= 40, 'The ISBN is a short line of digits.');
  need('art_mode', ART_MODES.includes(cover.art_mode), 'The art is none, one picture for the whole wrap, or one for the front and one for the back.');
  const d = cover.design ?? {};
  need('background', HEX.test(d.background ?? ''), 'The background colour is six hex digits, like #1a2b3c.');
  need('text', HEX.test(d.text ?? ''), 'The type colour is six hex digits, like #1a2b3c.');
  need('spine_background', d.spine_background === '' || HEX.test(d.spine_background ?? ''), 'The spine colour is six hex digits, or empty to match the cover.');
  for (const [key, [low, high]] of Object.entries(LIMITS)) need(key, Number.isFinite(d[key]) && d[key] >= low && d[key] <= high, SIZE_MESSAGES[key]);
  need('spine_text', typeof d.spine_text === 'boolean', 'Spine text is on or off.');
  need('headline', typeof cover.headline === 'string' && cover.headline.length <= 200, 'The headline on the back is at most 200 characters.');
  need('website', typeof cover.website === 'string' && cover.website.length <= 120, 'The website line is at most 120 characters.');
  need('bio', typeof cover.bio === 'string' && cover.bio.length <= 600, 'The author’s biography is at most 600 characters.');
  need('logo_at', ['back', 'front'].includes(d.logo_at), 'The logo sits on the back or the front.');
  need('logo_width', Number.isFinite(d.logo_width) && d.logo_width >= 0.4 && d.logo_width <= 2, 'The logo is 0.4 to 2 in wide.');
  need('barcode_box', typeof d.barcode_box === 'boolean', 'The barcode space is shown or not.');
  for (const key of ['title_color', 'author_color', 'outline_color', 'shadow_color', 'spine_color', 'spine_number_color']) need(key, d[key] === '' || HEX.test(d[key] ?? ''), 'A lettering colour is six hex digits, or empty.');
  for (const key of ['title_font', 'author_font', 'spine_font']) need(key, typeof d[key] === 'string' && d[key].length <= 120, 'That font can’t be used.');
  need('back_center', typeof d.back_center === 'boolean', 'The back words are centred or not.');
  need('back_place', ['top', 'middle', 'bottom'].includes(d.back_place), 'The back words stand at the top, in the middle or at the bottom.');
  need('front_fit', ['fill', 'fit'].includes(d.front_fit), 'The front picture fills the front or shows whole.');
  for (const key of ['front_across', 'front_down']) need(key, Number.isFinite(d[key]) && d[key] >= -100 && d[key] <= 100, 'The front picture moves from -100 to 100.');
  need('title_at', ['top', 'middle', 'bottom'].includes(d.title_at), 'The title sits at the top, the middle or the bottom.');
  need('author_at', ['top', 'bottom'].includes(d.author_at), 'The author sits at the top or the bottom.');
  for (const key of ['front_series', 'spine_series']) need(key, typeof d[key] === 'boolean', 'Lettering on the front is on or off.');
  for (const key of ['front_title', 'front_subtitle', 'front_author']) need(key, typeof d[key] === 'boolean', 'Lettering on the front is on or off.');
  need('spine_in', cover.spine_in === null || (Number.isFinite(cover.spine_in) && cover.spine_in >= 0.02 && cover.spine_in <= 3), 'A spine width from the site’s template is 0.02 to 3 in, or empty.');
  return problems;
}

// A picture from outside, as the project keeps it: { type, width, height, data (base64) }, or an error in words.
function readArt(file) {
  let data;
  try {
    if (fs.statSync(file).size > MAX_ART_BYTES) return { error: 'That picture is too large: 40 MB is the most.' };
    data = fs.readFileSync(file);
  } catch {
    return { error: 'That picture can’t be read.' };
  }
  const info = imageInfo(data);
  if (!info) return { error: 'The cover art is a PNG or a JPEG. That file is neither.' };
  return { art: { type: info.type === 'png' ? 'image/png' : 'image/jpeg', width: info.width, height: info.height, data: data.toString('base64') } };
}

// The pictures a cover uses, written into the work folder where the typesetter may read them. The front falls back to the book's own
// cover from RT Story Tracker when none was chosen. Returns { mode, files: { slot: name }, regions }.
function placeArt({ mode, art, bookCover, wrap, workDir, design }) {
  const used = { full: art.full ?? null, front: art.front ?? bookCover ?? null, back: art.back ?? null };
  const files = {};
  const regions = [];
  const write = (slot, picture) => {
    const name = `art-${slot}.${picture.type === 'image/png' ? 'png' : 'jpg'}`;
    fs.writeFileSync(path.join(workDir, name), Buffer.from(picture.data, 'base64'));
    files[slot] = name;
  };
  const pixels = (picture) => ({ width: picture.width, height: picture.height });
  const { width_in: W, height_in: H } = wrap;
  if (mode === 'full' && used.full) {
    write('full', used.full);
    regions.push({ name: 'wrap', width_in: W, height_in: H, pixels: pixels(used.full) });
  } else if (mode === 'split') {
    if (used.front) { write('front', used.front); regions.push({ name: 'front', width_in: W - wrap.front.x_in, height_in: H, pixels: pixels(used.front), how: { fit: design.front_fit, across: design.front_across, down: design.front_down } }); }
    if (used.back) { write('back', used.back); regions.push({ name: 'back', width_in: wrap.spine.x_in, height_in: H, pixels: pixels(used.back) }); }
  }
  // The author's photo and the logo are drawn whatever the art behind them is.
  if (art.photo) { write('photo', art.photo); regions.push({ name: 'photo', width_in: PHOTO_IN, height_in: PHOTO_IN, pixels: pixels(art.photo) }); }
  if (art.logo) { write('logo', art.logo); regions.push({ name: 'logo', width_in: design.logo_width, height_in: design.logo_width * LOGO_TALL, pixels: pixels(art.logo), how: { fit: 'fit', across: 0, down: 0 } }); }
  const drawn = mode === 'full' ? (files.full ? 'full' : 'none') : mode === 'split' && (files.front || files.back) ? 'split' : 'none';
  return { mode: drawn, files, regions };
}

// Sets the cover. Options: wrap's inputs (trim, pages, paper), cover (the choices), details, art (the chosen pictures), bookCover,
// settings (for the book's fonts), fontFolder, workDir, output, `template` for the guides alone, `guides` for them over the cover.
// Returns { ok, output, bytes, wrap, checks, ready, fonts, notes } or { ok: false, messages }.
async function buildCover({ trim, pages, paper, cover: given, details = {}, art = {}, bookCover = null, settings, fontFolder, computerFontFolders = null, resourcesPath = null, workDir, output, template = false, guides = false, preview = false, now = () => new Date() }) {
  const cover = withDefaultCover(given);
  const problems = validateCover(cover);
  if (problems.length) return { ok: false, messages: problems.map((p) => p.message).join('. ') };
  const { format, printer } = withDefaultSettings(settings);
  const wrap = wrapFor({ trim, pages, paper, format, printer, spine_in: cover.spine_in });
  if (!wrap) return { ok: false, messages: format === 'paperback' && needsSpine(printer) ? `${printerOf(printer).name} publishes no spine formula: type the spine width from its cover template.` : 'The spine can’t be worked out: the page count or the paper is not known.' };
  fs.mkdirSync(workDir, { recursive: true });
  const theme = themeFromSettings(withDefaultSettings(settings), { details: { title: details.title, author: details.author } });
  // A font chosen for the cover's own lettering is found and embedded like the book's.
  const { title_font: titleFont, author_font: authorFont, spine_font: spineFont } = cover.design;
  const lettering = { ...theme, fonts: { ...theme.fonts, ...(titleFont ? { coverTitle: titleFont } : {}), ...(authorFont ? { coverAuthor: authorFont } : {}), ...(spineFont ? { coverSpine: spineFont } : {}) } };
  const found = prepareFonts({ book: null, theme: lettering, fontFolder, workDir, computerFontFolders });
  if (!found.ok) return { ok: false, messages: found.messages };
  const placed = placeArt({ mode: cover.art_mode, art, bookCover, wrap, workDir, design: cover.design });
  const isbn = normalizeIsbn(cover.isbn) ? cover.isbn : '';
  const drawing = { wrap, details: { ...details, seriesWords: seriesWords(details, settings.language) }, blurb: cover.blurb, headline: cover.headline, website: cover.website, bio: cover.bio, pieces: { photo: placed.files.photo ?? null, logo: placed.files.logo ?? null }, design: cover.design, fonts: { title: theme.fonts.title, body: theme.fonts.body, coverTitle: titleFont || theme.fonts.title, coverAuthor: authorFont || theme.fonts.title }, fontMap: found.fontMap, art: { places: Object.fromEntries(placed.regions.map((r) => [r.name === 'wrap' ? 'full' : r.name, { pixels: r.pixels, how: r.how }])), mode: placed.mode, ...placed.files }, isbn, template, guides };
  const { source } = generateCoverTypst(drawing);
  const input = path.join(workDir, template ? 'template.typ' : 'cover.typ');
  fs.writeFileSync(input, source);
  const common = { input, fontPaths: found.fontPaths, embeddedFonts: false, resourcesPath };
  const made = await compile({ ...common, output, timestamp: Math.floor(now().getTime() / 1000) });
  if (!made.ok) return { ok: false, messages: made.messages };
  let fits = [];
  if (!template) {
    const asked = await evaluate({ ...common, expression: FIT_QUESTION });
    if (!asked.ok) return { ok: false, messages: asked.messages };
    fits = asked.value;
  }
  let picture = null;
  if (preview) {
    const dir = path.join(workDir, template ? 'template-picture' : 'cover-picture');
    const drawn = await renderPages({ input, outDir: dir, fontPaths: found.fontPaths, embeddedFonts: false, ppi: template ? 300 : 100, resourcesPath });
    if (drawn.ok) picture = { dir, files: drawn.files };
  }
  // B&N Press's two files, set from the same drawing.
  let parts = null;
  if (wrap.parts && !template) {
    parts = [];
    for (const side of ['front', 'back']) {
      const from = path.join(workDir, `cover-${side}.typ`);
      fs.writeFileSync(from, generateCoverTypst({ ...drawing, side }).source);
      const file = path.join(workDir, `cover-${side}.pdf`);
      const one = await compile({ ...common, input: from, output: file, timestamp: Math.floor(now().getTime() / 1000) });
      if (!one.ok) return { ok: false, messages: one.messages };
      parts.push({ side, output: one.output, bytes: one.bytes });
    }
  }
  const checks = template ? [] : coverChecks({ wrap, paper, design: cover.design, art: { mode: placed.mode, regions: placed.regions }, fits, isbn: cover.isbn, blurb: cover.blurb, bytes: made.bytes });
  return { ok: true, output: made.output, parts, bytes: made.bytes, wrap, checks, ready: checks.every((c) => c.ok), fonts: found.fonts, picture, messages: made.messages };
}

// The audiobook's square cover, 3000 pixels a side, as a PNG in the work folder. It takes the printed cover's lettering and
// its front picture, cut to a square. Returns { ok, picture, notes } or { ok: false, messages }.
async function buildAudioCover({ cover: given, details = {}, art = {}, bookCover = null, settings, fontFolder, computerFontFolders = null, resourcesPath = null, workDir }) {
  const cover = withDefaultCover(given);
  const problems = validateCover(cover);
  if (problems.length) return { ok: false, messages: problems.map((p) => p.message).join('. ') };
  fs.mkdirSync(workDir, { recursive: true });
  const theme = themeFromSettings(withDefaultSettings(settings), { details: { title: details.title, author: details.author } });
  const { title_font: titleFont, author_font: authorFont } = cover.design;
  const lettering = { ...theme, fonts: { ...theme.fonts, ...(titleFont ? { coverTitle: titleFont } : {}), ...(authorFont ? { coverAuthor: authorFont } : {}) } };
  const found = prepareFonts({ book: null, theme: lettering, fontFolder, workDir, computerFontFolders });
  if (!found.ok) return { ok: false, messages: found.messages };
  const notes = [];
  const picture = cover.art_mode === 'none' ? null : art.front ?? bookCover ?? null;
  let file = null;
  if (picture) {
    file = `art.${picture.type === 'image/png' ? 'png' : 'jpg'}`;
    fs.writeFileSync(path.join(workDir, file), Buffer.from(picture.data, 'base64'));
    if (Math.min(picture.width ?? 0, picture.height ?? 0) < 2400) notes.push('The front picture is under 2400 pixels, so it is enlarged and may look soft.');
    if (cover.design.front_title === false || cover.design.front_author === false) notes.push('Lettering in the picture may be cut by the square: check the title and author.');
  } else if (cover.art_mode === 'full' && art.full) notes.push('A picture for the whole wrap cannot be cut to a square: choose a front picture for it.');
  const width = withDefaultSettings(settings).trim?.width_in || 6;
  const { source } = generateSquareTypst({ details: { ...details, seriesWords: seriesWords(details, settings.language) }, design: cover.design, fonts: lettering.fonts, fontMap: found.fontMap, art: file, scale: 10 / width });
  const input = path.join(workDir, 'audio-cover.typ');
  fs.writeFileSync(input, source);
  const common = { input, fontPaths: found.fontPaths, embeddedFonts: false, resourcesPath };
  const asked = await evaluate({ ...common, expression: FIT_QUESTION });
  if (!asked.ok) return { ok: false, messages: asked.messages };
  if (asked.value.some((one) => one.size > one.room + 0.01)) notes.push('The title or the author does not fit: make its type smaller on the Cover tab.');
  const drawn = await renderPages({ input, outDir: path.join(workDir, 'picture'), fontPaths: found.fontPaths, embeddedFonts: false, ppi: 300, resourcesPath });
  if (!drawn.ok) return { ok: false, messages: drawn.messages };
  return { ok: true, picture: drawn.files[0], notes };
}

module.exports = { buildAudioCover, ART_SLOTS, SIZE_MESSAGES, DEFAULT_COVER, buildCover, readArt, validateCover, withDefaultCover };
