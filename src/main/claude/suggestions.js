'use strict';
// What Claude has suggested for the open book, kept in the book's own project. Nothing changes until the writer accepts; what was
// accepted can be put back while the words are still as the acceptance left them.
const crypto = require('node:crypto');
const { COVER_FIELDS } = require('../../shared/claude');
const { toText } = require('../../shared/page-text');
const { ToolError, occurrences } = require('./text');

const KEY = 'claude_suggestions';
const MOST_WAITING = 200;
const MOST_KEPT = 100; // answered ones
const CHANGED = 'The words have changed since Claude suggested this, so it can’t be accepted.';
const MOVED_ON = 'The words have changed since, so this can’t be put back by itself.';

const all = (session) => session.store.get(KEY, []).filter((s) => s.book === session.book?.id);
const sectionOf = (session, id) => session.book.sections.find((s) => s.id === id);
const textNow = (session, entry) => {
  if (entry.kind === 'cover') return session.cover[entry.target] ?? '';
  const section = sectionOf(session, entry.target);
  return section?.document ? toText(section.document) : null;
};
const fits = (session, entry) => (entry.kind === 'cover' ? textNow(session, entry) === entry.old : occurrences(textNow(session, entry) ?? '', entry.old) === 1);

function save(session, entries) {
  const others = session.store.get(KEY, []).filter((s) => s.book !== session.book.id);
  const waiting = entries.filter((s) => s.state === 'waiting');
  const answered = entries.filter((s) => s.state !== 'waiting').slice(-MOST_KEPT);
  session.store.set(KEY, [...others, ...entries.filter((s) => waiting.includes(s) || answered.includes(s))]);
}

function add(session, { kind, target, title, old, text, reason }) {
  const entries = all(session);
  if (entries.filter((s) => s.state === 'waiting').length >= MOST_WAITING) throw new ToolError('Too many suggestions are waiting. Ask the writer to go through them first.');
  const entry = { id: crypto.randomUUID(), book: session.book.id, at: new Date().toISOString(), kind, target, title, old, new: text, reason: String(reason ?? '').slice(0, 500), state: 'waiting' };
  save(session, [...entries, entry]);
  return entry;
}

const waiting = (session) => all(session).filter((s) => s.state === 'waiting').length;

// Newest first, each saying whether it can still be accepted or put back.
function list(session) {
  return all(session).reverse().map((s) => ({
    id: s.id, at: s.at, kind: s.kind, title: s.kind === 'cover' ? COVER_FIELDS[s.target] : s.title, old: s.old, new: s.new, reason: s.reason, state: s.state,
    ...(s.state === 'waiting' ? { stale: !fits(session, s) } : {}),
    ...(s.state === 'accepted' ? { canPutBack: textNow(session, s) === s.after } : {}),
  }));
}

function find(session, id, state) {
  const entries = all(session);
  const entry = entries.find((s) => s.id === id && s.state === state);
  if (!entry) throw new Error('That suggestion isn’t here any more.');
  return { entries, entry };
}

function write(session, entry, text) {
  const answer = entry.kind === 'cover' ? session.setCover({ [entry.target]: text }) : session.editPage(entry.target, { text });
  if (answer.error) throw new Error(answer.error);
  return answer;
}

// A change Claude makes itself (where the writer lets it): made at once, and listed with what was accepted, so it can be put back.
function change(session, what) {
  const entry = add(session, what);
  try {
    accept(session, entry.id);
  } catch (error) {
    reject(session, entry.id);
    throw error;
  }
}

function accept(session, id) {
  const { entries, entry } = find(session, id, 'waiting');
  if (!fits(session, entry)) throw new Error(CHANGED);
  const before = textNow(session, entry);
  write(session, entry, entry.kind === 'cover' ? entry.new : before.replace(entry.old, () => entry.new));
  Object.assign(entry, { state: 'accepted', before, after: textNow(session, entry) });
  save(session, entries);
}

function reject(session, id) {
  const { entries, entry } = find(session, id, 'waiting');
  entry.state = 'rejected';
  save(session, entries);
}

function putBack(session, id) {
  const { entries, entry } = find(session, id, 'accepted');
  if (textNow(session, entry) !== entry.after) throw new Error(MOVED_ON);
  write(session, entry, entry.before);
  entry.state = 'rejected';
  save(session, entries);
}

module.exports = { accept, add, change, list, putBack, reject, waiting };
