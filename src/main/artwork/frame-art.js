'use strict';
// A frame that is the author's own drawing: where its shapes fall on a page, and how much room it leaves for the words. A
// right-hand page has the drawing as drawn; a left-hand page has its mirror, unless the author says not to turn it over
// (lettering drawn into a frame would read backwards).
const { POINTS_PER_INCH } = require('../../shared/print-rules');
const { frameRoom } = require('../../shared/page-frame');
const { clearInside, placeDrawing } = require('./place');
const { DrawingError, readDrawing } = require('./svg');

const NARROW = 'That drawing is a single line, or too thin one way to be stretched round a page.';
const MIDDLE = 'The drawing has marks in the middle of the page, where the words go. A frame leaves the middle clear.';

// The last few drawings read and measured, since the same ones are asked about again and again while a book is set.
function remembered(work, keep = 24) {
  const known = new Map();
  return (key, ...args) => {
    if (!known.has(key)) {
      const answer = work(...args);
      if (known.size >= keep) known.delete(known.keys().next().value);
      known.set(key, answer);
    }
    return known.get(key);
  };
}
const read = remembered(readDrawing);

// The rectangle the frame's ink fills, in points from the top left corner of the trimmed page.
const frameRect = (frame, { width_in, height_in }, recto) => ({
  x0: (recto ? frame.spine_in : frame.outside_in) * POINTS_PER_INCH,
  y0: frame.top_in * POINTS_PER_INCH,
  x1: (width_in - (recto ? frame.outside_in : frame.spine_in)) * POINTS_PER_INCH,
  y1: (height_in - frame.bottom_in) * POINTS_PER_INCH,
});

// The drawing's shapes on one page (see place.js). `recto` is a right-hand page.
function drawingShapes(frame, trim, recto) {
  const shapes = placeDrawing(read(frame.drawing, frame.drawing), frameRect(frame, trim, recto), { flip: !recto && frame.mirror !== false });
  if (!shapes) throw new DrawingError(NARROW);
  return shapes;
}

const measured = remembered((frame, trim) => {
  const rect = frameRect(frame, trim, true);
  const clear = clearInside(drawingShapes(frame, trim, true), rect);
  if (!clear) throw new DrawingError(MIDDLE);
  return { rect, clear };
});
const measure = (frame, trim) => measured(JSON.stringify([frame.drawing, frameRect(frame, trim, true)]), frame, trim);

// The room inside the drawing on one page, in points from the top left corner of the trimmed page.
function clearOf(frame, trim, recto) {
  const { clear } = measure(frame, trim);
  if (recto) return clear;
  const width = trim.width_in * POINTS_PER_INCH;
  const shift = (frame.outside_in - frame.spine_in) * POINTS_PER_INCH;
  return frame.mirror === false ? { ...clear, x0: clear.x0 + shift, x1: clear.x1 + shift } : { ...clear, x0: width - clear.x1, x1: width - clear.x0 };
}

// How far the drawing's ink reaches in from each of its sides.
function depthsOf(frame, trim) {
  const { rect, clear } = measure(frame, trim);
  const depths = { spine: clear.x0 - rect.x0, outside: rect.x1 - clear.x1, top: clear.y0 - rect.y0, bottom: rect.y1 - clear.y1 };
  // A drawing that isn't turned over has either side against the spine.
  if (frame.mirror === false) depths.spine = depths.outside = Math.max(depths.spine, depths.outside);
  return depths;
}

// The least margins that keep the words clear of a frame, drawn from lines or from a drawing: see frameRoom.
const roomFor = (frame, trim, text) => frameRoom(frame?.style === 'drawing' ? { ...frame, depths: depthsOf(frame, trim) } : frame, text);

module.exports = { MIDDLE, clearOf, depthsOf, drawingShapes, frameRect, roomFor };
