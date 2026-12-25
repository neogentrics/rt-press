// The Cover tab: the words on the back, the ISBN, the art, the colours and type, and the cover itself with its checks. The numbers
// and the drawing are the main process's; this reads state.cover and asks for changes. A paperback's wrap is what it sets.
import { $, h } from './dom.js';

const CHECK_MARKS = { pass: ['✔', 'passed'], fail: ['✖', 'failed'], advice: ['⚠', 'to look at'] };

const NUMBERS = [['title_pt', 'cover-title-pt'], ['subtitle_pt', 'cover-subtitle-pt'], ['author_pt', 'cover-author-pt'], ['blurb_pt', 'cover-blurb-pt'], ['spine_pt', 'cover-spine-pt']];
const FRONT = [['front_title', 'cover-front-title'], ['front_subtitle', 'cover-front-subtitle'], ['front_author', 'cover-front-author'], ['front_series', 'cover-front-series'], ['spine_series', 'cover-spine-series']];
const COLOURS = [['background', 'cover-background'], ['text', 'cover-text']];
const PLACES = [['title_at', 'cover-title-at'], ['author_at', 'cover-author-at']];
// A colour a line may have of its own: the tick box, the row that shows with it, the colour, and what it starts as.
const OWN = [['title_color', 'cover-title-color', '#000000'], ['author_color', 'cover-author-color', '#000000'], ['outline_color', 'cover-outline', '#ffffff'], ['shadow_color', 'cover-shadow', '#555555'], ['spine_color', 'cover-spine-color', '#000000'], ['spine_number_color', 'cover-number-color', '#000000']];
const FONTS = [['title_font', 'cover-title-font'], ['author_font', 'cover-author-font'], ['spine_font', 'cover-spine-font']];
const SLOTS = ['full', 'front', 'back', 'photo', 'logo'];

function checkRow(check) {
  const kind = !check.ok ? 'fail' : check.advice ? 'advice' : 'pass';
  const [sign, said] = CHECK_MARKS[kind];
  return h('li', { class: kind, 'data-check': check.id },
    h('span', { class: 'mark', role: 'img', 'aria-label': said }, sign), ' ',
    h('span', null, check.title), ': ', h('span', null, check.summary));
}

const fixed = (n) => (Math.round(n * 1000) / 1000).toString();

// `ask(call)` runs a main-process call and returns its answer; `taken(state)` is told the new state; `say(text)` is the status line.
export function createCover({ getState, taken, say }) {
  let busy = false;

  const cover = () => getState()?.cover;

  // The fonts that can letter a cover: the ones that come with Press, and the computer's own that may be put in a PDF.
  let listed = null;
  const listFonts = () => (listed ??= window.rtPress.fontChoices().then(({ bundled, computer }) => {
    const names = [...bundled.map((f) => f.family), ...computer.filter((f) => !f.reason).map((f) => f.family)];
    for (const [, id] of FONTS) $(id).append(...names.map((name) => h('option', { value: name, translate: 'no' }, name)));
  }).catch(() => { listed = null; }));

  // Each sentence is its own piece of text, so each is translated whole.
  const said = (box, sentences) => box.replaceChildren(...sentences.filter(Boolean).flatMap((sentence) => [h('span', null, sentence), ' ']));

  function showArt(c) {
    const mode = c.cover.art_mode;
    $('cover-art-mode').value = mode;
    $('cover-art-full').hidden = mode !== 'full';
    $('cover-art-split').hidden = mode !== 'split';
    for (const slot of SLOTS) {
      const art = c.art[slot];
      $(`cover-art-${slot}-name`).textContent = art ? `${art.name} (${art.width} × ${art.height} px)` : '';
      $(`cover-art-${slot}-remove`).hidden = !art;
    }
    $('cover-logo-row').hidden = !c.art.logo;
    $('cover-logo-at').value = c.cover.design.logo_at;
    $('cover-logo-width').value = c.cover.design.logo_width;
    $('cover-art-own').hidden = !(mode === 'split' && !c.art.front && c.bookCover);
    $('cover-front-place').hidden = !(mode === 'split' && (c.art.front || c.bookCover));
    $('cover-front-fit').value = c.cover.design.front_fit;
    $('cover-front-across').value = c.cover.design.front_across;
    $('cover-front-down').value = c.cover.design.front_down;
    showTrim(c);
  }

  // Lines over the preview where the sheet is trimmed and where the spine folds. They are never part of the cover.
  function showTrim(c) {
    const box = $('cover-trim');
    box.hidden = !$('cover-show-trim').checked || !c.size || $('cover-picture').hidden;
    if (box.hidden) return;
    const { width_in: W, height_in: H, bleed_in: b, spine_x_in: x, spine_width_in: w } = c.size;
    const share = (n, of) => `${(n / of) * 100}%`;
    Object.assign($('cover-trim-edge').style, { left: share(b, W), right: share(b, W), top: share(b, H), bottom: share(b, H) });
    Object.assign($('cover-trim-spine').style, { left: share(x, W), width: share(w, W), top: share(b, H), bottom: share(b, H) });
  }

  function showSpine(c) {
    $('cover-unsupported').hidden = c.supported;
    if (!c.supported) $('cover-unsupported').textContent = c.refusal;
    $('cover-spine-in-row').hidden = !c.asksSpine;
    said($('cover-spine'), c.spine_in === null
      ? ['The spine follows the book’s page count. Build the book, or give the page count below.']
      : c.parts ? [`${c.siteName} takes the front and back as two files and makes the spine on its own site.`, c.asksSpine ? 'Or type its template’s spine width to make one wrap.' : ''] : [
        c.pagesFrom === 'book' ? `The spine is ${fixed(c.spine_in)} in wide for ${c.pages} pages, the book as last built.` : `The spine is ${fixed(c.spine_in)} in wide for ${c.pages} pages, the count you gave.`,
        `The whole wrap is ${fixed(c.size.width_in)} × ${fixed(c.size.height_in)} in.`,
        c.spineText === false ? `It is too narrow for type, or the book is too short for ${c.siteName}.` : '',
      ]);
    const moved = $('cover-spine-moved');
    moved.hidden = !c.spineMoved;
    said(moved, !c.spineMoved ? [] : c.spineMoved.now === c.spineMoved.was
      ? [`With the edition and paper as they are now, the spine is ${fixed(c.spineMoved.now_in)} in, not ${fixed(c.spineMoved.was_in)} in. Make the cover again.`]
      : [`The book is now ${c.spineMoved.now} pages, not ${c.spineMoved.was}: the spine is ${fixed(c.spineMoved.now_in)} in, not ${fixed(c.spineMoved.was_in)} in. Make the cover again.`]);
    // Where the book has been built the spine follows it, and the number to give is not needed.
    $('cover-pages-row').hidden = c.pagesFrom === 'book';
  }

  function showFields(c) {
    const typed = document.activeElement;
    const put = (id, value) => { if ($(id) !== typed) $(id).value = value; };
    put('cover-blurb', c.cover.blurb);
    put('cover-isbn', c.cover.isbn);
    put('cover-spine-in', c.cover.spine_in ?? '');
    put('cover-pages', c.cover.pages ?? '');
    for (const [key, id] of COLOURS) put(id, c.cover.design[key]);
    for (const [key, id] of NUMBERS) put(id, c.cover.design[key]);
    $('cover-spine-match').checked = c.cover.design.spine_background === '';
    $('cover-spine-colour-row').hidden = c.cover.design.spine_background === '';
    put('cover-spine-background', c.cover.design.spine_background || c.cover.design.background);
    $('cover-spine-text').checked = c.cover.design.spine_text;
    for (const [key, id] of FRONT) $(id).checked = c.cover.design[key] !== false;
    for (const [key, id] of PLACES) put(id, c.cover.design[key]);
    for (const [key, id, start] of OWN) {
      const colour = c.cover.design[key];
      $(`${id}-on`).checked = Boolean(colour);
      $(`${id}-row`).hidden = !colour;
      put(id, colour || start);
    }
    listFonts().then(() => { for (const [key, id] of FONTS) $(id).value = c.cover.design[key]; });
    put('cover-headline', c.cover.headline);
    put('cover-website', c.cover.website);
    put('cover-bio', c.cover.bio);
    $('cover-barcode-box').checked = c.cover.design.barcode_box;
    $('cover-back-center').checked = c.cover.design.back_center;
    $('cover-back-place').value = c.cover.design.back_place;
  }

  function showBuild(c) {
    const build = c.build;
    const stale = !build || build.stale;
    $('cover-export').disabled = busy || !build?.ok || !build.ready || stale;
    // A greyed button says why, beside it.
    const why = !c.supported ? '' : !build ? 'Make the cover before saving it.'
      : stale ? 'Make the cover again before saving it.'
        : !build.ok || !build.ready ? 'It can be saved once every check passes. The checks are beside the preview.' : '';
    $('cover-export-why').hidden = !why || busy;
    said($('cover-export-why'), why ? [why] : []);
    $('cover-make').disabled = busy || !c.supported;
    $('cover-template').disabled = busy || !c.supported || c.spine_in === null;
    const list = $('cover-checks');
    if (!build) {
      said($('cover-summary'), [c.supported ? 'Make the cover to see it, and its checks.' : c.refusal]);
      list.replaceChildren();
      $('cover-picture').hidden = true;
      said($('cover-caption'), []);
      return;
    }
    if (!build.ok) {
      said($('cover-summary'), [build.messages ?? 'The cover could not be made.']);
      list.replaceChildren();
      return;
    }
    const failed = build.checks.filter((x) => !x.ok).length;
    said($('cover-summary'), [
      build.ready ? 'The cover passed every check.' : failed === 1 ? '1 check did not pass.' : `${failed} checks did not pass.`,
      `${(build.bytes / 1024 / 1024).toFixed(build.bytes < 1048576 ? 2 : 1)} MB, ${build.pages} pages.`,
      stale ? 'Something has changed since: make the cover again.' : '',
    ]);
    list.replaceChildren(...build.checks.map(checkRow));
  }

  function show() {
    const c = cover();
    if (!c) return;
    showSpine(c);
    showFields(c);
    showArt(c);
    showBuild(c);
  }

  async function showPicture() {
    const c = cover();
    if (!c?.build?.pictureReady) return;
    const data = await window.rtPress.getCoverPicture();
    $('cover-picture').hidden = !data;
    if (data) $('cover-picture').src = data;
    showTrim(c);
    said($('cover-caption'), ['The whole wrap at screen size: the back on the left, the spine, the front on the right.']);
  }

  const fail = (text) => {
    $('cover-error').hidden = !text;
    said($('cover-error'), text ? [text] : []);
  };

  async function change(changes) {
    fail('');
    const result = await window.rtPress.setCover(changes);
    if (result.error) {
      fail(result.error);
      show();
      return;
    }
    taken(result);
  }

  async function chooseArt(slot) {
    fail('');
    const result = await window.rtPress.chooseCoverArt(slot);
    if (result.cancelled) return;
    if (result.error) fail(result.error);
    else taken(result);
  }

  async function removeArt(slot) {
    taken(await window.rtPress.removeCoverArt(slot));
  }

  async function make() {
    if (busy) return;
    busy = true;
    fail('');
    $('cover-make').disabled = true;
    say('Making the cover…');
    try {
      const build = await window.rtPress.buildCover();
      const next = await window.rtPress.getState();
      taken(next);
      if (!build.ok) fail(build.messages);
      await showPicture();
      say('');
    } catch (error) {
      fail(error.message);
      say('');
    } finally {
      busy = false;
      show();
    }
  }

  async function save(call) {
    fail('');
    try {
      const result = await call();
      if (result.cancelled) return;
      if (result.error) fail(result.error);
      else say(result.bytes ? `Saved ${(result.bytes / 1024 / 1024).toFixed(result.bytes < 1048576 ? 2 : 1)} MB to ${result.file}` : `Saved ${result.file}`);
    } catch (error) {
      fail(error.message);
    }
  }

  // The whole wrap fits the window until it is zoomed; each step after that is a multiple of the fitted size.
  const ZOOMS = [1, 1.5, 2, 3, 4];
  let zoom = 0;
  function setZoom(next) {
    const picture = $('cover-picture');
    zoom = Math.max(0, Math.min(ZOOMS.length - 1, next));
    picture.parentElement.classList.remove('zoomed');
    picture.style.width = '';
    if (zoom > 0) {
      const width = picture.clientWidth * ZOOMS[zoom];
      picture.parentElement.classList.add('zoomed');
      picture.style.width = `${width}px`;
    }
    $('cover-zoom-out').disabled = zoom === 0;
    $('cover-zoom-in').disabled = zoom === ZOOMS.length - 1;
  }

  // Moving the picture makes the cover again, so what is moved is seen.
  async function moveArt(design) {
    await change({ design });
    if (cover()?.build?.ok) await make();
  }

  function wire() {
    $('cover-front-fit').addEventListener('change', () => moveArt({ front_fit: $('cover-front-fit').value }));
    $('cover-front-across').addEventListener('change', () => moveArt({ front_across: Number($('cover-front-across').value) }));
    $('cover-front-down').addEventListener('change', () => moveArt({ front_down: Number($('cover-front-down').value) }));
    $('cover-show-trim').addEventListener('change', () => showTrim(cover()));
    $('cover-zoom-out').addEventListener('click', () => setZoom(zoom - 1));
    $('cover-zoom-fit').addEventListener('click', () => setZoom(0));
    $('cover-zoom-in').addEventListener('click', () => setZoom(zoom + 1));
    $('cover-blurb').addEventListener('change', () => change({ blurb: $('cover-blurb').value }));
    $('cover-isbn').addEventListener('change', () => change({ isbn: $('cover-isbn').value.trim() }));
    $('cover-spine-in').addEventListener('change', () => {
      const text = $('cover-spine-in').value.trim();
      change({ spine_in: text === '' ? null : Number(text) });
    });
    $('cover-pages').addEventListener('change', () => {
      const text = $('cover-pages').value.trim();
      change({ pages: text === '' ? null : Number(text) });
    });
    $('cover-art-mode').addEventListener('change', () => change({ art_mode: $('cover-art-mode').value }));
    for (const slot of SLOTS) {
      $(`cover-art-${slot}-choose`).addEventListener('click', () => chooseArt(slot));
      $(`cover-art-${slot}-remove`).addEventListener('click', () => removeArt(slot));
    }
    for (const [key, id] of COLOURS) $(id).addEventListener('change', () => change({ design: { [key]: $(id).value } }));
    for (const [key, id] of NUMBERS) $(id).addEventListener('change', () => change({ design: { [key]: Number($(id).value) } }));
    $('cover-spine-match').addEventListener('change', () => change({ design: { spine_background: $('cover-spine-match').checked ? '' : $('cover-background').value } }));
    $('cover-spine-background').addEventListener('change', () => change({ design: { spine_background: $('cover-spine-background').value } }));
    for (const [key, id, start] of OWN) {
      $(`${id}-on`).addEventListener('change', () => change({ design: { [key]: $(`${id}-on`).checked ? $(id).value || start : '' } }));
      $(id).addEventListener('change', () => change({ design: { [key]: $(id).value } }));
    }
    for (const [key, id] of FONTS) $(id).addEventListener('change', () => change({ design: { [key]: $(id).value } }));
    $('cover-headline').addEventListener('change', () => change({ headline: $('cover-headline').value.trim() }));
    $('cover-website').addEventListener('change', () => change({ website: $('cover-website').value.trim() }));
    $('cover-bio').addEventListener('change', () => change({ bio: $('cover-bio').value.trim() }));
    $('cover-logo-at').addEventListener('change', () => change({ design: { logo_at: $('cover-logo-at').value } }));
    $('cover-logo-width').addEventListener('change', () => change({ design: { logo_width: Number($('cover-logo-width').value) } }));
    $('cover-barcode-box').addEventListener('change', () => change({ design: { barcode_box: $('cover-barcode-box').checked } }));
    $('cover-back-center').addEventListener('change', () => change({ design: { back_center: $('cover-back-center').checked } }));
    $('cover-back-place').addEventListener('change', () => change({ design: { back_place: $('cover-back-place').value } }));
    for (const [key, id] of PLACES) $(id).addEventListener('change', () => change({ design: { [key]: $(id).value } }));
    for (const [key, id] of FRONT) $(id).addEventListener('change', () => change({ design: { [key]: $(id).checked } }));
    $('cover-spine-text').addEventListener('change', () => change({ design: { spine_text: $('cover-spine-text').checked } }));
    $('cover-make').addEventListener('click', make);
    $('cover-export').addEventListener('click', () => save(() => window.rtPress.exportCover()));
    $('cover-template').addEventListener('click', () => save(() => window.rtPress.exportCoverTemplate()));
  }

  return { wire, show };
}
