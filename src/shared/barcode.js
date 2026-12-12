'use strict';
// The ISBN barcode for the back cover: EAN-13 ("Bookland"), made from the ISBN. Pure arithmetic: it returns the bars as a string of 95
// modules (1 is a bar) and the digits to print beneath. Drawing it is the typesetter's job.
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const R = L.map((code) => [...code].map((bit) => (bit === '1' ? '0' : '1')).join(''));
const FIRST = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

const digitsOf = (text) => String(text ?? '').replace(/^\s*ISBN(?:-1[03])?:?/i, '').replace(/[\s-]/g, '');

// The check digit of the first twelve digits of an ISBN-13 (and of an EAN-13).
const checkDigit13 = (twelve) => (10 - ([...twelve].reduce((sum, d, i) => sum + Number(d) * (i % 2 ? 3 : 1), 0) % 10)) % 10;

// An ISBN-13, or an ISBN-10 made into one; `null` when it isn't a valid ISBN. Hyphens and spaces are ignored.
function normalizeIsbn(given) {
  const text = digitsOf(given);
  if (/^97[89]\d{10}$/.test(text)) return checkDigit13(text.slice(0, 12)) === Number(text[12]) ? text : null;
  if (/^\d{9}[\dXx]$/.test(text)) {
    const sum = [...text].reduce((total, d, i) => total + (d.toUpperCase() === 'X' ? 10 : Number(d)) * (10 - i), 0);
    if (sum % 11 !== 0) return null;
    const twelve = `978${text.slice(0, 9)}`;
    return twelve + checkDigit13(twelve);
  }
  return null;
}

// Returns { isbn, modules, digits: { first, left, right } } for a valid ISBN, or null.
function eanBars(given) {
  const isbn = normalizeIsbn(given);
  if (!isbn) return null;
  const pattern = FIRST[Number(isbn[0])];
  const left = [...isbn.slice(1, 7)].map((d, i) => (pattern[i] === 'L' ? L : G)[Number(d)]).join('');
  const right = [...isbn.slice(7)].map((d) => R[Number(d)]).join('');
  return { isbn, modules: `101${left}01010${right}101`, digits: { first: isbn[0], left: isbn.slice(1, 7), right: isbn.slice(7) } };
}

module.exports = { checkDigit13, eanBars, normalizeIsbn };
