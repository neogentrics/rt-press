'use strict';
// Each print site's rules: the figures, and a practice book really set and checked under each site's own.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { buildBook } = require('../src/main/press/pipeline');
const { DETAILS, practiceBook } = require('../src/main/press/practice');
const { choices, themeFromSettings, validateSettings, withDefaultSettings } = require('../src/main/press/settings');
const { buildCover } = require('../src/main/press/cover');
const { prepare } = require('../src/main/typeset/bundled-fonts');
const { PRINTER_IDS, pageSize, printerOf } = require('../src/shared/printers');
const { wrapFor } = require('../src/shared/cover-wrap');
const { caseSpine } = require('../src/shared/ingram-spine');
const { createTranslator } = require('../src/shared/i18n');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'press-printers-'));
test.after(() => fs.rmSync(scratch, { recursive: true, force: true }));

// Every title and line a check shows has its translation, whichever site it speaks of.
const untranslated = (checks) => ['es', 'fr', 'de'].flatMap((code) => {
  const t = createTranslator(code);
  return checks.flatMap((c) => [c.title, ...(c.parts ?? [c.summary])]).filter((line) => !t.has(line)).map((line) => `${code}: ${line}`);
});

test('every site offers 6 × 9 paperback on white paper, and the default settings suit each', () => {
  for (const id of PRINTER_IDS) {
    assert.ok(choices(id).paperback.some((t) => t.width_in === 6 && t.height_in === 9), id);
    assert.deepEqual(validateSettings(withDefaultSettings({ printer: id })), [], id);
  }
  assert.equal(withDefaultSettings({}).printer, 'kdp');
});

test('a site refuses a size it doesn’t print, by its own name', () => {
  const [problem] = validateSettings(withDefaultSettings({ printer: 'lulu', trim: { width_in: 8, height_in: 10 } }));
  assert.match(problem.message, /^Lulu does not print 8 × 10 in/);
});

test('Lulu takes bleed on all four edges, and pages and margins of its own', () => {
  assert.deepEqual(pageSize('lulu', 6, 9, true), { width_in: 6.25, height_in: 9.25 });
  assert.deepEqual(pageSize('kdp', 6, 9, true), { width_in: 6.125, height_in: 9.25 });
  const lulu = printerOf('lulu');
  assert.deepEqual(lulu.pageLimits('paperback', 6, 9, 'black-cream'), { min: 32, max: 800 });
  assert.deepEqual([40, 60, 200, 500, 700].map(lulu.recommendedInside), [0.5, 0.625, 1, 1.125, 1.25]);
});

test('Lulu’s spine: a formula for a paperback, a table for a hardcover', () => {
  const soft = wrapFor({ printer: 'lulu', trim: { width_in: 6, height_in: 9 }, pages: 222, paper: 'black-white' });
  assert.equal(soft.spine_in, 0.56);
  assert.equal(soft.width_in, 12.81);
  assert.equal(soft.safe_in, 0.5);
  const hard = wrapFor({ printer: 'lulu', format: 'hardcover', trim: { width_in: 6, height_in: 9 }, pages: 222, paper: 'black-white' });
  assert.equal(hard.spine_in, 0.75);
  assert.equal(hard.width_in, 1.5 + 2 * 6.125 + 0.75);
  assert.equal(hard.height_in, 1.5 + 9.25);
});

test('IngramSpark’s paperback spine is what its calculator answers, without anything typed', () => {
  const spine = (pages, paper) => wrapFor({ printer: 'ingramspark', trim: { width_in: 6, height_in: 9 }, pages, paper }).spine_in;
  assert.equal(spine(400, 'black-white'), 0.821);
  assert.equal(spine(400, 'standard-colour'), 0.821);
  assert.equal(spine(400, 'black-cream'), 0.89);
  assert.equal(spine(400, 'premium-colour'), 1.039);
  // Between two readings: the calculator gave 0.211 for 102 pages and 0.229 for 110.
  assert.ok(Math.abs(spine(102, 'black-white') - 0.211) <= 0.002);
  assert.ok(Math.abs(spine(110, 'black-white') - 0.229) <= 0.002);
  assert.equal(wrapFor({ printer: 'ingramspark', trim: { width_in: 6, height_in: 9 }, pages: 16, paper: 'black-white' }), null);
});

test('IngramSpark’s hardcover spine goes up in its own steps', () => {
  assert.deepEqual([18, 98, 100, 200, 400, 840, 842].map((pages) => caseSpine(pages, 'black-white')), [0.25, 0.25, 0.313, 0.5, 0.875, 1.75, null]);
  assert.equal(caseSpine(200, 'black-cream'), 0.625);
});

test('IngramSpark’s larger sizes have no cream paper, and not every size comes in hardcover', () => {
  const site = printerOf('ingramspark');
  assert.equal(site.pageLimits('paperback', 8.5, 11, 'black-cream'), null);
  assert.deepEqual(site.pageLimits('paperback', 8.5, 11, 'black-white'), { min: 18, max: 900 });
  assert.equal(site.pageLimits('paperback', 5.25, 8, 'premium-colour'), null);
  assert.equal(site.pageLimits('hardcover', 4, 6, 'black-white'), null);
  assert.deepEqual(site.pageLimits('hardcover', 6, 9, 'black-cream'), { min: 18, max: 840 });
});

test('IngramSpark’s case laminate cover is built to its guide: boards, hinges and fold', () => {
  const made = wrapFor({ printer: 'ingramspark', format: 'hardcover', trim: { width_in: 6, height_in: 9 }, pages: 400, paper: 'black-white' });
  assert.equal(made.spine_in, 0.875);
  // 0.625 fold, the board (6 - 0.185), a 0.5 hinge, the spine, and the same again.
  assert.equal(made.width_in, 2 * (0.625 + 6 - 0.185 + 0.5) + 0.875);
  assert.equal(made.height_in, 2 * 0.625 + 9 + 0.25);
  assert.equal(wrapFor({ printer: 'ingramspark', format: 'hardcover', trim: { width_in: 6, height_in: 9 }, pages: 900, paper: 'black-white' }), null);
});

test('B&N Press holds each size to its own papers, and only some come in hardcover', () => {
  const site = printerOf('bn');
  assert.equal(site.pageLimits('paperback', 6, 9, 'black-groundwood'), null);
  assert.equal(site.pageLimits('paperback', 7, 10, 'black-cream'), null);
  assert.equal(site.pageLimits('paperback', 5.25, 8, 'premium-colour'), null);
  assert.equal(site.pageLimits('paperback', 11, 8.5, 'black-white'), null);
  assert.equal(site.pageLimits('hardcover', 5.25, 8, 'black-white'), null);
  assert.deepEqual(site.pageLimits('hardcover', 6, 9, 'black-cream'), { min: 18, max: 800 });
  assert.equal(site.insideMargin(200), 0.5);
  assert.equal(site.recommendedInside(200), 0.75);
  assert.equal(site.outsideMargin(false), 0.5);
});

test('B&N Press takes a front and a back as two files, unless a template’s spine width is given', () => {
  const size = { trim: { width_in: 6, height_in: 9 }, pages: 200, paper: 'black-white' };
  const soft = wrapFor({ printer: 'bn', ...size });
  assert.deepEqual(soft.parts, { width_in: 6.125, height_in: 9.25 });
  assert.equal(soft.spine_in, 0);
  assert.deepEqual(wrapFor({ printer: 'bn', ...size, format: 'hardcover' }).parts, { width_in: 6.943, height_in: 10.5 });
  assert.equal(wrapFor({ printer: 'bn', ...size, trim: { width_in: 5.25, height_in: 8 }, format: 'hardcover' }), null);
  const whole = wrapFor({ printer: 'bn', ...size, spine_in: 0.5 });
  assert.equal(whole.parts, undefined);
  assert.equal(whole.spine_in, 0.5);
  assert.equal(whole.barcode, null);
});

for (const printer of PRINTER_IDS) {
  test(`a practice book set for ${printer} passes that site’s checks`, async () => {
    const fontFolder = prepare({ folder: path.join(scratch, 'fonts') });
    const made = await buildBook({ book: practiceBook(), details: DETAILS, settings: { printer, pin_pages: 32 }, workDir: path.join(scratch, printer), fontFolder, resourcesPath: null });
    assert.ok(made.ok, made.messages);
    assert.deepEqual(made.checks.filter((c) => !c.ok).map((c) => `${c.id}: ${c.summary}`), []);
    assert.equal(made.checks.some((c) => c.id === 'not-checked'), printer !== 'kdp');
    assert.deepEqual(untranslated(made.checks), []);
  });
}

test('a frame chosen for KDP moves in for Lulu and does not stop the change of site', () => {
  const settings = withDefaultSettings({ printer: 'lulu', frame_style: 'line', frame_edge_in: 0.375 });
  assert.deepEqual(validateSettings(settings).filter((p) => p.path === 'frame_edge_in'), []);
  assert.equal(themeFromSettings(settings).frame.outside_in, 0.5);
});

for (const [printer, format, extra] of [['lulu', 'paperback', {}], ['lulu', 'hardcover', {}], ['ingramspark', 'paperback', {}], ['ingramspark', 'hardcover', {}], ['bn', 'paperback', { spine_in: 0.5 }], ['bn', 'paperback', {}], ['bn', 'hardcover', {}]]) {
  test(`a ${format} cover is made and passes for ${printer}`, async () => {
    const fontFolder = prepare({ folder: path.join(scratch, 'fonts') });
    const workDir = path.join(scratch, `cover-${printer}-${format}`);
    const made = await buildCover({ trim: { width_in: 6, height_in: 9 }, pages: 200, paper: 'black-white', settings: { printer, format }, cover: { blurb: 'A few words for the back.', isbn: '9780306406157', ...extra }, details: DETAILS, workDir, output: path.join(workDir, 'cover.pdf'), fontFolder });
    assert.ok(made.ok, String(made.messages));
    assert.deepEqual(made.checks.filter((c) => !c.ok).map((c) => `${c.id}: ${c.summary}`), []);
    assert.deepEqual(untranslated(made.checks), []);
  });
}
