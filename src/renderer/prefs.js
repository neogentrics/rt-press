// Preferences (Ctrl+,): the suite's one window (recon-theme's preferences.js), with every setting of the app in it. General and
// Appearance come first, then Press's own sections, then Backups, Linked Apps and Updates, which every app shares. A click on the
// page beside it closes it. Each change takes effect at once, so there is nothing to apply. The book's own settings (edition,
// trim, type) stay beside the book.
import { KIND_NAMES } from './pages-ui.js';
import { LANGUAGES } from '../shared/i18n.js';
import { announce } from './apps-panel.js';
import { h, toast } from './dom.js';
import { mountPreferences } from '../theme/preferences.js';

// Press's own sections, between Appearance and the ones every app shares; and the shared names for two of Press's.
import { claudePane } from './claude-ui.js';

const OWN = [['new-books', 'New books'], ['import', 'Import'], ['export', 'Export'], ['proofing', 'Proofing'], ['privacy', 'Privacy'], ['claude', 'AI and Claude'], ['about', 'About']];
const SHARED_NAMES = { files: 'backups', link: 'linkedApps' };

const TEXT_SIZES = [10.5, 11, 11.5, 12, 12.5, 13, 13.5, 14];
const MARGINS = [0.5, 0.625, 0.75, 0.875, 1];

export async function openPreferences({ run, setLanguage, appearance, restored, version, section = 'general' }) {
  let settings;
  let book;
  try {
    settings = await window.rtPress.appSettings();
    book = await window.rtPress.getState();
  } catch (error) {
    toast(error.message);
    return;
  }
  const save = async (changes) => {
    try {
      settings = await window.rtPress.saveAppSettings(changes);
    } catch (error) {
      toast(error.message);
    }
  };
  const backPages = h('div', { id: 'pref-back-pages' });
  const drawBackPages = () => {
    const kept = settings.backPages ?? [];
    backPages.replaceChildren(kept.length
      ? h('ul', { class: 'pref-list' }, kept.map((page, at) => h('li', null,
        h('span', { id: `pref-back-name-${at}` }, page.title ? h('span', { translate: 'no' }, page.title) : KIND_NAMES[page.kind]),
        ' ',
        h('button', { type: 'button', class: 'pref-back-remove', 'aria-describedby': `pref-back-name-${at}`, onclick: async () => { await save({ backPages: kept.filter((_, i) => i !== at) }); drawBackPages(); } }, 'Remove'))))
      : h('p', { class: 'hint' }, 'None yet. In File, Pages and Their Order, choose “Use in new books” on a page such as Also By or Stay Connected.'));
  };
  drawBackPages();
  const updates = h('input', { id: 'pref-updates', type: 'checkbox', checked: settings.autoUpdate, onchange: (event) => save({ autoUpdate: event.target.checked }) });
  // App Link: off until this is ticked, and nothing listens while it is. Turning it on or off starts or stops the listening itself.
  const link = h('input', { id: 'pref-link', type: 'checkbox', onchange: async () => {
    try {
      const status = await window.rtPress.setLink(link.checked);
      link.checked = status.on;
      announce(status);
      if (status.error) toast(status.error);
    } catch (error) {
      toast(error.message);
    }
  } });
  window.rtPress.linkStatus().then((status) => { link.checked = status.on; }).catch(() => {});
  const choose = (id, options, value, onChange) => {
    const select = h('select', { id, onchange: () => onChange(select.value) }, options.map(([key, label, plain]) => h('option', { value: key, ...(plain ? { translate: 'no' } : {}) }, label)));
    select.value = value;
    return select;
  };
  const tick = (id, checked, onChange) => h('input', { id, type: 'checkbox', checked, onchange: (event) => onChange(event.target.checked) });

  // What a book that is new here starts with.
  const trims = book.choices.paperback;
  const trimKey = (t) => `${t.width_in}x${t.height_in}`;
  const newBooks = (changes) => save({ newBooks: changes });
  const papers = h('select', { id: 'pref-paper', onchange: () => newBooks({ paper: papers.value }) });
  const drawPapers = () => {
    const trim = trims.find((t) => trimKey(t) === trimKey(settings.newBooks.trim)) ?? trims[0];
    papers.replaceChildren(...trim.papers.map((paper) => h('option', { value: paper.id }, paper.label)));
    papers.value = trim.papers.some((paper) => paper.id === settings.newBooks.paper) ? settings.newBooks.paper : trim.papers[0].id;
  };
  const trimBox = choose('pref-trim', trims.map((t) => [trimKey(t), t.label, true]), trimKey(settings.newBooks.trim), async (key) => {
    const trim = trims.find((t) => trimKey(t) === key);
    await newBooks({ trim: { width_in: trim.width_in, height_in: trim.height_in }, paper: trim.papers.some((paper) => paper.id === settings.newBooks.paper) ? settings.newBooks.paper : trim.papers[0].id });
    drawPapers();
  });
  drawPapers();
  const author = h('input', { id: 'pref-author', type: 'text', maxlength: '200', autocomplete: 'off', value: settings.newBooks.author, onchange: () => newBooks({ author: author.value }) });
  const startWith = h('fieldset', { id: 'pref-new-choices', class: 'prefs-group', disabled: !settings.newBooks.on },
    h('label', null, 'Book size', trimBox),
    h('label', null, 'Paper', papers),
    h('label', { class: 'check' }, tick('pref-bleed', settings.newBooks.bleed, (on) => newBooks({ bleed: on })), 'Bleed, for pictures that run off the page'),
    h('label', null, 'Design (fonts and chapter openings)', choose('pref-book-theme', book.bookThemes.map((t) => [t.id, t.name, true]), settings.newBooks.book_theme, (id) => newBooks({ book_theme: id }))),
    h('label', null, 'Text size', choose('pref-body', [['', 'As the design says'], ...TEXT_SIZES.map((n) => [String(n), `${n} pt`, true])], settings.newBooks.body_pt === null ? '' : String(settings.newBooks.body_pt), (value) => newBooks({ body_pt: value ? Number(value) : null }))),
    h('label', null, 'Inside margin', choose('pref-inside', [['', 'From the page count, as KDP asks'], ...MARGINS.map((n) => [String(n), `${n} in`, true])], settings.newBooks.inside_in === null ? '' : String(settings.newBooks.inside_in), (value) => newBooks({ inside_in: value ? Number(value) : null }))),
    h('label', { class: 'check' }, tick('pref-right', settings.newBooks.titles_on_right, (on) => newBooks({ titles_on_right: on })), 'Chapters start on a right-hand page'));

  // Where saved files are offered.
  const folderName = h('span', { id: 'pref-folder-name' });
  const useDocuments = h('button', { type: 'button', id: 'pref-folder-clear', onclick: async () => { await save({ exporting: { folder: '' } }); drawFolder(); } }, 'Use Documents');
  const drawFolder = () => {
    folderName.replaceChildren(settings.exporting.folder ? h('span', { translate: 'no' }, settings.exporting.folder) : h('span', null, 'Documents'));
    useDocuments.hidden = !settings.exporting.folder;
  };
  drawFolder();
  const pickFolder = h('button', { type: 'button', id: 'pref-folder', onclick: async () => {
    try {
      settings = await window.rtPress.chooseSaveFolder();
      drawFolder();
    } catch (error) {
      toast(error.message);
    }
  } }, 'Choose a folder…');

  // Books and their backup copies.
  const books = h('ul', { id: 'pref-books', class: 'prefs-list' });
  const copies = h('ul', { id: 'pref-backups', class: 'prefs-list' });
  const noCopies = h('p', { id: 'pref-no-backups', class: 'hint' }, 'No backup copies yet.');
  const drawFiles = (info) => {
    if (info.books) books.replaceChildren(...info.books.map((b) => h('li', null, b.title ? h('span', { translate: 'no' }, b.title) : h('span', null, 'A book with no title'))));
    noCopies.hidden = info.backups.length > 0;
    copies.replaceChildren(...info.backups.map((copy) => h('li', null,
      h('span', null, copy.title ? h('span', { translate: 'no' }, copy.title) : h('span', null, 'A book with no title'), h('span', { class: 'prefs-when', translate: 'no' }, new Date(copy.at).toLocaleString(document.documentElement.lang || undefined))),
      h('button', { type: 'button', class: 'pref-restore', onclick: async () => {
        try {
          const result = await window.rtPress.restoreBackup(copy.id, copy.stamp);
          if (result.error) {
            toast(result.error);
            return;
          }
          prefs.close();
          restored(result);
        } catch (error) {
          toast(error.message);
        }
      } }, 'Open this copy'))));
  };
  window.rtPress.filesInfo().then(drawFiles).catch((error) => toast(error.message));
  const backupButton = h('button', { type: 'button', id: 'pref-backup-now', onclick: async () => {
    try {
      drawFiles(await window.rtPress.backupNow());
      toast('A backup copy was saved.');
    } catch (error) {
      toast(error.message);
    }
  } }, 'Save a backup copy now');
  // Each language is offered under its own name, which is never translated.
  const language = h('select', { id: 'pref-language', onchange: async (event) => { await save({ language: event.target.value }); setLanguage(settings.resolvedLanguage); } },
    h('option', { value: 'system' }, 'Follow System'),
    LANGUAGES.map((l) => h('option', { value: l.code, translate: 'no' }, l.name)));
  language.value = settings.language;
  const panes = {
    general: h('div', { id: 'prefs-general' },
      h('label', null, 'Language', language),
      h('p', { class: 'hint' }, 'The app’s own words, in the menus and the windows. The guides in the Help Center are in English.'),
      h('div', { id: 'prefs-tutorial' },
        h('h4', null, 'Tutorial'),
        h('p', { class: 'hint' }, 'A hands-on tour with a practice book. Your own book isn’t touched.'),
        h('p', null, h('button', { type: 'button', id: 'prefs-tour', onclick: () => { prefs.close(); run('tutorial'); } }, 'Start the tutorial')))),
    'new-books': h('div', { id: 'prefs-new-books' },
      h('label', null, 'Author name', author),
      h('p', { class: 'hint' }, 'Put on a new book that doesn’t name its author. You can change it on each book.'),
      h('label', { class: 'check' }, tick('pref-new-on', settings.newBooks.on, async (on) => { await newBooks({ on }); startWith.disabled = !on; }), 'Start new books with these choices'),
      startWith,
      h('p', { class: 'hint' }, 'These are only where a book starts. A book you already have keeps its own, and so does a book that arrives with a layout from RT Story Tracker.'),
      h('h4', null, 'Pages at the back of new books'),
      backPages),
    import: h('div', { id: 'prefs-import' },
      h('label', null, 'Chapters with no words', choose('pref-empty', [['ask', 'Bring them in, and offer to leave them out'], ['leave-out', 'Leave them out']], settings.importing.emptyChapters, (value) => save({ importing: { emptyChapters: value } }))),
      h('label', null, 'Front and back matter in the file', choose('pref-matter', [['keep', 'Keep it, as pages of their own'], ['drop', 'Leave it out']], settings.importing.matter, (value) => save({ importing: { matter: value } }))),
      h('p', { class: 'hint' }, 'Whatever is left out is named in the notes from the import. Your files are never changed.')),
    export: h('div', { id: 'prefs-export' },
      h('h4', null, 'Where Save windows open'),
      h('p', null, folderName),
      h('p', { class: 'prefs-buttons' }, pickFolder, useDocuments),
      h('label', null, 'File names', choose('pref-naming', [['title', 'Title'], ['title-author', 'Title - Author'], ['author-title', 'Author - Title']], settings.exporting.naming, (value) => save({ exporting: { naming: value } }))),
      h('label', { class: 'check' }, tick('pref-versions', settings.exporting.versions, (on) => save({ exporting: { versions: on } })), 'Offer a new name each time, so an earlier file isn’t written over'),
      h('h4', { translate: 'no' }, 'PDF'),
      h('p', { class: 'hint' }, 'Fonts are always put in the file, as KDP asks. Size, paper and bleed belong to each book, on its Interior tab.'),
      h('h4', null, 'Ebook'),
      h('label', { class: 'check' }, tick('pref-ebook-cover', settings.exporting.ebookCover, (on) => save({ exporting: { ebookCover: on } })), 'Put the front cover in the ebook, when the book has one')),
    proofing: h('div', { id: 'prefs-proofing' },
      h('label', { class: 'check' }, tick('pref-spellcheck', settings.proofing.spellcheck, (on) => save({ proofing: { spellcheck: on } })), 'Check spelling where you type'),
      h('label', null, 'Language of a new book, when its file doesn’t say', choose('pref-book-language', [['', 'English', true], ...book.bookLanguages.filter((l) => l.code !== 'en').map((l) => [l.code, l.name, true])], settings.proofing.language, (value) => save({ proofing: { language: value } }))),
      h('p', { class: 'hint' }, 'The book’s language decides how words are hyphenated.')),
    files: h('div', { id: 'prefs-files' },
      h('h4', null, 'Your books'),
      books,
      h('p', { class: 'hint' }, 'Books are saved by themselves as you work, encrypted, on this computer.'),
      h('h4', null, 'Backup copies'),
      h('label', { class: 'check' }, tick('pref-auto-backup', settings.autoBackup, (on) => save({ autoBackup: on })), 'Save a backup copy when I close a book I changed'),
      h('p', null, backupButton),
      noCopies,
      copies,
      h('p', { class: 'hint' }, 'The newest five of each book are kept, on this computer. Opening a copy opens it as a book of its own and changes no other book. They don’t replace a backup on another disk.')),
    updates: h('div', { id: 'prefs-updates' },
      h('label', { class: 'check' }, updates, 'Look for new versions by itself'),
      h('label', null, 'Which versions', choose('pref-channel', [['stable', 'Finished versions'], ['test', 'Test versions too']], settings.channel, (value) => save({ channel: value }))),
      h('p', { class: 'hint' }, 'About every six hours, while the app is open, it asks GitHub whether a newer version has been released. Nothing from your book goes with the question. Turn this off and the app contacts no one. Help, then Check for Updates, still works whenever you choose.'),
      h('p', null, h('button', { type: 'button', id: 'prefs-check', onclick: () => { prefs.close(); run('check-updates'); } }, 'Check for Updates…'))),
    link: h('div', { id: 'prefs-link' },
      // The panel itself is the toolbar's last button.
      h('label', { class: 'check' }, link, 'Let Recon Towers apps on this computer find this one and link with it')),
    privacy: h('div', { id: 'prefs-privacy' },
      h('p', null, 'Your books are kept on this computer, encrypted. RT Press has no account and doesn’t send your books anywhere.'),
      h('p', null, 'When RT Press uses the internet:'),
      h('ul', null,
        h('li', null, 'To ask GitHub whether there is a new version, and to download it. You can turn that off under Updates.'),
        h('li', null, 'On Linux, spell check downloads its dictionary from Google. You can turn that off under Proofing.'),
        h('li', null, 'A link you click, such as Report a Problem, opens in your browser.')),
      h('p', null, 'If you turn on Connect Claude, what Claude reads goes to Anthropic through Claude’s own app.'),
      h('p', { class: 'hint' }, 'A PDF, ebook or cover you save is an ordinary file, not encrypted, wherever you save it.')),
    claude: claudePane(),
    about: h('div', { id: 'prefs-about' },
      h('p', null, h('span', { translate: 'no' }, `RT Press ${version}`)),
      h('p', null, h('button', { type: 'button', id: 'prefs-about-open', onclick: () => { prefs.close(); run('about'); } }, 'More about RT Press…'))),
  };
  const look = appearance.forPreferences();
  document.getElementById('preferences')?.remove();
  const into = (key) => (host) => host.append(panes[key]);
  let unwatch = () => {};
  const prefs = mountPreferences({
    appearance: look.options,
    general: into('general'),
    sections: OWN.map(([id, label]) => ({ id, label, render: into(id) })),
    backups: into('files'),
    linkedApps: into('link'),
    updates: into('updates'),
    onHelp: () => { prefs.close(); run('help-center'); },
    onClose: () => { unwatch(); prefs.destroy(); },
  });
  const { dialog } = prefs;
  dialog.id = 'preferences';
  // The window's parts answer to the names Press has always given them.
  const name = (selector, id) => { const found = dialog.querySelector(selector); if (found) found.id = id; };
  name('.rt-prefs-head h2', 'prefs-title');
  dialog.setAttribute('aria-labelledby', 'prefs-title');
  name('.rt-prefs-head .rt-x', 'prefs-x');
  name('.rt-prefs-done', 'prefs-done');
  name('.rt-prefs-foot [data-util="help"]', 'prefs-help');
  name('.rt-prefs-pane', 'prefs-sections');
  for (const key of ['general', 'appearance', ...OWN.map(([id]) => id), 'files', 'link', 'updates']) name(`.rt-prefs-nav [data-section="${SHARED_NAMES[key] ?? key}"]`, `prefs-tab-${key}`);
  // A click beside the window closes it, as it did before.
  const outside = (event) => {
    const box = dialog.getBoundingClientRect();
    return event.target === dialog && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom);
  };
  let pressedOutside = false;
  dialog.addEventListener('mousedown', (event) => { pressedOutside = outside(event); });
  dialog.addEventListener('click', (event) => {
    const close = pressedOutside && outside(event);
    pressedOutside = false;
    if (close) prefs.close();
  });
  unwatch = appearance.watch(() => { prefs.update(look.choice()); look.draw(); });
  prefs.open(SHARED_NAMES[section] ?? section);
}
