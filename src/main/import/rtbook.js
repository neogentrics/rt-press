'use strict';
// An .rtbook file: a zip holding book.json (the book as RT Story Tracker's exports build it), the cover and the pictures.
// docs/design/rtbook.md says exactly what is read. The file comes from outside, so everything in it is checked and only what
// Press knows is taken. A chapter there is a rich-text editor's document; what a printed page has no use for is left out, and
// said.
const crypto = require('node:crypto');
const { openZip } = require('./zip');
const { flattenPng } = require('../artwork/flatten-png');
const { imageInfo } = require('../artwork/image-size');
const { parseDetails } = require('./rtbook-details');
const { PAGE_LAYOUTS, PANELS } = require('../../shared/book-model');
const { PRINTER_IDS } = require('../../shared/printers');

const VERSION = 1;
// Picture books and short books are format 2, so that a Press that can't read them refuses them (docs/design/story-bundle.md).
const BOOK_FORMAT = 2;
const BOOK_KINDS = ['picture', 'short'];
const NEWER = 'That .rtbook file is from a newer version. Update RT Press to open it.';
const MAX_SECTIONS = 2000;
const MAX_DEPTH = 8;
const COVER_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png' };
const PICTURE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.(png|jpe?g)$/i;
const MAX_PICTURES = 500;
const MAX_PICTURE = 40 * 1024 * 1024;
const MAX_ROWS = 500;
const MAX_COLUMNS = 30;

const clean = (text, most = 100000) => String(text ?? '').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').slice(0, most);
const line = (text) => clean(text, 1000).replace(/\s+/g, ' ').trim().slice(0, 300);
const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const damaged = () => {
  throw new Error('That .rtbook file is damaged: part of it can’t be read.');
};

const DROPPED_MARKS = {
  strike: 'Struck-through words are printed without the line.',
  underline: 'Underlining is not printed.',
  highlight: 'Highlighting is not printed.',
  textColor: 'Letter colours are not printed: the inside of the book is set in black.',
};

function inline(nodes, warn) {
  const out = [];
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (node?.type === 'hardBreak') out.push({ type: 'hardBreak' });
    else if (node?.type === 'text') {
      const text = clean(node.text).replace(/[\t\n\r]/g, ' ');
      if (!text) continue;
      const types = (Array.isArray(node.marks) ? node.marks : []).map((mark) => mark?.type);
      for (const type of types) if (DROPPED_MARKS[type]) warn(DROPPED_MARKS[type]);
      const marks = ['italic', 'bold'].filter((type) => types.includes(type)).map((type) => ({ type }));
      const last = out.at(-1);
      if (last?.type === 'text' && JSON.stringify(last.marks ?? []) === JSON.stringify(marks)) last.text += text;
      else out.push({ type: 'text', text, ...(marks.length ? { marks } : {}) });
    } else if (node?.type) warn('Something in the text that RT Press does not set was left out.');
  }
  return out;
}

const hasText = (content) => content.some((node) => node.type === 'text' && node.text.trim());

function paragraphOf(node, warn, role = null) {
  const content = inline(node.content, warn);
  if (!hasText(content)) return null;
  const align = node.attrs?.textAlign;
  // A centred paragraph has had its look since 1.0. Right, and a centred heading, are kept as the editor saved them.
  const look = role ?? (align === 'center' ? 'Centred' : null);
  const side = align === 'right' || (align === 'center' && role) ? align : null;
  const attrs = { ...(look ? { role: look } : {}), ...(side ? { textAlign: side } : {}) };
  return { type: 'paragraph', ...(Object.keys(attrs).length ? { attrs } : {}), content };
}

// The pictures a book's pages name, read once each from the file. `take` gives the block for one, or null and a warning.
function pictureReader(zip, warn) {
  const pictures = {};
  const made = new Map();
  const read = (name) => {
    if (!PICTURE_NAME.test(name) || made.size >= MAX_PICTURES) return null;
    let data = zip([name]).get(name) ?? zip([`pictures/${name}`]).get(`pictures/${name}`);
    if (!data || data.length > MAX_PICTURE) return null;
    let info = imageInfo(data);
    if (!info) return null;
    if (info.alpha) {
      data = flattenPng(data);
      info = data && imageInfo(data);
      if (!info) return null;
    }
    const key = crypto.createHash('sha256').update(data).digest('hex').slice(0, 24);
    const type = info.type === 'png' ? 'image/png' : 'image/jpeg';
    pictures[key] = { type, data: data.toString('base64') };
    return { file: key, type, width: info.width, height: info.height };
  };
  const take = (node) => {
    const name = String(node.attrs?.file ?? '');
    if (!made.has(name)) made.set(name, read(name));
    const attrs = made.get(name);
    if (!attrs) {
      warn('A picture in the book could not be read, so it was left out.');
      return null;
    }
    const alt = line(node.attrs?.alt);
    return { type: 'picture', attrs: { ...attrs, ...(alt ? { alt } : {}) } };
  };
  return { pictures, take };
}

const span = (value) => (Number.isInteger(value) && value > 1 ? Math.min(value, MAX_COLUMNS) : 1);

function tableOf(node, warn, depth) {
  const rows = (Array.isArray(node.content) ? node.content : []).filter((row) => row?.type === 'tableRow');
  if (rows.length > MAX_ROWS) damaged();
  const content = rows.map((row) => {
    const cells = (Array.isArray(row.content) ? row.content : []).filter((cell) => cell?.type === 'tableCell' || cell?.type === 'tableHeader');
    if (cells.length > MAX_COLUMNS) damaged();
    return {
      type: 'tableRow',
      content: cells.map((cell) => {
        const inside = [];
        blocks(cell.content, warn, (block) => inside.push(block), depth + 1, true);
        const [colspan, rowspan] = [span(cell.attrs?.colspan), span(cell.attrs?.rowspan)];
        const attrs = { ...(colspan > 1 ? { colspan } : {}), ...(rowspan > 1 ? { rowspan } : {}) };
        return { type: cell.type, ...(Object.keys(attrs).length ? { attrs } : {}), content: inside };
      }),
    };
  }).filter((row) => row.content.length);
  return content.some((row) => row.content.some((cell) => cell.content.length)) ? { type: 'table', content } : null;
}

// The editor's blocks as the book's. `into` takes each one. `picture` reads a picture; without it, one can't stand here.
function blocks(nodes, warn, into, depth = 0, quoted = false, picture = null) {
  if (depth > MAX_DEPTH) damaged();
  for (const node of Array.isArray(nodes) ? nodes : []) {
    switch (node?.type) {
      case 'paragraph': {
        const made = paragraphOf(node, warn);
        if (made) into(made);
        break;
      }
      case 'heading': {
        const made = paragraphOf(node, warn, 'Subheading');
        if (made) into(made);
        break;
      }
      case 'horizontalRule':
        if (!quoted) into({ type: 'horizontalRule' });
        break;
      case 'blockquote': {
        if (quoted) {
          blocks(node.content, warn, into, depth + 1, true, picture);
          break;
        }
        let inner = [];
        // A table or a picture stands between the pieces of the passage around it.
        const flush = () => {
          if (inner.length) into(node.attrs?.kind === 'document' ? { type: 'document', content: inner } : { type: 'document', quote: true, content: inner });
          inner = [];
        };
        blocks(node.content, warn, (block) => {
          if (block.type === 'paragraph') inner.push(block);
          else {
            flush();
            into(block);
          }
        }, depth + 1, true, picture);
        // Story Tracker's In-story document style sets attrs.kind to "document" on the blockquote. A blockquote without it is an
        // ordinary quotation, and so is one with any other kind: that is not an error, and it is set in the book's own type.
        flush();
        break;
      }
      case 'bulletList':
      case 'orderedList': {
        let number = Number.isInteger(node.attrs?.start) ? node.attrs.start : 1;
        for (const item of Array.isArray(node.content) ? node.content : []) {
          let first = true;
          blocks(item?.content, warn, (block) => {
            if (first && block.type === 'paragraph') {
              block.content.unshift({ type: 'text', text: node.type === 'orderedList' ? `${number}. ` : '• ' });
              if (!quoted) block.attrs = { role: 'Listed' };
              first = false;
            }
            into(block);
          }, depth + 1, quoted, picture);
          number += 1;
        }
        break;
      }
      case 'picture':
      case 'image': {
        const made = picture?.(node);
        if (made) into(made);
        else if (!picture) warn('A picture inside a table was left out.');
        break;
      }
      case 'table': {
        // A table inside a table's cell has no cells of its own to stand in.
        const made = picture ? tableOf(node, warn, depth) : null;
        if (made) into(made);
        else if (!picture) warn('A table inside a table was left out.');
        break;
      }
      default:
        if (node?.type) warn('Something in the text that RT Press does not set was left out.');
    }
  }
}

// The front and back matter RT Story Tracker keeps in the book's details, as pages. They are the source's words, so they are
// read-only here like the chapters; a new copy of the book brings them as they are then.
function matterFrom(details, year) {
  const lines = (text) => clean(text, 20000).split('\n').map((l) => l.trim()).filter(Boolean);
  const page = (kind, id, title, words, extra = {}) => (words.length || extra.byAuthor ? [{ type: 'matter', id, kind, placement: 'front', title, document: { type: 'doc', content: words.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })) }, ...extra }] : []);
  // The copyright page, by the lines RT Story Tracker puts on it.
  // Without a copyright holder of its own, the line is in the name in Press's Author box, put on when the book is set.
  const holder = details.copyrightHolder;
  const byAuthor = !holder && details.author ? { byAuthor: String(details.copyrightYear || year) } : {};
  const copyright = [
    ...(holder ? [`Copyright © ${details.copyrightYear || year} ${holder}`, 'All rights reserved.'] : []),
    ...lines(details.notice), ...lines(details.edition),
    ...(details.publisher ? [`Published by ${details.publisher}`] : []),
    ...(details.isbnPrint ? [`ISBN ${details.isbnPrint}`] : []),
  ];
  return {
    front: [
      ...page('copyright', 'source-copyright', '', copyright, { folio: false, ...byAuthor }),
      ...page('dedication', 'source-dedication', '', lines(details.dedication), { folio: false }),
      ...page('acknowledgements', 'source-acknowledgements', 'Acknowledgements', lines(details.acknowledgements)),
    ],
    back: [
      ...page('other', 'source-about-author', 'About the Author', lines(details.aboutAuthor)),
      ...page('also-by', 'source-also-by', 'Also By', lines(details.alsoBy), details.alsoBy ? { byAuthor: 'title' } : {}),
      ...page('stay-connected', 'source-stay-connected', 'Stay Connected', lines(details.connect)),
    ],
  };
}

// What RT Story Tracker's bundle says about the book's shape (docs/design/story-bundle.md). All of it is optional, and a file without
// a `bundle` reads exactly as it always has. The page order and part pages are applied here; the layout choices are handed on as
// Press's own settings, for a book that is new to Press.
const BUNDLE_VERSION = 1;
function orderMatter(matter, bundle, warn) {
  const made = new Map([...matter.front, ...matter.back].map((page) => [page.id.replace(/^source-/, ''), page]));
  const used = new Set();
  const side = (names, placement, fallback) => {
    if (names === undefined) return fallback.filter((page) => !used.has(page.id));
    if (!Array.isArray(names)) {
      warn('The order of the front or back pages in the file could not be read, so the usual order is used.');
      return fallback;
    }
    const out = [];
    for (const name of names) {
      const page = made.get(name);
      if (!page || used.has(page.id)) continue;
      used.add(page.id);
      out.push({ ...page, placement });
    }
    return out;
  };
  return { front: side(bundle.front, 'front', matter.front), back: side(bundle.back, 'back', matter.back) };
}

function layoutOf(given) {
  if (!isObject(given)) return null;
  const out = {};
  if (['paperback', 'hardcover'].includes(given.edition)) out.format = given.edition;
  if (isObject(given.trim) && Number.isFinite(given.trim.width_in) && Number.isFinite(given.trim.height_in)) out.trim = { width_in: given.trim.width_in, height_in: given.trim.height_in };
  if (typeof given.paper === 'string') out.paper = line(given.paper);
  if (typeof given.bookTheme === 'string') out.book_theme = line(given.bookTheme);
  if (typeof given.sceneBreak === 'string' && given.sceneBreak.trim() && given.sceneBreak.length <= 20) out.scene_break = line(given.sceneBreak);
  if (PRINTER_IDS.includes(given.printer)) out.printer = given.printer;
  if (Number.isFinite(given.fontSize)) out.body_pt = given.fontSize;
  if (['right', 'next'].includes(given.chaptersStart)) out.titles_on_right = given.chaptersStart === 'right';
  for (const [from, to] of [['bleed', 'bleed'], ['titlePage', 'title_page'], ['contents', 'contents']]) if (typeof given[from] === 'boolean') out[to] = given[from];
  return Object.keys(out).length ? out : null;
}

const share = (n) => Math.min(1, Math.max(0, n));
const FILLS = ['picture-only', 'words-on-picture', 'spread']; // the layouts whose picture fills the page unless told otherwise

// One page of a picture book. A page whose picture can't be read stops the book: without it every page after would move.
function pageOf(section, number, id, reader, warn) {
  const { layout } = section;
  const content = [];
  if (section.document !== undefined) {
    if (section.document?.type !== 'doc') damaged();
    blocks(section.document.content, warn, (block) => content.push(block), 0, false, reader.take);
  }
  const made = { type: 'page', id, title: `Page ${number}`, layout, document: { type: 'doc', content } };
  if (layout === 'words-only') return made;
  const given = isObject(section.image) ? section.image : isObject(section.picture) ? section.picture : {};
  const name = String(given.file ?? given.name ?? '').replace(/^pictures\//, '');
  const picture = name ? reader.take({ attrs: { file: name, alt: given.alt } }) : null;
  if (!picture) throw new Error(`The picture for page ${number} could not be read.`);
  const { file, type, width, height, alt } = picture.attrs;
  made.image = { file, name, type, width, height, ...(alt ? { alt } : {}) };
  made.fit = ['bleed', 'margins'].includes(section.fit) ? section.fit : FILLS.includes(layout) ? 'bleed' : 'margins';
  const focus = section.focus ?? given.focus;
  if (Number.isFinite(focus?.x) && Number.isFinite(focus?.y)) made.focus = { x: share(focus.x), y: share(focus.y) };
  const box = section.box;
  if (Number.isFinite(box?.x) && Number.isFinite(box?.y) && Number.isFinite(box?.width)) {
    made.box = { x: share(box.x), y: share(box.y), width: Math.max(0.05, share(box.width)), panel: PANELS.includes(box.panel) ? box.panel : 'none' };
  }
  return made;
}

// The pages of a picture book. A layout this version can't set refuses the book and says which pages.
function pagesOf(given, seen, reader, warn) {
  const around = given.flatMap((section, i) => (section?.layout === 'words-around' ? [i + 1] : []));
  if (around.length) throw new Error(`That book has words around a picture (page ${around.join(', ')}), which this version of RT Press can’t set. Update RT Press, or choose another layout for those pages in RT Story Tracker.`);
  if (!given.length) throw new Error('That book has no pages.');
  return given.map((section, i) => {
    if (!isObject(section) || section.type !== 'page') damaged();
    if (!PAGE_LAYOUTS.includes(section.layout)) throw new Error(NEWER);
    const id = `st-${clean(section.id, 100)}`;
    if (id === 'st-' || seen.has(id)) damaged();
    seen.add(id);
    return pageOf(section, i + 1, id, reader, warn);
  });
}

// Returns { id, title, details, language, kind, sections, cover: { type, width, height, data } | null, layout, warnings }.
function readRtBook(file, { year = new Date().getFullYear() } = {}) {
  const zip = openZip(file, '.rtbook file');
  const json = zip(['book.json']).get('book.json');
  if (!json) throw new Error('That is not an .rtbook file.');
  let given;
  try {
    given = JSON.parse(json.toString('utf8').replace(/^﻿/, ''));
  } catch {
    damaged();
  }
  if (!isObject(given)) damaged();
  if (given.format !== undefined && given.format !== VERSION && given.format !== BOOK_FORMAT) throw new Error(NEWER);
  if (typeof given.id !== 'string' && typeof given.id !== 'number') damaged();
  if (!Array.isArray(given.sections) || given.sections.length > MAX_SECTIONS) damaged();
  const warnings = [];
  const warn = (message) => {
    if (!warnings.includes(message)) warnings.push(message);
  };
  const details = parseDetails(given.details);
  const seen = new Set();
  const reader = pictureReader(zip, warn);
  let bundle = isObject(given.bundle) ? given.bundle : null;
  if (bundle && bundle.version !== BUNDLE_VERSION) {
    warn('The file’s layout choices are from a newer version of RT Story Tracker, so they were not used. The book itself is all here.');
    bundle = null;
  }
  const kind = given.format === BOOK_FORMAT ? bundle?.kind : null;
  if (given.format === BOOK_FORMAT && !BOOK_KINDS.includes(kind)) throw new Error(NEWER);
  // A short book has no chapter headings and no Part pages.
  const chapters = kind === 'short' ? given.sections.filter((s) => s?.type !== 'part').map((s) => ({ ...s, title: '', subtitle: '', role: undefined })) : given.sections;
  let sections = kind === 'picture' ? pagesOf(given.sections, seen, reader, warn) : chapters.map((section) => {
    if (!isObject(section) || !['part', 'chapter'].includes(section.type)) damaged();
    const id = `st-${clean(section.id, 100)}`;
    if (id === 'st-' || seen.has(id)) damaged();
    seen.add(id);
    if (section.type === 'part') return { type: 'part', id, title: line(section.title) };
    const content = [];
    if (section.document?.type !== 'doc') damaged();
    blocks(section.document.content, warn, (block) => content.push(block), 0, false, reader.take);
    const made = { id, title: line(section.title), ...(line(section.subtitle) ? { subtitle: line(section.subtitle) } : {}), document: { type: 'doc', content } };
    // A prologue or an epilogue is set like a chapter and takes no chapter number.
    if (bundle && ['prologue', 'epilogue'].includes(section.role)) return { type: 'matter', kind: section.role, placement: section.role === 'prologue' ? 'front' : 'back', ...made };
    return { type: 'chapter', ...made };
  });
  if (bundle?.partPages === false) sections = sections.filter((s) => s.type !== 'part');
  if (kind !== 'picture' && !sections.some((s) => s.type === 'chapter')) throw new Error('That book has no chapters.');
  const matter = bundle ? orderMatter(matterFrom(details, year), bundle, warn) : matterFrom(details, year);

  let cover = null;
  if (isObject(given.cover)) {
    const extension = COVER_TYPES[given.cover.type];
    const name = typeof given.cover.file === 'string' ? given.cover.file : extension ? `cover.${extension}` : null;
    const data = name ? zip([name]).get(name) : null;
    if (data && extension && data.length <= 40 * 1024 * 1024) cover = { type: given.cover.type, width: Number(given.cover.width) || null, height: Number(given.cover.height) || null, data: data.toString('base64') };
    else warn('The book’s cover could not be read.');
  }
  return {
    id: clean(given.id, 100),
    title: line(given.title) || 'Untitled',
    details,
    language: line(given.language) || details.language || 'en',
    kind: kind ?? null,
    sections: [...matter.front, ...sections, ...matter.back],
    cover,
    pictures: reader.pictures,
    layout: bundle ? layoutOf(bundle.layout) : null,
    warnings,
  };
}

module.exports = { VERSION, readRtBook };
