'use strict';
// The helper Claude Desktop and Claude Code start to reach RT Press. It speaks MCP (JSON-RPC, one message per line) on standard
// input and output, and passes each tool call to the running app, which decides everything: see server.js and tools.js. It runs as plain
// Node, from this app's own program with ELECTRON_RUN_AS_NODE, so it mustn't use Electron or anything but Node.
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const readline = require('node:readline');

const NAME = 'rt-press';
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const NOT_RUNNING = 'RT Press isn’t reachable. Ask the writer to open the app and turn on Connect Claude, in Preferences under AI and Claude.';

const string = (description) => ({ type: 'string', description });
const flag = (description) => ({ type: 'boolean', description });
const number = (description) => ({ type: 'integer', description });
const set = (description) => ({ type: 'object', description });
const pageId = string('The chapter’s or page’s id, as get_book or search gives it.');
const bookId = string('The book’s id, as get_app or list_backups gives it.');
const reason = string('A short reason, shown to the writer.');
const oldText = string('The words to replace, copied exactly from read_text. They must appear there only once.');
const newText = string('The words to put in their place.');
const field = { type: 'string', enum: ['headline', 'blurb', 'website', 'bio'] };

// Reading tools, tools that add to a list or make something new, and tools that change what is there. None deletes.
const tool = (name, description, properties = {}, required = [], kind = 'change') => ({
  name, description, inputSchema: { type: 'object', properties, ...(required.length ? { required } : {}) },
  annotations: kind === 'read' ? { readOnlyHint: true } : { readOnlyHint: false, destructiveHint: kind === 'change' },
});

const TOOLS = [
  tool('get_app', 'Start here. What RT Press has open, the books kept in it, how far the writer let you in, and any question it is waiting on (such as whether to open a book another app, like RT Story Tracker, just sent).', {}, [], 'read'),
  tool('answer_question', 'Answer the question RT Press is asking now, which get_app shows: whether to open a book that was sent, or whether to replace corrections made here. Say yes only when the writer has said so.', { yes: flag('true to open or replace, false for not now.') }, ['yes']),
  tool('open_book', 'Open one of the books kept in RT Press.', { id: bookId }, ['id']),
  tool('close_book', 'Close the open book. Nothing is lost.'),
  tool('get_book', 'The open book: its details, chapters and pages in order with their ids, the words on its cover, print settings, and the last build’s checks.', {}, [], 'read'),
  tool('read_text', 'The words of one chapter or page.', { id: pageId }, ['id'], 'read'),
  tool('search', 'Search the open book for words or a phrase.', { query: string('The words to look for.') }, ['query'], 'read'),
  tool('get_options', 'Every print setting and what it can be: print sites, sizes, papers, book designs, fonts, page kinds, cover settings and editions. Call before set_settings or set_cover.', {}, [], 'read'),
  tool('see_page', 'Look at a page of the book as it will print, or at the cover (after build_cover), as a picture.', { page: { description: 'A page number, or "cover".' } }, ['page'], 'read'),
  tool('suggest_edit', 'Suggest a change to a chapter or page. It waits until the writer accepts or rejects it. Prefer this to edit_text unless the writer asked you to make the change.', { id: pageId, old_text: oldText, new_text: newText, reason }, ['id', 'old_text', 'new_text'], 'add'),
  tool('suggest_cover_text', 'Suggest the headline, back-cover words, website line or author’s biography: the whole text of that one part.', { field, text: string('The new words.'), reason }, ['field', 'text'], 'add'),
  tool('edit_text', 'Change words in a chapter or page yourself. It can be put back.', { id: pageId, old_text: oldText, new_text: newText, reason }, ['id', 'old_text', 'new_text']),
  tool('set_cover_text', 'Change the headline, back-cover words, website line or biography yourself. It can be put back.', { field, text: string('The new words.'), reason }, ['field', 'text']),
  tool('put_back', 'Undo a change that was made to the words. Without an id, lists the changes made.', { id: string('The change’s id.') }),
  tool('replace_all', 'Replace a word or phrase everywhere in the book. A backup copy is made first.', { find: string('What to find.'), replace_with: string('What to put.'), match_case: flag('Capitals must match.') }, ['find', 'replace_with']),
  tool('rename_page', 'Change the title or subtitle of a chapter or page.', { id: pageId, title: string('The new title.'), subtitle: string('The new subtitle.') }, ['id']),
  tool('add_page', 'Add a page (dedication, acknowledgements, a chapter where the book allows it, and so on; get_options lists the kinds).', { kind: string('The kind of page.'), title: string('Its title.'), text: string('Its words. A blank line starts a new paragraph.') }, ['kind'], 'add'),
  tool('move_page', 'Move a chapter or page later (or, below zero, earlier).', { id: pageId, places: number('How many places.') }, ['id', 'places']),
  tool('set_details', 'Change the book’s title, subtitle, author, series and the other words of its title page.', { details: set('Names with new values, as get_book gives them.') }, ['details']),
  tool('set_settings', 'Change print settings: site, format, size, paper, margins, fonts and the rest, as get_options names them.', { settings: set('Only the settings to change.') }, ['settings']),
  tool('apply_book_design', 'Give the book’s pages one of the book designs.', { id: string('The design’s id, from get_options.') }, ['id']),
  tool('save_book_design', 'Save the book’s present design under a name.', { name: string('The name.') }, ['name'], 'add'),
  tool('set_cover', 'Change the cover’s settings (page count, spine, ISBN, sizes, colours, placing), as get_options names them. Words go through set_cover_text.', { cover: set('Only what to change.') }, ['cover']),
  tool('set_editions', 'Choose what goes into a paperback and hardcover pair.', { edition: { type: 'string', enum: ['paperback', 'hardcover'] }, on: flag('Make this edition.'), trim: set('width_in and height_in.'), isbn: string('Its ISBN.'), covers: flag('Make covers too.') }),
  tool('keep_sentence_together', 'Leave one sentence split across a page turn, or take it off that list.', { sentence: string('The sentence.'), keep: flag('false takes it off the list.') }, ['sentence']),
  tool('keep_page_for_new_books', 'Have new books start with this back page too.', { id: pageId }, ['id'], 'add'),
  tool('build', 'Build the interior and run the print checks. Needed before the PDF can be saved or sent. Can take a few minutes.', {}, [], 'add'),
  tool('build_cover', 'Make the cover and check it.', {}, [], 'add'),
  tool('export', 'Save a file of the book into the writer’s save folder (Documents unless they chose another). Never writes over a file.', { kind: { type: 'string', enum: ['interior_pdf', 'cover_pdf', 'cover_template', 'ebook', 'docx', 'md', 'html', 'txt', 'narration', 'audiobook_cover', 'editions'] }, name: string('A file name without the ending, if the writer asked for one.') }, ['kind'], 'add'),
  tool('send_to_author_desk', 'Tell RT Author Desk this book’s print files are ready. Build first.', {}, [], 'add'),
  tool('send_back_to_story_tracker', 'Send words corrected here back to RT Story Tracker.', { note: string('A note for the writer there.') }, [], 'add'),
  tool('backup_now', 'Make a backup copy of the open book now.', {}, [], 'add'),
  tool('list_backups', 'The backup copies of books.', {}, [], 'read'),
  tool('restore_backup', 'Open a backup copy as a book of its own. No book that is here is changed.', { id: bookId, stamp: string('The copy’s stamp, from list_backups.') }, ['id', 'stamp'], 'add'),
  tool('set_preferences', 'Change what new books start with, how books are brought in and saved, and automatic backups; get_app shows them.', { preferences: set('newBooks, importing, exporting, proofing or autoBackup, with what to change.') }, ['preferences']),
];

function version() {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'package.json'), 'utf8')).version;
  } catch {
    return '0.0.0';
  }
}

// One short connection for each call. The key is read each time, because it changes whenever the connector starts.
function askApp(dir, method, params) {
  return new Promise((resolve, reject) => {
    let info;
    try {
      info = JSON.parse(fs.readFileSync(path.join(dir, 'connector.json'), 'utf8'));
    } catch {
      reject(new Error(NOT_RUNNING));
      return;
    }
    let waiting = '';
    let settled = false;
    let socket = null;
    const finish = (settle, answer) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      settle(answer);
    };
    socket = net.connect(info.endpoint, () => socket.write(`${JSON.stringify({ token: info.token, id: 1, method, params })}\n`));
    socket.setEncoding('utf8');
    socket.on('error', () => finish(reject, new Error(NOT_RUNNING)));
    socket.on('close', () => finish(reject, new Error(NOT_RUNNING)));
    socket.on('data', (chunk) => {
      waiting += chunk;
      const at = waiting.indexOf('\n');
      if (at < 0) return;
      let reply;
      try {
        reply = JSON.parse(waiting.slice(0, at));
      } catch {
        finish(reject, new Error(NOT_RUNNING));
        return;
      }
      if (reply.error) finish(reject, new Error(reply.error));
      else finish(resolve, reply.result);
    });
  });
}

// The answer to one JSON-RPC message, or null where none is owed.
async function respond(message, ask) {
  const { id, method, params } = message ?? {};
  if (id === undefined || id === null) return null;
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  switch (method) {
    case 'initialize':
      return ok({
        protocolVersion: PROTOCOLS.includes(params?.protocolVersion) ? params.protocolVersion : PROTOCOLS[1],
        capabilities: { tools: {} },
        serverInfo: { name: NAME, title: 'RT Press', version: version() },
        instructions: 'Works RT Press for the writer, only as far as they allow. Call get_app first. You can do what they can do there, except delete: nothing here deletes. The writer’s words are theirs: change them only when asked to, otherwise suggest. They may not be able to touch the computer, so do not ask them to click when a tool can do it.',
      });
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({ tools: TOOLS });
    case 'tools/call':
      try {
        if (!TOOLS.some((tool) => tool.name === params?.name)) throw new Error('Unknown tool.');
        const result = await ask(params.name, params.arguments ?? {});
        const { picture, ...rest } = result ?? {};
        return ok({ content: [...(picture ? [{ type: 'image', data: picture.data, mimeType: picture.mimeType }] : []), { type: 'text', text: JSON.stringify(rest, null, 2) }] });
      } catch (error) {
        return ok({ content: [{ type: 'text', text: error.message }], isError: true });
      }
    default:
      return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } };
  }
}

function main() {
  const at = process.argv.indexOf('--dir');
  const dir = at > 0 ? process.argv[at + 1] : '';
  const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  let busy = 0;
  let ended = false;
  const leaveWhenDone = () => {
    if (ended && busy === 0) process.stdout.write('', () => process.exit(0));
  };
  lines.on('line', async (line) => {
    if (!line.trim()) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })}\n`);
      return;
    }
    busy += 1;
    const reply = await respond(message, (name, args) => askApp(dir, name, args));
    if (reply) process.stdout.write(`${JSON.stringify(reply)}\n`);
    busy -= 1;
    leaveWhenDone();
  });
  lines.on('close', () => {
    ended = true;
    leaveWhenDone();
  });
}

if (require.main === module) main();

module.exports = { NAME, NOT_RUNNING, PROTOCOLS, TOOLS, askApp, respond };
