'use strict';
// The cover wrap's checks, in the same shape as the interior's: each has an id, a title, whether it passed, a one-line summary, and
// `advice` where it is only a thing to look at. Pure: it reads the numbers the build measured and what was chosen, never a file.
// The rules are in docs/design/print-rules.md (KDP: covers) and print-rules-other-platforms.md.
const { COVER, caseOf, coverOf, pictureIn } = require('../../shared/cover-wrap');
const { printerOf } = require('../../shared/printers');
const { normalizeIsbn } = require('../../shared/barcode');

const PAPER_NAMES = { 'black-white': 'white paper', 'black-cream': 'cream paper', 'black-groundwood': 'groundwood paper', 'standard-colour': 'standard colour paper', 'premium-colour': 'premium colour paper' };
const MIN_PPI = 300;
// What each picture's checks are called, whole, so that each can be translated whole.
const ART_TITLES = {
  wrap: { read: 'The wrap art is a picture Press can read', sharp: 'The wrap art is sharp enough', fits: 'The wrap art fits the shape', unread: 'the wrap art isn’t a PNG or a JPEG' },
  front: { read: 'The front art is a picture Press can read', sharp: 'The front art is sharp enough', fits: 'The front art fits the shape', unread: 'the front art isn’t a PNG or a JPEG' },
  back: { read: 'The back art is a picture Press can read', sharp: 'The back art is sharp enough', fits: 'The back art fits the shape', unread: 'the back art isn’t a PNG or a JPEG' },
  photo: { read: 'The author’s photo is a picture Press can read', sharp: 'The author’s photo is sharp enough', fits: 'The author’s photo fits its square', unread: 'the author’s photo isn’t a PNG or a JPEG' },
  logo: { read: 'The logo is a picture Press can read', sharp: 'The logo is sharp enough', fits: 'The logo fits its space', unread: 'the logo isn’t a PNG or a JPEG' },
};
const inch = (n) => `${Math.round(n * 1000) / 1000} in`;

// art: { mode, regions: [{ name, width_in, height_in, pixels: { width, height } | null }] } where each region is what a picture is
// asked to fill. fits: what the typesetter measured, [{ name, size, room }]. bytes: the size of the finished file.
function coverChecks({ wrap, paper, design, art, fits = [], isbn = '', blurb = '', bytes = 0 }) {
  const results = [];
  const check = (id, title, ok, summary, advice = false) => results.push({ id, title, ok, summary, ...(advice && ok ? { advice: true } : {}) });

  const hard = wrap.format === 'hardcover';
  const site = printerOf(wrap.printer);
  const figures = coverOf(site.id);
  const code = figures.barcode;
  check('wrap-size', 'The page is the whole wrap', true, hard
    ? `${inch(wrap.width_in)} × ${inch(wrap.height_in)}: the back, the spine and the front, with ${inch(wrap.bleed_in)} all round to fold over the boards`
    : `${inch(wrap.width_in)} × ${inch(wrap.height_in)}: 0.125 in of bleed, the back, the spine, the front and 0.125 in of bleed`);
  check('spine', 'The spine fits the page count', true, `${inch(wrap.spine_in)} for ${wrap.pages} pages on ${PAPER_NAMES[paper] ?? paper}`);

  // The pictures.
  if (art.mode === 'none') check('art', 'The cover has art', true, 'no art: the cover is the colour you chose, with type', true);
  for (const region of art.regions ?? []) {
    if (!region.pixels) {
      check(`art-${region.name}`, ART_TITLES[region.name].read, false, ART_TITLES[region.name].unread);
      continue;
    }
    // Where the picture goes, filling its region or shown whole, says how much of it is cut off and how far it is enlarged.
    const placed = pictureIn(region, region.pixels, region.how);
    const cropped = 1 - Math.min(1, region.width_in / placed.width_in) * Math.min(1, region.height_in / placed.height_in);
    const actual = Math.round(placed.ppi);
    check(`art-${region.name}-ppi`, ART_TITLES[region.name].sharp, actual >= MIN_PPI, actual >= MIN_PPI ? `${actual} pixels per inch over ${inch(Math.min(region.width_in, placed.width_in))} × ${inch(Math.min(region.height_in, placed.height_in))}` : `${actual} pixels per inch over ${inch(Math.min(region.width_in, placed.width_in))} × ${inch(Math.min(region.height_in, placed.height_in))}; ${MIN_PPI} is wanted`);
    const trimmed = Math.round(cropped * 100);
    check(`art-${region.name}-fit`, ART_TITLES[region.name].fits, true, region.how?.fit === 'fit' ? 'the whole picture shows, with the background colour around it' : trimmed > 5 ? `${trimmed}% of the picture is cut off to fit` : 'it fits the shape, with no more than 5% cut off', trimmed > 5);
  }

  // Type: each piece fits the room KDP leaves for it.
  const names = { 'front-title': 'The title fits the front', 'front-author': 'The author’s name fits the front', 'back-blurb': 'The back-cover words fit the back', 'back-bio': 'The author’s biography fits beside the photo', spine: 'The spine text fits the spine' };
  for (const fit of fits) {
    const ok = fit.size <= fit.room + 1e-6;
    check(`fit-${fit.name}`, names[fit.name] ?? fit.name, ok, ok ? `${inch(fit.size)} of ${inch(fit.room)}` : `${inch(fit.size)} is more than the ${inch(fit.room)} there is inside the safe area`);
  }
  if (wrap.parts) check('spine-text', 'Spine text only on a book long enough', true, `${site.name} takes the front and back as two files and makes the spine on its own site`, true);
  else check('spine-text', 'Spine text only on a book long enough', true, wrap.spineText ? (design.spine_text ? 'the spine has the title and the author' : 'the spine is left plain') : `${wrap.pages} pages is too few: ${site.name} wants spine text only from ${figures.spine_text_from_pages} pages, so the spine is left plain`, !wrap.spineText);
  check('safe-area', 'Type stays inside the safe area', fits.every((f) => f.size <= f.room + 1e-6), hard ? `${wrap.safe_in} in inside the cover’s edges and clear of the spine and its hinges` : `${wrap.safe_in} in inside the trim and clear of the spine`);
  if (String(blurb).trim() === '') check('blurb', 'The back cover has words', true, 'no back-cover words yet', true);

  // The barcode. A site that puts its own on the cover wants none from the file.
  const given = String(isbn).trim();
  if (!code) check('barcode', 'The barcode space is clear', true, `${site.name} puts its own barcode on the cover, so none is drawn`, true);
  else if (!given) check('barcode', 'The barcode space is clear', true, `no ISBN given: the space is left clear and ${site.name} places its own barcode there`, true);
  else if (!normalizeIsbn(given)) check('barcode', 'The ISBN makes a barcode', false, 'that isn’t a valid ISBN: check the digits');
  else if (hard) check('barcode', 'The barcode is clear of the hinge and the cover’s edge', true, `${code.width_in} × ${code.height_in} in, on white, ${caseOf(site.id).barcode.from_hinge_in} in from the hinge and ${caseOf(site.id).barcode.from_edge_in} in from the bottom of the cover`);
  else check('barcode', 'The barcode is clear of the spine and the trim', true, `${code.width_in} × ${code.height_in} in, on white, ${code.from_spine_in} in from the spine and the trim`);

  if (site.id === 'kdp') {
    check('size', 'The file is within KDP’s size', bytes <= COVER.max_bytes, `${(bytes / 1048576).toFixed(bytes < 1048576 ? 2 : 1)} MB of ${COVER.max_bytes / 1048576} MB`);
    // Press does not convert colours, and says so.
    check('colour', 'Colours', true, 'the file is set in RGB colours; KDP’s guide asks for CMYK pictures and Press does not convert them yet', true);
  } else {
    // What Press could not confirm for a site is said, not passed.
    if (site.notChecked.length) results.push({ id: 'not-checked', title: `Not checked for ${site.name}`, ok: true, advice: true, summary: site.notChecked.join('; '), parts: [...site.notChecked] });
    check('colour', 'Colours', true, 'the file is set in RGB colours and Press does not convert them to CMYK', true);
  }
  return results;
}

module.exports = { ART_TITLES, coverChecks };
