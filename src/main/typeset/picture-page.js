'use strict';
// A picture book's page: a picture, words or both, laid out as the writer chose for that page. It gives the typesetter one
// page, or two for a picture across facing pages. Sizes here are inches unless a name says points.
const GAP_PT = 12; // between a picture and the words under or over it
const PANEL_PT = 9; // inside a panel behind words on a picture
const LEAST_PICTURE_PT = 72; // words that leave a picture less than this are said, not squeezed
const LEAST_COLUMN_PT = 90; // beside a picture, words get at least this much across
const TALLEST_WRAPPED = 0.65; // a picture with words around it takes no more of the page's height than this

// Covers a shape with a picture without stretching it, keeping the writer's chosen point as near the middle as the edges allow.
const PICTURE_HELPERS = `#let pb-cover(path, iw, ih, fx, fy) = layout(room => {
  let k = calc.max(room.width / iw, room.height / ih)
  let (w, h) = (iw * k, ih * k)
  let dx = calc.min(calc.max(w * fx - room.width / 2, 0pt), w - room.width)
  let dy = calc.min(calc.max(h * fy - room.height / 2, 0pt), h - room.height)
  box(width: room.width, height: room.height, clip: true, place(top + left, dx: -dx, dy: -dy, image(path, width: w, height: h)))
})

// Words around a picture: Typst wraps no text of its own, so the words are given one by one. As many as stand beside the picture
// are set in the narrow column and the rest across the page under it. \`items\` are paragraphs, \`(true, (word, …))\`, and whole
// blocks, \`(false, (block,))\`. Lines are filled first to last, so the first words of a paragraph break as the whole of it does.
#let pb-take(items, n, rest) = {
  let out = ()
  let left = n
  for (flows, words) in items {
    let here = calc.min(left, words.len())
    let part = if rest { words.slice(here) } else { words.slice(0, here) }
    left -= here
    if part.len() > 0 { out.push((flows, part)) }
  }
  out
}
#let pb-set(items, width) = block(width: width, {
  set par(first-line-indent: 0pt, justify: false, spacing: 0.6em)
  set text(hyphenate: false)
  for (flows, words) in items { if flows { par(words.join()) } else { words.join() } }
})`;

const DEFAULT_BOX = { x: 0.1, y: 0.7, width: 0.8, panel: 'none' };
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// Returns the pages, each a `#page(...)[...]`. `words` is the page's text already set; `mark` and `markEnd` go on the first and
// last page. `note` is told what had to be moved.
function picturePages({ section, theme, bleed_in, edges, file, words, flow = [], mark, markEnd, str, note }) {
  const { width_in: W, height_in: H } = theme.trim;
  const m = theme.margins;
  const b = bleed_in;
  const name = section.title || section.id;
  const inch = (n) => `${Math.round(n * 10000) / 10000}in`;
  const focus = { x: section.focus?.x ?? 0.5, y: section.focus?.y ?? 0.5 };
  const covering = () => `pb-cover(${str(file)}, ${section.image.width}, ${section.image.height}, ${focus.x}, ${focus.y})`;
  const whole = () => `image(${str(file)}, width: 100%, height: 100%, fit: "contain")`;
  const bled = section.fit === 'bleed';
  // Where only the outside bleeds, the bleed on the spine side is cut off afterwards: it is on the left of a right-hand page.
  const outside = edges !== 'all';
  const bledWidth = inch(W + (outside ? b : 2 * b));
  const sheet = `background: context place(top + left, dx: ${outside ? `if calc.odd(here().page()) { ${inch(b)} } else { 0in }` : '0in'}, box(width: ${bledWidth}, height: ${inch(H + 2 * b)}, ${file && bled ? covering() : '[]'}))`;
  const page = (args, inside) => `#page(header: none, footer: none${args ? `, ${args}` : ''})[\n${inside}\n]`;
  const block = (width, extra = '') => `block(width: ${width}${extra}, {\n  set par(first-line-indent: 0pt, justify: false, spacing: 0.6em)\n  set text(hyphenate: false)\n  [${words}]\n})`;
  const tooMany = str(`The words on “${name}” don’t fit on the page. Use fewer words or smaller text.`);
  const left = `let near = if calc.odd(here().page()) { ${inch(m.inside_in)} } else { ${inch(m.outside_in)} }`;

  switch (section.layout) {
    case 'picture-only':
      return [bled ? page(`margin: 0pt, ${sheet}`, `${mark}\n${markEnd}`) : page('', `${mark}\n${markEnd}\n#align(center + horizon, ${whole()})`)];
    case 'words-only':
      return [page('', `${mark}\n${markEnd}\n#context layout(room => {
  let words = ${block('room.width')}
  if measure(words, width: room.width).height > room.height { panic(${tooMany}) }
  block(width: room.width, height: room.height, place(left + horizon, words))
})`)];
    case 'words-below':
    case 'words-above': {
      const below = section.layout === 'words-below';
      // To the edge, the picture runs off the three outer edges on its side; otherwise it is whole above or under the words.
      const picture = bled
        ? `place(top + left, dx: -(near + ${outside ? `if calc.odd(here().page()) { 0in } else { ${inch(b)} }` : inch(b)}), dy: ${below ? `-${inch(m.top_in + b)}` : `tall + ${GAP_PT}pt`}, box(width: ${bledWidth}, height: room.height - tall - ${GAP_PT}pt + ${inch((below ? m.top_in : m.bottom_in) + b)}, ${covering()}))`
        : `place(top + left, dy: ${below ? '0pt' : `tall + ${GAP_PT}pt`}, box(width: room.width, height: room.height - tall - ${GAP_PT}pt, ${whole()}))`;
      return [page('', `${mark}\n${markEnd}\n#context layout(room => {
  let words = ${block('room.width')}
  let tall = measure(words, width: room.width).height
  if room.height - tall - ${GAP_PT}pt < ${LEAST_PICTURE_PT}pt { panic(${tooMany}) }
  ${left}
  block(width: room.width, height: room.height, {
    ${picture}
    place(${below ? 'bottom' : 'top'} + left, words)
  })
})`)];
    }
    case 'words-around': {
      // The picture stands at one side at the top, its inner edge where the box says, measured from that edge of the page. To the
      // edge, it runs off the top and that side; otherwise it is whole inside the margins.
      const box = section.box ?? { x: 0, width: 0.55 };
      const onRight = box.x + box.width / 2 > 0.5;
      const reach = inch(clamp(box.width, 0.25, 0.8) * W);
      const margin = `if calc.odd(here().page()) == ${onRight} { ${inch(m.outside_in)} } else { ${inch(m.inside_in)} }`;
      // Where only the outside bleeds, there is none on the spine side.
      const sideBleed = outside ? `if calc.odd(here().page()) == ${onRight} { ${inch(b)} } else { 0in }` : inch(b);
      const ratio = `${section.image.height} / ${section.image.width}`;
      const shape = bled
        ? `let across = calc.min(${reach} - side, room.width - ${LEAST_COLUMN_PT + GAP_PT}pt)
  let bleedx = ${sideBleed}
  let full = across + side + bleedx
  let high = calc.max(calc.min(full * ${ratio}, ${inch(TALLEST_WRAPPED * H + b)}), ${inch(m.top_in + b)} + ${LEAST_PICTURE_PT}pt)
  let tall = high - ${inch(m.top_in + b)}
  let picture = place(top + left, dx: ${onRight ? 'room.width - across' : '-(side + bleedx)'}, dy: -${inch(m.top_in + b)}, box(width: full, height: high, ${covering()}))`
        : `let across = calc.min(${reach}, room.width - ${LEAST_COLUMN_PT + GAP_PT}pt)
  let tall = calc.min(across * ${ratio}, ${TALLEST_WRAPPED} * room.height)
  across = tall / (${ratio})
  let picture = place(top + left, dx: ${onRight ? 'room.width - across' : '0pt'}, box(width: across, height: tall, ${whole()}))`;
      return [page('', `${mark}\n${markEnd}\n#context layout(room => {
  let items = (${flow.join(',\n    ')}${flow.length ? ',' : ''})
  let side = ${margin}
  ${shape}
  let narrow = room.width - across - ${GAP_PT}pt
  let lead = par.leading.to-absolute()
  let line = measure(pb-set(((true, ([x],)),), narrow)).height + lead
  // The most words whose lines start beside the picture.
  let total = items.fold(0, (sum, item) => sum + item.at(1).len())
  let (lo, hi) = (0, total)
  while lo < hi {
    let mid = calc.quo(lo + hi + 1, 2)
    if measure(pb-set(pb-take(items, mid, false), narrow)).height < tall + line { lo = mid } else { hi = mid - 1 }
  }
  let beside = pb-set(pb-take(items, lo, false), narrow)
  let under = pb-take(items, lo, true)
  let first = if lo > 0 { measure(beside).height } else { 0pt }
  // A paragraph cut in two keeps the space between its lines; a new paragraph keeps the space between paragraphs.
  let count = 0
  let between = lead
  for (flows, words) in items { count += words.len(); if count == lo { between = 0.6em.to-absolute() } }
  let next = calc.max(first + between, tall + ${GAP_PT}pt)
  let end = if under.len() > 0 { next + measure(pb-set(under, room.width)).height } else { first }
  if end > room.height { panic(${tooMany}) }
  block(width: room.width, height: room.height, {
    picture
    if lo > 0 { place(top + left, dx: ${onRight ? '0pt' : `across + ${GAP_PT}pt`}, beside) }
    if under.len() > 0 { place(top + left, dy: next, pb-set(under, room.width)) }
  })
})`)];
    }
    case 'words-on-picture':
    case 'spread': {
      const spread = section.layout === 'spread';
      const box = { ...DEFAULT_BOX, ...section.box };
      // The box is given across the trim page, or across both pages of a spread. It stays on one side of the fold and clear of
      // the edges; the wider of the two side margins is kept on both sides, so it holds on either hand.
      const across = spread ? 2 * W : W;
      const wanted = { x: box.x * across, width: box.width * across };
      const right = spread && wanted.x + wanted.width / 2 >= W;
      const safe = Math.max(m.inside_in, m.outside_in);
      const width = Math.min(wanted.width, W - 2 * safe);
      const local = wanted.x - (right ? W : 0);
      const x = clamp(local, safe, W - safe - width);
      if (words && (Math.abs(x - local) > 0.01 || wanted.width - width > 0.01)) note(`The words on “${name}” were moved in from the edge or the fold.`);
      const fill = box.panel === 'light' ? ', fill: white' : box.panel === 'dark' ? ', fill: black' : '';
      const inset = fill ? `, inset: ${PANEL_PT}pt` : '';
      const text = box.panel === 'dark' ? block(inch(width), `${fill}${inset}`).replace('{\n', '{\n  set text(fill: white)\n') : block(inch(width), `${fill}${inset}`);
      const placed = words ? `#context layout(room => {
  let words = ${text}
  let tall = measure(words, width: ${inch(width)}).height
  if tall > room.height - ${inch(m.top_in + m.bottom_in)} { panic(${tooMany}) }
  let y = calc.min(calc.max(${inch(box.y * H)}, ${inch(m.top_in)}), room.height - ${inch(m.bottom_in)} - tall)
  place(top + left, dx: ${inch(x)}, dy: y, words)
})` : '';
      if (!spread) {
        const contained = bled ? '' : `#place(top + left, dx: ${inch(safe)}, dy: ${inch(m.top_in)}, box(width: ${inch(W - 2 * safe)}, height: ${inch(H - m.top_in - m.bottom_in)}, ${whole()}))\n`;
        return [page(`margin: 0pt${bled ? `, ${sheet}` : ''}`, `${mark}\n${markEnd}\n${contained}${placed}`)];
      }
      // One picture over both pages: each page shows its half, the outer bleeds included.
      return [false, true].map((second) => page(
        `margin: 0pt, background: place(top + left, dx: ${second ? inch(-W) : '0in'}, box(width: ${inch(2 * W + 2 * b)}, height: ${inch(H + 2 * b)}, ${covering()}))`,
        [second ? '' : mark, second === right ? placed : '', second ? markEnd : ''].filter(Boolean).join('\n'),
      ));
    }
    default:
      throw new Error(`RT Press can’t set a page laid out as “${section.layout}”.`);
  }
}

module.exports = { PICTURE_HELPERS, picturePages };
