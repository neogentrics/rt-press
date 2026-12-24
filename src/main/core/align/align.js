// Left, centre, right and justify for Markdown, which has no alignment of its own. The saved form is one HTML wrapper with
// blank lines inside it, so the Markdown in between is still Markdown here, on GitHub and in other viewers:
//
//   <div align="center">
//
//   A paragraph with **bold** in it.
//
//   </div>
//
// Left is no wrapper at all. Alignment applies to whole blocks: a paragraph, a heading, a whole list, a table.
// The same wrapper may carry other attributes (a style for indents and spacing): they are kept as they are.
'use strict';

const ALIGNMENTS = ['left', 'center', 'right', 'justify'];

const OPEN = /^ {0,3}<div((?:\s+[\w:-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)+)\s*>\s*$/i;
const ALIGN_ATTR = /\s+align\s*=\s*(["']?)(left|center|right|justify)\1(?=\s|$)/i;
const STYLE_ATTR = /\sstyle\s*=/i;
const EMPTY_DIV = /^\s*<div\b[^>]*>\s*<\/div>\s*$/i;                // a page break, say: nothing to align
const CLOSE = /^ {0,3}<\/div>\s*$/i;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const HEADING = /^ {0,3}#{1,6}(\s|$)/;
const ITEM = /^ {0,3}([-*+]|\d{1,9}[.)])(\s|$)/;
const TAG_ALIGN = /^(\s*<(?:p|h[1-6]|div)\b[^>]*?)\s+align=(["']?)(left|center|right|justify)\2/i;   // hand-written HTML
const DEFINITION = /^ {0,3}\[[^\]]+\]:/;

/** A wrapper's opening line: its alignment (null: none) and every other attribute, or null when it isn't a wrapper. */
function wrapperOf(line) {
  const m = OPEN.exec(line);
  if (!m) return null;
  const a = ALIGN_ATTR.exec(m[1]);
  if (!a && !STYLE_ATTR.test(m[1])) return null;              // someone's own <div>, not ours
  return { align: a ? a[2].toLowerCase() : null, rest: m[1].replace(ALIGN_ATTR, '') };
}

const openTag = (align, rest) => `<div${align ? ` align="${align}"` : ''}${rest}>`;

const count = (line, re) => (line.match(re) || []).length;

function parse(text) {
  const lines = text.split('\n');
  const starts = [];
  for (let i = 0, off = 0; i < lines.length; off += lines[i].length + 1, i += 1) starts.push(off);

  let units = [];
  const wraps = [];
  let wrap = null;
  let depth = 0;
  let cur = null;
  const end = () => { if (cur) { units.push(cur); cur = null; } };
  let i = 0;
  if (lines[0] === '---') {                    // front matter is never aligned
    const close = lines.findIndex((l, k) => k > 0 && /^(---|\.\.\.)\s*$/.test(l));
    if (close > 0) i = close + 1;
  }
  for (; i < lines.length; i += 1) {
    const line = lines[i];
    const fence = FENCE.exec(line);
    if (fence) {                               // a code block is one piece, blank lines and all
      const inside = cur && /^\s/.test(line);  // (indented: it belongs to the list item above)
      if (!inside) { end(); cur = { a: i, b: i, wrap }; }
      const close = new RegExp(`^\\s{0,3}${fence[1][0]}{${fence[1].length},}\\s*$`);
      while (i + 1 < lines.length && !close.test(lines[i + 1])) i += 1;
      if (i + 1 < lines.length) i += 1;
      cur.b = i;
      if (!inside) end();
      continue;
    }
    const open = !wrap && wrapperOf(line);
    if (open) { end(); wrap = { open: i, close: -1, ...open }; wraps.push(wrap); depth = 0; continue; }
    if (wrap) {
      if (depth === 0 && CLOSE.test(line)) { end(); wrap.close = i; wrap = null; continue; }
      depth += count(line, /<div\b/gi) - count(line, /<\/div>/gi);
    }
    if (!line.trim()) { end(); continue; }
    if (HEADING.test(line)) { end(); units.push({ a: i, b: i, wrap }); continue; }
    if (cur) cur.b = i; else cur = { a: i, b: i, wrap };
  }
  end();
  if (wrap) {                                  // never closed: not one of ours
    for (const u of units) if (u.wrap === wrap) u.wrap = null;
    wraps.pop();
  }

  // A list with blank lines between its items is still one list.
  const merged = [];
  for (const u of units) {
    const prev = merged[merged.length - 1];
    const item = ITEM.exec(lines[u.a]);
    if (prev && prev.wrap === u.wrap && ITEM.test(lines[prev.a])
      && lines.slice(prev.b + 1, u.a).every((l) => !l.trim())
      && ((item && /\d/.test(item[1]) === /^\s*\d/.test(lines[prev.a])) || /^ {2,}\S/.test(lines[u.a]))) prev.b = u.b;
    else merged.push({ ...u });
  }
  units = merged;
  for (const u of units) {
    u.skip = lines.slice(u.a, u.b + 1).every((l) => DEFINITION.test(l) || EMPTY_DIV.test(l));
    const tag = TAG_ALIGN.exec(lines[u.a]);
    u.align = tag ? tag[3].toLowerCase() : u.wrap ? u.wrap.align : null;
  }
  const lineAt = (pos) => { let n = 0; while (n + 1 < starts.length && starts[n + 1] <= pos) n += 1; return n; };
  return { lines, starts, units, wraps, lineAt };
}

/** The alignment at this position: 'left', 'center', 'right' or 'justify'. */
function alignmentAt(text, pos) {
  const { units, wraps, lineAt } = parse(text);
  const n = lineAt(pos);
  const u = units.find((x) => x.a <= n && x.b >= n);
  if (u) return u.align || 'left';
  const w = wraps.find((x) => x.open <= n && x.close >= n);
  return w?.align || 'left';
}

/**
 * Align the blocks between `from` and `to`. Choosing the alignment they already have takes it off again.
 * @returns {{from:number,to:number,insert:string,selFrom:number,selTo:number}|null} one edit, or null for nothing to do
 */
function alignText(text, from, to, how) {
  if (!ALIGNMENTS.includes(how)) return null;
  const { lines, starts, units, wraps, lineAt } = parse(text);
  const first = lineAt(from);
  const last = lineAt(to > from && text[to - 1] === '\n' ? to - 1 : to);
  const endOf = (n) => starts[n] + lines[n].length;
  const padded = (a, b, body) => {
    const before = a > 0 && lines[a - 1].trim() ? '\n' : '';
    const after = b + 1 < lines.length && lines[b + 1].trim() ? '\n' : '';
    return { from: starts[a], to: endOf(b), insert: before + body + after, lead: before.length };
  };

  let chosen = units.filter((u) => !u.skip && u.a <= last && u.b >= first);
  if (!chosen.length) {
    const w = wraps.find((x) => x.open <= last && x.close >= first);
    if (w && !units.some((u) => u.wrap === w)) {          // an empty wrapper, waiting for typing
      const next = how === 'left' || how === w.align ? null : how;
      const body = next || w.rest ? `${openTag(next, w.rest)}\n\n\n\n</div>` : '';
      const { lead, ...edit } = padded(w.open, w.close, body);
      const at = edit.from + lead + (body ? body.indexOf('\n') + 2 : 0);
      return { ...edit, selFrom: at, selTo: at };
    }
    if (w && (first === w.open || first === w.close)) chosen = units.filter((u) => u.wrap === w);
    else if (!w && from === to && how !== 'left' && !lines[first].trim()) {   // align first, then type
      const body = `<div align="${how}">\n\n\n\n</div>`;
      const { lead, ...edit } = padded(first, first, body);
      const at = edit.from + lead + body.indexOf('\n') + 2;
      return { ...edit, selFrom: at, selTo: at };
    }
    if (!chosen.length) return null;
  }
  const target = how === 'left' || chosen.every((u) => u.align === how) ? null : how;
  if (chosen.every((u) => u.align === target)) return null;

  let a = Math.min(...chosen.map((u) => (u.wrap ? u.wrap.open : u.a)));
  let b = Math.max(...chosen.map((u) => (u.wrap ? u.wrap.close : u.b)));
  for (let grown = true; grown;) {                        // never cut a wrapper in half
    grown = false;
    for (const w of wraps) {
      if (w.close >= 0 && w.open <= b && w.close >= a && (w.open < a || w.close > b)) { a = Math.min(a, w.open); b = Math.max(b, w.close); grown = true; }
    }
  }
  const picked = new Set(chosen);
  const textOf = (u) => {
    const own = lines.slice(u.a, u.b + 1);
    if (picked.has(u)) own[0] = own[0].replace(TAG_ALIGN, '$1');
    return own.join('\n');
  };
  const groups = [];
  for (const u of units.filter((x) => x.a >= a && x.b <= b)) {
    const align = picked.has(u) ? target : u.wrap ? u.wrap.align : null;
    const rest = u.wrap ? u.wrap.rest : '';
    const g = groups[groups.length - 1];
    if (g && g.align === align && g.rest === rest) g.units.push(u); else groups.push({ align, rest, units: [u] });
  }
  let out = '';
  const at = new Map();
  groups.forEach((g, gi) => {
    if (gi) out += '\n\n';
    const wrapped = g.align || g.rest;
    if (wrapped) out += `${openTag(g.align, g.rest)}\n\n`;
    g.units.forEach((u, k) => {
      if (k) out += u.a === g.units[k - 1].b + 1 ? '\n' : '\n\n';
      at.set(u, out.length);
      out += textOf(u);
    });
    if (wrapped) out += '\n\n</div>';
  });
  const { lead, ...edit } = padded(a, b, out);
  const place = (u, pos) => edit.from + lead + at.get(u) + Math.max(0, Math.min(textOf(u).length, pos - starts[u.a]));
  const selFrom = place(chosen[0], from);
  return { ...edit, selFrom, selTo: from === to ? selFrom : place(chosen[chosen.length - 1], to) };
}

/** Is this line one of the wrapper's own tags? (Line formats such as lists leave them alone.) */
const isWrapperLine = (line) => !!wrapperOf(line) || CLOSE.test(line);

module.exports = { ALIGNMENTS, alignmentAt, alignText, isWrapperLine };
