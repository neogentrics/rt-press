'use strict';
// What an author chooses for the interior, and the theme that follows from it: the edition (which decides the paper and the
// page limits), the trim, the book theme's design (see shared/book-themes.js) and the house rules, each its own switch.
// Everything else about the page is Press's, and the printer's rules decide what passes.
const { DEFAULT_DESIGN, DESIGN_KEYS, designOf, validateDesign } = require('../../shared/book-themes');
const { DEFAULT_FAMILY: FAMILY, ORNAMENT_FAMILY } = require('../../shared/font-catalog');
const { BOOK_LANGUAGES } = require('../../shared/languages');
const { BLEED_IN, FORMATS, PAPERS, POINTS_PER_INCH } = require('../../shared/print-rules');
const { PRINTER_IDS, printerOf } = require('../../shared/printers');
const { framed, partFrameOf } = require('../../shared/page-frame');
const { roomFor } = require('../artwork/frame-art');
const { ornamentOf } = require('../artwork/ornament');
const { DrawingError } = require('../artwork/svg');
const { HEAD_GAP_PT, LINE_TOP_EM } = require('../typeset/typst-source');
const { withDefaults, validateTheme } = require('../../shared/theme');


const DEFAULT_SETTINGS = Object.freeze({
  // The print site whose rules the book is made to.
  printer: 'kdp',
  format: 'paperback',
  trim: { width_in: 6, height_in: 9 },
  paper: 'black-white',
  bleed: true,
  book_theme: 'classic',
  ...DEFAULT_DESIGN,
  // The book's language: how its words break at line ends, which quotation marks straight quotes become, and the words Press
  // itself puts on a page.
  language: 'en',
  hyphenate: true,
  // The house rules.
  titles_on_right: true,
  end_blank_even: true,
  blank_folios: true,
  frame_on_blank: true,
  dash_stays: true,
  title_page: true,
  // A first title page before the full one, with no author's name; whether it says the edition; and what stands before the
  // name on the full title page.
  half_title: false,
  half_title_edition: false,
  author_line: 'none',
  contents: false,
  // How the contents page and the other pages of front and back matter look, apart from the book's theme. An empty font is
  // the title font, and an empty ornament leaves a page with only the mark it was given itself.
  contents_style: 'leaders',
  contents_size: 'normal',
  contents_spacing: 'normal',
  pages_font: '',
  pages_size: 'normal',
  pages_drop: 'normal',
  pages_ornament: '',
  // A mark of its own under the title on the title page and half title.
  title_ornament: '',
  pin_pages: null,
  inside_in: null,
  page_turns: 'keep',
  even_bottoms: true,
  // Letters, logs and signs inside the story are set in italic, or upright as the text around them.
  documents_italic: true,
  // The smallest the body text may be, whatever a design says; null for no floor.
  body_floor_pt: null,
  // A line set centred under the last paragraph of the last chapter, such as "To Be Continued..."; empty for none.
  closing_line: '',
});

// What to do about a page that ends in the middle of a sentence: nothing, move the sentence to the next page only where the
// section has room (so no page is added), or move it everywhere and let the book grow.
const PAGE_TURNS = ['off', 'keep', 'grow'];

const AUTHOR_LINES = ['none', 'by', 'written-by'];
const CONTENTS_STYLES = ['leaders', 'plain', 'centred', 'two-lines', 'ornament'];
// What a choice of size or place multiplies by.
const CONTENTS_SIZE = { small: 0.88, normal: 1, large: 1.15 };
const CONTENTS_SPACING = { close: 0.3, normal: 0.65, open: 1.2 };
const PAGES_SIZE = { small: 0.8, normal: 1, large: 1.25 };
const PAGES_DROP = { high: 0.45, normal: 1, low: 1.6 };

const PAPER_NAMES = {
  'black-white': 'Black ink, white paper',
  'black-cream': 'Black ink, cream paper',
  'black-groundwood': 'Black ink, groundwood paper',
  'standard-colour': 'Standard colour',
  'premium-colour': 'Premium colour',
};

const trimLabel = ([w, h]) => `${w} × ${h} in`;

// What the window offers: for each of a print site's editions, its trims, and for each trim, its papers.
function choices(printer = 'kdp') {
  const out = {};
  for (const [format, groups] of Object.entries(printerOf(printer).formats)) {
    out[format] = groups.flatMap((group) => group.trims.map(([w, h]) => ({ width_in: w, height_in: h, label: trimLabel([w, h]), papers: PAPERS.filter((p) => group.pages[p]).map((p) => ({ id: p, label: PAPER_NAMES[p], min: group.pages[p][0], max: group.pages[p][1] })) })));
  }
  return out;
}

// The margins other than the inside one. All three are above KDP's least, with bleed or without.
const OUTSIDE_IN = 0.625;
const TOP_IN = 0.8;
const BOTTOM_IN = 0.9;
// Where a site keeps everything half an inch from the edge, the foot is deeper, so that the page number stands clear of it.
const DEEP_BOTTOM_IN = 1;
const bottomFor = (s) => (printerOf(s.printer).outsideMargin(s.bleed) >= 0.5 ? DEEP_BOTTOM_IN : BOTTOM_IN);

// The inside margin when the author leaves it to the page count: for KDP, what its table says the binding of that many pages
// needs, and more, which is the margin the reader sees (a book of 151 to 300 pages gets 0.875 in). Each site has its own.
const within = (site, pages) => Math.min(site.marginPages[1], Math.max(site.marginPages[0], pages));
const automaticInside = (pages, printer = 'kdp') => printerOf(printer).automaticInside(within(printerOf(printer), pages));
// The count assumed where no book has been set yet, such as when the choices are only being looked over.
const ASSUMED_PAGES = 151;

const number = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

function withDefaultSettings(given) {
  return { ...DEFAULT_SETTINGS, ...(given ?? {}), trim: { ...DEFAULT_SETTINGS.trim, ...(given?.trim ?? {}) } };
}

// Every way a set of choices can be wrong, as { path, message }.
function validateSettings(settings) {
  const problems = [];
  const need = (path, ok, message) => {
    if (!ok) problems.push({ path, message });
  };
  need('printer', PRINTER_IDS.includes(settings.printer), 'the print site is KDP, Lulu, IngramSpark or B&N Press');
  const site = printerOf(settings.printer);
  need('format', Object.keys(site.formats).includes(settings.format), 'the edition is paperback or hardcover');
  const { width_in: width, height_in: height, custom = false } = settings.trim ?? {};
  const listed = (choices(site.id)[settings.format] ?? []).find((t) => t.width_in === width && t.height_in === height);
  if (custom) {
    if (!site.custom) need('trim', false, `${site.name} prints its listed sizes only`);
    else need('trim', settings.format === 'paperback' && Number.isFinite(width) && Number.isFinite(height) && site.isCustomTrim(width, height), `a custom size is for a paperback, ${site.custom.width_in[0]} to ${site.custom.width_in[1]} in wide and ${site.custom.height_in[0]} to ${site.custom.height_in[1]} in tall`);
  } else need('trim', Boolean(listed), `${site.name} does not print ${width} × ${height} in as a ${settings.format}`);
  if (problems.every((p) => p.path !== 'trim')) {
    need('paper', Boolean(site.pageLimits(settings.format, width, height, settings.paper)), `${site.name} does not offer ${settings.paper} paper at ${trimLabel([width, height])} as a ${settings.format}`);
  }
  for (const problem of validateDesign(designOf(settings))) problems.push(problem);
  need('book_theme', typeof settings.book_theme === 'string' && settings.book_theme.length <= 60, 'a book theme is a name');
  need('language', BOOK_LANGUAGES.some((l) => l.code === settings.language), 'the book’s language is one of those listed');
  need('contents_style', CONTENTS_STYLES.includes(settings.contents_style), 'the contents page’s style is one of those listed');
  for (const [key, table] of [['contents_size', CONTENTS_SIZE], ['contents_spacing', CONTENTS_SPACING], ['pages_size', PAGES_SIZE], ['pages_drop', PAGES_DROP]]) need(key, Object.hasOwn(table, settings[key]), 'the choice is one of those listed');
  need('pages_font', typeof settings.pages_font === 'string' && settings.pages_font.length <= 120, 'a font family is a name');
  need('pages_ornament', typeof settings.pages_ornament === 'string' && [...settings.pages_ornament].length <= 9, 'an ornament is at most 9 characters');
  need('title_ornament', typeof settings.title_ornament === 'string' && [...settings.title_ornament].length <= 9, 'an ornament is at most 9 characters');
  for (const [key, what] of [['hyphenate', 'hyphenation'], ['titles_on_right', 'titles on right-hand pages'], ['end_blank_even', 'ending on a blank even page'], ['blank_folios', 'page numbers on blank pages'], ['frame_on_blank', 'the frame on blank pages'], ['dash_stays', 'keeping a dash with its word']]) {
    need(key, typeof settings[key] === 'boolean', `${what} is on or off`);
  }
  need('inside_in', settings.inside_in === null || number(settings.inside_in, 0.375, 2), 'an inside margin is 0.375 to 2 in, or empty to take it from the page count');
  if (settings.inside_in !== null && Number.isFinite(width)) need('inside_in', width - OUTSIDE_IN - settings.inside_in >= 2, 'that inside margin leaves too little room for text at this size');
  need('bleed', typeof settings.bleed === 'boolean', 'bleed is on or off');
  // What a frame asks for is looked at once its own settings, the size and the bleed make sense.
  need('frame_art', settings.frame_style !== 'drawing' || Boolean(settings.frame_art), 'choose a drawing for the frame');
  need('frame_part_art', settings.frame_part_style !== 'drawing' || Boolean(settings.frame_part_art), 'choose a drawing for the Part pages’ frame');
  if (anyFrame(settings.frame_style, settings.frame_part_style) && !problems.length) {
    need('frame_edge_in', site.id !== 'kdp' || settings.frame_edge_in >= site.outsideMargin(settings.bleed), 'KDP keeps everything at least 0.375 in from the edge of a page with bleed, so the frame can’t stand nearer');
    const frame = frameFor(settings, ASSUMED_PAGES);
    try {
      const cramped = [frame, partFrameOf(frame, settings.frame_part_style)].filter(framed).some((one) => {
        const room = roomFor(one, settings.trim, textInMargins(settings));
        return !(width - Math.max(OUTSIDE_IN, room.outside_in) - Math.max(settings.inside_in ?? automaticInside(ASSUMED_PAGES, site.id), room.inside_in) >= 2 && height - Math.max(TOP_IN, room.top_in) - Math.max(bottomFor(settings), room.bottom_in) >= 3);
      });
      need('frame_style', !cramped, 'that frame leaves too little room for text at this size');
    } catch (error) {
      if (!(error instanceof DrawingError)) throw error;
      need('frame_style', false, error.message);
    }
  }
  for (const [place, missing] of ORNAMENTS) {
    if (!settings[`${place}_art_use`]) continue;
    need(`${place}_art`, Boolean(settings[`${place}_art`]), missing);
    if (!settings[`${place}_art`] || problems.length) continue;
    try {
      ornamentOf(settings[`${place}_art`], settings[`${place}_art_width_in`] * POINTS_PER_INCH, 5 * POINTS_PER_INCH);
    } catch (error) {
      if (!(error instanceof DrawingError)) throw error;
      need(`${place}_art`, false, error.message);
    }
  }
  need('title_page', typeof settings.title_page === 'boolean', 'the title page is on or off');
  need('half_title', typeof settings.half_title === 'boolean', 'the half title is on or off');
  need('half_title_edition', typeof settings.half_title_edition === 'boolean', 'the edition on the half title is on or off');
  need('author_line', AUTHOR_LINES.includes(settings.author_line), 'what stands before the author’s name is “By”, “Written by:” or nothing');
  need('contents', typeof settings.contents === 'boolean', 'the contents page is on or off');
  need('pin_pages', settings.pin_pages === null || (Number.isInteger(settings.pin_pages) && settings.pin_pages >= 24 && settings.pin_pages <= 900), 'a pinned page count is a whole number from 24 to 900, or empty');
  need('documents_italic', typeof settings.documents_italic === 'boolean', 'letters, logs and signs are italic or not');
  need('closing_line', typeof settings.closing_line === 'string' && settings.closing_line.length <= 200, 'the closing line is a line of text, 200 characters at most');
  need('body_floor_pt', settings.body_floor_pt === null || number(settings.body_floor_pt, 8, 18), 'the smallest text size is 8 to 18 points, or empty');
  if (number(settings.body_floor_pt, 8, 18)) need('body_pt', !(settings.body_pt < settings.body_floor_pt), 'the body text is below the smallest size you set');
  need('even_bottoms', typeof settings.even_bottoms === 'boolean', 'evening the page bottoms is on or off');
  need('page_turns', PAGE_TURNS.includes(settings.page_turns), 'page turns are left alone, repaired without adding pages, or repaired allowing extra pages');
  return problems;
}

// The Press theme for a set of choices. The margins are sized so the printer's inside margin holds at any page count KDP prints
// (the widest, 0.875 in, is more than most books need), and the drop cap is sized so its top meets the first line.
// EB Garamond's capitals, as a part of the type size: what is assumed for a font that doesn't say.
const CAP_HEIGHT = 0.65;

// A running head's size, and any other small line's.
const smallSize = (s, part, least = 7) => Math.max(least, Math.round(s.body_pt * part));

// What stands in the top and bottom margins, which a frame has to keep clear of.
const textInMargins = (s) => ({ body_pt: s.body_pt, line_height: s.line_height, lineTop_em: LINE_TOP_EM, head_pt: s.running_heads === 'off' ? 0 : smallSize(s, 0.75), headGap_pt: HEAD_GAP_PT });

// The ornaments that can be a drawing, and what is said where one is wanted and none is chosen.
const ORNAMENTS = [['scene', 'choose a drawing for the scene break'], ['opener', 'choose a drawing to go under the chapter titles'], ['part', 'choose a drawing for Part pages']];
// The drawing an ornament shows, as the theme holds it: none where it isn't used.
const ornament = (s, place) => ({ drawing: s[`${place}_art_use`] ? s[`${place}_art`] : '', drawing_width_pt: s[`${place}_art_width_in`] * POINTS_PER_INCH });

// Whether any page carries a frame: the book's pages, or only its Part pages.
const anyFrame = (style, partStyle) => framed({ style }) || framed(partFrameOf({ style }, partStyle));

// The frame for a book of so many pages. It stands as far from the spine as was chosen, and never nearer than KDP lets
// anything come to the binding of a book that thick.
function frameFor(s, pages) {
  const site = printerOf(s.printer);
  const binding = anyFrame(s.frame_style, s.frame_part_style) ? site.insideMargin(within(site, pages)) ?? 0 : 0;
  // A frame chosen for one site is moved in where another keeps things further from the edge, so that changing site never stops.
  const edge = site.id === 'kdp' ? s.frame_edge_in : Math.max(s.frame_edge_in, site.outsideMargin(s.bleed));
  return { style: s.frame_style, weight_pt: s.frame_weight_pt, spine_in: Math.max(s.frame_spine_in, binding), outside_in: edge, top_in: edge, bottom_in: edge, onBlank: s.frame_on_blank, drawing: s.frame_art, partDrawing: s.frame_part_art, mirror: s.frame_art_mirror };
}

// `pages` is the book's page count, which sets the inside margin unless the author has set one. `capHeights` says how tall the
// capitals of the body font and of the large first letter's font are, so that the letter's top meets the first line's.
// `details` are the book's title and author, which running heads name.
function themeFromSettings(given, { pages = null, capHeights = {}, details = {} } = {}) {
  const s = withDefaultSettings(given);
  const pitch = s.body_pt * s.line_height;
  const lines = s.drop_cap_lines;
  // As deep as its lines: the pitches between them and the first line's own capitals.
  const capSize = Math.round(((lines - 1) * pitch + (capHeights.body ?? CAP_HEIGHT) * s.body_pt) / (capHeights.dropcap ?? CAP_HEIGHT));
  const small = (part, least = 7) => smallSize(s, part, least);
  // The margins are Press's own, made wider only where a frame needs the room. An inside margin the author set is left as set.
  const count = pages ?? s.pin_pages ?? ASSUMED_PAGES;
  const frame = frameFor(s, count);
  const room = roomFor(frame, s.trim, textInMargins(s)) ?? { inside_in: 0, outside_in: 0, top_in: 0, bottom_in: 0 };
  const copyright = small(0.8);
  const centred = { align: 'center', first_line_indent_in: 0, space_after_pt: pitch / 2 };
  const theme = withDefaults({
    format: 1,
    name: s.book_theme,
    trim: { width_in: s.trim.width_in, height_in: s.trim.height_in },
    margins: { inside_in: s.inside_in ?? Math.max(automaticInside(count, s.printer), room.inside_in), outside_in: Math.max(OUTSIDE_IN, room.outside_in), top_in: Math.max(TOP_IN, room.top_in), bottom_in: Math.max(bottomFor(s), room.bottom_in) },
    frame,
    // The large first letter goes with the titles, as in the owner's books.
    fonts: { body: s.body_font, title: s.title_font, subtitle: s.subtitle_font, ornament: ORNAMENT_FAMILY, dropcap: s.title_font, ...(s.pages_font ? { pages: s.pages_font } : {}) },
    body: { size_pt: s.body_pt, line_height: s.line_height, first_line_indent_in: Math.round((s.body_pt * 1.4) / 72 * 100) / 100, justify: true, hyphenate: s.hyphenate },
    title: { size_pt: Math.round(s.body_pt * s.title_scale), color: '#000000', space_before_pt: Math.round(pitch * s.title_sink), space_after_pt: Math.round(pitch * s.title_gap), letter_spacing_pt: s.title_caps ? 1 : 0, uppercase: s.title_caps, align: s.title_align },
    subtitle: { size_pt: small(1.05), color: '#000000', italic: s.subtitle_italic, space_before_pt: Math.round(pitch * 0.25) },
    chapterLabel: { format: s.chapter_label, size_pt: small(0.9), color: '#000000', letter_spacing_pt: 2, uppercase: true, space_after_pt: Math.round(pitch * 0.25) },
    opener: { ornament: s.opener_ornament.trim(), wholeLines: true, ...ornament(s, 'opener') },
    runningHeads: { mode: s.running_heads, style: s.head_style, size_pt: small(0.75), author: String(details.author ?? ''), title: String(details.title ?? '') },
    dropCap: { enabled: s.drop_cap, lines, size_pt: capSize, color: '#000000' },
    sceneBreak: { text: s.scene_break.trim(), size_pt: s.body_pt, color: '#000000', space_before_pt: pitch / 2, space_after_pt: pitch / 2, ...ornament(s, 'scene') },
    folio: { place: s.folio, text: s.folio_dashes ? '— {n} —' : '{n}', size_pt: small(0.8, 8), onBlank: s.blank_folios },
    matterTitle: { size_pt: Math.round(s.body_pt * 1.9 * PAGES_SIZE[s.pages_size]), space_before_pt: Math.round(pitch * 6 * PAGES_DROP[s.pages_drop]), space_after_pt: Math.round(pitch * 1.2), ornament: s.pages_ornament.trim(), ownFont: Boolean(s.pages_font) },
    contents: { style: s.contents_style, size_pt: Math.round(s.body_pt * CONTENTS_SIZE[s.contents_size] * 10) / 10, gap_em: CONTENTS_SPACING[s.contents_spacing], ornament: s.pages_ornament.trim() || s.scene_break.trim() },
    part: { caption: '', size_pt: Math.round(s.body_pt * 2), space_before_pt: Math.round(pitch * 8), space_after_pt: 0, caption_size_pt: s.body_pt, caption_color: '#000000', caption_space_before_pt: 12, frame: s.frame_part_style, ...ornament(s, 'part') },
    document: { indent_in: 0.3, italic: s.documents_italic, space_before_pt: 6, space_after_pt: 6 },
    matterLooks: {
      dedication: { ...centred, italic: true },
      copyright: { align: 'left', size_pt: copyright, first_line_indent_in: 0, space_after_pt: Math.round(copyright * 0.6), line_pt: Math.round(copyright * 1.3 * 10) / 10 },
      'also-by': centred,
      'stay-connected': centred,
    },
    roles: {
      Title: { align: 'center', size_pt: Math.round(s.body_pt * 2.6 * PAGES_SIZE[s.pages_size]), font: s.pages_font ? 'pages' : 'title', space_before_pt: Math.round(pitch * 6 * PAGES_DROP[s.pages_drop]), space_after_pt: Math.round(pitch * 1.2), letter_spacing_pt: 1.5, line_pt: Math.round(s.body_pt * 3.2 * PAGES_SIZE[s.pages_size]) },
      Subtitle: { align: 'center', size_pt: Math.round(s.body_pt * 1.4 * PAGES_SIZE[s.pages_size]), font: 'subtitle', italic: s.subtitle_italic, space_after_pt: Math.round(pitch * 0.5), line_pt: Math.round(s.body_pt * 1.9 * PAGES_SIZE[s.pages_size]) },
      Author: { align: 'center', size_pt: Math.round(s.body_pt * 1.3 * PAGES_SIZE[s.pages_size]), font: s.pages_font ? 'pages' : 'title', space_before_pt: Math.round(pitch * 1.5), letter_spacing_pt: 1, line_pt: Math.round(s.body_pt * 1.8 * PAGES_SIZE[s.pages_size]) },
      // What a book brought in from a file or from RT Story Tracker can hold besides the story's paragraphs. A subheading
      // stands where the chapter titles do, a line clear above it, and stays with what it heads: two lines in all.
      Subheading: { align: s.title_align, size_pt: Math.round(s.body_pt * 1.15), font: 'title', space_before_pt: pitch, line_pt: pitch, first_line_indent_in: 0, keep_with_next: true },
      Centred: { align: 'center', first_line_indent_in: 0 },
      // The other lines of a title page.
      TitleMark: { align: 'center', size_pt: Math.round(s.body_pt * 1.4 * PAGES_SIZE[s.pages_size]), font: 'ornament', space_before_pt: pitch, line_pt: Math.round(s.body_pt * 1.9 * PAGES_SIZE[s.pages_size]), letter_spacing_pt: 3 },
      Series: { align: 'center', size_pt: Math.round(s.body_pt * 1.2), font: 'subtitle', space_before_pt: Math.round(pitch * 1.5), line_pt: Math.round(s.body_pt * 1.7) },
      SeriesLine: { align: 'center', font: 'subtitle', space_before_pt: Math.round(pitch * 0.4), line_pt: Math.round(s.body_pt * 1.5) },
      Editor: { align: 'center', space_before_pt: Math.round(pitch * 0.4), line_pt: Math.round(s.body_pt * 1.5) },
      // An epigraph, whose line it is, and what else a part's page says under its title.
      Epigraph: { align: 'center', italic: true, first_line_indent_in: 0, space_after_pt: pitch, line_pt: pitch },
      EpigraphSource: { align: 'right', first_line_indent_in: 0, space_after_pt: pitch, line_pt: pitch },
      PartText: { align: 'center', first_line_indent_in: 0, space_after_pt: pitch, line_pt: pitch },
      Closing: { align: 'center', first_line_indent_in: 0, space_before_pt: pitch, line_pt: pitch },
      Listed: { align: 'left', first_line_indent_in: 0 },
    },
    dashStays: s.dash_stays,
    titlesOnRight: s.titles_on_right,
    endOnBlankEven: s.end_blank_even,
  });
  const problems = validateTheme(theme);
  if (problems.length) throw new Error(`The settings make a theme that is not valid: ${problems.map((p) => `${p.path} ${p.message}`).join('; ')}`);
  return theme;
}

// The inside margin a frame needs and the one the author set doesn't give, or null where there is room.
function frameCrowds(given, theme) {
  const s = withDefaultSettings(given);
  const room = roomFor(theme.frame, theme.trim, textInMargins(s));
  return room && theme.margins.inside_in < room.inside_in ? room.inside_in : null;
}

// What a book's pages are limited to under these settings, for showing before a build.
const limitsFor = (s) => printerOf(s.printer).pageLimits(s.format, s.trim.width_in, s.trim.height_in, s.paper);

module.exports = { PAGE_TURNS, BLEED_IN, DEFAULT_SETTINGS, DESIGN_KEYS, FAMILY, PAPER_NAMES, anyFrame, automaticInside, choices, frameCrowds, limitsFor, themeFromSettings, validateSettings, withDefaultSettings };
