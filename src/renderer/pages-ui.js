// The book's pages in their order: add one, change its words, move it, take it out. A change takes effect at once. The words
// are edited as plain text (see shared/page-text.js).
import { h, openDialog, toast } from './dom.js';
import { icon } from './icons.js';
import { alignText, alignmentAt } from '../main/core/align/align.js';

export const KIND_NAMES = {
  page: 'Picture page', 'title-page': 'Title page', copyright: 'Copyright', dedication: 'Dedication', acknowledgements: 'Acknowledgements', contents: 'Contents', introduction: 'Introduction', note: 'Note to the reader', prologue: 'Prologue', part: 'Part', chapter: 'Chapter', art: 'Picture page', epilogue: 'Epilogue', appendix: 'Appendix', preview: 'Preview of the next book', 'also-by': 'Also by', 'stay-connected': 'Stay connected', other: 'Another page',
};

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
  const subtitle = page.generated ? null : h('input', { id: 'edit-subtitle', type: 'text', maxlength: '300', autocomplete: 'off', value: page.subtitle });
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
  const fit = picture ? h('select', { id: 'edit-fit' }, h('option', { value: 'bleed' }, 'To the edge of the page (with bleed)'), h('option', { value: 'margins' }, 'Whole, inside the margins')) : null;
  const side = picture ? h('select', { id: 'edit-side' }, h('option', { value: 'right' }, 'On a right-hand page'), h('option', { value: 'left' }, 'On a left-hand page'), h('option', { value: 'next' }, 'On the next page')) : null;
  if (fit) fit.value = page.fit;
  if (side) side.value = page.side;
  const shown = picture ? h('span', { id: 'edit-picture-name', translate: 'no' }, `${picture.name} (${picture.width} × ${picture.height} px)`) : null;
  const another = picture && replacePicture ? h('button', { type: 'button', id: 'edit-picture' }, 'Choose another picture…') : null;
  another?.addEventListener('click', async () => {
    const fresh = await replacePicture();
    if (fresh?.picture) shown.textContent = `${fresh.picture.name} (${fresh.picture.width} × ${fresh.picture.height} px)`;
  });
  const yes = h('button', { type: 'button', class: 'primary', id: 'edit-save' }, 'Save');
  const no = h('button', { type: 'button', id: 'edit-cancel' }, 'Cancel');
  const dialog = openDialog({
    id: 'page-editor', labelledby: 'editor-title', className: 'editor',
    children: [
      h('h2', { id: 'editor-title' }, 'Edit the page'),
      page.kind === 'title-page' && page.generated ? h('p', { class: 'hint' }, 'The title page is made from the book’s title, subtitle and author.') : h('label', null, picture ? 'Name' : 'Title', title),
      picture ? h('p', { class: 'hint' }, 'The name is for you: it isn’t printed on the page.') : null,
      picture ? h('p', { class: 'drawing' }, another, shown) : null,
      fit ? h('label', null, 'The picture goes', fit) : null,
      side ? h('label', null, 'The page is', side) : null,
      picture ? h('p', { class: 'hint' }, 'To the edge of the page needs Bleed on, and a picture with 300 pixels to the inch or more at that size. A picture on a left-hand page that would otherwise be blank fills it.') : null,
      subtitle ? h('label', null, 'Subtitle', subtitle) : null,
      tools,
      text ? h('label', null, 'Text', text) : null,
      text ? h('p', { class: 'hint' }, 'A blank line ends a paragraph. *Italic* and **bold** go between stars. A line with only * * * is a scene break. A line that starts with > belongs to a letter, a log or a sign, and one that starts with ## is a heading. End a line with \\ to keep the line break.') : null,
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
      ...(fit ? { fit: fit.value, side: side.value } : {}),
    };
  }
  dialog.typed = () => ({ id: page.id, changes: changes() });
  async function keep() {
    if (!(await save(changes()))) return false;
    dialog.close();
    return true;
  }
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
