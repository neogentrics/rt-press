'use strict';
// The book as RT Press keeps it: structured text, never Typst and never a page layout. It follows the shape RT Story Tracker's
// exports build (a book with details and sections, each chapter holding an editor document of paragraphs and marks), so a
// book sent from there needs no translation. docs/design/working-with-the-suite.md has the larger picture.
//
//   book     { format, id, title, details, language, cover, sections: [section], source? }
//   section  { type: 'part',    id, title, document? }   a document where the part's page has words under its title
//            { type: 'chapter', id, title, subtitle?, document }
//            { type: 'matter',  id, kind, placement: 'front' | 'back', title, subtitle?, document, folio?, ornament? }
//            { type: 'art',     id, title, image: { name, type, width, height }, fit: 'bleed' | 'margins', side: 'right' | 'left' | 'next', own: true }
//            { type: 'page',    id, title, layout, document, image?, fit?, focus?: { x, y }, box?: { x, y, width, panel } }
//   A page is one page of a picture book (two for a picture across facing pages), laid out as `layout` says; its title names
//   it for the writer and isn't printed. `focus` is the point of the picture kept in view where it is cropped, and `box` is
//   where words on a picture stand, both as fractions.
//   An art page is a picture on a page of its own: to the edge of the page (with bleed) or whole inside the margins. The title
//   names it for the author; it isn't printed. The picture's bytes are kept beside the book, never in it.
//   matter's `folio: false` leaves the page number off its pages (a title page), and `ornament` is a mark set above its title.
//   A section Press added itself says `own: true`; its words are written here, whatever the book came from.
//   `source` says where the book came from: { type: 'files' | 'story-tracker', ... }. Only a book from files is corrected here.
//   document { type: 'doc', content: [block] }
//   block    { type: 'paragraph', attrs?: { role }, content: [inline] }       text of the story
//            { type: 'document', content: [paragraph] }                       an in-story document (a letter, a log, a sign)
//            { type: 'document', quote: true, content: [paragraph] }          an ordinary quotation: indented like a document, in the body type
//            { type: 'horizontalRule' }                                       a scene break; the theme says how it looks
//            { type: 'picture', attrs: { file, type, width, height, alt } }   a picture among the words; `file` names its bytes, kept beside the book
//            { type: 'table', content: [tableRow] }                           rows of 'tableCell' or 'tableHeader' { attrs?: { colspan, rowspan }, content: [paragraph] }
//   inline   { type: 'text', text, marks?: [{ type: 'italic' | 'bold' }] }
//            { type: 'hardBreak' }
//
// A role is a name the theme can give a look to (a closing line, a dedication). It is optional and changes no text.

const FORMAT = 1;
const SECTION_TYPES = ['part', 'chapter', 'matter', 'art', 'page'];
const PAGE_LAYOUTS = ['picture-only', 'words-only', 'words-below', 'words-above', 'words-around', 'words-on-picture', 'spread'];
const PANELS = ['none', 'light', 'dark'];
// Whether a section is a page of its own with a picture on it.
const holdsPicture = (section) => section.type === 'art' || (section.type === 'page' && Boolean(section.image));
// A picture book (pages) or a short book (no chapter headings); a chapter book says neither.
const BOOK_KINDS = ['picture', 'short'];

// What makes a book a book: a chapter, or a picture book's page.
const isText = (section) => section.type === 'chapter' || section.type === 'page';

// A picture book's page as running text, for the ebook and the other exports: its picture, then its words.
function flowed(section) {
  if (section.type !== 'page') return section;
  const { file, type, width, height, alt } = section.image ?? {};
  const picture = file ? [{ type: 'picture', attrs: { file, type, width, height, ...(alt ? { alt } : {}) } }] : [];
  return { type: 'chapter', id: section.id, title: '', label: section.title, document: { type: 'doc', content: [...picture, ...(section.document?.content ?? [])] } };
}
const ART_FITS = ['bleed', 'margins'];
const ART_SIDES = ['right', 'left', 'next'];
const ART_TYPES = ['image/png', 'image/jpeg'];
const PLACEMENTS = ['front', 'back'];
// In the order the owner's books and most others put them; a page added in Press goes where this order puts it, and can be moved.
const MATTER_KINDS = ['title-page', 'copyright', 'dedication', 'acknowledgements', 'contents', 'introduction', 'note', 'prologue', 'epilogue', 'appendix', 'preview', 'also-by', 'stay-connected', 'other'];
const MARKS = ['italic', 'bold'];
const CHARACTER_SCRIPTS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu;

const emptyDocument = () => ({ type: 'doc', content: [] });

function createBook({ id, title, details = {}, language = 'en', sections = [] }) {
  return { format: FORMAT, id, title, details, language, cover: null, sections };
}

function textOfNode(node) {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return '\n';
  const children = node.content ?? [];
  const inline = children.some((child) => child.type === 'text' || child.type === 'hardBreak');
  return children.map(textOfNode).join(inline ? '' : '\n');
}

// Words are split on spaces and dashes, as a writer counts them. Chinese and Japanese count each character.
function countWords(text) {
  const characters = text.match(CHARACTER_SCRIPTS)?.length ?? 0;
  const words = text
    .replace(CHARACTER_SCRIPTS, ' ')
    .split(/[\s–—]+/u)
    .filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
  return characters + words;
}

function validateInline(node, path, problems) {
  if (node.type === 'hardBreak') return;
  if (node.type !== 'text') {
    problems.push({ path, message: `an inline node can't be "${node.type}"` });
    return;
  }
  if (typeof node.text !== 'string' || node.text === '') problems.push({ path, message: 'text is empty' });
  for (const mark of node.marks ?? []) if (!MARKS.includes(mark.type)) problems.push({ path, message: `unknown mark "${mark.type}"` });
}

function validateParagraph(node, path, problems) {
  if (node.type !== 'paragraph') {
    problems.push({ path, message: `expected a paragraph, found "${node.type}"` });
    return;
  }
  if (node.attrs?.role !== undefined && typeof node.attrs.role !== 'string') problems.push({ path, message: 'a role is a name' });
  if (node.attrs?.textAlign !== undefined && !['left', 'center', 'right', 'justify'].includes(node.attrs.textAlign)) problems.push({ path, message: 'words are set left, centred, right or justified' });
  (node.content ?? []).forEach((child, i) => validateInline(child, `${path}.content[${i}]`, problems));
}

// Every paragraph a block holds, itself included.
function paragraphsOf(block) {
  if (block.type === 'paragraph') return [block];
  if (block.type === 'document') return block.content;
  if (block.type === 'table') return block.content.flatMap((row) => row.content.flatMap((cell) => cell.content));
  return [];
}

// The names of the pictures among a book's words and on its picture-book pages, once each.
function pictureKeys(book) {
  return [...new Set((book?.sections ?? []).flatMap((section) => [
    ...(section.type === 'page' && section.image?.file ? [section.image.file] : []),
    ...(section.document?.content ?? []).filter((b) => b.type === 'picture').map((b) => b.attrs.file),
  ]))];
}

function validateBlock(node, path, problems) {
  if (node.type === 'horizontalRule') return;
  if (node.type === 'picture') {
    const { file, type, width, height } = node.attrs ?? {};
    if (!/^[a-f0-9]{8,64}$/.test(file ?? '') || !ART_TYPES.includes(type) || !(width > 0) || !(height > 0)) problems.push({ path, message: 'a picture is a PNG or JPEG with its size' });
    return;
  }
  if (node.type === 'table') {
    const rows = node.content ?? [];
    if (!rows.length || rows.some((row) => row.type !== 'tableRow' || !row.content?.every((cell) => ['tableCell', 'tableHeader'].includes(cell.type)))) {
      problems.push({ path, message: 'a table is rows of cells' });
      return;
    }
    rows.forEach((row, r) => row.content.forEach((cell, c) => (cell.content ?? []).forEach((child, i) => validateParagraph(child, `${path}.content[${r}].content[${c}].content[${i}]`, problems))));
    return;
  }
  if (node.type === 'document') {
    if (!node.content?.length) problems.push({ path, message: 'an in-story document has no paragraphs' });
    if (node.quote !== undefined && typeof node.quote !== 'boolean') problems.push({ path, message: 'quote is true or false' });
    (node.content ?? []).forEach((child, i) => validateParagraph(child, `${path}.content[${i}]`, problems));
    return;
  }
  validateParagraph(node, path, problems);
}

function validateDocument(document, path, problems) {
  if (document?.type !== 'doc' || !Array.isArray(document.content)) {
    problems.push({ path, message: 'expected a document' });
    return;
  }
  document.content.forEach((block, i) => validateBlock(block, `${path}.content[${i}]`, problems));
}

const fraction = (n) => Number.isFinite(n) && n >= 0 && n <= 1;
const goodImage = (image) => ART_TYPES.includes(image?.type) && Number.isInteger(image.width) && Number.isInteger(image.height) && image.width > 0 && image.height > 0;

function validatePage(section, path, problems) {
  const say = (message) => problems.push({ path, message });
  if (!PAGE_LAYOUTS.includes(section.layout)) say(`unknown page layout "${section.layout}"`);
  if (section.layout !== 'words-only') {
    if (!goodImage(section.image)) say('this page layout has a PNG or JPEG picture with its size');
    if (!ART_FITS.includes(section.fit)) say('a picture goes to the edge of the page or inside the margins');
  }
  if (section.focus !== undefined && !(fraction(section.focus?.x) && fraction(section.focus?.y))) say('a focus point is x and y from 0 to 1');
  const box = section.box;
  if (box !== undefined && !(fraction(box?.x) && fraction(box?.y) && fraction(box?.width) && box.width > 0 && PANELS.includes(box.panel ?? 'none'))) say('a box is x, y and width from 0 to 1, with a panel of none, light or dark');
}

// Every way a book can be wrong, as a list of { path, message }; an empty list means it can be set. It doesn't judge the
// writing: an empty chapter is allowed, because Press would rather show one than refuse the book.
function validateBook(book) {
  const problems = [];
  if (!book || typeof book !== 'object') return [{ path: '', message: 'a book is an object' }];
  if (book.format !== FORMAT) problems.push({ path: 'format', message: `format ${book.format} isn't one this version reads (${FORMAT})` });
  if (typeof book.id !== 'string' || !book.id) problems.push({ path: 'id', message: 'a book needs an id' });
  if (typeof book.title !== 'string') problems.push({ path: 'title', message: 'a book needs a title' });
  if (book.kind !== undefined && !BOOK_KINDS.includes(book.kind)) problems.push({ path: 'kind', message: 'a book is a picture book, a short book or neither' });
  if (!Array.isArray(book.sections)) {
    problems.push({ path: 'sections', message: 'sections is a list' });
    return problems;
  }
  const seen = new Set();
  book.sections.forEach((section, i) => {
    const path = `sections[${i}]`;
    if (!SECTION_TYPES.includes(section.type)) {
      problems.push({ path, message: `unknown section type "${section.type}"` });
      return;
    }
    if (typeof section.id !== 'string' || !section.id) problems.push({ path, message: 'a section needs an id' });
    else if (seen.has(section.id)) problems.push({ path, message: `the id "${section.id}" is used twice` });
    seen.add(section.id);
    if (typeof section.title !== 'string') problems.push({ path, message: 'a section needs a title (it may be empty)' });
    if (section.subtitle !== undefined && typeof section.subtitle !== 'string') problems.push({ path, message: 'a subtitle is text' });
    if (section.type === 'matter') {
      if (!PLACEMENTS.includes(section.placement)) problems.push({ path, message: 'matter is placed at the front or the back' });
      if (!MATTER_KINDS.includes(section.kind)) problems.push({ path, message: `unknown matter kind "${section.kind}"` });
      if (section.folio !== undefined && typeof section.folio !== 'boolean') problems.push({ path, message: 'folio is true or false' });
      if (section.ornament !== undefined && typeof section.ornament !== 'string') problems.push({ path, message: 'an ornament is text' });
    }
    if (section.type === 'page') validatePage(section, path, problems);
    if (section.type === 'art') {
      const image = section.image ?? {};
      if (!ART_TYPES.includes(image.type) || !(image.width > 0) || !(image.height > 0) || !Number.isInteger(image.width) || !Number.isInteger(image.height)) problems.push({ path, message: 'an art page has a PNG or JPEG picture with its size' });
      if (!ART_FITS.includes(section.fit)) problems.push({ path, message: 'art goes to the edge of the page or inside the margins' });
      if (!ART_SIDES.includes(section.side)) problems.push({ path, message: 'art goes on a right-hand page, a left-hand page or the next page' });
    }
    if (section.type !== 'art' && (section.type !== 'part' || section.document !== undefined)) validateDocument(section.document, `${path}.document`, problems);
  });
  return problems;
}

module.exports = { ART_FITS, ART_SIDES, BOOK_KINDS, FORMAT, MARKS, MATTER_KINDS, PAGE_LAYOUTS, PANELS, PLACEMENTS, SECTION_TYPES, countWords, createBook, emptyDocument, flowed, holdsPicture, isText, paragraphsOf, pictureKeys, textOfNode, validateBook };
