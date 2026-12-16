'use strict';
// Each look (Metallic, Glass, Crystal) has to reach the window's surfaces through the suite's tokens, not only the toolbar and the
// theme pop-up: here, the toolbar, the side panel's tab strip and body, a button, a text box and a choice box, a dialog and the
// pop-up, with Glass also reaching the cards. A look that leaves one of them as Solid has it fails. The page's own surface (the
// preview and the cards in Metallic and Crystal) is flat by the suite's design. Runs on a made-up book.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { base, command, launch, madeUpChapters, opened, visible } = require('./harness.cjs');

const PAINT = ['backgroundColor', 'backgroundImage', 'boxShadow', 'borderTopColor', 'backdropFilter'];
const ALL = { toolbar: '#toolbar', 'tab strip': '.side-tabs', 'side panel': '.sidebar', button: '#build', 'text box': '#title', 'choice box': '#trim' };
const settle = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const folder = path.join(base, 'looks');
  fs.mkdirSync(folder, { recursive: true });
  const app = await launch({ RTPRESS_USER_DATA: path.join(folder, 'profile'), RTPRESS_TEST_PICK_FOLDER: madeUpChapters() });
  try {
    const { window, errors } = await opened(app);
    if (await window.isVisible('#tour-not-now')) await window.click('#tour-not-now');
    // The system's own settings are set here, because the test machines' differ: a Mac in CI may ask for less transparency, which
    // rightly turns Glass off (the theme test does the same).
    const session = await window.context().newCDPSession(window);
    await session.send('Emulation.setEmulatedMedia', { features: [['prefers-color-scheme', 'light'], ['prefers-contrast', 'no-preference'], ['prefers-reduced-transparency', 'no-preference'], ['forced-colors', 'none']].map(([name, value]) => ({ name, value })) });
    await window.click('#import');
    await window.waitForSelector('#chapters li');
    await window.click('#build');
    await window.waitForSelector('#results:not([hidden])');
    await settle(4000);

    // What each surface is painted with, in the look now on the window. The dialog and the pop-up are opened to be read.
    const paint = (selector) => window.evaluate(([sel, props]) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const style = getComputedStyle(el);
      return Object.fromEntries(props.map((p) => [p, style[p]]));
    }, [selector, PAINT]);
    async function surfaces() {
      const found = {};
      for (const [name, selector] of Object.entries({ ...ALL, card: '#results' })) found[name] = await paint(selector);
      await command(window, 'preferences');
      await visible(window, '#preferences[open]');
      await settle(900);
      found.dialog = await paint('#preferences');
      await window.click('#prefs-done');
      await window.waitForSelector('#preferences', { state: 'detached' });
      await window.click('#btn-theme');
      await visible(window, '#theme-menu');
      await settle(600);
      found['pop-up'] = await paint('#theme-menu');
      await window.keyboard.press('Escape');
      await window.waitForSelector('#theme-menu', { state: 'hidden' });
      return found;
    }
    const same = (a, b) => PAINT.every((p) => a[p] === b[p]);

    for (const theme of ['light', 'dark']) {
      await command(window, `theme-${theme}`);
      await command(window, 'look-solid');
      await settle(2800);
      const solid = await surfaces();
      for (const look of ['metallic', 'glass', 'crystal', 'neon', 'matte', 'retro', 'holographic', 'carbon']) {
        await command(window, `look-${look}`);
        await settle(2800);
        const drawn = await surfaces();
        const wanted = [...Object.keys(ALL), 'dialog', 'pop-up', ...(look === 'glass' ? ['card'] : [])];
        const untouched = wanted.filter((name) => !drawn[name] || !solid[name] || same(drawn[name], solid[name]));
        assert.deepEqual(untouched, [], `${look} (${theme}) leaves these as Solid has them`);
      }
    }
    assert.deepEqual(errors, [], 'no errors in the window');
  } finally {
    await app.close();
  }
  console.log('looks: every look reaches the toolbar, tab strip, side panel, button, text box, choice box, dialog and pop-up (and Glass the cards)');
}
main().catch((error) => {
  console.error(error);
  process.exit(1);
});
