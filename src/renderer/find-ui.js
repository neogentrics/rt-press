// Find and Replace (Edit menu): looks through the words of the whole book and lists the pages that hold them. A page that can be
// corrected here opens in the page editor. Replacing changes every match at once, after a backup copy of the book is made.
import { h, openDialog, toast } from './dom.js';
import { KIND_NAMES, openEditor } from './pages-ui.js';

const last = { query: '', matchCase: false, at: -1 };

export function openFind({ replace = false, next = false, changed }) {
  const open = document.getElementById('find');
  if (open) {
    if (next) open.next();
    return;
  }
  const query = h('input', { id: 'find-query', type: 'text', maxlength: '500', autocomplete: 'off', value: last.query });
  const matchCase = h('input', { id: 'find-case', type: 'checkbox', checked: last.matchCase });
  const by = replace ? h('input', { id: 'find-replacement', type: 'text', maxlength: '2000', autocomplete: 'off' }) : null;
  const said = h('p', { id: 'find-said', class: 'hint', role: 'status' });
  const list = h('ul', { id: 'find-results', class: 'find-results' });
  const go = h('button', { type: 'submit', id: 'find-go', class: replace ? '' : 'primary' }, 'Find');
  const all = replace ? h('button', { type: 'button', id: 'find-replace', class: 'primary' }, 'Replace all') : null;
  const done = h('button', { type: 'button', id: 'find-done' }, 'Close');

  const edit = async (id) => {
    const page = await window.rtPress.readPage(id);
    if (page.error) {
      toast(page.error);
      return;
    }
    openEditor(page, async (changes) => {
      const result = await window.rtPress.editPage(id, changes);
      if (result.error) {
        toast(result.error);
        return null;
      }
      changed(result);
      search();
      return result;
    });
  };

  async function search() {
    Object.assign(last, { query: query.value, matchCase: matchCase.checked });
    list.replaceChildren();
    if (!query.value) {
      said.textContent = '';
      return [];
    }
    const { matches } = await window.rtPress.findText(query.value, { matchCase: matchCase.checked });
    const count = matches.reduce((n, m) => n + m.count, 0);
    said.textContent = count ? `Found: ${count}` : 'Those words aren’t in the book.';
    list.replaceChildren(...matches.map((match) => h('li', null,
      h('span', { class: 'find-page' },
        match.title ? h('strong', { translate: 'no' }, match.title) : h('strong', null, KIND_NAMES[match.type] ?? 'A page'),
        h('span', { class: 'find-count', translate: 'no' }, ` (${match.count})`),
        h('span', { class: 'find-sample', translate: 'no' }, match.sample)),
      match.editable ? h('button', { type: 'button', class: 'find-open', onclick: () => edit(match.id) }, 'Edit') : null)));
    return matches;
  }

  const form = h('form', { class: 'find-form' },
    h('label', null, 'Find', query),
    by ? h('label', null, 'Replace with', by) : null,
    h('label', { class: 'check' }, matchCase, 'Match capital and small letters'),
    replace ? h('p', { class: 'hint' }, 'Replace all changes every match on the pages that can be corrected here. A backup copy of the book is saved first: you’ll find it in Preferences, under Backups.') : null);
  const dialog = openDialog({
    id: 'find', labelledby: 'find-title', className: 'find',
    children: [h('h2', { id: 'find-title' }, replace ? 'Replace' : 'Find'), form, said, list, h('div', { class: 'actions' }, h('span', { class: 'spacer' }), done, go, all)],
  });
  form.append(h('button', { type: 'submit', hidden: true }));
  const run = async () => {
    last.at = -1;
    await search();
  };
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    run();
  });
  go.addEventListener('click', run);
  matchCase.addEventListener('change', () => { if (query.value) run(); });
  all?.addEventListener('click', async () => {
    if (!query.value) return;
    let result;
    try {
      result = await window.rtPress.replaceText(query.value, by.value, { matchCase: matchCase.checked });
    } catch (error) {
      toast(error.message);
      return;
    }
    if (result.error) {
      toast(result.error);
      return;
    }
    changed(result.state);
    await search();
    said.textContent = `Replaced: ${result.replaced}`;
  });
  done.addEventListener('click', () => dialog.close());
  dialog.next = async () => {
    if (!list.children.length) await search();
    const rows = [...list.children];
    if (!rows.length) return;
    last.at = (last.at + 1) % rows.length;
    rows.forEach((row, at) => row.classList.toggle('current', at === last.at));
    rows[last.at].scrollIntoView({ block: 'nearest' });
    (rows[last.at].querySelector('button') ?? query).focus();
  };
  query.focus();
  if (next && last.query) dialog.next();
}
