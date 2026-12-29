// The window: the book beside, its interior settings, the build, its checks and its pages, inside the suite's frame (toolbar, Go
// to, Help Center, tutorial, About, Preferences and updates). The menus live in the main process and send their commands here.
import { prettyShortcut } from '../shared/palette.js';
import { drawStart, openShortcuts, openStoryTracker, openSendBack } from './start-ui.js';
import { openAbout } from './about.js';
import { createAppearance } from './appearance.js';
import { createCover } from './cover-ui.js';
import { createEditions } from './editions-ui.js';
import { openCustomize } from './customize.js';
import { turnsReport } from './turns-report.js';
import { pageRanges } from '../shared/page-ranges.js';
import { PAPERS, isLargeTrim } from '../shared/print-rules.js';
import { printerOf } from '../shared/printers.js';
import { $, dialogOpen, h, openDialog, toast } from './dom.js';
import { guardClosing, guardDialog, restoreTyped, savePage } from './closing.js';
import { createHelp } from './help-ui.js';
import { createUiTranslator } from './i18n-ui.js';
import '../main/core/whats-new/whats-new.js';
import { openPages } from './pages-ui.js';
import { createPalette } from './palette.js';
import { openPreferences } from './prefs.js';
import { openFind } from './find-ui.js';
import { createTour } from './tour.js';
import { reveal, wireSide } from './side.js';
import { drawToolbar } from './toolbar.js';
import { createClaude } from './claude-ui.js';
import { announce } from './apps-panel.js';
import { createUpdateNotice } from '../main/core/update-notice/update-notice.js';
import { checkForUpdates } from './updates.js';

const set = (id, text) => {
  $(id).textContent = text;
};

// The window's words in the chosen language. What it couldn't translate is kept where the tests can read it.
const translator = createUiTranslator();
window.rtPressUntranslated = () => [...translator.missing];
const numbers = (n) => n.toLocaleString(translator.lang);

// The window's theme and look: light or dark, and the suite's own themes and looks when this build carries them.
const appearance = createAppearance({
  customize: () => openCustomize(appearance),
  changed: (next) => {
    const button = $('btn-theme');
    if (button) button.hidden = !next.themes.length;
    drawBars();
  },
});

let state = null;
let info = { version: '', platform: 'linux' };
let storageProblem = '';
let practising = false;
let atStart = false;
let building = false;
let spread = 0; // which spread is shown, or with one page at a time, which page, counted from 0
let onePage = false;
let previewZoom = 1;
let pageCount = 0;
// What the checks found, by page, to be marked on the pages of the preview: Map(page → [check titles]).
let flags = new Map();
const pictures = new Map();

// The update card, the same in every Recon Towers app (recon-core's update-notice). Press keeps its own updater and only says what
// state it is in. After Later the dot sits on Help. The words are English here and translated with the rest of the window.
let notice = null;
const cantRestart = () => (building ? 'Finish building the interior first.' : '');
// The title pages' other lines: [name in the book's details, the field's id].
const TITLE_PAGE_FIELDS = [['series', 'series'], ['book_number', 'book-number'], ['edition', 'edition'], ['editor', 'editor']];

function showUpdate(status) {
  notice ??= createUpdateNotice({
    onRestart: () => window.rtPress.installUpdate(),
    onDownload: () => window.rtPress.openReleases(),
    canRestart: cantRestart,
    dotTarget: () => document.getElementById('tb-help'),
  });
  notice.update(status ?? {});
}

// ---- the bars above the page: the practice book, a storage problem ----
function drawBars() {
  const bars = [];
  if (practising) {
    bars.push(h('div', { class: 'bar practice', role: 'status' },
      h('span', null, h('strong', null, 'A practice book.'), ' Nothing here is yours, and leaving puts everything back.'),
      tour.running ? null : h('button', { type: 'button', id: 'practice-tour', onclick: () => tour.offer() }, 'Take the tour'),
      h('button', { type: 'button', id: 'practice-leave', onclick: () => tour.finish() }, 'Leave it')));
  }
  if (storageProblem) bars.push(h('div', { class: 'bar problem', role: 'alert' }, h('span', null, `Encrypted storage is not working: ${storageProblem}`)));
  if (appearance.info.state === 'refused') bars.push(h('div', { class: 'bar problem update-bar', role: 'alert' }, h('span', null, 'The suite’s themes weren’t loaded.'), h('span', null, appearance.info.reason)));
  $('bars').replaceChildren(...bars);
}

// What can be used now. The menus are told the same by the main process.
function syncControls() {
  $('build').disabled = !state?.hasBook || building;
  $('unbuilt').hidden = !state?.hasBook || Boolean(state.build) || building;
  $('export').disabled = building || !(state?.build?.ok && state.build.ready && !state.build.stale);
}

// ---- reading the settings out of the window, and putting them back ----
// The settings that are one control each: [setting, element, how its value is held].
const CONTROLS = [
  ['contents_style', 'contents-style', 'value'], ['contents_size', 'contents-size', 'value'], ['contents_spacing', 'contents-spacing', 'value'],
  ['pages_font', 'pages-font', 'value'], ['pages_size', 'pages-size', 'value'], ['pages_drop', 'pages-drop', 'value'], ['pages_ornament', 'pages-ornament', 'value'], ['title_ornament', 'title-ornament', 'value'],
  ['body_font', 'body-font', 'value'], ['title_font', 'title-font', 'value'], ['subtitle_font', 'subtitle-font', 'value'],
  ['body_pt', 'body-pt', 'number'], ['line_height', 'line-height', 'number'], ['folio', 'folio', 'value'], ['folio_dashes', 'folio-dashes', 'checked'],
  ['scene_break', 'scene-break', 'value'], ['drop_cap', 'drop-cap', 'checked'], ['drop_cap_lines', 'drop-cap-lines', 'number'],
  ['chapter_label', 'chapter-label', 'value'], ['title_align', 'title-align', 'value'], ['title_caps', 'title-caps', 'checked'], ['subtitle_italic', 'subtitle-italic', 'checked'],
  ['title_scale', 'title-scale', 'number'], ['title_sink', 'title-sink', 'number'], ['title_gap', 'title-gap', 'number'], ['opener_ornament', 'opener-ornament', 'value'],
  ['running_heads', 'running-heads', 'value'], ['head_style', 'head-style', 'value'],
  ['frame_style', 'frame-style', 'value'], ['frame_weight_pt', 'frame-weight', 'number'], ['frame_spine_in', 'frame-spine', 'number'], ['frame_edge_in', 'frame-edge', 'number'], ['frame_on_blank', 'frame-on-blank', 'checked'], ['frame_part_style', 'frame-part', 'value'], ['frame_art_mirror', 'frame-mirror', 'checked'],
  ['scene_art_use', 'scene-art-use', 'checked'], ['scene_art_width_in', 'scene-art-width', 'number'], ['opener_art_use', 'opener-art-use', 'checked'], ['opener_art_width_in', 'opener-art-width', 'number'], ['part_art_use', 'part-art-use', 'checked'], ['part_art_width_in', 'part-art-width', 'number'],
  ['language', 'language', 'value'], ['hyphenate', 'hyphenate', 'checked'], ['titles_on_right', 'titles-on-right', 'checked'], ['end_blank_even', 'end-blank-even', 'checked'],
  ['blank_folios', 'blank-folios', 'checked'], ['dash_stays', 'dash-stays', 'checked'], ['documents_italic', 'documents-italic', 'checked'], ['closing_line', 'closing-line', 'value'],
  ['bleed', 'bleed', 'checked'], ['title_page', 'title-page', 'checked'], ['author_line', 'author-line', 'value'], ['half_title', 'half-title', 'checked'], ['half_title_edition', 'half-title-edition', 'checked'], ['contents', 'contents', 'checked'], ['page_turns', 'page-turns', 'value'], ['even_bottoms', 'even-bottoms', 'checked'],
];
function readSettings() {
  const pin = $('pin-pages').value.trim();
  const inside = $('inside-margin').value.trim();
  const floor = $('body-floor').value.trim();
  return {
    body_floor_pt: floor === '' ? null : Number(floor),
    printer: $('printer').value,
    format: $('format').value,
    trim: chosenTrim(),
    paper: $('paper').value,
    book_theme: state.settings.book_theme,
    ...Object.fromEntries(CONTROLS.map(([key, id, kind]) => [key, kind === 'checked' ? $(id).checked : kind === 'number' ? Number($(id).value) : $(id).value])),
    pin_pages: pin === '' ? null : Number(pin),
    inside_in: inside === '' ? null : Number(inside),
  };
}

// A paperback can also be any size inside KDP's limits: the last choice in the list, with its width and height beneath.
const CUSTOM = 'custom';

function chosenTrim() {
  if ($('trim').value === CUSTOM) return { width_in: Number($('trim-width').value), height_in: Number($('trim-height').value), custom: true };
  const option = $('trim').selectedOptions[0];
  return { width_in: Number(option?.dataset.w), height_in: Number(option?.dataset.h) };
}

function showCustom(trim) {
  const custom = $('trim').value === CUSTOM;
  $('custom-trim').hidden = !custom;
  if (custom && trim) {
    $('trim-width').value = trim.width_in;
    $('trim-height').value = trim.height_in;
  }
}

function fillTrims(format, wanted) {
  const site = printerOf($('printer').value);
  const trims = state.siteChoices[site.id][format];
  const select = $('trim');
  select.replaceChildren(...trims.map((t) => {
    const option = Object.assign(document.createElement('option'), { value: t.label, textContent: t.label });
    option.dataset.w = t.width_in;
    option.dataset.h = t.height_in;
    return option;
  }), ...(format === 'paperback' && site.custom ? [Object.assign(document.createElement('option'), { value: CUSTOM, textContent: 'Custom size…' })] : []));
  const at = (size) => trims.findIndex((t) => t.width_in === size?.width_in && t.height_in === size?.height_in);
  // A size this site doesn't print gives way to 6 × 9, which all of them do.
  const index = at(wanted) >= 0 ? at(wanted) : at({ width_in: 6, height_in: 9 });
  if (wanted?.custom && format === 'paperback' && site.custom) select.value = CUSTOM;
  else select.selectedIndex = index >= 0 ? index : 0;
  showCustom(wanted);
}

// The papers sold at the chosen size. For a custom size outside KDP's limits all are left, and the settings say what is wrong.
function papersFor(format, trim) {
  const site = printerOf($('printer').value);
  if (!trim.custom) return state.siteChoices[site.id][format].find((t) => t.width_in === trim.width_in && t.height_in === trim.height_in)?.papers ?? [];
  const sold = PAPERS.filter((paper) => site.pageLimits(format, trim.width_in, trim.height_in, paper));
  return (sold.length ? sold : PAPERS).map((id) => ({ id, label: state.paperNames[id] }));
}

function fillPapers(wanted) {
  const papers = papersFor($('format').value, chosenTrim());
  const select = $('paper');
  select.replaceChildren(...papers.map((p) => Object.assign(document.createElement('option'), { value: p.id, textContent: p.label })));
  const index = papers.findIndex((p) => p.id === wanted);
  select.selectedIndex = index >= 0 ? index : 0;
}

// ---- the fonts to choose from: the ones that come with RT Press, and the computer's own ----
let fontChoices = { bundled: [], computer: [] };

const option = (value, label, extra = {}) => Object.assign(document.createElement('option'), { value, textContent: label, ...extra });
// A font's name is its name in every language.
const named = (value, extra) => {
  const made = option(value, value, extra);
  made.translate = false;
  return made;
};

// A reason a font can't be used, as a sentence of its own: that is the form the other languages have.
const sentenceCase = (text) => `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;

function fillFont(id, chosen, none = null) {
  const group = (label, options) => {
    if (!options.length) return null;
    const made = Object.assign(document.createElement('optgroup'), { label });
    made.append(...options);
    return made;
  };
  const bundled = fontChoices.bundled.map((f) => (f.standsInFor ? option(f.family, `${f.family} (stands in for ${f.standsInFor})`) : named(f.family)));
  // One that may not be put in a PDF is shown, so its absence is no mystery, but it can't be chosen.
  const computer = fontChoices.computer.map((f) => (f.reason ? option(f.family, `${f.family} (can’t be put in a PDF)`, { disabled: true, title: sentenceCase(f.reason) }) : named(f.family)));
  const known = [...fontChoices.bundled, ...fontChoices.computer].some((f) => f.family === chosen);
  const select = $(id);
  select.replaceChildren(...[
    // An empty choice, where the list has one, stands first and under its own name.
    none && option('', none),
    known || (none && !chosen) ? null : fontChoices.bundled.length ? option(chosen, `${chosen} (not on this computer)`) : named(chosen),
    group('Comes with RT Press', bundled),
    group('On this computer', computer),
  ].filter(Boolean));
  select.value = chosen;
}

function showFonts() {
  if (!state) return;
  fillFont('body-font', state.settings.body_font);
  fillFont('title-font', state.settings.title_font);
  fillFont('subtitle-font', state.settings.subtitle_font);
  fillFont('pages-font', state.settings.pages_font, 'The title font');
}

// ---- the book theme: the design of the printed pages ----
function showBookThemes() {
  const select = $('book-theme');
  const group = (label, themes) => {
    if (!themes.length) return null;
    const made = Object.assign(document.createElement('optgroup'), { label });
    // A theme's name is a name, whoever gave it.
    made.append(...themes.map((t) => named(t.id, { textContent: t.name })));
    return made;
  };
  select.replaceChildren(...[group('Comes with RT Press', state.bookThemes.filter((t) => !t.own)), group('Your own', state.bookThemes.filter((t) => t.own))].filter(Boolean));
  const chosen = state.bookThemes.find((t) => t.id === state.settings.book_theme);
  if (!chosen) select.prepend(option(state.settings.book_theme, 'A theme that isn’t here'));
  select.value = state.settings.book_theme;
  const about = [chosen?.about, chosen && state.themeChanged ? 'Changed since you chose it. Save it as your own to keep this design.' : ''].filter(Boolean);
  $('theme-about').replaceChildren(...about.flatMap((sentence) => [h('span', null, sentence), ' ']));
  $('theme-delete').hidden = !chosen?.own;
}

// The Cover tab. A change to the cover is not a change to the interior, so what was built of the interior stays as it was.
const editions = createEditions();
const cover = createCover({
  getState: () => state,
  taken: (next) => {
    state = { ...next, build: state.build };
    cover.show();
  },
  say: (text) => set('step', text),
});

// A change to the state that came from somewhere other than a build: what was built is now out of date.
function takeState(next) {
  const previous = state.build;
  state = next;
  state.build = previous ? { ...previous, stale: true } : null;
  showBook();
  showSettings();
  cover.show();
  syncControls();
  if (previous) set('step', 'The settings changed. Build again to see the effect.');
  schedulePreview();
}

async function chooseBookTheme(id) {
  const result = await window.rtPress.applyBookTheme(id);
  if (result.error) toast(result.error);
  else takeState(result);
}

function saveTheme() {
  const chosen = state.bookThemes.find((t) => t.id === state.settings.book_theme);
  const name = h('input', { id: 'theme-name', type: 'text', maxlength: '60', autocomplete: 'off', value: chosen?.own ? chosen.name : '' });
  const problem = h('p', { class: 'problem', role: 'alert', hidden: true });
  const yes = h('button', { type: 'button', class: 'primary', id: 'theme-save-yes' }, 'Save');
  const no = h('button', { type: 'button', id: 'theme-save-no' }, 'Cancel');
  const dialog = openDialog({
    id: 'theme-saving', labelledby: 'theme-saving-title', className: 'small',
    children: [
      h('h2', { id: 'theme-saving-title' }, 'Save as my theme'),
      h('label', null, 'Name', name),
      h('p', { class: 'hint' }, 'The design of the pages is saved, for any book. A theme of yours with the same name is replaced.'),
      problem, h('div', { class: 'actions' }, h('span', { class: 'spacer' }), no, yes),
    ],
  });
  guardDialog(dialog, '#theme-save-no');
  const keep = async () => {
    const result = await window.rtPress.saveBookTheme(name.value);
    if (result.error) {
      problem.hidden = false;
      problem.textContent = result.error;
      return;
    }
    dialog.close();
    // Saving changes no page, so what was built still stands.
    state = { ...result, build: state.build };
    showSettings();
  };
  no.addEventListener('click', () => dialog.close());
  yes.addEventListener('click', keep);
  name.addEventListener('keydown', (event) => { if (event.key === 'Enter') keep(); });
  name.focus();
}

async function deleteTheme() {
  const result = await window.rtPress.deleteBookTheme(state.settings.book_theme);
  if (result.error) {
    toast(result.error);
    return;
  }
  state = { ...result, build: state.build };
  showSettings();
  $('book-theme').focus();
}

// ---- the quick preview: once pages are showing, a change of design or of pages shows in them without a build ----
let previewTimer = null;
let previewWanted = false;
let previewing = false;
// Moves on when another book takes the window, so that a preview of the book that was there is never shown over it.
let previewRound = 0;
function dropPreview() {
  clearTimeout(previewTimer);
  previewWanted = false;
  previewRound += 1;
  $('preview-note').hidden = true;
  $('preview-note').textContent = '';
}
function schedulePreview() {
  if ($('preview').hidden) return;
  previewWanted = true;
  clearTimeout(previewTimer);
  previewTimer = setTimeout(quickPreview, 700);
}

async function quickPreview() {
  // One at a time, and never beside a build, which shows its own pages.
  if (!previewWanted || previewing || building) return;
  previewWanted = false;
  previewing = true;
  const round = previewRound;
  const note = $('preview-note');
  note.hidden = false;
  note.textContent = 'Updating the preview…';
  try {
    const result = await window.rtPress.preview();
    if (round !== previewRound) return;
    // A build started meanwhile, or a change made this one out of date: its pages are not shown.
    if (building || result.reason === 'out-of-date' || result.reason === 'busy') {
      if (result.reason === 'out-of-date' && !building) previewWanted = true;
    } else if (result.ok) {
      pageCount = result.pages;
      // What the checks found was found on the pages as they were built.
      flags = new Map();
      pictures.clear();
      spread = Math.min(spread, spreadCount() - 1);
      await showSpread();
      note.textContent = 'A quick preview of the pages as they are now. Build the interior to mend the page turns, even the page bottoms and check the file.';
    } else {
      note.replaceChildren(...(result.parts ?? [result.messages ?? 'The preview could not be made.']).flatMap((part) => [h('span', null, part), ' ']));
    }
  } catch (error) {
    if (round === previewRound) note.textContent = error.message;
  } finally {
    previewing = false;
    // Something changed while this one was being made.
    if (previewWanted) schedulePreview();
  }
}

// What a build did about the fonts, when it did more than use the ones that come with RT Press.
function fontNotes(fonts = []) {
  return fonts.flatMap((f) => {
    if (f.source === 'computer') return [`${f.asked} is set from the copy on this computer.`];
    if (f.source !== 'stand-in') return [];
    return f.why === 'not-here' ? [`${f.asked} isn’t on this computer, so the book is set in ${f.family}.`] : [`${f.asked} on this computer can’t be used, so the book is set in ${f.family}.`, sentenceCase(f.reason)];
  });
}

// Puts a setting in its box, unless it is a box being typed in now: what is typed there hasn't been saved yet.
const typedIn = new WeakSet();
function put(id, value) {
  const box = $(id);
  if (!(box === document.activeElement && typedIn.has(box))) box.value = value;
}

// The pictures of the contents page styles: the one in use is pressed, and pressing another chooses it in the list above.
function showContentsThumbs() {
  for (const thumb of $('contents-thumbs').children) {
    thumb.setAttribute('aria-pressed', String(thumb.dataset.style === $('contents-style').value));
    thumb.onclick = () => {
      $('contents-style').value = thumb.dataset.style;
      $('contents-style').dispatchEvent(new Event('change', { bubbles: true }));
      showContentsThumbs();
    };
  }
}

function showSettings() {
  const s = state.settings;
  $('printer').value = s.printer;
  $('bleed-label').textContent = printerOf(s.printer).bleed === 'all' ? 'Bleed (0.125 in on all four edges)' : 'Bleed (0.125 in on the top, bottom and outside edges)';
  $('format').value = s.format;
  fillTrims(s.format, s.trim);
  editions.refresh();
  fillPapers(s.paper);
  // A language's name is its own.
  $('language').replaceChildren(...state.bookLanguages.map((l) => named(l.code, { textContent: l.name })));
  showFonts();
  for (const [key, id, kind] of CONTROLS) {
    if (id.endsWith('-font')) continue;
    if (kind === 'checked') $(id).checked = s[key];
    else put(id, s[key]);
  }
  showFrame();
  showContentsThumbs();
  showBookThemes();
  put('pin-pages', s.pin_pages ?? '');
  put('body-floor', s.body_floor_pt ?? '');
  put('inside-margin', s.inside_in ?? '');
  const l = state.limits;
  const notes = [];
  if (l) notes.push(l.custom ? `Press holds this custom size to ${l.min} to ${l.max} pages: KDP publishes no limits for it, and its previewer has the last word.` : `${printerOf(s.printer).name} takes ${l.min} to ${l.max} pages at this trim and paper.`);
  if (isLargeTrim(s.trim.width_in, s.trim.height_in)) notes.push('This is a large trim size, which costs more to print.');
  $('limits').replaceChildren(...notes.flatMap((note) => [h('span', null, note), ' ']));
}

// A frame's own settings show once there is a frame to set. This follows the box itself, so they show at once, and stay while
// a choice that can't be had is being put right.
function showFrame() {
  const [style, part] = [$('frame-style').value, $('frame-part').value];
  // Part pages alone may have one.
  $('frame-more').hidden = style === 'none' && ['same', 'none'].includes(part);
  const used = [style, part === 'same' ? style : part];
  $('frame-weight-row').hidden = !used.some((one) => ['line', 'double', 'corners'].includes(one));
  for (const id of ['frame-mirror-row', 'frame-drawing-hint']) $(id).hidden = !used.includes('drawing');
  showDrawings();
}

// The places a drawing goes: what puts it to use, a list or a box to tick; what shows once it is in use; its button, its name
// and its setting.
const listed = (list, box, slot, setting) => ({ slot, setting, chosen: list, wanted: () => $(list).value === 'drawing', more: `${box}-drawing`, button: `${box}-drawing-choose`, name: `${box}-drawing-name` });
const ticked = (box, slot, setting) => ({ slot, setting, chosen: `${box}-use`, wanted: () => $(`${box}-use`).checked, more: `${box}-more`, button: `${box}-choose`, name: `${box}-name` });
const DRAWING_SLOTS = [listed('frame-style', 'frame', 'frame', 'frame_art'), listed('frame-part', 'part', 'part', 'frame_part_art'), ticked('scene-art', 'scene', 'scene_art'), ticked('opener-art', 'opener', 'opener_art'), ticked('part-art', 'part-art', 'part_art')];

function showDrawings() {
  for (const place of DRAWING_SLOTS) {
    $(place.more).hidden = !place.wanted();
    $(place.name).textContent = state.settings[`${place.setting}_name`];
  }
}

// Asking for a drawing where there is none yet asks for the file at once; there is nothing to save until it is chosen.
function drawingWanted(place) {
  showFrame();
  if (place.wanted() && !state.settings[place.setting]) chooseDrawing(place.slot);
  else saveSettings();
}

async function chooseDrawing(slot) {
  const mine = (saves += 1);
  const result = await window.rtPress.chooseDrawing(slot);
  if (mine !== saves) return;
  if (result.cancelled || result.error) showSettings();
  if (result.cancelled) return;
  if (result.error) return showSettingsError(result);
  $('settings-error').hidden = true;
  takeState(result);
}

// ---- the book ----
function showBook() {
  $('title').value = state.details.title;
  $('subtitle').value = state.details.subtitle;
  $('author').value = state.details.author;
  for (const [key, id] of TITLE_PAGE_FIELDS) $(id).value = state.details[key] ?? '';
  $('pages-open').hidden = !state.hasBook;
  $('source-note').hidden = !(state.hasBook && state.source === 'story-tracker');
  set('source-note', state.sentBack ? 'This book is out for re-editing in RT Story Tracker. Send it to RT Press again from there when it is done.'
    : state.returnable ? 'This book came from RT Story Tracker. Mistakes can be corrected under Pages and sent back there.'
      : 'This book came from RT Story Tracker. Change its words there, then open the new .rtbook file here to refresh it.');
  $('source-actions').hidden = !(state.hasBook && state.returnable);
  $('send-back-clear').hidden = !state.sentBack;
  $('send-desk').disabled = Boolean(state.sentBack);
  set('header-title', state.details.title);
  const list = $('chapters');
  let inPart = false;
  list.replaceChildren(...state.contents.map((c) => {
    const li = document.createElement('li');
    li.id = `chapter-${c.id}`;
    li.tabIndex = -1;
    if (c.type === 'part') inPart = true;
    else if (c.type !== 'chapter') inPart = false;
    li.className = `is-${c.type}${inPart && c.type === 'chapter' ? ' in-part' : ''}`;
    li.append(Object.assign(document.createElement('span'), { textContent: c.title || '(untitled)', translate: false }));
    if (c.type === 'part') return li;
    const words = document.createElement('span');
    words.className = 'words';
    words.textContent = `${numbers(c.words)} words`;
    li.append(' ', words);
    return li;
  }));
  const r = state.report;
  const pageCount = state.chapters.length ? 0 : state.contents.filter((c) => c.type === 'page').length;
  set('import-summary', state.hasBook
    ? pageCount === 1 ? `1 page, ${numbers(state.words)} words.`
    : pageCount ? (r ? `${pageCount} pages, ${numbers(state.words)} words (from “${r.folder}”).` : `${pageCount} pages, ${numbers(state.words)} words.`)
    : (r ? `${state.chapters.length} chapters, ${numbers(state.words)} words (from “${r.folder}”).` : `${state.chapters.length} chapters, ${numbers(state.words)} words.`)
    : 'Choose a folder of Word (.docx) chapters, one file for each chapter, or open a whole book: an .rtbook, Word, Markdown or EPUB file.');
  const notes = [];
  if (r?.warningCount) notes.push(...r.warnings);
  if (r?.quoteIssues) notes.push(`${r.quoteIssues} quotation marks look unpaired. They are set as written; check them in ${r.quoteIssueFiles.map((f) => `${f.file} (${f.count})`).join(', ')}.`);
  const items = notes.map((n) => h('li', null, n));
  // The chapters' names are the author's own words, so they stand apart from Press's, which are translated.
  const named = (words, titles) => h('li', null, h('span', null, words), ' ', h('span', { translate: 'no' }, titles.map((title) => `“${title || '(untitled)'}”`).join(', ')));
  const empty = state.emptyChapters ?? [];
  if (empty.length) items.push(named('Chapters with a heading and no words under it:', empty));
  if (r?.leftOut?.length) items.push(named('Left out, with no words under the heading. Open the file again to bring them back:', r.leftOut));
  $('import-notes').hidden = items.length === 0;
  set('import-notes-summary', `Notes from the import (${items.length})`);
  $('import-notes-list').replaceChildren(...items);
  // The offer stands outside the closed notes, where it is seen.
  $('empty-chapters').hidden = !empty.length;
  if (empty.length) set('empty-chapters-text', `Chapters with no words: ${empty.length}. The notes from the import name them.`);
  $('empty').hidden = state.hasBook;
  syncControls();
}

// ---- the result of a build ----
function showBuild(build) {
  previewWanted = false;
  $('preview-note').hidden = true;
  $('results').hidden = !build;
  $('preview').hidden = !build?.ok || !build.previewReady;
  syncControls();
  if (!build) return;
  if (!build.ok) {
    set('results-title', 'The book could not be set');
    showRefresh(null);
    // Several reasons are shown one after another, each in the window's language.
    $('build-summary').replaceChildren(...(build.parts ?? [build.messages]).flatMap((part) => [h('span', null, part), ' ']));
    $('checks').replaceChildren();
    $('check-failures').replaceChildren();
    $('check-failures').hidden = true;
    $('checks-box').hidden = true;
    $('turns-box').hidden = true;
    $('main').scrollTop = 0;
    return;
  }
  const failed = build.checks.filter((c) => !c.ok);
  const advised = build.checks.filter((c) => c.advice);
  set('results-title', failed.length ? 'Not ready to save' : 'Ready to save');
  $('send-desk').hidden = !build.ready;
  // What failed is shown at once, and the whole list stays closed, so the pages are in sight under them.
  $('checks-box').hidden = false;
  $('checks-box').open = false;
  const seconds = ((build.timings.set + build.timings.preview + build.timings.check + build.timings.finish + (build.timings.repair ?? 0) + (build.timings.even ?? 0)) / 1000).toFixed(1);
  const r = build.repair;
  const added = r ? r.pagesAfter - r.pagesBefore : 0;
  const sentences = [
    failed.length ? `${build.pages} pages, ${failed.length} of ${build.checks.length} checks failed.` : `${build.pages} pages, all ${build.checks.length} checks passed.`,
    `Built in ${seconds} s.`,
  ];
  if (advised.length) sentences.splice(1, 0, `Checks with something to look at: ${advised.length}.`);
  if (r && r.after === 0) sentences.push(r.kept?.length ? 'No other page turn splits a sentence.' : 'No page turn splits a sentence.');
  if (r && r.after > 0) {
    sentences.push(`Page turns that split a sentence: ${r.before} before repair, ${r.after} after.`);
    sentences.push(added > 0 ? `Pages added: ${added}.` : 'No page was added.');
  }
  sentences.push(...fontNotes(build.fonts));
  // A paragraph asking for a look no theme has is set like any other, and said to be.
  for (const note of build.notes ?? []) {
    const name = /^role "(.+)" has no look/.exec(note)?.[1];
    if (name) sentences.push(`No paragraph look is called “${name}”, so those paragraphs are set as ordinary text.`);
  }
  if (build.margins?.from === 'page-count') sentences.push(`Inside margin: ${build.margins.inside_in} in, from the page count.`);
  if (build.margins?.from === 'frame') sentences.push(`Inside margin: ${build.margins.inside_in} in, to clear the frame.`);
  if (r?.kept?.length) sentences.push(`Left split on purpose: ${r.kept.length}.`);
  const uneven = build.even ? build.even.running - build.even.onLine : 0;
  if (build.even?.running > 0) sentences.push(uneven ? `Pages that carry on but end above or below the bottom line: ${uneven} of ${build.even.running}.` : 'Every page that carries on ends on the same line.');
  $('build-summary').replaceChildren(...sentences.flatMap((sentence) => [h('span', null, sentence), ' ']));
  flags = new Map();
  for (const c of [...failed, ...advised]) for (const number of c.pages) flags.set(number, [...(flags.get(number) ?? []), { title: c.title, failed: !c.ok }]);
  // In the whole list too, what failed comes first, then what there is to look at.
  const rest = build.checks.filter((c) => c.ok && !c.advice);
  $('checks').replaceChildren(...[...failed, ...advised.filter((c) => c.ok), ...rest].map((check, index) => checkRow(check, `check-title-${index}`)));
  $('check-failures').replaceChildren(...failed.map((check, index) => checkRow(check, `failed-title-${index}`)));
  $('check-failures').hidden = !failed.length;
  drawTurnsReport(build);
  showRefresh(build.refresh);
  pageCount = build.pages;
  pictures.clear();
  spread = 0;
  if (build.previewReady) showSpread();
  $('main').scrollTop = 0;
}

// One check: whether it passed, failed or has something to look at, what it found, and a way to each page it found it on.
const CHECK_STATES = { pass: ['✔', 'passed'], fail: ['✖', 'failed'], advice: ['⚠', 'to look at'] };
const SHOWN_PAGES = 12;
function checkRow(check, title) {
  const state_ = !check.ok ? 'fail' : check.advice ? 'advice' : 'pass';
  const [sign, said] = CHECK_STATES[state_];
  const pages = state_ === 'pass' ? [] : check.pages;
  return h('li', { class: state_, 'data-check': check.id },
    h('span', { class: 'mark', role: 'img', 'aria-label': said }, sign), ' ',
    h('span', { id: title }, check.title), ': ',
    (check.parts ?? [check.summary]).flatMap((part, i) => [i ? '; ' : '', h('span', null, part)]),
    pages.length ? h('span', { class: 'check-pages' },
      pages.slice(0, SHOWN_PAGES).map((number) => h('button', { type: 'button', class: 'to-page', 'aria-describedby': title, onclick: () => showPage(number) }, `Page ${number}`)),
      pages.length > SHOWN_PAGES ? h('span', null, `and ${pages.length - SHOWN_PAGES} more`) : null) : null);
}

function showPage(number) {
  // With the whole list open the pages are far below it, so it closes.
  $('checks-box').open = false;
  go(Math.floor(number / 2));
  $('preview').scrollIntoView({ block: 'nearest' });
}

// ---- the page turn report, and the list of turns to leave split ----
function drawTurnsReport(build) {
  const box = $('turns-box');
  box.hidden = !build.repair?.moved;
  if (box.hidden) return;
  $('turns-report').replaceChildren(...turnsReport({ build, keepList: state.keepList ?? [], change: changeKept, showPage }));
}

async function changeKept(sentence, keep) {
  const focused = [...$('turns-report').querySelectorAll('button.keep')].indexOf(document.activeElement);
  const result = await window.rtPress.setKept(sentence, keep);
  if (result.error) {
    toast(result.error);
    return;
  }
  state.keepList = result.keepList;
  state.build = { ...state.build, stale: true };
  drawTurnsReport(state.build);
  // The keyboard stays where it was, though the list has been drawn again.
  if (focused >= 0) [...$('turns-report').querySelectorAll('button.keep')][focused]?.focus();
  syncControls();
  set('step', 'Your list changed. Build again to see the effect.');
}

// ---- the preview: page 1 stands alone on the right, then facing pages ----
const spreadCount = () => (onePage ? Math.max(1, pageCount) : Math.floor(pageCount / 2) + 1);

async function picture(number) {
  if (number < 1 || number > pageCount) return null;
  if (!pictures.has(number)) pictures.set(number, await window.rtPress.getPage(number));
  return pictures.get(number);
}

async function showSpread() {
  const left = onePage || spread === 0 ? null : spread * 2;
  const right = onePage ? Math.min(spread + 1, pageCount) || null : spread * 2 + 1 <= pageCount ? spread * 2 + 1 : null;
  const [a, b] = await Promise.all([left ? picture(left) : null, right ? picture(right) : null]);
  for (const [side, number, src] of [['left', left, a], ['right', right, b]]) {
    const img = $(`page-${side}`);
    img.hidden = !src;
    if (src) img.src = src;
    $(`cap-${side}`).textContent = number ? `Page ${number}` : '';
    const found = (number && flags.get(number)) || [];
    $(`flags-${side}`).replaceChildren(...found.map((flag) => h('li', { class: flag.failed ? 'fail' : 'advice' }, h('span', { 'aria-hidden': 'true' }, flag.failed ? '✖ ' : '⚠ '), h('span', null, flag.title))));
    $(`page-${side}`).parentElement.classList.toggle('flagged', found.some((flag) => flag.failed));
    $(`page-${side}`).parentElement.classList.toggle('blank', !number);
  }
  const shown = [left, right].filter(Boolean);
  set('spread-label', `Pages ${shown.join('–')} of ${pageCount}`);
  $('prev').disabled = $('first').disabled = spread === 0;
  $('next').disabled = $('last').disabled = spread >= spreadCount() - 1;
  $('goto').max = String(pageCount);
}

// The preview's size and whether it shows one page or two. They are how the window is looked at, so they last until it is closed.
function zoomPreview(to) {
  previewZoom = Math.max(0.5, Math.min(3, to));
  const box = document.querySelector('.spread');
  box.style.setProperty('--preview-zoom', String(previewZoom));
  box.classList.toggle('zoomed', previewZoom > 1);
}

function showPagesAs(one) {
  if (one === onePage) return;
  const page = onePage ? spread + 1 : Math.max(1, spread * 2);
  onePage = one;
  document.querySelector('.spread').classList.toggle('one', one);
  go(one ? page - 1 : Math.floor(page / 2));
}

function go(to) {
  spread = Math.max(0, Math.min(spreadCount() - 1, to));
  showSpread();
}

// ---- actions ----
// Whether a book is open in the window, or the start screen is showing, is the main process's to say.
async function syncStart() {
  const info = await window.rtPress.startInfo();
  atStart = info.atStart;
  drawStart(info, run);
}

// Leaving the book that is open, for the start screen or for another book. What was typed and not yet kept is kept first.
async function leaveBook() {
  if (building) {
    toast('Wait for the build to finish.');
    return false;
  }
  if (practising) {
    toast('Leave the practice book first.');
    return false;
  }
  // A page being written is saved; where it can't be, the book stays open and the editor says why.
  if (!(await savePage())) return false;
  for (const open of document.querySelectorAll('dialog[open]')) open.close();
  const kept = await keepTyped();
  if (kept.error) {
    showSettingsError(kept);
    reveal($('settings-error'));
    toast('A setting on the Interior tab can’t be kept as it is typed. Put it right, then close the book.');
    return false;
  }
  return true;
}

// Keeps what is typed in the boxes of the open book: the box the cursor is still in has not said "changed" yet, so it is told to.
// Returns the settings' answer where something in them can't be kept as typed.
async function keepTyped() {
  if (atStart || !state) return {};
  await saveDetails();
  const result = await window.rtPress.setSettings(readSettings());
  return result.error ? result : {};
}

// Takes books off the list of recent ones (one, or all where no id is given). The books themselves are not touched.
async function clearRecent(id) {
  await keepTyped();
  const result = await window.rtPress.clearRecent(id);
  if (result.error) return toast(result.error);
  await syncStart();
  toast(id ? 'Taken off the list. The book is still saved.' : 'The list is cleared. No book was deleted.');
}

async function closeBook() {
  if (atStart || !(await leaveBook())) return;
  const result = await window.rtPress.closeBook();
  if (result.error) return toast(result.error);
  set('step', '');
  set('header-title', '');
  await syncStart();
  $('start-open').focus();
}

async function switchBook(asking) {
  if (!(await leaveBook())) return;
  const result = await asking();
  if (result.error) return toast(result.error);
  set('step', '');
  refresh(result.state);
}

function bookDetails() {
  if (atStart || !state?.hasBook) return;
  reveal($('title'));
  $('title').focus();
}

function exportFromCover(id) {
  if (atStart || !state?.hasBook) return;
  const button = $(id);
  reveal(button);
  if (button.disabled) $('cover-make').focus();
  else button.click();
}

function refresh(next) {
  dropPreview();
  state = next;
  syncStart().catch((error) => toast(error.message));
  showBook();
  showSettings();
  cover.show();
  showBuild(state.build);
  claudeUi?.update();
}

// Bringing a book in, from a folder of chapters or from one file. Where it would undo work done here, Press asks first.
const ASKING = {
  corrections: ['Replace your corrections?', 'You have corrected this book here. Bringing it in again takes the words as the file has them. The pages you added stay.', 'Replace'],
  another: ['Replace this book?', 'This is a different book. It takes the place of the book that is open: that book’s pages, pictures, cover and choices in RT Press will be gone. Your files are not changed.', 'Replace'],
};

function confirmReplace(kind) {
  const [heading, words, go] = ASKING[kind];
  return new Promise((resolve) => {
    const yes = h('button', { type: 'button', class: 'primary', id: 'replace-yes' }, go);
    const no = h('button', { type: 'button', id: 'replace-no' }, 'Cancel');
    let answer = false;
    const dialog = openDialog({
      id: 'replace-book', labelledby: 'replace-title', className: 'small', onClose: () => resolve(answer),
      children: [h('h2', { id: 'replace-title' }, heading), h('p', null, words), h('div', { class: 'actions' }, h('span', { class: 'spacer' }), no, yes)],
    });
    no.addEventListener('click', () => dialog.close());
    yes.addEventListener('click', () => {
      answer = true;
      dialog.close();
    });
    no.focus();
  });
}

// A book file locked with a password: asks for it until it is right or the person gives up, then brings the book in like any other.
function openLockedBook(name) {
  $('tour-welcome')?.close();
  const input = h('input', { type: 'password', id: 'locked-password', autocomplete: 'off', 'aria-describedby': 'locked-problem' });
  const problem = h('p', { id: 'locked-problem', role: 'alert' });
  const cancel = h('button', { type: 'button' }, 'Cancel');
  const open = h('button', { type: 'submit', class: 'primary', id: 'locked-open' }, 'Open');
  const form = h('form', null,
    h('h2', { id: 'locked-title' }, 'This book is locked with a password'),
    h('p', null, name),
    h('label', { for: 'locked-password' }, 'Password'), input, problem,
    h('p', { class: 'dialog-buttons' }, cancel, open));
  let done = false;
  const dialog = openDialog({ id: 'locked-book', labelledby: 'locked-title', children: form, onClose: () => { if (!done) window.rtPress.forgetLockedBook(); } });
  cancel.addEventListener('click', () => dialog.close());
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    open.disabled = true;
    problem.textContent = '';
    const result = await window.rtPress.openLockedBook(input.value, false);
    open.disabled = false;
    if (result.wrong) {
      problem.textContent = result.wrong;
      input.select();
      return;
    }
    input.value = '';
    done = true;
    dialog.close();
    if (result.confirm) {
      if (!(await confirmReplace(result.confirm))) return window.rtPress.forgetLockedBook();
      return finishBringIn(await window.rtPress.openLockedBook('', true));
    }
    return finishBringIn(result);
  });
  input.focus();
}

function finishBringIn(result) {
  if (result.error) {
    set('step', result.error);
    return;
  }
  if (result.cancelled) return;
  showBrought(result);
}

// A file whose chapters could be either of two heading levels: the person says which. Answers the level, or null.
function chooseHeadings(levels) {
  return new Promise((resolve) => {
    let answer = null;
    const choices = levels.map(({ level, count, first }) => h('button', { type: 'button', class: 'choice', 'data-level': String(level), onclick: () => {
      answer = level;
      dialog.close();
    } }, h('strong', null, `Heading ${level}`), ' ', h('span', null, `Headings: ${count}. The first:`), ' ', h('span', { translate: 'no' }, first)));
    const no = h('button', { type: 'button', id: 'headings-no' }, 'Cancel');
    const dialog = openDialog({
      id: 'headings', labelledby: 'headings-title', className: 'small', onClose: () => resolve(answer),
      children: [h('h2', { id: 'headings-title' }, 'Which headings are your chapters?'), h('p', null, 'This file has two sizes of heading that could be the chapters. Headings above the ones you choose become Parts.'), h('div', { class: 'actions stack' }, choices, no)],
    });
    no.addEventListener('click', () => dialog.close());
  });
}

async function bringIn(ask) {
  let result = await ask(false);
  if (result.locked) return openLockedBook(result.locked);
  let level = null;
  if (result.confirm === 'headings') {
    level = await chooseHeadings(result.levels);
    if (!level) return;
    result = await ask(false, level);
  }
  if (result.confirm) {
    if (!(await confirmReplace(result.confirm))) return;
    result = await ask(true, level);
  }
  if (result.error) {
    set('step', result.error);
    return;
  }
  if (result.cancelled) return;
  showBrought(result);
}

// After a book came in, from a folder or a file or from another app: show it, and say what happened to the file.
function showBrought(result) {
  refresh(result.state);
  const said = [];
  if (result.refreshed) said.push('The book was brought in again. Your design and your own pages are kept. Build to see which pages moved.');
  if (result.removed) said.push('The .rtbook file was deleted, because it held your book unencrypted. The book is kept in RT Press’s own encrypted project.');
  if (result.removed === false) said.push(`The .rtbook file could not be deleted, and it holds your book unencrypted: delete it yourself (${result.removeError}).`);
  $('step').replaceChildren(...said.flatMap((sentence) => [h('span', null, sentence), ' ']));
}

async function leaveOutEmpty() {
  const result = await window.rtPress.leaveOutEmpty();
  if (result.error) {
    toast(result.error);
    return;
  }
  takeState(result);
  // The button has gone: the notes open on what was left out, and the keyboard goes to them.
  $('import-notes').open = true;
  $('import-notes-summary').focus();
}

const importChapters = () => bringIn((confirmed) => window.rtPress.importChapters(confirmed));
const openBook = () => bringIn((confirmed, level) => window.rtPress.openBookFile(confirmed, level));

// After the book came in again: what changed on the pages since the build before.
function showRefresh(change) {
  const box = $('refresh-note');
  box.hidden = !change;
  if (!change) {
    box.replaceChildren();
    return;
  }
  const lines = [change.changed.length
    ? `Since the book was brought in again, ${change.changed.length} of ${change.pagesAfter} pages changed: ${pageRanges(change.changed)}.`
    : 'Since the book was brought in again, no page changed.'];
  if (change.pagesAfter !== change.pagesBefore) lines.push(`Pages before and now: ${change.pagesBefore} and ${change.pagesAfter}.`);
  box.replaceChildren(
    ...lines.map((line) => h('p', null, line)),
    ...(change.moved.length ? [h('p', null, 'These now start on another page:'), h('ul', { id: 'moved-starts' }, change.moved.map((m) => h('li', null, h('span', { translate: 'no' }, m.title), ' ', h('span', null, `Page ${m.from} is now page ${m.to}.`))))] : []),
  );
}

// Counts the changes saved, so that the answer to one that a newer one has overtaken is left alone: showing it would put back
// what has since been changed.
let saves = 0;
async function saveSettings() {
  const mine = (saves += 1);
  const result = await window.rtPress.setSettings(readSettings());
  if (mine !== saves) return;
  if (result.error) return showSettingsError(result);
  $('settings-error').hidden = true;
  takeState(result);
}

function showSettingsError(result) {
  $('settings-error').hidden = false;
  $('settings-error').replaceChildren(...(result.problems?.map((p) => p.message) ?? [result.error]).flatMap((message) => [h('span', null, message), ' ']));
  // It stands under the trim and paper, which may be out of sight when the change was made further down.
  $('settings-error').scrollIntoView({ block: 'nearest' });
}

async function saveDetails() {
  const previous = state.build;
  state = await window.rtPress.setDetails({ title: $('title').value, subtitle: $('subtitle').value, author: $('author').value, ...Object.fromEntries(TITLE_PAGE_FIELDS.map(([key, id]) => [key, $(id).value])) });
  state.build = previous ? { ...previous, stale: true } : null;
  set('header-title', state.details.title);
  syncControls();
  schedulePreview();
}

async function build() {
  if (!state?.hasBook || building) return;
  building = true;
  syncControls();
  notice?.refresh();
  const stop = window.rtPress.onStep((text) => set('step', `${text}…`));
  try {
    const result = await window.rtPress.build();
    state.build = result;
    // The spine follows the pages just built.
    state.cover = (await window.rtPress.getState()).cover;
    cover.show();
    showBuild(result);
    set('step', '');
  } catch (error) {
    set('step', `The build failed: ${error.message}`);
  } finally {
    stop();
    building = false;
    syncControls();
    notice?.refresh();
  }
}

async function exportPdf() {
  if ($('export').disabled) return;
  try {
    const result = await window.rtPress.exportPdf();
    if (result.cancelled) return;
    const size = (result.bytes / 1024 / 1024).toFixed(1);
    set('step', result.error ? result.error : result.cover ? `Saved ${size} MB to ${result.file}` : `Saved ${size} MB to ${result.file}. It has no cover inside, and Google Play Books needs one.`);
  } catch (error) {
    set('step', error.message);
  }
}

async function exportText(format) {
  if (!state?.hasBook) return;
  try {
    const result = await window.rtPress.exportText(format);
    if (result.cancelled) return;
    if (result.error) set('step', result.error);
    else set('step', result.left ? `Saved to ${result.file}. Picture pages are not in this file.` : `Saved to ${result.file}`);
  } catch (error) {
    set('step', error.message);
  }
}

async function exportAudioCover() {
  if (!state?.hasBook) return;
  try {
    set('step', 'Making the audiobook cover…');
    const result = await window.rtPress.exportAudioCover();
    if (result.cancelled) set('step', '');
    else if (result.error) set('step', result.error);
    else set('step', [`Saved to ${result.file}`, ...result.notes].join('. '));
  } catch (error) {
    set('step', error.message);
  }
}

async function exportEbook() {
  if (!state?.hasBook) return;
  try {
    const result = await window.rtPress.exportEbook();
    if (result.cancelled) return;
    set('step', result.error ? result.error : `Saved ${(result.bytes / 1024 / 1024).toFixed(1)} MB to ${result.file}`);
  } catch (error) {
    set('step', error.message);
  }
}

// ---- Go to: the chapters, and from there their pages ----
function places() {
  const starts = state?.build?.ok && !state.build.stale ? state.build.startPages ?? {} : {};
  return (state?.chapters ?? []).map((c) => ({ kind: 'chapter', id: c.id, label: c.title || '(untitled)', page: starts[c.id], detail: starts[c.id] ? `Page ${starts[c.id]}` : 'Chapter' }));
}

function goToPlace(place) {
  if (place.page && !$('preview').hidden) {
    go(Math.floor(place.page / 2));
    $('preview').scrollIntoView({ block: 'start' });
    return;
  }
  const item = $(`chapter-${place.id}`);
  reveal(item);
  item?.scrollIntoView({ block: 'center' });
  item?.focus();
  toast('Build the interior to go to its pages.');
}

// ---- the tutorial's side of the window ----
const tour = createTour({
  async enter() {
    if (!practising) {
      dropPreview();
      refresh(await window.rtPress.startPractice());
      practising = true;
      set('step', '');
    }
    drawBars();
  },
  async leave() {
    if (practising) {
      dropPreview();
      refresh(await window.rtPress.leavePractice());
      practising = false;
      set('step', '');
    }
    drawBars();
  },
  built: () => Boolean(state?.build?.ok && !state.build.stale),
  build: () => build(),
  changed: () => drawBars(),
});

const openHelp = createHelp({ run: (command) => run(command) });
const openPalette = createPalette({
  platform: () => info.platform,
  places,
  commands: () => window.rtPress.commands(),
  runCommand: (key) => window.rtPress.runCommand(key),
  goToPlace,
});

// Every command, by the name the menus use.
let claudeUi = null;

const COMMANDS = {
  claude: () => claudeUi.open(),
  'import-chapters': importChapters,
  'open-book': openBook,
  'new-book': () => switchBook(() => window.rtPress.newBook()),
  'new-picture-book': () => switchBook(() => window.rtPress.newBook('picture')),
  'close-book': closeBook,
  'clear-recent': () => clearRecent(),
  'import-story-tracker': () => openStoryTracker(run),
  'book-details': bookDetails,
  'export-cover': () => exportFromCover('cover-export'),
  'export-template': () => exportFromCover('cover-template'),
  'keyboard-shortcuts': async () => openShortcuts(await window.rtPress.commands(), (keys) => prettyShortcut(keys, info.platform)),
  build,
  'save-pdf': exportPdf,
  'save-ebook': exportEbook,
  'export-docx': () => exportText('docx'),
  'export-md': () => exportText('md'),
  'export-html': () => exportText('html'),
  'export-txt': () => exportText('txt'),
  'export-narration': () => exportText('narration'),
  'export-audio-cover': exportAudioCover,
  'send-desk': async () => {
    toast('Waiting for RT Author Desk…');
    const result = await window.rtPress.sendToDesk();
    toast(result.error ?? 'RT Author Desk has it. Accept it there.');
  },
  'send-back': () => openSendBack(async (note) => {
    const result = await window.rtPress.sendBack(note);
    if (result.error) return result.error;
    refresh(result.state);
    toast('Sent back to RT Story Tracker.');
    return null;
  }),
  preferences: () => openPreferences({ run, setLanguage: (code) => translator.setLanguage(code), appearance, version: info.version, restored: (result) => { refresh(result.state); syncStart(); } }),
  'backup-now': async () => {
    try {
      await window.rtPress.backupNow();
      toast('A backup copy was saved. You’ll find it in Preferences, under Backups.');
    } catch (error) {
      toast(error.message);
    }
  },
  'find-text': () => { if (state?.hasBook && !atStart) openFind({ changed: takeState }); },
  'find-next': () => { if (state?.hasBook && !atStart) openFind({ next: true, changed: takeState }); },
  'replace-text': () => { if (state?.hasBook && !atStart) openFind({ replace: true, changed: takeState }); },
  'preview-zoom-in': () => zoomPreview(previewZoom + 0.25),
  'preview-zoom-out': () => zoomPreview(previewZoom - 0.25),
  'preview-fit': () => zoomPreview(1),
  'preview-one': () => showPagesAs(true),
  'preview-two': () => showPagesAs(false),
  'book-pages': () => { if (state?.hasBook) openPages({ state: () => state, changed: takeState }); },
  'go-to': () => openPalette(''),
  'command-palette': () => openPalette('>'),
  'first-spread': () => go(0),
  'previous-spread': () => go(spread - 1),
  'next-spread': () => go(spread + 1),
  'last-spread': () => go(spreadCount() - 1),
  'help-center': () => openHelp(''),
  tutorial: () => tour.offer(),
  'check-updates': () => checkForUpdates(info.version),
  about: openAbout,
  'whats-new': () => showWhatsNew(false),
  'customize-theme': () => openCustomize(appearance),
};
// These open a window of their own, so they work while another is open; the rest wait until it is closed.
// The suite's "What's new" window (recon-core's whats-new): the notes come from the CHANGELOG the app carries.
let whatsNew = null;
async function showWhatsNew(onStart) {
  const notes = await window.rtPress.whatsNew({ onStart });
  if (onStart && !notes) return false;
  whatsNew ??= window.RTWhatsNew.create({ openOnline: () => window.rtPress.openReleases() });
  whatsNew.show({ heading: `What’s new in RT Press ${(await window.rtPress.about()).version}`, entries: notes?.entries ?? [] });
  return true;
}

const OVER_A_DIALOG = new Set(['close-book', 'keyboard-shortcuts', 'preferences', 'go-to', 'command-palette', 'help-center', 'about', 'whats-new', 'check-updates', 'tutorial', 'customize-theme']);

function run(command) {
  if (dialogOpen() && !OVER_A_DIALOG.has(command)) return;
  if (command.startsWith('open-recent:')) return void switchBook(() => window.rtPress.openRecent(command.slice('open-recent:'.length)));
  if (command.startsWith('forget-recent:')) return void clearRecent(command.slice('forget-recent:'.length));
  COMMANDS[command]?.();
}

function wire() {
  $('import-empty').addEventListener('click', () => run('import-chapters'));
  $('open-empty').addEventListener('click', () => run('open-book'));
  $('start-open').addEventListener('click', () => run('open-book'));
  $('start-new').addEventListener('click', () => run('new-book'));
  $('start-picture').addEventListener('click', () => run('new-picture-book'));
  $('start-import').addEventListener('click', () => run('import-chapters'));
  $('start-tracker').addEventListener('click', () => run('import-story-tracker'));
  $('send-back').addEventListener('click', () => run('send-back'));
  $('send-desk').addEventListener('click', () => run('send-desk'));
  $('send-back-clear').addEventListener('click', async () => refresh((await window.rtPress.clearSentBack()).state));
  wireSide();
  cover.wire();
  // The pages are sized to the space they have, which needs their shape.
  for (const side of ['left', 'right']) {
    const img = $(`page-${side}`);
    img.addEventListener('load', () => img.closest('.spread').style.setProperty('--page-ratio', String(img.naturalWidth / img.naturalHeight)));
  }
  for (const id of ['title', 'subtitle', 'author', ...TITLE_PAGE_FIELDS.map(([, id]) => id)]) $(id).addEventListener('change', saveDetails);
  $('pages-open').addEventListener('click', () => run('book-pages'));
  for (const place of DRAWING_SLOTS) {
    $(place.chosen).addEventListener('change', () => drawingWanted(place));
    $(place.button).addEventListener('click', () => chooseDrawing(place.slot));
  }
  $('leave-out-empty').addEventListener('click', leaveOutEmpty);
  // Closing and quitting wait until everything typed is saved.
  guardClosing({ keep: keepTyped });
  editions.wire();
  $('book-theme').addEventListener('change', () => chooseBookTheme($('book-theme').value));
  $('theme-save').addEventListener('click', saveTheme);
  $('theme-delete').addEventListener('click', deleteTheme);
  $('printer').addEventListener('change', () => {
    const chosen = readSettings().trim;
    fillTrims($('format').value, chosen);
    fillPapers($('paper').value);
    saveSettings();
  });
  $('format').addEventListener('change', () => {
    fillTrims($('format').value, readSettings().trim);
    fillPapers($('paper').value);
    saveSettings();
  });
  $('trim').addEventListener('change', () => {
    // A custom size starts from the size that was chosen before it.
    showCustom(state.settings.trim);
    fillPapers($('paper').value);
    saveSettings();
  });
  for (const id of ['trim-width', 'trim-height']) {
    $(id).addEventListener('change', () => {
      fillPapers($('paper').value);
      saveSettings();
    });
  }
  // What can ask for a drawing saves for itself, above.
  for (const id of ['paper', 'pin-pages', 'inside-margin', ...CONTROLS.map(([, control]) => control)].filter((id) => !DRAWING_SLOTS.some((place) => place.chosen === id))) {
    if ($(id).matches('input[type="text"], input[type="number"]')) {
      $(id).addEventListener('input', () => typedIn.add($(id)));
      $(id).addEventListener('change', () => typedIn.delete($(id)));
    }
    $(id).addEventListener('change', saveSettings);
  }
  $('first').addEventListener('click', () => go(0));
  $('build-empty').addEventListener('click', () => run('build'));
  $('prev').addEventListener('click', () => go(spread - 1));
  $('next').addEventListener('click', () => go(spread + 1));
  $('last').addEventListener('click', () => go(spreadCount() - 1));
  $('goto').addEventListener('change', () => go(Math.floor(Number($('goto').value) / 2)));
  document.addEventListener('keydown', (event) => {
    if (event.target.matches('input, select, textarea') || atStart || $('preview').hidden || dialogOpen()) return;
    if (event.key === 'ArrowLeft') go(spread - 1);
    if (event.key === 'ArrowRight') go(spread + 1);
  });
  window.rtPress.onCommand(run);
  window.rtPress.onUpdate(showUpdate);
  // App Link was turned on from outside the window (the person said yes to Link all's question): the icon and the panel catch up.
  window.rtPress.onLinkChanged(() => window.rtPress.linkStatus().then(announce).catch(() => {}));
  window.rtPress.onBookSent((result) => (result.locked ? openLockedBook(result.locked) : showBrought(result)));
  // A book sent before this page was listening is told now.
  window.rtPress.sentListening().then((result) => { if (result?.locked) openLockedBook(result.locked); else if (result) showBrought(result); }).catch(() => {});
}

async function start() {
  try {
    const status = await window.rtPress.status();
    info = { version: status.version, platform: status.platform };
    showUpdate(status.update);
    storageProblem = status.storage.ok ? '' : status.storage.error ?? 'a check failed';
    translator.setLanguage((await window.rtPress.appSettings()).resolvedLanguage);
    drawToolbar({ platform: info.platform, run });
    claudeUi = createClaude({ openPreferences: () => openPreferences({ run, setLanguage: (code) => translator.setLanguage(code), appearance, version: info.version, section: 'claude', restored: (result) => { refresh(result.state); syncStart(); } }), refresh, showNow: async () => refresh(await window.rtPress.getState()) });
    document.body.append(appearance.popover());
    wire();
    window.rtPress.onAppearance((next) => appearance.update(next));
    appearance.update(await window.rtPress.appearance());
    await appearance.loadFonts().catch(() => {});
    practising = await window.rtPress.inPractice();
    refresh(await window.rtPress.getState());
    await syncStart();
    drawBars();
    await restoreTyped(async () => refresh(await window.rtPress.getState()))
      .then((restored) => { if (restored) toast('What you were typing when RT Press last stopped has been saved.'); })
      .catch((error) => toast(error.message));
    // Looking over the computer's fonts can take a moment, so the window doesn't wait for it.
    window.rtPress.fontChoices().then((choices) => {
      fontChoices = choices;
      showFonts();
    }).catch((error) => toast(error.message));
    if (!status.typst.ok) toast(`The typesetter was not found: ${status.typst.error}`);
    document.body.dataset.state = 'ready';
    // The tutorial is offered until it has been finished or refused; people who update from an older version are offered it too.
    // Not over a book that is waiting for its password: the tour is offered next time.
    // What changed since the last version comes first; the tour, if it is still owed, is offered next time.
    if (!dialogOpen() && !(await showWhatsNew(true)) && (await window.rtPress.appSettings()).tutorial.state === 'new' && !dialogOpen()) tour.offer();
  } catch (error) {
    set('step', `Could not start: ${error.message}`);
    document.body.dataset.state = 'error';
  }
}

start();
