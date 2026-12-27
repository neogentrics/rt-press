'use strict';
const { matterKind } = require('../import/outline');
const { textOfNode } = require('../../shared/book-model');
// From a book and the author's choices to a file a printer takes: set the pages, finish the PDF, check it, and make the page
// pictures for the preview. Each step says what it is doing, so the window can show it.
const fs = require('node:fs');
const path = require('node:path');
const { runChecks } = require('../checks');
const { finishPdf } = require('../pdf/finish');
const { renderPages } = require('../typesetter');
const { evenBottoms } = require('../steer/even');
const { repairAll, strandedMoves } = require('../steer/repair');
const { keepWordsWhole } = require('../steer/words');
const { quoteBalanceIssues, smartQuotes } = require('../../shared/quotes');
const { checkFonts } = require('../typeset/check-fonts');
const computerFonts = require('../typeset/computer-fonts');
const { resolveFont } = require('../typeset/resolve-fonts');
const { readFaces } = require('../typeset/font-file');
const { generateTypst } = require('../typeset/typst-source');
const { placeImages, typesetBook } = require('../typeset/typeset-book');
const { artChecks } = require('../checks/art');
const { pictureKeys } = require('../../shared/book-model');
const { BLEED_IN } = require('../../shared/print-rules');
const { printerOf } = require('../../shared/printers');
const { BOOK_LANGUAGES, bookLanguage, knownLanguage } = require('../../shared/languages');
const { curlBook } = require('./book-quotes');
const { clearOf } = require('../artwork/frame-art');
const { anyFrame, automaticInside, frameCrowds, themeFromSettings, validateSettings, withDefaultSettings } = require('./settings');

const PREVIEW_PPI = 80;

// The words Press puts on a title page, in the book's language.
const TITLE_WORDS = {
  en: { book: 'Book', by: 'By', 'written-by': 'Written by:', editor: 'Edited by' },
  es: { book: 'Libro', by: 'Por', 'written-by': 'Escrito por:', editor: 'Edición de' },
  fr: { book: 'Tome', by: 'Par', 'written-by': 'Écrit par :', editor: 'Édité par' },
  de: { book: 'Band', by: 'Von', 'written-by': 'Geschrieben von:', editor: 'Herausgegeben von' },
};

// The series as a book says it: its name, then "Book 3". "3", "III" or "Three" is said as Book 3; "Book Three" or "The last of
// them" is said as it was typed.
function seriesWords(details, language) {
  const words = TITLE_WORDS[bookLanguage(knownLanguage(language) ?? 'en').code] ?? TITLE_WORDS.en;
  const number = String(details.book_number ?? '').trim();
  return { name: String(details.series ?? '').trim(), number: number && /^\S+$/u.test(number) ? `${words.book} ${number}` : number };
}

// The title pages Press makes. The full one has the title, the subtitle, the series and its lines, and the author; with any
// of the series lines, or words before the name, the author stands at the foot of the page, under a rule where there is
// something for the rule to divide. The half title has the same upper lines and nobody's name. An empty line leaves no gap.
function titlePageDocument(book, settings, details, { half = false } = {}) {
  const line = (role, text) => ({ type: 'paragraph', attrs: { role }, content: text ? [{ type: 'text', text }] : [] });
  const words = TITLE_WORDS[bookLanguage(knownLanguage(settings.language) ?? 'en').code] ?? TITLE_WORDS.en;
  const said = seriesWords(details, settings.language);
  const edition = String(details.edition ?? '').trim();
  const series = [
    ...(details.series ? [line('Series', details.series)] : []),
    ...(said.number ? [line('SeriesLine', said.number)] : []),
    ...(edition && (!half || settings.half_title_edition) ? [line('SeriesLine', edition)] : []),
  ];
  const content = [line('Title', details.title || book.title || 'Untitled'), ...(details.subtitle ? [line('Subtitle', details.subtitle)] : []), ...(settings.title_ornament ? [line('TitleMark', settings.title_ornament)] : []), ...series];
  if (half) return { type: 'doc', content };
  const before = words[settings.author_line];
  const foot = [
    ...(details.author ? [line('Author', before ? `${before} ${details.author}` : details.author)] : []),
    ...(details.editor ? [line('Editor', `${words.editor} ${details.editor}`)] : []),
  ];
  const placed = foot.length && (series.length || before || details.editor);
  return { type: 'doc', content: [...content, ...(placed ? [line(series.length ? 'TitleRule' : 'TitleFoot', '')] : []), ...foot] };
}

// A page from RT Story Tracker that names the author, with the name from the Author box. With the box empty it names nobody.
function inAuthorsName(section, details) {
  if (!section.byAuthor || !details.author) return section;
  if (section.byAuthor === 'title') return { ...section, title: `${section.title} ${details.author}` };
  const lines = [`Copyright © ${section.byAuthor} ${details.author}`, 'All rights reserved.'].map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] }));
  return { ...section, document: { ...section.document, content: [...lines, ...section.document.content] } };
}

// The book as it is set: the author's pages in their order, with the title page and the contents page filled in, or put at the
// front if the choices ask for one the book doesn't hold; in the book's language, with its straight quotes curled for it.
function withFrontMatter(book, settings, details) {
  const wanted = { 'title-page': settings.title_page, contents: settings.contents };
  const language = knownLanguage(settings.language) ?? 'en';
  // The contents page's heading, where it is the one Press wrote, follows the book's language.
  const ours = new Set(BOOK_LANGUAGES.map((l) => l.contents));
  const sections = book.sections
    .filter((s) => !(s.generated && !wanted[s.kind]))
    // A copyright page that would hold only the author's name is not printed while there is no name.
    .filter((s) => !(s.byAuthor && !details.author && !s.document.content.length))
    .map((s) => inAuthorsName(s, details))
    .map((s) => (s.generated && s.kind === 'title-page' ? { ...s, document: titlePageDocument(book, settings, details) } : s))
    .map((s) => (s.generated && s.kind === 'contents' && ours.has(s.title) ? { ...s, title: bookLanguage(language).contents } : s));
  const front = [];
  if (settings.title_page && !sections.some((s) => s.kind === 'title-page')) front.push({ type: 'matter', id: 'title-page', kind: 'title-page', placement: 'front', title: '', folio: false, document: titlePageDocument(book, settings, details) });
  const contents = settings.contents && !sections.some((s) => s.kind === 'contents') ? [{ type: 'matter', id: 'contents', kind: 'contents', placement: 'front', title: bookLanguage(language).contents, document: { type: 'doc', content: [] } }] : [];
  const titled = sections.findIndex((s) => s.kind === 'title-page');
  sections.splice(titled + 1, 0, ...contents);
  if (settings.half_title) front.unshift({ type: 'matter', id: 'half-title', kind: 'title-page', placement: 'front', title: '', folio: false, document: titlePageDocument(book, settings, details, { half: true }) });
  const closing = String(settings.closing_line ?? '').replace(/\s+/gu, ' ').trim();
  const last = sections.findLastIndex((s) => s.type === 'chapter');
  if (closing && last >= 0) {
    const { document } = sections[last];
    sections[last] = { ...sections[last], document: { ...document, content: [...document.content, { type: 'paragraph', attrs: { role: 'Closing' }, content: [{ type: 'text', text: closing }] }] } };
  }
  return curlBook({ ...book, title: details.title || book.title, language, sections: [...front, ...sections] }, bookLanguage(language).quotes);
}

// Why a font can't be had at all, in a sentence.
const fontRefused = ({ asked, error }) => (error.why === 'not-here'
  ? `${asked} isn’t on this computer and doesn’t come with RT Press. Choose another font.`
  : `${asked} can’t be used: ${error.reason}. Choose another font.`);

// What each of the design's fonts is set in, checked against everything the book asks of it. Returns { ok: false, messages,
// parts } when the book can't be set with them; otherwise { ok: true, fontMap, fontPaths, fonts }. A computer's own font is
// copied into the build's folder, so the typesetter is shown that file and not the whole computer.
function prepareFonts({ book, theme, fontFolder, workDir, computerFontFolders }) {
  let scanned = null;
  const computer = () => (scanned ??= computerFonts.scan(computerFontFolders ?? computerFonts.fontFolders()));
  const jobs = Object.fromEntries(Object.entries(theme.fonts).map(([job, asked]) => [job, resolveFont(asked, { bundledFolder: fontFolder, computer })]));
  const all = [...new Map(Object.values(jobs).map((font) => [font.asked, font])).values()];
  const refuse = (parts) => ({ ok: false, reason: 'fonts', messages: parts.join(' '), parts });
  const refused = all.filter((font) => font.error);
  if (refused.length) return refuse(refused.map(fontRefused));
  // A book is checked against everything it asks of the fonts; the cover, which has no book, only that they exist.
  const problems = book ? checkFonts(generateTypst({ book, theme, art: Object.fromEntries([...book.sections.filter((s) => s.type === 'art').map((s) => [s.id, 'art.png']), ...pictureKeys(book).map((key) => [`pic-${key}`, 'art.png'])]) }).uses, jobs) : [];
  if (problems.length) return refuse(problems.map((p) => p.message));

  const copies = path.join(workDir, 'computer-fonts');
  fs.rmSync(copies, { recursive: true, force: true });
  const files = [...new Set(all.filter((font) => font.source === 'computer').flatMap((font) => Object.values(font.styles).map((face) => face.file)))];
  if (files.length) fs.mkdirSync(copies, { recursive: true });
  files.forEach((file, i) => fs.copyFileSync(file, path.join(copies, `${i}${path.extname(file).toLowerCase()}`)));
  const capHeight = (job) => readFaces(jobs[job].styles.regular.file)[jobs[job].styles.regular.index].capHeight ?? undefined;
  return {
    ok: true,
    capHeights: { body: capHeight('body'), dropcap: capHeight('dropcap') },
    fontMap: Object.fromEntries(all.map((font) => [font.asked, font.family])),
    fontPaths: files.length ? [fontFolder, copies] : [fontFolder],
    fonts: all.map(({ asked, family, source, why, reason }) => ({ asked, family, source, why, reason })),
  };
}

// The house rules a finished file alone can't answer: they need the book, or where its words fell. Neither stops the file.
// What a printer's previewer is likely to say about a page that is right. Said only where the book has what sets it off.
function previewerNotes(theme, settings) {
  if (!theme.frame || theme.frame.style === 'none' || printerOf(settings.printer).id !== 'kdp') return [];
  return [{
    id: 'previewer-frame', title: 'What KDP’s previewer may say about the frame', ok: true, house: true, advice: true, pages: [], findings: [],
    summary: settings.bleed
      ? 'its previewer may mark a frame or border as outside the margins. The frame is measured from the trim and kept inside what KDP allows, so look at it there and approve it if it looks right'
      : 'its previewer may mark a frame or border as too near the edge. If it does, move the frame further in, or turn Bleed on',
  }];
}

function houseChecks({ book, units, splitWords }) {
  const listed = (at) => (at.length > 12 ? `${at.slice(0, 12).join(', ')} and ${at.length - 12} more` : at.join(', '));
  const house = (id, title, findings, passed, failed) => {
    const at = [...new Set(findings.map((f) => f.page))].sort((a, b) => a - b);
    return { id, title, ok: true, house: true, ...(findings.length ? { advice: true } : {}), summary: findings.length ? `${failed} (page ${listed(at)})` : passed, pages: at, findings };
  };
  const startOf = new Map(units.map((u) => [u.id, u.page]));
  // The book's own words, with straight quotes read as they will be curled.
  const unpaired = book.sections.filter((section) => section.document && startOf.has(section.id)).flatMap((section) => {
    const paragraphs = section.document.content.flatMap((b) => (b.type === 'document' ? b.content : b.type === 'paragraph' ? [b] : []));
    const issues = quoteBalanceIssues(paragraphs.map((p) => smartQuotes((p.content ?? []).map((n) => n.text ?? ' ').join('')).text));
    return issues.length ? [{ page: startOf.get(section.id), message: section.title }] : [];
  });
  // Pages that look like several run together: a heading inside one that names another page of the book, or far more words
  // than a copyright page or a dedication has. It usually means the file's headings weren't read as they were meant.
  const wordsIn = (section) => textOfNode(section.document).split(/\s+/u).filter(Boolean).length;
  const together = book.sections.filter((section) => section.document && !section.generated && section.kind !== 'contents' && startOf.has(section.id)).flatMap((section) => {
    const named = section.document.content.some((b) => b.type === 'paragraph' && b.attrs?.role === 'Subheading' && matterKind(textOfNode(b)));
    const long = (section.kind === 'copyright' && wordsIn(section) > 450) || (section.kind === 'dedication' && wordsIn(section) > 250);
    return named || long ? [{ page: startOf.get(section.id), message: section.title || section.kind }] : [];
  });
  return [
    house('pages-apart', 'Front and back matter are on pages of their own', together, 'no page looks like several run together', 'look under Pages and their order: more than one page of the book seems to be run together'),
    house('split-words', 'No word is split across a page turn', splitWords.map((page) => ({ page, message: 'ends inside a word' })), 'no word is split across a page turn', 'a word is split across a page turn'),
    house('quotes-paired', 'Every quotation mark has its partner', unpaired, 'every quotation mark pairs', 'quotation marks that don’t pair, in what begins here'),
  ];
}

// A page count pinned too low stops the typesetter. The author is told what would fit, not shown the typesetter's own error.
function plainFailure(result, settings) {
  if (result.ok || result.reason !== 'typesetter') return result;
  const found = /the book runs (\d+) pages and cannot be pinned to (\d+)/.exec(String(result.messages ?? ''));
  if (!found) return result;
  const runs = Number(found[1]);
  const least = settings.end_blank_even ? runs + 1 + ((runs + 1) % 2) : runs;
  return { ...result, reason: 'pin', messages: `The book can’t be held to ${found[2]} pages. Pin it to ${least} or more, or empty the box to let the book take the pages it needs.` };
}

async function buildBook(options) {
  return plainFailure(await setBook(options), withDefaultSettings(options.settings));
}

// Returns { ok, ... }. When it can't set the book, { ok: false, reason, messages }; otherwise the finished PDF and everything
// the window shows: pages, the checks, the section start pages, the preview pictures, and how long each step took.
//   quick   only the pages as pictures, set once with no repair, no evening and no checks, for seeing a change of design at
//           once. `assumePages` is the count the inside margin is taken for.
async function setBook({ book, settings: given, details = {}, keep = [], workDir, fontFolder, computerFontFolders = null, resourcesPath = null, now = () => new Date(), onStep = () => {}, quick = false, assumePages = null, images = {} }) {
  const settings = withDefaultSettings(given);
  const problems = validateSettings(settings);
  if (problems.length) return { ok: false, reason: 'settings', problems, messages: problems.map((p) => p.message).join('. ') };
  if (!book?.sections?.some((s) => s.type === 'chapter')) return { ok: false, reason: 'no-book', messages: 'There is no book to set yet. Import some chapters first.' };

  // A picture page whose picture isn't there (a book moved from another project) is said, not left out.
  const missing = book.sections.find((s) => s.type === 'art' && !images[s.id]);
  if (missing) return { ok: false, reason: 'art', messages: `The picture for “${missing.title || missing.image?.name}” is not in this project. Choose it again under Pages and their order.` };

  if (pictureKeys(book).some((key) => !images[`pic-${key}`])) return { ok: false, reason: 'art', messages: 'A picture among the words is not in this project. Bring the book in again.' };

  const timings = {};
  const toSet = withFrontMatter(book, settings, details);
  const bleed_in = settings.bleed ? BLEED_IN : 0;
  fs.mkdirSync(workDir, { recursive: true });
  // The names running heads give.
  const heads = { title: toSet.title, author: details.author ?? '' };
  const found = prepareFonts({ book: toSet, theme: themeFromSettings(settings, { details: heads }), fontFolder, workDir, computerFontFolders });
  if (!found.ok) return found;
  const common = { book: toSet, fontPaths: found.fontPaths, fontMap: found.fontMap, resourcesPath, targetPages: settings.pin_pages ?? null, images, edges: printerOf(settings.printer).bleed };

  const timestamp = Math.floor(now().getTime() / 1000);

  // The inside margin, unless the author set one, comes from the page count, and the page count depends on the margin. A pinned
  // count is the count. Otherwise the book is set and counted, starting from the narrowest margin, until the count asks for no
  // wider one: a wider margin can only make the book longer, so this ends.
  const automatic = settings.inside_in === null;
  const themeFor = (pages) => themeFromSettings(settings, { pages, capHeights: found.capHeights, details: heads });
  // Whether a count of pages asks for more at the spine than `was` gives: a wider inside margin, or a frame further in.
  const asksMore = (next, was) => next.margins.inside_in > was.margins.inside_in || next.frame.spine_in > was.frame.spine_in;
  // An inside margin the author set is never widened: where a frame needs more, the build says how much.
  const crowded = (theme) => {
    const needed = frameCrowds(settings, theme);
    return needed === null ? null : { ok: false, reason: 'settings', messages: `The frame needs an inside margin of at least ${needed} in. Set one that wide, or leave it empty to take it from the page count.` };
  };
  if (quick) {
    const draft = themeFor(settings.pin_pages ?? assumePages);
    if (crowded(draft)) return crowded(draft);
    const set = await typesetBook({ ...common, theme: draft, workDir: path.join(workDir, 'set'), output: path.join(workDir, 'draft.pdf'), bleed_in: 0, timestamp });
    if (!set.ok) return { ok: false, reason: 'typesetter', messages: set.messages };
    const pictures = await renderPages({ input: path.join(workDir, 'set', 'book.typ'), outDir: path.join(workDir, 'preview'), fontPaths: found.fontPaths, embeddedFonts: false, ppi: PREVIEW_PPI, resourcesPath });
    if (!pictures.ok) return { ok: false, reason: 'typesetter', messages: pictures.messages };
    return { ok: true, quick: true, pages: set.pages, units: set.units, preview: { dir: path.join(workDir, 'preview'), files: pictures.files } };
  }
  let theme = themeFor(settings.pin_pages ?? 24);
  if ((automatic || anyFrame(theme.frame.style, theme.part.frame)) && !settings.pin_pages) {
    const t0 = Date.now();
    onStep('Counting the pages');
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const counted = await typesetBook({ ...common, theme, workDir: path.join(workDir, 'count'), output: path.join(workDir, 'count.pdf'), bleed_in: 0, timestamp });
      if (!counted.ok) return { ok: false, reason: 'typesetter', messages: counted.messages };
      const next = themeFor(counted.pages);
      if (!asksMore(next, theme)) break;
      theme = next;
    }
    timings.count = Date.now() - t0;
  }
  if (crowded(theme)) return crowded(theme);

  // Everything that depends on the margin: the repair, the even bottoms and the pages themselves.
  const setPages = async () => {
    // Page turns: find the pages that end in the middle of a sentence and start those sentences on the next page. The repair is
    // set without bleed (the pages fall the same) and gives back a list of steers; the book itself is never changed.
    let steers = [];
    let repair = null;
    const maxPushLines = settings.page_turns === 'keep' ? 2 : 3;
    // A setting for measuring: where everything lands, without bleed.
    const set = (list) => typesetBook({ ...common, theme, workDir: path.join(workDir, 'repair'), output: path.join(workDir, 'repair.pdf'), steers: list, trace: true, bleed_in: 0, timestamp });
    if (settings.page_turns !== 'off') {
      const t0 = Date.now();
      onStep('Setting the pages');
      const outcome = await repairAll({
        set,
        readPdfBytes: (r) => fs.readFileSync(r.output),
        book: toSet,
        theme,
        maxRounds: 4,
        // Keeping the page count, a move may leave its page at most two lines short, which is the owner's script's limit. With
        // pages allowed, three.
        maxPushLines,
        keepPages: settings.page_turns === 'keep',
        keep,
        onProgress: ({ round, midSentence }) => onStep(`Repairing page turns, round ${round + 1}: ${midSentence} split a sentence`),
      });
      steers = outcome.steers;
      const first = outcome.history[0];
      if (first?.midSentence !== undefined && outcome.turns) {
        repair = { mode: settings.page_turns, ...outcome.report, before: first.midSentence, after: outcome.report.left.length, pushes: steers.length, rounds: outcome.history.length - 1, pagesBefore: first.pages, pagesAfter: outcome.final.pages };
      }
      timings.repair = Date.now() - t0;
    }

    // No word is left split across a page turn. After the repair, since moving a sentence moves where the pages end.
    const t3 = Date.now();
    onStep('Keeping words whole across page turns');
    const holds = (result) => !strandedMoves({ result, steers, theme, maxPushLines }).length;
    const words = await keepWordsWhole({ set: (more) => set([...steers, ...more]), readPdfBytes: (r) => fs.readFileSync(r.output), book: toSet, theme, keepPages: settings.page_turns !== 'grow' || Boolean(settings.pin_pages), holds });
    steers = [...steers, ...words.steers];
    timings.words = Date.now() - t3;

    // Even page bottoms: after the repair, because moving a sentence is what leaves most pages short.
    let even = null;
    if (settings.even_bottoms) {
      const t0 = Date.now();
      onStep('Evening the page bottoms');
      const outcome = await evenBottoms({ set: (air) => set([...steers, ...air]), theme });
      steers = [...steers, ...outcome.steers];
      even = outcome.report;
      timings.even = Date.now() - t0;
    }

    onStep('Setting the pages');
    const raw = await typesetBook({ ...common, theme, steers, workDir: path.join(workDir, 'set'), output: path.join(workDir, 'typst.pdf'), bleed_in, timestamp });
    return { raw, steers, repair, even, splitWords: words.left };
  };

  let pages = await setPages();
  // Letting pages be added can carry a book into the next band of KDP's table. Then it is set again with that band's margin.
  for (let again = 0; again < 2 && pages.raw.ok && !settings.pin_pages && asksMore(themeFor(pages.raw.pages), theme); again += 1) {
    theme = themeFor(pages.raw.pages);
    if (crowded(theme)) return crowded(theme);
    pages = await setPages();
  }
  const { raw, steers, repair, even, splitWords } = pages;
  if (!raw.ok) return { ok: false, reason: 'typesetter', messages: raw.messages };
  timings.set = Math.round(raw.compileMs + raw.evalMs);

  onStep('Finishing the file');
  const t1 = Date.now();
  const finished = finishPdf(fs.readFileSync(raw.output), { bleed_in, edges: printerOf(settings.printer).bleed });
  timings.finish = Date.now() - t1;

  onStep('Checking the file');
  const t2 = Date.now();
  const frameRoom = theme.frame.style === 'drawing' ? (recto) => clearOf(theme.frame, theme.trim, recto) : null;
  const foot_in = theme.frame.style !== 'none' ? theme.margins.bottom_in : 0;
  const report = runChecks(finished.data, { printer: settings.printer, format: settings.format, trim: settings.trim, paper: settings.paper, bleed: settings.bleed, foot_in, frameRoom });
  timings.check = Date.now() - t2;
  const artReport = artChecks({ book, bleed_in, units: raw.units });

  // The preview is set without bleed so the pages show the trim; the pages fall the same way, because margins are measured
  // from the trim.
  onStep('Making the preview');
  const previewDir = path.join(workDir, 'preview');
  const previewSource = generateTypst({ ...common, theme, steers, bleed_in: 0, art: placeImages(workDir, images) }).source;
  const input = path.join(workDir, 'preview.typ');
  fs.writeFileSync(input, previewSource);
  const pictures = await renderPages({ input, outDir: previewDir, fontPaths: found.fontPaths, embeddedFonts: false, ppi: PREVIEW_PPI, resourcesPath });
  timings.preview = Math.round(pictures.ms);

  return {
    ok: true,
    pdf: finished.data,
    changes: finished.changes,
    pages: raw.pages,
    contentPages: raw.contentPages,
    units: raw.units,
    notes: raw.notes,
    repair,
    even,
    fonts: found.fonts,
    // What set the inside margin: the author, a frame that needed more than the page count gives, or the page count.
    margins: { inside_in: theme.margins.inside_in, from: !automatic ? 'own' : theme.frame.style !== 'none' && theme.margins.inside_in > automaticInside(raw.pages, settings.printer) ? 'frame' : 'page-count' },
    checks: [...report.results, ...artReport, ...houseChecks({ book, units: raw.units, splitWords }), ...previewerNotes(theme, settings)].map(({ id, title, ok, advice, house, summary, parts, pages: at, findings }) => ({ id, title, ok, summary, parts, pages: at, findings: findings ?? [], ...(advice ? { advice } : {}), ...(house ? { house } : {}) })),
    ready: report.ok && artReport.every((c) => c.ok),
    preview: pictures.ok ? { dir: previewDir, files: pictures.files } : null,
    previewMessages: pictures.ok ? '' : pictures.messages,
    timings,
    limits: { format: settings.format },
  };
}

module.exports = { seriesWords, buildBook, houseChecks, prepareFonts, previewerNotes, withFrontMatter };
