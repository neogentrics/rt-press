'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { COVER, inside, overlaps, spineWidth, wrapFor } = require('../src/shared/cover-wrap');

const TRIM = { width_in: 6, height_in: 9 };

test('the spine is the page count times KDP\'s figure for the paper, and a paper with no figure has none', () => {
  assert.equal(spineWidth(300, 'black-white'), 0.6756);
  assert.equal(spineWidth(300, 'black-cream'), 0.75);
  assert.equal(spineWidth(300, 'black-groundwood'), 0.705);
  assert.equal(spineWidth(300, 'premium-colour'), 0.7041);
  assert.equal(spineWidth(300, 'standard-colour'), 0.7041, 'the larger of KDP\'s two figures');
  assert.equal(spineWidth(300, 'vellum'), null);
  assert.equal(spineWidth(0, 'black-white'), null);
  assert.equal(spineWidth(NaN, 'black-white'), null);
});

test('the wrap is bleed, back, spine, front and bleed across, and bleed, the trim height and bleed down', () => {
  const wrap = wrapFor({ trim: TRIM, pages: 300, paper: 'black-white' });
  assert.equal(wrap.width_in, 0.125 + 6 + 0.6756 + 6 + 0.125);
  assert.equal(wrap.height_in, 9.25);
  assert.deepEqual(wrap.back, { x_in: 0.125, y_in: 0.125, width_in: 6, height_in: 9 });
  assert.deepEqual(wrap.spine, { x_in: 6.125, y_in: 0.125, width_in: 0.6756, height_in: 9 });
  assert.deepEqual(wrap.front, { x_in: 6.8006, y_in: 0.125, width_in: 6, height_in: 9 });
  assert.equal(wrap.front.x_in + wrap.front.width_in + wrap.bleed_in, wrap.width_in);
  assert.equal(wrapFor({ trim: TRIM, pages: 300, paper: 'nonsense' }), null);
});

test('type stays 0.125 in inside the trim and clear of the spine, on both covers', () => {
  const wrap = wrapFor({ trim: TRIM, pages: 300, paper: 'black-white' });
  assert.ok(inside(wrap.backSafe, wrap.back) && inside(wrap.frontSafe, wrap.front));
  assert.equal(wrap.backSafe.x_in - wrap.back.x_in, 0.125);
  assert.equal(wrap.back.x_in + wrap.back.width_in - (wrap.backSafe.x_in + wrap.backSafe.width_in), 0.125, 'clear of the spine');
  assert.equal(wrap.frontSafe.x_in - (wrap.spine.x_in + wrap.spine.width_in), 0.125);
  assert.equal(overlaps(wrap.backSafe, wrap.spine) || overlaps(wrap.frontSafe, wrap.spine), false);
});

test('spine text is only for a book of 80 pages or more, and keeps 0.0625 in from each spine edge', () => {
  assert.equal(wrapFor({ trim: TRIM, pages: 79, paper: 'black-white' }).spineText, null);
  const text = wrapFor({ trim: TRIM, pages: 80, paper: 'black-white' });
  assert.ok(text.spineText);
  assert.equal(text.spineText.x_in - text.spine.x_in, COVER.spine_text_edge_in);
  assert.equal(Math.round((text.spine.width_in - text.spineText.width_in) * 10000) / 10000, 0.125);
  assert.ok(inside(text.spineText, text.spine));
});

test('the barcode box is 2 by 1.2 in at the lower right of the back, 0.25 in from the spine and the trim, on the back only', () => {
  for (const [pages, paper] of [[24, 'black-white'], [300, 'black-cream'], [828, 'black-white']]) {
    const wrap = wrapFor({ trim: TRIM, pages, paper });
    const code = wrap.barcode;
    assert.deepEqual([code.width_in, code.height_in], [2, 1.2]);
    assert.ok(inside(code, wrap.back));
    assert.equal(wrap.back.x_in + wrap.back.width_in - (code.x_in + code.width_in), 0.25, 'from the spine');
    assert.equal(wrap.back.y_in + wrap.back.height_in - (code.y_in + code.height_in), 0.25, 'from the trim');
    assert.equal(overlaps(code, wrap.spine), false);
    assert.ok(code.width_in >= COVER.barcode.least_width_in && code.height_in >= COVER.barcode.least_height_in);
  }
});
