'use strict';
// A book from RT Story Tracker goes back there when mistakes are found (the owner's rule, 23 December 2026): the chapters
// changed here travel with what they were when they arrived, so that Story Tracker, which holds the master copy, can put the
// changes into its own text. docs/design/rtbook.md, "Sent back".
const { strToU8, zipSync } = require('fflate');

// What a page here holds of the words' look. Story Tracker leaves every other mark as it has it.
const HOLDS = ['bold', 'italic'];

const theirs = (id) => String(id).replace(/^st-/, '');
// The pages whose words are Story Tracker's: its chapters, parts, prologue and epilogue. The pages made from the book's details
// there (copyright, dedication and so on) are changed there.
const fromThere = (section) => !section.own && !section.generated && Boolean(section.document) && !String(section.id).startsWith('source-') && section.type !== 'art';
const kept = (section) => ({ id: theirs(section.id), title: section.title ?? '', ...(section.subtitle ? { subtitle: section.subtitle } : {}), document: section.document });

// The book's words as they arrived, to be kept beside it.
const baseOf = (book) => book.sections.filter(fromThere).map(kept);

// The sections that differ from what arrived, as { now, before }.
function changed(book, base) {
  const before = new Map(base.map((section) => [section.id, section]));
  return book.sections.filter(fromThere).map(kept).filter((now) => before.has(now.id) && JSON.stringify(now) !== JSON.stringify(before.get(now.id))).map((now) => ({ now, before: before.get(now.id) }));
}

// The returned book file's bytes.
function returnFile({ book, base, note = '' }) {
  const list = changed(book, base);
  const json = {
    format: 1,
    id: theirs(book.id),
    title: book.title,
    language: book.language,
    sections: list.map(({ now }) => now),
    return: { holds: HOLDS, note: String(note).slice(0, 2000), base: list.map(({ before }) => before) },
  };
  return Buffer.from(zipSync({ 'book.json': strToU8(JSON.stringify(json)) }));
}

module.exports = { HOLDS, baseOf, changed, returnFile, theirs };
