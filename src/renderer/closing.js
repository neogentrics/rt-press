// Closing never loses work (core/close-guard, docs/close-guard.md in recon-core). What is half typed is saved before the window goes,
// without asking; a small dialog with something typed, which only its own button keeps, asks before that is thrown away.
import { guardForms } from '../main/core/close-guard/forms.js';
import { $, h, openDialog } from './dom.js';

const throwAway = () => new Promise((resolve) => {
  let yes = false;
  const away = h('button', { type: 'button', id: 'typed-away' }, 'Throw away');
  const stay = h('button', { type: 'button', class: 'primary', id: 'typed-keep' }, 'Keep editing');
  const ask = openDialog({
    id: 'typed-discard', labelledby: 'typed-discard-title', className: 'small', onClose: () => resolve(yes),
    children: [h('h2', { id: 'typed-discard-title' }, 'Throw away your changes?'), h('div', { class: 'actions' }, h('span', { class: 'spacer' }), away, stay)],
  });
  stay.addEventListener('click', () => ask.close());
  away.addEventListener('click', () => { yes = true; ask.close(); });
  stay.focus();
});

let forms = null;
// A dialog whose typing is kept only by its own button. `dismiss` names its Cancel and Close buttons.
export const guardDialog = (dialog, dismiss) => forms?.add(dialog, { dismiss });

export const pageBeingEdited = () => {
  const editor = $('page-editor');
  return Boolean(editor?.open && editor.dataset.dirty);
};

// Saves the half-typed page, if there is one. False where it can't be saved: the editor then stays, saying why.
export async function savePage() {
  if (!pageBeingEdited()) return true;
  $('page-discard')?.close();
  const editor = $('page-editor');
  editor.saved = null;
  $('edit-save').click();
  return Boolean(await editor.saved);
}

const TYPED = 'input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=search]):not([type=file]), textarea';

// `keep` puts away what is in the boxes of the open book.
export function guardClosing({ keep }) {
  let told = null;
  // What a box held when the cursor went in: until it says "changed", other words in it are not kept yet.
  let box = null;
  let was = '';
  const typing = () => Boolean(box?.isConnected && box === document.activeElement && !box.closest('dialog') && box.value !== was);
  // Linux can end Press at sign-out before anything is asked, so what is half typed is also copied as it is typed.
  let sent = 'null';
  let due = 0;
  const copy = () => {
    due = 0;
    const page = pageBeingEdited() ? $('page-editor').typed?.() ?? null : null;
    const field = typing() && box.id ? { id: box.id, value: box.value } : null;
    const typed = page || field ? { page, field } : null;
    const text = JSON.stringify(typed);
    if (text !== sent) {
      sent = text;
      window.rtPress.keepTyped(typed).catch(() => { sent = ''; });
    }
  };
  const report = () => setTimeout(() => {
    due ||= setTimeout(copy, 500);
    const pending = pageBeingEdited() || typing() || Boolean(forms?.holding());
    if (pending !== told) window.rtPress.reportUnsaved((told = pending));
  }, 0);
  forms = guardForms({ ask: throwAway, onChange: report });
  document.addEventListener('focusin', (event) => {
    box = event.target.matches?.(TYPED) ? event.target : null;
    was = box?.value ?? '';
    report();
  }, true);
  document.addEventListener('change', (event) => {
    if (event.target === box) was = box.value;
    report();
  }, true);
  for (const type of ['input', 'focusout', 'close']) document.addEventListener(type, report, true);
  window.rtPress.onClosing(async () => {
    if (!(await forms.confirmAll())) return false;
    if (!(await savePage())) return false;
    document.activeElement?.blur?.();
    await keep().catch(() => {});
    clearTimeout(due);
    await window.rtPress.keepTyped(null).catch(() => {});
    return true;
  });
  report();
}

// Saves what a sign-out left half typed, at the next start. `show` redraws the book after a page was put back.
export async function restoreTyped(show) {
  const typed = await window.rtPress.typedCopy();
  if (!typed) return false;
  if (typed.page) {
    const result = await window.rtPress.editPage(typed.page.id, typed.page.changes);
    // It stays where it is kept, to be tried again, rather than be lost.
    if (result?.error) throw new Error(result.error);
    await show();
  }
  const box = typed.field ? $(typed.field.id) : null;
  if (box) {
    box.value = typed.field.value;
    box.dispatchEvent(new Event('change', { bubbles: true }));
  }
  await window.rtPress.keepTyped(null);
  return true;
}
