'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { EventEmitter } = require('node:events');
const { FIRST, SMALLEST, keepWindowState, readWindowState, startBounds } = require('../src/main/window-state');

const desk = { x: 0, y: 0, width: 1920, height: 1040 };
// A 1080p screen as Windows describes it at 150% and at 200% scaling, with its taskbar.
const at150 = { x: 0, y: 0, width: 1280, height: 672 };
const at200 = { x: 0, y: 0, width: 960, height: 492 };
const inside = ({ x, y, width, height }, area) => x >= area.x && y >= area.y && x + width <= area.x + area.width && y + height <= area.y + area.height;

test('the first window fits its screen, in the middle', () => {
  assert.deepEqual(startBounds(null, [desk]).bounds, { x: 320, y: 90, ...FIRST });
  for (const area of [at150, at200, { x: 0, y: 0, width: 700, height: 460 }]) {
    const start = startBounds(null, [area]);
    assert.ok(inside(start.bounds, area), JSON.stringify(start));
    assert.ok(start.minWidth <= area.width && start.minHeight <= area.height, 'nor is the smallest size larger than the screen');
    assert.equal(start.maximized, false);
  }
  assert.deepEqual([startBounds(null, [desk]).minWidth, startBounds(null, [desk]).minHeight], [SMALLEST.width, SMALLEST.height]);
});

test('the window opens where it was left, maximised if it was', () => {
  const left = { x: 40, y: 60, width: 900, height: 600 };
  assert.deepEqual(startBounds({ ...left, maximized: false }, [desk]).bounds, left);
  assert.equal(startBounds({ ...left, maximized: true }, [desk]).maximized, true);
  // On the second screen, to the left of the first.
  const second = { x: -1280, y: 0, width: 1280, height: 984 };
  const there = { x: -1200, y: 100, width: 1000, height: 700 };
  assert.deepEqual(startBounds(there, [desk, second]).bounds, there);
});

test('a window left on a screen that has gone, or larger than the screen, is brought back whole', () => {
  const gone = startBounds({ x: -1200, y: 100, width: 1000, height: 700 }, [desk]);
  assert.deepEqual(gone.bounds, { x: 320, y: 90, ...FIRST });
  // The screen is now scaled up: what fitted before is cut to fit, and moved wholly onto it.
  const scaled = startBounds({ x: 300, y: 40, width: 1600, height: 1000 }, [at150]);
  assert.deepEqual(scaled.bounds, { x: 0, y: 0, width: 1280, height: 672 });
  // Its top is below the screen, where nobody could take hold of it.
  assert.ok(inside(startBounds({ x: 100, y: 1030, width: 900, height: 600 }, [desk]).bounds, desk));
  // Smaller than the smallest.
  assert.deepEqual(startBounds({ x: 10, y: 10, width: 200, height: 100 }, [desk]).bounds, { x: 10, y: 10, ...SMALLEST });
});

test('a file that makes no sense is left aside', () => {
  for (const nonsense of [null, 7, {}, { x: 'a', y: 0, width: 900, height: 600 }, { x: 0, y: 0, width: -5, height: 600 }, { x: 0, y: 0, width: 1e9, height: 600 }]) {
    assert.deepEqual(startBounds(nonsense, [desk]).bounds, { x: 320, y: 90, ...FIRST }, JSON.stringify(nonsense));
  }
});

test('closing the window writes down its size and whether it was maximised, and that is what is read back', () => {
  const folder = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rtpress-window-')), 'profile');
  assert.equal(readWindowState(folder), null);
  const window = Object.assign(new EventEmitter(), { getNormalBounds: () => ({ x: 5, y: 6, width: 900, height: 700 }), isMaximized: () => true });
  keepWindowState(window, folder);
  window.emit('close');
  assert.deepEqual(readWindowState(folder), { x: 5, y: 6, width: 900, height: 700, maximized: true });
  fs.writeFileSync(path.join(folder, 'window.json'), 'not json');
  assert.equal(readWindowState(folder), null);
});
