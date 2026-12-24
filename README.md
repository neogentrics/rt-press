<div align="center">

<a href="https://recontowers.com/projects/"><img src="docs/brand/banner.png" width="100%" alt="RT Press by the Recon Towers Dev Department. Make the book look as good as it reads."></a>

<br>

[![Status](https://img.shields.io/badge/status-stable-9b1c31?style=for-the-badge&labelColor=150e22)](#download)
[![Tests](https://img.shields.io/github/actions/workflow/status/neogentrics/rt-press/ci.yml?branch=main&style=for-the-badge&label=tests&labelColor=150e22)](https://github.com/neogentrics/rt-press/actions/workflows/ci.yml)
[![Platforms](https://img.shields.io/badge/windows%20%7C%20macOS%20%7C%20linux-b79cff?style=for-the-badge&labelColor=150e22)](#what-it-runs-on)
[![Offline](https://img.shields.io/badge/works-offline-2e8fe0?style=for-the-badge&labelColor=150e22)](#how-your-book-is-kept)
[![Price](https://img.shields.io/badge/price-free-f2b417?style=for-the-badge&labelColor=150e22)](LICENSE)

**[Download](#download)** &nbsp;·&nbsp; **[What it does](#what-it-does)** &nbsp;·&nbsp; **[Roadmap](ROADMAP.md)** &nbsp;·&nbsp; **[Step zero results](docs/design/step-zero-results.md)** &nbsp;·&nbsp; **[Project page](https://recontowers.com/projects/)**

</div>

<br>

Designed print interiors and cover wraps, on your own computer. Bring in a finished book and lay it out for print, then check
it against your print site's rules before you upload: **KDP, Lulu, IngramSpark or Barnes & Noble Press**. Press sets the
interior and the cover, saves only what passes, lists what it could not check for a site, and makes an EPUB for ebook stores,
Google Play Books among them. For Windows, Mac and Linux, with no account, no ads and nothing else to install.
RT Press is part of the **Recon Towers** suite, built by its Dev Department. It was inspired by the owner writing his own
books.

> **No print site's own previewer has seen a file Press made, and no printed copy has been seen**, so check your files there and order a
> proof before you publish. See [what hasn't been checked](#what-hasnt-been-checked).

<table>
<tr>
<td width="50%"><img src="docs/screenshots/build.png" alt="The window after a build: the toolbar, the Book and Interior tabs beside, and above the book's two facing pages a short summary of the checks"><br><b>Build.</b> Bring in your chapters, choose the edition, and see the book as facing pages.</td>
<td width="50%"><img src="docs/screenshots/spread.png" alt="A chapter's first page, with its title and a drop cap, beside a blank left-hand page"><br><b>A chapter opens on the right.</b> A title, a drop cap, and a blank page where the book needs one.</td>
</tr>
<tr>
<td><img src="docs/screenshots/spread-text.png" alt="Two facing pages of text, both ending on the same line, each with the wider margin at the spine"><br><b>Two pages, one book.</b> The margins mirror, the wider one at the spine, and full pages end on the same line.</td>
<td><img src="docs/screenshots/checks.png" alt="The whole list of checks after a build, all passed, each with what it found, such as the page size, the fonts and the margins"><br><b>Every check, and what it found.</b> Open the list to see what was read in the finished file.</td>
</tr>
<tr>
<td><img src="docs/screenshots/frame-lines.png" alt="Two facing pages of text, each inside a frame of two ruled lines that stands further from the spine than from the other edges"><br><b>Page frames.</b> One line, two lines or corners, mirrored on facing pages and kept clear of the spine.</td>
<td><img src="docs/screenshots/frame-opener.png" alt="A chapter's first page inside a drawn frame with curls in its corners, with an ornament under the title, beside a blank page that carries the same frame"><br><b>Your own drawing.</b> A frame and an ornament from your SVG, in black, on blank pages too if you like.</td>
</tr>
<tr>
<td><img src="docs/screenshots/frame-settings.png" alt="The Page frame group on the Interior tab: the frame, the frame on Part pages, line thickness, distances from the spine and the other edges, and a box for blank pages"><br><b>Set to your measure.</b> Choose the line, how far it stands in, and what Part pages carry.</td>
<td><img src="docs/screenshots/customize.png" alt="The Customize theme box: accent, panel and background colours, a text font, a heading font, and saving or loading your own themes"><br><b>Your own theme.</b> Choose the window's colours and fonts, and save them by name.</td>
</tr>
<tr>
<td><img src="docs/screenshots/checks-fail.png" alt="The result for a book that is too short: the page count is marked as failed, and the whole list of checks is one click away"><br><b>Checked, not hoped.</b> Every check reads the finished file. A book that breaks a rule can't be saved.</td>
<td><img src="docs/screenshots/page-turns.png" alt="The page turn report: sentences left split on purpose and sentences moved to the next page, each with its page and a button"><br><b>Every move on record.</b> What was moved, what couldn't be, and a list of the turns you keep for suspense.</td>
</tr>
<tr>
<td><img src="docs/screenshots/settings.png" alt="The Interior tab: edition, trim size, paper and ink, bleed and the book theme, with groups that open for fonts and text, chapter openers, house rules, and pages, page turns and margins"><br><b>Only what KDP offers.</b> Pick a trim, and only the papers that come in it are listed.</td>
<td><img src="docs/screenshots/pages.png" alt="The pages and their order: a title page and chapters, each with buttons to edit, move and remove it, and a list of kinds of page to add"><br><b>Your pages, your order.</b> Add a dedication, a part or an also-by page, and put it where you want it.</td>
</tr>
<tr>
<td><img src="docs/screenshots/preferences.png" alt="Preferences in two columns: language and appearance on one side, updates and the tutorial on the other"><br><b>Your language and your look.</b> Preferences also says when Press asks about new versions, and lets you turn that off.</td>
<td><img src="docs/screenshots/help.png" alt="The Help Center, with the tutorial, quick links, common questions and a list of guides"><br><b>Help.</b> Short guides you can search, from the Help menu or <code>F1</code>.</td>
</tr>
<tr>
<td><img src="docs/screenshots/go-to.png" alt="The command box, listing every command with its menu and shortcut"><br><b>Go to anything.</b> <code>Ctrl+K</code> jumps to a chapter. Start with <code>&gt;</code> to run any command by name.</td>
<td><img src="docs/screenshots/tutorial.png" alt="The tutorial's first step, pointing at the chapters of a practice book"><br><b>A tour on a practice book.</b> Offered the first time, and never touching your own book.</td>
</tr>
<tr>
<td><img src="docs/screenshots/cover.png" alt="The Cover tab: the words for the back, the ISBN, a picture across the whole wrap, and beside them the cover's checks, all passed, above the cover"><br><b>The cover wrap.</b> The spine from the book's page count, the art, the type and the barcode, checked before you save.</td>
<td><img src="docs/screenshots/cover-wrap.png" alt="The whole wrap: the back with its words and a barcode on white, the spine with the title and author, and the front with the title, over one made-up dusk picture"><br><b>Back, spine and front.</b> The one PDF KDP takes, with the bleed, in a made-up picture.</td>
</tr>
<tr>
<td><img src="docs/screenshots/art-page.png" alt="Two facing pages: on the left a picture of a dusk sky over a dark hill, running to the edge of the page, and on the right a chapter's first page"><br><b>A picture page.</b> A map, a plate or a sketch, to the edge with bleed or whole inside the margins, on the page you choose.</td>
<td></td>
</tr>
</table>

*The pictures are of RT Press 1.1.0, run on Linux from its release tag, with made-up books. The drawn frame and ornament are made-up artwork from the tests. The two cover pictures and the picture page are from the source, ahead of the releases that will hold them, with a made-up picture.*

## Download

| Windows | macOS | Linux |
|---|---|---|
| [`.exe` installer, or `Portable.exe` to run without installing](https://github.com/neogentrics/rt-press/releases/latest) | [`.dmg` for Apple silicon or Intel](https://github.com/neogentrics/rt-press/releases/latest) | [`AppImage`, `.deb` or `.rpm` (Fedora)](https://github.com/neogentrics/rt-press/releases/latest) |

Every build is made and tested on all three systems by
[the Release workflow](https://github.com/neogentrics/rt-press/actions/workflows/release.yml), which opens each built app,
imports a book, sets it, checks it and saves it before anything is published. Windows needs 10 version 22H2 or later, 64-bit.
Nothing else has to be installed by hand.

The builds aren't code-signed yet, so Windows may show a SmartScreen warning the first time (choose *More info*, then *Run
anyway*), and macOS will ask you to open the app from *System Settings → Privacy & Security*.

### If you have a test build

- **1.0.0-beta.2 on Windows or the Linux AppImage:** *Help → Check for Updates…* should find 1.3.0 and offer *Restart to
  update*. The Linux AppImage has done this in one trial. Windows hasn't been tried, so if it doesn't work, install 1.3.0 by
  hand.
- **On a Mac or with the `.deb`:** install it by hand. Press never installs an update itself there.
- **1.0.0-beta.1 or 0.1.0-alpha.0:** install 1.3.0 by hand. Beta.1 can't find updates on Windows or the Linux AppImage.

### What hasn't been checked

1.0.0-beta.2 was tried on the owner's Windows computer with a full-length book: it was imported and built, all 21 checks
passed, the saved PDF had its fonts and no metadata, the hardcover edition was tried, *Check for Updates* said it was up to
date, and Preferences showed in two columns. What that and the tests don't cover:

- **KDP's own previewer has seen no file** Press made.
- **No printed copy** of a book Press set has been seen, so no framed page has been seen in print.
- **The paperback cover wrap:** KDP's previewer hasn't seen a cover Press made; Press sets the cover in RGB and doesn't convert pictures to CMYK; and the Cover tab hasn't been looked at by hand on Windows or a Mac.
- **Updating from a real release has been tried once, on Linux:** the beta.2 AppImage installed 1.0.0 as it quit, and kept a
  made-up book. Nothing has been updated on Windows, and *Restart to update* hasn't been pressed.
- **Real Windows hasn't been checked at small window sizes or on more than one monitor**, nor across its display scaling.
- **No 1.1.0 installer has been run by hand**, and no Mac or Linux installer ever has. Installing on a clean computer, or
  over an older build with a project to keep, hasn't been checked. The tests run the app as packaged for each system (on a
  Mac, the Apple silicon one).
- **Pages weren't compared on an Intel Mac.**
- **No native speaker has read** the Spanish, French or German.
- **Nobody has reported judging a real book's pages** by eye, and few real books have been tried.

The [changelog](CHANGELOG.md#not-verified-in-100) has the rest of the list, and the known limits: even page bottoms aren't met
on every page, and RT Story Tracker doesn't write `.rtbook` files yet. The [roadmap](ROADMAP.md#where-it-stands) goes through
1.0's rows one by one.

To build it yourself, on Linux:

```bash
npm install
npm run fetch:typst
npm run dist:linux
```

## What it does

| | |
|---|---|
| **Save an ebook** | An EPUB 3 file for Kindle, from the same book: File, Save Ebook (EPUB) |
| **Bring in your book** | A folder of Word (.docx) chapters, or the whole book in one Word, Markdown or EPUB file, or an .rtbook from RT Story Tracker (which doesn't send them yet). Curly quotes are set for the book's language, quotation marks that don't pair are listed so you can check them, and chapters that are only a heading can be left out. Bring a newer copy in and your design and your own pages stay, and Press says which pages changed |
| **Every KDP trim** | All 16 paperback sizes, custom paperback sizes and the 5 hardcover sizes, with only the papers KDP offers for each. KDP publishes no page limits for a custom size, so those are Press's own, and it says so |
| **Your fonts, or ten that come with it** | Body, title and subtitle fonts from those that ship with Press or those on your computer that allow being put in a PDF. Open stand-ins for Book Antiqua, Felix Titling and Segoe UI Symbol. A missing character stops the build: nothing is borrowed from another font |
| **Book themes** | Five designs for the printed pages, from Garamond with a drop cap to sans titles with the chapter in the running head. Change anything and save it as your own. A change shows in the pages at once |
| **Set like a book** | Mirrored margins with the inside one taken from the page count, or your own; chapter labels, subtitles, drop caps, scene breaks, running heads and page numbers; the book's language for hyphenation and quotation marks; and house rules you can switch: titles on right-hand pages, a blank even last page, no line starting with a dash |
| **Front and back matter** | Title page, copyright, dedication, acknowledgements, contents, prologue, parts, epilogue, appendices, a preview, also by, stay connected and more, added where they usually stand, edited as plain text, and moved where you like |
| **No sentence split across a page turn** | Where a page ends in the middle of a sentence, the sentence starts on the next page instead, in rounds, and the book is set again each time. By default no page is added: a sentence is only moved where its chapter has room. Or let pages be added, as far as a pinned count allows, or leave the pages as set. What's left behind on a line ends short, like the end of a paragraph, unless it's nearly full already. The repair never changes your words |
| **A report, and your keep list** | What was moved, what couldn't be and why, each with its page. Put a sentence on your list to leave it split for suspense |
| **Even page bottoms** | Pages whose text carries on are brought to the same last line by sharing a little space between lines and paragraphs, without moving a word to another page. Pages that can't be done gently are left, and counted |
| **Bleed done each site's way** | 0.125 in on the top, bottom and outside edges, or all four for Lulu, with the page boxes written |
| **Pin the page count** | Keep a published page count, so an existing cover still fits |
| **Check before you save** | KDP's interior rules, checked on the finished file: pages, margins, bleed, fonts, transparency and layers, pictures, lines, page numbers, crop marks, hidden things, placeholder text and more. Each finding is shown on its page, and a broken rule stops the file being saved. KDP's own previewer still has the last word |
| **See it first** | The whole book as facing pages, in about a second |
| **Fast** | A 128-page book is set, finished and checked in about a second. Repairing its page turns takes from about ten seconds to two minutes, by the choice made |
| **Your choices are kept** | The book, its details and your settings are saved, and are there when you open the app again |
| **Menus, and every command by name** | File, Edit, View and Help, kept short, with an icon toolbar. `Ctrl+K` jumps to a chapter, and `>` there runs any command |
| **Help and a tutorial** | A Help Center of searchable guides, and a hands-on tour on a practice book that can be put aside, picked up again, or refused |
| **Your language** | The app's own words in English, Spanish, French or German, following your system or as you choose in Preferences. The guides are in English. The other three haven't been checked by a native speaker yet |
| **Looks for updates** | On a Mac, the `.deb` and the `.rpm` it tells you where to get a new version. On Windows and the Linux AppImage it downloads one and offers *Restart to update*, which [has been tried against a real release only on Linux](#what-hasnt-been-checked). You can turn the check off |
| **The suite's themes** | Ten themes from the theme button, or *Auto* to follow your system, each with a *Solid*, *Metallic* or *Glass* look, and colour-safe colours. The page preview stays plain white paper |
| **For everyone** | Every button is named, the text meets WCAG AA contrast in every theme with every look, and everything can be reached from the keyboard, all checked by the tests |
| **Connect Claude** | Off until you turn it on. Claude Desktop or Claude Code can then work in RT Press for you, with no control of your computer: read the book, suggest or make changes, set it up, build it, save it and send it. It never deletes anything, and [the guide](help/08-claude.md) lists what it cannot do |
| **Private by default** | Your book is kept in an encrypted project on your own computer |
| **Works offline** | No account, no server, and your writing never leaves your computer unless you connect Claude and let it read your book. The one thing it asks the internet is whether there's a newer version, and you can turn that off |

**Next:** 1.2, art on the page. See the [roadmap](ROADMAP.md).

## What it won't do

- Edit a book that lives in RT Story Tracker. Its words stay there: you fix a typo there and bring the book in again. (A button that jumps to the chapter comes in 1.7.)
- Paint or draw. Cover art and sketches are made elsewhere and placed here.
- Upload to a store. It writes the files and checks them, and you upload them yourself.
- Need AI. Everything works without it, and Connect Claude is off until you turn it on.

## How your book is kept

Your book and your settings are kept in an encrypted project in the app's own folder, with its own random key. With no
password set, any copy of this app can open it, so that's privacy from a casual look, not secrecy. Your original Word files
are only read, never changed. The PDF is written only when you choose Save, and only if every check passed.

## What it runs on

The same base as RT Story Tracker: Electron, with an encrypted SQLite database inside the app, on Windows 10 or later,
macOS 13 or later and Linux. The pages are set by [Typst](https://github.com/typst/typst) (Apache-2.0), an open typesetter
that ships inside the app, so there's nothing else to install. The fonts ship inside it too, under the SIL Open Font License
and, for TeX Gyre Pagella, the GUST Font License; see the [notices](THIRD_PARTY_NOTICES.md). See [typesetting](docs/design/typesetting.md).

## Running it from the source

You need Node.js 22 or newer.

```bash
npm install
```

```bash
npm run fetch:typst:current
```

```bash
npm start
```

```bash
npm test
```

```bash
npm run test:e2e
```

`npm run fetch:typst:current` downloads the Typst program for this computer and checks it against the hash pinned in
`vendor/typst.lock.json`. The fonts are gathered from `node_modules` and `fonts/` the first time they're needed, or with
`npm run fonts`.

The icons are made from [docs/brand/icon.svg](docs/brand/icon.svg) by `npm run icons`, the screenshots on this page by
`npm run screenshots` (with made-up books; under `xvfb-run -a` on a machine with no screen, and from a packaged build when `RTPRESS_SHOTS_EXECUTABLE` names one), and the banner by
`npm run banner`. The suite's window themes are taken in with `npm run theme:sync -- --tag <version>`, which needs access to
the repo they live in. What it copies is committed in `src/theme` with a `theme.lock`, so building never needs that access.

## How the code is laid out

- `src/main`: everything that runs outside the window, including the menus, app settings, updates and the suite's installed list.
- `src/main/press`: the book, the settings and the build, from chapters to a checked file. It holds nothing of Electron's, so it can be tried on its own.
- `src/main/typeset`: the Typst source for a book and a theme, and the fonts: the ones that ship, the computer's, and the check that none lacks a character.
- `fonts`: the font files kept in this repository, with their licences.
- `src/main/pdf`: reading and writing PDFs, and the finishing step that makes Typst's file ready for a printer.
- `src/main/checks`: the checks, which read the finished PDF.
- `src/main/steer`: finding the pages that split a sentence or a word, evening the page bottoms, and the steers that do it. The build uses it.
- `src/main/import`: books in, from Word, Markdown, EPUB and `.rtbook` files.
- `src/main/storage`: the only code that touches the encrypted project.
- `src/main/theme`: reads the suite's window themes and refuses a copy that doesn't match its `theme.lock`.
- `src/theme`: the suite's shared themes and looks, copied in at a tag. Not edited here.
- `src/renderer`: the window and the frame round it, bundled into `dist/renderer` by `npm run build:renderer`.
- `src/locales`: the translations, made from the tables in `src/locales/source` by `npm run locales`.
- `help`: the Help Center's guides, in Markdown.
- `src/shared`: what both sides need, such as the book, the page theme, the book themes and KDP's numbers (`print-rules.js`).
- `scripts/page-fingerprint.cjs` and `compare-pages.cjs`: CI's check that the same books make the same pages on every system.

The plan behind it all is in the [roadmap](ROADMAP.md) and the [decisions](docs/decisions.md), with designs for
[typesetting](docs/design/typesetting.md), the [print rules](docs/design/print-rules.md), the [.rtbook file](docs/design/rtbook.md), the [other platforms print rules](docs/design/print-rules-other-platforms.md) and
[working with the suite](docs/design/working-with-the-suite.md), and what step zero found in the
[results](docs/design/step-zero-results.md).

## Licence

Proprietary. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
