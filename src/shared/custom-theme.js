'use strict';
// Customize Theme: a person's own colours and fonts for the window. The suite's brand.js (src/theme) turns the colours into the
// panels' tokens; what is here is what Press adds: what a theme may hold, which panel colours it refuses, the little CSS its own
// window needs besides brand.js, and the theme file. These are the window's colours and have nothing to do with a book's pages.
//
// A theme file is data only: { "kind": "recon-towers-theme", "format": 1, "name": "…", and any of "accent", "panel",
// "background" (written #rrggbb), "bodyFont", "headingFont", "codeFont" }.

const COLOURS = Object.freeze(['accent', 'panel', 'background']);
const FONTS = Object.freeze(['bodyFont', 'headingFont', 'codeFont']);
const KEYS = Object.freeze([...COLOURS, ...FONTS]);
const EMPTY = Object.freeze(Object.fromEntries(KEYS.map((key) => [key, ''])));

const KIND = 'recon-towers-theme';
const FORMAT = 1;
const MAX_BYTES = 4096;
const MAX_NAME = 60;
const MAX_FONT = 80;

// How well the words on a colour have to read, with white or with black, whichever reads better, for the colour to work under
// every look. Both looks lay light and shade over a panel, so 4.5 on the flat colour isn't enough. Measured in the real window:
// white words held on panels reading 6.4 to 1 and not on 5.74, black words on 5.03 and not on 4.81.
const PANEL_NEEDS = Object.freeze({ white: 6.5, black: 5.3 });
// The same for the gloss on a main button, below which it is drawn flat. Held on 5.55 (white) and 5.87 (black); not on 4.81.
const GLOSS_NEEDS = 5.5;

const PANEL_REFUSED = 'That panel colour can’t be read under every look, so it wasn’t used. Choose a darker or a lighter one.';

const isColour = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
// As brand.js cleans a font's name: letters, numbers, spaces, dots, hyphens and underscores.
const fontName = (value) => String(value ?? '').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, MAX_FONT).trim();
const themeName = (value) => String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME).trim();

const channel = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
// The ink brand.js writes on a colour, and how well it reads there.
function inkOn(hex) {
  const l = luminance(hex);
  const [white, black] = [1.05 / (l + 0.05), (l + 0.05) / 0.05];
  return white >= black ? { ink: 'white', ratio: white } : { ink: 'black', ratio: black };
}

function panelReads(hex) {
  const { ink, ratio } = inkOn(hex);
  return ratio >= PANEL_NEEDS[ink];
}

// The settings as they may be kept: what makes no sense is left out, and so is a panel colour that can't be read.
function cleanBrand(source) {
  const given = source && typeof source === 'object' ? source : {};
  const colour = (key) => (isColour(given[key]) ? given[key].toLowerCase() : '');
  const panel = colour('panel');
  return {
    accent: colour('accent'),
    panel: panel && panelReads(panel) ? panel : '',
    background: colour('background'),
    ...Object.fromEntries(FONTS.map((key) => [key, fontName(given[key])])),
  };
}

const hasBrand = (brand) => KEYS.some((key) => Boolean(brand?.[key]));

// What Press's window needs besides brand.js's appCss. Every rule steps aside for High Contrast, as brand.js's do, except the
// fonts.
function pressCss(source) {
  const brand = cleanBrand(source);
  const own = ':root[data-theme]:not([data-theme="contrast"])';
  const looks = `${own}[data-surface]:not([data-surface="solid"])`;
  const rules = [];
  // brand.js names the person's accent "accent-fill", with "on-fill" for the words on it: every filled button is exactly that.
  if (brand.accent) rules.push(`${own} :is(button.primary, .tool.primary:hover:not(:disabled)) { background-color: var(--accent-fill); border-color: var(--accent-fill); color: var(--on-fill); }`);
  // Under a look, the quieter words on your panel are written as strongly as the rest, to have the contrast to spare.
  if (brand.panel) rules.push(`${looks} :is(.toolbar, .tabstrip, .sidebar) { --text: var(--heading); --text-soft: var(--heading); --muted: var(--heading); }`);
  // A main button of a colour with little to spare keeps the colour exactly and loses its gloss.
  if (brand.accent && inkOn(brand.accent).ratio < GLOSS_NEEDS) rules.push(`${looks} :is(.tb-primary, .big-btn) { background: var(--accent-fill, var(--accent)); }`);
  // Crystal's buttons take their colour from the desk behind them, which a background of your own can leave without a hue
  // (black or white), and its chosen item in a list is glossed over that. With your accent, it is the accent, flat, in its own
  // words; without one, the buttons take the theme's accent as their base.
  if (brand.accent) rules.push(`${own}[data-surface="crystal"] :is(.seg button.active, .row-selected) { background: var(--accent-fill); border-color: var(--accent-fill); color: var(--on-fill); }`);
  else if (brand.background) rules.push(`${own}[data-surface="crystal"] { --btn-base: var(--accent); }`);
  // Glass lets the background through its sheets and dialogs, which over a colour of your own could leave their words unread,
  // so there they are solid and keep the sheen.
  if (brand.background) rules.push(`${own}[data-surface="glass"] :is(.page, dialog, .popover) { --g-pane: 100%; background-color: var(--page); }`);
  if (brand.bodyFont) rules.push(`:root[data-theme], :root { font-family: "${brand.bodyFont}", system-ui, sans-serif; }`);
  if (brand.headingFont) rules.push(`:root :is(h1, h2, h3, h4) { font-family: "${brand.headingFont}", system-ui, sans-serif; }`);
  return rules.join('\n');
}

class ThemeFileError extends Error {}
const refuse = (reason) => { throw new ThemeFileError(reason); };

const NOT_A_THEME = 'That isn’t a theme file.';

// Reads a theme file's text: { name, brand }. Throws a ThemeFileError saying why it is refused.
function readThemeFile(text) {
  if (typeof text !== 'string' || text.length > MAX_BYTES) refuse(NOT_A_THEME);
  let data;
  try {
    data = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    refuse(NOT_A_THEME);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.kind !== KIND) refuse(NOT_A_THEME);
  if (data.format !== FORMAT) refuse('That theme file is in a form this version of RT Press doesn’t know.');
  if (Object.keys(data).some((key) => !['kind', 'format', 'name', ...KEYS].includes(key))) refuse('That theme file holds more than colours and font names, so it isn’t used.');
  const name = typeof data.name === 'string' ? themeName(data.name) : '';
  if (!name) refuse('That theme file has no name.');
  for (const key of COLOURS) if (data[key] !== undefined && data[key] !== '' && !isColour(data[key])) refuse('A colour in that theme file isn’t written as #rrggbb.');
  for (const key of FONTS) if (data[key] !== undefined && (typeof data[key] !== 'string' || data[key] !== fontName(data[key]))) refuse('A font name in that theme file can’t be used.');
  if (data.panel && !panelReads(data.panel)) refuse('That theme’s panel colour can’t be read under every look, so it isn’t used.');
  const brand = cleanBrand(data);
  if (!hasBrand(brand)) refuse('That theme file sets no colour and no font.');
  return { name, brand };
}

// A theme file's text, holding only what is set.
function writeThemeFile(name, brand) {
  const kept = cleanBrand(brand);
  return `${JSON.stringify({ kind: KIND, format: FORMAT, name: themeName(name), ...Object.fromEntries(KEYS.filter((key) => kept[key]).map((key) => [key, kept[key]])) }, null, 2)}\n`;
}

module.exports = { COLOURS, EMPTY, FONTS, KEYS, MAX_BYTES, PANEL_REFUSED, ThemeFileError, cleanBrand, fontName, hasBrand, inkOn, panelReads, pressCss, readThemeFile, themeName, writeThemeFile };
