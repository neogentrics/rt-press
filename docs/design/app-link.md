---
title: App Link in Press
---

# App Link in Press

What Press does over [App Link](https://github.com/neogentrics/rt-markdown-reader/blob/main/docs/app-link.md), protocol 1, and what it
doesn't. The Apps panel is RT Story Tracker's, in the suite's words. Press takes one thing over the link: a book, as the path of an `.rtbook` file on this computer (see *Taking a book* below).
Everything else is being found, linked and asked for one short line.

## What is built

| Part | What it does |
|---|---|
| The switch | *Let Recon Towers apps on this computer find this one and link with it*, in Preferences. **Off by default.** While it is off no socket or pipe exists and no presence file is written (the installed file is, as it always was, so the others can find Press while it is closed). Nothing looks for the other apps either. |
| `hello` | `protocol` 1, `minProtocol` 1, `app`, `name`, `version`, and `accepts: []`. |
| `pair` | Shows the person a question of Press's own, with the asking app's name cleaned of control characters and shown as the claim it is. *Link* is the only yes. The key (32 bytes from a secure random source) is made after it, and kept after it. One question at a time (`busy`), a no is `declined` and the same app can't ask again for 30 seconds, no answer in two minutes is `timed_out`. |
| `status` | For a linked app: `idle`, `open` (*A book is open*) or `busy` (*Building the interior*). Never the book's title or any of its words. |
| `unlink` | The key stops working, and Press forgets it. |
| `open_document` | Press takes one kind of document: a book, as an `.rtbook` **path** on this computer, from a linked app. `hello` lists `rtbook` in `accepts`. Text is `not_allowed`, no path is `bad_request`, one question at a time (`busy`). The person is asked first; *Not now* answers `{ opened: false }`. See [working with the suite](working-with-the-suite.md#how-a-book-arrives). |
| Keys | In Electron's `safeStorage` and nowhere else, in `app-links.bin` in Press's own folder. **Where there is none (a Linux computer with no keyring counts as none), Press answers `no_safe_store` to `pair` without asking, and its own *Link* button says so.** RT Markdown Reader and RT Story Tracker keep a key in memory then; Press doesn't, because the suite's rule is that a key lives in the safe store only. |
| Compare | Both keys are hashed and compared with `crypto.timingSafeEqual`. |
| A link survives an update | It is kept by the other app's id, and neither app's version is part of it. Only the protocol decides whether two apps can link (`linkability`), so only an incompatible protocol shows *Needs an update to link*. |
| The Apps panel | The toolbar's last button, with a dot (grey, amber, green, or a dashed ring when App Link is off). It lists the suite's apps from one list (`src/shared/suite-apps.js`, copied as it is), one state each: *Linked* (button *Open*), *Found, not linked* (*Link*), *Installed, not running* (*Open*), *Not installed* (*Get it*). It looks when it opens and when *Refresh* is pressed, never on a timer, and finding an app never links it. |
| Starting an app | Only one of the suite's own, a real program from its installed file, with no arguments and no shell, and only because the person just pressed *Open*. |

An installed file whose program has gone is ignored and **left alone**: it belongs to the other app. (Press used to delete it.)

## What is not built

- **Press starting a Link all of its own** and **Open in Recon apps** (recon-core's `link-all`, unreleased there). The panel links one app at a time. (Press *answers* another app's Link all; see below.)
- **"Update available"** and the versions file: the site doesn't publish it yet, so nothing is asked of any server.
- **Facts** (`get_fact`) and **`kinds`** in `hello`: not in protocol 1 as the spec states it, and the owner hasn't agreed `kinds`.

## When the switch is off and an app asks (Link all)

**Nothing listens while the switch is off, so a request can't arrive; an app that wants one says so when it starts Press.** RT Story
Tracker's Link all starts Press with the one argument `--link-all=rt-story-tracker` (also read as `--link-all rt-story-tracker`, or a
bare `--link-all`). Only that argument is read from another app, and the id is a claim: it counts only if it is an app of the suite,
and the name shown is the suite's own for it, never a name the argument carried (an unknown id is shown as *another app*).

- **With the flag and the switch off:** one dialog, *Turn on App Link and link with RT Story Tracker?*, with *Turn on and link* and
  *Not now* (the default). It is the same when Press was already open and Link all starts it a second time (the second start hands
  over its arguments). Nothing listens until the person clicks *Turn on and link*; *Not now* leaves everything off.
- **The yes is the person's answer to that app's request.** It turns the switch on (as if they had ticked it in Preferences) and
  answers that one app's request, once, within three minutes, so there is not a second question straight after. Any other app, a
  second request, or a request after three minutes is asked as always. A yes never links an app that didn't start Press.
- **With no flag:** no dialog and no listener, whatever else is going on. **With the switch already on:** no extra dialog; the
  ordinary *Link* question is the only one. **With no safe store:** no dialog, because a link could not be kept; Preferences says so.
- **From the other side, switch off:** an app that looks for Press finds no presence file, and says what it says for any app that is
  closed: Press must be turned on first (*turn it on in Press first*). That is unchanged.
- Copied from RT Audio Studio's Link all (its PR 3): the flag, one dialog, a yes that answers the request once.

## Taking a book (`open_document`)

The code is in `src/main/app-link.js` (the method), `src/main/sent-book.js` (the path checks, the title cleaning, reading the start-up argument) and `src/main/main.js` (the question and taking the book in). `scripts/play-story-tracker.cjs` plays Story Tracker's side, linked or not, so the whole route can be run without Story Tracker.

## Testing

`test/app-link.test.cjs` runs two made-up apps over a real socket or pipe: off means nothing; the key is made only on yes and sealed;
no, busy, timed_out and no_safe_store; wrong or short keys; every error code; a link kept across the other app's new version; the
panel's states; an installed file that lies, is relative, or has gone; `open_document` (every error code, one at a time, a late yes). `test/sent-book.test.cjs` checks paths, titles and the start-up argument; `test/e2e/app.e2e.cjs` sends a made-up book three ways. `test/e2e/app.e2e.cjs` does it in the real window: the
switch, the icon's dot, the question answered, a restart that keeps the link, *Link* pressed in the panel, and the panel's contrast.
Not checked: a real RT Markdown Reader or RT Story Tracker linking with a real RT Press; Windows named pipes by hand; a Mac's keychain.

## The update card

Recon-core's `update-notice` (v0.2.0) is taken in with `scripts/core-sync.mjs` into `src/main/core/` and recorded in `core.lock`; a test fails if a
file there is edited, removed or added to. It is the same card as in RT Story Tracker (its files are byte for byte the same). Press keeps its own updater
and only says what state it is in (`ready` or `available`; downloading shows nothing). The old bar above the page is gone. *Later* puts the dot on
the Help button; there is one window, so no message to other windows is needed. While the interior is being built, Restart says *Finish building the
interior first.* and does nothing. The Help menu keeps *Restart to Update (version)*, and *Check for Updates…* still answers in its own dialog.
The card's words are in the window's three languages. The theme e2e measures it in every theme and look.

## `record_made`: a finished book, to RT Author Desk

Press sends it from File, Send to RT Author Desk, only when every check has passed and the book is not out for re-editing:
`{ app, key, book_id, title, author, format, pages, trim, printer, isbn?, date }`. `format` is Press's own (paperback or
hardcover), `trim` and `printer` are its ids, `date` is the day of the build. No words of the book go with it. `book_id` is
RT Story Tracker's id where the book came from there.

Answer `{ "ok": true }` once it is on the list for the person to accept; a request never changes anything by itself. An app that
doesn't know the request answers `unknown_method`, and Press says so.

