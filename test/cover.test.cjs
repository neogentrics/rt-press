'use strict';
// The cover wrap built for real: Typst sets it, the checks read what was measured. The pictures are made up here, flat grey.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { readPdf } = require('../src/main/pdf/read');
const { DEFAULT_COVER, readArt, validateCover, withDefaultCover } = require('../src/main/press/cover');
const { Session } = require('../src/main/press/session');
const { pictureIn, wrapFor } = require('../src/shared/cover-wrap');
const { generateCoverTypst } = require('../src/main/typeset/cover-source');
const { seriesWords } = require('../src/main/press/pipeline');
const { openStore } = require('../src/main/press/store');
const { prepare, sources } = require('../src/main/typeset/bundled-fonts');
const { findTypst } = require('../src/main/typesetter');
const { grey } = require('./helpers/png.cjs');
const { tempDir, writeDocx } = require('./helpers/docx.cjs');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rtpress-cover-test-'));
const opened = [];
test.after(() => {
  for (const one of opened) {
    try {
      one.close();
    } catch {
      // Closed already.
    }
  }
  fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5 });
});
const skip = (!sources().every(({ from }) => fs.existsSync(from)) && 'run "npm install"') || (!fs.existsSync(findTypst()) && 'run "npm run fetch:typst:current"');

let n = 0;
function session() {
  const dir = path.join(scratch, `s-${(n += 1)}`);
  const made = new Session({ store: openStore(path.join(dir, 'project')), workDir: path.join(dir, 'work'), fontFolder: prepare({ folder: path.join(scratch, 'fonts') }), now: () => new Date(Date.UTC(2026, 11, 11)) });
  opened.push(made);
  return made;
}

test('the cover’s choices are checked, and a wrong one says what is wrong', () => {
  assert.deepEqual(validateCover(withDefaultCover({})), []);
  const bad = validateCover(withDefaultCover({ art_mode: 'tiled', design: { background: 'red', title_pt: 500, spine_text: 'yes' } }));
  assert.deepEqual(bad.map((p) => p.path).sort(), ['art_mode', 'background', 'spine_text', 'title_pt']);
  assert.equal(withDefaultCover({ design: { text: '#111111' } }).design.background, DEFAULT_COVER.design.background);
});

test('a picture is read for its type and size, and anything else is refused', () => {
  const dir = fs.mkdtempSync(path.join(scratch, 'art-'));
  fs.writeFileSync(path.join(dir, 'a.png'), grey(40, 30));
  fs.writeFileSync(path.join(dir, 'b.txt'), 'not a picture');
  const got = readArt(path.join(dir, 'a.png'));
  assert.deepEqual({ type: got.art.type, width: got.art.width, height: got.art.height }, { type: 'image/png', width: 40, height: 30 });
  assert.match(readArt(path.join(dir, 'b.txt')).error, /PNG or a JPEG/);
  assert.match(readArt(path.join(dir, 'missing.png')).error, /can’t be read/);
});

test('a hardcover gets its case wrap, at KDP’s size, and only from 75 to 550 pages', { skip }, async () => {
  const one = session();
  one.setSettings({ ...one.settings, format: 'hardcover', trim: { width_in: 6, height_in: 9 }, paper: 'black-cream' });
  one.setDetails({ title: 'The Made-Up Fox', subtitle: 'A story', author: 'A. Writer' });
  one.setCover({ pages: 200, blurb: 'A fox, a river and a hill.', isbn: '978-3-16-148410-0' });
  const made = await one.buildCover();
  assert.equal(made.ok && made.ready, true, JSON.stringify(made));
  const file = path.join(scratch, 'case-wrap.pdf');
  assert.equal(one.exportCoverTo(file).ok, true);
  const pdf = readPdf(fs.readFileSync(file));
  const box = pdf.pages()[0].MediaBox ?? pdf.pages()[0].dict?.MediaBox;
  if (box) assert.deepEqual([Math.round(box[2] / 72 * 100) / 100, Math.round(box[3] / 72 * 100) / 100], [14.26, 10.42]);
  assert.ok(made.checks.some((c) => /fold over the boards/.test(c.summary)));
  one.setSettings({ ...one.settings, format: 'paperback' });
  assert.equal(one.state().cover.build.stale, true, 'a case wrap is out of date as a paperback’s cover');
  one.setSettings({ ...one.settings, format: 'hardcover' });
  one.setCover({ pages: 60 });
  assert.equal(one.state().cover.supported, false);
  assert.match((await one.buildCover()).messages, /from 75 to 550 pages, and this book has 60/);
});

test('a B&N Press cover is saved as a front and a back, each at the size in its guide', { skip }, async () => {
  const one = session();
  one.setDetails({ title: 'The Made-Up Fox', subtitle: 'A story', author: 'A. Writer' });
  for (const [format, size] of [['paperback', [6.125, 9.25]], ['hardcover', [6.943, 10.5]]]) {
    one.setSettings({ ...one.settings, printer: 'bn', format, trim: { width_in: 6, height_in: 9 }, paper: 'black-white' });
    one.setCover({ pages: 200, blurb: 'A fox, a river and a hill.' });
    assert.equal(one.state().cover.parts, true);
    const made = await one.buildCover();
    assert.equal(made.ok && made.ready, true, JSON.stringify(made.messages ?? made.checks.filter((c) => !c.ok)));
    const saved = one.exportCoverTo(path.join(scratch, `bn-${format}.pdf`));
    assert.deepEqual(saved.files.map((f) => path.basename(f)), [`bn-${format} - front.pdf`, `bn-${format} - back.pdf`]);
    for (const file of saved.files) {
      const doc = readPdf(fs.readFileSync(file));
      assert.equal(doc.pages().length, 1);
      const box = doc.rect(doc.pages()[0].inherited.MediaBox);
      const [w, h] = Array.isArray(box) ? [box[2] - box[0], box[3] - box[1]] : [box.width ?? box.x1 - box.x0, box.height ?? box.y1 - box.y0];
      assert.deepEqual([w / 72, h / 72].map((n) => Math.round(n * 100) / 100), size.map((n) => Math.round(n * 100) / 100));
    }
  }
});

test('the cover needs a page count, and says so', { skip }, async () => {
  const one = session();
  assert.equal(one.state().cover.spine_in, null);
  assert.match((await one.buildCover()).messages, /page count/);
  assert.match(one.setCover({ pages: 5 }).error, /24 to 828/);
});

test('a cover is set at the spine the page count gives, and is a PDF the size of the wrap', { skip }, async () => {
  const one = session();
  one.setSettings({ ...one.settings, format: 'paperback', trim: { width_in: 6, height_in: 9 }, paper: 'black-cream' });
  one.setDetails({ title: 'The Made-Up Fox', subtitle: 'A story', author: 'A. Writer' });
  one.setCover({ pages: 300, blurb: 'A fox, a river and a hill.\n\nA second paragraph.', isbn: '978-3-16-148410-0' });
  const state = one.state().cover;
  assert.equal(state.spine_in, 0.75);
  assert.equal(state.size.width_in, 13);
  const built = await one.buildCover();
  assert.equal(built.ok, true, built.messages);
  assert.equal(built.ready, true, JSON.stringify(built.checks.filter((c) => !c.ok)));
  assert.ok(built.checks.some((c) => c.id === 'barcode' && c.ok));
  assert.equal(one.state().cover.build.stale, false);
  const file = path.join(scratch, 'out.pdf');
  assert.equal(one.exportCoverTo(file).ok, true);
  const pdf = readPdf(fs.readFileSync(file));
  const pages = pdf.pages();
  assert.equal(pages.length, 1);
  const [x0, y0, x1, y1] = pdf.rect(pdf.get(pages[0].dict, 'MediaBox') ?? pages[0].inherited.MediaBox);
  assert.ok(Math.abs((x1 - x0) / 72 - 13) < 0.01 && Math.abs((y1 - y0) / 72 - 9.25) < 0.01, `${x1 - x0} × ${y1 - y0} pt`);
  assert.ok(one.coverPicture().startsWith('data:image/png;base64,'));
  // Changing anything that goes into the cover makes the cover out of date, and changing it back does not.
  one.setCover({ blurb: 'Another.' });
  assert.equal(one.state().cover.build.stale, true);
});

test('a short book has a plain spine, and the page count moving says the spine moved', { skip }, async () => {
  const one = session();
  one.setSettings({ ...one.settings, format: 'paperback', trim: { width_in: 6, height_in: 9 }, paper: 'black-white' });
  one.setDetails({ title: 'Short', author: 'A. Writer' });
  one.setCover({ pages: 60 });
  const built = await one.buildCover();
  assert.equal(built.ok, true, built.messages);
  assert.match(built.checks.find((c) => c.id === 'spine-text').summary, /too few/);
  one.setCover({ pages: 200 });
  const moved = one.state().cover.spineMoved;
  assert.deepEqual([moved.was, moved.now], [60, 200]);
});

test('a picture too small for the wrap fails its check, and the cover is not saved', { skip }, async () => {
  const one = session();
  one.setSettings({ ...one.settings, format: 'paperback', trim: { width_in: 6, height_in: 9 }, paper: 'black-white' });
  one.setDetails({ title: 'Made Up', author: 'A. Writer' });
  one.setCover({ pages: 120 });
  const file = path.join(scratch, 'small.png');
  fs.writeFileSync(file, grey(600, 400));
  const set = one.setCoverArt('full', file);
  assert.equal(set.cover.cover.art_mode, 'full');
  assert.equal(set.cover.art.full.name, 'small.png');
  assert.equal(Object.hasOwn(set.cover.art.full, 'data'), false);
  const built = await one.buildCover();
  assert.equal(built.ok, true, built.messages);
  assert.equal(built.ready, false);
  assert.equal(built.checks.find((c) => c.id === 'art-wrap-ppi').ok, false);
  assert.match(one.exportCoverTo(path.join(scratch, 'no.pdf')).error, /did not pass/);
  assert.match(one.setCoverArt('full', path.join(scratch, 'nothere.png')).error, /can’t be read/);
  assert.equal(one.removeCoverArt('full').cover.art.full, null);
});

test('sharpness is measured on the side that had to stretch further', { skip }, async () => {
  const one = session();
  one.setSettings({ ...one.settings, format: 'paperback', trim: { width_in: 6, height_in: 9 }, paper: 'black-white' });
  one.setDetails({ title: 'Made Up', author: 'A. Writer' });
  one.setCover({ pages: 120 });
  const file = path.join(scratch, 'tall.png');
  // 1800 px over a 6.125 in front is 294 per inch, though its height alone would give 389.
  fs.writeFileSync(file, grey(1800, 3600));
  one.setCoverArt('front', file);
  one.setCover({ art_mode: 'split' });
  const built = await one.buildCover();
  assert.equal(built.checks.find((c) => c.id === 'art-front-ppi').ok, false);
});

test('front art can fill the front or show whole, and be moved within it', () => {
  const region = { width_in: 6, height_in: 9 };
  const tall = { width: 1800, height: 3600 };
  const filled = pictureIn(region, tall);
  assert.deepEqual([filled.width_in, filled.height_in, filled.x_in, filled.y_in], [6, 12, 0, -1.5]);
  // Moved down as far as it goes, its top edge is at the front's top; moved up, its bottom is at the bottom.
  assert.equal(pictureIn(region, tall, { down: 100 }).y_in, 0);
  assert.equal(pictureIn(region, tall, { down: -100 }).y_in, -3);
  const whole = pictureIn(region, tall, { fit: 'fit' });
  assert.deepEqual([whole.width_in, whole.height_in, whole.x_in, whole.y_in], [4.5, 9, 0.75, 0]);
  assert.equal(pictureIn(region, tall, { fit: 'fit', across: 100 }).x_in, 1.5);
  assert.equal(whole.ppi, 400);
  assert.match(JSON.stringify(validateCover(withDefaultCover({ design: { front_across: 101 } }))), /-100 to 100/);
});

test('the title and author can be moved, and the series shown on the front and spine', () => {
  const wrap = wrapFor({ trim: { width_in: 6, height_in: 9 }, pages: 300, paper: 'black-white' });
  const details = { title: 'Made Up', author: 'A. Writer', seriesWords: seriesWords({ series: 'Orchard', book_number: '2' }, 'en') };
  const draw = (design) => generateCoverTypst({ wrap, details, design: { ...DEFAULT_COVER.design, ...design }, fonts: { title: 'A', body: 'B' } }).source;
  assert.doesNotMatch(draw({}), /Orchard|Book 2/);
  assert.match(draw({ front_series: true }), /Orchard, Book 2/);
  assert.match(draw({ spine_series: true }), /"Book 2"/);
  assert.match(draw({ title_at: 'top' }), /align\(center \+ top,/);
  assert.match(draw({ author_at: 'top' }), /align\(center \+ top, text/);
});

test('front lettering can have its own font, colour, outline and shadow, and the back a headline and website', () => {
  const wrap = wrapFor({ trim: { width_in: 6, height_in: 9 }, pages: 300, paper: 'black-white' });
  const draw = (design, more = {}) => generateCoverTypst({ wrap, details: { title: 'Made Up', author: 'A. Writer' }, design: { ...DEFAULT_COVER.design, ...design }, fonts: { title: 'A', body: 'B', coverTitle: 'T', coverAuthor: 'W' }, ...more }).source;
  assert.match(draw({}), /font: "T", size: 44pt/);
  assert.match(draw({}), /font: "W", size: 20pt/);
  assert.match(draw({ title_color: '#aa0000' }), /fill: rgb\("#aa0000"\)/);
  assert.match(draw({ outline_color: '#00aa00' }), /stroke: 0\.014em \+ rgb\("#00aa00"\)/);
  assert.match(draw({ shadow_color: '#0000aa' }), /fill: rgb\("#0000aa"\)/);
  const back = draw({ back_center: true }, { headline: 'A headline', website: 'example.test' });
  assert.match(back, /"A headline"/);
  assert.match(back, /"example\.test"/);
  assert.match(back, /align\(center, \{/);
});

test('paperback and hardcover are built and saved together, and nothing is written when one of them can’t be', { skip }, async () => {
  // A made-up book of so many chapters: each takes about two pages.
  const book = (count) => {
    const chapters = tempDir('rtpress-editions-');
    for (let i = 1; i <= count; i += 1) writeDocx(chapters, `Made Up - Chapter ${i}.docx`, [{ text: `Chapter ${i}: Harbour ${i}` }, { text: 'The gull circled the quiet harbour twice while the tide turned slowly toward evening.' }]);
    const one = session();
    one.importFolder(chapters);
    one.setDetails({ title: 'Made Up', author: 'A. Writer' });
    one.setSettings({ ...one.settings, format: 'paperback', trim: { width_in: 6, height_in: 9 }, paper: 'black-white' });
    return one;
  };
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'press-editions-'));

  // Too short for a hardcover: nothing at all is written, not even the paperback that would have passed.
  const short = book(14);
  const refused = await short.saveEditions(folder, { name: 'Made Up' });
  assert.match(refused.error, /^Hardcover: .*pages/);
  assert.deepEqual(fs.readdirSync(folder), []);

  const one = book(45);
  const before = JSON.stringify(one.settings);
  assert.deepEqual(one.editions().list.map((e) => [e.edition, e.on, e.trim.width_in, e.instead]), [['paperback', true, 6, null], ['hardcover', true, 6, null]]);
  // A size only one edition has gives way to the nearest, and says so.
  const swapped = one.setEditions({ edition: 'hardcover', trim: { width_in: 5.25, height_in: 8 } }).list[1];
  assert.deepEqual([swapped.instead, swapped.trim.width_in], [{ width_in: 5.25, height_in: 8 }, 5.5]);
  one.setEditions({ edition: 'hardcover', trim: { width_in: 6, height_in: 9 } });
  const done = await one.saveEditions(folder, { name: 'Made Up' });
  assert.equal(done.error, undefined);
  assert.deepEqual(done.files, ['Made Up - paperback - interior.pdf', 'Made Up - paperback - cover.pdf', 'Made Up - hardcover - interior.pdf', 'Made Up - hardcover - cover.pdf']);
  assert.deepEqual(fs.readdirSync(folder).sort(), [...done.files].sort());
  one.setEditions({ covers: false });
  one.setEditions({ edition: 'hardcover', on: false });
  assert.deepEqual((await one.saveEditions(folder, { name: 'Again' })).files, ['Again - paperback - interior.pdf']);
  assert.equal(JSON.stringify(one.settings), before, 'the book’s own settings are as they were');
  fs.rmSync(folder, { recursive: true, force: true });
});

test('the template for a cover artist is the same page, as a PDF or a 300 ppi PNG', { skip }, async () => {
  const one = session();
  one.setSettings({ ...one.settings, format: 'paperback', trim: { width_in: 5.5, height_in: 8.5 }, paper: 'black-white' });
  one.setCover({ pages: 250 });
  const pdf = path.join(scratch, 'template.pdf');
  assert.equal((await one.exportTemplateTo(pdf)).ok, true);
  assert.ok(fs.readFileSync(pdf).subarray(0, 5).toString() === '%PDF-');
  const png = path.join(scratch, 'template.png');
  assert.equal((await one.exportTemplateTo(png)).ok, true);
  const data = fs.readFileSync(png);
  // 5.5 in trim, 250 pages at 0.002252: 563 thousandths of an inch of spine.
  const spine = Math.round(250 * 0.002252 * 10000) / 10000;
  assert.equal(data.readUInt32BE(16), Math.round((0.125 + 5.5 + spine + 5.5 + 0.125) * 300));
  assert.equal(data.readUInt32BE(20), Math.round((0.125 + 8.5 + 0.125) * 300));
});

test('the choices and the pictures are kept with the project', { skip }, () => {
  const dir = path.join(scratch, 'kept');
  const open = () => new Session({ store: openStore(path.join(dir, 'project')), workDir: path.join(dir, 'work'), fontFolder: prepare({ folder: path.join(scratch, 'fonts') }) });
  const first = open();
  const file = path.join(scratch, 'kept.png');
  fs.writeFileSync(file, grey(20, 20));
  first.setCover({ pages: 150, blurb: 'Kept.', design: { background: '#112233' } });
  first.setCoverArt('front', file);
  first.close();
  const second = open();
  opened.push(second);
  const state = second.state().cover;
  assert.equal(state.cover.blurb, 'Kept.');
  assert.equal(state.cover.pages, 150);
  assert.equal(state.cover.design.background, '#112233');
  assert.equal(state.art.front.name, 'kept.png');
  assert.equal(state.cover.art_mode, 'split');
});

test("the front lettering can be left to the art, one piece at a time", () => {
  const { generateCoverTypst } = require("../src/main/typeset/cover-source");
  const { wrapFor } = require("../src/shared/cover-wrap");
  const wrap = wrapFor({ trim: { width_in: 6, height_in: 9 }, pages: 200, paper: "black-cream" });
  const set = (design) => generateCoverTypst({ wrap, details: { title: "Qtitle", subtitle: "Qsub", author: "Qauthor" }, design: { ...DEFAULT_COVER.design, spine_text: false, ...design }, fonts: { title: "Libertinus Serif", body: "Libertinus Serif" } }).source;
  // The document's own title is left out of the look: it is not printed.
  const has = (text) => ["Qtitle", "Qsub", "Qauthor"].map((word) => text.split("\n").filter((line) => !line.startsWith("#set document")).join("\n").includes(word));
  assert.deepEqual(has(set({})), [true, true, true]);
  assert.deepEqual(has(set({ front_title: false })), [false, true, true]);
  assert.deepEqual(has(set({ front_title: false, front_subtitle: false })), [false, false, true]);
  assert.ok(!set({ front_title: false, front_subtitle: false }).includes("front-title"));
  assert.ok(!set({ front_author: false }).includes("front-author"));
});

test('the back can carry the author’s photo and words, a logo and a barcode space, and the spine its own colours', { skip }, async () => {
  const one = session();
  one.setSettings({ ...one.settings, format: 'paperback', trim: { width_in: 6, height_in: 9 }, paper: 'black-cream' });
  one.setDetails({ title: 'The Made-Up Fox', author: 'A. Writer', series: 'Harbour', book_number: '2' });
  const dir = fs.mkdtempSync(path.join(scratch, 'pieces-'));
  fs.writeFileSync(path.join(dir, 'photo.png'), grey(400, 400));
  fs.writeFileSync(path.join(dir, 'logo.png'), grey(400, 240));
  one.setCoverArt('photo', path.join(dir, 'photo.png'));
  one.setCoverArt('logo', path.join(dir, 'logo.png'));
  assert.equal(one.state().cover.cover.art_mode, 'none', 'a photo leaves the art as it was');
  const set = one.setCover({ pages: 300, blurb: 'A fox, a river and a hill.', bio: 'A. Writer lives by a made-up river.', design: { spine_color: '#804000', spine_number_color: '#004080', barcode_box: true, spine_series: true } });
  assert.equal(set.error, undefined);
  for (const logo_at of ['back', 'front']) {
    one.setCover({ design: { logo_at } });
    const built = await one.buildCover();
    assert.equal(built.ok, true, built.messages);
    assert.equal(built.ready, true, JSON.stringify(built.checks.filter((c) => !c.ok)));
  }
  assert.match(one.setCover({ bio: 'x'.repeat(601) }).error, /600/);
});

test('the back’s words can stand lower on the back', () => {
  const wrap = wrapFor({ trim: { width_in: 6, height_in: 9 }, pages: 300, paper: 'black-white' });
  const draw = (design) => generateCoverTypst({ wrap, details: { title: 'Made Up', author: 'A. Writer' }, design: { ...DEFAULT_COVER.design, ...design }, fonts: { title: 'A', body: 'B' }, blurb: 'Words for the back.' }).source;
  assert.match(draw({ back_place: 'bottom' }), /align\(bottom, \{/);
  assert.match(draw({ back_place: 'middle', back_center: true }), /align\(center \+ horizon, \{/);
  assert.doesNotMatch(draw({ back_place: 'top' }), /align\((bottom|horizon), \{/);
});
