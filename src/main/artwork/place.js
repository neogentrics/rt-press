'use strict';
// Puts an author's drawing (see svg.js) in a rectangle of a page, and finds the room left inside it.
//
// The drawing is placed by its ink: its outermost ink touches each side of the rectangle, stretched to fit where the shapes
// differ. Every line is at least KDP's thinnest, whatever it was drawn as, and a filled shape that could be thinner than that
// gets such a line round it.
const { FILE } = require('../../shared/print-rules');
const { extremes } = require('./curve');
const { flatten } = require('./svg');

const MIN_LINE_PT = FILE.min_line_pt;
// How finely the room inside a drawing is looked for.
const CELL_PT = 1.5;

// The box round a path, with each curve followed to its furthest points.
function boundsOf(path) {
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const add = ([x, y]) => {
    box.x0 = Math.min(box.x0, x);
    box.y0 = Math.min(box.y0, y);
    box.x1 = Math.max(box.x1, x);
    box.y1 = Math.max(box.y1, y);
  };
  let at = null;
  for (const [kind, ...p] of path) {
    if (kind === 'Z') continue;
    if (kind === 'C') extremes(at, p.slice(0, 2), p.slice(2, 4), p.slice(4)).forEach(add);
    else add(p);
    at = p.slice(-2);
  }
  return box;
}

// The line round a shape, in points, when a drawing's unit is `sx` points across and `sy` down.
function weightOf(shape, bounds, sx, sy) {
  if (shape.stroke > 0) return Math.max(MIN_LINE_PT, shape.stroke * Math.sqrt(sx * sy));
  if (!shape.fill) return 0;
  const wideEnough = shape.solid && Math.min((bounds.x1 - bounds.x0) * sx, (bounds.y1 - bounds.y0) * sy) >= MIN_LINE_PT;
  return wideEnough ? 0 : MIN_LINE_PT;
}

// The drawing's shapes in `rect` ({ x0, y0, x1, y1 } in points), left and right swapped where `flip` says. Returns
// [{ path, fill, evenOdd, weight_pt, square }], or null where the drawing is too thin one way to be stretched over it.
// `keep` sets the drawing at one size both ways, in the middle of the rectangle, as large as fits.
function placeDrawing(drawing, rect, { flip = false, keep = false } = {}) {
  const bounds = drawing.shapes.map((shape) => boundsOf(shape.path));
  const all = bounds.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }));
  const size = { x: all.x1 - all.x0, y: all.y1 - all.y0 };
  const room = { x: rect.x1 - rect.x0, y: rect.y1 - rect.y0 };
  // A drawing kept to its own shape may be a single straight rule; one stretched over a rectangle needs both ways.
  if (keep ? !(size.x > 1e-6 || size.y > 1e-6) : !(size.x > 1e-6 && size.y > 1e-6)) return null;
  const scale = { x: size.x > 1e-6 ? room.x / size.x : Infinity, y: size.y > 1e-6 ? room.y / size.y : Infinity };
  if (keep) scale.x = scale.y = Math.min(scale.x, scale.y);
  // How far each side's ink reaches past the outermost path. Lines have a least width, so this is worked out again until the
  // scale settles.
  let edge = { left: 0, right: 0, top: 0, bottom: 0 };
  for (let i = 0; i < 12; i += 1) {
    const next = { left: 0, right: 0, top: 0, bottom: 0 };
    const sx = Number.isFinite(scale.x) ? scale.x : scale.y;
    const sy = Number.isFinite(scale.y) ? scale.y : scale.x;
    drawing.shapes.forEach((shape, k) => {
      const b = bounds[k];
      const half = weightOf(shape, b, sx, sy) / 2;
      next.left = Math.max(next.left, half - (b.x0 - all.x0) * sx);
      next.right = Math.max(next.right, half - (all.x1 - b.x1) * sx);
      next.top = Math.max(next.top, half - (b.y0 - all.y0) * sy);
      next.bottom = Math.max(next.bottom, half - (all.y1 - b.y1) * sy);
    });
    edge = next;
    const fitted = { x: size.x > 1e-6 ? (room.x - edge.left - edge.right) / size.x : Infinity, y: size.y > 1e-6 ? (room.y - edge.top - edge.bottom) / size.y : Infinity };
    if (keep) fitted.x = fitted.y = Math.min(fitted.x, fitted.y);
    if (!(fitted.x > 0 && fitted.y > 0)) return null;
    [scale.x, scale.y] = [fitted.x, fitted.y];
  }
  const sx = Number.isFinite(scale.x) ? scale.x : scale.y;
  const sy = Number.isFinite(scale.y) ? scale.y : scale.x;
  // What is left over, either side, when the drawing keeps its own shape.
  const spare = { x: (room.x - edge.left - edge.right - size.x * sx) / 2, y: (room.y - edge.top - edge.bottom - size.y * sy) / 2 };
  const x = (v) => {
    const across = rect.x0 + edge.left + spare.x + (v - all.x0) * sx;
    return flip ? rect.x0 + rect.x1 - across : across;
  };
  const y = (v) => rect.y0 + edge.top + spare.y + (v - all.y0) * sy;
  return drawing.shapes.map((shape, k) => ({
    path: shape.path.map(([kind, ...p]) => [kind, ...p.map((v, i) => (i % 2 ? y(v) : x(v)))]),
    fill: shape.fill,
    evenOdd: shape.evenOdd,
    weight_pt: weightOf(shape, bounds[k], sx, sy),
    square: shape.square,
  }));
}

// The largest rectangle round the middle of `rect` that no ink of `shapes` reaches into, or null where the middle is drawn on.
function clearInside(shapes, rect) {
  const cols = Math.max(1, Math.ceil((rect.x1 - rect.x0) / CELL_PT));
  const rows = Math.max(1, Math.ceil((rect.y1 - rect.y0) / CELL_PT));
  const [wide, tall] = [(rect.x1 - rect.x0) / cols, (rect.y1 - rect.y0) / rows];
  const taken = new Uint8Array(cols * rows);
  const col = (x) => Math.min(cols - 1, Math.max(0, Math.floor((x - rect.x0) / wide)));
  const row = (y) => Math.min(rows - 1, Math.max(0, Math.floor((y - rect.y0) / tall)));
  const mark = (x0, y0, x1, y1) => {
    for (let r = row(y0 + 1e-6); r <= row(y1 - 1e-6); r += 1) taken.fill(1, r * cols + col(x0 + 1e-6), r * cols + col(x1 - 1e-6) + 1);
  };
  for (const shape of shapes) {
    const runs = flatten(shape.path, 24);
    const half = shape.weight_pt / 2;
    for (const { points, closed } of runs) {
      const line = closed ? [...points, points[0]] : points;
      for (let i = 1; i < line.length; i += 1) {
        const [[ax, ay], [bx, by]] = [line[i - 1], line[i]];
        const pieces = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / CELL_PT));
        for (let k = 0; k < pieces; k += 1) {
          const [px, py, qx, qy] = [ax + ((bx - ax) * k) / pieces, ay + ((by - ay) * k) / pieces, ax + ((bx - ax) * (k + 1)) / pieces, ay + ((by - ay) * (k + 1)) / pieces];
          mark(Math.min(px, qx) - half, Math.min(py, qy) - half, Math.max(px, qx) + half, Math.max(py, qy) + half);
        }
      }
    }
    if (!shape.fill) continue;
    // The inside, a row of cells at a time.
    const box = boundsOf(shape.path);
    for (let r = row(box.y0); r <= row(box.y1); r += 1) {
      const y = rect.y0 + (r + 0.5) * tall;
      const crossings = [];
      for (const { points } of runs) {
        for (let i = 0; i < points.length; i += 1) {
          const [[ax, ay], [bx, by]] = [points[i], points[(i + 1) % points.length]];
          if ((ay <= y) !== (by <= y)) crossings.push([ax + ((y - ay) / (by - ay)) * (bx - ax), by > ay ? 1 : -1]);
        }
      }
      crossings.sort((a, b) => a[0] - b[0]);
      let turns_ = 0;
      for (let i = 0; i + 1 < crossings.length; i += 1) {
        turns_ += crossings[i][1];
        if (shape.evenOdd ? i % 2 === 0 : turns_ !== 0) mark(crossings[i][0], y, crossings[i + 1][0], y + 2e-6);
      }
    }
  }
  const [middle, centre] = [Math.floor(cols / 2), Math.floor(rows / 2)];
  // For each row, the free run of cells that holds the middle column.
  const runs = Array.from({ length: rows }, (_, r) => {
    if (taken[r * cols + middle]) return null;
    let [from, to] = [middle, middle];
    while (from > 0 && !taken[r * cols + from - 1]) from -= 1;
    while (to < cols - 1 && !taken[r * cols + to + 1]) to += 1;
    return [from, to];
  });
  if (!runs[centre]) return null;
  let best = null;
  let [from, to] = runs[centre];
  for (let top = centre; top >= 0 && runs[top]; top -= 1) {
    [from, to] = [Math.max(from, runs[top][0]), Math.min(to, runs[top][1])];
    let [a, b] = [from, to];
    for (let bottom = centre; bottom < rows && runs[bottom]; bottom += 1) {
      [a, b] = [Math.max(a, runs[bottom][0]), Math.min(b, runs[bottom][1])];
      const area = (b - a + 1) * wide * (bottom - top + 1) * tall;
      if (!best || area > best.area) best = { area, a, b, top, bottom };
    }
  }
  return { x0: rect.x0 + best.a * wide, y0: rect.y0 + best.top * tall, x1: rect.x0 + (best.b + 1) * wide, y1: rect.y0 + (best.bottom + 1) * tall };
}

module.exports = { MIN_LINE_PT, boundsOf, clearInside, placeDrawing };
