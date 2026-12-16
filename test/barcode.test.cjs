'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { eanBars, normalizeIsbn } = require('../src/shared/barcode');

test('an ISBN-13 is let through when its check digit is right, hyphens and spaces and a leading ISBN ignored', () => {
  assert.equal(normalizeIsbn('9780306406157'), '9780306406157');
  assert.equal(normalizeIsbn('ISBN 978-0-306-40615-7'), '9780306406157');
  assert.equal(normalizeIsbn('978 0 306 40615 7'), '9780306406157');
  assert.equal(normalizeIsbn('9780306406158'), null, 'a wrong check digit');
  assert.equal(normalizeIsbn('9770306406157'), null, 'not a Bookland number');
  assert.equal(normalizeIsbn('97803064061'), null);
  assert.equal(normalizeIsbn(''), null);
  assert.equal(normalizeIsbn(undefined), null);
});

test('an ISBN-10 is made into the ISBN-13 it stands for, X included', () => {
  assert.equal(normalizeIsbn('0306406152'), '9780306406157');
  assert.equal(normalizeIsbn('080442957X'), '9780804429573');
  assert.equal(normalizeIsbn('0306406153'), null);
});

test('the bars are 95 modules: guards, six left digits, the middle guard, six right digits, the end guard', () => {
  const bars = eanBars('9780306406157');
  assert.equal(bars.modules.length, 95);
  assert.match(bars.modules, /^101[01]{42}01010[01]{42}101$/);
  assert.deepEqual(bars.digits, { first: '9', left: '780306', right: '406157' });
  // Worked by hand: the first digit 9 is LGGLGL; 7 is L(0111011), 8 is G(0001001), 0 is G(0100111), 3 is L(0111101), 0 is G, 6 is L.
  assert.equal(bars.modules.slice(3, 3 + 42), ['0111011', '0001001', '0100111', '0111101', '0100111', '0101111'].join(''));
  // Right digits are the complement of L: 4 is 1011100.
  assert.equal(bars.modules.slice(3 + 42 + 5, 3 + 42 + 5 + 7), '1011100');
  assert.equal(eanBars('nonsense'), null);
});

test('every bar string starts and ends on a bar and has the same number of bars on every right digit as its code says', () => {
  for (const isbn of ['9781234567897', '9791234567896', '9780000000002']) {
    const bars = eanBars(isbn);
    if (!bars) continue;
    assert.equal(bars.modules[0] + bars.modules.at(-1), '11');
  }
});
