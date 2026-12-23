// Paperback and hardcover together, on the Interior tab: which editions, each one's size and ISBN, and one button that builds and
// saves them all. The building is the main process's.
import { $, h } from './dom.js';

const NAMES = { paperback: 'Paperback', hardcover: 'Hardcover' };
const size = (t) => `${t.width_in} × ${t.height_in} in`;

export function createEditions() {
  let busy = false;

  function show(state) {
    if (!state) return;
    $('editions-covers').checked = state.covers;
    $('editions-list').replaceChildren(...state.list.map((e) => {
      const on = h('input', { id: `edition-on-${e.edition}`, type: 'checkbox' });
      on.checked = e.on;
      on.addEventListener('change', () => change({ edition: e.edition, on: on.checked }));
      const trim = h('select', { id: `edition-trim-${e.edition}` }, ...e.trims.map((t, i) => h('option', { value: String(i), translate: 'no' }, size(t))));
      trim.value = String(e.trims.findIndex((t) => t.width_in === e.trim.width_in && t.height_in === e.trim.height_in));
      trim.addEventListener('change', () => change({ edition: e.edition, trim: e.trims[Number(trim.value)] }));
      const isbn = h('input', { id: `edition-isbn-${e.edition}`, type: 'text', maxlength: '40', autocomplete: 'off' });
      isbn.value = e.isbn;
      isbn.addEventListener('change', () => change({ edition: e.edition, isbn: isbn.value }));
      return h('fieldset', { class: 'edition' },
        h('legend', null, h('label', { class: 'check' }, on, ' ', h('span', null, NAMES[e.edition]))),
        h('div', { class: 'pair' }, h('label', null, h('span', null, 'Trim size'), ' ', trim), h('label', null, h('span', null, 'ISBN'), ' ', isbn)),
        e.instead ? h('p', { class: 'hint' }, h('span', null, 'This size isn’t offered for this edition, so the nearest is chosen:'), ' ', h('span', { translate: 'no' }, `${size(e.instead)} → ${size(e.trim)}`)) : null);
    }));
  }

  const change = async (changes) => show(await window.rtPress.setEditions(changes));
  const refresh = async () => show(await window.rtPress.getEditions());

  async function save() {
    if (busy) return;
    busy = true;
    const status = $('editions-status');
    $('editions-save').disabled = true;
    status.textContent = 'Building the editions…';
    try {
      const done = await window.rtPress.saveEditions();
      if (done?.cancelled) status.textContent = '';
      else if (done?.error) status.textContent = done.error;
      else status.replaceChildren(h('span', null, 'Saved:'), ' ', h('span', { translate: 'no' }, done.files.join(', ')));
    } finally {
      busy = false;
      $('editions-save').disabled = false;
    }
  }

  return {
    wire() {
      $('editions').addEventListener('toggle', () => { if ($('editions').open) refresh(); });
      $('editions-covers').addEventListener('change', () => change({ covers: $('editions-covers').checked }));
      $('editions-save').addEventListener('click', save);
    },
    // A new book, site or size is read again while the section is open.
    refresh: () => { if ($('editions').open) refresh(); },
  };
}
