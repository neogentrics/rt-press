# Working with the suite

How RT Press fits with the other Recon Towers apps. The suite's rules are in RT Markdown Reader's
[app-suite.md](https://github.com/neogentrics/rt-markdown-reader/blob/main/docs/app-suite.md) and
[app-link.md](https://github.com/neogentrics/rt-markdown-reader/blob/main/docs/app-link.md). This page doesn't add a second set.

## Who keeps which export

| Export | RT Press | RT Story Tracker | RT Markdown Reader |
|---|---|---|---|
| Designed print interior | ✅ its job | — | — |
| Cover wrap | ✅ its job | — | — |
| Print checks | ✅ its job | Warnings only | — |
| Plain print PDF | ✅ v1.6 | ✅ | ✅ Book projects (v4.0) |
| EPUB | ✅ v1.6 | ✅ | ✅ Book projects (v4.0) |
| Word | ✅ v1.6 | ✅ | ✅ |
| Markdown, HTML, plain text | ✅ v1.6 | ✅ | ✅ |

Every app can get a book out by itself ([decision 1](../decisions.md#1-which-app-keeps-which-export)). Exports are built into
every app that uses them, and the EPUB, Word and plain-PDF code is part of the suite's one shared code module: a private repo
that isn't created yet, and nothing moves into it until the owner says go. Press uses it from v1.6 instead of keeping a copy.
With the other apps' formats in the module, Press can export every file type, because it is the app used just before
uploading to stores and sites.

What can't be shared is the print engine: Story Tracker prints through Chromium and Press through Typst. What is shared is
the layout data: trim sizes, the gutter table, the order of front and back matter, and the printer rules, so a book set up
in one app means the same thing in the other.

## How a book arrives

A book comes to Press as one `.rtbook` file: a zip holding `book.json` (the book's structure and text, in the shape RT Story
Tracker's exports already build), its cover and its pictures.

What is in the file, as Press reads it, is in [the .rtbook file](rtbook.md). Press opens one from *File → Open a Book File…*
since 1.0, and takes one sent from RT Story Tracker the two ways below.

- **From RT Story Tracker, linked:** *Send to RT Press* writes the file and sends its path with App Link's `open_document`
  (`{ app, key, path, name }`). Press lists `rtbook` in what its `hello` `accepts`. No change to the protocol is needed. The
  answer is `{ "opened": true }` when the person said *Open* and the book was taken in, `{ "opened": false }` when they said
  *Not now*, or an error: `bad_request` (no path), `not_allowed` (text instead of a path, an address, a path to another
  computer, not an `.rtbook`), `not_found`, `failed` (locked, too big, damaged, or Press couldn't read it), `busy` (another
  question is open, a build is running, or the tutorial is open), `not_linked`, `timed_out` (nobody answered; a yes given
  after that opens nothing). While App Link is off nothing listens, so there is nothing to send to: use the way below.
- **From RT Story Tracker, not linked:** it starts RT Press with the `.rtbook` path as the **only argument**. If RT Press is
  already open, the second start hands the path to the one that is open. Press also takes the file when it is double-clicked
  (it registers `.rtbook`), by the same route.
- **From files:** Word, Markdown or EPUB, opened directly.

Either way the person is asked first: *Open “title” in RT Press?* with *Open* and *Not now*. The title is the book's own, cleaned
of control characters and text-reversing marks. For a send over App Link the question names the app, from its link.

**What Story Tracker must write.** (1) The file: a zip with `book.json` as in [the .rtbook file](rtbook.md), unlocked (Press
refuses a locked file with a plain message). (2) A full path to a file **on the same computer**: a path to another computer
(`\\server\share`, a URL, a relative path) is refused. (3) For a linked send, `open_document` with `path`, and wait for the
answer (it can take as long as the person does; give it two minutes). (4) For a start, the path as the only argument, or
`--link-all=rt-story-tracker` first when it also wants to link. (5) In-story documents as `blockquote` nodes with
`attrs.kind: "document"`. (6) Sweep leftover `.rtbook` files at its next start: Press leaves the file when the person says *Not
now*, and when it was refused.

A locked project is never sent. Press deletes the `.rtbook` file only after it has read it and saved the book in its own
encrypted project, because the file holds the book unencrypted. Not before, and not when the person says *Not now*.

## Refresh

A book from RT Story Tracker stays read-only in Press ([decision 3](../decisions.md#3-where-the-words-live)). *Fix in RT Story
Tracker* opens that chapter there. *Refresh* brings in the latest text, keeps every layout choice, and shows which pages
moved. Until v1.7, a refresh is a new send from RT Story Tracker.

## What Press asks of the other apps

| App | What | When |
|---|---|---|
| RT Story Tracker | *Send to RT Press* and the `.rtbook` export | Its suite release |
| The suite | The shared code module (private repo, not created yet) with the export code in it | Before Press v1.6, when the owner says go |
| RT Story Tracker | A way to mark in-story documents, so they arrive as documents and not as quotes | Agreed: an *In-story document* style that sets `attrs.kind` to `document` on a blockquote |
| RT Author Desk | A request to record a finished file against an edition | Before Press v1.7 |

## Audiobooks

RT Audio Studio owns the audio. Press owns the two things an audiobook needs that come from the book's design and text: the
square audiobook cover and the narration text (a file per chapter, the credits wording and a chapter list), both in 1.6. They can
be saved as files for an author who records their own narration, or handed to Audio Studio when App Link can carry them.
Press doesn't record, edit or check audio, and doesn't know what a store wants of the sound.

## What Press owns

Interior designs, themes, frames, cover wraps and the finished print files. RT Author Desk records what was made and when;
it never keeps a copy of the design.

## The suite's rules Press follows

From the shared plan, [app-suite.md](https://github.com/neogentrics/rt-markdown-reader/blob/main/docs/app-suite.md), as it stood
on 18 November 2026. Where the two differ, that page wins.

| Rule | What Press does | When |
|---|---|---|
| Installed list | Writes `installed/rt-press.json` on first run and after each update. The Windows installer writes it too and removes it on uninstall; on a Mac and Linux the file stays after the app is deleted, and the other apps drop it because its program is gone | v1.0, built |
| Apps status | The toolbar icon and panel, with the suite's exact wording, copied from RT Story Tracker's | v1.7 |
| Updates and compatibility | Links by App Link version and accepted document kinds, never app version; *Update available* is a nudge; only an incompatible protocol blocks | v1.7 |
| "Latest" version | Read from the suite's own versions file when the panel opens or the app starts, kept for a day, and nothing about the person is sent | v1.7 |
| Look and feel | The frame matches RT Markdown Reader's: short menus and the command palette, the Help menu, Help Center and Tutorial, the About window, one Preferences window, the shared themes, an icon toolbar, self-update, accessibility checks, languages and plain wording. The print preview and layout screens get their own design inside it | v1.0 |
| App theming | The window is built to the suite's theming file: the ten shared themes plus *Auto*, the shared colour tokens, the *Solid*, *Metallic* and *Glass* looks, and contrast tests on every theme with every look. These are the window's colours; Press's *book themes* (the printed pages) are a separate thing. Press takes in the suite's one shared themes file rather than copying (the owner chose that on 27 November); it lives in the private repo `neogentrics/recon-theme` and is taken in with a script and a `theme.lock`; until its files move in, RT Markdown Reader's files are the source. Themes added or loaded are kept once in the shared folder for every app ([Press's proposal](customize-theme.md#your-own-themes), built for 1.1) | v1.0, before any interface work beyond step zero |
| Theme following | Changing the theme in one app switches the linked apps too, if the owner approves the App Link addition it needs | v1.7, waiting for the owner |
| Writing patterns | A small version: the suite's check on the back-cover blurb, and on any AI blurb draft before it is shown, using the shared engine and the shared banned-phrase list. It does not check a manuscript, since Press doesn't edit text | v1.3 and v1.8, and not started until the owner says |
| Research clips | Not accepted | — |
| `kinds` in `hello` | Proposed by the suite, waiting for the owner's yes; Press returns its `kinds` once it's agreed | v1.7 |
| Repo visibility | Public since 18 November 2026, so Press can be in the versions file and offered as a download ([decisions](../decisions.md#visibility-of-this-repo)) | v1.0 |

## What Press can do over App Link today

**Linked and found, nothing more.** From the release after 1.1, Press answers `hello` (protocol 1, `accepts` an empty list), `pair`,
`status` (one short line, never any of the book) and `unlink`, once the person has turned the Preferences switch on. It sends
nothing and receives no document: `open_document` is a method it doesn't have, and it answers `unknown_method`. Receiving a
book (`rtbook`) arrives in v1.7. The Apps panel is described in [App Link in Press](app-link.md). When Press gains a
capability, its report says so, so the table stays true.
