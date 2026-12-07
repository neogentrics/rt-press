'use strict';
// 1.1: page frames. Where a frame's lines fall, read from finished files of made-up books: mirrored, clear of the spine, inside
// the printer's margins and clear of every word. And the printer's rules stay hard for a frame as for anything else.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { runChecks } = require('../src/main/checks');
const { pageMarks } = require('../src/main/pdf/content');
const { finishPdf } = require('../src/main/pdf/finish');
const { readPdf } = require('../src/main/pdf/read');
const { textLines } = require('../src/main/pdf/text');
const { buildBook } = require('../src/main/press/pipeline');
const { DETAILS, practiceBook } = require('../src/main/press/practice');
const { automaticInside, themeFromSettings, validateSettings, withDefaultSettings } = require('../src/main/press/settings');
const { ThemeShelf } = require('../src/main/press/theme-shelf');
const { prepare, sources } = require('../src/main/typeset/bundled-fonts');
const { typesetBook } = require('../src/main/typeset/typeset-book');
const { generateTypst } = require('../src/main/typeset/typst-source');
const { FRAME_STYLES, NEAR_GAP_PT, TEXT_GAP_PT, frameDepth, frameShapes } = require('../src/shared/page-frame');
const { makePdf } = require('./helpers/pdf.cjs');
const { TEST_FONTS, fakeBook, fakeTheme } = require('./helpers/fake-book.cjs');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rtpress-frame-'));
test.after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5 }));
const skip = !sources().every(({ from }) => fs.existsSync(from)) && 'run "npm install"';
const HALF = 0.5; // what a measurement may be out by, in points

const FRAME = { style: 'line', weight_pt: 1, spine_in: 0.625, outside_in: 0.375, top_in: 0.375, bottom_in: 0.375, onBlank: true };
const TRIM = { width_in: 6, height_in: 9 };

// The box round the ink of some lines: each path, and half its weight to every side.
const inkOf = (lines) => lines.reduce((box, { x0, y0, x1, y1, weight }) => [Math.min(box[0], x0 - weight / 2), Math.min(box[1], y0 - weight / 2), Math.max(box[2], x1 + weight / 2), Math.max(box[3], y1 + weight / 2)], [Infinity, Infinity, -Infinity, -Infinity]);
const shapeInk = (shapes) => inkOf(shapes.map((s) => ({ x0: Math.min(...s.points.map((p) => p[0])), y0: Math.min(...s.points.map((p) => p[1])), x1: Math.max(...s.points.map((p) => p[0])), y1: Math.max(...s.points.map((p) => p[1])), weight: s.weight_pt })));
const close = (actual, wanted, what) => assert.ok(Math.abs(actual - wanted) <= HALF, `${what}: ${actual.toFixed(2)}, wanted ${wanted.toFixed(2)}`);

test('each frame stands as far from each edge as it is told, and a left-hand page is the mirror of a right-hand one', () => {
  for (const style of FRAME_STYLES.filter((s) => !['none', 'drawing'].includes(s))) {
    for (const weight_pt of [0.75, 4]) {
      const frame = { ...FRAME, style, weight_pt, top_in: 0.5, bottom_in: 0.4 };
      const [recto, verso] = [true, false].map((side) => frameShapes(frame, TRIM, side));
      const [left, top, right, bottom] = shapeInk(recto);
      close(left, 0.625 * 72, `${style}: from the spine`);
      close(432 - right, 0.375 * 72, `${style}: from the outside`);
      close(top, 0.5 * 72, `${style}: from the top`);
      close(648 - bottom, 0.4 * 72, `${style}: from the bottom`);
      const flat = (shapes, flip) => shapes.flatMap((s) => s.points.map(([x, y]) => `${(flip ? 432 - x : x).toFixed(3)},${y.toFixed(3)},${s.weight_pt}`)).sort();
      assert.deepEqual(flat(verso, true), flat(recto, false), `${style} mirrors`);
      assert.ok(recto.every((s) => s.weight_pt >= 0.75), 'no line is thinner than KDP’s thinnest');
    }
  }
  assert.deepEqual(frameShapes({ ...FRAME, style: 'none' }, TRIM, true), []);
});

test('with no frame, the margins and the typesetter’s source are what they were without frames', () => {
  const theme = themeFromSettings({}, { pages: 100 });
  assert.deepEqual(theme.margins, { inside_in: 0.75, outside_in: 0.625, top_in: 0.8, bottom_in: 0.9 });
  assert.equal(generateTypst({ book: practiceBook(), theme }).source.includes('background:'), false);
  // A thick frame with running heads widens what it must, and nothing is ever made narrower.
  const framed = themeFromSettings({ frame_style: 'double', frame_weight_pt: 4, running_heads: 'book' }, { pages: 100 });
  for (const side of Object.keys(theme.margins)) assert.ok(framed.margins[side] >= theme.margins[side], side);
  assert.ok(framed.margins.inside_in > theme.margins.inside_in && framed.margins.top_in > theme.margins.top_in);
});

test('a frame keeps to what KDP asks at the spine of a book that thick', () => {
  const at = (pages) => themeFromSettings({ frame_style: 'line' }, { pages }).frame.spine_in;
  assert.deepEqual([at(24), at(500), at(600), at(800)], [0.625, 0.625, 0.75, 0.875]);
  assert.equal(themeFromSettings({ frame_style: 'line', frame_spine_in: 1 }, { pages: 800 }).frame.spine_in, 1);
});

const sample = () => {
  const practice = practiceBook();
  const again = practice.sections.map((s) => ({ ...s, id: `${s.id}-again`, title: `${s.title} Again` }));
  return { ...practice, sections: [{ type: 'part', id: 'part-one', title: 'Over the Water' }, ...practice.sections, ...again] };
};
let built = 0;
const build = (settings, book = sample()) => buildBook({ book, settings: withDefaultSettings({ contents: true, page_turns: 'off', even_bottoms: false, ...settings }), details: DETAILS, workDir: path.join(scratch, `book-${(built += 1)}`), fontFolder: prepare({ folder: path.join(scratch, 'fonts') }), now: () => new Date(Date.UTC(2026, 11, 1)) });

// Every page of a finished file: what is drawn, where its words are, and its trim.
function pagesOf(pdf) {
  const doc = readPdf(pdf);
  return doc.pages().map((page) => {
    const trim = doc.rect(page.dict.TrimBox) ?? doc.rect(page.inherited.MediaBox);
    return { number: page.number, trim, marks: pageMarks(doc, page), lines: textLines(doc, page).filter((l) => l.text.trim()) };
  });
}

const BOOKS = [
  ['two lines, running heads and dashes round the page numbers', { book_theme: 'literary', body_font: 'Libre Baskerville', subtitle_font: 'Libre Baskerville', title_font: 'Playfair Display', body_pt: 10.5, line_height: 1.5, running_heads: 'book', head_style: 'italic', folio_dashes: true, frame_style: 'double' }],
  ['thick corners on a 5 × 8 without bleed', { trim: { width_in: 5, height_in: 8 }, bleed: false, running_heads: 'chapter', frame_style: 'corners', frame_weight_pt: 4, frame_edge_in: 0.25 }],
  ['the thinnest line on an 8.5 × 11, far from the spine', { trim: { width_in: 8.5, height_in: 11 }, body_pt: 14, frame_style: 'line', frame_weight_pt: 0.75, frame_spine_in: 1 }],
];

for (const [name, settings] of BOOKS) {
  test(`a built book framed with ${name}: every check passes, and on every page the frame is where it was put, clear of the words`, { skip }, async () => {
    const result = await build(settings);
    assert.equal(result.ok, true, result.messages);
    assert.deepEqual(result.checks.filter((c) => !c.ok).map((c) => c.summary), []);
    const { frame } = themeFromSettings(settings, { pages: result.pages });
    // The build says what set the inside margin, since a frame may need more than the page count gives.
    assert.equal(result.margins.from, result.margins.inside_in > automaticInside(result.pages) ? 'frame' : 'page-count');
    const depth = frameDepth(frame);
    for (const { number, trim, marks, lines } of pagesOf(result.pdf)) {
      const recto = number % 2 === 1;
      const [left, bottom, right, top] = inkOf(marks.strokes.map((s) => ({ ...s.box, weight: s.widthPt })));
      const [fromLeft, fromRight] = recto ? [frame.spine_in, frame.outside_in] : [frame.outside_in, frame.spine_in];
      close(left - trim[0], fromLeft * 72, `page ${number}, left`);
      close(trim[2] - right, fromRight * 72, `page ${number}, right`);
      close(trim[3] - top, frame.top_in * 72, `page ${number}, top`);
      close(bottom - trim[1], frame.bottom_in * 72, `page ${number}, bottom`);
      if (!marks.textBox) continue;
      const text = marks.textBox;
      const clear = (gap, least, what) => assert.ok(gap >= least - HALF, `page ${number}: ${gap.toFixed(2)} pt between the frame and the words ${what}`);
      clear(text.x0 - (left + depth), TEXT_GAP_PT, 'on the left');
      clear(right - depth - text.x1, TEXT_GAP_PT, 'on the right');
      clear(top - depth - text.y1, NEAR_GAP_PT, 'above');
      // The lowest words are a page number, which has nothing below the line it stands on.
      clear(Math.min(...lines.map((l) => l.y)) - (bottom + depth), NEAR_GAP_PT, 'below');
    }
  });
}

test('blank pages carry the frame unless it is turned off for them, and are still counted as blank', { skip }, async () => {
  const bare = (page) => page.lines.every((line) => line.y < page.trim[1] + 0.8 * 72);
  const on = pagesOf((await build({ frame_style: 'line' })).pdf);
  assert.ok(on.filter(bare).length >= 2, 'the book has blank pages');
  assert.ok(on.every((p) => p.marks.strokes.length > 0), 'every page has the frame');
  const off = await build({ frame_style: 'line', frame_on_blank: false });
  const without = pagesOf(off.pdf).filter((p) => p.marks.strokes.length === 0);
  assert.ok(without.length >= 2);
  assert.ok(without.every(bare), 'only blank pages are left without it');
  assert.deepEqual(off.checks.filter((c) => !c.ok), []);
});

test('the printer’s margins are hard for a frame too: one nearer an edge or the spine than KDP allows fails the file', { skip }, async () => {
  const check = async (frame, name) => {
    const theme = { ...fakeTheme, margins: { inside_in: 1, outside_in: 0.9, top_in: 0.9, bottom_in: 0.9 }, frame: { ...FRAME, ...frame } };
    const set = await typesetBook({ book: fakeBook(), theme, workDir: path.join(scratch, name), output: path.join(scratch, `${name}.pdf`), fontPaths: [prepare({ folder: path.join(scratch, 'fonts') })], fontMap: TEST_FONTS, bleed_in: 0.125, timestamp: 1 });
    assert.equal(set.ok, true, set.messages);
    const report = runChecks(finishPdf(fs.readFileSync(set.output), { bleed_in: 0.125 }).data, { format: 'paperback', trim: TRIM, paper: 'black-white', bleed: true });
    return report.results.filter((r) => r.id === 'outer-margins' || r.id === 'inside-margin').filter((r) => !r.ok).map((r) => r.id);
  };
  assert.deepEqual(await check({}, 'fine'), []);
  // The middle of a 4 pt line 0.378 in from the edge is inside KDP's 0.375 in; its outer half is not.
  assert.deepEqual(await check({ weight_pt: 4, outside_in: 0.35 }, 'thick'), ['outer-margins']);
  assert.deepEqual(await check({ spine_in: 0.3 }, 'binding'), ['inside-margin']);
});

test('a line is measured to its full thickness', () => {
  const body = { x: 60, y: 400, size: 12 };
  const run = (graphics) => runChecks(makePdf({ pages: Array.from({ length: 24 }, (_, i) => ({ size: [432, 648], text: [body], ...(i === 2 ? { graphics } : {}) })) }), { format: 'paperback', trim: TRIM, paper: 'black-white', bleed: false })
    .results.find((r) => r.id === 'outer-margins').ok;
  // A line whose middle is 19 pt from the top: 1 pt wide it stays outside KDP's 18 pt, 4 pt wide it doesn't.
  assert.equal(run('1 w 100 629 m 300 629 l S'), true);
  assert.equal(run('4 w 100 629 m 300 629 l S'), false);
});

test('a page with nothing but a frame is still a blank page, and one with a line across its middle is not', () => {
  const body = { x: 60, y: 400, size: 12 };
  const advised = (graphics) => Boolean(runChecks(makePdf({ pages: Array.from({ length: 24 }, (_, i) => (i === 7 || i === 8 ? { size: [432, 648], text: [], graphics } : { size: [432, 648], text: [body] })) }), { format: 'paperback', trim: TRIM, paper: 'black-white', bleed: false })
    .results.find((r) => r.id === 'blank-pages').advice);
  assert.equal(advised(''), true);
  assert.equal(advised('1 w 40 30 m 392 30 l 392 618 l 40 618 l h S'), true, 'a frame');
  assert.equal(advised('1 w 40 30 352 588 re S'), true, 'a frame drawn as a rectangle');
  assert.equal(advised('1 w 40 580 m 40 618 l 76 618 l S'), true, 'a corner');
  assert.equal(advised('1 w 100 324 m 332 324 l S'), false, 'a line across the middle');
  assert.equal(advised('0 g 40 30 20 20 re f'), false, 'something filled');
});

test('a frame that can’t be had is refused with the reason', { skip }, async () => {
  const messages = (settings) => validateSettings(withDefaultSettings(settings)).map((p) => p.message);
  assert.deepEqual(messages({ frame_style: 'line' }), []);
  assert.deepEqual(messages({ frame_style: 'line', frame_edge_in: 0.25 }), ['KDP keeps everything at least 0.375 in from the edge of a page with bleed, so the frame can’t stand nearer']);
  assert.deepEqual(messages({ frame_style: 'line', frame_edge_in: 0.25, bleed: false }), []);
  assert.deepEqual(messages({ frame_style: 'double', frame_spine_in: 1.25, frame_edge_in: 1.25, trim: { width_in: 4.5, height_in: 6.5, custom: true } }), ['that frame leaves too little room for text at this size']);
  assert.deepEqual(messages({ frame_style: 'wavy', frame_weight_pt: 0.5 }), ['a page frame is none, one line, two lines, corners or a drawing', 'a frame’s line is 0.75 to 4 points']);
  // An inside margin the author set is theirs: where the frame needs more, the build says how much rather than widening it.
  const result = await build({ frame_style: 'line', inside_in: 0.7 });
  assert.equal(result.ok, false);
  assert.match(result.messages, /^The frame needs an inside margin of at least 0\.\d+ in\./);
  const needed = Number(/at least ([\d.]+) in/.exec(result.messages)[1]);
  assert.equal((await build({ frame_style: 'line', inside_in: needed })).ok, true);
});

test('a Part’s page can have the book’s frame, none, or one of its own, and only that page’s margins make way', { skip }, async () => {
  const name = 'The Long Way Round the Water and Home Again by the Northern Road';
  const book = () => ({ ...sample(), sections: sample().sections.map((s) => (s.type === 'part' ? { ...s, title: name } : s)) });
  const made = async (settings) => {
    const result = await build(settings, book());
    assert.equal(result.ok, true, result.messages);
    assert.deepEqual(result.checks.filter((c) => !c.ok).map((c) => c.summary), []);
    const parts = new Set(result.units.filter((u) => u.kind === 'part').map((u) => u.page));
    assert.ok(parts.size > 0);
    return { result, pages: pagesOf(result.pdf), parts };
  };
  const lines = ({ pages, parts }) => ({ part: [...new Set(pages.filter((p) => parts.has(p.number)).map((p) => p.marks.strokes.length))], other: [...new Set(pages.filter((p) => !parts.has(p.number)).map((p) => p.marks.strokes.length))] });
  const plain = await made({});
  const only = await made({ frame_part_style: 'double', frame_weight_pt: 4, frame_spine_in: 0.9, frame_edge_in: 0.6 });
  assert.deepEqual(lines(only), { part: [2], other: [0] });
  // The rest of the book is set exactly as without it.
  const words = ({ pages, parts }) => pages.filter((p) => !parts.has(p.number)).map((p) => p.lines.map((l) => `${l.x?.toFixed(1)} ${l.y.toFixed(1)} ${l.text}`).join('\n'));
  assert.deepEqual(words(only), words(plain));
  const { frame } = themeFromSettings({ frame_part_style: 'double', frame_weight_pt: 4, frame_spine_in: 0.9, frame_edge_in: 0.6 }, { pages: only.result.pages });
  const depth = frameDepth({ ...frame, style: 'double' });
  for (const { number, trim, marks, lines: onPage } of only.pages.filter((p) => only.parts.has(p.number))) {
    const [left, bottom, right, top] = inkOf(marks.strokes.map((s) => ({ ...s.box, weight: s.widthPt })));
    const [fromLeft, fromRight] = number % 2 === 1 ? [frame.spine_in, frame.outside_in] : [frame.outside_in, frame.spine_in];
    close(left - trim[0], fromLeft * 72, `page ${number}, left`);
    close(trim[2] - right, fromRight * 72, `page ${number}, right`);
    // The lowest words are the page number, which has nothing below the line it stands on.
    for (const [gap, where] of [[top - depth - marks.textBox.y1, 'above'], [Math.min(...onPage.map((l) => l.y)) - (bottom + depth), 'below']]) assert.ok(gap >= NEAR_GAP_PT - HALF, `page ${number}: ${gap.toFixed(2)} pt ${where} the words`);
    assert.ok(marks.textBox.x0 - (left + depth) >= TEXT_GAP_PT - HALF && right - depth - marks.textBox.x1 >= TEXT_GAP_PT - HALF, 'a long name stays clear of the frame at the sides');
  }
  assert.deepEqual(lines(await made({ frame_style: 'line', frame_part_style: 'none' })), { part: [0], other: [1] });
  const both = lines(await made({ frame_style: 'double', frame_part_style: 'corners' }));
  assert.deepEqual(both, { part: [4], other: [2] });
  // The printer's rules and the author's own margin are treated as they are for any frame, except that a frame on Part pages
  // alone asks nothing of the margin the author set.
  assert.deepEqual(validateSettings(withDefaultSettings({ frame_part_style: 'line', frame_edge_in: 0.25 })).map((p) => p.path), ['frame_edge_in']);
  assert.deepEqual(validateSettings(withDefaultSettings({ frame_part_style: 'wavy' })).map((p) => p.message), ['a Part page’s frame is the same as the others, none, one line, two lines, corners or a drawing']);
  assert.equal((await made({ frame_part_style: 'line', inside_in: 0.6 })).result.margins.inside_in, 0.6);
  assert.equal(themeFromSettings({ frame_part_style: 'line' }, { pages: 800 }).frame.spine_in, 0.875);
});

test('a theme saved before there were frames still loads, with none', () => {
  const folder = path.join(scratch, 'shelf');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'book-themes.json'), JSON.stringify([{ id: 'own-1', name: 'Mine', design: { body_pt: 11 } }]));
  const mine = new ThemeShelf(folder).get('own-1');
  assert.deepEqual([mine.design.frame_style, mine.design.body_pt], ['none', 11]);
});
