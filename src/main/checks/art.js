'use strict';
// The checks for a book's art pages that a finished file alone can't answer: whether a picture reaches the edge without the bleed that
// lets it. (How many pixels per inch a picture has is read from the finished file by the checks of the file itself.) Pure: it reads
// the book's art sections and where each page landed. Same shape as the other checks (id, title, ok, summary, pages, findings).
const { holdsPicture } = require('../../shared/book-model');

// The inches a picture is fitted to, and how: to the edge it covers the page and its bleed; inside the margins it is shown whole.
function printedSize({ section, trim, margins, bleed_in }) {
  if (section.fit === 'bleed') return { width_in: trim.width_in + 2 * bleed_in, height_in: trim.height_in + 2 * bleed_in, cover: true };
  return { width_in: trim.width_in - margins.inside_in - margins.outside_in, height_in: trim.height_in - margins.top_in - margins.bottom_in, cover: false };
}

// How many pixels per inch the picture has where it is printed: covering a shape, the side that must stretch most sets it; shown
// whole, the side that fills its room.
function pixelsPerInch(image, size) {
  const across = image.width / size.width_in;
  const down = image.height / size.height_in;
  return Math.round(size.cover ? Math.min(across, down) : Math.max(across, down));
}

function artChecks({ book, bleed_in, units = [] }) {
  const arts = book.sections.filter(holdsPicture);
  if (!arts.length) return [];
  const startOf = new Map(units.map((u) => [u.id, u.page]));
  const at = (section) => startOf.get(section.id) ?? null;
  const listed = (findings) => [...new Set(findings.map((f) => f.page).filter(Boolean))].sort((a, b) => a - b);
  const results = [];

  const bare = arts.filter((s) => (s.fit === 'bleed' || s.layout === 'spread') && !(bleed_in > 0));
  results.push({
    id: 'art-bleed',
    title: 'Pictures that reach the edge have bleed',
    ok: bare.length === 0,
    house: true,
    summary: bare.length ? 'a picture reaches the edge of the page and Bleed is off: turn Bleed on, or set the picture inside the margins' : 'every picture to the edge has the bleed it needs',
    pages: listed(bare.map((s) => ({ page: at(s) }))),
    findings: bare.map((s) => ({ page: at(s), message: s.title || s.image.name })),
  });

  return results;
}

module.exports = { artChecks, pixelsPerInch, printedSize };
