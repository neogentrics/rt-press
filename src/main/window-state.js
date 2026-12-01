'use strict';
// The size and place of the window: a first size that fits the screen it opens on, and after that where it was left. A window
// is never opened larger than its screen, nor somewhere it can't be got at, such as on a screen that has since been unplugged.
const fs = require('node:fs');
const path = require('node:path');

const FIRST = { width: 1280, height: 860 };
// Small enough for a 1080p screen at 200% scaling (960 by 540, less the taskbar).
const SMALLEST = { width: 760, height: 480 };
// How much of the top of a window must be on a screen for a person to be able to take hold of it.
const GRIP = { width: 120, height: 32 };

const whole = (n) => Number.isInteger(n) && Math.abs(n) < 100000;
const between = (n, low, high) => Math.min(Math.max(n, low), high);

const canBeHeld = (bounds, area) => Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x) >= GRIP.width
  && bounds.y >= area.y - 8 && bounds.y + GRIP.height <= area.y + area.height;

// `areas` are the screens' work areas (what the taskbar leaves), the main screen first.
function startBounds(saved, areas) {
  const was = saved && ['x', 'y', 'width', 'height'].every((key) => whole(saved[key])) && saved.width > 0 && saved.height > 0 ? saved : null;
  const held = was && areas.find((area) => canBeHeld(was, area));
  const area = held || areas[0];
  const least = { width: Math.min(SMALLEST.width, area.width), height: Math.min(SMALLEST.height, area.height) };
  const wanted = held ? was : FIRST;
  const width = between(wanted.width, least.width, area.width);
  const height = between(wanted.height, least.height, area.height);
  const place = (start, size, areaStart, areaSize) => (held ? between(start, areaStart, areaStart + areaSize - size) : areaStart + Math.floor((areaSize - size) / 2));
  return {
    bounds: { x: place(was?.x, width, area.x, area.width), y: place(was?.y, height, area.y, area.height), width, height },
    minWidth: least.width,
    minHeight: least.height,
    maximized: saved?.maximized === true,
  };
}

const fileIn = (folder) => path.join(folder, 'window.json');

function readWindowState(folder) {
  try {
    return JSON.parse(fs.readFileSync(fileIn(folder), 'utf8'));
  } catch {
    return null; // none yet, or one that can't be read: the window opens as it first did
  }
}

// Keeps the size the window had before it was maximised or made full screen, so that leaving either gives it back.
function keepWindowState(window, folder) {
  window.on('close', () => {
    try {
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(fileIn(folder), JSON.stringify({ ...window.getNormalBounds(), maximized: window.isMaximized() }));
    } catch {
      // Not worth stopping the app from closing.
    }
  });
}

module.exports = { FIRST, SMALLEST, keepWindowState, readWindowState, startBounds };
