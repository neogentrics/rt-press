'use strict';
// 1.1: a frame, and ornaments, from an author's own drawings. What Press reads from an SVG and what it refuses, that no line it draws is thinner
// than the printer takes, and that in finished files of made-up books the drawing stands where the frame was put, clear of the
// words. The drawings in fixtures/art are made up for these tests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { clearOf, depthsOf, drawingShapes } = require('../src/main/artwork/frame-art');
const { ornamentOf } = require('../src/main/artwork/ornament');
const { boundsOf, clearInside, placeDrawing } = require('../src/main/artwork/place');
const { MAX_BYTES, NOT_A_DRAWING, readDrawing } = require('../src/main/artwork/svg');
const { pageMarks } = require('../src/main/pdf/content');
const { readPdf } = require('../src/main/pdf/read');
const { textLines } = require('../src/main/pdf/text');
const { buildBook } = require('../src/main/press/pipeline');
const { DETAILS, practiceBook } = require('../src/main/press/practice');
const { Session } = require('../src/main/press/session');
const { themeFromSettings, validateSettings, withDefaultSettings } = require('../src/main/press/settings');
const { openStore } = require('../src/main/press/store');
const { ThemeShelf } = require('../src/main/press/theme-shelf');
const { prepare, sources } = require('../src/main/typeset/bundled-fonts');
const { designOf, sameDesign, STARTER_THEMES } = require('../src/shared/book-themes');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rtpress-art-'));
test.after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5 }));
const skip = !sources().every(({ from }) => fs.existsSync(from)) && 'run "npm install"';
const HALF = 0.5; // what a measurement may be out by, in points
const TRIM = { width_in: 6, height_in: 9 };

const fixture = (name) => path.join(__dirname, 'fixtures', 'art', name);
const FRAME_SVG = fs.readFileSync(fixture('frame.svg'), 'utf8');
const PART_SVG = fs.readFileSync(fixture('part.svg'), 'utf8');
const svg = (inside, more = 'viewBox="0 0 100 150"') => `<svg xmlns="http://www.w3.org/2000/svg" ${more}>${inside}</svg>`;
const FRAMED = { frame_style: 'drawing', frame_art: FRAME_SVG, frame_art_name: 'frame.svg' };

const close = (actual, wanted, what, by = HALF) => assert.ok(Math.abs(actual - wanted) <= by, `${what}: ${actual.toFixed(2)}, wanted ${wanted.toFixed(2)}`);
// The box round the ink of placed shapes: each path, and half its line to every side.
const inkOf = (shapes) => shapes.reduce((box, shape) => {
  const b = boundsOf(shape.path);
  const half = shape.weight_pt / 2;
  return [Math.min(box[0], b.x0 - half), Math.min(box[1], b.y0 - half), Math.max(box[2], b.x1 + half), Math.max(box[3], b.y1 + half)];
}, [Infinity, Infinity, -Infinity, -Infinity]);

test('a drawing is read as plain shapes: styles, groups, copies, ovals and arcs, and a white sheet behind it left out', () => {
  const { shapes } = readDrawing(FRAME_SVG);
  // Two boxes, and in each of four corners a curl and a lozenge. The sheet is the paper.
  assert.equal(shapes.length, 10);
  assert.deepEqual(shapes.slice(0, 2).map((s) => [s.stroke, s.fill, s.square]), [[1.4, false, true], [0.1, false, true]]);
  assert.equal(shapes.filter((s) => s.fill).length, 4);
  // A copy turned over stands where its turning puts it.
  const [left, right] = [shapes[2], shapes[4]].map((s) => boundsOf(s.path));
  close(left.x0, 360 - right.x1, 'mirrored copy', 1e-6);
  close(left.y0, right.y0, 'level', 1e-6);
  // An arc ends where it is sent, and bulges as far as its radius.
  const arc = readDrawing(svg('<path fill="none" stroke="black" d="M10 50A40 40 0 0 1 90 50"/>')).shapes[0];
  const box = boundsOf(arc.path);
  close(box.y0, 10, 'top of the arc', 0.05);
  assert.deepEqual([box.x0, box.x1, box.y1].map((n) => Math.round(n * 1000) / 1000), [10, 90, 50]);
  const shapesOf = (inside) => readDrawing(svg(inside)).shapes;
  // Short ways of writing a path.
  assert.deepEqual(shapesOf('<path d="m10,10h20v20h-20z"/>')[0].path.map((s) => s[0]), ['M', 'L', 'L', 'L', 'Z']);
  assert.equal(shapesOf('<path d="M0 0a5 5 0 011 1z"/>').length, 1);
  assert.deepEqual(boundsOf(shapesOf('<g transform="translate(5 5) scale(2)"><rect width="10" height="10"/></g>')[0].path), { x0: 5, y0: 5, x1: 25, y1: 25 });
  // What isn't painted isn't there; every colour but white is ink.
  assert.equal(shapesOf('<rect width="9" height="9" fill="#c00"/><rect width="9" height="9" display="none"/><g visibility="hidden"><rect width="9" height="9"/></g><rect width="9" height="9" fill="none"/><line x1="0" y1="0" x2="9" y2="9"/>').length, 1);
});

test('what Press can’t see the lines of is refused, in plain words', () => {
  const refused = (source, words) => assert.throws(() => readDrawing(source), (error) => error.name === 'Error' && words.test(error.message), words);
  assert.throws(() => readDrawing('\u0089PNG\r\n\u001a\n'), { message: NOT_A_DRAWING });
  assert.throws(() => readDrawing(`\u0089PNG${'x'.repeat(2 * MAX_BYTES)}`), { message: NOT_A_DRAWING });
  refused(svg('<image href="data:image/png;base64,AAAA"/>'), /holds a picture.*can’t read the lines/);
  refused(svg('<text x="1" y="9">hello</text>'), /lettering as text.*into shapes/);
  refused(svg('<rect width="9" height="9" fill="url(#shade)"/>'), /gradient or a pattern/);
  refused(svg('<g clip-path="url(#c)"><rect width="9" height="9"/></g>'), /clipping/);
  refused(svg('<path d="M0 0H9" stroke="black" stroke-dasharray="2 2"/>'), /dashed/);
  refused(svg('<rect width="90" height="90"/><rect x="10" y="10" width="20" height="20" fill="white"/>'), /white shapes/);
  refused(svg('<style>g > rect { fill: black }</style><rect width="9" height="9"/>'), /styles/);
  refused(svg(''), /nothing drawn/);
  refused(svg('<path d="M0 0 L"/>'), /can’t be read/);
  refused(svg('<defs><g id="a"><use href="#a"/><use href="#a"/></g></defs><use href="#a"/>'), /too large or too detailed/);
  refused(svg(`<path d="M0 0${'L1 1 2 0 '.repeat(3000)}"/>`), /too large or too detailed/);
  // A white box inside a black outline covers no ink.
  assert.equal(readDrawing(svg('<rect width="90" height="90" fill="white" stroke="black"/><rect x="5" y="5" width="80" height="80" fill="white" stroke="black"/>')).shapes.length, 2);
});

test('placed, a drawing’s ink fills the frame, no line is under 0.75 pt, and a thin filled shape gets one round it', () => {
  const rect = { x0: 45, y0: 27, x1: 405, y1: 621 };
  const drawing = readDrawing(svg('<rect x="0" y="0" width="100" height="150" fill="none" stroke="black" stroke-width="0.01"/><rect x="10" y="10" width="80" height="0.05"/><rect x="10" y="20" width="80" height="4"/><path d="M40 4L60 4L50 8Z"/>'));
  for (const flip of [false, true]) {
    const placed = placeDrawing(drawing, rect, { flip });
    const [x0, y0, x1, y1] = inkOf(placed);
    close(x0, rect.x0, 'left', 0.05);
    close(x1, rect.x1, 'right', 0.05);
    close(y0, rect.y0, 'top', 0.05);
    close(y1, rect.y1, 'bottom', 0.05);
    // The hairline outline is thickened; the sliver of a box and the pointed shape get a line; the thick box needs none.
    assert.deepEqual(placed.map((s) => s.weight_pt), [0.75, 0.75, 0, 0.75]);
  }
  // A line already thick enough is only scaled.
  const thick = placeDrawing(readDrawing(svg('<rect width="100" height="150" fill="none" stroke="black" stroke-width="2"/>')), rect)[0];
  close(thick.weight_pt, 2 * Math.sqrt(((360 - thick.weight_pt) / 100) * ((594 - thick.weight_pt) / 150)), 'scaled', 0.01);
  // A single rule has no second way to be stretched.
  assert.equal(placeDrawing(readDrawing(svg('<path d="M0 0H90" stroke="black"/>')), rect), null);
});

test('the room inside a drawing is the largest rectangle round the middle that no ink reaches', () => {
  const rect = { x0: 0, y0: 0, x1: 300, y1: 450 };
  const room = (inside) => clearInside(placeDrawing(readDrawing(svg(inside, 'viewBox="0 0 300 450"')), rect), rect);
  const ring = room('<path fill-rule="evenodd" d="M0 0H300V450H0Z M20 30H280V420H20Z"/>');
  for (const [side, wanted] of [['x0', 20], ['y0', 30], ['x1', 280], ['y1', 420]]) close(ring[side], wanted, side, 2);
  // Ornaments in the corners are cleared the cheaper way: above and below them.
  const corners = room('<rect width="60" height="40"/><rect x="240" width="60" height="40"/><rect y="410" width="60" height="40"/><rect x="240" y="410" width="60" height="40"/>');
  for (const [side, wanted] of [['x0', 0], ['y0', 40], ['x1', 300], ['y1', 410]]) close(corners[side], wanted, side, 2);
  assert.equal(room('<rect width="300" height="450" fill="none" stroke="black"/><circle cx="150" cy="225" r="20"/>'), null);
});

test('a drawing frames left-hand pages as its mirror, or as drawn when told not to turn it over', () => {
  const frame = { style: 'drawing', drawing: svg('<path fill="none" stroke="black" stroke-width="2" d="M0 0V150H100V0"/><rect x="0" y="0" width="30" height="10"/>'), mirror: true, spine_in: 0.625, outside_in: 0.375, top_in: 0.375, bottom_in: 0.375 };
  const points = (shapes, flip) => shapes.flatMap((s) => s.path.flatMap(([, ...p]) => p.map((v, i) => (i % 2 === 0 && flip ? 432 - v : v).toFixed(2))));
  assert.deepEqual(points(drawingShapes(frame, TRIM, false), true), points(drawingShapes(frame, TRIM, true), false));
  const unturned = { ...frame, mirror: false };
  const [recto, verso] = [true, false].map((side) => drawingShapes(unturned, TRIM, side));
  close(boundsOf(verso[1].path).x0 - boundsOf(recto[1].path).x0, (0.375 - 0.625) * 72, 'moved across, not turned', 0.01);
  // Turned or not, each side of the drawing is kept clear of the words.
  const lopsided = { ...frame, drawing: svg('<rect width="100" height="150" fill="none" stroke="black"/><rect width="8" height="150"/>') };
  const mirrored = depthsOf(lopsided, TRIM);
  assert.ok(mirrored.spine > mirrored.outside + 10);
  const either = depthsOf({ ...lopsided, mirror: false }, TRIM);
  assert.equal(either.spine, either.outside);
  close(clearOf(lopsided, TRIM, true).x0 - 45, 432 - 45 - clearOf(lopsided, TRIM, false).x1, 'the room mirrors', 0.01);
});

test('settings: a drawing frame needs its drawing, one with marks in the middle is refused, and the margins clear it', () => {
  const problems = (settings) => validateSettings(withDefaultSettings(settings)).map((p) => `${p.path}: ${p.message}`);
  assert.deepEqual(problems(FRAMED), []);
  assert.deepEqual(problems({ frame_style: 'drawing' }), ['frame_art: choose a drawing for the frame']);
  assert.deepEqual(problems({ frame_part_style: 'drawing' }), ['frame_part_art: choose a drawing for the Part pages’ frame']);
  assert.match(problems({ ...FRAMED, frame_art: svg('<rect width="100" height="150" fill="none" stroke="black"/><circle cx="50" cy="75" r="4"/>') })[0], /^frame_style: The drawing has marks in the middle/);
  assert.match(problems({ ...FRAMED, frame_art: svg('<rect width="100" height="150" fill="none" stroke="black" stroke-width="40"/>') })[0], /too little room/);
  const plain = themeFromSettings({}, { pages: 100 });
  const theme = themeFromSettings(FRAMED, { pages: 100 });
  const depths = depthsOf(theme.frame, TRIM);
  for (const [side, depth] of [['inside_in', depths.spine], ['outside_in', depths.outside]]) {
    assert.ok(theme.margins[side] >= plain.margins[side]);
    assert.ok(theme.margins[side] * 72 >= (side === 'inside_in' ? theme.frame.spine_in : theme.frame.outside_in) * 72 + depth + 9, side);
  }
});

test('a design keeps a drawing it doesn’t use, and doesn’t count it as a change', () => {
  const classic = STARTER_THEMES[0].design;
  assert.equal(sameDesign(classic, { ...classic, frame_art: FRAME_SVG, frame_art_name: 'frame.svg', frame_art_mirror: false }), true);
  assert.equal(sameDesign({ ...classic, frame_style: 'drawing', frame_art: FRAME_SVG }, { ...classic, frame_style: 'drawing', frame_art: PART_SVG }), false);
  const session = new Session({ store: openStore(path.join(scratch, 'project')), workDir: path.join(scratch, 'session'), fontFolder: path.join(scratch, 'fonts'), themes: new ThemeShelf(path.join(scratch, 'shelf')) });
  assert.match(session.chooseArt('frame', fixture('nothing-here.svg')).error, /can’t be read/);
  assert.match(session.chooseArt('elsewhere', fixture('frame.svg')).error, /nowhere/);
  const picture = path.join(scratch, 'picture.png');
  fs.writeFileSync(picture, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  assert.equal(session.chooseArt('frame', picture).error, NOT_A_DRAWING);
  assert.equal(session.settings.frame_style, 'none');
  const chosen = session.chooseArt('frame', fixture('frame.svg'));
  assert.deepEqual([chosen.settings.frame_style, chosen.settings.frame_art_name], ['drawing', 'frame.svg']);
  // The window's settings don't carry the drawing, and don't lose it.
  const { frame_art, frame_art_name, frame_part_art, frame_part_art_name, ...windows } = session.settings;
  assert.equal(session.setSettings({ ...windows, frame_weight_pt: 2 }).settings.frame_art, FRAME_SVG);
  assert.equal(session.chooseArt('part', fixture('part.svg')).settings.frame_part_style, 'drawing');
  // Saved as a theme of the author's own, the drawings go with it; another theme leaves them to be chosen again.
  const saved = session.saveBookTheme('Mine');
  const mine = saved.settings.book_theme;
  const other = session.applyBookTheme('modern');
  assert.deepEqual([other.settings.frame_style, other.settings.frame_art_name, other.themeChanged], ['none', 'frame.svg', false]);
  assert.deepEqual(designOf(session.applyBookTheme(mine).settings), designOf(saved.settings));
  assert.equal(new ThemeShelf(path.join(scratch, 'shelf')).get(mine).design.frame_art, FRAME_SVG);
  session.store.close();
});

const sample = () => {
  const practice = practiceBook();
  const again = practice.sections.map((s) => ({ ...s, id: `${s.id}-again`, title: `${s.title} again` }));
  const part = { type: 'part', id: 'part-one', title: 'Part One', subtitle: 'The Road' };
  return { ...practice, sections: [part, ...practice.sections, ...again] };
};
let built = 0;
const build = (settings) => buildBook({ book: sample(), settings: withDefaultSettings({ contents: true, page_turns: 'off', even_bottoms: false, ...settings }), details: DETAILS, workDir: path.join(scratch, `book-${(built += 1)}`), fontFolder: prepare({ folder: path.join(scratch, 'fonts') }), now: () => new Date(Date.UTC(2026, 11, 1)) });
function pagesOf(pdf) {
  const doc = readPdf(pdf);
  return doc.pages().map((page) => {
    const trim = doc.rect(page.dict.TrimBox) ?? doc.rect(page.inherited.MediaBox);
    return { number: page.number, trim, marks: pageMarks(doc, page), lines: textLines(doc, page).filter((l) => l.text.trim()) };
  });
}

const BOOKS = [
  ['a drawing, running heads, and a different drawing on the Part page', { ...FRAMED, running_heads: 'book', frame_part_style: 'drawing', frame_part_art: PART_SVG, frame_part_art_name: 'part.svg' }],
  ['a drawing on a 5 × 8 without bleed, not turned over, near the edges', { ...FRAMED, trim: { width_in: 5, height_in: 8 }, bleed: false, frame_art_mirror: false, frame_edge_in: 0.25, frame_part_style: 'line' }],
];
for (const [name, settings] of BOOKS) {
  test(`a built book framed with ${name}: every check passes, and the frame stands where it was put, clear of the words`, { skip }, async () => {
    const result = await build(settings);
    assert.equal(result.ok, true, result.messages);
    assert.deepEqual(result.checks.filter((c) => !c.ok).map((c) => c.summary), []);
    const theme = themeFromSettings(settings, { pages: result.pages });
    const part = result.units.find((u) => u.kind === 'part');
    const bare = [];
    for (const { number, trim, marks, lines } of pagesOf(result.pdf)) {
      const recto = number % 2 === 1;
      const here = number === part.page ? { ...theme.frame, style: theme.part.frame === 'same' ? theme.frame.style : theme.part.frame, drawing: theme.part.frame === 'drawing' ? theme.frame.partDrawing : theme.frame.drawing } : theme.frame;
      assert.ok(marks.strokes.every((s) => s.widthPt >= 0.745), `page ${number}: a line under 0.75 pt`);
      const { x0, y0, x1, y1 } = marks.strokes.reduce((box, s) => ({ x0: Math.min(box.x0, s.box.x0 - s.widthPt / 2), y0: Math.min(box.y0, s.box.y0 - s.widthPt / 2), x1: Math.max(box.x1, s.box.x1 + s.widthPt / 2), y1: Math.max(box.y1, s.box.y1 + s.widthPt / 2) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
      const [fromLeft, fromRight] = recto ? [here.spine_in, here.outside_in] : [here.outside_in, here.spine_in];
      close(x0 - trim[0], fromLeft * 72, `page ${number}, left`);
      close(trim[2] - x1, fromRight * 72, `page ${number}, right`);
      close(trim[3] - y1, here.top_in * 72, `page ${number}, top`);
      close(y0 - trim[1], here.bottom_in * 72, `page ${number}, bottom`);
      if (lines.every((line) => /^[\d\s]*$/.test(line.text))) bare.push(number);
      if (!marks.textBox || here.style !== 'drawing') continue;
      // All the words, running heads and page numbers too, are inside the room the drawing leaves.
      const room = clearOf(here, theme.trim, recto);
      const text = marks.textBox;
      assert.ok(text.x0 - trim[0] >= room.x0 && text.x1 - trim[0] <= room.x1, `page ${number}: words reach the frame at a side`);
      assert.ok(trim[3] - text.y1 >= room.y0, `page ${number}: words reach the frame above`);
      assert.ok(Math.min(...lines.map((l) => l.y)) - trim[1] >= theme.trim.height_in * 72 - room.y1, `page ${number}: words reach the frame below`);
    }
    // Blank pages carry a drawn frame and are still seen to be blank.
    const blank = result.checks.find((c) => c.id === 'blank-pages');
    assert.ok(bare.length >= 2);
    assert.match(blank.summary, /blank/);
    assert.notEqual(blank.summary, 'no blank pages');
  });
}

// ---- ornaments ----

const ORNAMENT_SVG = fs.readFileSync(fixture('ornament.svg'), 'utf8');
const ORNAMENTS = { scene_art_use: true, scene_art: ORNAMENT_SVG, scene_art_name: 'ornament.svg', opener_art_use: true, opener_art: ORNAMENT_SVG, opener_art_name: 'ornament.svg', opener_art_width_in: 1.5, part_art_use: true, part_art: PART_SVG, part_art_name: 'part.svg', part_art_width_in: 1.25 };

test('an ornament is set at the width asked for, keeping its shape, and no taller than its place', () => {
  const wide = ornamentOf(ORNAMENT_SVG, 108, 200);
  close(wide.width, 108, 'width', 0.05);
  const drawn = boundsOf(readDrawing(ORNAMENT_SVG).shapes[0].path);
  const set = boundsOf(wide.shapes[0].path);
  close((set.x1 - set.x0) / (set.y1 - set.y0), (drawn.x1 - drawn.x0) / (drawn.y1 - drawn.y0), 'its own shape', 0.001);
  assert.ok(wide.shapes.every((s) => s.weight_pt >= 0.75));
  const [x0, y0, x1, y1] = inkOf(wide.shapes);
  close(x0, 0, 'from the left', 0.05);
  close(y0, 0, 'from the top', 0.05);
  close(x1, wide.width, 'to the right', 0.05);
  close(y1, wide.height, 'to the bottom', 0.05);
  // Too tall for its place, it comes out narrower.
  const held = ornamentOf(PART_SVG, 144, 90);
  close(held.height, 90, 'height', 0.05);
  assert.ok(held.width < 144);
  // A single rule is an ornament too.
  const rule = ornamentOf(svg('<path d="M0 5H90" stroke="black" stroke-width="0.1"/>'), 72, 40);
  close(rule.width, 72, 'rule', 0.05);
  close(rule.height, 0.75, 'rule’s weight', 0.01);
});

test('settings: an ornament from a drawing needs its drawing, and one Press can’t draw is refused', () => {
  const problems = (settings) => validateSettings(withDefaultSettings(settings)).map((p) => `${p.path}: ${p.message}`);
  assert.deepEqual(problems(ORNAMENTS), []);
  assert.deepEqual(problems({ scene_art_use: true, opener_art_use: true, part_art_use: true }), ['scene_art: choose a drawing for the scene break', 'opener_art: choose a drawing to go under the chapter titles', 'part_art: choose a drawing for Part pages']);
  assert.match(problems({ scene_art_use: true, scene_art: svg('<text>x</text>') })[0], /^scene_art: The drawing holds lettering/);
  // Not in use, a drawing isn't looked at.
  assert.deepEqual(problems({ scene_art: 'not a drawing' }), []);
  const theme = themeFromSettings({ ...ORNAMENTS, scene_art_use: false }, { pages: 100 });
  assert.deepEqual([theme.sceneBreak.drawing, theme.opener.drawing, theme.opener.drawing_width_pt], ['', ORNAMENT_SVG, 108]);
});

test('a built book with ornaments from drawings: they stand where the marks would, centred, and the book passes its checks', { skip }, async () => {
  const result = await build({ frame_style: 'line', ...ORNAMENTS, scene_break: '§§§', opener_ornament: '¶' });
  assert.equal(result.ok, true, result.messages);
  assert.deepEqual(result.checks.filter((c) => !c.ok).map((c) => c.summary), []);
  const theme = themeFromSettings({ frame_style: 'line', ...ORNAMENTS }, { pages: result.pages });
  const pages = pagesOf(result.pdf);
  const words = pages.flatMap((p) => p.lines.map((l) => l.text)).join(' ');
  assert.ok(!words.includes('§') && !words.includes('¶'), 'the drawings take the characters’ place');
  // Beyond the frame's one line, the pages that hold an ornament have its shapes.
  const extra = pages.map((p) => p.marks.painted.length - 1);
  const part = result.units.find((u) => u.kind === 'part').page;
  const chapters = result.units.filter((u) => u.kind === 'chapter').map((u) => u.page);
  assert.equal(extra[part - 1], readDrawing(PART_SVG).shapes.length, 'the Part page has its drawing');
  assert.ok(chapters.every((page) => extra[page - 1] >= 3), 'every chapter opens with the ornament');
  assert.ok(extra.reduce((n, count) => n + count, 0) > chapters.length * 3 + 3, 'scene breaks have it too');
  assert.ok(pages.every((p) => p.marks.strokes.every((s) => s.widthPt >= 0.745)));
  // Each is centred between the margins. The page after the Part's is blank still.
  const centre = (page) => {
    const mine = page.marks.painted.slice(1).flatMap((s) => s.segments);
    return (Math.min(...mine.map((s) => s.x0)) + Math.max(...mine.map((s) => s.x1))) / 2;
  };
  for (const number of [part, chapters[0]]) {
    const page = pages[number - 1];
    const [left, right] = number % 2 === 1 ? [theme.margins.inside_in, theme.margins.outside_in] : [theme.margins.outside_in, theme.margins.inside_in];
    close(centre(page), (page.trim[0] + left * 72 + page.trim[2] - right * 72) / 2, `page ${number}`, 1);
  }
  assert.ok(pages[part].lines.every((l) => /^[\d\s]*$/.test(l.text)) && pages[part].marks.painted.length === 1, 'nothing spilled onto the next page');
});

test('a Part page with no room for its drawing stops the build and says so', { skip }, async () => {
  const book = sample();
  book.sections[0] = { ...book.sections[0], title: Array.from({ length: 8 }, () => 'Very long title').join(' ') };
  const result = await buildBook({ book, settings: withDefaultSettings({ ...ORNAMENTS, part_art_width_in: 4, page_turns: 'off', even_bottoms: false }), details: DETAILS, workDir: path.join(scratch, 'no-room'), fontFolder: prepare({ folder: path.join(scratch, 'fonts') }) });
  assert.equal(result.ok, false);
  assert.match(result.messages, /There is no room for the drawing under the title/);
});
