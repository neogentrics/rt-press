'use strict';
// What Claude may ask of RT Press. Every call is checked here: Connect Claude on, and how far the writer let it in, for the app
// and for the open book. Nothing here deletes anything. `app` is the main process's side of what a person does in the window
// (main.js, claudeApp); `session` is the open book.
const { COVER_FIELDS, NEVER_LOCKED, atLeast } = require('../../shared/claude');
const { countWords, textOfNode } = require('../../shared/book-model');
const { toText } = require('../../shared/page-text');
const suggestions = require('./suggestions');
const { ToolError, occurrences } = require('./text');

const NO_BOOK = 'No book is open in RT Press. get_app lists the books kept there; open one with open_book, or ask the writer to.';
const NOT_LET_IN = 'The writer hasn’t let Claude do that here. They choose how much in RT Press: Preferences, AI and Claude, or the Claude button for one book.';
const MOST_TEXT = 100000;
const EXPORTS = ['interior_pdf', 'cover_pdf', 'cover_template', 'ebook', 'docx', 'md', 'html', 'txt', 'narration', 'audiobook_cover', 'editions'];
const COVER_LIMITS = { headline: 200, blurb: 4000, website: 120, bio: 600 };

// As Press's own page editor decides it (press/book-pages.js).
const canChange = (session, section) => !session.outForEditing && !section.generated && Boolean(section.document) && Boolean(session.readPage(section.id).editable);

// Press answers a refusal as { error }; Claude is told it as one.
const done = (answer) => {
  if (answer?.error) throw new ToolError(answer.error);
  return answer;
};
const string = (value, max, what) => {
  if (typeof value !== 'string' || value.length > max) throw new ToolError(`${what} is text of at most ${max} characters.`);
  return value;
};
const object = (value, what) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ToolError(`${what} is a set of names with their values.`);
  return value;
};
const pageOf = (session, id) => {
  const section = session.book.sections.find((s) => s.id === id);
  if (!section) throw new ToolError('There is no chapter or page under that id. get_book gives the ids.');
  return section;
};
const wordsOf = (session, id) => {
  const section = pageOf(session, id);
  if (!section.document) throw new ToolError('That page has no words.');
  return section;
};
const exact = (session, id, old, text) => {
  const section = wordsOf(session, id);
  if (!canChange(session, section)) throw new ToolError('Those words can’t be changed in RT Press: the book is read only here, or it is out for re-editing in RT Story Tracker.');
  string(old, MOST_TEXT, 'old_text');
  string(text, MOST_TEXT, 'new_text');
  if (old === text) throw new ToolError('The new words are the same as the old.');
  const times = occurrences(toText(section.document), old);
  if (times !== 1) throw new ToolError(times ? 'Those words appear more than once there. Give more of the words around them.' : 'Those words aren’t there. Copy them exactly from read_text.');
  return section;
};
const titleOf = (section) => section.title || section.kind || '';
// What the page-turn repair did, as the report in the window lists it.
const turnsOf = (repair) => (repair ? Object.fromEntries([['moved_to_next_page', repair.moved], ['still_split', repair.left], ['split_on_purpose', repair.kept]].map(([name, entries]) => [name, { count: entries?.length ?? 0, sentences: (entries ?? []).slice(0, 40).map((e) => e.sentence) }])) : undefined);
const checksOf = (summary) => (summary.ok
  ? { built: true, page_turns: turnsOf(summary.repair), pages: summary.pages, ready_to_save: summary.ready, checks_not_passed: (summary.checks ?? []).filter((c) => !c.ok).map((c) => c.summary), notes: (summary.notes ?? []).map((n) => n.summary ?? n) }
  : { built: false, why: summary.messages ?? summary.reason });
const picture = (url, about) => {
  if (!url) throw new ToolError('There is no such picture yet.');
  return { picture: { mimeType: url.slice(5, url.indexOf(';')), data: url.slice(url.indexOf(',') + 1) }, ...about };
};

// Each tool: what it needs ('read', 'suggest' or 'full'), whether it is about the open book, whether it changes anything, and
// what it does. A tool not about the book goes by the writer's choice for every book.
const TOOLS = {
  get_app: { needs: 'off', run: ({ app }) => app.summary() },
  answer_question: { needs: 'full', changes: true, run: ({ app }, { yes }) => app.answer(yes === true) },
  open_book: { needs: 'full', changes: true, run: ({ app }, { id }) => app.openBook(string(id, 80, 'id')) },
  close_book: { needs: 'full', changes: true, run: ({ app }) => app.closeBook() },
  backup_now: { needs: 'full', book: true, changes: true, run: ({ app }) => { app.backUp(); return { backed_up: true }; } },
  list_backups: { needs: 'read', run: ({ app }) => ({ backups: app.backups() }) },
  restore_backup: { needs: 'full', changes: true, run: ({ app }, { id, stamp }) => app.restore(string(id, 80, 'id'), string(stamp, 80, 'stamp')) },
  set_preferences: { needs: 'full', changes: true, run: ({ app }, { preferences }) => app.setPreferences(object(preferences, 'preferences')) },

  get_book: {
    needs: 'read', book: true,
    run({ session, level }) {
      const build = session.last ? checksOf(session.summary(session.last)) : 'Not built yet.';
      const pages = session.book.sections.map((s) => ({ id: s.id, type: s.type, kind: s.kind ?? undefined, title: s.title ?? '', subtitle: s.subtitle || undefined, words: s.document ? countWords(textOfNode(s.document)) : 0, can_change_words: atLeast(level, 'suggest') && canChange(session, s) }));
      const { printer, format, trim, paper, bleed, language, book_theme: design } = session.settings;
      return {
        details: session.details, you_may: level, pages_in_order: pages,
        cover_words: Object.fromEntries(Object.keys(COVER_FIELDS).map((field) => [field, session.cover[field] ?? ''])),
        print: { site: printer, format, trim, paper, bleed, language, design },
        last_build: build,
        suggestions_waiting: suggestions.waiting(session),
      };
    },
  },
  read_text: {
    needs: 'read', book: true,
    run({ session, level }, { id }) {
      const section = wordsOf(session, id);
      return { id, title: section.title ?? '', text: toText(section.document), can_change_words: atLeast(level, 'suggest') && canChange(session, section) };
    },
  },
  search: { needs: 'read', book: true, run: ({ session }, { query }) => ({ found: session.find(string(query, 500, 'The search')).matches.map(({ id, title, count, sample }) => ({ id, title, count, sample })) }) },
  get_options: {
    needs: 'read', book: true,
    run({ session }) {
      const state = session.state();
      return {
        settings: state.settings, limits: state.limits, sites: state.sites, sizes_and_papers_for_this_site: state.choices, paper_names: state.paperNames,
        book_designs: state.bookThemes, fonts: session.fontChoices().bundled.map((f) => f.family), languages: state.bookLanguages,
        page_kinds_to_add: state.addable, cover: session.cover, editions: session.editions(),
      };
    },
  },
  see_page: {
    needs: 'read', book: true,
    async run({ session }, { page }) {
      if (page === 'cover') return picture(session.coverPicture(), { of: 'the cover, as last made with build_cover' });
      if (!Number.isInteger(page)) throw new ToolError('page is a page number, or "cover".');
      if (!session.draft && !session.last?.preview) done(await session.preview().then((made) => (made.ok ? made : { error: made.messages ?? 'The pages couldn’t be drawn.' })));
      return picture(session.page(page), { of: `page ${page}` });
    },
  },

  suggest_edit: {
    needs: 'suggest', book: true, changes: true,
    run({ session }, { id, old_text: old, new_text: text, reason }) {
      const section = exact(session, id, old, text);
      suggestions.add(session, { kind: 'text', target: id, title: titleOf(section), old, text, reason });
      return { suggested: true, waiting_for_the_writer: suggestions.waiting(session) };
    },
  },
  suggest_cover_text: {
    needs: 'suggest', book: true, changes: true,
    run({ session }, args) {
      suggestions.add(session, coverChange(session, args));
      return { suggested: true, waiting_for_the_writer: suggestions.waiting(session) };
    },
  },

  edit_text: {
    needs: 'full', book: true, changes: true, words: true,
    run({ session }, { id, old_text: old, new_text: text, reason }) {
      const section = exact(session, id, old, text);
      suggestions.change(session, { kind: 'text', target: id, title: titleOf(section), old, text, reason });
      return { changed: true };
    },
  },
  set_cover_text: {
    needs: 'full', book: true, changes: true,
    run({ session }, args) {
      suggestions.change(session, coverChange(session, args));
      return { changed: true };
    },
  },
  put_back: {
    needs: 'full', book: true, changes: true, words: true,
    run({ session }, { id }) {
      if (!id) return { changes: suggestions.list(session).filter((s) => s.state === 'accepted') };
      suggestions.putBack(session, string(id, 80, 'id'));
      return { put_back: true };
    },
  },
  replace_all: {
    needs: 'full', book: true, changes: true, words: true,
    run({ session, app }, { find, replace_with: put, match_case: matchCase }) {
      if (session.outForEditing) throw new ToolError('The book is out for re-editing in RT Story Tracker.');
      string(find, 500, 'find');
      string(put, 500, 'replace_with');
      app.backUp(); // as the window does: a replacement through a whole book has no Undo
      const { replaced, pages } = done(session.replaceAll(find, put, { matchCase: matchCase === true }));
      return { replaced, pages };
    },
  },
  rename_page: {
    needs: 'full', book: true, changes: true, words: true,
    run({ session }, { id, title, subtitle }) {
      pageOf(session, id);
      done(session.editPage(id, { ...(title === undefined ? {} : { title: string(title, 300, 'title') }), ...(subtitle === undefined ? {} : { subtitle: string(subtitle, 300, 'subtitle') }) }));
      return { renamed: true };
    },
  },
  add_page: {
    needs: 'full', book: true, changes: true, words: true,
    run({ session }, { kind, title, text }) {
      const state = session.state();
      if (!state.addable.includes(kind)) throw new ToolError(`kind is one of: ${state.addable.join(', ')}.`);
      const { page } = done(session.addPage(kind));
      const changes = { ...(title === undefined ? {} : { title: string(title, 300, 'title') }), ...(text === undefined ? {} : { text: string(text, MOST_TEXT, 'text') }) };
      if (Object.keys(changes).length) done(session.editPage(page, changes));
      return { added: true, id: page };
    },
  },
  move_page: {
    needs: 'full', book: true, changes: true, words: true,
    run({ session }, { id, places }) {
      pageOf(session, id);
      if (!Number.isInteger(places) || !places || Math.abs(places) > 500) throw new ToolError('places is how many places later (or, below zero, earlier) the page goes.');
      const step = Math.sign(places);
      for (let i = 0; i < Math.abs(places); i += 1) done(session.movePage(id, step));
      return { moved: true, order: session.book.sections.map((s) => ({ id: s.id, title: titleOf(s) })) };
    },
  },
  set_details: {
    needs: 'full', book: true, changes: true,
    run({ session }, { details }) {
      // The window saves all of these at once, so what isn't given stays as it is.
      done(session.setDetails({ ...session.details, ...object(details, 'details') }));
      return { details: session.details };
    },
  },
  set_settings: {
    needs: 'full', book: true, changes: true,
    run({ session }, { settings }) {
      // The window sends every setting at once, so what isn't given stays as it is.
      const changes = object(settings, 'settings');
      done(session.setSettings({ ...session.settings, ...changes, trim: { ...session.settings.trim, ...(changes.trim ?? {}) } }));
      return { settings: session.settings };
    },
  },
  apply_book_design: { needs: 'full', book: true, changes: true, run: ({ session }, { id }) => ({ design: done(session.applyBookTheme(string(id, 100, 'id'))).settings.book_theme }) },
  save_book_design: { needs: 'full', book: true, changes: true, run: ({ session }, { name }) => ({ design: done(session.saveBookTheme(string(name, 80, 'name'))).settings.book_theme }) },
  set_cover: {
    needs: 'full', book: true, changes: true,
    run({ session }, { cover }) {
      const changes = object(cover, 'cover');
      if (Object.keys(COVER_FIELDS).some((field) => field in changes)) throw new ToolError('Words on the cover go through set_cover_text, so they can be put back.');
      done(session.setCover(changes));
      return { cover: session.cover };
    },
  },
  set_editions: { needs: 'full', book: true, changes: true, run: ({ session }, args) => done(session.setEditions(args)) },
  keep_sentence_together: {
    needs: 'full', book: true, changes: true,
    run({ session }, { sentence, keep }) {
      done(session.setKept(string(sentence, 2000, 'sentence'), keep !== false));
      return { kept_split: session.keep };
    },
  },
  keep_page_for_new_books: { needs: 'full', book: true, changes: true, run: ({ app }, { id }) => done(app.keepPage(string(id, 120, 'id'))) },

  build: {
    needs: 'full', book: true, changes: true,
    async run({ session }) {
      return checksOf(await session.build());
    },
  },
  build_cover: {
    needs: 'full', book: true, changes: true,
    async run({ session }) {
      const made = done(await session.buildCover());
      return { made: Boolean(made.ok), ready_to_save: Boolean(made.ready), why: made.messages ?? undefined, checks_not_passed: (made.checks ?? []).filter((c) => !c.ok).map((c) => c.summary) };
    },
  },
  export: {
    needs: 'full', book: true, changes: true,
    async run({ app }, { kind, name }) {
      if (!EXPORTS.includes(kind)) throw new ToolError(`kind is one of: ${EXPORTS.join(', ')}.`);
      const made = done(await app.exportAs(kind, name === undefined ? '' : string(name, 120, 'name')));
      return { saved: true, file: made.file ?? made.folder, files: made.files, notes: made.notes };
    },
  },
  send_to_author_desk: { needs: 'full', book: true, changes: true, run: async ({ app }) => done(await app.sendDesk()) },
  send_back_to_story_tracker: {
    needs: 'full', book: true, changes: true,
    async run({ app }, { note }) {
      const made = done(await app.sendBack(note === undefined ? '' : string(note, 2000, 'note')));
      return { sent: true, chapters_changed: made.changed };
    },
  },
};

function coverChange(session, { field, text, reason }) {
  if (!Object.hasOwn(COVER_FIELDS, field)) throw new ToolError(`field is one of: ${Object.keys(COVER_FIELDS).join(', ')}.`);
  const old = session.cover[field] ?? '';
  string(text, COVER_LIMITS[field], COVER_FIELDS[field]);
  if (old === text) throw new ToolError('The new words are the same as the old.');
  return { kind: 'cover', target: field, old, text, reason };
}

// One call at a time, so that a build and a change to the book can't run into each other.
function createTools({ app, access, tell }) {
  let last = Promise.resolve();
  const call = async (name, args) => {
    if (!access.on) throw new ToolError(NOT_LET_IN);
    if (!Object.hasOwn(TOOLS, name)) throw new ToolError('Unknown tool.');
    const tool = TOOLS[name];
    let session = null;
    let level = access.all;
    if (tool.book) {
      session = app.session();
      if (!session) throw new ToolError(NO_BOOK);
      if (session.store.get('sealed')) throw new ToolError(NEVER_LOCKED);
      level = access.level(session);
    }
    if (!atLeast(level, tool.needs)) throw new ToolError(NOT_LET_IN);
    if (tool.words && await app.editing()) throw new ToolError('The writer has a page open in the editor. Ask them to close it, then try again.');
    let result;
    try {
      result = await tool.run({ app, session, level }, args ?? {});
    } catch (error) {
      if (error instanceof ToolError) throw error;
      // Press's own refusals are written for a person, and hold nothing Claude shouldn't have.
      throw new ToolError(error.message);
    }
    if (tool.changes) tell({ changed: true, suggested: name.startsWith('suggest_') });
    return result;
  };
  return function handle(name, args = {}) {
    // Answering a question can't wait behind the call that raised it.
    if (name === 'answer_question' || name === 'get_app') return call(name, args);
    const next = last.then(() => call(name, args));
    last = next.catch(() => {});
    return next;
  };
}

module.exports = { EXPORTS, TOOLS, createTools };
