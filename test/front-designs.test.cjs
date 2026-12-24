'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DEFAULT_SETTINGS, themeFromSettings, validateSettings } = require('../src/main/press/settings');

test('an ornament for the title page is its own choice, set in the ornament font', () => {
  const theme = themeFromSettings({ ...DEFAULT_SETTINGS, title_ornament: '❦' }, { details: { title: 'Made Up', author: 'A. Writer' } });
  assert.equal(theme.roles.TitleMark.font, 'ornament');
  assert.ok(validateSettings({ ...DEFAULT_SETTINGS, title_ornament: 'x'.repeat(10) }).some((p) => /ornament/.test(p.message)));
});

test('every contents page style has its picture', () => {
  const html = fs.readFileSync(path.join(__dirname, '../src/renderer/index.html'), 'utf8');
  const list = html.slice(html.indexOf('id="contents-style"'), html.indexOf('</select>', html.indexOf('id="contents-style"')));
  const styles = [...list.matchAll(/value="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(styles.length, 5);
  assert.deepEqual([...html.matchAll(/class="thumb" data-style="([^"]+)"/g)].map((m) => m[1]), styles);
});
