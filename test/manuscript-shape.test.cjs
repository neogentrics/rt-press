'use strict';
// Found by testing with a real manuscript: Acts over chapters, a label style above each chapter's title, front and back matter
// in a lower heading, a name in the file's properties, and a second book replacing the first unasked. All made up here.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { strToU8 } = require('fflate');
const { openBookFile } = require('../src/main/import/open');
const { houseChecks } = require('../src/main/press/pipeline');
const { Session } = require('../src/main/press/session');
const { openStore } = require('../src/main/press/store');
const { fromText, toText } = require('../src/shared/page-text');
const { docxBytes } = require('./helpers/docx.cjs');
const { grey } = require('./helpers/png.cjs');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rtpress-shape-'));
const opened = [];
test.after(() => {
  for (const session of opened) {
    try {
      session.close();
    } catch {
      // Closed already.
    }
  }
  fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5 });
});
let n = 0;
function session() {
  const dir = path.join(scratch, `s-${(n += 1)}`);
  const made = new Session({ store: openStore(path.join(dir, 'project')), workDir: path.join(dir, 'work'), fontFolder: scratch });
  opened.push(made);
  return made;
}

const style = (id, name) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/></w:style>`;
const styles = `<?xml version="1.0"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${style('Heading1', 'heading 1')}${style('Heading2', 'heading 2')}${style('Heading3', 'heading 3')}${style('ChapterLabel', 'ChapterLabel')}</w:styles>`;
const core = (creator) => `<?xml version="1.0"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>${creator}</dc:creator></cp:coreProperties>`;
const h = (level, text) => ({ style: `Heading${level}`, text });
const label = (text) => ({ style: 'ChapterLabel', text });
const p = (text) => ({ text });
function word(name, paragraphs, creator = null) {
  const file = path.join(scratch, name);
  fs.writeFileSync(file, docxBytes(paragraphs, { 'word/styles.xml': strToU8(styles), ...(creator ? { 'docProps/core.xml': strToU8(core(creator)) } : {}) }));
  return file;
}
const manuscript = () => [
  h(3, 'Copyright'), p('All rights made up.'),
  h(3, 'Dedication'), p('For nobody at all.'),
  h(3, 'Acknowledgements'), p('Thanks to the kettle.'),
  h(3, 'Contents'), p('A typed list.'),
  h(3, 'A Note to the Reader'), p('This is invented.'),
  h(3, 'Prologue'), p('Before it all, a gate creaked.'),
  h(1, 'Act One'),
  label('Chapter One'), h(2, 'The Gate'), p('The gate was open.'),
  label('Chapter Two'), h(2, 'The Field'), p('The field was wide.'), h(3, 'Later that day'), p('It grew dark.'),
  h(1, 'Act Two'),
  label('Chapter Three'), h(2, 'The River'), p('The river was high.'),
  h(1, 'Act Three'),
  label('Chapter Four'), h(2, 'The House'), p('The house was quiet.'),
  h(3, 'Epilogue'), p('After it all, the gate was shut.'),
  h(3, 'Appendix A'), p('A table of kettles.'),
  h(3, 'About the Author'), p('Somebody invented.'),
];
const outline = (book) => book.sections.map((s) => `${s.type === 'matter' ? s.kind : s.type}: ${s.title}`);

test('Acts are Parts, the second heading is the chapter, and front and back matter in a third heading are pages of their own', () => {
  const read = openBookFile(word('acts.docx', manuscript()));
  assert.deepEqual(outline(read.book), [
    'copyright: ', 'dedication: ', 'acknowledgements: Acknowledgements', 'note: A Note to the Reader', 'prologue: Prologue',
    'part: Act One', 'chapter: The Gate', 'chapter: The Field', 'part: Act Two', 'chapter: The River', 'part: Act Three', 'chapter: The House',
    'epilogue: Epilogue', 'appendix: Appendix A', 'other: About the Author',
  ]);
  const text = (id) => JSON.stringify(read.book.sections.find((s) => s.title === id).document);
  assert.doesNotMatch(JSON.stringify(read.book), /Chapter One|Chapter Two|Chapter Three|Chapter Four/, 'the typed labels are not printed: RT Press makes its own');
  assert.match(text('The Field'), /"role":"Subheading".*Later that day/, 'a heading inside a chapter stays inside it');
  assert.doesNotMatch(text('The House'), /kettles|shut/);
});

test('the same with no label style: a line that reads “Chapter One” over a heading is a label', () => {
  const paragraphs = manuscript().map((x) => (x.style === 'ChapterLabel' ? p(x.text) : x));
  const read = openBookFile(word('plain-labels.docx', paragraphs));
  assert.equal(read.book.sections.filter((s) => s.type === 'part').length, 3);
  assert.doesNotMatch(JSON.stringify(read.book), /Chapter One/);
});

test('a prologue or epilogue with a name of its own is still one', () => {
  const read = openBookFile(word('named.docx', [h(1, 'Prologue: The Kettle'), p('Steam.'), h(1, 'One'), p('Words.'), h(1, 'Epilogue — Cold Tea'), p('Gone.')]));
  assert.deepEqual(outline(read.book), ['prologue: Prologue: The Kettle', 'chapter: One', 'epilogue: Epilogue — Cold Tea']);
});

test('where two heading levels could be the chapters, the reading says so, and can be told', () => {
  const paragraphs = [h(1, 'Morning'), p('Words of morning.'), h(2, 'Tea'), p('a'), h(2, 'Toast'), p('b'), h(1, 'Evening'), p('Words of evening.'), h(2, 'Soup'), p('c')];
  const file = word('unsure.docx', paragraphs);
  const read = openBookFile(file);
  assert.deepEqual(read.levels, [{ level: 1, count: 2, first: 'Morning' }, { level: 2, count: 3, first: 'Tea' }]);
  assert.deepEqual(outline(openBookFile(file, { chapterLevel: 2 }).book).filter((l) => /part|chapter/.test(l)), ['part: Morning', 'chapter: Tea', 'chapter: Toast', 'part: Evening', 'chapter: Soup']);
  assert.equal(openBookFile(file, { chapterLevel: 1 }).book.sections.filter((s) => s.type === 'chapter').length, 2);
  assert.equal(openBookFile(word('sure.docx', manuscript())).levels, null, 'Acts over chapters is not a question');
  const s = session();
  assert.deepEqual(s.openFile(file), { confirm: 'headings', levels: read.levels });
  assert.equal(s.hasBook, false, 'asking takes nothing in');
  assert.equal(s.openFile(file, { chapterLevel: 2 }).chapters.length, 3);
});

test('a name in the file’s properties is not used, offered or kept', () => {
  const s = session();
  const state = s.openFile(word('props.docx', [h(1, 'One'), p('Words.')], 'Private Person'));
  assert.equal(state.details.author, '');
  assert.doesNotMatch(JSON.stringify([state, s.book]), /Private Person/);
  assert.equal(s.setDetails({ ...state.details, author: 'A Pen Name' }).details.author, 'A Pen Name');
});

const book = (name, words) => {
  const file = path.join(scratch, name);
  fs.writeFileSync(file, `# One\n\n${Array.from({ length: 8 }, (_, i) => `The ${words} reached paragraph ${i} of the invented story and waited there.`).join('\n\n')}\n`);
  return file;
};

test('another book never replaces the open one unasked: not one with a picture page, a cover choice, or nothing added at all', () => {
  const cases = {
    'nothing added': () => {},
    'a picture page': (s) => {
      const file = path.join(scratch, 'picture.png');
      fs.writeFileSync(file, grey(600, 900));
      assert.equal(s.addArtPage(file).error, undefined);
    },
    'a cover choice': (s) => s.setCover({ blurb: 'A blurb typed here.' }),
  };
  for (const [what, did] of Object.entries(cases)) {
    const s = session();
    s.openFile(book('first.md', 'ferryman'));
    did(s);
    const other = book('second.md', 'lighthouse keeper');
    assert.deepEqual(s.openFile(other), { confirm: 'another' }, what);
    assert.match(JSON.stringify(s.book), /ferryman/, what);
    assert.match(JSON.stringify(s.openFile(other, { confirmed: true })), /"refreshed":false/, what);
  }
});

test('a heading inside a page is edited as ## and comes back as it was', () => {
  const document = { type: 'doc', content: [
    { type: 'paragraph', attrs: { role: 'Subheading' }, content: [{ type: 'text', text: 'Later that day' }] },
    { type: 'paragraph', content: [{ type: 'text', text: '## is how this line really begins' }] },
  ] };
  const text = toText(document);
  assert.match(text, /^## Later that day\n/);
  assert.doesNotMatch(text, /\{\.Subheading\}/);
  assert.deepEqual(fromText(text), document);
  assert.deepEqual(fromText('{.Subheading} Later that day').content[0], document.content[0], 'the older way of writing it is still read');
});

test('the checks say when a page looks like several pages run together', () => {
  const para = (text, role) => ({ type: 'paragraph', ...(role ? { attrs: { role } } : {}), content: [{ type: 'text', text }] });
  const section = (kind, content, extra = {}) => ({ type: 'matter', kind, placement: 'front', id: kind, title: '', document: { type: 'doc', content }, ...extra });
  const checked = (sections) => houseChecks({ book: { sections }, units: sections.map((s, i) => ({ id: s.id, page: i + 1 })), splitWords: [] }).find((c) => c.id === 'pages-apart');
  assert.equal(checked([section('copyright', [para('All rights made up.')])]).advice, undefined);
  assert.equal(checked([section('copyright', [para('All rights made up.'), para('Dedication', 'Subheading'), para('For nobody.')])]).advice, true);
  assert.equal(checked([section('dedication', [para('word '.repeat(400))])]).advice, true);
  assert.equal(checked([{ type: 'chapter', id: 'c', title: 'The House', document: { type: 'doc', content: [para('Quiet.'), para('Appendix A', 'Subheading')] } }]).advice, true);
  assert.equal(checked([{ type: 'chapter', id: 'c', title: 'The House', document: { type: 'doc', content: [para('Quiet.'), para('Later that day', 'Subheading')] } }]).advice, undefined);
});

test('the same book again drops a name an older version took from the file, and keeps one typed here', () => {
  const file = word('older.docx', [h(1, 'One'), p('The same invented words, brought in twice over.')], 'Private Person');
  const s = session();
  s.openFile(file);
  // As 1.2.0 left it: the name in the box, and nothing to say who put it there.
  s.details.author = 'Private Person';
  let again = s.openFile(file);
  assert.equal(again.details.author, '');
  assert.match(again.report.warnings.join('\n'), /name was taken off/);
  s.prefs = () => ({ newBooks: { author: 'A. Pen Name' } });
  s.details.author = 'Private Person';
  assert.equal(s.openFile(file).details.author, 'A. Pen Name', 'and takes the one in Preferences');
  s.setDetails({ ...s.details, author: 'Private Person' });
  again = s.openFile(file);
  assert.equal(again.details.author, 'Private Person', 'typed here, it is theirs to use');
});

test('a Prologue or an Epilogue in the label style, over a heading of its own, is that page', () => {
  const read = openBookFile(word('labelled-ends.docx', [
    label('Prologue'), h(3, 'Before the Kettle'), p('Before it all, a gate creaked.'),
    h(1, 'Act One'),
    label('Chapter One'), h(2, 'The Gate'), p('The gate was open.'),
    label('Chapter Two'), h(2, 'The Field'), p('The field was wide.'),
    h(1, 'Act Two'),
    label('Chapter Three'), h(2, 'The River'), p('The river was high.'),
    label('Epilogue'), h(3, 'Cold Tea'), p('After it all, the gate was shut.'),
  ]));
  assert.deepEqual(outline(read.book), ['prologue: Prologue', 'part: Act One', 'chapter: The Gate', 'chapter: The Field', 'part: Act Two', 'chapter: The River', 'epilogue: Epilogue']);
  const [first, last] = [read.book.sections[0], read.book.sections.at(-1)];
  assert.deepEqual([first.subtitle, first.placement, last.subtitle, last.placement], ['Before the Kettle', 'front', 'Cold Tea', 'back']);
  assert.match(JSON.stringify(last.document), /the gate was shut/);
  assert.doesNotMatch(JSON.stringify(read.book.sections.at(-2)), /shut|Cold Tea/);
  const bare = openBookFile(word('labelled-bare.docx', [h(1, 'One'), p('Words.'), h(1, 'Two'), p('More.'), label('Epilogue'), p('Gone.')]));
  assert.deepEqual(outline(bare.book), ['chapter: One', 'chapter: Two', 'epilogue: Epilogue']);
});

const epigraphStyles = strToU8(styles.replace('</w:styles>', `${style('Epigraph', 'Epigraph')}${style('EpigraphSource', 'Epigraph Source')}</w:styles>`));
function withEpigraphs(name) {
  const file = path.join(scratch, name);
  const q = (text) => ({ style: 'Epigraph', text });
  fs.writeFileSync(file, docxBytes([
    h(1, 'Part One'), p('The long way round'), q('No kettle boils twice.'), { style: 'EpigraphSource', text: 'An invented proverb' },
    h(2, 'The Gate'), q('Gates are for leaning on.'), p('The gate was open.'),
    h(2, 'The Field'), p('The field was wide.'),
    h(1, 'Part Two'),
    h(2, 'The River'), p('The river was high.'),
  ], { 'word/styles.xml': epigraphStyles }));
  return file;
}
const roles = (section) => section.document.content.map((b) => b.attrs?.role ?? 'body');

test('a part’s page keeps its caption and its epigraph', () => {
  const read = openBookFile(withEpigraphs('part-words.docx'));
  assert.deepEqual(outline(read.book), ['part: Part One', 'chapter: The Gate', 'chapter: The Field', 'part: Part Two', 'chapter: The River']);
  assert.deepEqual(roles(read.book.sections[0]), ['body', 'Epigraph', 'EpigraphSource']);
  assert.match(JSON.stringify(read.book.sections[0]), /The long way round.*No kettle boils twice.*An invented proverb/);
  assert.equal(read.book.sections[3].document, undefined, 'a part with only a title has no words');
  assert.doesNotMatch(read.warnings.join('\n'), /left out/);
  const { generateTypst } = require('../src/main/typeset/typst-source');
  const { themeFromSettings, withDefaultSettings } = require('../src/main/press/settings');
  const { source } = generateTypst({ book: read.book, theme: themeFromSettings(withDefaultSettings()) });
  const page = source.slice(source.indexOf('The long way round'), source.indexOf('Gates are for leaning on'));
  assert.match(page, /No kettle boils twice.*An invented proverb/s);
  const { buildEpub } = require('../src/main/epub/write');
  const { unzipSync, strFromU8 } = require('fflate');
  const files = unzipSync(new Uint8Array(buildEpub({ book: read.book, details: { title: 'Kettles', author: '' }, images: {}, sceneBreak: '*', now: new Date('2026-01-02') })));
  assert.match(strFromU8(files[Object.keys(files).find((n) => n.endsWith('s001.xhtml'))]), /The long way round[\s\S]*No kettle boils twice/);
});

test('a chapter’s epigraph is set as one, and the large first letter goes to the text after it', () => {
  const read = openBookFile(withEpigraphs('chapter-epigraph.docx'));
  const chapter = read.book.sections[1];
  assert.deepEqual(roles(chapter), ['Epigraph', 'body']);
  const { generateTypst } = require('../src/main/typeset/typst-source');
  const { themeFromSettings, withDefaultSettings } = require('../src/main/press/settings');
  const { source } = generateTypst({ book: { ...read.book, sections: [chapter] }, theme: themeFromSettings(withDefaultSettings({ drop_cap: true })) });
  const caps = [...source.matchAll(/#dropcap\("([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(caps, ['T'], 'one large letter, on “The gate was open.”');
  assert.match(source, /italic: true[^\n]*\)\[[^\n]*Gates/);
});

test('the Book tab is given the parts, the chapters under them, and the prologue and epilogue', () => {
  const s = session();
  const state = s.openFile(word('listed.docx', manuscript()));
  assert.deepEqual(state.contents.map((c) => `${c.type}: ${c.title}`), [
    'prologue: Prologue', 'part: Act One', 'chapter: The Gate', 'chapter: The Field', 'part: Act Two', 'chapter: The River', 'part: Act Three', 'chapter: The House', 'epilogue: Epilogue',
  ]);
  assert.equal(state.chapters.length, 4);
});

test('a new book that had a contents list of its own gets the contents page', () => {
  assert.equal(session().openFile(word('had-contents.docx', manuscript())).settings.contents, true);
  assert.equal(session().openFile(word('no-contents.docx', [h(1, 'One'), p('Words.')])).settings.contents, false);
});

test('a book from RT Story Tracker prints the name in the Author box, not the one in its file', () => {
  const { zipSync } = require('fflate');
  const { withFrontMatter } = require('../src/main/press/pipeline');
  const file = path.join(scratch, 'named.rtbook');
  const para = (text) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
  fs.writeFileSync(file, Buffer.from(zipSync({ 'book.json': strToU8(JSON.stringify({ id: 'named', title: 'Kettles', language: 'en', details: { author: 'Private Person', alsoBy: 'Another Kettle' }, sections: [{ type: 'chapter', id: 'c1', title: 'One', document: para('Words.') }] })) })));
  const read = openBookFile(file);
  assert.equal(read.details.author, '');
  assert.doesNotMatch(JSON.stringify(read.book), /Private Person/);
  const set = (author) => JSON.stringify(withFrontMatter(read.book, {}, { title: 'Kettles', author }));
  assert.match(set('A. Pen Name'), /Copyright © \d{4} A\. Pen Name.*Also By A\. Pen Name/s);
  assert.doesNotMatch(set(''), /Copyright|Also By [^"]/);
});
