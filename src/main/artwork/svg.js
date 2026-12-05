'use strict';
// Reads an author's drawing (SVG) into plain shapes Press can draw itself. Press never puts the file in the book: it draws
// each shape again, in black, so that it can see every line and make sure none is thinner than the printer takes. Whatever it
// can't read that way is refused with a plain message, never left out quietly. See docs/design/frames.md.
//
// A drawing is { shapes: [{ path, fill, evenOdd, stroke, solid, square }] }, in the drawing's own units:
//   path     [['M', x, y], ['L', x, y], ['C', x1, y1, x2, y2, x, y], ['Z']]
//   fill     whether its inside is painted
//   stroke   the width of the line along it, or 0 where it has none
//   solid    a filled box or oval standing upright, whose thinnest part is its smaller side
//   square   every part of it is a straight line across or down, so its corners can be sharp
const { attributesOf, childrenOf, isText, parseXml, tagOf } = require('../import/xml');
const { pointAt } = require('./curve');

const MAX_BYTES = 300 * 1024;
// A frame is drawn again on every page, so it is kept to what a book can carry.
const MAX_SHAPES = 500;
const MAX_STEPS = 4000;
const MAX_VISITS = 20000;
const MAX_DEPTH = 40;

class DrawingError extends Error {}
const refuse = (message) => {
  throw new DrawingError(message);
};

const NOT_A_DRAWING = 'That isn’t an SVG drawing. Press can’t read the lines in a picture, so it can’t make sure they are thick enough to print. Save the artwork as an SVG drawing and choose that.';
const HOLDS_PICTURE = 'The drawing holds a picture. Press can’t read the lines in a picture, so it can’t make sure they are thick enough to print. Draw that part as shapes instead.';
const HOLDS_TEXT = 'The drawing holds lettering as text. Turn the lettering into shapes (paths) in your drawing program, and choose the drawing again.';
const HOLDS_EFFECT = 'The drawing uses clipping, a mask, a filter or markers, which Press doesn’t draw. Turn them into plain shapes, and choose the drawing again.';
const HOLDS_PAINT = 'The drawing paints with a gradient or a pattern. A frame is drawn in plain black: use plain shapes.';
const HOLDS_WHITE = 'The drawing has white shapes over its background. A frame is drawn in black only: cut those shapes out instead.';
const HOLDS_DASHES = 'The drawing has dashed lines, which Press doesn’t draw. Draw the dashes as shapes of their own.';
const HOLDS_STYLES = 'The drawing uses styles Press can’t read. Save it as a plain SVG, and choose it again.';
const BROKEN = 'The drawing can’t be read: it isn’t a complete SVG file.';
const EMPTY = 'There is nothing drawn in that file.';
const TOO_BIG = 'That drawing is too large or too detailed to put on every page. Simplify it, and choose it again.';

// ---- numbers, lengths and colours ----

const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
const UNITS = { '': 1, px: 1, pt: 96 / 72, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96, q: 96 / 101.6 };

// A length in the drawing's units. `whole` is what a percentage is a part of.
function length(value, whole, fallback = 0) {
  if (value === undefined) return fallback;
  const match = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*([a-z%]*)\s*$/i.exec(String(value));
  if (!match) return refuse(BROKEN);
  const unit = match[2].toLowerCase();
  const result = unit === '%' ? (Number(match[1]) / 100) * whole : Number(match[1]) * (UNITS[unit] ?? NaN);
  return Number.isFinite(result) ? result : refuse(BROKEN);
}

const numbers = (text) => (String(text ?? '').match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) ?? []).map(Number);

// What a paint means to a frame: nothing, white, or ink. Every colour but white is drawn in black.
function paintOf(value) {
  const paint = String(value).trim().toLowerCase();
  if (paint === 'none' || paint === 'transparent') return 'none';
  if (paint.startsWith('url(')) return refuse(HOLDS_PAINT);
  let channels = null;
  const hex = /^#([0-9a-f]{3,8})$/.exec(paint)?.[1];
  if (hex) {
    const full = hex.length < 6 ? [...hex].map((c) => c + c).join('') : hex;
    channels = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
    if (full.length === 8 && full.slice(6) === '00') return 'none';
  } else {
    const rgb = /^rgba?\(([^)]*)\)$/.exec(paint)?.[1];
    if (rgb) {
      const parts = rgb.split(/[\s,/]+/).filter(Boolean);
      channels = parts.slice(0, 3).map((p) => (p.endsWith('%') ? parseFloat(p) * 2.55 : Number(p)));
      if (parts.length > 3 && parseFloat(parts[3]) === 0) return 'none';
    }
  }
  if (paint === 'white' || (channels && channels.every((c) => c >= 250))) return 'white';
  return 'ink';
}

// ---- transforms ----

const IDENTITY = [1, 0, 0, 1, 0, 0];
// `m` first, then `n`.
const then = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
const moved = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const upright = (m) => (Math.abs(m[1]) < 1e-9 && Math.abs(m[2]) < 1e-9) || (Math.abs(m[0]) < 1e-9 && Math.abs(m[3]) < 1e-9);

function transformOf(value) {
  let result = IDENTITY;
  const text = String(value ?? '').trim();
  const each = /\s*,?\s*([a-zA-Z]+)\s*\(([^)]*)\)\s*/y;
  while (each.lastIndex < text.length) {
    const found = each.exec(text);
    if (!found) return refuse(BROKEN);
    const [, name, inside] = found;
    const a = numbers(inside);
    const turn = ((a[0] ?? 0) * Math.PI) / 180;
    let m;
    if (name === 'matrix' && a.length === 6) m = a;
    else if (name === 'translate' && a.length) m = [1, 0, 0, 1, a[0], a[1] ?? 0];
    else if (name === 'scale' && a.length) m = [a[0], 0, 0, a[1] ?? a[0], 0, 0];
    else if (name === 'rotate' && a.length) {
      const spin = [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), 0, 0];
      m = a.length === 3 ? then(then([1, 0, 0, 1, -a[1], -a[2]], spin), [1, 0, 0, 1, a[1], a[2]]) : spin;
    } else if (name === 'skewX' && a.length) m = [1, 0, Math.tan(turn), 1, 0, 0];
    else if (name === 'skewY' && a.length) m = [1, Math.tan(turn), 0, 1, 0, 0];
    else return refuse(BROKEN);
    // In a list, the one written last is applied first.
    result = then(m, result);
  }
  return result;
}

// ---- paths ----

// An elliptical arc as cubic curves, from the SVG specification's own working.
function arc(from, rx, ry, angle, large, sweep, to) {
  if (from[0] === to[0] && from[1] === to[1]) return [];
  if (!rx || !ry) return [['L', ...to]];
  [rx, ry] = [Math.abs(rx), Math.abs(ry)];
  const phi = (angle * Math.PI) / 180;
  const [cos, sin] = [Math.cos(phi), Math.sin(phi)];
  const [dx, dy] = [(from[0] - to[0]) / 2, (from[1] - to[1]) / 2];
  const [x, y] = [cos * dx + sin * dy, -sin * dx + cos * dy];
  const grow = (x * x) / (rx * rx) + (y * y) / (ry * ry);
  if (grow > 1) [rx, ry] = [rx * Math.sqrt(grow), ry * Math.sqrt(grow)];
  const top = Math.max(0, rx * rx * ry * ry - rx * rx * y * y - ry * ry * x * x);
  const k = (large === sweep ? -1 : 1) * Math.sqrt(top / (rx * rx * y * y + ry * ry * x * x));
  const [cx, cy] = [(k * rx * y) / ry, (-k * ry * x) / rx];
  const centre = [cos * cx - sin * cy + (from[0] + to[0]) / 2, sin * cx + cos * cy + (from[1] + to[1]) / 2];
  const heading = (ux, uy) => Math.atan2(uy, ux);
  const start = heading((x - cx) / rx, (y - cy) / ry);
  let span = heading((-x - cx) / rx, (-y - cy) / ry) - start;
  if (!sweep && span > 0) span -= 2 * Math.PI;
  if (sweep && span < 0) span += 2 * Math.PI;
  const parts = Math.max(1, Math.ceil(Math.abs(span) / (Math.PI / 2) - 1e-9));
  const step = span / parts;
  const handle = (4 / 3) * Math.tan(step / 4);
  const at = (t) => [centre[0] + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, centre[1] + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos];
  const along = (t) => [-rx * Math.sin(t) * cos - ry * Math.cos(t) * sin, -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos];
  return Array.from({ length: parts }, (_, i) => {
    const [a, b] = [start + i * step, start + (i + 1) * step];
    const [p, q, dp, dq] = [at(a), i === parts - 1 ? to : at(b), along(a), along(b)];
    return ['C', p[0] + handle * dp[0], p[1] + handle * dp[1], q[0] - handle * dq[0], q[1] - handle * dq[1], q[0], q[1]];
  });
}

// A path's `d`, as moves, lines, cubic curves and closings, all from the drawing's corner.
function pathOf(d) {
  const text = String(d ?? '');
  let i = 0;
  const skip = () => {
    while (i < text.length && /[\s,]/.test(text[i])) i += 1;
  };
  const number = () => {
    skip();
    NUMBER.lastIndex = i;
    const found = NUMBER.exec(text);
    if (!found) return refuse(BROKEN);
    i = NUMBER.lastIndex;
    return Number(found[0]);
  };
  const flag = () => {
    skip();
    if (text[i] !== '0' && text[i] !== '1') return refuse(BROKEN);
    return text[i++] === '1';
  };
  const out = [];
  let [x, y, startX, startY] = [0, 0, 0, 0];
  let command = '';
  let lastCubic = null; // the second handle of the curve before, for a smooth one to mirror
  let lastQuad = null;
  const cubic = (x1, y1, x2, y2, ex, ey) => {
    out.push(['C', x1, y1, x2, y2, ex, ey]);
    [x, y] = [ex, ey];
  };
  for (;;) {
    skip();
    if (i >= text.length) break;
    if (/[a-zA-Z]/.test(text[i])) command = text[i++];
    else if (!command || command === 'z' || command === 'Z') return refuse(BROKEN);
    const relative = command === command.toLowerCase();
    const letter = command.toUpperCase();
    const [bx, by] = relative ? [x, y] : [0, 0];
    if (!out.length && letter !== 'M') return refuse(BROKEN);
    // After a closing, drawing goes on from where the closed part began.
    if (out.at(-1)?.[0] === 'Z' && letter !== 'M' && letter !== 'Z') out.push(['M', x, y]);
    let nextCubic = null;
    let nextQuad = null;
    if (letter === 'M') {
      [x, y] = [bx + number(), by + number()];
      [startX, startY] = [x, y];
      out.push(['M', x, y]);
      command = relative ? 'l' : 'L'; // more pairs after a move are lines
    } else if (letter === 'L' || letter === 'H' || letter === 'V') {
      if (letter === 'H') x = bx + number();
      else if (letter === 'V') y = by + number();
      else [x, y] = [bx + number(), by + number()];
      out.push(['L', x, y]);
    } else if (letter === 'C' || letter === 'S') {
      const first = letter === 'C' ? [bx + number(), by + number()] : lastCubic ? [2 * x - lastCubic[0], 2 * y - lastCubic[1]] : [x, y];
      const second = [bx + number(), by + number()];
      const end = [bx + number(), by + number()];
      cubic(...first, ...second, ...end);
      nextCubic = second;
    } else if (letter === 'Q' || letter === 'T') {
      const control = letter === 'Q' ? [bx + number(), by + number()] : lastQuad ? [2 * x - lastQuad[0], 2 * y - lastQuad[1]] : [x, y];
      const end = [bx + number(), by + number()];
      cubic(x + (2 / 3) * (control[0] - x), y + (2 / 3) * (control[1] - y), end[0] + (2 / 3) * (control[0] - end[0]), end[1] + (2 / 3) * (control[1] - end[1]), ...end);
      nextQuad = control;
    } else if (letter === 'A') {
      const [rx, ry, angle] = [number(), number(), number()];
      const [large, sweep] = [flag(), flag()];
      const end = [bx + number(), by + number()];
      out.push(...arc([x, y], rx, ry, angle, large, sweep, end));
      [x, y] = end;
    } else if (letter === 'Z') {
      out.push(['Z']);
      [x, y] = [startX, startY];
    } else return refuse(BROKEN);
    [lastCubic, lastQuad] = [nextCubic, nextQuad];
    if (out.length > MAX_STEPS) return refuse(TOO_BIG);
  }
  return out;
}

// An oval as four curves.
function oval(cx, cy, rx, ry) {
  const k = 0.5522847498;
  return [['M', cx + rx, cy], ['C', cx + rx, cy + k * ry, cx + k * rx, cy + ry, cx, cy + ry], ['C', cx - k * rx, cy + ry, cx - rx, cy + k * ry, cx - rx, cy],
    ['C', cx - rx, cy - k * ry, cx - k * rx, cy - ry, cx, cy - ry], ['C', cx + k * rx, cy - ry, cx + rx, cy - k * ry, cx + rx, cy], ['Z']];
}

function box(x, y, width, height, rx, ry) {
  if (!rx || !ry) return [['M', x, y], ['L', x + width, y], ['L', x + width, y + height], ['L', x, y + height], ['Z']];
  const [a, b] = [Math.min(rx, width / 2), Math.min(ry, height / 2)];
  const corner = (from, to) => arc(from, a, b, 0, false, true, to);
  return [['M', x + a, y], ['L', x + width - a, y], ...corner([x + width - a, y], [x + width, y + b]), ['L', x + width, y + height - b], ...corner([x + width, y + height - b], [x + width - a, y + height]),
    ['L', x + a, y + height], ...corner([x + a, y + height], [x, y + height - b]), ['L', x, y + b], ...corner([x, y + b], [x + a, y]), ['Z']];
}

const placed = (path, m) => path.map(([kind, ...p]) => [kind, ...p.flatMap((_, i) => (i % 2 ? [] : moved(m, p[i], p[i + 1])))]);

// Every part of a path as its points, and whether it is closed.
function parts(path) {
  const out = [];
  for (const [kind, ...p] of path) {
    if (kind === 'M') out.push({ steps: [], points: [p], closed: false });
    else if (kind === 'Z') out.at(-1).closed = true;
    else {
      out.at(-1).steps.push(kind);
      for (let i = 0; i < p.length; i += 2) out.at(-1).points.push([p[i], p[i + 1]]);
    }
  }
  return out;
}

// Whether all the points lie on one straight line, so that nothing is inside them.
function flat(points) {
  const [x0, y0] = points[0];
  const far = points.reduce((best, p) => (Math.hypot(p[0] - x0, p[1] - y0) > Math.hypot(best[0] - x0, best[1] - y0) ? p : best), points[0]);
  const size = Math.hypot(far[0] - x0, far[1] - y0);
  return !size || points.every((p) => Math.abs((far[0] - x0) * (p[1] - y0) - (far[1] - y0) * (p[0] - x0)) / size <= size * 1e-6);
}

// Straight lines across and down only.
function square(path) {
  let at = null;
  let start = null;
  const level = (a, b) => Math.abs(a[0] - b[0]) < 1e-6 || Math.abs(a[1] - b[1]) < 1e-6;
  for (const [kind, ...p] of path) {
    if (kind === 'C') return false;
    if (kind === 'M') [at, start] = [p, p];
    else {
      const next = kind === 'Z' ? start : p;
      if (!level(at, next)) return false;
      at = next;
    }
  }
  return true;
}

// A single closed part with four corners, across and down: a box, however it was written.
function isBox(path) {
  const [one, ...more] = parts(path);
  if (!one || more.length || !one.closed || !square(path)) return false;
  const corners = one.points.filter((p, i, all) => i === 0 || Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) > 1e-6);
  if (corners.length === 5 && Math.hypot(corners[4][0] - corners[0][0], corners[4][1] - corners[0][1]) < 1e-6) corners.pop();
  return corners.length === 4 && new Set(corners.map((p) => p[0].toFixed(4))).size === 2 && new Set(corners.map((p) => p[1].toFixed(4))).size === 2;
}

// A path as runs of short straight lines: one list of points for each part.
function flatten(path, pieces = 16) {
  const out = [];
  let at = null;
  for (const [kind, ...p] of path) {
    if (kind === 'M') out.push({ points: [(at = p)], closed: false });
    else if (kind === 'L') out.at(-1).points.push((at = p));
    else if (kind === 'Z') {
      out.at(-1).closed = true;
      at = out.at(-1).points[0];
    } else {
      const to = p.slice(4);
      for (let i = 1; i <= pieces; i += 1) out.at(-1).points.push(pointAt(at, p.slice(0, 2), p.slice(2, 4), to, i / pieces));
      at = to;
    }
  }
  return out;
}

// How many times a set of closed runs winds round a point.
function winding(runs, x, y) {
  let turns = 0;
  for (const { points } of runs) {
    for (let i = 0; i < points.length; i += 1) {
      const [x0, y0] = points[i];
      const [x1, y1] = points[(i + 1) % points.length];
      if ((y0 <= y) === (y1 <= y)) continue;
      if (x0 + ((y - y0) / (y1 - y0)) * (x1 - x0) > x) turns += y1 > y0 ? 1 : -1;
    }
  }
  return turns;
}
const within = (runs, evenOdd, x, y) => (evenOdd ? Math.abs(winding(runs, x, y)) % 2 === 1 : winding(runs, x, y) !== 0);

// Points all along the runs, close enough together that nothing the size of the whole drawing's hundredth is stepped over.
function along(runs, closedToo) {
  const out = [];
  for (const { points, closed } of runs) {
    const all = closed || closedToo ? [...points, points[0]] : points;
    for (let i = 1; i < all.length; i += 1) for (let k = 0; k < 24; k += 1) out.push([all[i - 1][0] + ((all[i][0] - all[i - 1][0]) * k) / 24, all[i - 1][1] + ((all[i][1] - all[i - 1][1]) * k) / 24]);
    out.push(all.at(-1));
  }
  return out;
}

// Whether any ink already drawn lies under the area of `path`.
function inked(shapes, path) {
  const over = flatten(path);
  const edge = along(over, true);
  return shapes.some((shape) => {
    const under = flatten(shape.path);
    return along(under, shape.fill).some(([x, y]) => within(over, false, x, y)) || (shape.fill && edge.some(([x, y]) => within(under, shape.evenOdd, x, y)));
  });
}

// ---- styles ----

const INHERITED = ['fill', 'stroke', 'stroke-width', 'fill-rule', 'visibility', 'stroke-dasharray', 'fill-opacity', 'stroke-opacity'];
const OWN = ['display', 'opacity', 'clip-path', 'mask', 'filter', 'marker', 'marker-start', 'marker-mid', 'marker-end'];
const PROPERTIES = new Set([...INHERITED, ...OWN]);

function declarations(text) {
  const out = {};
  for (const part of String(text).split(';')) {
    const colon = part.indexOf(':');
    if (colon < 0) continue;
    const name = part.slice(0, colon).trim().toLowerCase();
    if (PROPERTIES.has(name)) out[name] = part.slice(colon + 1).replace(/!important/i, '').trim();
  }
  return out;
}

// The rules of a drawing's style sheets: only the plain kinds drawing programs write, by element, class or name.
function sheetRules(css) {
  const rules = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--|-->/g, '').trim();
  const each = /\s*([^{}]*?)\s*\{([^{}]*)\}\s*/y;
  while (each.lastIndex < text.length) {
    const found = each.exec(text);
    if (!found) return refuse(HOLDS_STYLES);
    const declared = declarations(found[2]);
    for (const selector of found[1].split(',').map((s) => s.trim())) {
      const simple = /^([a-zA-Z][\w-]*)?(?:([.#])([\w-]+))?$/.exec(selector);
      if (!selector || !simple) {
        // A rule for something Press never draws makes no difference.
        if (!Object.keys(declared).length) continue;
        return refuse(HOLDS_STYLES);
      }
      const [, element = null, mark = '', name = null] = simple;
      rules.push({ element, mark, name, declared, weight: mark === '#' ? 3 : mark === '.' ? 2 : 1 });
    }
  }
  return rules;
}

function styleOf(element, attributes, rules) {
  const own = {};
  for (const name of PROPERTIES) if (attributes[name] !== undefined) own[name] = String(attributes[name]).trim();
  const classes = String(attributes.class ?? '').split(/\s+/);
  const matching = rules.filter((r) => (!r.element || r.element === element) && (r.mark !== '.' || classes.includes(r.name)) && (r.mark !== '#' || attributes.id === r.name));
  for (const rule of matching.sort((a, b) => a.weight - b.weight)) Object.assign(own, rule.declared);
  Object.assign(own, declarations(attributes.style ?? ''));
  return own;
}

// ---- the drawing ----

const SHAPES = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon']);
const GROUPS = new Set(['g', 'a', 'switch']);
// Parts that say something about the drawing, or are only used where something points at them.
const QUIET = new Set(['defs', 'title', 'desc', 'metadata', 'style', 'script', 'symbol', 'clipPath', 'mask', 'filter', 'marker', 'linearGradient', 'radialGradient', 'pattern', 'color-profile', 'cursor', 'view', 'font', 'font-face']);

// An element's name, or null for one of another kind of file kept inside the drawing, such as an editor's own notes.
function elementOf(node) {
  if (isText(node)) return null;
  const [name, prefix] = String(tagOf(node)).split(':').reverse();
  return (!prefix || prefix === 'svg') && !name.startsWith('?') ? name : null;
}

const textInside = (node) => childrenOf(node).map((child) => (isText(child) ? String(child['#text']) : textInside(child))).join('');

function readDrawing(source) {
  const text = String(source ?? '');
  // A picture is told what it is, however large it is.
  if (!/<(?:svg:)?svg[\s>/]/.test(text)) refuse(NOT_A_DRAWING);
  if (Buffer.byteLength(text) > MAX_BYTES) refuse(TOO_BIG);
  let tree;
  try {
    tree = parseXml(text);
  } catch {
    return refuse(BROKEN);
  }
  const root = tree.find((node) => elementOf(node) === 'svg');
  if (!root) refuse(NOT_A_DRAWING);

  const ids = new Map();
  let css = '';
  const look = (node, depth) => {
    if (depth > MAX_DEPTH) refuse(TOO_BIG);
    const element = elementOf(node);
    if (!element) return;
    const { id } = attributesOf(node);
    if (id !== undefined && !ids.has(id)) ids.set(id, node);
    if (element === 'style') css += `\n${textInside(node)}`;
    else for (const child of childrenOf(node)) look(child, depth + 1);
  };
  look(root, 0);
  const rules = sheetRules(css);

  const attributes = attributesOf(root);
  const viewBox = numbers(attributes.viewBox);
  const frame = viewBox.length === 4 ? { x: viewBox[0], y: viewBox[1], width: viewBox[2], height: viewBox[3] } : { x: 0, y: 0, width: length(attributes.width, 0, 300), height: length(attributes.height, 0, 150) };
  const diagonal = Math.hypot(frame.width, frame.height) / Math.SQRT2;

  const shapes = [];
  let visits = 0;
  let steps = 0;
  const add = (shape) => {
    steps += shape.path.length;
    shapes.push(shape);
    if (shapes.length > MAX_SHAPES || steps > MAX_STEPS) refuse(TOO_BIG);
  };

  const geometry = (element, a) => {
    const x = (name, fallback) => length(a[name], frame.width, fallback);
    const y = (name, fallback) => length(a[name], frame.height, fallback);
    if (element === 'path') return pathOf(a.d);
    if (element === 'rect') {
      const [width, height] = [x('width'), y('height')];
      if (width <= 0 || height <= 0) return [];
      const rx = a.rx === undefined || a.rx === 'auto' ? null : x('rx');
      const ry = a.ry === undefined || a.ry === 'auto' ? null : y('ry');
      return box(x('x'), y('y'), width, height, rx ?? ry ?? 0, ry ?? rx ?? 0);
    }
    if (element === 'circle' || element === 'ellipse') {
      const rx = element === 'circle' ? length(a.r, diagonal) : x('rx');
      const ry = element === 'circle' ? rx : y('ry');
      return rx > 0 && ry > 0 ? oval(x('cx'), y('cy'), rx, ry) : [];
    }
    if (element === 'line') return [['M', x('x1'), y('y1')], ['L', x('x2'), y('y2')]];
    const list = numbers(a.points);
    const points = Array.from({ length: Math.floor(list.length / 2) }, (_, i) => [list[2 * i], list[2 * i + 1]]);
    if (points.length < 2) return [];
    return [['M', ...points[0]], ...points.slice(1).map((p) => ['L', ...p]), ...(element === 'polygon' ? [['Z']] : [])];
  };

  const draw = (element, node, matrix, style) => {
    if (style.visibility === 'hidden' || style.visibility === 'collapse') return;
    const unseen = (name) => style[name] !== undefined && parseFloat(style[name]) === 0;
    let fillPaint = element === 'line' || unseen('fill-opacity') ? 'none' : paintOf(style.fill ?? 'black');
    let strokePaint = unseen('stroke-opacity') ? 'none' : paintOf(style.stroke ?? 'none');
    const width = strokePaint === 'none' ? 0 : length(style['stroke-width'], diagonal, 1);
    if (width <= 0) strokePaint = 'none';
    if (fillPaint === 'none' && strokePaint === 'none') return;
    const a = attributesOf(node);
    const local = geometry(element, a);
    if (!local.some(([kind]) => kind === 'L' || kind === 'C')) return;
    const path = placed(local, matrix);
    if (path.some((step) => step.slice(1).some((n) => !Number.isFinite(n) || Math.abs(n) > 1e7))) refuse(BROKEN);
    // White over bare paper changes nothing, such as a sheet behind the whole drawing. White over ink would have to rub it out.
    if ((fillPaint === 'white' || strokePaint === 'white') && inked(shapes, path)) refuse(HOLDS_WHITE);
    if (fillPaint === 'white') fillPaint = 'none';
    if (strokePaint === 'white') strokePaint = 'none';
    if (fillPaint === 'none' && strokePaint === 'none') return;
    const stroked = strokePaint === 'ink';
    if (stroked && style['stroke-dasharray'] && style['stroke-dasharray'] !== 'none' && numbers(style['stroke-dasharray']).some((n) => n > 0)) refuse(HOLDS_DASHES);
    const stroke = stroked ? width * Math.sqrt(Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2])) : 0;
    const filled = fillPaint === 'ink' && !parts(path).every((p) => flat(p.points));
    const solid = filled && (isBox(path) || ((element === 'circle' || element === 'ellipse') && upright(matrix)));
    const evenOdd = style['fill-rule'] === 'evenodd';
    const shape = (more) => ({ path, fill: false, evenOdd, stroke: 0, solid: false, square: square(path), ...more });
    if (!filled) {
      if (stroked) add(shape({ stroke }));
      return;
    }
    const open = parts(path).some((p) => !p.closed);
    if (open && !solid) {
      // Its inside ends at the straight line back to where each part began, which is given a line of its own.
      const closed = path.flatMap((step, i) => (i && step[0] === 'M' && path[i - 1][0] !== 'Z' ? [['Z'], step] : [step]));
      if (closed.at(-1)[0] !== 'Z') closed.push(['Z']);
      add({ ...shape({ fill: true }), path: closed, square: square(closed) });
      if (stroked) add(shape({ stroke }));
    } else add(shape({ fill: true, stroke, solid }));
  };

  const walk = (node, matrix, inherited, depth, used) => {
    visits += 1;
    if (visits > MAX_VISITS || depth > MAX_DEPTH) refuse(TOO_BIG);
    const element = elementOf(node);
    if (!element) return;
    if (QUIET.has(element) && !used) return;
    if (element === 'image' || element === 'foreignObject') refuse(HOLDS_PICTURE);
    if (['text', 'textPath', 'tspan', 'flowRoot'].includes(element)) refuse(HOLDS_TEXT);
    const a = attributesOf(node);
    const own = styleOf(element, a, rules);
    if (own.display === 'none' || (own.opacity !== undefined && parseFloat(own.opacity) === 0)) return;
    if (['clip-path', 'mask', 'filter', 'marker', 'marker-start', 'marker-mid', 'marker-end'].some((name) => own[name] && own[name] !== 'none')) refuse(HOLDS_EFFECT);
    const style = { ...inherited };
    for (const name of INHERITED) if (own[name] !== undefined && own[name] !== 'inherit') style[name] = own[name];
    let here = then(transformOf(a.transform), matrix);
    if (SHAPES.has(element)) draw(element, node, here, style);
    else if (element === 'use') {
      const target = ids.get(String(a.href ?? a['xlink:href'] ?? '').replace(/^#/, ''));
      if (!target) refuse(BROKEN);
      here = then([1, 0, 0, 1, length(a.x, frame.width), length(a.y, frame.height)], here);
      walk(target, here, style, depth + 1, true);
    } else if (GROUPS.has(element) || (used && element === 'symbol' && attributesOf(node).viewBox === undefined) || (element === 'svg' && depth === 0)) {
      for (const child of childrenOf(node)) {
        walk(child, here, style, depth + 1, false);
        if (element === 'switch' && elementOf(child)) break;
      }
    } else refuse(`The drawing uses something Press doesn’t draw (${element.slice(0, 30)}). Save it as plain shapes, and choose it again.`);
  };
  walk(root, IDENTITY, {}, 0, false);
  if (!shapes.length) refuse(EMPTY);
  return { shapes };
}

module.exports = { DrawingError, MAX_BYTES, NOT_A_DRAWING, flatten, readDrawing, within };
