'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { EventEmitter } = require('node:events');
const { ignoreClosedPipe, isClosedPipe, safeLogger } = require('../src/main/crash-guard');

test('a logger for the update library never throws, even when the console has gone', () => {
  const gone = { info() { throw Object.assign(new Error('write EPIPE'), { code: 'EPIPE' }); }, warn() { throw new Error('x'); }, error() { throw new Error('x'); } };
  const log = safeLogger(gone);
  assert.doesNotThrow(() => { log.info('a'); log.warn('b'); log.error('c'); log.debug('d'); });
});

test('a closed output is ignored, and any other error on it is still an error', () => {
  const stream = new EventEmitter();
  ignoreClosedPipe(stream);
  assert.doesNotThrow(() => stream.emit('error', Object.assign(new Error('write EPIPE'), { code: 'EPIPE' })));
  assert.throws(() => stream.emit('error', new Error('disk full')), /disk full/);
  assert.equal(isClosedPipe({ code: 'EPIPE' }), true);
  assert.equal(isClosedPipe(null), false);
  assert.doesNotThrow(() => ignoreClosedPipe(null));
});
