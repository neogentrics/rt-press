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
  $('start-clear').hidden = info.recents.length === 0;
  $('start-clear').onclick = () => run('clear-recent');
  // Each book has a button to take it off the list. That changes the list only: the book stays saved, and Preferences, Backups lists it.
  $('start-recents').replaceChildren(...info.recents.map((book) => h('li', { class: 'start-row' },
    h('button', { type: 'button', class: 'start-book', 'data-book': book.id, onclick: () => run(`open-recent:${book.id}`) },
      book.title ? h('span', { class: 'start-book-title', translate: 'no' }, book.title) : h('span', { class: 'start-book-title' }, 'A book with no title'),
      book.author ? h('span', { class: 'start-book-author', translate: 'no' }, book.author) : null),
    h('button', { type: 'button', class: 'start-forget quiet', 'data-book': book.id, 'aria-label': 'Take this book off the list', title: 'Take this book off the list', onclick: () => run(`forget-recent:${book.id}`) }, '×'))));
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
        ? [h('p', null, 'In RT Story Tracker, open your book and choose File, This Project, Export for RT Press. Then open the file it saves, here.'),
          h('p', { class: 'hint' }, 'Export for RT Press comes with RT Story Tracker 3.16.1 and newer. If yours doesn’t show it, update it first.')]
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

// Sending a book back: a note about what needs looking at. `send` gives an error to show, or null when it has gone.
export function openSendBack(send) {
  const note = h('textarea', { id: 'send-back-note', rows: '5', maxlength: '2000' });
  const problem = h('p', { class: 'hint', role: 'alert' });
  const go = h('button', { type: 'button', id: 'send-back-go', class: 'primary' }, 'Send back');
  const cancel = h('button', { type: 'button', id: 'send-back-cancel' }, 'Cancel');
  const dialog = openDialog({
    id: 'send-back-dialog', labelledby: 'send-back-title', className: 'small',
    children: [
      h('h2', { id: 'send-back-title' }, 'Send Back to RT Story Tracker'),
      h('p', null, 'The chapters you corrected here go with it. The design stays here for when it comes again.'),
      h('label', { for: 'send-back-note' }, 'What needs looking at (optional)'),
      note, problem,
      h('div', { class: 'actions' }, h('span', { class: 'spacer' }), cancel, go),
    ],
  });
  cancel.addEventListener('click', () => dialog.close());
  go.addEventListener('click', async () => {
    go.disabled = true;
    problem.textContent = 'Waiting for RT Story Tracker…';
    const error = await send(note.value);
    go.disabled = false;
    if (error) problem.textContent = error;
    else dialog.close();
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
