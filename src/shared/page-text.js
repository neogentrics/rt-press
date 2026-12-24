'use strict';
// A page's words as plain text a person can edit, and back again. It is the part of Markdown a book needs:
//   a blank line ends a paragraph                    *italic*   **bold**   ***both***
//   - item, or 1. item   begins a paragraph of its own, so a list typed line by line stays line by line
//   spaces or a tab before a paragraph               kept as its indent (as no-break spaces)
//   * * *            on its own, a scene break       a line ending in \ keeps its line break
//   > text           an in-story document (a letter, a log, a sign); a line with only > starts its next paragraph
//   ## text          a heading inside the page
//   {.Name} text     a paragraph with a look of its own, such as a closing line
//   \*               a star (or any mark) that is only itself
//   <div align="center"> … </div>   the paragraphs between are centred (or right, or justify): the suite's saved form
// Writing a document out and reading it back gives the same document, so saving a page that wasn't changed changes nothing.
// (A space at the edge of italic or bold words is the one thing not kept inside them: there is nothing there to slant.)

const SCENE = /^\s*(?:\*\s*\*\s*\*|\*{3,}|-{3,}|_{3,})\s*$/u;
const ROLE = /^\{\.([^}\n]{1,60})\}[ \t]?/u;
const SUBHEADING = /^##[ \t]+/u;
const ESCAPABLE = /[\\`*_{}[\]()#+\-.!<>~|"']/u;
const BREAK = '\u0000';
const WRAP_OPEN = /^\s*<div\s+align=["']?(left|center|right|justify)["']?\s*>\s*$/iu;
const WRAP_CLOSE = /^\s*<\/div>\s*$/iu;
const ITEM = /^\s*(?:[-\u2013\u2022]|\*(?!\*)|\d{1,3}[.)])[ \t]+\S/u;
const NBSP = '\u00a0';

// What was typed before a paragraph's first word: two or more spaces, or a tab (four), is an indent. One stray space is not.
function indentOf(line) {
  const lead = /^[ \t\u00a0]*/u.exec(line)[0];
  const width = [...lead].reduce((n, c) => n + (c === '\t' ? 4 : 1), 0);
  return width >= 2 || lead.includes(NBSP) ? NBSP.repeat(width) : '';
}

// A list's lines each begin a paragraph.
function atItems(lines) {
  const out = [];
  for (const line of lines) {
    if (!out.length || ITEM.test(line)) out.push([line]);
    else out.at(-1).push(line);
  }
  return out;
}

// What stands between a wrapper's two lines is set that way. `make` turns a run of lines into blocks. Left is how a page is
// set anyway, so it is not kept on the paragraph.
function byAlignment(lines, make) {
  const out = [];
  let align = null;
  let run = [];
  const flush = () => {
    for (const block of make(run)) out.push(align && align !== 'left' ? alignedBlock(block, align) : block);
    run = [];
  };
  for (const line of lines) {
    const open = WRAP_OPEN.exec(line);
    if (open) {
      flush();
      align = open[1].toLowerCase();
    } else if (align && WRAP_CLOSE.test(line)) {
      flush();
      align = null;
    } else run.push(line);
  }
  flush();
  return out;
}

function alignedBlock(block, textAlign) {
  if (block.type === 'paragraph') return { ...block, attrs: { ...block.attrs, textAlign } };
  if (block.type === 'document') return { ...block, content: block.content.map((p) => alignedBlock(p, textAlign)) };
  return block;
}

// ---- reading ----

// One paragraph's text as inline nodes. `underscores` also takes _italic_, as Markdown does, at the edges of words only.
function parseInline(text, { underscores = false } = {}) {
  const chars = []; // { c } for a character, or { run, mark: '*' | '_', before, after } for a run of delimiters
  const source = [...text];
  for (let i = 0; i < source.length; i += 1) {
    const c = source[i];
    if (c === '\\' && source[i + 1] !== undefined && ESCAPABLE.test(source[i + 1])) {
      chars.push({ c: source[(i += 1)] });
    } else if (c === '*' || (underscores && c === '_')) {
      let n = 1;
      while (source[i + n] === c) n += 1;
      chars.push({ run: n, mark: c, before: source[i - 1] ?? ' ', after: source[i + n] ?? ' ' });
      i += n - 1;
    } else chars.push({ c });
  }
  // Pair the delimiters. A run can close what is open if a character stands before it, and open if one stands after it.
  const space = (c) => /[\s\u0000]/u.test(c);
  const wordly = (c) => /[\p{L}\p{N}]/u.test(c);
  const open = [];
  const spans = [];
  const literal = new Map(); // index -> how many of that run's characters are only themselves
  const taken = new Set();
  chars.forEach((item, index) => {
    if (!item.run) return;
    let left = item.run;
    const inside = item.mark === '_' && wordly(item.before) && wordly(item.after);
    const canClose = !inside && !space(item.before);
    const canOpen = !inside && !space(item.after);
    while (canClose && left > 0 && open.length && open.at(-1).mark === item.mark && open.at(-1).length <= left) {
      const from = open.pop();
      spans.push({ from: from.index, to: index, mark: from.length === 2 ? 'bold' : 'italic' });
      left -= from.length;
    }
    if (canOpen) {
      while (left > 0) {
        const length = left >= 2 ? 2 : 1;
        open.push({ index, length, mark: item.mark });
        left -= length;
      }
    }
    if (left) literal.set(index, (literal.get(index) ?? 0) + left);
    taken.add(index);
  });
  for (const from of open) literal.set(from.index, (literal.get(from.index) ?? 0) + from.length);

  const nodes = [];
  let last = null;
  const add = (c, marks) => {
    const key = marks.join();
    if (last && last.key === key) last.node.text += c;
    else {
      const node = { type: 'text', text: c, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) };
      nodes.push(node);
      last = { key, node };
    }
  };
  chars.forEach((item, index) => {
    const on = ['italic', 'bold'].filter((mark) => spans.some((s) => s.mark === mark && s.from < index && index < s.to));
    if (item.run) {
      for (let k = 0; k < (literal.get(index) ?? 0); k += 1) add(item.mark, on);
    } else if (item.c === BREAK) {
      nodes.push({ type: 'hardBreak' });
      last = null;
    } else add(item.c, on);
  });
  return nodes;
}

// The lines of one paragraph as one: a line break is kept only where a line ends in a backslash.
function joined(lines) {
  let out = '';
  lines.forEach((line, i) => {
    const trimmed = line.trim();
    const slashes = /\\*$/u.exec(trimmed)[0].length;
    if (slashes % 2 === 1 && i < lines.length - 1) out += `${trimmed.slice(0, -1).trimEnd()}${BREAK}`;
    else out += i < lines.length - 1 ? `${trimmed} ` : trimmed;
  });
  return out;
}

function paragraphFrom(lines, options) {
  let text = joined(lines);
  const hashes = SUBHEADING.exec(text);
  const role = hashes ? [hashes[0], 'Subheading'] : ROLE.exec(text);
  if (role) text = text.slice(role[0].length);
  const content = parseInline(text, options);
  const indent = role ? '' : indentOf(lines[0]);
  if (indent && content.length) {
    if (content[0].type === 'text' && !content[0].marks) content[0].text = indent + content[0].text;
    else content.unshift({ type: 'text', text: indent });
  }
  return { type: 'paragraph', ...(role ? { attrs: { role: role[1] } } : {}), content };
}

// Splits lines into groups at the ones `ends` picks out, which belong to no group.
function groups(lines, ends) {
  const out = [[]];
  for (const line of lines) {
    if (ends(line)) out.push([]);
    else out.at(-1).push(line);
  }
  return out.filter((group) => group.length);
}

// The blocks of a run of lines that no wrapper line divides.
function blocksOf(lines) {
  const content = [];
  for (const group of groups(lines, (line) => !line.trim())) {
    // A scene break and a quoted passage end a paragraph without a blank line too.
    let run = [];
    let kind = null;
    const flush = () => {
      if (!run.length) return;
      if (kind === 'document') {
        const quoted = run.map((line) => line.replace(/^\s*>[ \t]?/u, ''));
        const inner = byAlignment(quoted, (part) => groups(part, (line) => !line.trim()).flatMap(atItems).map((piece) => paragraphFrom(piece)).filter((p) => p.content.length));
        if (inner.length) content.push({ type: 'document', content: inner });
      } else {
        for (const paragraph of atItems(run).map((part) => paragraphFrom(part))) if (paragraph.content.length) content.push(paragraph);
      }
      run = [];
    };
    for (const line of group) {
      if (SCENE.test(line)) {
        flush();
        content.push({ type: 'horizontalRule' });
        kind = null;
        continue;
      }
      const next = /^\s*>/u.test(line) ? 'document' : 'paragraph';
      if (next !== kind) flush();
      kind = next;
      run.push(line);
    }
    flush();
  }
  return content;
}

function fromText(text) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  return { type: 'doc', content: byAlignment(lines, blocksOf) };
}

// ---- writing ----

const escapeText = (text) => text.replace(/[\\*]/g, '\\$&');

function inlineText(nodes = []) {
  let out = '';
  const open = []; // marks open now, outermost first
  let pending = ''; // space held back, so that no mark opens or closes against it
  const sign = { bold: '**', italic: '*' };
  const change = (wanted) => {
    let keep = 0;
    while (keep < open.length && wanted.includes(open[keep])) keep += 1;
    while (open.length > keep) out += sign[open.pop()];
    out += pending;
    pending = '';
    for (const mark of ['bold', 'italic']) {
      if (wanted.includes(mark) && !open.includes(mark)) {
        open.push(mark);
        out += sign[mark];
      }
    }
  };
  for (const node of nodes) {
    if (node.type === 'hardBreak') {
      change([]);
      out += '\\\n';
      continue;
    }
    const [, lead, core, tail] = /^(\s*)([\s\S]*?)(\s*)$/u.exec(node.text);
    pending += lead;
    if (!core) continue;
    change((node.marks ?? []).map((m) => m.type));
    out += escapeText(core);
    pending = tail;
  }
  change([]);
  return out.trim();
}

function paragraphText(node) {
  let text = inlineText(node.content);
  // What would be read as something else at the start of a paragraph is marked as only itself.
  if (/^(?:>|\{\.|<\/?div)/iu.test(text) || SUBHEADING.test(text) || SCENE.test(text) || /^[-_]{3,}/u.test(text)) text = `\\${text}`;
  if (node.attrs?.role === 'Subheading') return `## ${text}`;
  if (node.attrs?.role) return `{.${node.attrs.role}} ${text}`;
  return `${/^\u00a0*/u.exec(node.content?.[0]?.text ?? '')[0]}${text}`;
}

// The alignment a block is written with: a quoted passage has one only when all of it is set the same way.
function alignOf(block) {
  if (block.type === 'paragraph') return block.attrs?.textAlign && block.attrs.textAlign !== 'left' ? block.attrs.textAlign : null;
  if (block.type !== 'document') return null;
  const first = alignOf(block.content[0]);
  return block.content.every((p) => alignOf(p) === first) ? first : null;
}

// Blocks as text, those set the same way standing inside one wrapper. `text` writes one block, told which wrapper it is in.
function wrapped(blocks, text, between) {
  const runs = [];
  for (const block of blocks) {
    const align = alignOf(block);
    if (runs.length && runs.at(-1).align === align) runs.at(-1).blocks.push(block);
    else runs.push({ align, blocks: [block] });
  }
  return runs.map(({ align, blocks: run }) => {
    const inner = run.map((block) => text(block, align)).join(between);
    return align ? [`<div align="${align}">`, inner, '</div>'].join(between) : inner;
  }).join(between);
}

const quoteLines = (text) => text.split('\n').map((line) => (line ? `> ${line}` : '>')).join('\n');

const held = (document) => (document?.content ?? []).filter((block) => block.type === 'table' || block.type === 'picture');

function standIn(block, number) {
  if (block.type === 'picture') return `[Picture ${number}${block.attrs.alt ? `: ${block.attrs.alt.replace(/[\]\[*_\\]/g, ' ')}` : ''}]`;
  const first = block.content[0].content.map((cell) => cell.content.map((p) => p.content.map((n) => n.text ?? '').join('')).join(' ')).join(', ');
  return `[Table ${number}: ${first.replace(/[\]\[*_\\]/g, ' ').slice(0, 80)}]`;
}

// Puts the tables and pictures of `before` back where their lines stand in `after`, what the editor's text was read as. One
// whose line was taken out is taken out.
function restored(after, before) {
  const list = held(before);
  if (!list.length) return after;
  const used = new Set();
  const content = after.content.map((block) => {
    if (block.type !== 'paragraph') return block;
    const found = /^\[(?:Table|Picture) (\d+)\b.*\]$/s.exec(block.content.map((n) => n.text ?? '').join('').trim());
    const at = found ? Number(found[1]) - 1 : -1;
    if (!list[at] || used.has(at)) return block;
    used.add(at);
    return list[at];
  });
  return { ...after, content };
}

function toText(document) {
  return wrapped(document?.content ?? [], (block, around) => {
    if (block.type === 'horizontalRule') return '* * *';
    // A table or a picture is shown as one line that stands for it: it can be moved or taken out, not typed.
    if (block.type === 'picture' || block.type === 'table') return standIn(block, held(document).indexOf(block) + 1);
    if (block.type !== 'document') return paragraphText(block);
    // Inside a wrapper of the whole passage, its paragraphs need none of their own.
    if (around) return block.content.map((p) => quoteLines(paragraphText(p))).join('\n>\n');
    return quoteLines(wrapped(block.content, (p) => paragraphText(p), '\n\n'));
  }, '\n\n');
}

module.exports = { fromText, parseInline, restored, toText };
