'use strict';
const { contextBridge, ipcRenderer } = require('electron');

async function call(channel, ...args) {
  const result = await ipcRenderer.invoke(channel, ...args);
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

// What the main process tells the window: a menu command, a build step, news about an update.
const listen = (channel) => (listener) => {
  const handler = (_event, value) => listener(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

// The fonts a person adds, in the shape the theme's fonts-user.js asks of its storage.
contextBridge.exposeInMainWorld('reconFonts', {
  list: () => call('fonts:list'),
  read: (id) => call('fonts:read', id),
  write: (meta, bytes) => call('fonts:write', meta, bytes),
  remove: (id) => call('fonts:remove', id),
});

// Everything the window can ask for. Each is one named question to the main process, which decides what to do.
// A window closes only after the page says everything is saved (core/close-guard). A preload can't require files, so this is here.
let saveBeforeClosing = async () => true;
ipcRenderer.on('close-guard:save', async (_event, id) => {
  let ok = false;
  try {
    ok = await saveBeforeClosing();
  } finally {
    ipcRenderer.send('close-guard:saved', { id, ok });
  }
});

contextBridge.exposeInMainWorld('rtPress', {
  status: () => call('app:status'),
  getState: () => call('press:state'),
  startInfo: () => call('press:start-info'),
  closeBook: () => call('press:close-book'),
  openRecent: (id) => call('press:open-recent', id),
  clearRecent: (id) => call('press:clear-recent', id),
  newBook: (kind) => call('press:new-book', kind),
  storyTrackerHere: () => call('press:story-tracker-here'),
  filesInfo: () => call('press:files-info'),
  backupNow: () => call('press:backup-now'),
  restoreBackup: (id, stamp) => call('press:backup-restore', id, stamp),
  findText: (query, options) => call('press:find', query, options),
  replaceText: (query, replacement, options) => call('press:replace', query, replacement, options),
  importChapters: (confirmed) => call('press:import', confirmed),
  openBookFile: (confirmed, chapterLevel) => call('press:open-file', confirmed, chapterLevel),
  openLockedBook: (password, confirmed) => call('press:open-locked', password, confirmed),
  forgetLockedBook: () => call('press:forget-locked'),
  setDetails: (details) => call('press:details', details),
  setSettings: (settings) => call('press:settings', settings),
  setKept: (sentence, keep) => call('press:keep', sentence, keep),
  fontChoices: () => call('press:fonts'),
  addPage: (kind) => call('press:page-add', kind),
  addArtPage: () => call('press:page-add-art'),
  replaceArtPicture: (id) => call('press:page-art-replace', id),
  readPage: (id) => call('press:page-read', id),
  keepTyped: (typed) => call('press:typed-keep', typed),
  typedCopy: () => call('press:typed-copy'),
  editPage: (id, changes) => call('press:page-edit', id, changes),
  movePage: (id, by) => call('press:page-move', id, by),
  removePage: (id) => call('press:page-remove', id),
  keepPageForNewBooks: (id) => call('press:page-keep', id),
  leaveOutEmpty: () => call('press:leave-out-empty'),
  chooseDrawing: (slot) => call('press:drawing', slot),
  applyBookTheme: (id) => call('press:theme-apply', id),
  saveBookTheme: (name) => call('press:theme-save', name),
  deleteBookTheme: (id) => call('press:theme-delete', id),
  build: () => call('press:build'),
  preview: () => call('press:preview'),
  getPage: (number) => call('press:page', number),
  getEditions: () => call('press:editions'),
  setEditions: (changes) => call('press:editions-set', changes),
  saveEditions: () => call('press:editions-save'),
  exportPdf: () => call('press:export'),
  exportEbook: () => call('press:export-ebook'),
  exportText: (format) => call('press:export-text', format),
  exportAudioCover: () => call('press:audio-cover'),
  sendBack: (note) => call('press:send-back', note),
  clearSentBack: () => call('press:send-back-clear'),
  sendToDesk: () => call('press:send-desk'),
  setCover: (changes) => call('press:cover-set', changes),
  chooseCoverArt: (slot) => call('press:cover-art', slot),
  removeCoverArt: (slot) => call('press:cover-art-remove', slot),
  buildCover: () => call('press:cover-build'),
  getCoverPicture: () => call('press:cover-picture'),
  exportCover: () => call('press:cover-export'),
  exportCoverTemplate: () => call('press:cover-template'),
  inPractice: () => call('press:in-practice'),
  startPractice: () => call('press:practice-start'),
  leavePractice: () => call('press:practice-leave'),
  help: () => call('press:help'),
  appearance: () => call('press:appearance'),
  appSettings: () => call('press:app-settings'),
  saveAppSettings: (changes) => call('press:save-app-settings', changes),
  chooseSaveFolder: () => call('press:choose-save-folder'),
  savedThemes: () => call('press:saved-themes'),
  saveCustomTheme: (name) => call('press:saved-theme-save', name),
  useCustomTheme: (id) => call('press:saved-theme-use', id),
  deleteCustomTheme: (id) => call('press:saved-theme-delete', id),
  loadCustomTheme: () => call('press:saved-theme-load'),
  linkStatus: () => call('press:link-status'),
  setLink: (on) => call('press:link-set', on),
  pairApp: (id) => call('press:link-pair', id),
  openApp: (id) => call('press:link-open', id),
  getApp: (id) => call('press:link-get', id),
  unlinkApp: (id) => call('press:link-unlink', id),
  commands: () => call('press:commands'),
  runCommand: (key) => call('press:run-command', key),
  about: () => call('press:about'),
  whatsNew: (options) => call('press:whats-new', options),
  copyDetails: () => call('press:copy-details'),
  checkUpdates: () => call('press:check-updates'),
  installUpdate: () => call('press:install-update'),
  openReleases: () => call('press:open-releases'),
  onStep: listen('press:step'),
  onCommand: listen('press:command'),
  onUpdate: listen('press:update'),
  onClosing: (save) => { saveBeforeClosing = save; },
  reportUnsaved: (pending) => ipcRenderer.send('close-guard:state', { pending: Boolean(pending) }),
  onLinkChanged: listen('press:link-changed'),
  onBookSent: listen('press:book-sent'),
  sentListening: () => call('press:sent-listening'),
  onAppearance: listen('press:appearance'),
  claudeState: () => call('press:claude-state'),
  claudeStatus: () => call('press:claude-status'),
  claudeSetOn: (on) => call('press:claude-on', on),
  claudeAdd: (target) => call('press:claude-add', target),
  claudeRemove: () => call('press:claude-remove'),
  claudeLevel: (level) => call('press:claude-level', level),
  claudeAll: (level) => call('press:claude-all', level),
  claudeList: () => call('press:claude-list'),
  claudeAnswer: (what, id) => call('press:claude-answer', what, id),
  onClaude: listen('press:claude'),
});
