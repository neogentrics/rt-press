'use strict';
// The cover wrap, paperback and hardcover, as numbers: how wide the spine is, where the back, the spine and the front sit on the one page KDP takes,
// where the type may go and where the barcode goes. KDP's figures are in docs/design/print-rules.md (read from its pages on
// 11 December 2026) and are data here, in inches, measured from the top left of the file's page. Nothing here draws anything.
const { caseSpine, paperbackSpine } = require('./ingram-spine');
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

// --- the other sites (docs/design/print-rules-other-platforms.md) ---
// Lulu's hardcover spine is a table: [up to this many pages, inches].
const LULU_CASE_SPINE = [[84, 0.25], [140, 0.5], [168, 0.625], [194, 0.688], [222, 0.75], [250, 0.813], [278, 0.875], [306, 0.938], [334, 1], [360, 1.063], [388, 1.125], [416, 1.188], [444, 1.25], [472, 1.313], [500, 1.375], [528, 1.438], [556, 1.5], [582, 1.563], [610, 1.625], [638, 1.688], [666, 1.75], [694, 1.813], [722, 1.875], [750, 1.938], [778, 2], [799, 2.063], [800, 2.125]];
const LULU_SPINE = (pages) => pages / 444 + 0.06;

// What a paperback cover takes at each site. `spine` is null where the site's figure isn't published: the width then comes from
// the site's own template, and is asked of the author. `barcode` is null where the site puts its own and wants none.
const SITE_COVERS = {
  kdp: { safe_in: COVER.safe_in, spine: (pages, paper) => (SPINE_PER_PAGE_IN[paper] ? pages * SPINE_PER_PAGE_IN[paper] : null), spine_text_from_pages: COVER.spine_text_from_pages, spine_edge: () => COVER.spine_text_edge_in, barcode: COVER.barcode },
  lulu: { safe_in: 0.5, spine: LULU_SPINE, spine_text_from_pages: 81, spine_edge: () => 0.125, barcode: { ...COVER.barcode, from_spine_in: 0.5, from_trim_in: 0.5 } },
  ingramspark: { safe_in: 0.25, spine: paperbackSpine, spine_text_from_pages: 48, spine_edge: (spine) => (spine >= 0.35 ? 0.0625 : 0.03125), barcode: COVER.barcode },
  bn: { safe_in: 0.125, spine: null, spine_text_from_pages: 80, spine_edge: () => 0.0625, barcode: null },
};
// Lulu's casewrap: the sheet runs 0.75 in past each cover, which is 0.125 in wider and 0.25 in taller than the pages, and bends
// about 0.25 in from the spine. Lulu publishes no full-size formula; this is those figures put together.
const LULU_CASE = { wrap_in: 0.75, wider_in: 0.125, taller_in: 0.25, hinge_in: 0.5, margin_in: 0.5, least_pages: 24, most_pages: 800, barcode: { from_hinge_in: 0.25, from_edge_in: 0.5 } };
// IngramSpark's case laminate, from its File Creation Guide (read on 24 December 2026): the boards are 0.185 in narrower than the
// pages and 0.25 in taller, with a 0.5 in hinge between each board and the spine and 0.625 in folding over every outer edge. A
// cover as it is seen here runs from the spine, so it has the hinge in it.
const INGRAM_CASE = { wrap_in: 0.625, wider_in: 0.5 - 0.185, taller_in: 0.25, hinge_in: 0.5, margin_in: 0.25, least_pages: 18, most_pages: 840, barcode: { from_hinge_in: 0.25, from_edge_in: 0.375 } };
// B&N Press's printed case, front or back, by trim size: the page of each file, from its Print Formatting Guide (read on
// 24 December 2026). The outer edges fold 0.75 in over the boards.
const BN_CASE = {
  wrap_in: 0.75, margin_in: 0.5, least_pages: 18, most_pages: 800,
  pages: {
    '5x8': [5.954, 9.5], '5.5x8.5': [6.454, 10], '5.83x8.27': [6.767, 9.832], '6x9': [6.943, 10.5], '6.14x9.21': [7.079, 10.71],
    '7x10': [7.943, 11.5], '7.5x9.25': [8.442, 10.75], '8x8': [8.943, 9.5], '8x10': [8.943, 11.5], '8.5x8.5': [9.443, 10],
    '8.5x11': [9.443, 12.5], '11x8.5': [11.938, 10.063],
  },
};
// The hardcover each site offers here.
const SITE_CASES = { kdp: CASE, lulu: LULU_CASE, ingramspark: INGRAM_CASE, bn: BN_CASE };

const coverOf = (printer) => SITE_COVERS[printer] ?? SITE_COVERS.kdp;
const caseOf = (printer) => (Object.hasOwn(SITE_CASES, printer) ? SITE_CASES[printer] : CASE);
// Whether the spine's width has to be typed in from the site's template.
const needsSpine = (printer) => coverOf(printer).spine === null;

const round4 = (n) => Math.round(n * 10000) / 10000;
const rect = (x, y, w, h) => ({ x_in: round4(x), y_in: round4(y), width_in: round4(w), height_in: round4(h) });

// The spine's width in inches for a page count, or null where the paper has no figure.
function spineWidth(pages, paper, printer = 'kdp') {
  const { spine } = coverOf(printer);
  if (!spine || !Number.isFinite(pages) || pages <= 0) return null;
  const width = spine(pages, paper);
  return width === null ? null : round4(width);
}

// The wrap for a book: the page, the three panels (each with its bleed counted in the page and not in the panel), the safe areas, the
// space for spine text (null when the book is too short for it) and the barcode's box (null where the site puts its own).
// `spine_in` is the width from the site's template, for a site that publishes no figure.
function wrapFor({ trim, pages, paper, format = 'paperback', printer = 'kdp', spine_in = null }) {
  // B&N Press publishes no spine width and takes the front and back as two files: a hardcover always, and a paperback unless
  // the width from its template is given.
  if (printer === 'bn' && (format === 'hardcover' || !(Number.isFinite(spine_in) && spine_in > 0))) return partsFor({ trim, pages, format });
  if (format === 'hardcover') return caseWrapFor({ trim, pages, paper, printer });
  const site = coverOf(printer);
  const spine = needsSpine(printer) ? (Number.isFinite(spine_in) && spine_in > 0 && Number.isFinite(pages) && pages > 0 ? round4(spine_in) : null) : spineWidth(pages, paper, printer);
  if (spine === null) return null;
  const { width_in: w, height_in: h } = trim;
  const b = COVER.bleed_in;
  const s = site.safe_in;
  const width = round4(b + w + spine + w + b);
  const height = round4(b + h + b);
  const back = rect(b, b, w, h);
  const spineRect = rect(b + w, b, spine, h);
  const front = rect(b + w + spine, b, w, h);
  const edge = site.spine_edge(spine);
  const room = spine - 2 * edge;
  const code = site.barcode;
  return {
    printer,
    width_in: width,
    height_in: height,
    bleed_in: b,
    spine_in: spine,
    pages,
    safe_in: s,
    back,
    spine: spineRect,
    front,
    // Where type may go: inside the trim, and clear of the spine.
    backSafe: rect(b + s, b + s, w - 2 * s, h - 2 * s),
    frontSafe: rect(b + w + spine + s, b + s, w - 2 * s, h - 2 * s),
    spineText: pages >= site.spine_text_from_pages && room > 0 ? rect(b + w + edge, b + s, room, h - 2 * s) : null,
    // The lower right of the back cover, which is where KDP puts its own.
    barcode: code ? rect(b + w - code.from_spine_in - code.width_in, b + h - code.from_trim_in - code.height_in, code.width_in, code.height_in) : null,
  };
}

// A front and a back as two files, for B&N Press. They are laid side by side, back then front, with no spine between, and
// `parts` is the size of each file.
function partsFor({ trim, pages, format }) {
  const hard = format === 'hardcover';
  const page = hard ? BN_CASE.pages[`${trim.width_in}x${trim.height_in}`] : [trim.width_in + COVER.bleed_in, trim.height_in + 2 * COVER.bleed_in];
  if (!page || !Number.isFinite(pages) || pages <= 0 || (hard && (pages < BN_CASE.least_pages || pages > BN_CASE.most_pages))) return null;
  const [W, H] = page.map(round4);
  const b = hard ? BN_CASE.wrap_in : COVER.bleed_in;
  const s = hard ? BN_CASE.margin_in : SITE_COVERS.bn.safe_in;
  const w = round4(W - b);
  const h = round4(H - 2 * b);
  return {
    printer: 'bn',
    ...(hard ? { format } : {}),
    parts: { width_in: W, height_in: H },
    width_in: round4(2 * W),
    height_in: H,
    bleed_in: b,
    spine_in: 0,
    pages,
    safe_in: s,
    back: rect(b, b, w, h),
    spine: rect(W, b, 0, h),
    front: rect(W, b, w, h),
    backSafe: rect(b + s, b + s, w - 2 * s, h - 2 * s),
    frontSafe: rect(W + s, b + s, w - 2 * s, h - 2 * s),
    spineText: null,
    barcode: null,
  };
}

// The same for a hardcover. `bleed_in` is the part that folds over the boards, and `hinges` are the two strips the covers bend at.
function caseWrapFor({ trim, pages, paper, printer }) {
  const made = caseOf(printer);
  if (!made || !Number.isFinite(pages) || pages <= 0) return null;
  let spine = null;
  if (printer === 'lulu') spine = pages >= made.least_pages ? LULU_CASE_SPINE.find(([upTo]) => pages <= upTo)?.[1] ?? null : null;
  else if (printer === 'ingramspark') spine = pages >= made.least_pages && pages <= made.most_pages ? caseSpine(pages, paper) : null;
  else if (CASE.papers.includes(paper)) spine = round4(pages * SPINE_PER_PAGE_IN[paper] + CASE.spine_extra_in);
  if (spine === null) return null;
  const b = made.wrap_in;
  const w = trim.width_in + made.wider_in;
  const h = trim.height_in + made.taller_in;
  const m = made.margin_in;
  const hinge = made.hinge_in;
  const frontX = b + w + spine;
  const site = coverOf(printer);
  const edge = site.spine_edge(spine);
  const code = COVER.barcode;
  return {
    printer,
    format: 'hardcover',
    width_in: round4(b + w + spine + w + b),
    height_in: round4(b + h + b),
    bleed_in: round4(b),
    spine_in: spine,
    pages,
    safe_in: m,
    back: rect(b, b, w, h),
    spine: rect(b + w, b, spine, h),
    front: rect(frontX, b, w, h),
    hinges: [rect(b + w - hinge, b, hinge, h), rect(frontX, b, hinge, h)],
    backSafe: rect(b + m, b + m, w - m - hinge, h - 2 * m),
    frontSafe: rect(frontX + hinge, b + m, w - m - hinge, h - 2 * m),
    spineText: pages >= site.spine_text_from_pages && spine - 2 * edge > 0 ? rect(b + w + edge, b + m, spine - 2 * edge, h - 2 * m) : null,
    barcode: rect(b + w - hinge - made.barcode.from_hinge_in - code.width_in, b + h - made.barcode.from_edge_in - code.height_in, code.width_in, code.height_in),
  };
}

const overlaps = (a, c) => a.x_in < c.x_in + c.width_in && c.x_in < a.x_in + a.width_in && a.y_in < c.y_in + c.height_in && c.y_in < a.y_in + a.height_in;
const inside = (inner, outer) => inner.x_in >= outer.x_in - 1e-6 && inner.y_in >= outer.y_in - 1e-6 && inner.x_in + inner.width_in <= outer.x_in + outer.width_in + 1e-6 && inner.y_in + inner.height_in <= outer.y_in + outer.height_in + 1e-6;

// Where a picture goes in its region, in inches from the region's top left, and how many of its pixels print to the inch.
// 'fill' covers the region and trims what runs over; 'fit' shows all of it. `across` and `down` are -100 to 100: which way it
// is moved within the room it has, 0 being the middle.
function pictureIn(region, pixels, { fit = 'fill', across = 0, down = 0 } = {}) {
  const sides = [region.width_in / pixels.width, region.height_in / pixels.height];
  const scale = fit === 'fit' ? Math.min(...sides) : Math.max(...sides);
  const width_in = pixels.width * scale;
  const height_in = pixels.height * scale;
  const offset = (spare, move) => Math.min(0, spare) + (Math.abs(spare) * (move + 100)) / 200;
  return { width_in, height_in, x_in: offset(region.width_in - width_in, across), y_in: offset(region.height_in - height_in, down), ppi: 1 / scale };
}

module.exports = { pictureIn, CASE, COVER, SPINE_PER_PAGE_IN, caseOf, coverOf, inside, needsSpine, overlaps, spineWidth, wrapFor };
