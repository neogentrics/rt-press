'use strict';
// The cover wrap, written out as one Typst document: one page the size of the whole wrap, with the art, the type and the barcode
// placed on it in inches from its top left. The geometry is shared/cover-wrap.js; this only draws it. With `template` it draws no
// book at all, only the guides an illustrator paints to; with `guides` the same guides are laid over the cover, to look at.
const { eanBars } = require('../../shared/barcode');
const { pictureIn } = require('../../shared/cover-wrap');
const { str } = require('./typst-source');

const round = (n) => Math.round(n * 1000) / 1000;
const inch = (n) => `${round(n)}in`;
const pt = (n) => `${round(n)}pt`;
const rgb = (hex) => `rgb(${str(hex)})`;
const family = (name, map) => str(map[name] ?? name);

// The question asked of the finished document: how big each piece of type came out, and how much room it had.
const FIT_QUESTION = 'query(<cover-fit>).map(m => m.value)';

// A rectangle of the page, in inches, as a placed Typst box.
const at = (rect, content) => `#place(top + left, dx: ${inch(rect.x_in)}, dy: ${inch(rect.y_in)}, ${content})`;

// What a piece of type measures, so the window can say when it doesn't fit its room (a title too long for the front, a blurb too long
// for the back). `width` and `room` are in inches.
// `axis` is the way it must fit: a block's height, or a line's length (the spine's title runs along it).
const fit = (name, width, room, body, axis = 'height') => `#context { let m = measure(width: ${inch(width)}, ${body}); [#metadata((name: ${str(name)}, size: m.${axis}.pt() / 72, room: ${round(room)})) <cover-fit>] }`;

// The paragraphs of a blurb: blank lines divide them, a single line break stays a line break.
const paragraphs = (text) => String(text ?? '').split(/\r?\n\s*\r?\n/).map((p) => p.replace(/\s*\r?\n\s*/g, ' ').trim()).filter(Boolean);

function barcodeShapes(code, box, face) {
  const bars = eanBars(code);
  if (!bars) return '';
  // 95 modules with a quiet zone of 11 before and 7 after, as wide as the box allows, at most 1.3 times the nominal 0.33 mm module.
  const quiet = { before: 11, after: 7 };
  const total = 95 + quiet.before + quiet.after;
  const module = Math.min(0.0130 * 1.3, (box.width_in - 0.1) / total);
  const width = total * module;
  const x0 = box.x_in + (box.width_in - width) / 2 + quiet.before * module;
  const height = Math.min(0.9 * (module / 0.013), box.height_in - 0.3);
  const top = box.y_in + 0.1;
  const rects = [];
  for (let i = 0; i < bars.modules.length;) {
    if (bars.modules[i] !== '1') { i += 1; continue; }
    let run = i;
    while (bars.modules[run] === '1') run += 1;
    // The guard bars reach below the others, as the standard has them.
    const guard = i < 3 || (i >= 45 && i < 50) || i >= 92;
    rects.push(`place(top + left, dx: ${inch(x0 + i * module)}, dy: ${inch(top)}, rect(width: ${inch((run - i) * module)}, height: ${inch(height + (guard ? 0.05 : 0))}, fill: black, stroke: none))`);
    i = run;
  }
  const digitSize = Math.max(7, module * 72 * 7);
  const digit = (text, from, count) => `place(top + left, dx: ${inch(x0 + from * module)}, dy: ${inch(top + height + 0.01)}, box(width: ${inch(count * module)}, align(center, text(font: ${face}, size: ${pt(digitSize)}, fill: black, tracking: 0pt)[#${str(text)}])))`;
  return [
    ...rects,
    digit(bars.digits.first, -quiet.before + 1, 8),
    digit(bars.digits.left, 3, 42),
    digit(bars.digits.right, 50, 42),
  ].map((line) => `#${line}`).join('\n');
}

// The audiobook's cover: a square picture with the title and author on it, lettered as the front of the printed cover is.
// The page is 10 inches, drawn at 300 to the inch. `art` is a file name in the work folder; `scale` enlarges the printed sizes.
const SQUARE_IN = 10;
function generateSquareTypst({ details = {}, design, fonts, fontMap = {}, art = null, scale = 1 }) {
  const titleFace = family(fonts.coverTitle ?? fonts.title, fontMap);
  const authorFace = family(fonts.coverAuthor ?? fonts.title, fontMap);
  const out = [
    `#set page(width: ${inch(SQUARE_IN)}, height: ${inch(SQUARE_IN)}, margin: 0pt, fill: ${rgb(design.background)})`,
    `#set text(font: ${family(fonts.body, fontMap)}, lang: "en", fallback: false)`,
    '#set par(leading: 0.55em, spacing: 0.9em, justify: false)',
    '#set block(spacing: 0pt)',
    '#set smartquote(enabled: false)',
  ];
  if (art) out.push(at({ x_in: 0, y_in: 0 }, `image(${str(art)}, width: ${inch(SQUARE_IN)}, height: ${inch(SQUARE_IN)}, fit: "cover")`));
  const safe = { x_in: 0.6, y_in: 0.6, width_in: SQUARE_IN - 1.2, height_in: SQUARE_IN - 1.2 };
  const outline = design.outline_color ? `, stroke: 0.014em + ${rgb(design.outline_color)}` : '';
  const lettered = (rect, draw, ink) => {
    if (design.shadow_color) out.push(at({ x_in: rect.x_in + 0.025, y_in: rect.y_in + 0.025 }, draw(`, fill: ${rgb(design.shadow_color)}`)));
    out.push(at(rect, draw(`, fill: ${ink}${outline}`)));
  };
  const titleRoom = safe.height_in * 0.6;
  const authorRoom = safe.height_in * 0.16;
  const authorOn = Boolean(details.author) && design.front_author !== false;
  const authorTop = design.author_at === 'top';
  const above = authorOn && authorTop ? authorRoom : 0;
  const below = authorOn && !authorTop ? authorRoom : 0;
  const series = [details.seriesWords?.name, details.seriesWords?.number].filter(Boolean).join(', ');
  const pieces = (fill) => [
    design.front_title !== false ? `text(font: ${titleFace}, size: ${pt(design.title_pt * scale)}${fill})[#${str(details.title || '')}]` : null,
    design.front_subtitle !== false && details.subtitle ? `text(font: ${titleFace}, size: ${pt(design.subtitle_pt * scale)}${fill})[#${str(details.subtitle)}]` : null,
    design.front_series && series ? `text(font: ${titleFace}, size: ${pt(design.subtitle_pt * scale * 0.85)}${fill}, tracking: 0.5pt)[#${str(series)}]` : null,
  ].filter(Boolean).join('; v(0.5em); ');
  const side = { top: 'top', middle: 'horizon', bottom: 'bottom' }[design.title_at ?? 'middle'];
  const top = { top: safe.y_in + above, middle: safe.y_in + Math.max(above, safe.height_in * 0.14), bottom: safe.y_in + safe.height_in - below - titleRoom }[design.title_at ?? 'middle'];
  if (pieces('')) {
    lettered({ x_in: safe.x_in, y_in: top }, (fill) => `block(width: ${inch(safe.width_in)}, height: ${inch(titleRoom)}, align(center + ${side}, { ${pieces(fill)} }))`, design.title_color ? rgb(design.title_color) : rgb(design.text));
    out.push(fit('front-title', safe.width_in, titleRoom, `{ ${pieces('')} }`));
  }
  if (authorOn) {
    const name = (fill) => `text(font: ${authorFace}, size: ${pt(design.author_pt * scale)}${fill}, tracking: 1pt)[#${str(details.author)}]`;
    lettered({ x_in: safe.x_in, y_in: authorTop ? safe.y_in : safe.y_in + safe.height_in - authorRoom }, (fill) => `block(width: ${inch(safe.width_in)}, height: ${inch(authorRoom)}, align(center + ${authorTop ? 'top' : 'bottom'}, ${name(fill)}))`, design.author_color ? rgb(design.author_color) : rgb(design.text));
    out.push(fit('front-author', safe.width_in, authorRoom, name('')));
  }
  return { source: `${out.join('\n')}\n` };
}

// Returns { source, fits: the names the document will report on }.
// Options:
//   wrap     from shared/cover-wrap.js's wrapFor
//   details  { title, subtitle, author }
//   blurb    the back cover's words
//   design   { background, text, spine_background, title_pt, subtitle_pt, author_pt, blurb_pt, spine_pt, spine_text,
//              front_title, front_subtitle, front_author }
//   fonts    { title, body }, as the book's design names them; fontMap turns each into the family the typesetter has
//   art      { mode: 'none' | 'full' | 'split', full, front, back } with each a file name in the work folder
//   isbn     what the barcode is made from, or '' for none (the space is left for the site's own)
//   template true: the guides alone
//   guides   true: the guides over the cover
function generateCoverTypst({ wrap, details = {}, blurb = '', headline = '', website = '', bio = '', pieces: laid = {}, design, fonts, fontMap = {}, art = { mode: 'none' }, isbn = '', template = false, guides = false, side = null }) {
  const out = [];
  const body = family(fonts.body, fontMap);
  const title = family(fonts.title, fontMap);
  const titleFace = family(fonts.coverTitle ?? fonts.title, fontMap);
  const authorFace = family(fonts.coverAuthor ?? fonts.title, fontMap);
  const spineFace = fonts.coverSpine ? family(fonts.coverSpine, fontMap) : null;
  const { width_in: W, height_in: H } = wrap;
  out.push(`#set document(title: ${str(`${details.title || 'Untitled'} — cover`)})`);
  out.push(`#set page(width: ${inch(W)}, height: ${inch(H)}, margin: 0pt, fill: ${template ? 'white' : rgb(design.background)})`);
  out.push(`#set text(font: ${body}, lang: "en", fallback: false)`);
  out.push('#set par(leading: 0.55em, spacing: 0.9em, justify: false)');
  out.push('#set block(spacing: 0pt)');
  out.push('#set smartquote(enabled: false)');
  const setup = out.length;

  if (!template) {
    const panel = (rect, extra) => `rect(width: ${inch(rect.width_in)}, height: ${inch(rect.height_in)}, ${extra})`;
    // The spine has its own colour, over the art or under it, as the cover is made.
    // A picture is drawn at the size and place pictureIn gives, and clipped to its region. One of unknown size just fills it.
    const image = (file, region, slot) => {
      const { pixels, how } = art.places?.[slot] ?? {};
      const put = pixels?.width && pixels?.height ? pictureIn(region, pixels, how) : { x_in: 0, y_in: 0, ...region };
      const picture = `image(${str(file)}, width: ${inch(put.width_in)}, height: ${inch(put.height_in)}, fit: "cover")`;
      const moved = pixels?.width && pixels?.height ? `place(top + left, dx: ${inch(put.x_in)}, dy: ${inch(put.y_in)}, ${picture})` : picture;
      return at(region, `box(width: ${inch(region.width_in)}, height: ${inch(region.height_in)}, clip: true, ${moved})`);
    };
    const whole = { x_in: 0, y_in: 0, width_in: W, height_in: H };
    const backRegion = { x_in: 0, y_in: 0, width_in: wrap.spine.x_in, height_in: H };
    const frontRegion = { x_in: wrap.front.x_in, y_in: 0, width_in: W - wrap.front.x_in, height_in: H };
    if (art.mode === 'full' && art.full) out.push(image(art.full, whole, 'full'));
    if (art.mode === 'split') {
      if (art.back) out.push(image(art.back, backRegion, 'back'));
      if (art.front) out.push(image(art.front, frontRegion, 'front'));
    }
    // The spine's colour, when it has one of its own that isn't the page's.
    if (art.mode !== 'full' || design.spine_over_art) out.push(at({ ...wrap.spine, y_in: 0, height_in: H }, panel({ ...wrap.spine, height_in: H }, `fill: ${rgb(design.spine_background || design.background)}, stroke: none`)));

    const ink = rgb(design.text);
    const titleInk = design.title_color ? rgb(design.title_color) : ink;
    const authorInk = design.author_color ? rgb(design.author_color) : ink;
    const outline = design.outline_color ? `, stroke: 0.014em + ${rgb(design.outline_color)}` : '';
    const shadow = design.shadow_color ? rgb(design.shadow_color) : '';
    // A shadow is the same lettering in its colour, a little down and to the right, drawn first. No transparency: print files keep none.
    const lettered = (rect, draw, inkColour) => {
      if (shadow) out.push(at({ ...rect, x_in: rect.x_in + 0.015, y_in: rect.y_in + 0.015 }, draw(`, fill: ${shadow}`)));
      out.push(at(rect, draw(`, fill: ${inkColour}${outline}`)));
    };
    const safe = wrap.frontSafe;
    // The front: the title and subtitle in the upper part, the author below.
    const titleRoom = safe.height_in * 0.6;
    const series = [details.seriesWords?.name, details.seriesWords?.number].filter(Boolean).join(', ');
    // Where each sits. The author's room is kept clear of the title's, at whichever end it is.
    const authorRoom = safe.height_in * 0.14;
    const authorOn = details.author && design.front_author !== false;
    const above = authorOn && design.author_at === 'top' ? authorRoom : 0;
    const authorBelow = authorOn && design.author_at !== 'top' ? authorRoom : 0;
    const logoTall = laid.logo ? design.logo_width * 0.6 : 0;
    const logoOnFront = laid.logo && design.logo_at === 'front';
    const below = authorBelow + (logoOnFront ? logoTall + 0.1 : 0);
    const picture = (file, rect, how) => at(rect, `image(${str(file)}, width: ${inch(rect.width_in)}, height: ${inch(rect.height_in)}, fit: "${how}")`);
    if (logoOnFront) out.push(picture(laid.logo, { x_in: safe.x_in + (safe.width_in - design.logo_width) / 2, y_in: safe.y_in + safe.height_in - authorBelow - logoTall - 0.05, width_in: design.logo_width, height_in: logoTall }, 'contain'));
    const titleTop = {
      top: safe.y_in + above,
      middle: safe.y_in + Math.max(above, safe.height_in * 0.08),
      bottom: safe.y_in + safe.height_in - below - titleRoom,
    }[design.title_at ?? 'middle'];
    const titleSide = { top: 'top', middle: 'horizon', bottom: 'bottom' }[design.title_at ?? 'middle'];
    // Art that carries its own lettering can have any of the three left off the front. The spine and the back keep theirs.
    const pieces = (fill) => [
      design.front_title !== false ? `text(font: ${titleFace}, size: ${pt(design.title_pt)}${fill}${fill ? ', weight: "regular"' : ''})[#${str(details.title || '')}]` : null,
      design.front_subtitle !== false && details.subtitle ? `text(font: ${titleFace}, size: ${pt(design.subtitle_pt)}${fill})[#${str(details.subtitle)}]` : null,
      design.front_series && series ? `text(font: ${titleFace}, size: ${pt(design.subtitle_pt * 0.85)}${fill}, tracking: 0.5pt)[#${str(series)}]` : null,
    ].filter(Boolean).join('; v(0.5em); ');
    if (pieces('')) {
      lettered({ x_in: safe.x_in, y_in: titleTop }, (fill) => `block(width: ${inch(safe.width_in)}, height: ${inch(titleRoom)}, align(center + ${titleSide}, { ${pieces(fill)} }))`, titleInk);
      out.push(fit('front-title', safe.width_in, titleRoom, `{ ${pieces('')} }`));
    }
    if (details.author && design.front_author !== false) {
      const authorTop = design.author_at === 'top';
      const name = (fill) => `text(font: ${authorFace}, size: ${pt(design.author_pt)}${fill}, tracking: 1pt)[#${str(details.author)}]`;
      lettered({ x_in: safe.x_in, y_in: authorTop ? safe.y_in : safe.y_in + safe.height_in - authorRoom }, (fill) => `block(width: ${inch(safe.width_in)}, height: ${inch(authorRoom)}, align(center + ${authorTop ? 'top' : 'bottom'}, ${name(fill)}))`, authorInk);
      out.push(fit('front-author', safe.width_in, authorRoom, name('')));
    }

    // The back: the blurb above the barcode's box, and the barcode, on solid white, in the box KDP wants kept clear.
    const back = wrap.backSafe;
    const siteRoom = website && !wrap.barcode ? 0.35 : 0;
    const foot = wrap.barcode ? wrap.barcode.y_in - 0.25 : back.y_in + back.height_in - siteRoom;
    // The author's photo and biography stand under the back's words, above the barcode.
    const authorBlock = laid.photo || bio ? 1.2 : 0;
    // A logo on the back goes beside the barcode; with no barcode space, under everything else.
    const logoOnBack = laid.logo && design.logo_at === 'back';
    const logoRoom = logoOnBack && !wrap.barcode ? logoTall + 0.1 : 0;
    const blurbRoom = Math.max(0, foot - logoRoom - (authorBlock ? authorBlock + 0.1 : 0) - back.y_in);
    if (authorBlock) {
      const y = foot - logoRoom - authorBlock;
      const side = laid.photo ? 1.1 : 0;
      if (laid.photo) out.push(picture(laid.photo, { x_in: back.x_in, y_in: y, width_in: side, height_in: side }, 'cover'));
      if (bio) {
        const x = back.x_in + (side ? side + 0.15 : 0);
        const width = back.width_in - (side ? side + 0.15 : 0);
        const words = (fill) => paragraphs(bio).map((p) => `par(text(font: ${body}, size: ${pt(Math.max(7, design.blurb_pt - 1))}${fill})[#${str(p)}])`).join('; parbreak(); ');
        out.push(at({ x_in: x, y_in: y }, `block(width: ${inch(width)}, height: ${inch(authorBlock)}, align(left + horizon, { ${words(`, fill: ${ink}`)} }))`));
        out.push(fit('back-bio', width, authorBlock, `{ ${words('')} }`));
      }
    }
    if (logoOnBack) {
      const room = wrap.barcode ? Math.max(0.4, wrap.barcode.x_in - back.x_in - 0.15) : back.width_in;
      const width = Math.min(design.logo_width, room);
      const y = wrap.barcode ? wrap.barcode.y_in : back.y_in + back.height_in - siteRoom - logoTall;
      out.push(picture(laid.logo, { x_in: back.x_in, y_in: y, width_in: width, height_in: wrap.barcode ? Math.min(logoTall, wrap.barcode.height_in - 0.3) : logoTall }, 'contain'));
    }
    const lines = (fill) => [
      headline ? `par(text(font: ${titleFace}, size: ${pt(design.blurb_pt * 1.6)}${fill})[#${str(headline)}])` : null,
      ...paragraphs(blurb).map((p) => `par(text(font: ${body}, size: ${pt(design.blurb_pt)}${fill})[#${str(p)}])`),
    ].filter(Boolean).join('; parbreak(); ');
    if (lines('')) {
      // Where the words stand in their space: across as ticked, down as chosen. At the top is how Typst sets them anyway.
      const place = [design.back_center ? 'center' : null, { middle: 'horizon', bottom: 'bottom' }[design.back_place] ?? null].filter(Boolean).join(' + ');
      const words = place ? `align(${place}, { ${lines(`, fill: ${ink}`)} })` : `{ ${lines(`, fill: ${ink}`)} }`;
      out.push(at(back, `block(width: ${inch(back.width_in)}, height: ${inch(blurbRoom)}, ${words})`));
      out.push(fit('back-blurb', back.width_in, blurbRoom, `{ ${lines('')} }`));
    }
    // The website line sits at the foot of the back, clear of the barcode's box.
    if (website) {
      const width = wrap.barcode ? wrap.barcode.x_in - back.x_in - 0.15 : back.width_in;
      const line = (fill) => `text(font: ${body}, size: ${pt(Math.max(7, design.blurb_pt - 1))}${fill})[#${str(website)}]`;
      out.push(at({ x_in: back.x_in, y_in: back.y_in + back.height_in - 0.25 }, `block(width: ${inch(width)}, height: 0.25in, align(${design.back_center ? 'center' : 'left'} + bottom, ${line(`, fill: ${ink}`)}))`));
      out.push(fit('back-website', 100, width, `box(${line('')})`, 'width'));
    }
    const code = wrap.barcode;
    const bars = code ? barcodeShapes(isbn, code, body) : null;
    if (bars) {
      out.push(at(code, `rect(width: ${inch(code.width_in)}, height: ${inch(code.height_in)}, fill: white, stroke: none)`));
      out.push(bars);
    } else if (code && design.barcode_box) {
      // With no ISBN here, the white space the site prints its own barcode in can be shown.
      out.push(at(code, `rect(width: ${inch(code.width_in)}, height: ${inch(code.height_in)}, fill: white, stroke: none)`));
    }

    // The spine: title and author in one line down it, only when the book is long enough, as big as the spine allows.
    if (wrap.spineText && design.spine_text) {
      const room = wrap.spineText;
      const size = Math.min(design.spine_pt, (room.width_in * 72) / 1.25);
      const spineInk = design.spine_color ? rgb(design.spine_color) : ink;
      const numberInk = design.spine_number_color ? rgb(design.spine_number_color) : spineInk;
      const line = `{ text(font: ${spineFace ?? title}, size: ${pt(size)}, fill: ${spineInk})[#${str(details.title || '')}]${details.author ? `; h(1.2em); text(font: ${spineFace ?? body}, size: ${pt(size * 0.8)}, fill: ${spineInk}, tracking: 0.5pt)[#${str(details.author)}]` : ''}${design.spine_series && details.seriesWords?.number ? `; h(1.2em); text(font: ${spineFace ?? title}, size: ${pt(size * 0.8)}, fill: ${numberInk})[#${str(details.seriesWords.number)}]` : ''} }`;
      out.push(at(room, `rotate(90deg, reflow: true, origin: top + left, block(width: ${inch(room.height_in)}, height: ${inch(room.width_in)}, align(horizon + left, ${line})))`));
      out.push(fit('spine', 100, room.height_in, `box(${line})`, 'width'));
    }
  }

  if (template || guides) {
    const line = (rect, stroke) => at(rect, `rect(width: ${inch(rect.width_in)}, height: ${inch(rect.height_in)}, fill: none, stroke: ${stroke})`);
    const note = (rect, content, size = 9) => at(rect, `block(width: ${inch(rect.width_in)}, height: ${inch(rect.height_in)}, align(center + horizon, text(font: ${body}, size: ${pt(size)}, fill: rgb("#555555"))[${content}]))`);
    const trimBox = { x_in: wrap.bleed_in, y_in: wrap.bleed_in, width_in: W - 2 * wrap.bleed_in, height_in: H - 2 * wrap.bleed_in };
    if (template) {
      out.push(at({ x_in: 0, y_in: 0 }, `rect(width: ${inch(W)}, height: ${inch(H)}, fill: rgb("#fff4f0"), stroke: none)`));
      out.push(at(trimBox, `rect(width: ${inch(trimBox.width_in)}, height: ${inch(trimBox.height_in)}, fill: white, stroke: none)`));
      out.push(at(wrap.spine, `rect(width: ${inch(wrap.spine.width_in)}, height: ${inch(wrap.spine.height_in)}, fill: rgb("#eeeeee"), stroke: none)`));
    }
    out.push(line({ x_in: 0, y_in: 0, width_in: W, height_in: H }, `(paint: rgb("#cc3322"), thickness: 0.5pt, dash: "dashed")`));
    out.push(line(trimBox, `(paint: black, thickness: 0.5pt)`));
    out.push(line(wrap.backSafe, `(paint: rgb("#2255cc"), thickness: 0.5pt, dash: "dashed")`));
    out.push(line(wrap.frontSafe, `(paint: rgb("#2255cc"), thickness: 0.5pt, dash: "dashed")`));
    out.push(line(wrap.spine, `(paint: black, thickness: 0.5pt)`));
    if (wrap.barcode) out.push(line(wrap.barcode, `(paint: rgb("#888888"), thickness: 0.5pt)`));
    if (wrap.spineText) out.push(line(wrap.spineText, `(paint: rgb("#2255cc"), thickness: 0.5pt, dash: "dotted")`));
    for (const hinge of wrap.hinges ?? []) out.push(line(hinge, `(paint: rgb("#888888"), thickness: 0.5pt, dash: "dotted")`));
    if (template) {
      out.push(note({ ...wrap.back, height_in: 0.8, y_in: wrap.back.y_in + 1.2 }, `BACK COVER — ${round(wrap.back.width_in)} × ${round(wrap.back.height_in)} in`, 12));
      out.push(note({ ...wrap.front, height_in: 0.8, y_in: wrap.front.y_in + 1.2 }, `FRONT COVER — ${round(wrap.front.width_in)} × ${round(wrap.front.height_in)} in`, 12));
      if (wrap.barcode) out.push(note({ ...wrap.barcode, y_in: wrap.barcode.y_in }, 'Barcode space: keep clear', 8));
      out.push(note({ x_in: 0.2, y_in: H - 0.115, width_in: W - 0.4, height_in: 0.1 }, `Whole page ${W} × ${H} in = ${Math.round(W * 300)} × ${Math.round(H * 300)} px at 300 ppi (red, ${wrap.format === 'hardcover' ? `${round(wrap.bleed_in)} in folds over the boards), cover edges black, hinges grey` : 'bleed 0.125 in), trim black'}, safe area blue, ${wrap.pages} pages, spine ${wrap.spine_in} in`, 6));
      out.push(note(wrap.spine, wrap.spineText ? `SPINE ${wrap.spine_in} in` : `SPINE ${wrap.spine_in} in: no text`, 7));
    }
  }
  // One half of a cover that goes as two files: the whole is drawn, moved so that this half is on the page, and clipped to it.
  if (side && wrap.parts) {
    const { width_in: P } = wrap.parts;
    out[1] = out[1].replace(`width: ${inch(W)}`, `width: ${inch(P)}`);
    const drawn = out.splice(setup);
    out.push(`#place(top + left, box(width: ${inch(P)}, height: ${inch(H)}, clip: true)[#place(top + left, dx: ${inch(side === 'front' ? -P : 0)}, box(width: ${inch(W)}, height: ${inch(H)})[`, ...drawn, '])])');
  }
  return { source: `${out.join('\n')}\n` };
}

module.exports = { FIT_QUESTION, generateCoverTypst, paragraphs, generateSquareTypst };
