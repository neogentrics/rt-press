'use strict';
// How much Claude may do with a book. The names and the words are shared, so the window and the app can't say different things.
// Whatever the level, Claude never deletes anything.

const LEVELS = [
  { id: 'off', label: 'Off', does: 'Claude can’t see the book.' },
  { id: 'read', label: 'Read only', does: 'Claude can read and search the book. Nothing can change.' },
  { id: 'suggest', label: 'Suggest', does: 'Claude can read, and suggest changes. They wait in a list for you to accept or reject.' },
  { id: 'full', label: 'Use RT Press for me', does: 'Claude can also change, build, save and send, as you can. It never deletes anything.' },
];
const LEVEL_IDS = LEVELS.map((level) => level.id);
// What a book gets until the writer chooses otherwise for it.
const DEFAULT_LEVEL = 'full';
// Whether a level lets Claude do what needs `wanted`.
const atLeast = (level, wanted) => LEVEL_IDS.indexOf(level) >= LEVEL_IDS.indexOf(wanted);
const NEVER_LOCKED = 'This book came from a file locked with a password, so Claude can never reach it.';
const GOES_TO_ANTHROPIC = 'This app sends nothing over the internet itself. What Claude reads goes to Anthropic through Claude’s own app, under your Claude account’s terms.';
// The words on the cover Claude may draft, with the name each goes by in the Cover tab.
const COVER_FIELDS = { headline: 'Headline on the back', blurb: 'Words on the back', website: 'Website line', bio: 'About the author' };

module.exports = { COVER_FIELDS, DEFAULT_LEVEL, GOES_TO_ANTHROPIC, LEVELS, LEVEL_IDS, NEVER_LOCKED, atLeast };
