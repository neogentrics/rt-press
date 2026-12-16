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

test('a name in the file’s properties is offered, never used', () => {
  const s = session();
  const state = s.openFile(word('props.docx', [h(1, 'One'), p('Words.')], 'Private Person'));
  assert.equal(state.details.author, '');
  assert.equal(state.report.fileAuthor, 'Private Person');
  assert.doesNotMatch(JSON.stringify(s.book), /Private Person/);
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
