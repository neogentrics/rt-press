'use strict';
// The cover wrap, paperback and hardcover, as numbers: how wide the spine is, where the back, the spine and the front sit on the one page KDP takes,
// where the type may go and where the barcode goes. KDP's figures are in docs/design/print-rules.md (read from its pages on
// 11 December 2026) and are data here, in inches, measured from the top left of the file's page. Nothing here draws anything.
const { BLEED_IN } = require('./print-rules');

// The spine's width for each page, by paper. KDP's standard-colour paper has two figures (0.002252 on the cover page and 0.002347
// on the page where the file is submitted): the larger is taken, so spine text is never set wider than the spine.
const SPINE_PER_PAGE_IN = {
  'black-white': 0.002252,
  'black-cream': 0.0025,
  'black-groundwood': 0.00235,
  'standard-colour': 0.002347,
  'premium-colour': 0.002347,
};

const COVER = {
  bleed_in: BLEED_IN,
  // Type and the pictures that matter stay this far inside the trim, and this far from the spine.
  safe_in: 0.125,
  // KDP's cover page says both "at least 79" and "more than 79" pages for spine text; Press takes the stricter, 80.
  spine_text_from_pages: 80,
  spine_text_edge_in: 0.0625,
  // The barcode's white box: KDP suggests 2 × 1.2 in, takes 1.4 × 0.8 in at least, and wants it 0.25 in from the spine and the trim.
  barcode: { width_in: 2, height_in: 1.2, least_width_in: 1.4, least_height_in: 0.8, from_spine_in: 0.25, from_trim_in: 0.25 },
  max_bytes: 40 * 1024 * 1024,
};

// A hardcover's case wrap. KDP's help page doesn't give the spine or the size of the boards, so these are read off KDP's cover
// calculator (16 December 2026; the readings are in test/cover-wrap.test.cjs). They are millimetres underneath. The help page gives the
// wrap as "0.51 in (15 mm)"; 15 mm is 0.591 in, which is what the calculator makes.
const MM = 1 / 25.4;
const CASE = {
  wrap_in: 15 * MM,
  // Each cover as it is seen is this much larger than the trim. The width runs from the spine, so it has the hinge in it.
  wider_in: 5 * MM,
  taller_in: 6 * MM,
  // Added to what the same pages measure in a paperback.
  spine_extra_in: 4.8 * MM,
  // No type between the spine and this far from it. The calculator draws 10 mm and the help page says 0.4 in: the wider is taken.
  hinge_in: 0.4,
  margin_in: 0.125,
  papers: ['black-white', 'black-cream', 'premium-colour'],
  least_pages: 75,
  most_pages: 550,
  barcode: { from_hinge_in: 0.25, from_edge_in: 0.375 },
};

const round4 = (n) => Math.round(n * 10000) / 10000;
const rect = (x, y, w, h) => ({ x_in: round4(x), y_in: round4(y), width_in: round4(w), height_in: round4(h) });

// The spine's width in inches for a page count, or null where the paper has no figure.
function spineWidth(pages, paper) {
  const per = SPINE_PER_PAGE_IN[paper];
  return per && Number.isFinite(pages) && pages > 0 ? round4(pages * per) : null;
}

// The wrap for a book: the page, the three panels (each with its bleed counted in the page and not in the panel), the safe areas, the
// space for spine text (null when the book is too short for it) and the barcode's box.
function wrapFor({ trim, pages, paper, format = 'paperback' }) {
  if (format === 'hardcover') return caseWrapFor({ trim, pages, paper });
  const spine = spineWidth(pages, paper);
  if (spine === null) return null;
  const { width_in: w, height_in: h } = trim;
  const b = COVER.bleed_in;
  const s = COVER.safe_in;
  const width = round4(b + w + spine + w + b);
  const height = round4(b + h + b);
  const back = rect(b, b, w, h);
  const spineRect = rect(b + w, b, spine, h);
  const front = rect(b + w + spine, b, w, h);
  const room = spine - 2 * COVER.spine_text_edge_in;
  const code = COVER.barcode;
  return {
    width_in: width,
    height_in: height,
    bleed_in: b,
    spine_in: spine,
    pages,
    back,
    spine: spineRect,
    front,
    // Where type may go: inside the trim, and clear of the spine.
    backSafe: rect(b + s, b + s, w - 2 * s, h - 2 * s),
    frontSafe: rect(b + w + spine + s, b + s, w - 2 * s, h - 2 * s),
    spineText: pages >= COVER.spine_text_from_pages && room > 0 ? rect(b + w + COVER.spine_text_edge_in, b + s, room, h - 2 * s) : null,
    // The lower right of the back cover, which is where KDP puts its own.
    barcode: rect(b + w - code.from_spine_in - code.width_in, b + h - code.from_trim_in - code.height_in, code.width_in, code.height_in),
  };
}

// The same for a hardcover. `bleed_in` is the part that folds over the boards, and `hinges` are the two strips the covers bend at.
function caseWrapFor({ trim, pages, paper }) {
  const paperback = CASE.papers.includes(paper) && Number.isFinite(pages) && pages > 0 ? pages * SPINE_PER_PAGE_IN[paper] : null;
  if (paperback === null) return null;
  const spine = round4(paperback + CASE.spine_extra_in);
  const b = CASE.wrap_in;
  const w = trim.width_in + CASE.wider_in;
  const h = trim.height_in + CASE.taller_in;
  const m = CASE.margin_in;
  const hinge = CASE.hinge_in;
  const frontX = b + w + spine;
  const edge = COVER.spine_text_edge_in;
  const code = COVER.barcode;
  return {
    format: 'hardcover',
    width_in: round4(b + w + spine + w + b),
    height_in: round4(b + h + b),
    bleed_in: round4(b),
    spine_in: spine,
    pages,
    back: rect(b, b, w, h),
    spine: rect(b + w, b, spine, h),
    front: rect(frontX, b, w, h),
    hinges: [rect(b + w - hinge, b, hinge, h), rect(frontX, b, hinge, h)],
    backSafe: rect(b + m, b + m, w - m - hinge, h - 2 * m),
    frontSafe: rect(frontX + hinge, b + m, w - m - hinge, h - 2 * m),
    spineText: pages >= COVER.spine_text_from_pages ? rect(b + w + edge, b + m, spine - 2 * edge, h - 2 * m) : null,
    barcode: rect(b + w - hinge - CASE.barcode.from_hinge_in - code.width_in, b + h - CASE.barcode.from_edge_in - code.height_in, code.width_in, code.height_in),
  };
}

const overlaps = (a, c) => a.x_in < c.x_in + c.width_in && c.x_in < a.x_in + a.width_in && a.y_in < c.y_in + c.height_in && c.y_in < a.y_in + a.height_in;
const inside = (inner, outer) => inner.x_in >= outer.x_in - 1e-6 && inner.y_in >= outer.y_in - 1e-6 && inner.x_in + inner.width_in <= outer.x_in + outer.width_in + 1e-6 && inner.y_in + inner.height_in <= outer.y_in + outer.height_in + 1e-6;

module.exports = { CASE, COVER, SPINE_PER_PAGE_IN, inside, overlaps, spineWidth, wrapFor };
