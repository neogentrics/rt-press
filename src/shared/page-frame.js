'use strict';
// A frame on every page: what it can be, where a frame of lines falls, and how much room a frame needs. A frame is placed by
// how far its ink stands from the trim: from the spine, and from each of the other three edges. A left-hand page is the mirror
// of a right-hand one, so the distance from the spine is on the left of a right-hand page and the right of a left-hand one. A
// frame may also be the author's own drawing, which main/artwork reads and places. See docs/design/frames.md.
const { POINTS_PER_INCH } = require('./print-rules');

const FRAME_STYLES = ['none', 'line', 'double', 'corners', 'drawing'];
// What a Part's title page carries: the same frame as the other pages, or a style of its own.
const PART_FRAME_STYLES = ['same', ...FRAME_STYLES];

// The least space between the frame and the words of the text, and between the frame and a page number or a running head,
// which stand in the margins and may come closer.
const TEXT_GAP_PT = 9;
const NEAR_GAP_PT = 4;
// Of two lines, the space between them, and the inner line's weight: KDP's thinnest.
const DOUBLE_GAP_PT = 2.5;
const INNER_LINE_PT = 0.75;
// How far each arm of a corner reaches.
const CORNER_PT = 36;
// The typesetter lets punctuation hang past the edge of the text, so that the edge looks straight: this much of the body size
// at most, which the sides leave room for as well.
const HANG_EM = 0.5;
// The tallest a running head's letters are taken to be, as a part of its size: an accented capital.
const HEAD_RISE = 1;
// Where the typesetter puts the top of a footer: this much of the bottom margin below the text.
const FOOTER_DROP = 0.3;

const framed = (frame) => Boolean(frame) && frame.style !== 'none';

// The frame of a Part's page: the book's own, or a style of its own with the same thickness and distances. A drawing of its
// own is the theme's `partDrawing`.
const partFrameOf = (frame, style) => (!style || style === 'same' ? frame : { ...frame, style, ...(style === 'drawing' ? { drawing: frame.partDrawing } : {}) });

// Whether two frames put the same marks on a page.
const sameFrame = (a, b) => a.style === b.style && (a.style !== 'drawing' || a.drawing === b.drawing);

// How far the ink of a frame of lines reaches inward from its outer edge. A drawing's depths differ by side, and are measured
// from the drawing: see main/artwork.
function frameDepth(frame) {
  if (!framed(frame)) return 0;
  return frame.style === 'double' ? frame.weight_pt + DOUBLE_GAP_PT + INNER_LINE_PT : frame.weight_pt;
}

// The least margins, in inches, that keep the words clear of the frame, or null with no frame. `text` is what the margins hold:
//   body_pt, line_height   the text's size and line spacing
//   lineTop_em             how much of the body size a line reaches above its baseline
//   head_pt, headGap_pt    a running head's size (0 where there are none) and how far it stands above the text
function frameRoom(frame, { body_pt, line_height, lineTop_em, head_pt = 0, headGap_pt = 0 }) {
  if (!framed(frame)) return null;
  if (frame.style === 'drawing' && !frame.depths) throw new Error('A drawing’s room is measured from the drawing.');
  const depth = frameDepth(frame);
  const depths = frame.depths ?? { spine: depth, outside: depth, top: depth, bottom: depth };
  const reach = (side) => frame[`${side}_in`] * POINTS_PER_INCH + depths[side];
  // Rounded up to a thousandth of an inch, so that rounding never brings the words closer.
  const inches = (pt) => Math.ceil((pt / POINTS_PER_INCH) * 1000 - 1e-6) / 1000;
  const lineTop = lineTop_em * body_pt;
  // A running head hangs above the text: its gap, the rest of its line below the baseline, and its letters.
  const top = head_pt ? reach('top') + NEAR_GAP_PT + headGap_pt + (body_pt * line_height - lineTop) + HEAD_RISE * head_pt : reach('top') + TEXT_GAP_PT;
  // The page number's baseline is the rest of the bottom margin up from the edge, less the top of its line.
  const folio = (reach('bottom') + NEAR_GAP_PT + lineTop) / (1 - FOOTER_DROP);
  return {
    inside_in: inches(reach('spine') + TEXT_GAP_PT + HANG_EM * body_pt),
    outside_in: inches(reach('outside') + TEXT_GAP_PT + HANG_EM * body_pt),
    top_in: inches(top),
    bottom_in: inches(Math.max(folio, reach('bottom') + TEXT_GAP_PT)),
  };
}

// The lines of a frame of lines on one page, in points from the top left corner of the trimmed page. Each is a path drawn along its middle,
// so half its weight stands to each side: { points: [[x, y], …], closed, weight_pt }. `recto` is a right-hand page.
function frameShapes(frame, { width_in, height_in }, recto) {
  if (!framed(frame) || frame.style === 'drawing') return [];
  const [width, height] = [width_in * POINTS_PER_INCH, height_in * POINTS_PER_INCH];
  const [left_in, right_in] = recto ? [frame.spine_in, frame.outside_in] : [frame.outside_in, frame.spine_in];
  // The corners of a ring whose ink begins `inward` points inside the frame's outer edge.
  const ring = (inward, weight) => {
    const by = inward + weight / 2;
    return [left_in * POINTS_PER_INCH + by, frame.top_in * POINTS_PER_INCH + by, width - right_in * POINTS_PER_INCH - by, height - frame.bottom_in * POINTS_PER_INCH - by];
  };
  const box = (inward, weight) => {
    const [x0, y0, x1, y1] = ring(inward, weight);
    return { points: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], closed: true, weight_pt: weight };
  };
  if (frame.style === 'line') return [box(0, frame.weight_pt)];
  if (frame.style === 'double') return [box(0, frame.weight_pt), box(frame.weight_pt + DOUBLE_GAP_PT, INNER_LINE_PT)];
  const [x0, y0, x1, y1] = ring(0, frame.weight_pt);
  const arm = Math.min(CORNER_PT, (x1 - x0) / 3, (y1 - y0) / 3);
  return [[x0, y0, 1, 1], [x1, y0, -1, 1], [x1, y1, -1, -1], [x0, y1, 1, -1]]
    .map(([x, y, across, down]) => ({ points: [[x, y + down * arm], [x, y], [x + across * arm, y]], closed: false, weight_pt: frame.weight_pt }));
}

module.exports = { FRAME_STYLES, NEAR_GAP_PT, PART_FRAME_STYLES, TEXT_GAP_PT, frameDepth, frameRoom, frameShapes, framed, partFrameOf, sameFrame };
