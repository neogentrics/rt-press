// Customize theme: the person's own colours and fonts for the window, in RT Markdown Reader's words and layout, with the suite's
// swatches from brand.js. Each change takes effect at once. The themes saved here, or loaded from a file, are kept in the folder
// the suite's apps share. A panel colour that can't be read under every look is refused (shared/custom-theme.js).
import { ACCENTS, BACKGROUNDS, FONT_CHOICES, PANELS } from '../theme/brand.js';
import { EMPTY, PANEL_REFUSED, fontName, panelReads } from '../shared/custom-theme.js';
import { h, openDialog } from './dom.js';

const COLOURS = [
  { key: 'accent', name: 'Accent', title: 'Accent colour', own: 'Custom accent colour', colours: ACCENTS, start: '#3b5bdb' },
  { key: 'panel', name: 'Panel', title: 'Panel colour', own: 'Custom panel colour', colours: PANELS, start: '#12355b' },
  { key: 'background', name: 'Background', title: 'Background colour', own: 'Custom background colour', colours: BACKGROUNDS, start: '#0f2a43' },
];
const FONTS = [{ key: 'bodyFont', label: 'Text font', list: 'body' }, { key: 'headingFont', label: 'Heading font', list: 'heading' }];

export async function openCustomize(appearance) {
  const brand = () => ({ ...EMPTY, ...appearance.info.settings.brand });
  const problem = h('p', { id: 'brand-problem', class: 'problem', role: 'alert', hidden: true });
  const say = (text) => {
    problem.textContent = text;
    problem.hidden = !text;
    // In a small window the dialog scrolls, and what is wrong has to be seen.
    if (text) problem.scrollIntoView({ block: 'nearest' });
  };
  const save = (patch) => appearance.choose({ brand: { ...brand(), ...patch } });

  // What is typed or dragged is saved a moment after it stops, and at once when something else needs it saved.
  const waiting = new Map();
  const later = (key, fn) => {
    clearTimeout(waiting.get(key)?.timer);
    waiting.set(key, { fn, timer: setTimeout(() => { waiting.delete(key); fn(); }, 250) });
  };
  const flush = async () => {
    for (const [key, { fn, timer }] of [...waiting]) {
      clearTimeout(timer);
      waiting.delete(key);
      await fn();
    }
  };

  function pick(key, colour) {
    if (key === 'panel' && colour && !panelReads(colour)) {
      // The picker goes back to the colour that is on the window.
      const row = COLOURS.find((c) => c.key === key);
      dialog.querySelector(`#${key}-custom`).value = brand()[key] || row.start;
      say(PANEL_REFUSED);
      return undefined;
    }
    say('');
    return save({ [key]: colour });
  }

  const colourRows = COLOURS.map(({ key, name, title, own, colours, start }) => {
    const swatch = (colour) => {
      const label = colour ? `${name} ${colour}` : 'Theme default';
      const button = h('button', { type: 'button', class: colour ? 'sw-accent' : 'sw-accent none', 'data-color': colour, title: label, 'aria-label': label, onclick: () => pick(key, colour) });
      if (colour) button.style.backgroundColor = colour;
      return button;
    };
    const custom = h('input', { type: 'color', id: `${key}-custom`, 'aria-label': own, 'data-start': start, oninput: (event) => { const { value } = event.target; later(key, () => pick(key, value)); } });
    return [
      h('div', { class: 'pop-label', id: `${key}-label` }, title),
      h('div', { class: 'accent-row' },
        h('div', { class: 'accent-swatches', id: `${key}-swatches`, role: 'group', 'aria-labelledby': `${key}-label` }, swatch(''), colours.map(swatch)),
        h('label', { class: 'accent-pick', title: 'Pick any colour' }, custom, ' ', 'Custom')),
    ];
  });

  const fonts = h('div', { class: 'font-grid' }, FONTS.map(({ key, label, list }) => h('label', null, label,
    h('input', { type: 'text', id: `brand-${key}`, 'data-key': key, list: `fonts-${list}`, placeholder: 'Theme default', spellcheck: 'false', maxlength: '80', oninput: (event) => { const { value } = event.target; later(key, () => save({ [key]: fontName(value) })); } }))));
  const lists = FONTS.map(({ list }) => h('datalist', { id: `fonts-${list}` }, FONT_CHOICES[list].map((font) => h('option', { value: font }))));

  // --- saved themes ---
  let saved = [];
  const select = h('select', { id: 'brand-saved' });
  const savedRow = h('div', { class: 'saved-row', id: 'brand-saved-row' },
    h('label', null, 'Saved themes', select),
    h('button', { type: 'button', id: 'brand-use', onclick: () => take(() => window.rtPress.useCustomTheme(select.value)) }, 'Use'),
    h('button', { type: 'button', id: 'brand-delete', onclick: () => take(() => window.rtPress.deleteCustomTheme(select.value)) }, 'Delete this theme'));
  const name = h('input', { type: 'text', id: 'brand-name', maxlength: '60' });

  function listSaved(list, chosen = select.value) {
    saved = list;
    select.replaceChildren(...saved.map((theme) => h('option', { value: theme.id, translate: 'no' }, theme.name)));
    if (saved.some((theme) => theme.id === chosen)) select.value = chosen;
    savedRow.hidden = !saved.length;
  }

  // Does something with the saved themes, takes in the list that comes back, and shows what is now on the window.
  async function take(ask) {
    say('');
    try {
      await flush();
      const done = await ask();
      if (!done) return false;
      listSaved(done.list, done.id);
      await appearance.refresh();
      return true;
    } catch (error) {
      say(error.message);
      return false;
    }
  }

  const keep = async () => {
    if (await take(() => window.rtPress.saveCustomTheme(name.value))) name.value = '';
  };

  const done = h('button', { type: 'button', class: 'primary', id: 'brand-done' }, 'Done');

  // Shows what is saved now, leaving alone the box being typed in.
  function fill() {
    const now = brand();
    for (const { key, start } of COLOURS) {
      for (const button of dialog.querySelectorAll(`#${key}-swatches button`)) {
        const on = button.dataset.color === now[key];
        button.classList.toggle('active', on);
        button.setAttribute('aria-pressed', String(on));
      }
      const custom = dialog.querySelector(`#${key}-custom`);
      if (document.activeElement !== custom) custom.value = now[key] || start;
    }
    for (const { key } of FONTS) {
      const input = dialog.querySelector(`#brand-${key}`);
      if (document.activeElement !== input) input.value = now[key];
    }
  }

  let stop = null;
  const dialog = openDialog({
    id: 'customize',
    labelledby: 'customize-title',
    className: 'customize',
    onClose: () => {
      flush();
      stop?.();
    },
    children: [
      h('h2', { id: 'customize-title' }, 'Customize theme'),
      h('p', { class: 'hint' }, 'Your accent colour and fonts apply to every theme. Your book’s pages are designed on the Interior tab, not here.'),
      ...colourRows.flat(),
      h('p', { class: 'hint' }, 'Panels and the background stay in the app, and High Contrast keeps its own. Text on your panels changes to stay readable.'),
      // Beside the colours, where a refusal is most likely; a fault with a saved theme or a file is shown here too.
      problem,
      fonts,
      ...lists,
      h('h3', null, 'Your own themes'),
      savedRow,
      h('div', { class: 'saved-row' },
        h('label', null, 'Name', name),
        h('button', { type: 'button', id: 'brand-save', onclick: keep }, 'Save this theme'),
        h('button', { type: 'button', id: 'brand-load', onclick: () => take(() => window.rtPress.loadCustomTheme()) }, 'Load a theme file…')),
      h('p', { class: 'hint' }, 'Saved themes are kept once, in the folder the Recon Towers apps share.'),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'link', id: 'brand-reset', onclick: () => { waiting.forEach(({ timer }) => clearTimeout(timer)); waiting.clear(); say(''); appearance.choose({ brand: {} }); } }, 'Reset to default'),
        h('span', { class: 'spacer' }),
        done),
    ],
  });
  name.addEventListener('keydown', (event) => { if (event.key === 'Enter') keep(); });
  done.addEventListener('click', () => dialog.close());
  stop = appearance.watch(fill);
  fill();
  listSaved([]);
  try {
    listSaved(await window.rtPress.savedThemes());
  } catch (error) {
    say(error.message);
  }
}
