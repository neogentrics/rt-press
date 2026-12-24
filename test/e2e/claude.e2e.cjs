'use strict';
// Connect Claude in the real app: turned on in Preferences, added to (a copy of) Claude Desktop's settings, then the helper is started
// exactly as those settings say and spoken to as Claude speaks to it. What it suggests is accepted and put back in the window.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { strToU8, zipSync } = require('fflate');
const { base, command, launch, madeUpChapters, opened, visible } = require('./harness.cjs');

const config = path.join(base, 'claude_desktop_config.json');
const shots = process.env.RTPRESS_E2E_SHOTS || null;
const shot = async (window, name) => { if (shots) await window.screenshot({ path: path.join(shots, `claude-${name}.png`) }); };
const step = async (name, run) => {
  await run();
  console.log('ok -', name);
};

// What Claude Desktop does with its settings: starts the program named there and speaks to it on its input and output.
function startHelper(entry) {
  const child = spawn(entry.command, entry.args, { env: { ...process.env, ...entry.env }, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = readline.createInterface({ input: child.stdout });
  const waiting = [];
  lines.on('line', (line) => waiting.shift()?.(JSON.parse(line)));
  let id = 0;
  const ask = (method, params) => new Promise((resolve, reject) => {
    id += 1;
    const timer = setTimeout(() => reject(new Error(`no answer to ${method} ${params?.name ?? ''}`)), 240000);
    waiting.push((reply) => { clearTimeout(timer); resolve(reply); });
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
  const tool = async (name, args = {}) => {
    const { result } = await ask('tools/call', { name, arguments: args });
    const said = result.content.find((c) => c.type === 'text').text;
    return { error: result.isError === true, text: said, picture: result.content.find((c) => c.type === 'image'), data: result.isError ? null : JSON.parse(said) };
  };
  return { ask, tool, stop: () => child.kill() };
}

setTimeout(() => {
  console.error('the Claude suite ran past 10 minutes');
  process.exit(1);
}, 10 * 60 * 1000).unref();

(async () => {
  fs.writeFileSync(config, `${JSON.stringify({ mcpServers: { other: { command: 'x' } } }, null, 2)}\n`);
  const app = await launch({ RTPRESS_TEST_PICK_FOLDER: madeUpChapters(), RTPRESS_CLAUDE_FROM_SOURCE: '1', RTPRESS_CLAUDE_DESKTOP_CONFIG: config, RTPRESS_CLAUDE_BIN: path.join(base, 'no-claude') });
  const { window, errors } = await opened(app);
  let helper = null;
  let chapter = null;
  try {
    if (await window.isVisible('#tour-not-now')) await window.click('#tour-not-now');
    await command(window, 'import-chapters');
    await window.waitForSelector('#chapters li');

    await step('it is off, with no button, until turned on in Preferences', async () => {
      assert.equal(await window.isVisible('#tb-claude'), false);
      await command(window, 'preferences');
      await window.click('#prefs-tab-claude');
      assert.equal(await window.isChecked('#pref-claude-on'), false);
      assert.match(await window.textContent('#prefs-claude'), /goes to Anthropic through Claude’s own app/);
      await window.check('#pref-claude-on');
      await visible(window, '#pref-claude-add-desktop');
      assert.equal(await window.isDisabled('#pref-claude-add-code'), true);
      await window.click('#pref-claude-add-desktop');
      await visible(window, '#pref-claude-remove');
      await shot(window, 'preferences');
      await window.click('#prefs-done');
    });

    const entry = JSON.parse(fs.readFileSync(config, 'utf8')).mcpServers['rt-press'];
    helper = startHelper(entry);

    await step('the helper Claude starts answers, and reads the open book', async () => {
      const hello = await helper.ask('initialize', { protocolVersion: '2025-06-18' });
      assert.equal(hello.result.serverInfo.name, 'rt-press');
      assert.equal((await helper.ask('tools/list', {})).result.tools.length, 35);
      const got = await helper.tool('get_book');
      assert.equal(got.data?.you_may, 'full', got.text);
    });

    await step('as it comes, Claude may use Press; a book can be given Suggest, and the button counts what waits', async () => {
      await visible(window, '#tb-claude');
      await window.click('#tb-claude');
      assert.equal(await window.isChecked('#claude-levels input[value=""]'), true);
      await window.check('#claude-levels input[value="suggest"]');
      await window.waitForFunction(() => document.querySelector('#claude-levels input[value="suggest"]')?.checked);
      await shot(window, 'levels');
      await window.click('#claude-close');
      const book = (await helper.tool('get_book')).data;
      chapter = book.pages_in_order.find((p) => p.type === 'chapter');
      assert.equal(chapter.can_change_words, true);
      const { text } = (await helper.tool('read_text', { id: chapter.id })).data;
      const first = text.split('\n\n')[0];
      const made = await helper.tool('suggest_edit', { id: chapter.id, old_text: first, new_text: 'The fox did not stop to drink.', reason: 'Shorter.' });
      assert.equal(made.error, false, made.text);
      assert.equal((await helper.tool('suggest_cover_text', { field: 'blurb', text: 'A fox, a hill and a river.' })).error, false);
      assert.match((await helper.tool('build')).text, /hasn’t let Claude/);
      await window.waitForFunction(() => document.querySelector('#tb-claude-count')?.textContent === '2');
    });

    await step('Accept changes the words and Put it back restores them', async () => {
      await window.click('#tb-claude');
      await visible(window, '.claude-item .claude-accept');
      await shot(window, 'suggestions');
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(880, 590));
      await new Promise((resolve) => setTimeout(resolve, 500));
      const spill = await window.evaluate(() => { const d = document.getElementById('claude-dialog').getBoundingClientRect(); return { left: d.left, top: d.top, right: d.right - window.innerWidth, bottom: d.bottom - window.innerHeight, sideways: document.getElementById('claude-dialog').scrollWidth - document.getElementById('claude-dialog').clientWidth }; });
      assert.ok(spill.left >= 0 && spill.top >= 0 && spill.right <= 0 && spill.bottom <= 0 && spill.sideways <= 0, JSON.stringify(spill));
      await shot(window, 'small');
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1400, 900));
      // Newest first: the cover's words, then the chapter's.
      await window.click('.claude-item:nth-child(2) .claude-accept');
      await window.waitForFunction(() => document.querySelector('#tb-claude-count')?.textContent === '1');
      assert.match((await helper.tool('read_text', { id: chapter.id })).data.text, /^The fox did not stop to drink\./);
      await window.click('.claude-item .claude-accept');
      await window.waitForFunction(() => document.querySelector('#tb-claude-count')?.hidden);
      assert.equal((await helper.tool('get_book')).data.cover_words.blurb, 'A fox, a hill and a river.');
      await window.click('.claude-list .claude-item:nth-child(2) .claude-back');
      await window.waitForFunction(() => document.querySelectorAll('.claude-back').length === 1);
      assert.doesNotMatch((await helper.tool('read_text', { id: chapter.id })).data.text, /^The fox did not stop/);
      await window.check('#claude-levels input[value=""]');
      await window.waitForFunction(() => document.querySelector('#claude-levels input[value=""]')?.checked);
      await window.click('#claude-close');
    });

    await step('by words alone: set the book up, build it, look at it, save it and make its cover', async () => {
      const saved = path.join(base, 'saved');
      fs.mkdirSync(saved, { recursive: true });
      // A folder is chosen only in the system's window, so the test moves Documents, which is where files go until one is.
      await app.evaluate(({ app: electronApp }, folder) => electronApp.setPath('documents', folder), saved);
      assert.equal((await helper.tool('set_details', { details: { title: 'The Fox at the River', author: 'Pat Example' } })).error, false);
      await window.waitForFunction(() => document.querySelector('#header-title')?.textContent.includes('The Fox at the River'));
      assert.equal((await helper.tool('set_settings', { settings: { paper: 'black-cream' } })).error, false);
      assert.equal((await helper.tool('backup_now')).error, false);
      assert.equal((await helper.tool('set_preferences', { preferences: { proofing: { spellcheck: false } } })).data.proofing.spellcheck, false);
      const built = (await helper.tool('build')).data;
      assert.equal(typeof built.page_turns.moved_to_next_page.count, 'number', JSON.stringify(built));
      assert.equal(built.ready_to_save, true, JSON.stringify(built));
      const seen = await helper.tool('see_page', { page: 3 });
      assert.equal(seen.picture?.mimeType, 'image/png', seen.text);
      for (const kind of ['interior_pdf', 'ebook', 'docx', 'narration']) {
        const made = await helper.tool('export', { kind });
        assert.equal(made.error, false, `${kind}: ${made.text}`);
        assert.equal(fs.existsSync(made.data.file), true, made.data.file);
        assert.equal(path.dirname(made.data.file), saved);
      }
      const again = (await helper.tool('export', { kind: 'interior_pdf' })).data.file;
      assert.equal(fs.readdirSync(saved).filter((name) => name.endsWith('.pdf')).length, 2, `never writes over a file: ${again}`);
      const cover = (await helper.tool('build_cover')).data;
      assert.equal(cover.made, true, JSON.stringify(cover));
      assert.equal((await helper.tool('see_page', { page: 'cover' })).picture?.mimeType, 'image/png');
      assert.equal((await helper.tool('export', { kind: 'cover_pdf' })).error, false);
    });

    await step('a book another app sends is opened by answering Press’s question, and takes no other book’s place', async () => {
      const file = path.join(base, 'sent.rtbook');
      const words = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'The lamp was lit at dusk.' }] }] };
      fs.writeFileSync(file, zipSync({ 'book.json': strToU8(JSON.stringify({ format: 1, id: 'sent-1', title: 'The Lantern', details: {}, sections: [{ type: 'chapter', id: 'c1', title: 'One', document: words }] })) }));
      await app.evaluate(({ app: electronApp }, given) => electronApp.emit('second-instance', {}, ['press', given]), file);
      let asked = null;
      for (let i = 0; i < 100 && !asked; i += 1) {
        asked = (await helper.tool('get_app')).data.question_waiting;
        if (!asked) await new Promise((resolve) => setTimeout(resolve, 100));
      }
      assert.equal(asked?.kind, 'open', 'Press is asking');
      assert.equal(asked.title, 'The Lantern');
      const answered = (await helper.tool('answer_question', { yes: true })).data;
      assert.equal(answered.book?.opened, true, JSON.stringify(answered));
      await window.waitForFunction(() => document.querySelector('#header-title')?.textContent.includes('The Lantern'));
      const books = (await helper.tool('get_app')).data.books;
      assert.deepEqual(books.map((b) => b.title).sort(), ['The Fox at the River', 'The Lantern']);
      const fox = books.find((b) => b.title === 'The Fox at the River');
      assert.equal((await helper.tool('open_book', { id: fox.id })).error, false);
      assert.equal((await helper.tool('get_book')).data.details.author, 'Pat Example');
      assert.equal((await helper.tool('close_book')).error, false);
      await visible(window, '#start');
      assert.match((await helper.tool('get_book')).text, /No book is open/);
      assert.equal((await helper.tool('open_book', { id: fox.id })).error, false);
      await visible(window, '#tb-claude');
    });

    await step('turning it off shuts the channel and takes the button away', async () => {
      await command(window, 'preferences');
      await window.click('#prefs-tab-claude');
      await window.uncheck('#pref-claude-on');
      await window.waitForSelector('#pref-claude-add-desktop', { state: 'detached' });
      await window.click('#pref-claude-remove');
      await window.waitForSelector('#pref-claude-remove', { state: 'detached' });
      await window.click('#prefs-done');
      assert.equal(await window.isVisible('#tb-claude'), false);
      assert.deepEqual(JSON.parse(fs.readFileSync(config, 'utf8')).mcpServers, { other: { command: 'x' } });
      assert.match((await helper.tool('get_book')).text, /isn’t reachable/);
    });
    assert.deepEqual(errors, []);
  } catch (error) {
    await shot(window, 'failed');
    throw error;
  } finally {
    helper?.stop();
    await app.close().catch(() => {});
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
