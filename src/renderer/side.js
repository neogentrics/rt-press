// The column beside the pages: three tabs, Book, Interior and Cover, so each is short enough to be seen, and the Interior's less used
// settings in groups that open. Which groups are open is remembered on this computer. Anything else that points at a setting
// (the tutorial, Go to, a problem with a setting) calls reveal(), which brings it out whichever tab or group holds it.
import { $ } from './dom.js';

const TABS = ['tab-book', 'tab-interior', 'tab-cover'];
const REMEMBERED = 'rt-press.open-groups';

const panelOf = (tab) => $(tab.getAttribute('aria-controls'));

function choose(chosen) {
  for (const id of TABS) {
    const tab = $(id);
    const on = tab === chosen;
    tab.classList.toggle('active', on);
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    panelOf(tab).hidden = !on;
  }
  // The cover has the whole main area while its tab is open; the pages and their checks come back with the others.
  document.body.dataset.view = chosen.id === 'tab-cover' ? 'cover' : 'book';
  $('cover-view').hidden = chosen.id !== 'tab-cover';
}

// Shows the tab that holds the element, and opens the groups it is inside. Anything outside the column is left alone.
export function reveal(element) {
  if (!element) return;
  const tab = TABS.map($).find((t) => panelOf(t).contains(element));
  if (!tab) return;
  choose(tab);
  for (let box = element.parentElement?.closest('details'); box; box = box.parentElement?.closest('details')) box.open = true;
}

function remembered() {
  try {
    return new Set(JSON.parse(localStorage.getItem(REMEMBERED) ?? '[]'));
  } catch {
    return new Set();
  }
}

export function wireSide() {
  for (const id of TABS) {
    const tab = $(id);
    tab.addEventListener('click', () => choose(tab));
    // The arrow keys move between tabs, as in any row of tabs; they turn round for a language written right to left.
    tab.addEventListener('keydown', (event) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      const to = event.key === 'Home' ? 0 : event.key === 'End' ? TABS.length - 1 : step ? (TABS.indexOf(id) + (document.dir === 'rtl' ? -step : step) + TABS.length) % TABS.length : null;
      if (to === null) return;
      event.preventDefault();
      // The same keys turn the pages when nothing else wants them.
      event.stopPropagation();
      choose($(TABS[to]));
      $(TABS[to]).focus();
    });
  }
  const open = remembered();
  for (const group of document.querySelectorAll('.side details.group')) {
    group.open = open.has(group.id);
    group.addEventListener('toggle', () => {
      if (group.open) open.add(group.id);
      else open.delete(group.id);
      try {
        localStorage.setItem(REMEMBERED, JSON.stringify([...open]));
      } catch {
        // The groups just start closed next time.
      }
    });
  }
}
