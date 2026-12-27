'use strict';
// The book as an ebook: an EPUB 3 file, which is what KDP takes for Kindle. It is made from the same book the interior is set
// from (title page filled in, quotes curled), but none of the print design goes with it: a reading device chooses the font, the
// size and where the pages end, so the file says only what each piece of text is.
const { flowed } = require('../../shared/book-model');
const crypto = require('node:crypto');
const { zipSync, strToU8 } = require('fflate');

const escape = (text) => String(text ?? '')
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function inline(content = []) {
  return content.map((node) => {
    if (node.type === 'hardBreak') return '<br/>';
    let out = escape(node.text);
    const marks = new Set((node.marks ?? []).map((m) => m.type));
    if (marks.has('italic')) out = `<em>${out}</em>`;
    if (marks.has('bold')) out = `<strong>${out}</strong>`;
    return out;
  }).join('');
}

const className = (role) => `role-${String(role).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`;

function paragraph(node) {
  const role = node.attrs?.role;
  if (role === 'TitleRule') return '<hr class="title-rule"/>';
  if (role === 'TitleFoot') return '';
  const side = ['center', 'right', 'justify'].includes(node.attrs?.textAlign) ? `align-${node.attrs.textAlign}` : '';
  const names = [role ? className(role) : '', side].filter(Boolean).join(' ');
  return `<p${names ? ` class="${names}"` : ''}>${inline(node.content)}</p>`;
}

function table(block) {
  const cell = (c) => {
    const tag = c.type === 'tableHeader' ? 'th' : 'td';
    const spans = ['colspan', 'rowspan'].map((name) => (c.attrs?.[name] > 1 ? ` ${name}="${c.attrs[name]}"` : '')).join('');
    return `<${tag}${spans}>${c.content.map(paragraph).join('')}</${tag}>`;
  };
  return `<table>\n${block.content.map((row) => `<tr>${row.content.map(cell).join('')}</tr>`).join('\n')}\n</table>`;
}

// `source` says where a picture among the words is to be found.
function blocks(document, sceneBreak, source = () => null) {
  return (document?.content ?? []).map((block) => {
    if (block.type === 'table') return table(block);
    if (block.type === 'picture') {
      const at = source(block);
      return at ? `<div class="picture"><img src="${at}" alt="${escape(block.attrs.alt ?? '')}"/></div>` : '';
    }
    if (block.type === 'horizontalRule') return `<p class="scene">${escape(sceneBreak)}</p>`;
    if (block.type === 'document') return `<blockquote class="${block.quote ? 'quote' : 'document'}">\n${block.content.map(paragraph).join('\n')}\n</blockquote>`;
    return paragraph(block);
  }).join('\n');
}

const CSS = `body { margin: 0; }
p { margin: 0; text-indent: 1.2em; }
h1, h2 { text-align: center; font-weight: normal; line-height: 1.3; }
h1 { margin: 2em 0 1em; }
h2 { margin: 2em 0 1.5em; }
.subtitle { text-align: center; text-indent: 0; font-style: italic; margin: -1em 0 1.5em; }
h1 + p, h2 + p, .subtitle + p, .scene + p, blockquote + p, blockquote p:first-child { text-indent: 0; }
.scene { text-align: center; text-indent: 0; margin: 1.2em 0; }
blockquote { margin: 1em 1.5em; }
blockquote.document { font-style: italic; }
blockquote.document em { font-style: normal; }
.role-epigraph { text-align: center; text-indent: 0; font-style: italic; margin-bottom: 1em; }
.role-epigraphsource { text-align: right; text-indent: 0; margin-bottom: 1.5em; }
.part p { text-align: center; text-indent: 0; }
.part p.role-epigraphsource { text-align: right; }
.role-titlemark { text-align: center; text-indent: 0; margin: 1em 0; }
.role-series, .role-seriesline, .role-editor { text-align: center; text-indent: 0; margin-top: 0.6em; }
hr.title-rule { width: 30%; margin: 2em auto; border: 0; border-top: 1px solid currentColor; }
.role-closing { text-align: center; text-indent: 0; margin-top: 1.5em; }
.role-title { text-align: center; text-indent: 0; font-size: 1.8em; margin: 3em 0 0.6em; }
.role-subtitle { text-align: center; text-indent: 0; font-size: 1.2em; font-style: italic; margin: 0 0 1.5em; }
.role-author { text-align: center; text-indent: 0; font-size: 1.2em; margin: 2em 0 0; }
p.align-center { text-align: center; text-indent: 0; }
p.align-right { text-align: right; text-indent: 0; }
p.align-justify { text-align: justify; }
.kind-title-page p, .kind-dedication p, .kind-copyright p, .kind-also-by p, .kind-stay-connected p { text-indent: 0; }
.kind-dedication p { text-align: center; font-style: italic; }
.kind-dedication { margin-top: 3em; }
.kind-copyright { font-size: 0.85em; }
.kind-copyright p { margin-bottom: 0.6em; }
.part { text-align: center; }
.part h1 { margin-top: 4em; }
table { border-collapse: collapse; margin: 1em auto; }
td, th { border: 1px solid currentColor; padding: 0.2em 0.5em; vertical-align: top; text-align: left; }
td p, th p { text-indent: 0; }
.picture { text-align: center; margin: 1em 0; }
.picture img { max-width: 100%; }
.art { text-align: center; }
.art img, .cover img { max-width: 100%; max-height: 100%; }
.cover { text-align: center; }
nav ol { list-style: none; padding: 0; }
nav ol ol { padding-left: 1.2em; }
nav li { margin: 0.4em 0; }
`;

function page(language, title, body) {
  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${escape(language)}" xml:lang="${escape(language)}">
<head>
<meta charset="utf-8"/>
<title>${escape(title)}</title>
<link rel="stylesheet" type="text/css" href="book.css"/>
</head>
<body>
${body}
</body>
</html>
`;
}

// An identifier that stays the same each time this book is saved, in the form of a UUID.
function identifier(book) {
  const hex = crypto.createHash('sha256').update(`rt-press:${book.id}`).digest('hex');
  return `urn:uuid:${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const extensionOf = (type) => (type === 'image/png' ? 'png' : 'jpg');

/**
 * @param book     the book as it is set (pipeline.withFrontMatter)
 * @param images   the pictures of its art pages: { section id: { type, data (base64) } }
 * @param cover    the front cover, { type, data (base64) }, or null
 * @returns the EPUB's bytes
 */
function buildEpub({ book, details = {}, images = {}, cover = null, sceneBreak = '* * *', contentsTitle = 'Contents', documentsItalic = true, now = new Date() }) {
  const language = book.language || 'en';
  const title = details.title || book.title || 'Untitled';
  const files = {};
  const manifest = [];
  const spine = [];
  const toc = [];
  const add = (name, data, type, { id = name.replace(/[^\w]+/g, '-'), properties = null, inSpine = false } = {}) => {
    files[`OEBPS/${name}`] = typeof data === 'string' ? strToU8(data) : new Uint8Array(data);
    manifest.push(`<item id="${id}" href="${name}" media-type="${type}"${properties ? ` properties="${properties}"` : ''}/>`);
    if (inSpine) spine.push(`<itemref idref="${id}"/>`);
  };
  const xhtml = 'application/xhtml+xml';

  add('book.css', documentsItalic ? CSS : CSS.replace(/^blockquote\.document.*\n/gm, ''), 'text/css', { id: 'css' });
  if (cover?.data) {
    const name = `images/cover.${extensionOf(cover.type)}`;
    add(name, Buffer.from(cover.data, 'base64'), cover.type, { id: 'cover-image', properties: 'cover-image' });
    add('cover.xhtml', page(language, title, `<section class="cover" epub:type="cover"><img src="${name}" alt="${escape(title)}"/></section>`), xhtml, { id: 'cover', inSpine: true });
  }

  const added = new Set();
  const source = (block) => {
    const picture = images[`pic-${block.attrs.file}`];
    if (!picture?.data) throw new Error('A picture among the words is missing.');
    const file = `images/pic-${block.attrs.file}.${extensionOf(picture.type)}`;
    if (!added.has(file)) add(file, Buffer.from(picture.data, 'base64'), picture.type, { id: `pic-${block.attrs.file}` });
    added.add(file);
    return file;
  };

  let navPlaced = false;
  const placeNav = () => {
    spine.push('<itemref idref="nav"/>');
    navPlaced = true;
  };
  book.sections.map(flowed).forEach((section, i) => {
    // The book's own contents page is the ebook's linked list of contents, in the same place.
    if (section.kind === 'contents') {
      if (!navPlaced) placeNav();
      return;
    }
    const name = `s${String(i + 1).padStart(3, '0')}.xhtml`;
    const heading = (level) => [
      section.title ? `<h${level}>${escape(section.title)}</h${level}>` : '',
      section.subtitle ? `<p class="subtitle">${escape(section.subtitle)}</p>` : '',
    ].filter(Boolean).join('\n');
    let body;
    let label = section.title;
    if (section.type === 'part') {
      body = `<section class="part" epub:type="part">\n${[heading(1), blocks(section.document, sceneBreak, source)].filter(Boolean).join('\n')}\n</section>`;
    } else if (section.type === 'art') {
      const picture = images[section.id];
      if (!picture?.data) throw new Error(`The picture for “${section.title || section.image?.name}” is missing.`);
      const file = `images/art-${i + 1}.${extensionOf(picture.type)}`;
      add(file, Buffer.from(picture.data, 'base64'), picture.type, { id: `art-${i + 1}` });
      body = `<section class="art"><img src="${file}" alt="${escape(section.title)}"/></section>`;
      label = ''; // a picture's name is the author's own, and isn't printed
    } else if (section.type === 'chapter') {
      body = `<section class="chapter" epub:type="chapter">\n${[heading(2), blocks(section.document, sceneBreak, source)].filter(Boolean).join('\n')}\n</section>`;
    } else {
      body = `<section class="matter kind-${escape(section.kind)}">\n${[heading(2), blocks(section.document, sceneBreak, source)].filter(Boolean).join('\n')}\n</section>`;
    }
    add(name, page(language, section.title || title, body), xhtml, { id: `s${i + 1}`, inSpine: true });
    if (label) toc.push({ part: section.type === 'part', chapter: section.type === 'chapter', label, href: name });
  });

  // A picture book or a short book has no headings to list; an ebook still needs one entry to open at.
  if (!toc.length && book.sections.length) toc.push({ part: false, chapter: false, label: title, href: 's001.xhtml' });

  // Chapters stand under the part before them.
  const entries = [];
  let part = null;
  for (const one of toc) {
    if (one.part) entries.push((part = { ...one, children: [] }));
    else if (one.chapter && part) part.children.push(one);
    else {
      part = null;
      entries.push(one);
    }
  }
  const list = (items) => `<ol>\n${items.map((e) => `<li><a href="${e.href}">${escape(e.label)}</a>${e.children?.length ? `\n${list(e.children)}` : ''}</li>`).join('\n')}\n</ol>`;
  const links = entries.length ? entries : [{ label: title, href: `s${String(book.sections.findIndex((s) => s.kind !== 'contents') + 1).padStart(3, '0')}.xhtml` }];
  if (!navPlaced) spine.push('<itemref idref="nav" linear="no"/>');
  add('nav.xhtml', page(language, contentsTitle, `<nav epub:type="toc" id="toc">\n<h2>${escape(contentsTitle)}</h2>\n${list(links)}\n</nav>`), xhtml, { id: 'nav', properties: 'nav' });

  const id = identifier(book);
  let order = 0;
  add('toc.ncx', `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
<head><meta name="dtb:uid" content="${id}"/></head>
<docTitle><text>${escape(title)}</text></docTitle>
<navMap>
${(toc.length ? toc : links).map((e) => `<navPoint id="n${(order += 1)}" playOrder="${order}"><navLabel><text>${escape(e.label)}</text></navLabel><content src="${e.href}"/></navPoint>`).join('\n')}
</navMap>
</ncx>
`, 'application/x-dtbncx+xml', { id: 'ncx' });

  const fullTitle = details.subtitle ? `${title}: ${details.subtitle}` : title;
  files['OEBPS/content.opf'] = strToU8(`<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="${escape(language)}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="book-id">${id}</dc:identifier>
<dc:title>${escape(fullTitle)}</dc:title>
<dc:language>${escape(language)}</dc:language>
${details.author ? `<dc:creator>${escape(details.author)}</dc:creator>\n` : ''}<meta property="dcterms:modified">${now.toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
${cover?.data ? '<meta name="cover" content="cover-image"/>\n' : ''}</metadata>
<manifest>
${manifest.join('\n')}
</manifest>
<spine toc="ncx">
${spine.join('\n')}
</spine>
</package>
`);

  const container = `<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>
`;
  // The mimetype comes first and is not compressed: it is how a reader knows the file is an EPUB.
  return Buffer.from(zipSync({
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8(container),
    ...files,
  }, { mtime: now }));
}

module.exports = { CSS, blocks, buildEpub, escape };
