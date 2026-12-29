// The window's theme and look, applied the way the suite's theming file and the shared themes' own guide say: data-theme,
// data-tone, data-surface and data-colors on the root element, which the shared stylesheets answer to. The same choices are offered by the theme button (a
// pop-up with Theme, Look and Colour-safe colours, in RT Markdown Reader's words) and by Preferences → Appearance. Both lead to
// Customize theme (customize.js), whose colours and fonts are laid over the theme here. Nothing here names a colour.
import { appCss } from '../theme/brand.js';
import { cleanBrand, hasBrand, pressCss } from '../shared/custom-theme.js';
import { effectiveLook, effectiveTheme, resolveTheme } from '../shared/themes.js';
import { mountPicker, replacedTheme } from '../theme/picker.js';
import { createUserFonts } from '../theme/fonts-user.js';
import { mountThemeButton } from '../theme/theme-button.js';
import { $, h, toast } from './dom.js';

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

  // The typeface (recon-theme v0.7.0): 'theme' is the theme's own, then the app's three, the six that come with the theme, and
  // 'user:<file>' for one the person added, which the page puts back at start. One that isn't there any more is the theme's own.
  let userFonts = null;
  const fontsOf = () => (info.state === 'ready' && info.hasFonts && window.reconFonts ? (userFonts ??= createUserFonts({ storage: window.reconFonts })) : null);
  function applyFont() {
    const root = document.documentElement;
    const choice = info.settings.font ?? 'theme';
    const fonts = info.lists?.fonts;
    const known = Boolean(fonts) && (fonts.defaults.some((d) => d.id === choice) || fonts.families.some((f) => f.id === choice));
    if (choice.startsWith('user:')) {
      if (!fontsOf()?.use(choice.slice(5))) root.removeAttribute('data-font');
      return;
    }
    userFonts?.use(null);
    if (known) root.setAttribute('data-font', choice); else root.removeAttribute('data-font');
  }

  function apply() {
    const root = document.documentElement;
    const theme = info.state === 'ready' ? effectiveTheme(info.settings.theme, info.themes, media.dark.matches, { mode: info.settings.mode, families: info.families }) : null;
    const set = (name, value) => (value ? root.setAttribute(name, value) : root.removeAttribute(name));
    const found = info.themes.find((t) => t.id === theme) ?? null;
    const tone = found?.tone ?? null;
    set('data-theme', theme);
    set('data-tone', theme ? (tone === 'dark' ? 'dark' : 'light') : null);
    const look = theme ? effectiveLook(info.settings.surface, found, info.looks, Object.fromEntries(Object.entries(media).map(([k, q]) => [k, q.matches]))) : null;
    set('data-surface', look);
    set('data-crystal', look === 'crystal' && info.settings.crystal ? 'sapphire' : null);
    applyFont();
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
    movedOn();
  }

  const refresh = async () => update(await window.rtPress.appearance());

  // A saved theme that the suite has since folded into another is moved to it, and the person is told once.
  let told = false;
  function movedOn() {
    const saved = info.settings.theme;
    const gone = !told && info.lists?.themes ? replacedTheme(saved, info.lists.themes) : null;
    if (!gone) return;
    told = true;
    const now = resolveTheme(saved, info.themes);
    if (!now) return;
    toast(`Your theme is now ${gone.family.label}. You can change it under Theme.`);
    choose({ theme: now, mode: info.themes.find((t) => t.id === now).tone });
  }

  async function choose(changes) {
    try {
      await window.rtPress.saveAppSettings(changes);
      await refresh();
    } catch (error) {
      toast(error.message);
    }
  }

  for (const query of Object.values(media)) query.addEventListener('change', apply);

  // Buttons of which one at most is pressed: the fallback when the suite's themes aren't in this copy (Auto, Paper and Night).
  const buttons = (labelId, options, current, pick) => h('div', { class: 'seg', role: 'group', 'aria-labelledby': labelId },
    options.map((o) => h('button', { type: 'button', class: current === o.value ? 'active' : null, 'data-value': o.value, 'aria-pressed': String(current === o.value), onclick: () => pick(o.value) }, o.text)));
  const segment = (labelId, label, options, current, pick) => h('div', { class: 'pop-row' }, h('div', { class: 'pop-label', id: labelId }, label), buttons(labelId, options, current, pick));

  // The shared picker needs the suite's lists of themes and looks; a copy without them has the fallback below.
  const shared = () => info.state === 'ready' && Boolean(info.lists?.themes && info.lists?.looks);

  // The theme shown as chosen: Auto when the saved one isn't among those offered.
  const chosenTheme = () => resolveTheme(info.settings.theme, info.themes) ?? 'system';

  // The suite's one picker (colour, look, typeface), drawn once into `host` and told of changes after that, so that a choice made
  // keeps the place and the focus it was made in. Auto is Press's own first choice. Without the typefaces there are two sections.
  const nowChosen = () => ({ theme: chosenTheme(), mode: info.settings.mode || undefined, look: info.settings.surface, crystal: info.settings.crystal, font: info.settings.font });
  const save = (next) => choose({ theme: next.theme, mode: next.mode, surface: next.look, crystal: next.crystal, font: next.font });
  const pickerOptions = () => {
    const { themes, looks, fonts } = info.lists;
    const sections = info.hasFonts ? ['colours', 'looks', 'fonts'] : ['colours', 'looks'];
    return {
      themes, looks, fonts, sections, choice: nowChosen(), userFonts: info.hasFonts ? fontsOf() : null,
      onChange: save,
    };
  };
  function pickerInto(host) {
    const picker = mountPicker(host, pickerOptions());
    return { update: () => picker.update(nowChosen()) };
  }

  // The suite's Theme button (theme-button.js), put on the toolbar's own button, with Press's two choices under its picker.
  function sharedButton() {
    const button = $('btn-theme');
    if (!button) return null;
    const theme = mountThemeButton(button, pickerOptions());
    button.title = 'Theme & layout';
    theme.popup.id = 'theme-menu';
    const safe = info.colorSafe ? h('input', { type: 'checkbox', id: 'pop-colorsafe', checked: info.settings.colorSafe, onchange: (event) => choose({ colorSafe: event.target.checked }) }) : null;
    const own = h('div', { class: 'pop-own' },
      safe ? h('label', { class: 'check' }, safe, 'Colour-safe colours') : null,
      h('button', { type: 'button', class: 'link pop-more', id: 'btn-customize', onclick: () => { theme.close(); customize(); } }, 'Customize colours & fonts…'));
    // Added after the button's own listener, which draws the picker the first time the pop-up opens, and under the picker in the
    // part that scrolls: the pop-up has one size.
    theme.popup.addEventListener('beforetoggle', (event) => { if (event.newState === 'open' && !theme.popup.contains(own)) (theme.popup.querySelector('.rt-themepop-body') ?? theme.popup).append(own); });
    return { update() { theme.update(nowChosen()); if (safe) safe.checked = info.settings.colorSafe; } };
  }

  // The theme button's pop-up.
  function popover() {
    const box = h('div', { id: 'theme-menu', class: 'popover', popover: 'auto', 'aria-label': 'Theme and layout' });
    let mounted = null;
    const draw = () => {
      if (!info.themes.length) return;
      // With the suite's lists, the button and its pop-up are the shared ones, and this box of Press's own goes.
      if (shared()) {
        if (mounted) { mounted.update(); return; }
        mounted = sharedButton();
        if (mounted) box.remove();
        return;
      }
      mounted = null;
      const focused = box.contains(document.activeElement) ? [document.activeElement.closest('.seg')?.getAttribute('aria-labelledby'), document.activeElement.dataset.value] : null;
      box.replaceChildren(segment('pop-theme-label', 'Theme', [{ value: 'system', text: 'Auto' }, ...info.themes.map((t) => ({ value: t.id, text: t.label }))], chosenTheme(), (value) => choose({ theme: value })));
      if (focused) box.querySelector(`[aria-labelledby="${focused[0]}"] [data-value="${focused[1]}"]`)?.focus();
    };
    views.add(draw);
    draw();
    return box;
  }

  // Preferences → Appearance, in the suite's shared window: what its picker is given, and what Press puts under it. Without the
  // suite's lists (a copy with no themes) the picker has nothing to show, and Follow System with what the system has stands there.
  function forPreferences() {
    const full = shared();
    const choice = () => (full ? nowChosen() : { theme: 'system' });
    let host = null;
    const draw = () => {
      if (!host) return;
      if (full) {
        const safe = host.querySelector('#pref-colorsafe');
        if (safe) safe.checked = info.settings.colorSafe;
        return;
      }
      const option = (t) => h('option', { value: t.id }, t.label);
      const theme = h('select', { id: 'pref-theme', onchange: (event) => choose({ theme: event.target.value }) }, h('option', { value: 'system' }, 'Follow System'), info.themes.map(option));
      theme.value = chosenTheme();
      const rows = [h('label', null, 'Theme', theme)];
      if (info.state === 'absent') rows.push(h('p', { class: 'hint', id: 'themes-state' }, 'Paper and Night are your system’s own light and dark colours. The suite’s other themes and looks come in a later version.'));
      if (info.state === 'refused') rows.push(h('p', { class: 'problem', id: 'themes-state' }, h('span', null, 'The suite’s themes weren’t loaded.'), ' ', h('span', null, info.reason)));
      const focused = host.contains(document.activeElement) ? document.activeElement.id : null;
      host.replaceChildren(...rows);
      if (focused) host.querySelector(`#${focused}`)?.focus();
    };
    const more = (box) => {
      host = box;
      box.closest('section').id = 'prefs-appearance';
      if (!full) {
        draw();
        return;
      }
      const safe = info.colorSafe ? h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'pref-colorsafe', checked: info.settings.colorSafe, onchange: (event) => choose({ colorSafe: event.target.checked }) }), 'Colour-safe colours') : null;
      const own = h('button', { type: 'button', class: 'link', id: 'prefs-customize', onclick: () => customize() }, 'Customize Theme…');
      box.append(h('div', { class: 'prefs-own' }, safe, own));
    };
    const options = full
      ? {
        themes: info.lists.themes, looks: info.lists.looks, fonts: info.lists.fonts, userFonts: info.hasFonts ? fontsOf() : null,
        sections: info.hasFonts ? ['colours', 'looks', 'fonts'] : ['colours', 'looks'],
        onChange: save,
      }
      // The picker draws nothing then, but still reads a list with a family in it.
      : { themes: { themes: [{ id: 'system', aliases: [], family: 'system' }], families: [{ id: 'system', light: 'system', dark: 'system' }], groups: [] }, looks: { looks: [{ id: 'solid' }] }, sections: [] };
    return { options: { ...options, choice: choice(), more }, choice, draw };
  }

  return {
    popover,
    forPreferences,
    update,
    apply,
    choose,
    refresh,
    // At start: the fonts the person added are put back before the first screen is drawn.
    async loadFonts() {
      await fontsOf()?.loadAll();
      apply();
    },
    // Called after every change until the function given back is.
    watch(view) {
      views.add(view);
      return () => views.delete(view);
    },
    get info() { return info; },
  };
}
