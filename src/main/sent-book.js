'use strict';
// A book that another app sends: an .rtbook file named by its path, by App Link's open_document, or by the program being started with it
// (a file double-clicked, or RT Story Tracker starting RT Press with the path). The path is only a claim from outside, so it is checked
// here before anything is read: it must be a full name on this computer, a regular file, not a locked one, and not too big. What the
// person is shown of it, the book's title, is cleaned of control characters first.
const fs = require('node:fs');
const path = require('node:path');
const { cleanName } = require('./app-link');

const EXTENSION = '.rtbook';
// The same ceiling the reader itself has for a zip (import/zip.js), so a file is refused here, plainly, before it is opened.
const MAX_BYTES = 300 * 1024 * 1024;
const LOCKED = Buffer.from('RTBK'); // an encrypted book file starts with these four bytes (docs/design/rtbook.md, The encrypted file)

class SentError extends Error {
  // code is the App Link error that fits: not_allowed, not_found or failed.
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// Whether a path names a place on another computer, or is not a full name at all.
function elsewhere(file, platform) {
  if (platform === 'win32') return /^[\\/]{2}/.test(file) || !/^[A-Za-z]:[\\/]/.test(file); // \\server\share, \\?\UNC\..., \\.\device, relative
  return !file.startsWith('/') || file.startsWith('//'); // relative, or the // some systems read as a network name
}

// Returns { file } for a book file that may be read, or throws a SentError that says in plain words why not.
// `allowLocked` is for a file the person opened themselves, where there is someone to type its password.
function checkSentFile(given, { platform = process.platform, fsApi = fs, allowLocked = false } = {}) {
  if (typeof given !== 'string' || !given || given.length > 4096 || given.includes('\0')) throw new SentError('bad_request', 'Give the book’s file name.');
  if (/^[a-z][a-z0-9+.-]+:/i.test(given) && !(platform === 'win32' && /^[A-Za-z]:[\\/]/.test(given))) throw new SentError('not_allowed', 'RT Press opens a book file on this computer by its file name, not from an address.');
  if (elsewhere(given, platform)) throw new SentError('not_allowed', 'RT Press only reads a book file on this computer, by its full file name.');
  if (path.extname(given).toLowerCase() !== EXTENSION) throw new SentError('not_allowed', 'RT Press opens a book sent to it only as an .rtbook file.');
  let real;
  let info;
  try {
    real = (fsApi.realpathSync.native ?? fsApi.realpathSync)(given);
    info = fsApi.statSync(real);
  } catch {
    throw new SentError('not_found', 'That book file isn’t there any more.');
  }
  // A shortcut or a mapped drive may lead to another computer even when the name given did not.
  if (elsewhere(real, platform)) throw new SentError('not_allowed', 'RT Press only reads a book file on this computer, by its full file name.');
  // And a link named like a book may lead to a file of another kind, which is not ours to read.
  if (path.extname(real).toLowerCase() !== EXTENSION) throw new SentError('not_allowed', 'RT Press opens a book sent to it only as an .rtbook file.');
  if (!info.isFile()) throw new SentError('not_allowed', 'That isn’t a book file.');
  if (info.size > MAX_BYTES) throw new SentError('failed', 'That book file is too big for RT Press to open.');
  let head = Buffer.alloc(4);
  try {
    const handle = fsApi.openSync(real, 'r');
    try {
      fsApi.readSync(handle, head, 0, 4, 0);
    } finally {
      fsApi.closeSync(handle);
    }
  } catch {
    throw new SentError('not_found', 'That book file couldn’t be read.');
  }
  if (head.equals(LOCKED)) {
    if (!allowLocked) throw new SentError('failed', 'That book file is locked with a password. Open it in RT Press with File, Open a book file.');
    return { file: real, locked: true };
  }
  return { file: real };
}

// The first argument of a start that names a book file: a double-clicked file, or another app starting RT Press with it. A flag is never
// a file, and only an .rtbook is taken.
function bookFileFrom(argv) {
  for (const arg of Array.isArray(argv) ? argv : []) {
    if (typeof arg === 'string' && !arg.startsWith('-') && arg.toLowerCase().endsWith(EXTENSION)) return arg;
  }
  return null;
}

// What the person is shown of a book's title: no control characters or text-reversing marks, and not endless.
const cleanTitle = (title) => cleanName(typeof title === 'string' ? title : '', '').slice(0, 120);

module.exports = { EXTENSION, MAX_BYTES, SentError, bookFileFrom, checkSentFile, cleanTitle };
