'use strict';
// A name for a file about to be saved that no earlier file has: "Book - interior.pdf", then "Book - interior v2.pdf", and so on.
const fs = require('node:fs');
const path = require('node:path');

function freeName(file, exists = fs.existsSync) {
  if (!exists(file)) return file;
  const ext = path.extname(file);
  const stem = file.slice(0, file.length - ext.length);
  for (let n = 2; n < 10000; n += 1) {
    const next = `${stem} v${n}${ext}`;
    if (!exists(next)) return next;
  }
  return file;
}

module.exports = { freeName };
