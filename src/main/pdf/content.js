'use strict';
// Where a page's marks are, and what they are. Reads a page's content stream and gives the box around everything drawn (text,
// lines to their full thickness, fills, pictures), the size of its smallest text, how sharp each picture is where it is drawn, the lines drawn and how
// thick, the faintest grey filled, and whether any text is there but not shown. It follows the drawing state (transforms, text matrices, font widths) but is not
// a renderer: a glyph is taken to reach 0.8 of its size above the baseline and 0.2 below it, and a clipping path is ignored.
const { extremes, pointAt } = require('../artwork/curve');
const { PdfString, parseValue } = require('./read');

const mul = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const unapply = (m, [x, y]) => {
  const size = m[0] * m[3] - m[1] * m[2] || 1;
  return [(m[3] * (x - m[4]) - m[2] * (y - m[5])) / size, (m[0] * (y - m[5]) - m[1] * (x - m[4])) / size];
};
const CURVE_PIECES = 16;
const ASCENT = 0.8;
const DESCENT = 0.2;
const MAX_DEPTH = 6;
// How many painted shapes of a page are kept to be looked at: more than a frame drawn from the busiest drawing taken.
const MAX_KEPT = 2000;

class Box {
  constructor() {
    this.x0 = Infinity;
    this.y0 = Infinity;
    this.x1 = -Infinity;
    this.y1 = -Infinity;
  }

  add(x, y) {
    if (x < this.x0) this.x0 = x;
    if (y < this.y0) this.y0 = y;
    if (x > this.x1) this.x1 = x;
    if (y > this.y1) this.y1 = y;
  }

  get empty() {
    return this.x0 > this.x1;
  }
}

// How wide each code of a font is, in thousandths of the font size, and how many bytes make a code.
function fontMetrics(doc, fontRef) {
  const font = doc.dictOf(fontRef);
  if (!font) return { wide: false, width: () => 500 };
  const subtype = doc.resolve(font.Subtype)?.name;
  if (subtype === 'Type0') {
    const descendant = doc.resolve(doc.resolve(font.DescendantFonts)?.[0]);
    const dict = doc.dictOf(descendant) ?? {};
    const dw = doc.resolve(dict.DW) ?? 1000;
    const widths = new Map();
    const list = doc.resolve(dict.W) ?? [];
    for (let i = 0; i < list.length; ) {
      const first = doc.resolve(list[i]);
      const second = doc.resolve(list[i + 1]);
      if (Array.isArray(second)) {
        second.forEach((w, k) => widths.set(first + k, doc.resolve(w)));
        i += 2;
      } else {
        const w = doc.resolve(list[i + 2]);
        for (let c = first; c <= second; c += 1) widths.set(c, w);
        i += 3;
      }
    }
    return { wide: true, width: (code) => widths.get(code) ?? dw };
  }
  const first = doc.resolve(font.FirstChar) ?? 0;
  const list = (doc.resolve(font.Widths) ?? []).map((w) => doc.resolve(w));
  const missing = doc.resolve(doc.get(font, 'FontDescriptor') ? doc.get(font, 'FontDescriptor').MissingWidth : 0) ?? 0;
  return { wide: false, width: (code) => (code - first >= 0 && code - first < list.length ? list[code - first] : missing) || 500 };
}

// How dark a fill colour is, from 0 (white) to 1 (black), where it is a grey: by itself, as equal red, green and blue, or as
// black ink alone. Any other colour gives null.
function darkness(op, n) {
  const same = (a, b) => Math.abs(a - b) < 0.004;
  if (op === 'g') return 1 - n[0];
  if (op === 'rg') return same(n[0], n[1]) && same(n[1], n[2]) ? 1 - n[0] : null;
  if (op === 'k') return same(n[0], 0) && same(n[1], 0) && same(n[2], 0) ? n[3] : null;
  // A colour in a named space: one number is a grey, three are red, green and blue, four are inks.
  if (n.length === 1) return 1 - n[0];
  if (n.length === 3) return darkness('rg', n);
  if (n.length === 4) return darkness('k', n);
  return null;
}

// How many pixels a picture has to the inch where it is drawn: the fewer of across and down.
function dpiOf(doc, dict, ctm) {
  const pixels = [doc.resolve(dict.Width ?? dict.W), doc.resolve(dict.Height ?? dict.H)];
  const inches = [Math.hypot(ctm[0], ctm[1]) / 72, Math.hypot(ctm[2], ctm[3]) / 72];
  if (!pixels.every((v) => typeof v === 'number' && v > 0) || !inches.every((v) => v > 0)) return null;
  return Math.min(pixels[0] / inches[0], pixels[1] / inches[1]);
}

// The marks on a page (or on a form it draws). Returns what pageMarks returns:
//  box         { x0, y0, x1, y1 } in page units, or null on a blank page
//  minTextPt   the smallest text size drawn, or null if there is no text
function measureStream(doc, data, resources, matrix, out, depth) {
  const s = data.toString('latin1');
  const fonts = new Map();
  const fontDict = doc.get(resources, 'Font') ?? {};
  const xobjects = doc.get(resources, 'XObject') ?? {};
  const stack = [];
  let ctm = matrix;
  let tm = [1, 0, 0, 1, 0, 0];
  let tlm = tm;
  let metrics = { wide: false, width: () => 500 };
  let size = 0;
  let charSpace = 0;
  let wordSpace = 0;
  let scale = 1;
  let leading = 0;
  let rise = 0;
  let lineWidth = 1;
  let fill = 1; // how dark the fill colour is; black to begin with
  let render = 0; // how text is painted; 3 is not at all
  let path = new Box();
  let segments = []; // each straight run or curve of the path, as the box round it
  let current = null;
  let start = null;
  const operands = [];
  const seenFonts = new Set();

  // Adds points to the path. With `drawn`, the line from the last point through them is one segment of it.
  const reach = (points, drawn) => {
    const segment = new Box();
    if (drawn && current) segment.add(...current);
    for (const [x, y] of points) {
      current = apply(ctm, x, y);
      path.add(...current);
      segment.add(...current);
    }
    if (drawn) segments.push(segment);
    else start = current;
  };
  // A cubic curve from where the path stands: the box round the curve itself, which its handles can be far outside, and the
  // curve as short runs, each a segment.
  const bend = (h1, h2, to) => {
    if (!current) return;
    const from = current;
    const [a, b, end] = [h1, h2, to].map(([x, y]) => apply(ctm, x, y));
    for (const point of extremes(from, a, b, end)) path.add(...point);
    let last = from;
    for (let k = 1; k <= CURVE_PIECES; k += 1) {
      const next = pointAt(from, a, b, end, k / CURVE_PIECES);
      const segment = new Box();
      segment.add(...last);
      segment.add(...next);
      segments.push(segment);
      last = next;
    }
    current = end;
  };
  const close = () => {
    if (!current || !start || (current[0] === start[0] && current[1] === start[1])) return;
    const segment = new Box();
    segment.add(...current);
    segment.add(...start);
    segments.push(segment);
    current = start;
  };
  const paint = ({ stroked = false, filled = false } = {}) => {
    if (!path.empty) {
      // A line's width as it is drawn: the width set, scaled as the page is. Half of it stands outside the path it follows.
      const widthPt = lineWidth * Math.sqrt(Math.abs(ctm[0] * ctm[3] - ctm[1] * ctm[2]));
      const half = stroked ? widthPt / 2 : 0;
      out.box.add(path.x0 - half, path.y0 - half);
      out.box.add(path.x1 + half, path.y1 + half);
      out.marks += 1;
      out.shapes += 1;
      const runs = segments.map(({ x0, y0, x1, y1 }) => ({ x0, y0, x1, y1 }));
      if (out.painted.length < MAX_KEPT) out.painted.push({ stroked, filled, segments: runs });
      if (stroked && out.strokes.length < MAX_KEPT) out.strokes.push({ widthPt, filled, box: { x0: path.x0, y0: path.y0, x1: path.x1, y1: path.y1 }, segments: runs });
      if (filled && fill !== null && fill > 0.001 && (out.faintestFill === null || fill < out.faintestFill)) out.faintestFill = fill;
    }
    path = new Box();
    segments = [];
    current = null;
    start = null;
  };
  const show = (str) => {
    const bytes = str.bytes;
    const step = metrics.wide ? 2 : 1;
    let advance = 0;
    for (let k = 0; k + step <= bytes.length; k += step) {
      const code = metrics.wide ? bytes.readUInt16BE(k) : bytes[k];
      advance += ((metrics.width(code) / 1000) * size + charSpace + (!metrics.wide && code === 32 ? wordSpace : 0)) * scale;
    }
    const m = mul(tm, ctm);
    const size_ = size * Math.hypot(m[2], m[3]);
    if (bytes.length && render === 3) out.hiddenText = true;
    if (bytes.length) {
      for (const [x, y] of [[0, -DESCENT * size + rise], [advance, ASCENT * size + rise]]) {
        const [px, py] = apply(m, x, y);
        out.box.add(px, py);
        out.textBox.add(px, py);
      }
      out.marks += 1;
      if (size_ > 0 && (out.minTextPt === null || size_ < out.minTextPt)) out.minTextPt = size_;
    }
    tm = mul([1, 0, 0, 1, advance, 0], tm);
  };

  let i = 0;
  while (i < s.length) {
    let parsed;
    try {
      parsed = parseValue(s, i);
    } catch {
      i += 1;
      continue;
    }
    i = parsed.end;
    const v = parsed.value;
    if (!(v && v.keyword !== undefined)) {
      operands.push(v);
      continue;
    }
    const op = v.keyword;
    const n = operands.map((o) => (typeof o === 'number' ? o : 0));
    switch (op) {
      case 'BI': {
        const end = s.indexOf('EI', i);
        const header = s.slice(i, s.indexOf('ID', i));
        const size = (key, long) => Number(new RegExp(`/(?:${key}|${long})\\s+(\\d+)`).exec(header)?.[1]);
        const inline = dpiOf(doc, { Width: size('W', 'Width'), Height: size('H', 'Height') }, ctm);
        if (inline !== null) out.pictures.push({ dpi: inline });
        i = end < 0 ? s.length : end + 2;
        const unit = [apply(ctm, 0, 0), apply(ctm, 1, 1)];
        for (const [x, y] of unit) out.box.add(x, y);
        out.marks += 1;
        break;
      }
      case 'q': stack.push([ctm, size, metrics, lineWidth, fill, render]); break;
      case 'Q': [ctm, size, metrics, lineWidth, fill, render] = stack.pop() ?? [ctm, size, metrics, lineWidth, fill, render]; break;
      case 'w': lineWidth = n[0]; break;
      case 'Tr': render = n[0]; break;
      case 'g': case 'rg': case 'k': fill = darkness(op, n); break;
      // A pattern or a shading as a fill is no grey.
      case 'sc': case 'scn': fill = operands.every((o) => typeof o === 'number') ? darkness(op, n) : null; break;
      case 'cm': ctm = mul(n.slice(0, 6), ctm); break;
      case 'BT': tm = [1, 0, 0, 1, 0, 0]; tlm = tm; break;
      case 'Tf': {
        const key = operands[0]?.name;
        if (!fonts.has(key)) fonts.set(key, fontMetrics(doc, fontDict[key]));
        metrics = fonts.get(key);
        seenFonts.add(key);
        size = n[1];
        break;
      }
      case 'Tc': charSpace = n[0]; break;
      case 'Tw': wordSpace = n[0]; break;
      case 'Tz': scale = n[0] / 100; break;
      case 'TL': leading = n[0]; break;
      case 'Ts': rise = n[0]; break;
      case 'Tm': tm = n.slice(0, 6); tlm = tm; break;
      case 'Td': tlm = mul([1, 0, 0, 1, n[0], n[1]], tlm); tm = tlm; break;
      case 'TD': leading = -n[1]; tlm = mul([1, 0, 0, 1, n[0], n[1]], tlm); tm = tlm; break;
      case 'T*': tlm = mul([1, 0, 0, 1, 0, -leading], tlm); tm = tlm; break;
      case 'Tj': if (operands[0] instanceof PdfString) show(operands[0]); break;
      case "'": tlm = mul([1, 0, 0, 1, 0, -leading], tlm); tm = tlm; if (operands[0] instanceof PdfString) show(operands[0]); break;
      case '"': wordSpace = n[0]; charSpace = n[1]; tlm = mul([1, 0, 0, 1, 0, -leading], tlm); tm = tlm; if (operands[2] instanceof PdfString) show(operands[2]); break;
      case 'TJ':
        for (const item of operands[0] ?? []) {
          if (item instanceof PdfString) show(item);
          else if (typeof item === 'number') tm = mul([1, 0, 0, 1, (-item / 1000) * size * scale, 0], tm);
        }
        break;
      case 'm': reach([[n[0], n[1]]], false); break;
      case 'l': reach([[n[0], n[1]]], true); break;
      case 'c': bend([n[0], n[1]], [n[2], n[3]], [n[4], n[5]]); break;
      // One handle left out: it is the curve's start for `v`, and its end for `y`.
      case 'v': if (current) bend(unapply(ctm, current), [n[0], n[1]], [n[2], n[3]]); break;
      case 'y': bend([n[0], n[1]], [n[2], n[3]], [n[2], n[3]]); break;
      case 're': {
        const [x, y, w, h] = n;
        reach([[x, y]], false);
        for (const corner of [[x + w, y], [x + w, y + h], [x, y + h]]) reach([corner], true);
        close();
        break;
      }
      case 'h': close(); break;
      case 'S': paint({ stroked: true }); break;
      case 's': close(); paint({ stroked: true }); break;
      case 'f': case 'F': case 'f*': paint({ filled: true }); break;
      case 'B': case 'B*': paint({ stroked: true, filled: true }); break;
      case 'b': case 'b*': close(); paint({ stroked: true, filled: true }); break;
      case 'n': path = new Box(); segments = []; current = null; start = null; break;
      case 'Do': {
        const xobject = doc.resolve(xobjects[operands[0]?.name]);
        const kind = doc.resolve(xobject?.dict?.Subtype)?.name;
        if (kind === 'Image') {
          const dpi = dpiOf(doc, xobject.dict, ctm);
          if (dpi !== null) out.pictures.push({ dpi });
          for (const [x, y] of [[0, 0], [1, 1]]) out.box.add(...apply(ctm, x, y));
          out.marks += 1;
        } else if (kind === 'Form' && depth < MAX_DEPTH) {
          const formMatrix = doc.resolve(xobject.dict.Matrix)?.map((x) => doc.resolve(x)) ?? [1, 0, 0, 1, 0, 0];
          const data = doc.data(xobject);
          if (data) measureStream(doc, data, doc.resolve(xobject.dict.Resources) ?? resources, mul(formMatrix, ctm), out, depth + 1);
        }
        break;
      }
      default:
    }
    operands.length = 0;
  }
}

// Returns { box, textBox, minTextPt, marks, shapes, pictures: [{ dpi }], strokes: [{ widthPt, filled, box, segments }],
// painted: [{ stroked, filled, segments }] for every shape, faintestFill, hiddenText }. `box` is round everything drawn, `textBox` round the text alone; a stroke's own `box` and
// `segments` follow its path, without its thickness.
function pageMarks(doc, page) {
  const out = { box: new Box(), textBox: new Box(), minTextPt: null, marks: 0, shapes: 0, pictures: [], strokes: [], painted: [], faintestFill: null, hiddenText: false };
  const contents = doc.resolve(page.dict.Contents);
  const streams = (Array.isArray(contents) ? contents : [contents]).map((c) => doc.data(c)).filter(Boolean);
  if (streams.length) {
    const joined = Buffer.concat(streams.flatMap((d) => [d, Buffer.from('\n')]));
    measureStream(doc, joined, page.resources, [1, 0, 0, 1, 0, 0], out, 0);
  }
  const plain = ({ empty, x0, y0, x1, y1 }) => (empty ? null : { x0, y0, x1, y1 });
  return { ...out, box: plain(out.box), textBox: plain(out.textBox) };
}

module.exports = { pageMarks };
