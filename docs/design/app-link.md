---
title: App Link in Press
---

# App Link in Press

What Press does over [App Link](https://github.com/neogentrics/rt-markdown-reader/blob/main/docs/app-link.md), protocol 1, and what it
doesn't. The Apps panel is RT Story Tracker's, in the suite's words. Press takes no document over the link yet (that is
[v1.7](../../ROADMAP.md)), so this is only being found, linked and asked for one short line.

## What is built

| Part | What it does |
|---|---|
| The switch | *Let Recon Towers apps on this computer find this one and link with it*, in Preferences. **Off by default.** While it is off no socket or pipe exists and no presence file is written (the installed file is, as it always was, so the others can find Press while it is closed). Nothing looks for the other apps either. |
| `hello` | `protocol` 1, `minProtocol` 1, `app`, `name`, `version`, and `accepts: []`. |
| `pair` | Shows the person a question of Press's own, with the asking app's name cleaned of control characters and shown as the claim it is. *Link* is the only yes. The key (32 bytes from a secure random source) is made after it, and kept after it. One question at a time (`busy`), a no is `declined` and the same app can't ask again for 30 seconds, no answer in two minutes is `timed_out`. |
| `status` | For a linked app: `idle`, `open` (*A book is open*) or `busy` (*Building the interior*). Never the book's title or any of its words. |
| `unlink` | The key stops working, and Press forgets it. |
| `open_document` | Not a method Press has: `unknown_method`, and `accepts` is empty, so no sender offers it. Documents are v1.7. |
| Keys | In Electron's `safeStorage` and nowhere else, in `app-links.bin` in Press's own folder. **Where there is none (a Linux computer with no keyring counts as none), Press answers `no_safe_store` to `pair` without asking, and its own *Link* button says so.** RT Markdown Reader and RT Story Tracker keep a key in memory then; Press doesn't, because the suite's rule is that a key lives in the safe store only. |
| Compare | Both keys are hashed and compared with `crypto.timingSafeEqual`. |
| A link survives an update | It is kept by the other app's id, and neither app's version is part of it. Only the protocol decides whether two apps can link (`linkability`), so only an incompatible protocol shows *Needs an update to link*. |
| The Apps panel | The toolbar's last button, with a dot (grey, amber, green, or a dashed ring when App Link is off). It lists the suite's apps from one list (`src/shared/suite-apps.js`, copied as it is), one state each: *Linked* (button *Open*), *Found, not linked* (*Link*), *Installed, not running* (*Open*), *Not installed* (*Get it*). It looks when it opens and when *Refresh* is pressed, never on a timer, and finding an app never links it. |
| Starting an app | Only one of the suite's own, a real program from its installed file, with no arguments and no shell, and only because the person just pressed *Open*. |

An installed file whose program has gone is ignored and **left alone**: it belongs to the other app. (Press used to delete it.)

## What is not built

- **Link all** and **Open in Recon apps** (recon-core's `link-all`, unreleased there). The panel links one app at a time.
- **"Update available"** and the versions file: the site doesn't publish it yet, so nothing is asked of any server.
- **Facts** (`get_fact`) and **`kinds`** in `hello`: not in protocol 1 as the spec states it, and the owner hasn't agreed `kinds`.

## When the switch is off and an app asks

**It can't reach Press, so nothing is asked.** The planning session's wish was that Press should show *Turn on App Link and link
with the asking app?* when a link request arrives while the switch is off, but a request can only arrive at something that is
listening, and the rule is that nothing listens while the switch is off. Both can't be built. Press keeps the rule. What the
asking app sees is the same as for any app that is closed: no presence file, nothing to connect to. RT Story Tracker's Link all,
for one, opens Press with no arguments (Press can't tell it was started by Link all), waits for 30 seconds, and reports *it
didn't start, or App Link is off in it*, which is true. The person turns the switch on, in Preferences or by *Turn on* in the
Apps panel, and presses *Link* again.

If the owner wants the dialog after all, the smallest honest way is a listener that exists only for a few minutes after Press
was started with no file, answers `hello` and `pair` and nothing else, and asks the one question above. That is a change to the
owner's rule, so it is not done without a yes.

## Testing

`test/app-link.test.cjs` runs two made-up apps over a real socket or pipe: off means nothing; the key is made only on yes and sealed;
no, busy, timed_out and no_safe_store; wrong or short keys; every error code; a link kept across the other app's new version; the
panel's states; an installed file that lies, is relative, or has gone. `test/e2e/app.e2e.cjs` does it in the real window: the
switch, the icon's dot, the question answered, a restart that keeps the link, *Link* pressed in the panel, and the panel's contrast.
Not checked: a real RT Markdown Reader or RT Story Tracker linking with a real RT Press; Windows named pipes by hand; a Mac's keychain.

## The update card

Recon-core's `update-notice` (v0.2.0) is taken in with `scripts/core-sync.mjs` into `src/main/core/` and recorded in `core.lock`; a test fails if a
file there is edited, removed or added to. It is the same card as in RT Story Tracker (its files are byte for byte the same). Press keeps its own updater
and only says what state it is in (`ready` or `available`; downloading shows nothing). The old bar above the page is gone. *Later* puts the dot on
the Help button; there is one window, so no message to other windows is needed. While the interior is being built, Restart says *Finish building the
interior first.* and does nothing. The Help menu keeps *Restart to Update (version)*, and *Check for Updates…* still answers in its own dialog.
The card's words are in the window's three languages. The theme e2e measures it in every theme and look.
