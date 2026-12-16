// The start screen: what Press shows when no book is open, and what Import from RT Story Tracker says. The layout of the start
// screen is RT Markdown Reader's: the ways in, and the books opened before.
import { $, h, openDialog, toast } from './dom.js';

export function drawStart(info, run) {
  $('start').hidden = !info.atStart;
  document.querySelector('.layout').hidden = info.atStart;
  document.body.dataset.start = String(info.atStart);
  const close = $('tb-close');
  if (close) close.hidden = info.atStart;
  if (!info.atStart) return;
  $('start-none').hidden = info.recents.length > 0;
  $('start-recents').replaceChildren(...info.recents.map((book) => h('li', null,
    h('button', { type: 'button', class: 'start-book', 'data-book': book.id, onclick: () => run(`open-recent:${book.id}`) },
      book.title ? h('span', { class: 'start-book-title', translate: 'no' }, book.title) : h('span', { class: 'start-book-title' }, 'A book with no title'),
      book.author ? h('span', { class: 'start-book-author', translate: 'no' }, book.author) : null))));
}

export async function openStoryTracker(run) {
  const { installed } = await window.rtPress.storyTrackerHere();
  const file = h('button', { type: 'button', id: 'tracker-file', class: installed ? '' : 'primary' }, 'Open a book file exported for RT Press…');
  const cancel = h('button', { type: 'button', id: 'tracker-cancel' }, 'Cancel');
  const open = installed ? h('button', { type: 'button', id: 'tracker-open', class: 'primary' }, 'Open RT Story Tracker') : null;
  const dialog = openDialog({
    id: 'tracker', labelledby: 'tracker-title', className: 'small',
    children: [
      h('h2', { id: 'tracker-title' }, 'Import from RT Story Tracker'),
      installed
        ? [h('p', null, 'Open RT Story Tracker, choose your book there and click Send to RT Press. RT Press asks before it opens what arrives.'),
          h('p', { class: 'hint' }, 'Send to RT Press and Export for RT Press come with RT Story Tracker 3.17. If yours doesn’t show them yet, update it first.')]
        : h('p', null, 'RT Story Tracker isn’t installed on this computer. If you have a book file it exported for RT Press, you can open that. A file locked with a password works too.'),
      h('div', { class: 'actions stack' }, open, file, cancel),
    ],
  });
  cancel.addEventListener('click', () => dialog.close());
  file.addEventListener('click', () => {
    dialog.close();
    run('open-book');
  });
  open?.addEventListener('click', async () => {
    try {
      await window.rtPress.openApp('rt-story-tracker');
      dialog.close();
    } catch (error) {
      toast(error.message);
    }
  });
}

// Before a book is put away: a page that is being written is saved, dropped or gone back to. Answers whether to go on.
export function settleEditor() {
  const editor = $('page-editor');
  if (!editor?.open || !editor.dataset.dirty) return Promise.resolve(true);
  return new Promise((resolve) => {
    const save = h('button', { type: 'button', class: 'primary', id: 'unsaved-save' }, 'Save and close');
    const drop = h('button', { type: 'button', id: 'unsaved-drop' }, 'Close without saving');
    const stay = h('button', { type: 'button', id: 'unsaved-stay' }, 'Keep editing');
    let answer = false;
    const ask = openDialog({
      id: 'unsaved', labelledby: 'unsaved-title', className: 'small', onClose: () => resolve(answer),
      children: [h('h2', { id: 'unsaved-title' }, 'Save the page you are editing?'), h('p', null, 'It has changes that aren’t saved yet.'), h('div', { class: 'actions stack' }, save, drop, stay)],
    });
    stay.addEventListener('click', () => ask.close());
    drop.addEventListener('click', () => {
      answer = true;
      ask.close();
    });
    save.addEventListener('click', async () => {
      editor.saved = null;
      $('edit-save').click();
      answer = Boolean(await editor.saved);
      ask.close();
    });
    save.focus();
  });
}

export function openShortcuts(commands, pretty) {
  const rows = commands.filter((c) => c.accelerator).map((c) => h('tr', null, h('th', { scope: 'row' }, c.label), h('td', { translate: 'no' }, pretty(c.accelerator))));
  const done = h('button', { type: 'button', class: 'primary', id: 'keys-done' }, 'Done');
  const dialog = openDialog({
    id: 'keys', labelledby: 'keys-title', className: 'small',
    children: [h('h2', { id: 'keys-title' }, 'Keyboard Shortcuts'), h('table', { class: 'keys' }, h('tbody', null, rows)), h('div', { class: 'actions' }, h('span', { class: 'spacer' }), done)],
  });
  done.addEventListener('click', () => dialog.close());
  done.focus();
}
