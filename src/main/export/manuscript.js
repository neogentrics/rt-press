'use strict';
// The book's words as other programs take them: a Word manuscript, Markdown, one web page, plain text, and a script for
// whoever narrates the audiobook. None carries the print design: each says only what a piece of text is.
const { zipSync, strToU8 } = require('fflate');
const { toText } = require('../../shared/page-text');
const { blocks, escape, CSS } = require('../epub/write');

const FORMATS = {
  docx: { extension: 'docx', suffix: '' },
  md: { extension: 'md', suffix: '' },
  html: { extension: 'html', suffix: '' },
  txt: { extension: 'txt', suffix: '' },
  // A folder of files, not one file: a narrator records a chapter at a time.
  narration: { folder: true, suffix: ' - narration' },
};

// What a narrator reads before the first chapter and after the last, in the book's language. {t} title, {a} author.
const CREDITS = {
  en: { open: '{t}. Written by {a}. Narrated by [narrator].', close: 'The end. You have been listening to {t}, written by {a}, narrated by [narrator].', scene: '[pause]', opening: 'Opening credits', closing: 'Closing credits', front: 'Front', back: 'Back', list: 'Chapter list', words: 'words' },
  es: { open: '{t}. Escrito por {a}. Narrado por [narrator].', close: 'Fin. Han escuchado {t}, escrito por {a}, narrado por [narrator].', scene: '[pausa]', opening: 'Créditos iniciales', closing: 'Créditos finales', front: 'Inicio', back: 'Final', list: 'Lista de capítulos', words: 'palabras' },
  fr: { open: '{t}. Écrit par {a}. Lu par [narrator].', close: 'Fin. Vous venez d’écouter {t}, écrit par {a}, lu par [narrator].', scene: '[pause]', opening: 'Générique de début', closing: 'Générique de fin', front: 'Début', back: 'Fin', list: 'Liste des chapitres', words: 'mots' },
  de: { open: '{t}. Von {a}. Gelesen von [narrator].', close: 'Ende. Sie hörten {t} von {a}, gelesen von [narrator].', scene: '[Pause]', opening: 'Vorspann', closing: 'Abspann', front: 'Vorne', back: 'Hinten', list: 'Kapitelliste', words: 'Wörter' },
};
// The pages nobody reads aloud.
const UNSPOKEN = new Set(['title-page', 'copyright', 'contents', 'also-by', 'stay-connected', 'preview']);

// Where a title page or a copyright page keeps its lines to a side by the look it gives them, the look's side.
const SIDE_OF_ROLE = { Centred: 'center', Closing: 'center', Epigraph: 'center', EpigraphSource: 'right', Title: 'center', Subtitle: 'center', TitleMark: 'center', Series: 'center', SeriesLine: 'center', Author: 'center', Editor: 'center' };

const sideOf = (node) => node.attrs?.textAlign ?? SIDE_OF_ROLE[node.attrs?.role] ?? null;
// TitleRule and TitleFoot only place what follows them: they hold no words.
const wordless = (block) => block.type === 'paragraph' && ['TitleRule', 'TitleFoot'].includes(block.attrs?.role);
const contentsOf = (section) => (section.document?.content ?? []).filter((b) => !wordless(b));
const kindOf = (section) => (section.type === 'matter' ? section.kind : section.type);
// The contents page is a list the other program makes for itself.
const sectionsOf = (book) => book.sections.filter((s) => s.kind !== 'contents');

const plainBlock = (block) => (block.content ?? []).map((n) => (n.type === 'hardBreak' ? '\n' : n.text)).join('');

function markdown({ book }) {
  const bare = (block) => {
    if (block.type === 'document') return { ...block, content: block.content.map(bare) };
    if (block.type !== 'paragraph') return block;
    const side = sideOf(block);
    return { type: 'paragraph', ...(side ? { attrs: { textAlign: side } } : {}), content: block.content };
  };
  const out = [];
  for (const section of sectionsOf(book)) {
    if (section.type === 'art') continue;
    const level = section.type === 'part' ? '#' : '##';
    if (section.title) out.push(`${level} ${section.title}`);
    if (section.subtitle) out.push(`*${section.subtitle}*`);
    let run = [];
    const flush = () => {
      if (run.length) out.push(toText({ type: 'doc', content: run }));
      run = [];
    };
    for (const block of contentsOf(section)) {
      // A heading inside a chapter stands a level below the chapter's own.
      if (block.attrs?.role === 'Subheading') {
        flush();
        out.push(`### ${toText({ type: 'doc', content: [{ type: 'paragraph', content: block.content }] })}`);
      } else run.push(bare(block));
    }
    flush();
  }
  return `${out.join('\n\n')}\n`;
}

// Each page's words as plain text, headings first. With `spoken`, the pages nobody reads aloud are left out.
function plain({ book, sceneBreak }, spoken = null) {
  const out = [];
  for (const section of sectionsOf(book)) {
    if (section.type === 'art' || (spoken && UNSPOKEN.has(kindOf(section)))) continue;
    const lines = [section.title, section.subtitle].filter(Boolean);
    for (const block of contentsOf(section)) {
      if (block.type === 'horizontalRule') lines.push(spoken ? spoken.scene : sceneBreak);
      else if (block.type === 'document') lines.push(block.content.map(plainBlock).join('\n'));
      else lines.push(plainBlock(block));
    }
    if (lines.length) out.push({ section, text: lines.join('\n\n') });
  }
  return out;
}

const fileName = (text) => String(text).replace(/[\u0000-\u001f\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).replace(/[. ]+$/, '');

// The narrator's files, in the order they are recorded: opening credits, a file a page, closing credits, and a list of them
// with how many words each holds. Pages before and after the story are marked so.
function narrationFiles({ book, details = {}, sceneBreak = '* * *' }) {
  const words = CREDITS[String(book.language ?? 'en').slice(0, 2)] ?? CREDITS.en;
  const title = details.title || book.title || 'Untitled';
  const say = (line) => line.replace('{t}', title).replace('{a}', details.author || '[author]');
  const pages = plain({ book, sceneBreak }, words).map(({ section, text }) => {
    const mark = section.type === 'matter' ? (section.placement === 'back' ? `${words.back} - ` : `${words.front} - `) : '';
    return { name: `${mark}${section.title || section.kind || words.list}`, text };
  });
  const parts = [{ name: words.opening, text: say(words.open) }, ...pages, { name: words.closing, text: say(words.close) }];
  const width = Math.max(2, String(parts.length).length);
  const files = parts.map((part, i) => ({ name: `${String(i).padStart(width, '0')} ${fileName(part.name)}.txt`, text: `${part.text}\n` }));
  const counted = files.map((file) => `${file.name.replace(/\.txt$/, '')}: ${(file.text.match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu) ?? []).length} ${words.words}`);
  return [...files, { name: `${words.list}.txt`, text: `${counted.join('\n')}\n` }];
}

function html({ book, details, images, sceneBreak }) {
  const title = details.title || book.title || 'Untitled';
  const body = sectionsOf(book).map((section) => {
    if (section.type === 'art') {
      const picture = images[section.id];
      return picture?.data ? `<section class="art"><img src="data:${escape(picture.type)};base64,${picture.data}" alt="${escape(section.title)}"></section>` : '';
    }
    const level = section.type === 'part' ? 1 : 2;
    const head = [section.title ? `<h${level}>${escape(section.title)}</h${level}>` : '', section.subtitle ? `<p class="subtitle">${escape(section.subtitle)}</p>` : ''];
    return `<section class="${section.type === 'part' ? 'part' : escape(kindOf(section))}">\n${[...head, blocks(section.document, sceneBreak)].filter(Boolean).join('\n')}\n</section>`;
  }).filter(Boolean).join('\n');
  return `<!doctype html>
<html lang="${escape(book.language || 'en')}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>
${CSS}
body { max-width: 36em; margin: 0 auto; padding: 2em 1em; line-height: 1.6; font-family: Georgia, serif; }
section { margin-bottom: 4em; }
img { max-width: 100%; }
</style>
</head>
<body>
${body}
</body>
</html>
`;
}

// ---- Word ----

const xml = (text) => escape(text);
const JC = { left: 'left', center: 'center', right: 'right', justify: 'both' };

function run(node) {
  if (node.type === 'hardBreak') return '<w:r><w:br/></w:r>';
  const marks = new Set((node.marks ?? []).map((m) => m.type));
  const look = `${marks.has('bold') ? '<w:b/>' : ''}${marks.has('italic') ? '<w:i/>' : ''}`;
  return `<w:r>${look ? `<w:rPr>${look}</w:rPr>` : ''}<w:t xml:space="preserve">${xml(node.text)}</w:t></w:r>`;
}

function line(content, { style = null, side = null, newPage = false } = {}) {
  const look = `${style ? `<w:pStyle w:val="${style}"/>` : ''}${newPage ? '<w:pageBreakBefore/>' : ''}${side ? `<w:jc w:val="${JC[side]}"/>` : ''}`;
  return `<w:p>${look ? `<w:pPr>${look}</w:pPr>` : ''}${(content ?? []).map(run).join('')}</w:p>`;
}

const words = (text) => [{ type: 'text', text }];

const style = (id, name, paragraph = '', look = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/>${id === 'Normal' ? '' : '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/>'}<w:qFormat/><w:pPr>${paragraph}</w:pPr><w:rPr>${look}</w:rPr></w:style>`;
const centred = (before, after) => `<w:spacing w:before="${before}" w:after="${after}"/><w:ind w:firstLine="0"/><w:jc w:val="center"/>`;

// A manuscript as editors ask for one: 12 point, double spaced, first lines indented, each chapter on a new page.
const STYLES = [
  style('Normal', 'Normal', '<w:spacing w:line="480" w:lineRule="auto"/><w:ind w:firstLine="720"/>', '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/>'),
  style('Title', 'Title', centred(2880, 240), '<w:sz w:val="48"/>'),
  style('Heading1', 'heading 1', `<w:keepNext/>${centred(1440, 480)}<w:outlineLvl w:val="0"/>`, '<w:sz w:val="36"/>'),
  style('Heading2', 'heading 2', `<w:keepNext/>${centred(1440, 480)}<w:outlineLvl w:val="1"/>`, '<w:sz w:val="28"/>'),
  style('Heading3', 'heading 3', '<w:keepNext/><w:ind w:firstLine="0"/><w:outlineLvl w:val="2"/>', '<w:b/>'),
  style('Subtitle', 'Subtitle', centred(0, 240), '<w:i/>'),
  style('Quote', 'Quote', '<w:ind w:left="720" w:right="720" w:firstLine="0"/>'),
  style('SceneBreak', 'Scene Break', centred(0, 0)),
].join('');

function docx({ book, details, sceneBreak }) {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const out = [];
  const paragraph = (block, quote) => {
    const side = sideOf(block);
    const role = block.attrs?.role;
    const look = quote ? 'Quote' : role === 'Title' ? 'Title' : role === 'Subheading' ? 'Heading3' : null;
    return line(block.content, { style: look, side });
  };
  for (const section of sectionsOf(book)) {
    if (section.type === 'art') continue;
    let newPage = out.length > 0;
    if (section.title) {
      out.push(line(words(section.title), { style: section.type === 'part' ? 'Heading1' : 'Heading2', newPage }));
      newPage = false;
    }
    if (section.subtitle) out.push(line(words(section.subtitle), { style: 'Subtitle' }));
    // A page without a heading (a title page) still starts a page of its own.
    if (newPage) out.push(line([], { newPage }));
    for (const block of contentsOf(section)) {
      if (block.type === 'horizontalRule') out.push(line(words(sceneBreak), { style: 'SceneBreak' }));
      else if (block.type === 'document') out.push(...block.content.map((p) => paragraph(p, true)));
      else out.push(paragraph(block, false));
    }
  }
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const files = {
    '[Content_Types].xml': `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    '_rels/.rels': `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    'docProps/core.xml': `${head}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(details.title || book.title || '')}</dc:title><dc:creator>${xml(details.author || '')}</dc:creator></cp:coreProperties>`,
    'word/_rels/document.xml.rels': `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'word/styles.xml': `${head}<w:styles ${W}>${STYLES}</w:styles>`,
    // US Letter with inch margins.
    'word/document.xml': `${head}<w:document ${W}><w:body>${out.join('')}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  };
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)]))));
}

/**
 * @param format  one of FORMATS
 * @param book    the book as it is set (pipeline.withFrontMatter)
 * @returns { bytes, left } where `left` counts the picture pages the format leaves out
 */
function writeManuscript(format, { book, details = {}, images = {}, sceneBreak = '* * *' }) {
  const options = { book, details, images, sceneBreak };
  const make = {
    docx: () => docx(options),
    md: () => Buffer.from(markdown(options)),
    html: () => Buffer.from(html(options)),
    txt: () => Buffer.from(`${plain(options).map((page) => page.text).join('\n\n\n')}\n`),
  }[format];
  if (!make) throw new Error('Press does not write that kind of file.');
  return { bytes: make(), left: format === 'html' ? 0 : book.sections.filter((s) => s.type === 'art').length };
}

module.exports = { FORMATS, narrationFiles, writeManuscript };
