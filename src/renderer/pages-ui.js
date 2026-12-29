// The book's pages in their order: add one, change its words, move it, take it out. A change takes effect at once. The words
// are edited as plain text (see shared/page-text.js).
import { h, openDialog, toast } from './dom.js';
import { icon } from './icons.js';
import { alignText, alignmentAt } from '../main/core/align/align.js';

export const KIND_NAMES = {
  page: 'Picture book page', 'title-page': 'Title page', copyright: 'Copyright', dedication: 'Dedication', acknowledgements: 'Acknowledgements', contents: 'Contents', introduction: 'Introduction', note: 'Note to the reader', prologue: 'Prologue', part: 'Part', chapter: 'Chapter', art: 'Picture page', epilogue: 'Epilogue', appendix: 'Appendix', preview: 'Preview of the next book', 'also-by': 'Also by', 'stay-connected': 'Stay connected', other: 'Another page',
};

// How a picture book's page can be laid out, as the choice names it.
const LAYOUT_NAMES = {
  'picture-only': 'Picture only', 'words-only': 'Words only', 'words-below': 'Words under the picture', 'words-above': 'Words above the picture', 'words-around': 'Words around the picture', 'words-on-picture': 'Words on the picture', spread: 'One picture across two pages',
};
// Where words on a picture stand, as shares of the page's height.
const HEIGHTS = [['0.1', 'At the top'], ['0.45', 'In the middle'], ['0.7', 'At the foot']];

const FOR_NEW_BOOKS = new Set(['preview', 'also-by', 'stay-connected', 'other']);

const kindOf = (page) => (page.type === 'matter' ? page.kind : page.type);

// `state` gives the window's state; `changed(next)` is told of every change that was made.
export function openPages({ state, changed }) {
  const list = h('ol', { id: 'pages-list', class: 'pages-list' });
  const kinds = h('select', { id: 'page-kind' });
  const add = h('button', { type: 'button', id: 'page-add' }, 'Add the page');
  const note = h('p', { class: 'hint' });
  const done = h('button', { type: 'button', class: 'primary', id: 'pages-done' }, 'Done');

  // Makes a change, and keeps the keyboard on the control that made it, wherever the row has gone.
  const change = async (made, focus) => {
    const result = await made;
    if (result.error) {
      toast(result.error);
      return null;
    }
    changed(result);
    draw();
    if (focus) (dialog.querySelector(focus) ?? done).focus();
    return result;
  };

  function row(page, index, all) {
    const name = `page-name-${index}`;
    const button = (action, label, onClick, off = false) => h('button', { type: 'button', class: `page-${action}`, 'data-page': page.id, 'aria-describedby': name, disabled: off, onclick: onClick }, label);
    const again = (action) => `.page-${action}[data-page="${CSS.escape(page.id)}"]:not(:disabled)`;
    return h('li', { 'data-page': page.id, 'data-kind': kindOf(page) },
      h('span', { class: 'page-name', id: name },
        page.title ? h('span', { translate: 'no' }, page.title) : null,
        page.title ? ' ' : null,
        h('span', { class: 'page-kind' }, KIND_NAMES[kindOf(page)])),
      h('span', { class: 'page-actions' },
        page.editable ? button('edit', 'Edit', () => edit(page.id)) : null,
        page.editable && page.words && FOR_NEW_BOOKS.has(page.kind) ? button('keep', 'Use in new books', async () => {
          const result = await window.rtPress.keepPageForNewBooks(page.id);
          toast(result.error ?? 'New books will get this page at the back. Preferences, New books has the list.');
        }) : null,
        page.movable ? button('up', 'Up', () => change(window.rtPress.movePage(page.id, -1), again('up')), index === 0) : null,
        page.movable ? button('down', 'Down', () => change(window.rtPress.movePage(page.id, 1), again('down')), index === all.length - 1) : null,
        page.removable ? button('remove', 'Remove', () => {
          // Words typed here are gone once the page is, so a page that has any asks first.
          if (page.words && !page.generated) confirmRemove(page);
          else change(window.rtPress.removePage(page.id));
        }) : null));
  }

  function confirmRemove(page) {
    const yes = h('button', { type: 'button', class: 'primary', id: 'remove-yes' }, 'Remove');
    const no = h('button', { type: 'button', id: 'remove-no' }, 'Cancel');
    const ask = openDialog({
      id: 'page-remove', labelledby: 'remove-title', className: 'small',
      children: [h('h2', { id: 'remove-title' }, 'Remove this page?'), h('p', null, h('span', { translate: 'no' }, page.title || KIND_NAMES[kindOf(page)])), h('p', { class: 'hint' }, 'Its words go with it.'), h('div', { class: 'actions' }, h('span', { class: 'spacer' }), no, yes)],
    });
    no.addEventListener('click', () => ask.close());
    yes.addEventListener('click', () => {
      ask.close();
      change(window.rtPress.removePage(page.id));
    });
    no.focus();
  }

  async function edit(id) {
    const page = await window.rtPress.readPage(id);
    if (page.error) {
      toast(page.error);
      return;
    }
    openEditor(page, (changes) => change(window.rtPress.editPage(id, changes), `.page-edit[data-page="${CSS.escape(id)}"]`), async () => {
      const result = await window.rtPress.replaceArtPicture(id);
      if (result.cancelled) return null;
      if (result.error) {
        toast(result.error);
        return null;
      }
      changed(result);
      draw();
      return window.rtPress.readPage(id);
    });
  }

  function draw() {
    const now = state();
    list.replaceChildren(...now.pages.map(row));
    kinds.replaceChildren(...now.addable.map((kind) => h('option', { value: kind }, KIND_NAMES[kind])));
    // In a picture book, the page most often wanted is the one chosen to start with.
    if (now.addable.includes('page')) kinds.value = 'page';
    add.disabled = !now.addable.length;
    note.textContent = now.source === 'story-tracker' && !now.returnable
      ? 'This book came from RT Story Tracker: its words are changed there. The pages you add here are yours to change, and every page can be placed where you like among them.'
      : 'Pages are set in this order. A page added here goes where such a page usually stands.';
  }

  add.addEventListener('click', async () => {
    // A picture page is made with its picture, so the choosing of the file comes first.
    if (kinds.value === 'art') {
      const picked = await window.rtPress.addArtPage();
      if (picked.cancelled) return;
      if (picked.error) {
        toast(picked.error);
        return;
      }
      changed(picked);
      draw();
      if (picked.page) edit(picked.page);
      return;
    }
    const result = await change(window.rtPress.addPage(kinds.value));
    // A new page with words of its own opens to be written.
    if (result?.page && !['title-page', 'contents'].includes(result.page)) edit(result.page);
  });
  const dialog = openDialog({
    id: 'pages', labelledby: 'pages-title', className: 'pages',
    children: [
      h('h2', { id: 'pages-title' }, 'Pages and their order'), note, list,
      h('div', { class: 'page-adding' }, h('label', null, 'Add a page', kinds), add),
      h('div', { class: 'actions' }, h('span', { class: 'spacer' }), done),
    ],
  });
  done.addEventListener('click', () => dialog.close());
  draw();
}

export function openEditor(page, save, replacePicture = null) {
  const title = h('input', { id: 'edit-title', type: 'text', maxlength: '300', autocomplete: 'off', value: page.title });
  const isPage = page.type === 'page';
  const subtitle = page.generated || isPage ? null : h('input', { id: 'edit-subtitle', type: 'text', maxlength: '300', autocomplete: 'off', value: page.subtitle });
  const hasText = page.text !== null && !page.generated;
  const text = hasText ? h('textarea', { id: 'edit-text', rows: '18', spellcheck: 'true', translate: 'no' }) : null;
  if (text) text.value = page.text;
  const tools = text ? paragraphTools(text) : null;
  // Ctrl+B and Ctrl+I (Cmd on a Mac) put the stars round the words, or take them off again.
  text?.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || (key !== 'b' && key !== 'i')) return;
    event.preventDefault();
    starred(text, key === 'b' ? 2 : 1);
  });
  const folio = page.folio === null ? null : h('input', { id: 'edit-folio', type: 'checkbox', checked: page.folio });
  // A picture page: how far the picture reaches, which side it stands on, and a button for another picture.
  const picture = page.picture ?? null;
  const book = isPage ? pageChoices(page) : null;
  const fit = picture || isPage ? h('select', { id: 'edit-fit' }, h('option', { value: 'bleed' }, 'To the edge of the page (with bleed)'), h('option', { value: 'margins' }, 'Whole, inside the margins')) : null;
  const side = picture && !isPage ? h('select', { id: 'edit-side' }, h('option', { value: 'right' }, 'On a right-hand page'), h('option', { value: 'left' }, 'On a left-hand page'), h('option', { value: 'next' }, 'On the next page')) : null;
  if (fit) fit.value = page.fit;
  if (side) side.value = page.side;
  const described = (p) => (p ? `${p.name} (${p.width} × ${p.height} px)` : '');
  const shown = picture || isPage ? h('span', { id: 'edit-picture-name', translate: 'no' }, described(picture)) : null;
  const another = (picture || isPage) && replacePicture ? h('button', { type: 'button', id: 'edit-picture' }, picture ? 'Choose another picture…' : 'Choose a picture…') : null;
  another?.addEventListener('click', async () => {
    const fresh = await replacePicture();
    if (!fresh?.picture) return;
    shown.textContent = described(fresh.picture);
    another.textContent = 'Choose another picture…';
    book?.gotPicture(fresh.layout);
  });
  const yes = h('button', { type: 'button', class: 'primary', id: 'edit-save' }, 'Save');
  const no = h('button', { type: 'button', id: 'edit-cancel' }, 'Cancel');
  const dialog = openDialog({
    id: 'page-editor', labelledby: 'editor-title', className: 'editor',
    children: [
      h('h2', { id: 'editor-title' }, 'Edit the page'),
      page.kind === 'title-page' && page.generated ? h('p', { class: 'hint' }, 'The title page is made from the book’s title, subtitle and author.') : h('label', null, picture || isPage ? 'Name' : 'Title', title),
      picture || isPage ? h('p', { class: 'hint' }, 'The name is for you: it isn’t printed on the page.') : null,
      book?.layoutRow,
      picture || isPage ? h('p', { class: 'drawing' }, another, shown) : null,
      fit ? (book ? book.fitRow(fit) : h('label', null, 'The picture goes', fit)) : null,
      ...(book?.boxRows ?? []),
      side ? h('label', null, 'The page is', side) : null,
      picture && !isPage ? h('p', { class: 'hint' }, 'To the edge of the page needs Bleed on, and a picture with 300 pixels to the inch or more at that size. A picture on a left-hand page that would otherwise be blank fills it.') : null,
      subtitle ? h('label', null, 'Subtitle', subtitle) : null,
      tools,
      text ? h('label', null, 'Text', text) : null,
      text && !isPage ? h('p', { class: 'hint' }, 'A blank line ends a paragraph. *Italic* and **bold** go between stars. A line with only * * * is a scene break. A line that starts with > belongs to a letter, a log or a sign, and one that starts with ## is a heading. End a line with \\ to keep the line break.') : null,
      text && isPage ? h('p', { class: 'hint' }, 'A blank line ends a paragraph. *Italic* and **bold** go between stars.') : null,
      folio ? h('label', { class: 'check' }, folio, 'Page numbers on this page') : null,
      h('div', { class: 'actions' }, h('span', { class: 'spacer' }), no, yes),
    ],
  });
  // Closing Press, or the book, asks about a page that was typed in and not saved.
  dialog.addEventListener('input', () => { dialog.dataset.dirty = 'true'; });
  function confirmDiscard(editor) {
    const away = h('button', { type: 'button', id: 'discard-away' }, 'Throw away');
    const stay = h('button', { type: 'button', class: 'primary', id: 'discard-keep' }, 'Keep editing');
    const ask = openDialog({
      id: 'page-discard', labelledby: 'discard-title', className: 'small',
      children: [h('h2', { id: 'discard-title' }, 'Throw away your changes?'), h('div', { class: 'actions' }, h('span', { class: 'spacer' }), away, stay)],
    });
    stay.addEventListener('click', () => ask.close());
    away.addEventListener('click', () => {
      ask.close();
      editor.close();
    });
    stay.focus();
  }

  // Escape and Cancel both ask before throwing typed changes away. A page nothing was typed in just closes.
  const leave = () => (dialog.dataset.dirty ? confirmDiscard(dialog) : dialog.close());
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !dialog.dataset.dirty) return;
    event.preventDefault();
    leave();
  });
  no.addEventListener('click', leave);
  yes.addEventListener('click', () => { dialog.saved = keep(); });
  function changes() {
    return {
      ...(page.kind === 'title-page' && page.generated ? {} : { title: title.value }),
      ...(subtitle ? { subtitle: subtitle.value } : {}),
      ...(text ? { text: text.value } : {}),
      ...(folio ? { folio: folio.checked } : {}),
      ...(side ? { fit: fit.value, side: side.value } : {}),
      ...(book ? book.changes(fit.value) : {}),
    };
  }
  dialog.typed = () => ({ id: page.id, changes: changes() });
  async function keep() {
    if (!(await save(changes()))) return false;
    dialog.close();
    return true;
  }
}

// The choices a picture book's page has: its layout, and where the words or the picture stand for the layouts that ask.
function pageChoices(page) {
  const select = (id, options, value) => {
    const made = h('select', { id }, ...options.map(([v, label]) => h('option', { value: v }, label)));
    made.value = value;
    return made;
  };
  const box = page.box ?? {};
  const layout = select('edit-layout', Object.entries(LAYOUT_NAMES), page.layout);
  const right = (box.x ?? 0) + (box.width ?? 0.55) / 2 > 0.5;
  const side = select('edit-picture-side', [['left', 'On the left'], ['right', 'On the right']], right ? 'right' : 'left');
  const height = select('edit-words-height', HEIGHTS, box.y === undefined || box.y >= 0.6 ? '0.7' : box.y >= 0.3 ? '0.45' : '0.1');
  const half = select('edit-words-page', [['left', 'On the left page'], ['right', 'On the right page']], (box.x ?? 0) + (box.width ?? 0) / 2 >= 0.5 ? 'right' : 'left');
  const panel = select('edit-panel', [['none', 'Nothing'], ['light', 'A light panel'], ['dark', 'A dark panel']], box.panel ?? 'none');
  const sideRow = h('label', null, 'The picture stands', side);
  const heightRow = h('label', null, 'The words stand', height);
  const halfRow = h('label', null, 'Which page the words are on', half);
  const panelRow = h('label', null, 'Behind the words', panel);
  let fitLabel = null;
  // Only what the layout asks for is shown.
  const show = () => {
    const on = layout.value;
    sideRow.hidden = on !== 'words-around';
    heightRow.hidden = panelRow.hidden = on !== 'words-on-picture' && on !== 'spread';
    halfRow.hidden = on !== 'spread';
    if (fitLabel) fitLabel.hidden = on === 'words-only' || on === 'spread';
  };
  // A box is only written when one of its choices was changed, so that one set more finely elsewhere is kept.
  let touched = false;
  for (const control of [side, height, half, panel, layout]) control.addEventListener('change', () => { touched = true; show(); });
  show();
  const boxNow = () => {
    if (layout.value === 'words-around') return { x: side.value === 'right' ? 0.45 : 0, y: 0, width: 0.55 };
    const shared = { y: Number(height.value), panel: panel.value };
    if (layout.value === 'spread') return { ...shared, x: half.value === 'right' ? 0.56 : 0.06, width: 0.38 };
    return { ...shared, x: 0.1, width: 0.8 };
  };
  return {
    layoutRow: h('label', null, 'Layout', layout),
    boxRows: [sideRow, heightRow, halfRow, panelRow],
    fitRow: (fit) => {
      fitLabel = h('label', null, 'The picture goes', fit);
      show();
      return fitLabel;
    },
    // A first picture turns a page of words only into words under a picture.
    gotPicture: (now) => {
      if (layout.value === 'words-only') layout.value = now;
      show();
    },
    changes: (fit) => ({ layout: layout.value, ...(layout.value === 'words-only' ? {} : { fit: layout.value === 'spread' ? 'bleed' : fit }), ...(touched && ['words-around', 'words-on-picture', 'spread'].includes(layout.value) ? { box: boxNow() } : {}) }),
  };
}

// Stars round the selection, or round the word the cursor is in: two for bold, one for italic. The box's own undo takes it back.
// Bold, italic and how a paragraph is set, as buttons over the words. The one that applies where the cursor is stays pressed.
const SIDES = [['left', 'alignLeft', 'Align left'], ['center', 'alignCenter', 'Centre'], ['right', 'alignRight', 'Align right'], ['justify', 'alignJustify', 'Justify']];

function paragraphTools(box) {
  const sides = SIDES.map(([how, drawing, name]) => {
    const button = h('button', { type: 'button', class: 'tool', id: `align-${how}`, title: name, 'aria-label': name, 'aria-pressed': 'false' }, icon(drawing));
    button.addEventListener('click', () => {
      const edit = alignText(box.value, box.selectionStart, box.selectionEnd, how);
      box.focus();
      if (edit) {
        box.setSelectionRange(edit.from, edit.to);
        box.ownerDocument.execCommand(edit.insert ? 'insertText' : 'delete', false, edit.insert);
        box.setSelectionRange(edit.selFrom, edit.selTo);
      }
      show();
    });
    return button;
  });
  const show = () => {
    const at = alignmentAt(box.value, box.selectionStart);
    SIDES.forEach(([how], i) => sides[i].setAttribute('aria-pressed', String(how === at)));
  };
  for (const event of ['input', 'click', 'keyup', 'select', 'focus']) box.addEventListener(event, show);
  const marks = [[2, 'B', 'Bold (Ctrl+B)', 'edit-bold'], [1, 'I', 'Italic (Ctrl+I)', 'edit-italic']].map(([stars, letter, name, id]) => {
    const button = h('button', { type: 'button', class: 'tool', id, title: name, 'aria-label': name }, h('span', { translate: 'no' }, letter));
    button.addEventListener('click', () => {
      box.focus();
      starred(box, stars);
    });
    return button;
  });
  show();
  return h('div', { class: 'editor-tools', role: 'toolbar', 'aria-label': 'Text and paragraph' }, ...marks, h('span', { class: 'gap' }), ...sides);
}

function starred(box, stars) {
  const value = box.value;
  let [from, to] = [box.selectionStart, box.selectionEnd];
  const part = (c) => c !== undefined && !/[\s*]/u.test(c);
  if (from === to) {
    while (part(value[from - 1])) from -= 1;
    while (part(value[to])) to += 1;
  }
  // Stars and spaces at the ends of what was chosen stay outside the words.
  while (from < to && /[\s*]/u.test(value[from])) from += 1;
  while (to > from && /[\s*]/u.test(value[to - 1])) to -= 1;
  if (from === to) return;
  let before = 0;
  while (value[from - 1 - before] === '*') before += 1;
  let after = 0;
  while (value[to + after] === '*') after += 1;
  const there = Math.min(before, after);
  const on = stars === 2 ? there >= 2 : there % 2 === 1;
  const inner = value.slice(from, to);
  const sign = '*'.repeat(stars);
  box.setSelectionRange(on ? from - stars : from, on ? to + stars : to);
  box.ownerDocument.execCommand('insertText', false, on ? inner : `${sign}${inner}${sign}`);
  const start = on ? from - stars : from + stars;
  box.setSelectionRange(start, start + inner.length);
}
