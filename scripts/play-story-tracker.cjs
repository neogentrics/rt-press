#!/usr/bin/env node
'use strict';
// Plays RT Story Tracker's side of "Send to RT Press", so that the whole of it can be tried without Story Tracker. It writes a
// made-up .rtbook (a zip holding book.json, in the shape docs/design/rtbook.md describes) and then hands it to RT Press the two ways
// Story Tracker does:
//
//   node scripts/play-story-tracker.cjs make  <file> [--title "The Title"]
//       writes the file and stops.
//   node scripts/play-story-tracker.cjs start <file> [--title T] [--press <program>] [--link-all]
//       not linked: starts RT Press with the file's path as the only argument (with --link-all, `--link-all=rt-story-tracker` too,
//       as Story Tracker does when it asks to link). With no --press it starts the source of this repo in Electron.
//   node scripts/play-story-tracker.cjs send  <file> [--title T] [--shared <folder>]
//       linked: finds the running RT Press in the shared App Link folder, links with it if it is not yet linked (the person answers
//       in RT Press), then sends open_document with the path. Prints each answer. The key is kept in <folder>/.play-key.json.
//
// It is a test aid and is not part of the app.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { strToU8, zipSync } = require('fflate');

const ID = 'rt-story-tracker';
const NAME = 'RT Story Tracker';

const text = (value) => ({ type: 'text', text: value });
const p = (value) => ({ type: 'paragraph', content: [text(value)] });

// A made-up book as Story Tracker writes it: one chapter, with an in-story document (a blockquote of kind "document") and a plain
// quotation (a blockquote with no kind). Nothing in it is anybody's.
function madeUpBook({ title = 'The Made-Up Orchard', id = 'made-up-orchard' } = {}) {
  return {
    id,
    title,
    language: 'en-US',
    details: { author: 'A. Made-Up' },
    cover: null,
    sections: [
      { type: 'chapter', id: 'c1', title: 'Blossom', document: { type: 'doc', content: [
        p('The first sentence of a made-up chapter, about nothing at all.'),
        { type: 'blockquote', attrs: { kind: 'document' }, content: [p('Dear grower,'), p('Prune less.')] },
        { type: 'blockquote', content: [p('As the old saying goes.')] },
        p('The last sentence of the chapter.'),
      ] } },
    ],
  };
}

function writeMadeUp(file, options) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, Buffer.from(zipSync({ 'book.json': strToU8(JSON.stringify(madeUpBook(options))) })));
  return path.resolve(file);
}

function flags(argv) {
  const out = { _: [] };
  for (let at = 0; at < argv.length; at += 1) {
    const arg = argv[at];
    if (!arg.startsWith('--')) out._.push(arg);
    else if (arg === '--link-all') out.linkAll = true;
    else out[arg.slice(2)] = argv[(at += 1)];
  }
  return out;
}

function start(file, { press, linkAll }) {
  const root = path.join(__dirname, '..');
  const program = press ?? require(path.join(root, 'node_modules', 'electron'));
  const args = [...(press ? [] : [root]), ...(process.platform === 'linux' ? ['--no-sandbox'] : []), ...(linkAll ? [`--link-all=${ID}`] : []), file];
  const { ELECTRON_RUN_AS_NODE: _ignored, ...env } = process.env;
  const child = spawn(program, args, { env, stdio: 'inherit', detached: true });
  child.unref();
  console.log(`Started RT Press with ${file} as its only argument${linkAll ? ` (after --link-all=${ID})` : ''}.`);
}

async function send(file, { shared }) {
  const { call } = require('../src/main/app-link');
  const { sharedFolder } = require('../src/main/installed');
  const folder = shared ?? sharedFolder({ home: os.homedir() });
  const info = JSON.parse(fs.readFileSync(path.join(folder, 'rt-press.json'), 'utf8'));
  const keyFile = path.join(folder, '.play-key.json');
  let key = null;
  try {
    key = JSON.parse(fs.readFileSync(keyFile, 'utf8')).key;
  } catch {
    // Not linked yet.
  }
  const hello = await call(info.endpoint, 'hello', {});
  console.log('hello ->', JSON.stringify(hello));
  if (!hello.accepts?.includes('rtbook')) throw new Error('RT Press does not say it takes an rtbook.');
  if (!key) {
    const paired = await call(info.endpoint, 'pair', { app: ID, name: NAME, protocol: 1, minProtocol: 1, accepts: [] }, 130000);
    key = paired.key;
    fs.writeFileSync(keyFile, JSON.stringify({ key }), { mode: 0o600 });
    console.log('pair -> linked');
  }
  try {
    const answer = await call(info.endpoint, 'open_document', { app: ID, key, path: file, name: path.basename(file) }, 130000);
    console.log('open_document ->', JSON.stringify(answer));
  } catch (error) {
    console.log(`open_document -> error ${error.code}: ${error.message}`);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  const { _: [mode, file], ...options } = flags(process.argv.slice(2));
  if (!['make', 'start', 'send'].includes(mode) || !file) {
    console.error('Usage: play-story-tracker.cjs make|start|send <file.rtbook> [--title T] [--press program] [--link-all] [--shared folder]');
    process.exit(2);
  }
  const made = writeMadeUp(file, options.title ? { title: options.title } : {});
  console.log(`Wrote ${made}`);
  if (mode === 'start') start(made, options);
  if (mode === 'send') send(made, options).catch((error) => { console.error(error.message); process.exit(1); });
}

module.exports = { madeUpBook, writeMadeUp };
