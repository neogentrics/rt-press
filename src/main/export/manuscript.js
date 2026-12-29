'use strict';
// The book's words as other programs take them: a Word manuscript, Markdown, one web page, plain text, and a script for
// whoever narrates the audiobook. None carries the print design: each says only what a piece of text is.
const { flowed } = require('../../shared/book-model');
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
const sectionsOf = (book) => book.sections.filter((s) => s.kind !== 'contents').map(flowed);

const plainBlock = (block) => (block.content ?? []).map((n) => (n.type === 'hardBreak' ? '\n' : n.text)).join('');
const PICTURE_WORD = { en: 'Picture', es: 'Imagen', fr: 'Image', de: 'Bild' };
const pictureWord = (book) => PICTURE_WORD[String(book.language ?? 'en').slice(0, 2)] ?? PICTURE_WORD.en;
const cellText = (cell) => cell.content.map(plainBlock).join(' ').replace(/\n/g, ' ');
const rowsOf = (block) => block.content.map((row) => row.content.map(cellText));
// Markdown has no cells that span, and takes its first row as the headings.
function pipeTable(block) {
  const rows = rowsOf(block).map((row) => row.map((text) => text.replace(/[\\|]/g, '\\$&')));
  const columns = Math.max(...rows.map((row) => row.length));
  const line = (row) => `| ${Array.from({ length: columns }, (_, i) => row[i] ?? '').join(' | ')} |`;
  return [line(rows[0]), line(Array(columns).fill('---')), ...rows.slice(1).map(line)].join('\n');
}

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
      if (block.type === 'table' || block.type === 'picture') {
        flush();
        out.push(block.type === 'table' ? pipeTable(block) : `*[${pictureWord(book)}${block.attrs.alt ? `: ${block.attrs.alt}` : ''}]*`);
      // A heading inside a chapter stands a level below the chapter's own.
      } else if (block.attrs?.role === 'Subheading') {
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
      else if (block.type === 'table') lines.push(rowsOf(block).map((row) => row.join(spoken ? ', ' : ' | ')).join('\n'));
      // A narrator reads what a picture is described as, and passes over one that has no description.
      else if (block.type === 'picture') {
        if (block.attrs.alt || !spoken) lines.push(`[${pictureWord(book)}${block.attrs.alt ? `: ${block.attrs.alt}` : ''}]`);
      }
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
    return { name: `${mark}${section.title || section.label || section.kind || words.list}`, text };
  });
  const parts = [{ name: words.opening, text: say(words.open) }, ...pages, { name: words.closing, text: say(words.close) }];
  const width = Math.max(2, String(parts.length).length);
  const files = parts.map((part, i) => ({ name: `${String(i).padStart(width, '0')} ${fileName(part.name)}.txt`, text: `${part.text}\n` }));
  const counted = files.map((file) => `${file.name.replace(/\.txt$/, '')}: ${(file.text.match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu) ?? []).length} ${words.words}`);
  return [...files, { name: `${words.list}.txt`, text: `${counted.join('\n')}\n` }];
}

function html({ book, details, images, sceneBreak }) {
  const source = (block) => {
    const picture = images[`pic-${block.attrs.file}`];
    return picture?.data ? `data:${escape(picture.type)};base64,${picture.data}` : null;
  };
  const title = details.title || book.title || 'Untitled';
  const body = sectionsOf(book).map((section) => {
    if (section.type === 'art') {
      const picture = images[section.id];
      return picture?.data ? `<section class="art"><img src="data:${escape(picture.type)};base64,${picture.data}" alt="${escape(section.title)}"></section>` : '';
    }
    const level = section.type === 'part' ? 1 : 2;
    const head = [section.title ? `<h${level}>${escape(section.title)}</h${level}>` : '', section.subtitle ? `<p class="subtitle">${escape(section.subtitle)}</p>` : ''];
    return `<section class="${section.type === 'part' ? 'part' : escape(kindOf(section))}">\n${[...head, blocks(section.document, sceneBreak, source)].filter(Boolean).join('\n')}\n</section>`;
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

// A picture in the Word file, at 300 pixels to the inch and no wider than the page's text (6.5 in). 914400 to the inch.
function drawing(number, { width, height, alt = '' }) {
  const across = Math.min(6.5, width / 300);
  const [cx, cy] = [Math.round(across * 914400), Math.round(((across * height) / width) * 914400)];
  return `<w:p><w:pPr><w:ind w:firstLine="0"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${number}" name="Picture ${number}" descr="${xml(alt)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${number}" name="Picture ${number}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdP${number}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

// A table in the Word file. A cell merged downwards is said on each row it covers.
function wordTable(block, paragraph) {
  const edge = (name) => `<w:${name} w:val="single" w:sz="4" w:color="000000"/>`;
  const merged = new Map(); // column -> { rows left, colspan }
  let columns = 1;
  const rows = block.content.map((row) => {
    const cells = [...row.content];
    const out = [];
    let x = 0;
    while (cells.length || merged.has(x)) {
      const above = merged.get(x);
      const cell = above ? null : cells.shift();
      const colspan = above ? above.colspan : cell.attrs?.colspan ?? 1;
      const rowspan = above ? 1 : cell.attrs?.rowspan ?? 1;
      const look = `${colspan > 1 ? `<w:gridSpan w:val="${colspan}"/>` : ''}${rowspan > 1 ? '<w:vMerge w:val="restart"/>' : above ? '<w:vMerge/>' : ''}`;
      const inside = cell?.content.length ? cell.content.map((p) => paragraph(cell.type === 'tableHeader' ? { ...p, content: p.content.map((n) => (n.type === 'text' ? { ...n, marks: [...(n.marks ?? []), { type: 'bold' }] } : n)) } : p, false, true)).join('') : '<w:p/>';
      out.push(`<w:tc><w:tcPr>${look}</w:tcPr>${inside}</w:tc>`);
      if (above) {
        above.left -= 1;
        if (!above.left) merged.delete(x);
      } else if (rowspan > 1) merged.set(x, { left: rowspan - 1, colspan });
      x += colspan;
    }
    columns = Math.max(columns, x);
    return `<w:tr>${out.join('')}</w:tr>`;
  });
  return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(edge).join('')}</w:tblBorders></w:tblPr><w:tblGrid>${'<w:gridCol/>'.repeat(columns)}</w:tblGrid>${rows.join('')}</w:tbl>`;
}

function docx({ book, details, images, sceneBreak }) {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const out = [];
  const pictures = [];
  const paragraph = (block, quote, cell = false) => {
    const side = sideOf(block);
    const role = block.attrs?.role;
    const look = quote ? 'Quote' : role === 'Title' ? 'Title' : role === 'Subheading' ? 'Heading3' : null;
    const made = line(block.content, { style: look, side });
    // Cells are single spaced and not indented.
    return cell ? made.replace(/^<w:p>(<w:pPr>)?/, (all, has) => `<w:p><w:pPr><w:spacing w:line="240" w:lineRule="auto"/><w:ind w:firstLine="0"/>${has ? '' : '</w:pPr>'}`) : made;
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
      else if (block.type === 'table') out.push(wordTable(block, paragraph), line([]));
      else if (block.type === 'picture') {
        const picture = images[`pic-${block.attrs.file}`];
        if (!picture?.data) continue;
        pictures.push(picture);
        out.push(drawing(pictures.length, block.attrs));
      }
      else out.push(paragraph(block, false));
    }
  }
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const files = {
    '[Content_Types].xml': `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    '_rels/.rels': `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    'docProps/core.xml': `${head}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(details.title || book.title || '')}</dc:title><dc:creator>${xml(details.author || '')}</dc:creator></cp:coreProperties>`,
    'word/_rels/document.xml.rels': `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${pictures.map((picture, i) => `<Relationship Id="rIdP${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${i + 1}.${picture.type === 'image/png' ? 'png' : 'jpg'}"/>`).join('')}</Relationships>`,
    'word/styles.xml': `${head}<w:styles ${W}>${STYLES}</w:styles>`,
    // US Letter with inch margins.
    'word/document.xml': `${head}<w:document ${W} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${out.join('')}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  };
  const media = pictures.map((picture, i) => [`word/media/${i + 1}.${picture.type === 'image/png' ? 'png' : 'jpg'}`, new Uint8Array(Buffer.from(picture.data, 'base64'))]);
  return Buffer.from(zipSync(Object.fromEntries([...Object.entries(files).map(([name, text]) => [name, strToU8(text)]), ...media])));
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
