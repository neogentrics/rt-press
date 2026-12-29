'use strict';
const { REPO } = require('../shared/about');
// The menu bar, written as plain data so it can be tested without a window, and the list of commands taken from it. Every command in
// a menu can also be run by name from Go to (Ctrl+K, then >), so the menus can stay short. The shape is RT Author Desk's (cc3c19e),
// which follows RT Markdown Reader: File, Edit, View and Help, rarely used things in submenus, and Help in the suite's order.
// There's no Reload on purpose: it would throw away whatever is half typed.

const NAME = 'RT Press';

// View → Theme, Look and Colour-Safe Colours, as RT Markdown Reader has them. They are there only when this build carries the
// suite's themes: Follow System; the first group of the suite's list, its light themes and then its dark ones; and each other
// group in a menu of its own, under the list's heading for it.
function appearanceItems(appearance, change, customize) {
  if (!appearance?.themes?.length) return [];
  const { themes, groups = [], looks, colorSafe, settings } = appearance;
  const radio = (id, label, checked, changes) => ({ id, label, type: 'radio', checked, click: () => change(changes) });
  // A tick and not a radio button for the themes: they are in several menus and parts of menus, and a menu that is about to
  // show ticks the first radio button of any part that has none ticked.
  const tick = (id, label, checked, changes) => ({ ...radio(id, label, checked, changes), type: 'checkbox' });
  const theme = (t) => tick(`theme-${t.id}`, t.label, settings.theme === t.id, { theme: t.id, mode: t.tone });
  const [first, ...others] = groups.length ? groups : [{ id: null }];
  const shared = themes.filter((t) => t.group === first.id);
  const [light, dark] = [shared.filter((t) => t.tone !== 'dark'), shared.filter((t) => t.tone === 'dark')];
  const rest = others.map((g) => ({ label: g.label, submenu: themes.filter((t) => t.group === g.id).map(theme) })).filter((g) => g.submenu.length);
  const parts = [[tick('theme-system', 'Follow System', settings.theme === 'system', { theme: 'system', mode: 'auto' })], light.map(theme), dark.map(theme), rest].filter((part) => part.length);
  return [
    { label: 'Theme', submenu: parts.flatMap((part, i) => (i ? [{ type: 'separator' }, ...part] : part)) },
    ...(looks.length > 1 ? [{ label: 'Look', submenu: looks.map((l) => radio(`look-${l.id}`, l.label, settings.surface === l.id, { surface: l.id })) }] : []),
    ...(colorSafe ? [{ id: 'color-safe', label: 'Colour-Safe Colours', type: 'checkbox', checked: settings.colorSafe, click: () => change({ colorSafe: !settings.colorSafe }) }] : []),
    // Customize Theme works on the suite's themes, so it needs them.
    ...(appearance.state === 'ready' ? [customize] : []),
    { type: 'separator' },
  ];
}

/**
 * The menus. `send(name)` tells the window what to do, `actions` are the few things the main process does itself, `state` says what is
 * true now (is there a book, a finished file, an update ready), and the menu is built again whenever that changes.
 */
function menuTemplate({ send, actions = {}, state = {}, version = '', platform = process.platform, name = NAME }) {
  const isMac = platform === 'darwin';
  const act = (id, label, accelerator, click, extra = {}) => ({ id, label, ...(accelerator ? { accelerator } : {}), click, ...extra });
  const tell = (id, label, accelerator, extra) => act(id, label, accelerator, () => send(id), extra);
  const role = (kind, label) => ({ role: kind, label });
  const separator = { type: 'separator' };
  const about = act('about', `About ${name} ${version}`.trim(), null, () => send('about'));
  const preferences = (accelerator) => tell('preferences', 'Preferences…', accelerator);
  const update = state.update?.state === 'ready'
    ? act('restart-to-update', `Restart to Update (${state.update.version})`, null, () => actions.installUpdate?.())
    : tell('check-updates', 'Check for Updates…', null);

  return [
    ...(isMac
      ? [{ label: name, submenu: [about, separator, preferences('Cmd+,'), separator, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, separator, role('quit', 'Quit')] }]
      : []),
    {
      label: '&File',
      submenu: [
        tell('new-book', 'Start a New Book', 'CmdOrCtrl+N'),
        tell('new-picture-book', 'Start a New Picture Book'),
        {
          label: 'Open Recent',
          submenu: state.recents?.length
            // An & in a title would be read as the letter to underline. Clear Recent empties the list only: no book is deleted.
            ? [...state.recents.map((book) => tell(`open-recent:${book.id}`, (book.title || book.id).replace(/&/g, '&&'), null)), separator, tell('clear-recent', 'Clear Recent', null)]
            : [{ label: 'No books yet', enabled: false }],
        },
        tell('open-book', 'Open a Book File…', 'CmdOrCtrl+Shift+O'),
        tell('import-story-tracker', 'Import from RT Story Tracker…', null),
        tell('send-back', 'Send Back to RT Story Tracker…', null, { enabled: Boolean(state.canSendBack) && !state.building }),
        tell('import-chapters', 'Import Chapters…', 'CmdOrCtrl+O'),
        separator,
        tell('book-details', 'Book Details', null, { enabled: Boolean(state.hasBook) }),
        tell('book-pages', 'Pages and Their Order…', null, { enabled: Boolean(state.hasBook) && !state.building }),
        separator,
        tell('build', 'Build the Interior', 'CmdOrCtrl+Return', { enabled: Boolean(state.hasBook) && !state.building }),
        tell('save-pdf', 'Save PDF…', 'CmdOrCtrl+S', { enabled: Boolean(state.canSave) }),
        tell('send-desk', 'Send to RT Author Desk…', null, { enabled: Boolean(state.canSave) && !state.outForEditing && !state.building }),
        {
          label: 'Export',
          submenu: [
            tell('export-cover', 'Cover PDF…', null, { enabled: Boolean(state.hasBook) && !state.building }),
            tell('export-template', 'Template for a Cover Artist…', null, { enabled: Boolean(state.hasBook) && !state.building }),
            tell('save-ebook', 'Ebook (EPUB)…', 'CmdOrCtrl+Shift+E', { enabled: Boolean(state.hasBook) && !state.building }),
            separator,
            tell('export-docx', 'Word Manuscript…', null, { enabled: Boolean(state.hasBook) && !state.building }),
            tell('export-md', 'Markdown…', null, { enabled: Boolean(state.hasBook) && !state.building }),
            tell('export-html', 'Web Page…', null, { enabled: Boolean(state.hasBook) && !state.building }),
            tell('export-txt', 'Plain Text…', null, { enabled: Boolean(state.hasBook) && !state.building }),
            tell('export-narration', 'Narration Script for an Audiobook…', null, { enabled: Boolean(state.hasBook) && !state.building }),
            tell('export-audio-cover', 'Audiobook Cover…', null, { enabled: Boolean(state.hasBook) && !state.building }),
          ],
        },
        tell('backup-now', 'Save a Backup Copy', null, { enabled: Boolean(state.hasBook) && !state.atStart && !state.building }),
        tell('close-book', 'Close Book', 'CmdOrCtrl+W', { enabled: !state.atStart && !state.building }),
        ...(isMac ? [] : [separator, preferences('Ctrl+,'), role('quit', 'Quit')]),
      ],
    },
    {
      label: '&Edit',
      submenu: [role('undo', 'Undo'), role('redo', 'Redo'), separator, role('cut', 'Cut'), role('copy', 'Copy'), role('paste', 'Paste'), role('selectAll', 'Select All'), separator,
        tell('find-text', 'Find…', 'CmdOrCtrl+F', { enabled: Boolean(state.hasBook) && !state.atStart }),
        tell('find-next', 'Find Next', 'CmdOrCtrl+G', { enabled: Boolean(state.hasBook) && !state.atStart }),
        tell('replace-text', 'Replace…', isMac ? 'Cmd+Alt+F' : 'Ctrl+H', { enabled: Boolean(state.canCorrect) && !state.atStart && !state.building })],
    },
    {
      label: '&View',
      submenu: [
        tell('go-to', 'Go to…', 'CmdOrCtrl+K'),
        tell('command-palette', 'Find a Command…', 'CmdOrCtrl+Shift+K'),
        tell('claude', 'Claude…', null, { enabled: Boolean(state.hasBook) && !state.atStart }),
        separator,
        {
          label: 'Pages',
          submenu: [tell('first-spread', 'First Spread', null), tell('previous-spread', 'Previous Spread', null), tell('next-spread', 'Next Spread', null), tell('last-spread', 'Last Spread', null)],
        },
        {
          label: 'Page Preview',
          submenu: [
            tell('preview-zoom-in', 'Larger Pages', 'CmdOrCtrl+Alt+='),
            tell('preview-zoom-out', 'Smaller Pages', 'CmdOrCtrl+Alt+-'),
            tell('preview-fit', 'Fit the Window', 'CmdOrCtrl+Alt+0'),
            separator,
            tell('preview-one', 'One Page', null),
            tell('preview-two', 'Two-Page Spread', null),
          ],
        },
        separator,
        ...appearanceItems(state.appearance, (changes) => actions.changeAppearance?.(changes), tell('customize-theme', 'Customize Theme…', null)),
        role('zoomIn', 'Zoom In'),
        role('zoomOut', 'Zoom Out'),
        role('resetZoom', 'Actual Size'),
        separator,
        role('togglefullscreen', 'Toggle Full Screen'),
      ],
    },
    ...(isMac ? [{ role: 'windowMenu' }] : []),
    {
      label: '&Help',
      // The suite's order: Help Center, Tutorial, Check for Updates…, then About.
      submenu: [
        tell('help-center', 'Help Center', 'F1'),
        tell('tutorial', 'Tutorial', null),
        tell('keyboard-shortcuts', 'Keyboard Shortcuts', null),
        update,
        tell('whats-new', 'What’s New', null),
        act('report-problem', 'Report a Problem', null, () => actions.openLink?.(`${REPO}/issues/new`)),
        separator,
        about,
      ],
    },
  ];
}

// Every command in the menus, by its id, with where it is. Separators, standard roles (copy, quit) and items with no action are left
// out, because Go to can only run what has an action of its own.
function collectCommands(items, trail = [], out = new Map()) {
  for (const item of items) {
    if (item.type === 'separator' || item.role) continue;
    if (Array.isArray(item.submenu)) {
      collectCommands(item.submenu, [...trail, item.label.replace('&', '')], out);
      continue;
    }
    if (typeof item.click !== 'function' || !item.id || out.has(item.id)) continue;
    out.set(item.id, { key: item.id, label: item.label, path: trail.join(' › '), accelerator: item.accelerator ?? '', enabled: item.enabled !== false, click: item.click });
  }
  return out;
}

// What the window is told: everything but the action itself.
const commandList = (registry) => [...registry.values()].map(({ click, ...rest }) => rest);

// Runs one by its id. Anything that isn't a command, or can't be used now, does nothing.
function runCommand(registry, key) {
  const command = typeof key === 'string' ? registry.get(key) : null;
  if (!command || !command.enabled) return false;
  command.click();
  return true;
}

// The real menu bar, and the commands in it. Electron is only loaded here, so everything above can be tested in plain Node.
// `translate` turns the labels into the chosen language before the menu is made.
function buildMenu({ translate = (template) => template, ...options }) {
  const { Menu } = require('electron');
  const template = translate(menuTemplate(options));
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  return collectCommands(template);
}

module.exports = { NAME, buildMenu, collectCommands, commandList, menuTemplate, runCommand };
