// Preferences (Ctrl+,): one window holds every setting of the app, as RT Markdown Reader's and RT Story Tracker's do: the sections
// are listed on the left and the chosen one is shown on the right. The window is as tall as its tallest section needs, up to what the
// screen allows, and only the right side scrolls when there isn't room. A click on the page beside it closes it. Each change takes
// effect at once, so there is nothing to apply. The book's own settings (edition, trim, type) stay beside the book.
import { LANGUAGES } from '../shared/i18n.js';
import { announce } from './apps-panel.js';
import { h, openDialog, toast } from './dom.js';
import { icon } from './icons.js';

export const PREFS_SECTIONS = [['general', 'General'], ['appearance', 'Appearance'], ['updates', 'Updates'], ['link', 'Recon Towers apps']];

export async function openPreferences({ run, setLanguage, appearance, section = 'general' }) {
  let settings;
  try {
    settings = await window.rtPress.appSettings();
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
    updates: h('section', { id: 'prefs-updates' },
      h('h3', null, 'Updates'),
      h('label', { class: 'check' }, updates, 'Look for new versions by itself'),
      h('p', { class: 'hint' }, 'About every six hours, while the app is open, it asks GitHub whether a newer version has been released. Nothing from your book goes with the question. Turn this off and the app contacts no one. Help, then Check for Updates, still works whenever you choose.'),
      h('p', null, h('button', { type: 'button', id: 'prefs-check', onclick: () => { dialog.close(); run('check-updates'); } }, 'Check for Updates…'))),
    link: h('section', { id: 'prefs-link' },
      h('h3', null, 'Recon Towers apps'),
      // The panel itself is the toolbar's last button.
      h('label', { class: 'check' }, link, 'Let Recon Towers apps on this computer find this one and link with it')),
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
