'use strict';
// Keeps one closed pipe from taking the app down. If the program that started the app (a launcher, a terminal, an assistant's
// shell) captured its output and went away, the next console.log throws "write EPIPE". Left alone that is an uncaught error in the
// main process: Electron shows a dialog and the app freezes. So a closed output is ignored, and the update library gets a logger that
// never throws. (From RT Markdown Reader's crash-guard.js, the part RT Press needs.)

const CLOSED = new Set(['EPIPE', 'ERR_STREAM_DESTROYED', 'ERR_STREAM_WRITE_AFTER_END', 'EBADF']);
const isClosedPipe = (err) => Boolean(err) && CLOSED.has(err.code);

// Ignore a closed output (and only that: any other error on the stream is still an error).
function ignoreClosedPipe(stream) {
  if (!stream || typeof stream.on !== 'function') return;
  stream.on('error', (err) => { if (!isClosedPipe(err)) throw err; });
}

// A logger for a library that wants one (electron-updater's `logger`): writes to the console, and never throws.
function safeLogger(sink = console) {
  const make = (level) => (...args) => {
    try { sink[level]?.(...args); } catch { /* the output is gone: nobody to tell */ }
  };
  return { info: make('info'), warn: make('warn'), error: make('error'), debug: make('debug') };
}

module.exports = { ignoreClosedPipe, isClosedPipe, safeLogger };
