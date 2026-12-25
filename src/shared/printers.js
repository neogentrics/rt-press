'use strict';
// Each print site's rules, as data, in one shape, so that the settings, the checks and the cover can ask the chosen site and
// never name one. KDP's numbers stay in print-rules.js. The others come from docs/design/print-rules-other-platforms.md, which
// says what was read, when, and what couldn't be. A rule that isn't confirmed is null here (so no check can pass on it) and is
// named in `notChecked`, which the upload checks show. Sizes are inches and pages.
const kdp = require('./print-rules');

const same = (a, b) => Math.abs(a - b) <= 0.005;
const between = (n, [lo, hi]) => n >= lo && n <= hi;
const byPages = (rows, pages) => rows.find(([upTo]) => pages <= upTo)?.[1] ?? null;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// --- what the sites without KDP's table share ---
const listed = (trims, papers, pages) => [{ trims, pages: Object.fromEntries(papers.map((paper) => [paper, pages])) }];
function limitsIn(formats) {
  return (format, width_in, height_in, paper) => {
    const group = (formats[format] ?? []).find((g) => g.trims.some(([w, h]) => same(w, width_in) && same(h, height_in)));
    const range = group?.pages[paper];
    return range ? { min: range[0], max: range[1] } : null;
  };
}
const NO_FILE_RULES = { max_bytes: null, min_text_pt: null, min_line_pt: null, min_grey_percent: null, min_picture_dpi: 300, recommended_picture_dpi: null };
// The inside margin Press sets where a site's own recommendation is narrower than reads well, or where it gives none.
const READABLE_INSIDE_IN = 0.75;
const likeKdp = (pages) => kdp.insideMargin(clamp(pages, 24, 828)) + 0.375;

// --- KDP ---
const KDP = {
  id: 'kdp',
  name: 'KDP',
  formats: kdp.FORMATS,
  custom: kdp.CUSTOM_PAPERBACK,
  isCustomTrim: kdp.isCustomPaperbackTrim,
  pageLimits: kdp.pageLimits,
  bleed: 'outside',
  insideMargin: kdp.insideMargin,
  recommendedInside: () => null,
  automaticInside: likeKdp,
  outsideMargin: kdp.outsideMargin,
  marginPages: [24, 828],
  file: kdp.FILE,
  greyIsAdvice: false,
  lastPageBlank: false,
  notChecked: [],
};

// --- Lulu ---
const LULU_TRIMS = [[4.25, 6.875], [5, 8], [5.5, 8.5], [5.83, 8.27], [6, 9], [6.14, 9.21], [6.63, 10.25], [7, 10], [7.44, 9.68], [7.5, 7.5], [8.27, 11.69], [8.5, 8.5], [8.5, 11], [9, 7], [11, 8.5], [11.69, 8.27]];
const LULU_PAPERS = ['black-white', 'black-cream', 'standard-colour', 'premium-colour'];
const LULU_FORMATS = { paperback: listed(LULU_TRIMS, LULU_PAPERS, [32, 800]), hardcover: listed(LULU_TRIMS, LULU_PAPERS, [24, 800]) };
// What is added to the 0.5 in safety margin at the spine, by page count: [up to this many pages, inches]. Lulu's table says
// "less than 60" and "61 to 150"; 60 itself takes the next row up.
const LULU_GUTTER = [[59, 0], [150, 0.125], [400, 0.5], [600, 0.625], [Infinity, 0.75]];
const LULU_SAFETY_IN = 0.5;
const luluRecommended = (pages) => LULU_SAFETY_IN + byPages(LULU_GUTTER, pages);
const LULU = {
  id: 'lulu',
  name: 'Lulu',
  formats: LULU_FORMATS,
  custom: null,
  isCustomTrim: () => false,
  pageLimits: limitsIn(LULU_FORMATS),
  bleed: 'all',
  insideMargin: () => LULU_SAFETY_IN,
  recommendedInside: luluRecommended,
  automaticInside: (pages) => Math.max(READABLE_INSIDE_IN, luluRecommended(pages)),
  outsideMargin: () => LULU_SAFETY_IN,
  marginPages: [24, 800],
  file: { ...NO_FILE_RULES, min_grey_percent: 20, recommended_picture_dpi: 600 },
  greyIsAdvice: true,
  lastPageBlank: false,
  notChecked: ['which sizes come in hardcover', 'the file size limit', 'the hardcover cover’s full size', 'the barcode box’s size'],
};

// --- IngramSpark: its help pages and spine calculator, read on 24 December 2026 ---
const INGRAM_TRIMS = [[4, 6], [5, 8], [5.25, 8], [5.5, 8.5], [6, 9], [6.14, 9.21], [7, 10], [8, 10], [8.5, 11]];
const INGRAM_PAPERS = kdp.PAPERS;
// Which paper each size comes on, and which sizes come as a case laminate hardcover, as IngramSpark's spine calculator offered
// them on 24 December 2026. The larger sizes have no cream or groundwood, and 5.25 × 8 has no premium colour.
const NO_CREAM = ['black-white', 'standard-colour', 'premium-colour'];
const sizes = (...list) => INGRAM_TRIMS.filter(([w, h]) => list.some((s) => s === `${w}x${h}`));
const INGRAM_LARGE = ['7x10', '8x10', '8.5x11'];
const INGRAM_FORMATS = {
  paperback: [
    ...listed(sizes('4x6', '5x8', '5.5x8.5', '6x9', '6.14x9.21'), INGRAM_PAPERS, [18, 900]),
    ...listed(sizes('5.25x8'), INGRAM_PAPERS.filter((paper) => paper !== 'premium-colour'), [18, 900]),
    ...listed(sizes(...INGRAM_LARGE), NO_CREAM, [18, 900]),
  ],
  hardcover: [...listed(sizes('5x8', '5.5x8.5', '6x9', '6.14x9.21'), INGRAM_PAPERS, [18, 840]), ...listed(sizes(...INGRAM_LARGE), NO_CREAM, [18, 840])],
};
const INGRAM = {
  id: 'ingramspark',
  name: 'IngramSpark',
  formats: INGRAM_FORMATS,
  custom: { width_in: [4, 8.5], height_in: [6, 11] },
  isCustomTrim: (w, h) => between(w, [4, 8.5]) && between(h, [6, 11]),
  pageLimits(format, width_in, height_in, paper) {
    const found = limitsIn(INGRAM_FORMATS)(format, width_in, height_in, paper);
    // A listed size is held to the papers listed for it; only another size is a custom one.
    const known = INGRAM_TRIMS.some(([w, h]) => same(w, width_in) && same(h, height_in));
    if (found || known || format !== 'paperback' || !this.isCustomTrim(width_in, height_in) || !INGRAM_PAPERS.includes(paper)) return found;
    return { min: 18, max: 900 };
  },
  bleed: 'outside',
  insideMargin: () => 0.5,
  recommendedInside: () => null,
  automaticInside: likeKdp,
  outsideMargin: () => 0.5,
  marginPages: [18, 900],
  file: NO_FILE_RULES,
  greyIsAdvice: false,
  lastPageBlank: true,
  notChecked: ['PDF/X-1a and CMYK, which Press doesn’t make', 'the total ink limit', 'the hardcover cover against their template'],
};

// --- Barnes & Noble Press: its Print Formatting Guide and Trim Sizes page, read on 24 December 2026 ---
const BN_TRIMS = [[4, 6], [4.25, 7], [4.37, 7], [5, 8], [5.06, 7.81], [5.25, 8], [5.5, 8.25], [5.5, 8.5], [5.83, 8.27], [6, 9], [6.14, 9.21], [7, 10], [7.5, 9.25], [8, 8], [8, 10], [8.25, 11], [8.268, 11.693], [8.5, 8.5], [8.5, 11]];
// Cream paper and premium colour come only in some sizes, there is no groundwood, 11 × 8.5 is premium colour only, and only
// some sizes are made in hardcover.
const BN_CREAM = ['4x6', '4.25x7', '5x8', '5.25x8', '5.5x8.25', '5.5x8.5', '5.83x8.27', '6x9', '6.14x9.21'];
const BN_PREMIUM = ['4x6', '4.25x7', '5x8', '5.5x8.25', '5.5x8.5', '6x9', '6.14x9.21', '7x10', '7.5x9.25', '8x8', '8x10', '8.5x8.5', '8.5x11'];
const BN_HARD = ['5x8', '5.5x8.5', '5.83x8.27', '6x9', '6.14x9.21', '7x10', '7.5x9.25', '8x8', '8x10', '8.5x8.5', '8.5x11', '11x8.5'];
const bnPapers = (size) => ['black-white', ...(BN_CREAM.includes(size) ? ['black-cream'] : []), 'standard-colour', ...(BN_PREMIUM.includes(size) ? ['premium-colour'] : [])];
const bnSizes = (keep = () => true) => [
  ...BN_TRIMS.filter(([w, h]) => keep(`${w}x${h}`)).flatMap(([w, h]) => listed([[w, h]], bnPapers(`${w}x${h}`), [18, 800])),
  ...(keep('11x8.5') ? listed([[11, 8.5]], ['premium-colour'], [18, 400]) : []),
];
const BN_FORMATS = { paperback: bnSizes(), hardcover: bnSizes((size) => BN_HARD.includes(size)) };
const BN = {
  id: 'bn',
  name: 'B&N Press',
  formats: BN_FORMATS,
  custom: null,
  isCustomTrim: () => false,
  pageLimits: limitsIn(BN_FORMATS),
  bleed: 'outside',
  // Its guide's standard setting is 0.75 in inside and 0.5 in elsewhere. Type set at 0.75 can hang a punctuation mark a little
  // past it, so 0.75 is the recommendation and 0.5, its narrowest figure, the limit.
  insideMargin: () => 0.5,
  recommendedInside: () => 0.75,
  automaticInside: likeKdp,
  outsideMargin: () => 0.5,
  marginPages: [18, 800],
  file: NO_FILE_RULES,
  greyIsAdvice: false,
  lastPageBlank: false,
  notChecked: ['the bleed', 'the spine width: take it from their template'],
};

const PRINTERS = { kdp: KDP, lulu: LULU, ingramspark: INGRAM, bn: BN };
const PRINTER_IDS = Object.keys(PRINTERS);
const printerOf = (id) => PRINTERS[id] ?? KDP;

// The page's size for a site: with bleed, on the outside edge, top and bottom, or on all four edges.
function pageSize(id, width_in, height_in, bleed) {
  const b = bleed ? kdp.BLEED_IN : 0;
  return { width_in: width_in + (printerOf(id).bleed === 'all' ? 2 * b : b), height_in: height_in + 2 * b };
}

module.exports = { PRINTERS, PRINTER_IDS, pageSize, printerOf };
