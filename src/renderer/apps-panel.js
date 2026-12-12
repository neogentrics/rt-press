// The Apps panel: every Recon Towers app, whether it's linked, found, installed or not there at all, and the one button that goes with
// each. The toolbar icon opens it. The words come from ../shared/suite-apps.js, which every app copies, so they say the same thing in
// each, and the layout is RT Story Tracker's. The panel looks when it opens and when Refresh is pressed, never on a timer, and finding
// an app never links it. The switch that turns App Link on is in Preferences.
import { STATES, TITLE, dotOf, dotWords } from '../shared/suite-apps.js';
import { h, openDialog } from './dom.js';
import { icon } from './icons.js';

// The toolbar listens for this, so its dot is right after anything changes.
export const APPS_EVENT = 'apps-status';
export const announce = (status) => document.dispatchEvent(new CustomEvent(APPS_EVENT, { detail: status }));

export function dotFor(status) {
  const dot = dotOf(status);
  return { dot, words: dotWords(dot) };
}

export function createAppsPanel() {
  const api = window.rtPress;
  const list = h('ul', { id: 'linked-apps', class: 'word-list' });
  const note = h('p', { id: 'link-note', class: 'hint', role: 'status' });
  const off = h('div', { id: 'apps-off', class: 'apps-off', role: 'status', hidden: true },
    h('span', null, 'App Link is off, so no other app can find this one and none can be linked. '),
    h('button', { type: 'button', id: 'apps-turn-on', onclick: () => change(() => api.setLink(true)) }, 'Turn on'));
  const refresh = h('button', { type: 'button', id: 'apps-refresh', onclick: () => change(() => api.linkStatus()) }, 'Refresh');

  const show = (status) => {
    off.hidden = status.on;
    note.textContent = status.error ?? (status.on && !status.safe ? 'This computer has no safe place to keep a link, so no app can be linked.' : '');
    const start = (item) => {
      note.textContent = `Starting ${item.name}…`;
      change(() => api.openApp(item.id));
      // An app takes a few seconds to come up, so look once more after the person has asked to start one.
      setTimeout(() => {
        if (list.isConnected) change(() => api.linkStatus());
      }, 4000);
    };
    const buttons = (item) => [
      item.canOpen ? h('button', { type: 'button', 'aria-label': `Open ${item.name}`, onclick: () => start(item) }, STATES.linked.button) : null,
      item.state === 'found' && status.on && item.canLink
        ? h('button', { type: 'button', 'aria-label': `Link ${item.name}`, onclick: () => {
          note.textContent = `Answer in ${item.name}.`;
          change(() => api.pairApp(item.id));
        } }, STATES.found.button)
        : null,
      item.canGet ? h('button', { type: 'button', 'aria-label': `Get ${item.name}`, onclick: () => change(async () => {
        await api.getApp(item.id);
        return status;
      }) }, STATES.missing.button) : null,
      item.linked ? h('button', { type: 'button', class: 'quiet', 'aria-label': `Remove the link to ${item.name}`, onclick: () => change(() => api.unlinkApp(item.id)) }, 'Remove') : null,
    ];
    // An app that is linked and running also has its button to open it, as an app that's only installed does: it is the same button.
    const row = (item) => h('li', { class: 'app-row', 'data-app': item.id, 'data-state': item.state },
      h('span', { class: 'app-info' },
        h('strong', { translate: item.known ? null : 'no' }, item.name),
        item.version ? h('small', { translate: 'no' }, ` ${item.version}`) : null,
        h('small', { class: 'app-states' }, ` · ${STATES[item.state].words}`),
        item.about ? h('small', { class: 'app-about' }, item.about) : null,
        item.needsUpdate ? h('small', { class: 'app-needs' }, `Needs an update to link: ${item.needsUpdate === 'us' ? 'this app' : item.name}.`) : null,
        // A line another program wrote: shown as plain text, and never translated.
        item.line ? h('small', { class: 'app-line', translate: 'no' }, item.line) : null),
      h('span', { class: 'app-buttons' }, ...buttons(item)));
    list.replaceChildren(...(status.apps.length ? status.apps.map(row) : [h('li', { class: 'hint' }, 'No other Recon Towers app was found on this computer.')]));
    announce(status);
  };

  async function change(work) {
    try {
      show(await work());
    } catch (error) {
      note.textContent = error.message;
    }
  }

  const node = h('div', { class: 'apps-panel' },
    h('p', { class: 'hint' }, 'The other Recon Towers apps. Finding one never links it: you link once, and answer in the app being asked.'),
    off,
    h('p', { class: 'hint' }, 'A linked app can see a short line about what RT Press is doing. It can’t read your book. It can send a book file, and RT Press asks you before it opens it.'),
    list,
    note,
    h('p', null, refresh));
  return { node, load: () => change(() => api.linkStatus()) };
}

// The icon for the toolbar: a dot that only summarises, and the same words as its name. It looks once when it is made, and again
// whenever the panel or Preferences changes something. Nothing asks on a timer.
export function createAppsButton() {
  const dot = h('span', { class: 'apps-dot', 'aria-hidden': 'true', 'data-dot': 'off' });
  const button = h('button', { type: 'button', id: 'tb-apps', class: 'tool tb-btn tb-apps', onclick: () => openApps() }, icon('apps'), dot);
  const show = (status) => {
    const { dot: kind, words } = dotFor(status);
    dot.dataset.dot = kind;
    button.title = words;
    button.setAttribute('aria-label', words);
  };
  document.addEventListener(APPS_EVENT, (event) => show(event.detail));
  show({ on: false, apps: [] });
  window.rtPress.linkStatus().then(show).catch(() => {});
  return button;
}

export async function openApps() {
  const panel = createAppsPanel();
  openDialog({
    id: 'apps-dialog',
    labelledby: 'apps-title',
    className: 'apps-window',
    children: [
      h('h2', { id: 'apps-title' }, TITLE),
      panel.node,
      h('div', { class: 'actions' }, h('span', { class: 'spacer' }), h('button', { type: 'button', class: 'primary', id: 'apps-close', onclick: (event) => event.target.closest('dialog').close() }, 'Done')),
    ],
  });
  await panel.load();
}
