// Connect Claude in the window: its section in Preferences, its button, and the list of what Claude has suggested for this book.
// The main process decides everything (main/claude); this only shows it.
import { GOES_TO_ANTHROPIC, LEVELS, NEVER_LOCKED } from '../shared/claude.js';

// The levels as a list of choices, each saying what it lets Claude do.
const choices = (name, chosen, pick, first = []) => [...first, ...LEVELS].map((l) => h('label', { class: 'check' },
  h('input', { type: 'radio', name, value: l.id, checked: chosen === l.id, onchange: () => pick(l.id) }),
  h('span', null, h('strong', null, l.label), ' ', h('span', { class: 'hint' }, l.does))));
import { $, h, openDialog, toast } from './dom.js';

const ask = async (call) => {
  try {
    return await call();
  } catch (error) {
    toast(error.message);
    return null;
  }
};

export function claudePane() {
  const box = h('div', { id: 'prefs-claude' });
  const load = async (call = () => window.rtPress.claudeStatus()) => {
    const status = await ask(call);
    if (status) draw(status);
    else if (box.childElementCount) load();
  };
  const button = (id, text, onclick, disabled = false) => h('button', { type: 'button', id, disabled, onclick }, text);
  const appRow = (target, name, found, added, install) => h('p', null,
    button(`pref-claude-add-${target}`, `Add to ${name}`, () => load(() => window.rtPress.claudeAdd(target)), !found || !install.ok), ' ',
    h('span', { class: 'hint' }, added ? `Added. Quit ${name} and open it again to see it.` : found ? '' : `${name} isn’t installed here.`));
  const draw = (s) => {
    const on = h('input', { id: 'pref-claude-on', type: 'checkbox', checked: s.on, onchange: () => load(() => window.rtPress.claudeSetOn(on.checked)) });
    box.replaceChildren(...[
      h('p', null, 'Let Claude, in Claude Desktop or Claude Code, work in RT Press for you: read your book, suggest or make changes, build it, save it and send it. It never deletes anything, and works only while RT Press is open.'),
      h('label', { class: 'check' }, on, 'Connect Claude'),
      h('p', { class: 'hint' }, GOES_TO_ANTHROPIC),
      s.error ? h('p', { role: 'alert' }, s.error) : null,
      s.on && !s.install.ok ? h('p', null, s.install.why) : null,
      s.on ? appRow('desktop', 'Claude Desktop', s.desktop.found, s.desktop.added, s.install) : null,
      s.on ? appRow('code', 'Claude Code', s.code.found, s.code.added, s.install) : null,
      s.on ? h('fieldset', { id: 'pref-claude-all', class: 'prefs-group' }, h('legend', null, 'What Claude may do'), choices('claude-all', s.all, (level) => load(() => window.rtPress.claudeAll(level)))) : null,
      s.on ? h('p', { class: 'hint' }, 'One book can be given its own choice: View, then Claude.') : null,
      s.desktop.added || s.code.added ? h('p', null, button('pref-claude-remove', 'Remove from Claude’s apps', () => load(() => window.rtPress.claudeRemove()))) : null,
    ].filter(Boolean));
  };
  load();
  return box;
}

// `refresh` takes the book's new state after a suggestion changed it.
export function createClaude({ openPreferences, refresh, showNow }) {
  let waiting = 0;

  const drawButton = (state) => {
    const button = $('tb-claude');
    if (!button) return;
    button.hidden = !(state.on && state.open);
    const count = $('tb-claude-count');
    count.textContent = String(state.waiting);
    count.hidden = !state.waiting;
    waiting = state.waiting;
  };

  const update = async () => {
    const state = await ask(() => window.rtPress.claudeState());
    if (state) drawButton(state);
  };

  const words = (label, text) => [h('p', { class: 'claude-label' }, label), h('p', { class: 'claude-words', translate: 'no' }, text || ' ')];

  const item = (s, redraw) => {
    const answer = (what) => async () => {
      const result = await ask(() => window.rtPress.claudeAnswer(what, s.id));
      if (!result) return redraw();
      drawButton(result.state);
      if (what !== 'reject') refresh(result.book);
      redraw(result);
    };
    const button = (className, text, what, disabled = false) => h('button', { type: 'button', class: className, disabled, onclick: answer(what) }, text);
    return h('li', { class: 'claude-item' },
      h('h4', { translate: s.kind === 'cover' ? null : 'no' }, s.title),
      s.reason ? h('p', { class: 'hint', translate: 'no' }, s.reason) : null,
      words(s.state === 'waiting' ? 'Now' : 'Before', s.old),
      words(s.state === 'waiting' ? 'Suggested' : 'After', s.new),
      s.state === 'waiting' && s.stale ? h('p', { class: 'hint' }, 'The words have changed since Claude suggested this, so it can’t be accepted.') : null,
      h('div', { class: 'actions' }, h('span', { class: 'spacer' }),
        s.state === 'waiting' ? [button('claude-reject', 'Reject', 'reject'), button('claude-accept primary', 'Accept', 'accept', s.stale)] : null,
        s.state === 'accepted' ? button('claude-back', 'Put it back', 'putBack', !s.canPutBack) : null));
  };

  async function open() {
    const body = h('div', { id: 'claude-body' });
    const dialog = openDialog({
      id: 'claude-dialog', labelledby: 'claude-title', className: 'claude', closeOnOutside: true,
      children: [h('h2', { id: 'claude-title' }, 'Claude'), body,
        h('div', { class: 'actions' }, h('span', { class: 'spacer' }), h('button', { type: 'button', id: 'claude-close', onclick: () => dialog.close() }, 'Close'))],
    });
    const draw = async (known) => {
      const data = known ?? await ask(() => window.rtPress.claudeList());
      if (!data) return;
      const { state, suggestions } = data;
      drawButton(state);
      const open = suggestions.filter((s) => s.state === 'waiting');
      const done = suggestions.filter((s) => s.state === 'accepted');
      const pick = async (level) => { await ask(() => window.rtPress.claudeLevel(level)); draw(); };
      const list = (items) => h('ul', { class: 'claude-list' }, items.map((s) => item(s, draw)));
      body.replaceChildren(...[
        !state.on ? h('p', null, 'Connect Claude is off.') : null,
        !state.on ? h('p', null, h('button', { type: 'button', id: 'claude-turn-on', onclick: () => { dialog.close(); openPreferences(); } }, 'Turn it on in Preferences…')) : null,
        state.on && state.locked ? h('p', null, NEVER_LOCKED) : null,
        state.on && !state.locked ? h('fieldset', { id: 'claude-levels', class: 'prefs-group' }, h('legend', null, 'What Claude may do with this book'), choices('claude-level', state.own, pick, [{ id: '', label: 'As in Preferences', does: ['Now:', ' ', LEVELS.find((l) => l.id === state.all)?.label] }])) : null,
        h('h3', null, 'Waiting for you'),
        open.length ? list(open) : h('p', { class: 'hint' }, 'Nothing is waiting.'),
        done.length ? h('h3', null, 'Changes made') : null,
        done.length ? list(done) : null,
      ].filter(Boolean));
    };
    await draw();
    dialog.redraw = draw;
  }

  window.rtPress.onClaude((event) => {
    const more = event.state.waiting > waiting;
    drawButton(event.state);
    if (more) toast('Claude suggested a change.');
    if (!event.changed) return;
    // Claude may have changed the book, or opened or closed one: the window draws what is there now.
    showNow().catch((error) => toast(error.message));
    $('claude-dialog')?.redraw?.();
  });

  return { open, update };
}
