'use strict';
// Where a cubic curve reaches. Its handles can stand far outside it, so a box round the handles would be too big.

// Where along a curve, in one direction, it turns back.
function turns(p0, p1, p2, p3) {
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = 2 * (p0 - 2 * p1 + p2);
  const c = p1 - p0;
  let roots;
  if (Math.abs(a) < 1e-12) roots = Math.abs(b) < 1e-12 ? [] : [-c / b];
  else {
    const d = b * b - 4 * a * c;
    roots = d < 0 ? [] : [(-b + Math.sqrt(d)) / (2 * a), (-b - Math.sqrt(d)) / (2 * a)];
  }
  return roots.filter((t) => t > 0 && t < 1);
}

// The point a part of the way along the curve from `from` through the handles to `to`.
function pointAt(from, h1, h2, to, t) {
  const u = 1 - t;
  return [0, 1].map((i) => u * u * u * from[i] + 3 * u * u * t * h1[i] + 3 * u * t * t * h2[i] + t * t * t * to[i]);
}

// The curve's end and the furthest points between its ends, each way: with its start, they bound it.
function extremes(from, h1, h2, to) {
  const between = [0, 1].flatMap((i) => turns(from[i], h1[i], h2[i], to[i]));
  return [...between.map((t) => pointAt(from, h1, h2, to, t)), to];
}

module.exports = { extremes, pointAt };
