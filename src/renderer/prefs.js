// Preferences (Ctrl+,): one window holds every setting of the app, as RT Markdown Reader's and RT Story Tracker's do: the sections
// are listed on the left and the chosen one is shown on the right. The window is as tall as its tallest section needs, up to what the
// screen allows, and only the right side scrolls when there isn't room. A click on the page beside it closes it. Each change takes
// effect at once, so there is nothing to apply. The book's own settings (edition, trim, type) stay beside the book.
import { KIND_NAMES } from './pages-ui.js';
import { LANGUAGES } from '../shared/i18n.js';
import { announce } from './apps-panel.js';
import { h, openDialog, toast } from './dom.js';
import { icon } from './icons.js';

export const PREFS_SECTIONS = [['general', 'General'], ['appearance', 'Appearance'], ['new-books', 'New books'], ['import', 'Import'], ['export', 'Export'], ['proofing', 'Proofing'], ['files', 'Files'], ['updates', 'Updates'], ['link', 'Recon Towers apps'], ['privacy', 'Privacy'], ['about', 'About']];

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
  const done = h('button', { type: 'button', class: 'primary', id: 'prefs-done' }, 'Done');
  const look = appearance.section();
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
          dialog.close();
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
    general: h('section', { id: 'prefs-general' },
      h('h3', null, 'General'),
      h('label', null, 'Language', language),
      h('p', { class: 'hint' }, 'The app’s own words, in the menus and the windows. The guides in the Help Center are in English.'),
      h('div', { id: 'prefs-tutorial' },
        h('h4', null, 'Tutorial'),
        h('p', { class: 'hint' }, 'A hands-on tour with a practice book. Your own book isn’t touched.'),
        h('p', null, h('button', { type: 'button', id: 'prefs-tour', onclick: () => { dialog.close(); run('tutorial'); } }, 'Start the tutorial')))),
    appearance: look.element,
    'new-books': h('section', { id: 'prefs-new-books' },
      h('h3', null, 'New books'),
      h('label', null, 'Author name', author),
      h('p', { class: 'hint' }, 'Put on a new book that doesn’t name its author. You can change it on each book.'),
      h('label', { class: 'check' }, tick('pref-new-on', settings.newBooks.on, async (on) => { await newBooks({ on }); startWith.disabled = !on; }), 'Start new books with these choices'),
      startWith,
      h('p', { class: 'hint' }, 'These are only where a book starts. A book you already have keeps its own, and so does a book that arrives with a layout from RT Story Tracker.'),
      h('h4', null, 'Pages at the back of new books'),
      backPages),
    import: h('section', { id: 'prefs-import' },
      h('h3', null, 'Import'),
      h('label', null, 'Chapters with no words', choose('pref-empty', [['ask', 'Bring them in, and offer to leave them out'], ['leave-out', 'Leave them out']], settings.importing.emptyChapters, (value) => save({ importing: { emptyChapters: value } }))),
      h('label', null, 'Front and back matter in the file', choose('pref-matter', [['keep', 'Keep it, as pages of their own'], ['drop', 'Leave it out']], settings.importing.matter, (value) => save({ importing: { matter: value } }))),
      h('p', { class: 'hint' }, 'Whatever is left out is named in the notes from the import. Your files are never changed.')),
    export: h('section', { id: 'prefs-export' },
      h('h3', null, 'Export'),
      h('h4', null, 'Where Save windows open'),
      h('p', null, folderName),
      h('p', { class: 'prefs-buttons' }, pickFolder, useDocuments),
      h('label', null, 'File names', choose('pref-naming', [['title', 'Title'], ['title-author', 'Title - Author'], ['author-title', 'Author - Title']], settings.exporting.naming, (value) => save({ exporting: { naming: value } }))),
      h('label', { class: 'check' }, tick('pref-versions', settings.exporting.versions, (on) => save({ exporting: { versions: on } })), 'Offer a new name each time, so an earlier file isn’t written over'),
      h('h4', { translate: 'no' }, 'PDF'),
      h('p', { class: 'hint' }, 'Fonts are always put in the file, as KDP asks. Size, paper and bleed belong to each book, on its Interior tab.'),
      h('h4', null, 'Ebook'),
      h('label', { class: 'check' }, tick('pref-ebook-cover', settings.exporting.ebookCover, (on) => save({ exporting: { ebookCover: on } })), 'Put the front cover in the ebook, when the book has one')),
    proofing: h('section', { id: 'prefs-proofing' },
      h('h3', null, 'Proofing'),
      h('label', { class: 'check' }, tick('pref-spellcheck', settings.proofing.spellcheck, (on) => save({ proofing: { spellcheck: on } })), 'Check spelling where you type'),
      h('label', null, 'Language of a new book, when its file doesn’t say', choose('pref-book-language', [['', 'English', true], ...book.bookLanguages.filter((l) => l.code !== 'en').map((l) => [l.code, l.name, true])], settings.proofing.language, (value) => save({ proofing: { language: value } }))),
      h('p', { class: 'hint' }, 'The book’s language decides how words are hyphenated.')),
    files: h('section', { id: 'prefs-files' },
      h('h3', null, 'Files'),
      h('h4', null, 'Your books'),
      books,
      h('p', { class: 'hint' }, 'Books are saved by themselves as you work, encrypted, on this computer.'),
      h('h4', null, 'Backup copies'),
      h('label', { class: 'check' }, tick('pref-auto-backup', settings.autoBackup, (on) => save({ autoBackup: on })), 'Save a backup copy when I close a book I changed'),
      h('p', null, backupButton),
      noCopies,
      copies,
      h('p', { class: 'hint' }, 'The newest five of each book are kept, on this computer. Opening a copy opens it as a book of its own and changes no other book. They don’t replace a backup on another disk.')),
    updates: h('section', { id: 'prefs-updates' },
      h('h3', null, 'Updates'),
      h('label', { class: 'check' }, updates, 'Look for new versions by itself'),
      h('label', null, 'Which versions', choose('pref-channel', [['stable', 'Finished versions'], ['test', 'Test versions too']], settings.channel, (value) => save({ channel: value }))),
      h('p', { class: 'hint' }, 'About every six hours, while the app is open, it asks GitHub whether a newer version has been released. Nothing from your book goes with the question. Turn this off and the app contacts no one. Help, then Check for Updates, still works whenever you choose.'),
      h('p', null, h('button', { type: 'button', id: 'prefs-check', onclick: () => { dialog.close(); run('check-updates'); } }, 'Check for Updates…'))),
    link: h('section', { id: 'prefs-link' },
      h('h3', null, 'Recon Towers apps'),
      // The panel itself is the toolbar's last button.
      h('label', { class: 'check' }, link, 'Let Recon Towers apps on this computer find this one and link with it')),
    privacy: h('section', { id: 'prefs-privacy' },
      h('h3', null, 'Privacy'),
      h('p', null, 'Your books are kept on this computer, encrypted. RT Press has no account and doesn’t send your books anywhere.'),
      h('p', null, 'When RT Press uses the internet:'),
      h('ul', null,
        h('li', null, 'To ask GitHub whether there is a new version, and to download it. You can turn that off under Updates.'),
        h('li', null, 'On Linux, spell check downloads its dictionary from Google. You can turn that off under Proofing.'),
        h('li', null, 'A link you click, such as Report a Problem, opens in your browser.')),
      h('p', { class: 'hint' }, 'A PDF, ebook or cover you save is an ordinary file, not encrypted, wherever you save it.')),
    about: h('section', { id: 'prefs-about' },
      h('h3', null, 'About'),
      h('p', null, h('span', { translate: 'no' }, `RT Press ${version}`)),
      h('p', null, h('button', { type: 'button', id: 'prefs-about-open', onclick: () => { dialog.close(); run('about'); } }, 'More about RT Press…'))),
  };
  // Every section sits in the same place, one over another, so the window is as tall as the tallest and does not change size as
  // the person moves between them; the ones not chosen are not drawn and cannot be reached.
  const tabs = new Map();
  const select = (id) => {
    const chosen = PREFS_SECTIONS.some(([key]) => key === id) ? id : 'general';
    for (const [key] of PREFS_SECTIONS) {
      tabs.get(key).setAttribute('aria-selected', String(key === chosen));
      tabs.get(key).tabIndex = key === chosen ? 0 : -1;
      panes[key].classList.toggle('off', key !== chosen);
      panes[key].setAttribute('aria-hidden', String(key !== chosen));
    }
    scroller.scrollTop = 0;
  };
  const onTabKey = (event, at) => {
    const last = PREFS_SECTIONS.length - 1;
    const to = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: last }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const [key] = PREFS_SECTIONS[(to + last + 1) % (last + 1)];
    select(key);
    tabs.get(key).focus();
  };
  PREFS_SECTIONS.forEach(([key, label], at) => {
    tabs.set(key, h('button', { type: 'button', role: 'tab', id: `prefs-tab-${key}`, 'aria-controls': `prefs-${key}`, onclick: () => select(key), onkeydown: (event) => onTabKey(event, at) }, label));
    panes[key].classList.add('prefs-pane');
    panes[key].setAttribute('role', 'tabpanel');
    panes[key].setAttribute('aria-labelledby', `prefs-tab-${key}`);
  });
  const scroller = h('div', { id: 'prefs-sections', class: 'prefs-panes' }, ...PREFS_SECTIONS.map(([key]) => panes[key]));
  const dialog = openDialog({
    id: 'preferences',
    labelledby: 'prefs-title',
    className: 'prefs prefs-window',
    closeOnOutside: true,
    onClose: () => look.close(),
    children: [
      h('div', { class: 'prefs-head' },
        h('h2', { id: 'prefs-title' }, 'Preferences'),
        h('button', { type: 'button', id: 'prefs-x', class: 'quiet', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('close'))),
      h('div', { class: 'prefs-body' },
        h('div', { class: 'prefs-nav', role: 'tablist', 'aria-label': 'Preferences sections' }, ...PREFS_SECTIONS.map(([key]) => tabs.get(key))),
        scroller),
      h('div', { class: 'prefs-foot' },
        h('button', { type: 'button', id: 'prefs-help', class: 'quiet', onclick: () => { dialog.close(); run('help-center'); } }, 'Help Center'),
        done),
    ],
  });
  select(section);
  done.addEventListener('click', () => dialog.close());
}
