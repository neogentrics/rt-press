'use strict';
// An ornament that is the author's own drawing: set at the width asked for, its own shape kept, and no taller than the place
// it goes can take, in which case it comes out narrower. Its lines are held to the printer's least like a frame's.
const { boundsOf, placeDrawing } = require('./place');
const { DrawingError, readDrawing } = require('./svg');

const SMALL = 'That drawing can’t be set that small.';

// Returns { shapes, width, height } in points, measured round the ink from its top left corner.
function ornamentOf(svg, width, tallest) {
  const shapes = placeDrawing(readDrawing(svg), { x0: 0, y0: 0, x1: width, y1: tallest }, { keep: true });
  if (!shapes) throw new DrawingError(SMALL);
  const ink = shapes.reduce((all, shape) => {
    const box = boundsOf(shape.path);
    const half = shape.weight_pt / 2;
    return { x0: Math.min(all.x0, box.x0 - half), y0: Math.min(all.y0, box.y0 - half), x1: Math.max(all.x1, box.x1 + half), y1: Math.max(all.y1, box.y1 + half) };
  }, { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  const moved = shapes.map((shape) => ({ ...shape, path: shape.path.map(([kind, ...p]) => [kind, ...p.map((v, i) => v - (i % 2 ? ink.y0 : ink.x0))]) }));
  return { shapes: moved, width: ink.x1 - ink.x0, height: ink.y1 - ink.y0 };
}

module.exports = { SMALL, ornamentOf };
