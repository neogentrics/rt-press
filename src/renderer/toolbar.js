// The toolbar: icon buttons for what is done most, each with a name that shows on hover and is read out by a screen reader.
// Everything else is in the menus, and every command can be found by name from Go to. The layout is RT Markdown Reader's. The
// theme button shows once the themes on offer are known; the Apps status is last, as in the other apps.
import { prettyShortcut } from '../shared/palette.js';
import { createAppsButton } from './apps-panel.js';
import { $, h } from './dom.js';
import { icon } from './icons.js';
import { utilityButton } from '../theme/shell.js';

function tool({ id, name, accelerator, drawing, onClick, text, primary, platform }) {
  const shortcut = accelerator ? ` (${prettyShortcut(accelerator, platform)})` : '';
  // "tb-btn" is Reader's name for a toolbar button, so the suite's looks can find these too.
  return h('button', { type: 'button', id, class: `tool tb-btn${primary ? ' primary tb-primary' : ''}`, title: `${name}${shortcut}`, 'aria-label': text ? null : name, onclick: onClick },
    icon(drawing), text ? h('span', null, text) : null);
}

// Preferences and Help are the grey buttons every Recon Towers app shares (shell.js), with their words on them.
function shared(kind, { id, name, accelerator, onClick, platform }) {
  const button = utilityButton(kind, { onClick });
  button.id = id;
  button.title = `${name}${accelerator ? ` (${prettyShortcut(accelerator, platform)})` : ''}`;
  return button;
}

export function drawToolbar({ platform, run }) {
  const button = (id, name, accelerator, drawing, command, extra = {}) => tool({ id, name, accelerator, drawing, platform, onClick: () => run(command), ...extra });
  $('toolbar').replaceChildren(
    h('div', { class: 'tool-group' },
      button('import', 'Import Chapters…', 'CmdOrCtrl+O', 'import', 'import-chapters', { text: 'Import Chapters' }),
      button('import-tracker', 'Import from RT Story Tracker…', null, 'tracker', 'import-story-tracker', { text: 'From Story Tracker' }),
      button('build', 'Build the Interior', 'CmdOrCtrl+Return', 'build', 'build', { text: 'Build the Interior', primary: true }),
      button('export', 'Save PDF…', 'CmdOrCtrl+S', 'save', 'save-pdf'),
      button('tb-close', 'Close Book', 'CmdOrCtrl+W', 'close', 'close-book', { text: 'Close book' })),
    h('span', { id: 'header-title', class: 'header-title', translate: 'no' }),
    h('div', { class: 'tool-group end' },
      h('button', { type: 'button', id: 'tb-claude', class: 'tool tb-btn', title: 'Claude', hidden: true, onclick: () => run('claude') },
        h('span', null, 'Claude'), h('span', { id: 'tb-claude-count', class: 'tb-count', translate: 'no', hidden: true })),
      button('tb-goto', 'Go to…', 'CmdOrCtrl+K', 'search', 'go-to'),
      h('button', { type: 'button', id: 'btn-theme', class: 'rt-util rt-themebtn', title: 'Theme & layout', popovertarget: 'theme-menu', hidden: true }, icon('theme'), h('span', null, 'Theme')),
      shared('preferences', { id: 'tb-prefs', name: 'Preferences', accelerator: 'CmdOrCtrl+,', onClick: () => run('preferences'), platform }),
      shared('help', { id: 'tb-help', name: 'Help Center', accelerator: 'F1', onClick: () => run('help-center'), platform }),
      createAppsButton()));
}
