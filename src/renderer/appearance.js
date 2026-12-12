// The window's theme and look, applied the way the suite's theming file and the shared themes' own guide say: data-theme,
// data-tone, data-surface and data-colors on the root element, which the shared stylesheets answer to. The same choices are offered by the theme button (a
// pop-up with Theme, Look and Colour-safe colours, in RT Markdown Reader's words) and by Preferences → Appearance. Both lead to
// Customize theme (customize.js), whose colours and fonts are laid over the theme here. Nothing here names a colour.
import { appCss } from '../theme/brand.js';
import { cleanBrand, hasBrand, pressCss } from '../shared/custom-theme.js';
import { effectiveLook, effectiveTheme, resolveTheme } from '../shared/themes.js';
import { h, toast } from './dom.js';

const QUERIES = {
  dark: '(prefers-color-scheme: dark)',
  forcedColors: '(forced-colors: active)',
  moreContrast: '(prefers-contrast: more)',
  reducedTransparency: '(prefers-reduced-transparency: reduce)',
};

export function createAppearance({ changed, customize }) {
  let info = { state: 'absent', themes: [], groups: [], looks: [], colorSafe: false, settings: { theme: 'system', surface: 'solid', colorSafe: false } };
  const media = Object.fromEntries(Object.entries(QUERIES).map(([key, query]) => [key, window.matchMedia(query)]));
  const views = new Set(); // the pop-up, the Preferences section and Customize theme, redrawn whenever a choice changes
  // The person's own colours and fonts, in a stylesheet made in the window, which comes after the app's and the suite's.
  const own = new CSSStyleSheet();
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, own];
  function applyOwn() {
    const brand = cleanBrand(info.settings.brand);
    own.replaceSync(info.state === 'ready' && hasBrand(brand) ? `${appCss(brand)}\n${pressCss(brand)}` : '');
  }

  function apply() {
    const root = document.documentElement;
    const theme = info.state === 'ready' ? effectiveTheme(info.settings.theme, info.themes, media.dark.matches) : null;
    const set = (name, value) => (value ? root.setAttribute(name, value) : root.removeAttribute(name));
    const found = info.themes.find((t) => t.id === theme) ?? null;
    const tone = found?.tone ?? null;
    set('data-theme', theme);
    set('data-tone', theme ? (tone === 'dark' ? 'dark' : 'light') : null);
    set('data-surface', theme ? effectiveLook(info.settings.surface, found, info.looks, Object.fromEntries(Object.entries(media).map(([k, q]) => [k, q.matches]))) : null);
    set('data-colors', theme ? (info.colorSafe && info.settings.colorSafe ? 'safe' : 'normal') : null);
    // The system's own parts (lists, scroll bars) follow the theme's light or dark.
    root.style.colorScheme = theme ? tone ?? '' : '';
    applyOwn();
    for (const view of views) view();
  }

  function update(next) {
    info = next;
    apply();
    changed?.(info);
  }

  const refresh = async () => update(await window.rtPress.appearance());

  async function choose(changes) {
    try {
      await window.rtPress.saveAppSettings(changes);
      await refresh();
    } catch (error) {
      toast(error.message);
    }
  }

  for (const query of Object.values(media)) query.addEventListener('change', apply);

  // A small picture of a theme: its desk, its page and its accent, as the suite's list gives them.
  function swatch({ desk, page, accent }) {
    const dot = h('span', { class: 'swatch', 'aria-hidden': 'true' });
    dot.style.background = `linear-gradient(135deg, ${desk} 0 42%, ${page} 42% 66%, ${accent} 66%)`;
    return dot;
  }

  // Buttons of which one at most is pressed. `kind` says how they are laid out: the ten and Auto in one wrapped grid, the other
  // themes two to a row with a swatch beside each name (one to a row where a name is long), as in RT Markdown Reader.
  const buttons = (labelId, options, current, pick, kind = '') => h('div', { class: `seg ${kind}`.trim(), role: 'group', 'aria-labelledby': labelId },
    options.map((o) => h('button', { type: 'button', class: current === o.value ? 'active' : null, title: o.swatch ? o.text : null, 'data-value': o.value, 'aria-pressed': String(current === o.value), onclick: () => pick(o.value) },
      o.swatch && kind.startsWith('seg-themes') ? [swatch(o.swatch), h('span', { class: 'theme-name' }, o.text)] : o.text)));
  const segment = (labelId, label, options, current, pick) => h('div', { class: 'pop-row' }, h('div', { class: 'pop-label', id: labelId }, label), buttons(labelId, options, current, pick));

  // The themes under the suite's headings, in the order of its list. Without the suite's list there is only one run of them.
  const grouped = () => (info.groups.length ? info.groups.map((g) => ({ ...g, themes: info.themes.filter((t) => t.group === g.id) })).filter((g) => g.themes.length) : [{ id: null, label: null, themes: info.themes }]);


  // The theme choices as RT Markdown Reader lays them out: Auto and the shared ten in one wrapped grid under "Theme", then each
  // other group under its own heading, two to a row. One plain list: the pop-up is the only thing that scrolls.
  function themeChoices(current, pick) {
    const option = (t) => ({ value: t.id, text: t.label, swatch: t.swatch });
    const [first, ...rest] = grouped();
    return h('div', { class: 'pop-row theme-list' },
      h('div', { class: 'pop-label', id: 'pop-theme-label' }, 'Theme'),
      buttons('pop-theme-label', [{ value: 'system', text: 'Auto' }, ...(first?.themes ?? []).map(option).map(({ swatch: _drawn, ...plain }) => plain)], current, pick, 'seg-ten'),
      rest.flatMap((g) => [
        h('div', { class: 'pop-label pop-group', id: `pop-group-${g.id}` }, g.label),
        buttons(`pop-group-${g.id}`, g.themes.map(option), current, pick, `seg-themes${g.themes.some((t) => t.label.length > 14) ? ' one' : ''}`),
      ]));
  }

  // The theme shown as chosen: Auto when the saved one isn't among those offered.
  const chosenTheme = () => resolveTheme(info.settings.theme, info.themes) ?? 'system';

  // The theme button's pop-up.
  function popover() {
    const box = h('div', { id: 'theme-menu', class: 'popover', popover: 'auto', 'aria-label': 'Theme and layout' });
    const draw = () => {
      if (!info.themes.length) return;
      const focused = box.contains(document.activeElement) ? [document.activeElement.closest('.seg')?.getAttribute('aria-labelledby'), document.activeElement.dataset.value, document.activeElement.id] : null;
      const scrolled = box.scrollTop;
      const check = h('input', { type: 'checkbox', id: 'pop-colorsafe', checked: info.settings.colorSafe, onchange: (event) => choose({ colorSafe: event.target.checked }) });
      box.replaceChildren(...[
        themeChoices(chosenTheme(), (value) => choose({ theme: value })),
        info.looks.length > 1 ? segment('pop-look-label', 'Look', info.looks.map((l) => ({ value: l.id, text: l.label })), info.settings.surface, (value) => choose({ surface: value })) : null,
        info.colorSafe ? h('label', { class: 'check' }, check, 'Colour-safe colours') : null,
        info.state === 'ready' ? h('button', { type: 'button', class: 'link pop-more', id: 'btn-customize', onclick: () => { box.hidePopover(); customize(); } }, 'Customize colours & fonts…') : null,
      ].filter(Boolean));
      box.scrollTop = scrolled;
      if (focused) (focused[2] ? box.querySelector(`#${focused[2]}`) : box.querySelector(`[aria-labelledby="${focused[0]}"] [data-value="${focused[1]}"]`))?.focus();
    };
    views.add(draw);
    draw();
    return box;
  }

  // Preferences → Appearance. Follow System is always there; the rest arrives with the suite's themes.
  function section() {
    const box = h('section', { id: 'prefs-appearance' });
    const draw = () => {
      const option = (t) => h('option', { value: t.id }, t.label);
      const theme = h('select', { id: 'pref-theme', onchange: (event) => choose({ theme: event.target.value }) },
        h('option', { value: 'system' }, 'Follow System'), grouped().map((g) => (g.label ? h('optgroup', { label: g.label }, g.themes.map(option)) : g.themes.map(option))));
      theme.value = chosenTheme();
      const rows = [h('h3', null, 'Appearance'), h('label', null, 'Theme', theme)];
      if (info.looks.length > 1) {
        const look = h('select', { id: 'pref-surface', onchange: (event) => choose({ surface: event.target.value }) }, info.looks.map((l) => h('option', { value: l.id }, l.label)));
        look.value = info.looks.some((l) => l.id === info.settings.surface) ? info.settings.surface : 'solid';
        rows.push(h('label', null, 'Look', look));
      }
      // Colour-safe colours and the way to Customize theme share a line, so that Preferences fits a small screen.
      const safe = info.colorSafe ? h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'pref-colorsafe', checked: info.settings.colorSafe, onchange: (event) => choose({ colorSafe: event.target.checked }) }), 'Colour-safe colours') : null;
      const own = info.state === 'ready' ? h('button', { type: 'button', class: 'link', id: 'prefs-customize', onclick: () => customize() }, 'Customize Theme…') : null;
      if (safe || own) rows.push(h('div', { class: 'prefs-own' }, safe, own));
      if (info.state === 'absent') rows.push(h('p', { class: 'hint', id: 'themes-state' }, 'Paper and Night are your system’s own light and dark colours. The suite’s other themes and looks come in a later version.'));
      if (info.state === 'refused') rows.push(h('p', { class: 'problem', id: 'themes-state' }, h('span', null, 'The suite’s themes weren’t loaded.'), ' ', h('span', null, info.reason)));
      const focused = box.contains(document.activeElement) ? document.activeElement.id : null;
      box.replaceChildren(...rows);
      if (focused) box.querySelector(`#${focused}`)?.focus();
    };
    views.add(draw);
    draw();
    // The section goes when its window is closed.
    return { element: box, close: () => views.delete(draw) };
  }

  return {
    popover,
    section,
    update,
    apply,
    choose,
    refresh,
    // Called after every change until the function given back is.
    watch(view) {
      views.add(view);
      return () => views.delete(view);
    },
    get info() { return info; },
  };
}
