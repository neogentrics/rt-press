'use strict';
// Find and replace through the words of a book. It works on the runs of text themselves, so italics and the rest stay as they are;
// words that change style half way through are not matched as one.
const { editable } = require('./book-pages');

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pattern = (query, matchCase) => new RegExp(escaped(query), matchCase ? 'gu' : 'giu');

function eachText(node, fn) {
  if (typeof node.text === 'string') fn(node);
  for (const child of node.content ?? []) eachText(child, fn);
}

// [{ id, type, title, count, editable, sample }] for the pages that hold the words, in the book's order.
function findIn(book, query, { matchCase = false } = {}) {
  if (!book || typeof query !== 'string' || !query || query.length > 500) return [];
  const re = pattern(query, matchCase);
  return book.sections.flatMap((section) => {
    if (!section.document || section.generated) return [];
    let count = 0;
    let sample = '';
    eachText(section.document, (node) => {
      const hits = [...node.text.matchAll(re)];
      if (hits.length && !sample) sample = node.text.slice(Math.max(0, hits[0].index - 40), hits[0].index + query.length + 40);
      count += hits.length;
    });
    return count ? [{ id: section.id, type: section.type, title: section.title ?? '', count, editable: editable(book, section), sample }] : [];
  });
}

// { book, replaced, pages }: a new book with every match replaced on the pages that may be changed here.
function replaceIn(book, query, replacement, { matchCase = false } = {}) {
  if (typeof query !== 'string' || !query || query.length > 500 || typeof replacement !== 'string' || replacement.length > 2000) throw new Error('Type the words to look for.');
  const re = pattern(query, matchCase);
  let replaced = 0;
  let pages = 0;
  const sections = book.sections.map((section) => {
    if (!section.document || section.generated || !editable(book, section)) return section;
    const document = structuredClone(section.document);
    let here = 0;
    eachText(document, (node) => {
      node.text = node.text.replace(re, () => {
        here += 1;
        return replacement;
      });
    });
    if (!here) return section;
    // A run that was nothing but the words taken out is taken out with them.
    const tidy = (node) => {
      if (node.content) node.content = node.content.filter((child) => child.text !== '').map(tidy);
      return node;
    };
    replaced += here;
    pages += 1;
    return { ...section, document: tidy(document) };
  });
  return { book: { ...book, sections }, replaced, pages };
}

module.exports = { findIn, replaceIn };
