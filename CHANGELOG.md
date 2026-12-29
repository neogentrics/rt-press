# Changelog

All notable changes to RT Press are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/). The test builds before 1.0.0 were
an alpha (`0.1.0-alpha.0`) and two betas (`1.0.0-beta.1` and `1.0.0-beta.2`).


## [Unreleased]

## [2.21.0] - not released

### In short
- **Make picture books in Press:** a new command, and pages with a picture, words or both, laid out as you choose.
- **Words around a picture.**

### Added
- **Start a New Picture Book**, and **Picture book page** under Pages and their order: layout, picture, words and where they stand.
- A picture book's page can have its words around the picture: the picture at the top on one side, the words beside it and then under it.
- Claude (Connect Claude) can add a picture book's page and change its words. It can't start a picture book, choose a picture or choose a layout.

## [2.20.0] - 2026-12-26

### In short
- **Picture books and short children's books from RT Story Tracker:** pages with pictures, words under, over or on them, spreads, and short books without chapter headings.

### Changed
- The suite's themes are now colour families, each with a light and a dark theme, and Light, Dark or Auto is its own choice. A theme that was folded into another moves to it, and Press says so once. About and Help share the suite's window size.

### Added
- Press opens `.rtbook` format 2: a picture book, page by page, and a short book. Older versions refuse these files and say to update.
- Six page layouts: picture only, words only, words under the picture, words above it, words on it, and one picture across two pages.
- The ebook and the other exports take each page's picture and words.
- Body text can be up to 48 points.

### Not yet
- Words around a picture, and making picture pages inside Press.
- No print site's previewer has seen these pages.

## [2.19.1] - 2026-12-26

### In short
- **Full-page pictures made at the printer's size no longer fail the 300 dpi check** (KDP, IngramSpark and B&N Press, with bleed).

### Fixed
- A picture that fills a page was enlarged to cover the bleed on the spine side, which is then cut off. A picture of exactly the right size read 295 dpi and was refused, and a little more of it was lost on the spine side than on the outside.

## [2.19.0] - 2026-12-25

### In short
- **B&N Press covers without typing a spine width:** a front file and a back file, for paperback and hardcover.

### Added
- For B&N Press, the cover goes as two files, front and back, at the page sizes in its Print Formatting Guide; its site makes the spine. This gives B&N Press its hardcover cover. Saving the cover writes both.
- A paperback still becomes one wrap when you type the spine width from B&N's template.

### Not yet
- No file made by Press has been uploaded to any print site.

## [2.18.0] - 2026-12-24

### In short
- **IngramSpark hardcover covers.** Press now makes the case laminate cover, spine width and all.
- **B&N Press's margins, sizes and papers** are now known and checked.

### Added
- A hardcover cover for IngramSpark, to the figures in its File Creation Guide. Compare it with their template before you order: no file made by Press has been uploaded there.

### Changed
- For B&N Press: every margin must be at least 0.5 in, and an inside margin under its standard 0.75 in is pointed out. Cream paper and premium colour are offered only in the sizes it prints them in, groundwood is no longer offered, and only its hardcover sizes are listed under hardcover. A book already set otherwise needs another choice.

### Not yet
- A hardcover cover for B&N Press, and its spine width: it publishes none.

## [2.17.1] - 2026-12-24

### In short
- **No more pages with only a line or two in the middle of a chapter.** Mending page turns could leave one.

### Fixed
- When page turns were mended, a sentence moved early could be carried to the top of the next page by the moves before it, and the new page it asked for then left one with only one to three lines. Press now takes such a move back and looks at that page turn again (issue 74). Build the interior again to mend a book already built.

## [2.17.0] - 2026-12-24

### In short
- **IngramSpark's spine width is worked out for you.** No more typing it from a template for a paperback.
- **IngramSpark now offers only the papers and hardcover sizes it really prints.**
- **Support us on Patreon:** a new button in About.

### Added
- A paperback cover for IngramSpark takes its spine width from the page count and paper, as IngramSpark's own spine calculator answers (read on 24 December 2026).
- A "Support us on Patreon" button in About. It opens the Recon Towers page in your browser.

### Changed
- For IngramSpark: 7 × 10, 8 × 10 and 8.5 × 11 are no longer offered on cream or groundwood paper, 5.25 × 8 is not offered in premium colour, and only the sizes it makes in hardcover are listed under hardcover. A book already set that way needs another paper or size.
- The "Not checked for IngramSpark" list is shorter: its pages were read again, and its sizes are confirmed.
- A spine width you typed for IngramSpark before is no longer used.

### Not yet
- A hardcover cover for IngramSpark or B&N Press, and B&N Press's margins, bleed and spine width: they are in guides that have not been read.
- No file made by Press has been uploaded to any print site.

## [2.16.0] - 2026-12-24

### In short
- **Connect Claude.** Turn it on in Preferences, then AI and Claude, and Claude Desktop or Claude Code can work in RT Press for you: read your book, suggest or make changes, set it up, build it, save it and send it.
- **A book sent from RT Story Tracker** can be opened by asking Claude, with no click.
- **Claude never deletes anything.**

### Added
- Connect Claude (issue 70), off until turned on. It works through RT Press's own connector on this computer, while RT Press is open; Claude needs no control of the computer. Add it to Claude Desktop or Claude Code from Preferences.
- Four levels, for every book in Preferences and for one book under View, then Claude: Off, Read only, Suggest, and Use RT Press for me (what it starts with).
- A list of what Claude suggested (accept or reject) and what it changed (put it back). A button on the toolbar counts what waits.
- The help page lists what Claude can't do and why: deleting, choosing files or folders from the computer, the window's look, password books, and its own settings.
- A book from a file locked with a password is never shared with Claude.

## [2.15.0] - 2026-12-24

### In short
- **The Theme button now says Theme,** and looks as it does in the other Recon Towers apps.
- **Preferences and Help** are the same grey buttons, with their words on them. In a narrow window they show their pictures only.

### Changed
- The Theme button's pop-up is the suite's own: it stays inside the window as the window is resized. Colour-safe colours and Customize colours are at its foot.

## [2.14.0] - 2026-12-24

### In short
- **Preferences is now the same window as in the other Recon Towers apps**: General and Appearance first, then Press's own sections.
- **Two sections have new names.** Files is now Backups, and Recon Towers apps is now Linked Apps.

### Changed
- The list in Preferences is gone through with Tab and Enter. The arrow keys no longer move along it.

## [2.13.0] - 2026-12-24

### In short
- **Faint words are easier to read** on the bars and side panels, and in menus, in every look but Solid.
- **The Glass look** now has a soft glow of the theme's colour behind the window.

### Changed
- The themes and looks are the suite's version 0.10.0.

## [2.12.0] - 2026-12-24

### In short
- **Send a book back to RT Story Tracker** with your corrections and a note (needs a Story Tracker that can take it).
- **Send a finished book to RT Author Desk** (needs an Author Desk that can take it).

### Added
- File, Send to RT Author Desk, once every check passes: the title, format, size and page count, never the words.
- Chapters from RT Story Tracker can be corrected here, and File, Send Back to RT Story Tracker returns them with a note.
  The book shows that it is out until it comes again. Bring a book in again first if it was brought in by an earlier version.

## [2.11.0] - 2026-12-24

### In short
- **Tables and pictures from RT Story Tracker** now print, and go into your ebook and your exports.

### Added
- Tables in a chapter are set as ruled tables, with their heading rows repeated on each page.
- Pictures in a chapter are set where they stand, sharp at 300 pixels to the inch; see-through PNG pictures are laid on white.
- Both are in the EPUB, Word, web page, Markdown, plain text and narration exports.

## [2.10.0] - 2026-12-24

### In short
- **An audiobook cover**: a square picture with your title and author, from File, Export.
- **The narration script is now a file for each chapter**, with a list of word counts.

### Added
- File, Export, Audiobook Cover: 3000 pixels square, as JPEG or PNG, lettered like the printed cover, with its front picture cut to fit.

### Changed
- The narration script is a folder: opening credits, a file a chapter, closing credits and a chapter list with word counts.

## [2.9.0] - 2026-12-24

### In short
- **Your book as a Word manuscript, Markdown, web page or plain text**, from File, Export.
- **A narration script** for whoever reads the audiobook.
- **The words on the back cover** can stand at the top, in the middle or at the bottom.

### Added
- File, Export: a double-spaced Word manuscript, Markdown, one self-contained web page, plain text, and a narration script with opening and closing credits.
- Cover: the words on the back can stand at the top, in the middle or at the bottom.

## [2.8.0] - 2026-12-24

### In short
- **Left, centre, right and justify** in the page editor, with Bold and Italic buttons.

### Added
- Buttons over a page's words to set paragraphs left, centred, right or justified. It shows in the built pages and the ebook.

### Fixed
- Words set to the right in a Story Tracker book stay on the right, and a centred heading stays centred.
- Alignment in a Markdown file comes in with it.

## [2.7.0] - 2026-12-24

### In short
- **Pick a contents page style from a picture.**
- **An ornament under the title** on the title page.

### Added
- Small pictures of the five contents page styles, under the list.
- An ornament of your own under the title on the title page and half title.

## [2.6.0] - 2026-12-24

### In short
- **Your photo and a few words about you** on the back cover.
- **A series or title logo** on the back or the front.
- **The spine** can have its own font and colours.

### Added
- About the author: a photo and a short biography on the back.
- A logo, on the back beside the barcode or at the foot of the front, at the width you choose.
- A spine font, a colour for the spine lettering and one for the book number.
- With no ISBN, a white space for the barcode can be shown.

## [2.5.0] - 2026-12-23

### In short
- **What’s new.** After an update, Press shows you what changed. It’s also under Help.

### Added
- A What’s new window, the same one as in every Recon Towers app. Help, What’s New opens it at any time, in place of
  Recent Changes.

## [2.4.0] - 2026-12-23

### In short
- **Contents page styles.** Choose how the contents page looks.
- **Front pages your way.** Their own font, size and place on the page.

### Changes

- **Contents page styles** (Interior tab, Contents and front pages): dots, no dots, centred, chapter number over its
  title, or with an ornament between entries, with the text's size and spacing.
- **Title page and other front and back pages**: a font, size, starting height and ornament of their own, apart from the
  book theme.

## [2.3.0] - 2026-12-23

### In short
- **Paperback and hardcover together.** One button checks and saves both.

### Changes

- **Paperback and hardcover together** (Interior tab): tick the editions, give each its size and ISBN, and one button builds,
  checks and saves every interior and cover into one folder, with the edition in each file name.

## [2.2.0] - 2026-12-23

- **Cover lettering of your own**: a font and colour for the title and for the author, an outline and a shadow.
- **The back cover** can have a headline, centred words and a website line.

## [2.1.0] - 2026-12-23

- **The looks can be seen**: Matte, Metallic, Neon, Retro CRT, Carbon and Holographic show their textures on every colour, and High Contrast buttons have an outline (the suite's theme 0.7.2).
- **Signing out of Linux loses nothing**: what is half typed is copied into the book's encrypted project as you type, and saved the next time RT Press starts.
- **Import Chapters** also takes one manuscript file: it asks which you have.
- **The cover's title and author can be moved**: the title to the top, middle or bottom, the author to the top or bottom.
- **Series and book number** can be put on the front, and the book number on the spine, from what the Book tab holds.
- **Closing never loses work.** Closing a book, the window or the app, and Restart to update, save the page you are
  editing and what is in the boxes, without asking. There is no longer a "Close without saving" or "Quit without saving".
  A theme name you have typed but not saved still asks first.
- **Front cover art** can fill the front or show whole, and can be moved left, right, up or down, so you choose what is cut.
- **The cover preview fits the window**, with zoom in and out, and can show where the sheet is trimmed and folded.

## [2.0.1] - 2026-12-23

- A greyed **Save the cover** now says why, beside the button.
- The cover screen no longer shows an empty white card before a cover has been made.
- The art sharpness check now measures the side that had to be enlarged more. A picture that is cropped to fit could pass
  at under 300 pixels per inch; it no longer does.

## [2.0.0] - 2026-12-23

- **More than KDP.** Choose a print site on the Interior tab: KDP, Lulu, IngramSpark or B&N Press. Sizes, page limits, margins,
  bleed, checks and the cover follow it. What could not be confirmed for a site is listed as not checked.
- **Lulu** takes bleed on all four edges, with its own spine formula and hardcover spine table.
- **IngramSpark and B&N Press** ask for the spine width from their cover template. Press makes a hardcover cover for KDP and
  Lulu only.
- **Escape and Cancel ask before throwing away a page you have typed in:** Keep editing, or Throw away.
- **A cover can leave the title, subtitle or author off the front**, for art that already has the lettering (#38).
- **One Word file holding a whole manuscript** is split into its chapters by Import Chapters, where headings are typed as
  plain lines such as Chapter 1; Episode lines group them (#51).
- **Classic's title page passes the line check:** its rule is 0.75 pt (#41).
- **The contents page no longer lists itself** (#43).
- **The tutorial** shows the controls it is talking about, and Next builds the book if you have not (#48).
- **High Contrast** outlines the icon buttons at the top (#50).
- **What you type in a page stays:** list lines no longer run together, and a typed indent is kept.
- **Ctrl+B and Ctrl+I** (Cmd on a Mac) make words bold or italic in the page editor.
- **Google Play Books** takes the EPUB; Press says when it has no cover inside, which Google requires.
- **A Fedora package.** RT Press now comes as an `.rpm` beside the `.deb` and the AppImage. Like the `.deb`, it tells you when there
  is a new version; you install it yourself.
- **The AppImage needs nothing installed by hand.** It no longer asks for `libfuse2`, which Fedora and newer Ubuntu don't have.
- **No password box at start.** With App Link off, Press no longer asks the system's keyring for anything. On a computer whose
  keyring was locked, that could leave the window black.
- **Windows: unsupported computers are told so.** The installer and the portable copy need Windows 10 version 22H2 or later, 64-bit,
  not a server edition. A copy already installed keeps working, and isn't offered updates.
- The updater's one outside package with a known weakness was updated, and the build tools too.

## [1.9.2] - 2026-12-22

- **A typeface for the window.** The theme button now offers six typefaces that come with Press: Atkinson Hyperlegible Next, Lexend,
  OpenDyslexic, Inter, Literata and JetBrains Mono. They set the app around your book, never the printed pages.
- **Add a font of your own** for the window (woff2, woff, ttf or otf, up to 5 MB, 40 at most), and take it away again. You are
  responsible for the licence of any font you add.
- **The suite's shared theme picker** takes the place of Press's own, with a line on what each look does (recon-theme v0.7.0).

## [1.9.1] - 2026-12-22

- **The look reaches the whole window.** Crystal, Metallic, Glass and the other looks stopped at the toolbar: the start screen and the
  cards below it stayed flat. Each look’s background now runs behind the window, the start screen and the pages of the window (the
  printed pages and the preview stay flat), in every colour theme. Takes in recon-theme v0.7.0 (the backdrop and the new look list).
- **Clear recent.** On the start screen and in File, Open Recent, and a button on each book to take just that one off the list. It
  empties the list only: no book, layout or backup is deleted, and Preferences, Files still lists every book.
- **Nothing typed is lost when Press closes.** *Save and quit* joins the question about a page you are editing. Text in a box you have
  not left yet is kept when you close the window, choose Quit, close the book, open or start another book, or clear the list.
- **Restart to update can be cancelled.** If you answer *Keep editing*, a later ordinary quit no longer starts the installer, and
  Restart to update works again. The book is no longer put away before the windows have been asked whether to close.
- **The update library can’t freeze or stop the start.** Its messages can’t reach a closed console, and if it can’t be loaded the app
  starts and tells of a new version with the download page.
- RT Story Tracker’s *Send to RT Press* is now said to come with RT Story Tracker 4.0 (Export for RT Press works since 3.16.1).

## [1.9.0] - 2026-12-22

- **Series, book number, edition and editor on the title page.** New boxes on the Book tab. An empty one leaves no gap. With any of them
  filled in, the author’s name stands at the foot of the page, under a rule.
- **Two title pages, if you want them.** Interior has a switch for a half title before the full one: title, subtitle and series, with no
  author’s name, and the edition if you like.
- **Choose what stands before the author’s name**: *By*, *Written by:* or nothing. A new book starts with *By*; a book you already have
  keeps the title page it had.
- An RT Story Tracker file’s edition fills the Edition box, and so will its series name and number once Story Tracker sends them.

## [1.8.0] - 2026-12-17

- **Your back matter, in every new book.** Write your *Also By* or *Stay Connected* once, then choose *Use in new books* on it in
  File, Pages and Their Order. Each new book you bring in gets those pages at the back, unless it has its own. Preferences, New books
  lists them and takes them off again. A book you already have isn't touched.

## [1.7.1] - 2026-12-16

- **The Author box is the only source of the author’s name.** A name in a file’s properties, in Markdown front matter or in an RT Story
  Tracker file is never put in it. An empty box takes the name in Preferences. A name an older version took from a file comes off when
  that book is brought in again, unless you typed it here.
- **A Prologue or Epilogue keeps its page** when Word has the word in a label style above the page’s own title.
- **A Part’s page keeps its words.** A caption or an epigraph under the Part’s heading is printed on its page.
- **Epigraphs are set as epigraphs.** Paragraphs in Word’s Epigraph style are centred in italic, and the large first letter goes to the text
  after them.
- **The Book tab lists the book’s shape**: Parts with their chapters under them, and the Prologue and Epilogue.
- A new book whose file had a contents list of its own gets the contents page switched on.
- *Import from RT Story Tracker* says how to do it today: *Export for RT Press*, in Story Tracker 3.16.1 and newer.

## [1.7.0] - 2026-12-16

- **The cover for a hardcover.** Set the Edition to Hardcover and the Cover tab makes KDP's case wrap: the wider spine, the part
  that folds over the boards, and the hinges that type and the barcode keep off. The artist's template is made for it too. For books
  of 75 to 550 pages, which is what KDP binds.
- **Fixed: after a change of paper, the Cover tab said the book was "now 300 pages, not 300".** It says what changed: the spine.

## [1.6.0] - 2026-12-16

- **A new PDF doesn't write over the last one.** When a file of that name is already there, the Save window offers the next
  name: "v2", then "v3". The same for the cover, the artist's template and the ebook. Preferences, Export turns it off.
- **Letters, logs and signs can be upright.** They are set in italic as before; untick *Letters, logs and signs in italic* and
  they are set like the text around them, in print and in the ebook.
- **A smallest text size.** Under House rules, say how small the body text may be. A design with smaller type is taken at your size.
- **A closing line**, such as "To Be Continued...", centred under the last paragraph of the last chapter.
- **A book with a frame says what KDP's previewer may say about it**, in the checks after a build.
- **An open book that hasn't been built shows a Build button** where its pages will be, instead of an empty space.
- **Fixed: a page count pinned too low showed a typesetter error.** It now says the book doesn't fit, and the lowest count that does.
- **Fixed: updating on Windows while Press is open.** Setup says Press is open and offers to close it, and *Restart to update* quits
  before the installer starts.

## [1.5.0] - 2026-12-16

- **Preferences has all its settings**, in a larger window:
  - *New books*: your author name, book size, paper, bleed, design, text size (13 or 14 pt if you like), inside margin, and
    whether chapters start on a right-hand page.
  - *Import*: leave out chapters with no words, or the front and back matter in the file.
  - *Export*: the folder Save windows open in, how files are named, and whether the ebook gets the front cover.
  - *Proofing*: spell check, and the language of a book whose file doesn't say.
  - *Files*: your books, and backup copies of them. A copy is saved when you close a book you changed, or when you ask. A copy
    opens as a book of its own.
  - *Updates* can offer test versions too. *Privacy* says when RT Press uses the internet. *About* has the version.
- **Find and Replace** through the whole book (Edit menu, Ctrl+F). Replace all saves a backup copy first.
- **Save a Backup Copy**, in the File menu.
- **The page preview** can be made larger or smaller, and can show one page at a time (View, Page Preview).

## [1.4.0] - 2026-12-16

- **A start screen.** RT Press opens on it, and comes back to it when you close a book: open a book, start a new one, import
  chapters, import from RT Story Tracker, or pick one of your recent books.
- **Close book**, in the File menu, on the toolbar and as Ctrl+W (Cmd+W on a Mac). If a page you are editing has changes that
  aren't saved, it asks: save, close without saving, or keep editing.
- **Each book keeps its own pages, cover and choices.** Close one, open another, and come back to the first from Open Recent
  as you left it.
- **Import from RT Story Tracker** on the toolbar, the start screen and the File menu. It opens Story Tracker and says what to
  click there (Send to RT Press comes with Story Tracker 4.0), or opens a book file Story Tracker exported.
- **The menus are regrouped**, with Start a New Book, Open Recent and an Export submenu in File, and Keyboard Shortcuts, Recent
  Changes and Report a Problem in Help. The import buttons on the toolbar have words on them where the window is wide enough.

## [1.3.0] - 2026-12-16

Fixes from trying 1.2.0 with a full manuscript:

- **Acts, chapters and labels.** A Word file with Acts in Heading 1 and chapters in Heading 2 comes in with the Acts as Parts and
  each chapter starting a new page. A "Chapter One" label in a style of its own is not printed as text. Where it isn't clear
  which headings are the chapters, RT Press asks.
- **Front and back matter come in as pages of their own**: copyright, dedication, acknowledgements, notes, prologue, epilogue,
  appendices. A typed contents list is left out. A new check says when several of them look run together on one page, and the
  page editor shows a subheading as `## ` instead of a code.
- **A name from the file's properties is never filled in or printed.** The Book tab shows it with a *Use this name* button.
  A book that was opened in 1.2.0 keeps the author it already has, so look at the Author field once.
- **Opening another book always asks first**, before anything set or added for the open one goes. Quitting with unsaved text in
  the page editor asks too.
- **End on a blank page, with an even page count** is right when the last page is a picture page.

New:

- **Save the book as an ebook** (File, Save Ebook (EPUB)): an EPUB 3 file for KDP's Kindle upload, with a linked contents list,
  the picture pages, and the front cover if the project has one. Press doesn't run EPUBCheck on it yet, so look at it in KDP's
  previewer before you publish.
- **RT Press opens a book file locked with a password**, as RT Story Tracker's *Export for RT Press* writes it. The book is
  unlocked in memory only, and the file is left where it is.
- **The Story Tracker bundle**: a book file can say its page order, whether parts get title pages, which chapters are a prologue
  or an epilogue, and the size, paper and design to start from. See `docs/design/story-bundle.md`. Story Tracker doesn't write
  these choices yet.
- **The third-party notices list the libraries the Linux AppImage carries**, with their licences (libindicator is GPL 3), the
  exact versions of libindicator and libappindicator, and where their source is.

## [1.2.0] - 2026-12-15

- **A portable Windows copy**, `RTPress-1.2.0-Portable.exe`: run it from any folder, nothing is installed. It doesn't update
  itself; it says when a new version is out and opens the download page. A `.sha256` checksum is published beside it.
- **Nine looks**: Neon Glow, Matte, Retro CRT, Holographic and Carbon join Solid, Metallic, Glass and Crystal (recon-theme v0.6.0),
  and buttons stand apart in every theme.
- **App Link**, off until you turn it on in Preferences, and the Apps panel for the other Recon Towers apps.
- **Preferences is a proper window**, with its sections on the left.
- **The paperback cover wrap** (a new Cover tab): back, spine and front as the one PDF KDP takes, with the ISBN barcode, and a
  template for a cover artist.
- **Picture pages**: a map, plate or sketch on a page of its own, to the edge with bleed or whole inside the margins.
- **Send to RT Press**: RT Press opens an `.rtbook` a linked app sends, one it is started with, or one you double-click, and asks
  first. A file locked with a password can't be opened yet.
- Not verified: the portable copy hasn't been run by hand on Windows, and KDP's previewer hasn't seen a cover or a picture page.

### Before these notes were gathered, in detail


### Added
- **Crystal, a fourth look** (*View → Look*, and in Preferences): cut and bright, where Glass is frosted. From the suite's
  shared themes, now at recon-theme v0.5.0.
- **App Link and the Apps panel.** A switch in *Preferences* (off until you turn it on; while it is off nothing listens and no app
  is looked for) lets the other Recon Towers apps on this computer find RT Press and ask to link. An app that asks is shown to you
  by name, and nothing links until you click *Link*. A linked app can see a short line about what RT Press is doing, never your
  book. The key is kept only in your system's safe store, and where there is none no link
  is made. The toolbar's *Recon Towers apps* button, with its dot, opens a panel of every app of the suite: linked, found,
  installed or not installed, with *Open*, *Link* or *Get it*. Finding an app never links it, and nothing is checked in the
  background. See [App Link in Press](docs/design/app-link.md).
- **Send to RT Press, the RT Press side.** RT Story Tracker can open a finished book here: over App Link (`open_document` with the
  path of an `.rtbook` file, which RT Press now lists in what it accepts), by starting RT Press with the file (a second start hands
  it to the RT Press that is open), or by double-clicking an `.rtbook` file. RT Press asks first, by the book's title, and only
  *Open* opens it. It never reads a file on another computer, and refuses a locked file or one that is too big with a plain
  message. The `.rtbook` file is deleted only once the book is saved in RT Press's own encrypted project, and not when you say
  *Not now*. `scripts/play-story-tracker.cjs` plays Story Tracker's side for testing.
- **The paperback cover wrap.** A new **Cover** tab sets the whole cover as the one PDF KDP takes: the back, the spine and the front
  with their bleed, at the spine the book's page count gives for its paper. It takes the words for the back, the ISBN (drawn as a
  barcode on white, clear of the spine and the trim, or the space left for KDP's own), a picture across the whole wrap or one for
  the front and one for the back (PNG or JPEG, with its pixels per inch and how much is cut off checked), the colours and the
  size of each piece of type, and the title and author on the spine for a book of 80 pages or more. The cover is checked (the
  type inside the safe area, spine text only on a long enough book, the barcode clear, the size of the file) and is saved only
  when it passes. When the book's pages change the tab says the spine has moved and the cover is out of date. *Save a template for
  a cover artist* writes the same page with the bleed, trim, spine and safe areas marked, as a PDF or a 300 ppi PNG. A hardcover's
  case wrap is for a later release. KDP's own previewer hasn't seen a cover Press made, and Press does not convert pictures to
  CMYK. See [the cover wrap](docs/design/cover-wrap.md).
- **Picture pages.** *Pages and their order* can add a **Picture page**: a full-page picture (a map, a sketch, a plate, a letter
  scanned whole) from a PNG or a JPEG, set **to the edge of the page, with bleed**, or **whole, inside the margins**. It stands on a
  right-hand page, on a left-hand page (so a sketch can fill the page that would otherwise be blank before a chapter), or on the
  next page. Its name is for you and isn't printed. *Choose another picture…* swaps the picture in place. The picture is kept in
  the encrypted project with the book, and goes when its page does. The checks say when a picture to the edge has no Bleed to run
  into, and the existing check for 300 pixels to the inch reads the finished file. A picture with transparency is refused with a
  plain message, and one more than 40 MB is too big. Pictures for each Part, in-story documents, epigraphs, verse, tables,
  footnotes and pictures inside a chapter are not in yet. See [art on the page](docs/design/art-pages.md).
- **Link all.** When another Recon Towers app's *Link all* starts RT Press while App Link is off, one question asks *Turn on App Link and
  link with …?* (*Turn on and link* or *Not now*). Only your click turns it on, and the same click links that app. Without that, nothing
  is asked and nothing listens.

### Changed
- **The outside, top and bottom margin check leaves a picture run to the edge alone.** On a page whose picture reaches past the trim into the bleed, the margins are measured from the text; a page of only a picture has none to measure. Before, such a page would have failed.
- **A quotation in a Story Tracker book is an ordinary quotation** (indented, in the body font) unless RT Story Tracker marks it
  as an in-story document (`attrs.kind` = `document`); until now every quotation was set as a document.
- **Preferences is a proper window**, as in RT Markdown Reader and RT Story Tracker: General, Appearance, Updates and Recon Towers apps are listed on the left and the one you choose is shown on the right, arrow keys move through the list, and the window is as tall as its tallest section needs and no taller than the screen (a section scrolls when there is no room). A click on the page beside it closes it, as do Escape, the cross and Done. Nothing in it changed except where it is.
- **The theme pop-up is laid out as RT Markdown Reader's:** Auto and the shared ten in one wrapped grid under *Theme*, each other
  group under its heading two to a row, and no scroll box inside the pop-up (before, the list scrolled by itself inside it). A new
  test (`test/e2e/looks.e2e.cjs`) fails if Metallic, Glass or Crystal leaves the toolbar, tab strip, side panel, a button, a text box,
  a choice box, a dialog or the pop-up looking as Solid has it.
- **One update card for every Recon Towers app.** A new version is now shown as a card at the bottom of the window, with *Restart to update* (or *Open the download page* where this copy can't replace itself) and *Later*, in place of the bar above the page. *Later* hides it until the next start or a newer version and leaves a dot on *Help*; it never takes the keyboard, and it waits, saying why, while the interior is being built. From recon-core (`update-notice`, taken in with `core.lock`).
- **Buttons stand apart from what is behind them** in every theme and every look, Solid included: each takes a colour from
  across the wheel from the theme's own, and the main button keeps the accent. From recon-theme v0.5.0 (`buttons.css`, which
  Press now loads after its own styles and after the looks). High Contrast is left alone, as before.

## [1.1.0] - 2026-12-07

**Page frames and ornaments.** Not verified: KDP's previewer has seen no framed file, no framed page has been seen in print,
and no 1.1.0 installer has been run by hand.

### Added
- **Page frames**, on the *Interior* tab under *Page frame*: one line, two lines or corners, with the line's thickness, the
  distance from the spine and from the other edges, and a switch for blank pages. Left-hand and right-hand pages mirror each
  other, the margins widen as far as the words need, and the build says when the frame set the inside margin. See
  [the design](docs/design/frames.md).
- **Frames from your own drawing** (SVG), for the whole book, Part pages or both. Press draws it in black, makes every line
  at least KDP's 0.75 pt, keeps the words inside the space it leaves, mirrors it on left-hand pages unless told not to, and
  refuses what it can't check, such as a picture, saying why.
- **Part pages can have a frame of their own**, or none, whatever the other pages have.
- **Ornaments from your own drawing** (SVG): at scene breaks and under chapter titles in place of the characters, and under
  the title on Part pages. Each is set at the width you choose with its own shape kept, in black, with no line under 0.75 pt.
- **Customize Theme**: your own accent, panel and background colours and fonts for the window, from the theme button,
  *Preferences* or the *View* menu. It works with every look, and a panel colour that couldn't be read under all of them is
  refused. Themes you save, or load from a file, are kept once in the Recon Towers shared folder. No other app reads them
  yet. Your book's pages aren't touched. See [the design](docs/design/customize-theme.md).
- **The margin checks measure a line to its full thickness**, not along its middle. No book made by 1.0 draws a line.

### Changed
- **Newer `tar` and `node-gyp` for the build tools.** `electron-builder` (a build-time tool that never ships in the app) pulled in `tar` 7, which has 19 open security advisories; the project now asks for `tar` 8 and, because `node-gyp` 12 can't use it, `node-gyp` 13, in its `overrides`. Nothing in the app changed. Two advisories for `minimatch` and one for `glob`, also build-time only, stay open: their fixes are new major versions that the build tool's own code can't use yet.
- **Twenty-six window themes**, from the ten: the suite's shared themes v0.4.0 add sixteen. The theme button, *Preferences*
  and *View → Theme* list them under headings, the ten first, and the theme button shows each one's colours. A theme the
  suite adds later will be listed with no change to Press. *Paper (light)* and *Night (dark)*, and Forest and Dusk, are now
  named as the suite's list names them: *Paper*, *Night*, *Forest*, *Dusk*. The theme you chose is kept.

### Fixed
- **View → Theme ticks only the theme you chose.** In 1.0.0, opening the menu also ticked *Follow System* and others.
- **The status line can be read under Glass in Sepia and Blue.** The toolbar's shadow fell on it, and a message such as
  *The settings changed* measured 4.35 to 4.47 to 1, where 4.5 is needed. 1.0.0 and 1.0.1 have the fault.

## [1.0.1] - 2026-12-04

### Fixed
- **A downloaded update stays ready when Press looks again.** In 1.0.0, the *Check for Updates…* button in Preferences
  answers that the version is still downloading, and the check Press makes every six hours does the same behind it, which
  turns the bar above the page back to *downloading* for a moment. (Once an update is ready, the Help menu offers *Restart
  to Update* in place of *Check for Updates…*.)
- **The page turn report no longer shows two quotation marks together.** It put its own marks round each sentence, so one
  that ended a speech showed two closing marks. A sentence with a mark of its own at either end is now shown as it is.

### Security
- **`cross-spawn` 7.1.2, from 7.0.6** (GHSA-ghv9-86vm-4v8m, a way to run commands through a Windows batch file). It is used
  only by the tool that builds the installers, and isn't part of the app.

### Checked since 1.0.0 was released
- **An update from a real release has been installed once, on Linux.** The published beta.2 AppImage, run without FUSE in
  the AppImage's extract-and-run mode, found 1.0.0, downloaded it and installed it as it quit. The new file matched the
  release's checksum. 1.0.0 then opened with the same made-up book, details and changed settings, built the same 24 pages
  with all 21 checks passing, and said it was up to date. *Restart to update* wasn't pressed, and Windows wasn't tried.

## [1.0.0] - 2026-11-30

**The first stable release of RT Press.** It lays out a book's whole interior for KDP, paperback and hardcover, on your own
computer, and saves the PDF only when it passes Press's checks. For Windows, Mac and Linux, with no account and nothing else
to install. The builds aren't code-signed yet. Pictures, page frames and cover wraps aren't in 1.0.

[What isn't verified](#not-verified-in-100) is listed below. Above all, **KDP's own previewer has seen no file Press made,
and no printed copy has been seen.** Check your file in the previewer, and order a proof, before you publish.

### What 1.0 does
- **Brings your book in**: a folder of Word chapters, one Word, Markdown or EPUB file, or an `.rtbook` from RT Story Tracker
  (which doesn't write them yet). Bring a newer copy in and your design and your own pages stay, and Press says which pages
  changed. A book from files can be corrected here, and your files are never changed. An `.rtbook` book is read-only, and the
  file is deleted once the book is safe in the project, because it holds the book unencrypted.
- **Takes every KDP trim**: the 16 paperback sizes, custom paperback sizes (with page limits of Press's own, since KDP
  publishes none for them) and the 5 hardcover sizes, with or without bleed. Margins are mirrored, the inside one set from
  the page count, and a page count can be pinned so that a cover still fits.
- **Designs the pages**: five book themes and your own; chapter openers, subtitles, drop caps, scene breaks, running heads,
  page numbers and house rules; front and back matter, added and put in your order; and the book's language, one of nine.
- **Sets your fonts**: ten ship with it, with open stand-ins for Book Antiqua, Felix Titling and Segoe UI Symbol, and a font
  on your computer can be used if it allows being put in a PDF. A missing character stops the build.
- **Mends page turns**: a sentence split across a page turn starts on the next page, with no page added unless you allow
  it. A report says what moved and what couldn't, and a keep list leaves a sentence split on purpose. Page bottoms are
  evened where that can be done gently.
- **Checks the finished file** against KDP's interior rules and shows each finding on its page. A broken rule stops the file
  being saved. The fonts are in the PDF, and it carries no title, author or dates.
- **Shows the pages** facing each other, with a quick preview after a change.
- **Has the suite's window**: the toolbar, *Go to*, a Help Center, a tutorial and the shared themes and looks, in English,
  Spanish, French or German. It works in a small window as well as a maximised one.
- **Keeps your book to yourself**: in an encrypted project on your computer. The one thing Press asks the internet is
  whether there's a newer version, and you can turn that off.
- **Looks for new versions**: on Windows and the Linux AppImage it downloads one and offers *Restart to update*. On a Mac and
  with the `.deb` it says where to get it.

### Coming from a test build
- **From 1.0.0-beta.2 on Windows or the Linux AppImage**, *Help → Check for Updates…* should find 1.0.0, download it and
  offer *Restart to update*. That has only been tested on a made-up list of releases. If it doesn't work, install 1.0.0 by
  hand.
- **On a Mac or with the `.deb`**, install it by hand. Press never installs an update itself there.
- **From 1.0.0-beta.1 or 0.1.0-alpha.0**, install 1.0.0 by hand, from the
  [Releases](https://github.com/neogentrics/rt-press/releases) page. Beta.1 can't find updates on Windows or the Linux
  AppImage.

### Changed since 1.0.0-beta.2
- **Empty chapters can be left out.** In a Word, Markdown or EPUB file, a heading with no words under it can come in as an
  empty chapter. The notes from the import now name each such chapter, and *Leave out empty chapters* takes them out.
  Nothing goes unless you choose that, and opening the file again brings them back. A chapter with any words is not offered,
  and nor is a page of front or back matter, such as one headed *Epilogue*: *Pages and Their Order…* can take it out.

### Tried on Windows
Before this release, 1.0.0-beta.2 was installed on the owner's Windows computer, and a full-length book was imported and
built there. All 21 checks passed; the saved PDF had its fonts in it and no metadata; the hardcover edition was tried;
*Check for Updates* said it was up to date; and Preferences showed in two columns.

### Not verified in 1.0.0
- **KDP's own previewer has seen no file** Press made.
- **No printed copy** of a book Press set has been seen.
- **No update has been installed from a real release**, on any system.
- **Real Windows hasn't been checked at small window sizes or on more than one monitor.** Nor has a range of Windows' display
  scaling.
- **No 1.0.0 installer has been run by hand.** The Windows test was of beta.2, before the change above. No Mac or Linux
  installer has ever been tried by hand, and installing on a clean computer, or opening a project after installing over an
  older build, hasn't been checked. CI builds the installers and runs the app packaged for each system (on a Mac, the Apple
  silicon one).
- **Leaving out empty chapters has been tried only on made-up files.**
- **Pages weren't compared on an Intel Mac.**
- **No native speaker has read** the Spanish, French or German.
- **Nobody has reported judging a real book's pages** by eye. The book themes were judged only on made-up books, and a book
  set in the owner's own Book Antiqua and Felix Titling hasn't been reported.
- **Few real books have been tried**: a short one with beta.1 and a full-length one with beta.2, both on Windows.
- **Windows high contrast** is only imitated in the tests, and **the Windows installer's writing and removing of the
  installed list** has never been run in a test.

### Known limits
- **Even page bottoms aren't met on every page**, and not every split sentence can be mended. The build says how many.
- **Pictures, footnotes, tables, links and colours aren't set.** The import notes say what was left out or changed.
- **RT Story Tracker doesn't write `.rtbook` files yet.**

The [roadmap](ROADMAP.md#where-it-stands) goes through 1.0's rows one by one.

## [1.0.0-beta.2] - 2026-11-30

**The second beta for the owner to test, not 1.0.0.** It fixes what testing 1.0.0-beta.1 on Windows found. A pre-release,
unsigned, with installers for Windows, Mac and Linux. 1.0.0 follows when the owner says so.

### Install this one by hand
- **1.0.0-beta.1 can't find updates on Windows or the Linux AppImage**: *Help → Check for Updates…* answers *Couldn't check
  for updates*. So **beta.2 has to be installed by hand**, from the
  [Releases](https://github.com/neogentrics/rt-press/releases) page.
- On a Mac and with the `.deb`, Press never installs an update itself, so beta.2 is installed by hand there too. Beta.1's
  check on those works another way, which the fault doesn't touch.

### Not verified
- **No update has been taken from a real release**, on any system: none has been downloaded or installed by Press. With
  beta.2's settings, the update library's choice of release was tested on a made-up list, and, asked as an older version, it
  found beta.1 among the real releases. A packaged Linux build, set to update as the AppImage does, checked the real releases
  and said it was up to date; Windows wasn't tried. The release after this one is the first beta.2 could update to.
- **The window hasn't been tried on real Windows at 880 by 590**, or any other size. The sizes tested are of the space under
  the menu bar, on devbox and in CI. A Windows window of 880 by 590 with its title bar and menu has less room than that.
  Windows' title bar, menu bar and display scaling weren't tried; scaling was forced on Linux.
- **Reopening on more than one monitor hasn't been tried.** The rules for a second or a missing screen are tested only on
  made-up screens. CI checks on all three systems that size and place come back on one screen; a maximised window coming
  back was checked only on Linux.
- **No installer of this build has been run by hand**, on a clean computer or over beta.1. The code that keeps a project
  hasn't changed since beta.1, but opening a project after installing over beta.1 wasn't tried. CI builds the installers and
  runs the app packaged for each system (on a Mac, the Apple silicon one).
- **KDP's own previewer has seen no file** Press made.
- **Nobody has reported judging a real book's pages** by eye. The five book themes were judged only on made-up books, and the
  owner's Book Antiqua and Felix Titling were never on a test computer.
- **Even page bottoms aren't met on every page.**
- **Pages weren't compared on an Intel Mac.**
- **Books from outside the suite have had little trial.** One short Word file came in and built in beta.1. RT Story
  Tracker's own exports of a made-up book were opened, and it doesn't write `.rtbook` files yet.
- **No native speaker has read** the Spanish, French or German, old or new. Windows high contrast is only imitated in the tests.
- **The Windows installer's writing and removing of the installed list** has never been run in a test.

The [roadmap](ROADMAP.md#where-it-stands) goes through 1.0's rows one by one.

### Fixed
- **The window works when it isn't maximised.** At 880 by 590 the first page lay below the whole list of checks, and most of
  the settings were off screen. Now what failed is listed above the pages, and a whole page shows under it.
- **A stray empty label** no longer shows beside the first page.
- **A book too short or too long for KDP fails once.** Under 24 pages or over 828, the inside margin check said the same
  thing as the page count. It is now left out, since KDP gives no margin to check against.
- **Update checks work on Windows and the Linux AppImage.** In 1.0.0-beta.1 they answered *Couldn't check for updates*,
  with *No published versions on GitHub*. Beta.1 can't be repaired this way: install beta.2 by hand, once.

### Changed
- **The column beside the pages has two tabs**, *Book* and *Interior*. The settings changed less often are in groups that
  open: *Fonts and text*, *Chapter openers and running heads*, *House rules* and *Pages, page turns and margins*. The groups
  left open stay open.
- **After a build, what failed shows at once and the whole list stays closed.** *The checks* opens it, failures first. A page
  button in it closes it and shows the page.
- **The pages are sized to the window**, by its height as much as its width.
- **The window opens at a size that fits the screen**, then where and how it was left, maximised or not. It can be made as
  small as 760 by 480, where it was 900 by 600: too tall for a 1080p screen at 200% scaling.
- **Preferences is as wide as the window allows**, up to a point, with two columns when there is room.
- **Only a test build is offered a test build.** An alpha or a beta hears of newer test builds and releases. A finished
  release will hear only of finished releases, on every system.

## [1.0.0-beta.1] - 2026-11-29

**A beta for the owner to test, not 1.0.0.** It is the full 1.0 build: a book's whole interior for KDP. A pre-release,
unsigned, with installers for Windows, Mac and Linux. What the testing finds is fixed next, and 1.0.0 follows when the owner
says so. What follows is what changed since 0.1.0-alpha.0.

### Known problem
- **On Windows and the Linux AppImage, this beta can't find a newer version**, so *Restart to update* is never offered.
  *Help → Check for Updates…* answers *Couldn't check for updates*, even with a working connection. Get the next build from
  the [Releases](https://github.com/neogentrics/rt-press/releases) page and install it by hand. The fault is in how Press asks
  for releases. The Mac and `.deb` builds ask another way, which this fault doesn't touch.

### Not verified
- **KDP's own previewer has seen no file** Press made.
- **Nobody has judged a real book's pages** from this build by eye. The five book themes were judged only on made-up books,
  and the owner's Book Antiqua and Felix Titling were never on a test computer.
- **No installer has been run by hand**, on a clean computer or over an older install. CI builds the installers and runs the
  app packaged for each system (on a Mac, the Apple silicon one).
- **No update has been taken from a real release**, on any system.
- **Even page bottoms aren't met on every page.**
- **Pages weren't compared on an Intel Mac.**
- **No book from another program has been tried** beyond RT Story Tracker's own exports of a made-up book, and RT Story
  Tracker doesn't write `.rtbook` files yet.
- **No native speaker has read** the Spanish, French or German. Windows high contrast is only imitated in the tests.
- **The Windows installer's writing and removing of the installed list** has never been run in a test.

The [roadmap](ROADMAP.md#where-it-stands) goes through 1.0's rows one by one.

### Added
- **Every interior rule on KDP's pages is checked** on the finished file: picture resolution, line width, crop marks, hidden text and layers, page numbers, placeholder text and document details join the checks there were. Rules KDP only recommends, and blank pages, for which it gives no number, are pointed out without stopping the file.
- **Each finding is shown on its page**: a button for each page, and the page marked in the preview.
- **Words are kept whole across page turns**, where that moves no chapter and splits no more sentences.
- **A warning for quotation marks that don't pair.**
- **The same pages on every system**, measured: CI builds the same made-up books on Windows, Mac and Linux and compares every line of every page.
- **A whole book from one file**: a Word file split by its headings (in any language Word is in) or its chapter lines, a Markdown file, or an EPUB. What a printed page can't hold is named in the import notes.
- **`.rtbook` files** from RT Story Tracker can be opened. Such a book is read-only here, and the file is deleted once the book is safely in Press's encrypted project, because it holds the book unencrypted. RT Story Tracker doesn't write these files yet; [what Press reads](docs/design/rtbook.md) says what it will need.
- **A book brought in again keeps your design, keep list and own pages**, and the next build says which pages changed and which chapters moved. Press asks before replacing words corrected here.
- **Correcting a book from files**: its chapters can be edited, added, moved and removed here. Your files are never changed.
- **Book themes**, the design of the printed pages: *Classic*, *Inscription*, *Literary*, *Modern* and *Plain*. Choosing one fills in the design; change anything and **save it as your own**, for any book.
- **Chapter openers**: a label above the title (a number, Roman numerals, "Chapter 1" or "Chapter One"), subtitles with a font of their own, titles centred or left, their size and space, and a mark under them.
- **Running heads**: your name on left-hand pages, and the book's or the chapter's title on right-hand ones. None on openers, part pages or blank pages.
- **The book's pages, in your order**: add a title page, copyright, dedication, acknowledgements, contents, introduction, note to the reader, prologue, parts, epilogue, appendices, a preview, *also by*, *stay connected* or a page of your own; edit their words, move them and take them out. A copyright page comes with words to start from.
- **The book's language** sets hyphenation, which quotation marks straight quotes become, and the words Press prints itself. Nine languages.
- **House rules**, each its own switch: titles on right-hand pages, a blank even last page, page numbers on blank pages, a dash never starting a line, and hyphenation.
- **A quick preview**: once pages are showing, a change of design or of pages shows without a build.
- **An icon of its own**: an unfolded book cover, with a striped spine, crop marks and a barcode.
- **The window**: an icon toolbar, *Go to*, *About*, *Preferences*, update notices, a Help Center and a first-run tutorial.
- **Languages**: Spanish, French and German, and right-to-left layouts.
- **The suite's themes**: Paper, Night, Sepia, Mist, Forest, Dusk, Blue, Red, Yellow and High Contrast, or *Auto*, with the *Solid*, *Metallic* and *Glass* looks and colour-safe colours, from the theme button, *View* and *Preferences → Appearance*. Taken in from the shared theme files, v0.2.0, and measured for contrast in every theme with every look, including the hints in Press's dialogs.
- **Tests for contrast and keyboard reach** in the window, on all three systems.
- **Fonts**: a body font and a title font to choose. Press ships EB Garamond, TeX Gyre Pagella, Crimson Pro, Libre Baskerville, Source Serif 4, Source Sans 3, Cinzel, Playfair Display, Courier Prime and Noto Sans Symbols 2, and offers the fonts on the computer that allow being put in a PDF.
- **Stand-ins** for Book Antiqua, Felix Titling and Segoe UI Symbol, used when the computer hasn't the font or it can't be embedded. The build says which, and why.
- **A missing character or style stops the build**, naming it and where it is. Nothing is taken from another font.
- **Custom paperback sizes**, 4 to 8.5 in wide and 6 to 11.69 in tall. KDP publishes no page limits for them, so Press uses its own rule and says so.
- **An inside margin setting**, and a note that a large size costs more to print.
- **A page turn report**: what the repair moved, what it couldn't and why, each with its page, and the pages that don't end on the bottom line.
- **A keep list**: sentences left split across a page turn for suspense. It is saved with the book.
- **Even page bottoms**, a new setting, on unless turned off: pages whose text carries on end on the same last line where that can be done gently, without moving a word to another page. The build says how many don't.

### Changed
- **The PDF carries no title, author or dates of its own.** KDP lists metadata among what a file should not contain.
- **Saving refuses a file name with emoji**, which KDP rejects.
- **Headings, scene breaks and documents inside the story take a whole number of lines**, so the text under them stays on the lines a full page has, and many more pages end on the bottom line.
- **Straight quotes are curled when the pages are set**, for the book's language. The book Press keeps has your words as written.
- **Ornaments are set in Noto Sans Symbols 2**, and the large first letter in the title font, sized from the fonts' own capitals.
- **The inside margin now comes from the page count**: KDP's least for that many pages and 0.375 in more. Books of 151 to 300 pages keep 0.875 in; thinner ones get 0.75 in and longer lines, and thicker ones get more.
- **Page repair finds many more moves.** Adding no pages, a chapter can now use the blank page that followed it, and a move may leave its page two lines short at most.
- **Electron 45.5.0**, from 45.4.1.
- **The third-party notices are checked**: a test fails if a version in them isn't the one Press is built with.
- **Contrast is measured on the pixels** behind each piece of text and each icon, as in RT Markdown Reader.

### Fixed
- **Letters outside Western European** no longer come quietly from another font: the EB Garamond that shipped held only Latin letters. It ships whole now.
- **No more stretched lines**: the line left before a moved sentence ends short, unless it is nearly full.
- **Pages allowed under a pinned count** now moves sentences. Before, nothing moved at all.
- ***Adding no pages*** now notices a page added at the very end of the book.
- **A turned-down try** can no longer be read in place of the one the repair kept, or leave it with no file to read.
- **Hyphenated lines**: a page with a word broken near its foot could not be matched to the book, so its split sentence was never moved.
- **The count of split sentences** no longer includes the last page of a chapter or other section, or a contents page, where nothing carries on overleaf.
- **Faint placeholder text** in dark mode now meets the contrast minimum.
- **A box's focus ring** no longer reaches into the words that name it, which on Windows made one such name too faint to read while its box was in use.

## [0.1.0-alpha.0] - 2026-11-23

The first test build, from step zero: can an open typesetter set a real book as well as the author's own build script? A
pre-release for testing, unsigned, with installers for Windows, Mac and Linux.

### Added
- **Encrypted storage** inside the app, as in RT Story Tracker.
- **Typst inside the app**, checked against GitHub's own digests on all six systems.
- **A finished book comes in**, chapter by chapter, and is set into pages.
- **The file KDP gets**, with the bleed trimmed from the inside edge and the checks Press can make run on the finished file.
- **Steering a page**, with limits.

[Unreleased]: https://github.com/neogentrics/rt-press/compare/v1.1.0...HEAD
[1.1.0]: https://github.com/neogentrics/rt-press/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/neogentrics/rt-press/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/neogentrics/rt-press/compare/v1.0.0-beta.2...v1.0.0
[1.0.0-beta.2]: https://github.com/neogentrics/rt-press/compare/v1.0.0-beta.1...v1.0.0-beta.2
[1.0.0-beta.1]: https://github.com/neogentrics/rt-press/compare/v0.1.0-alpha.0...v1.0.0-beta.1
[0.1.0-alpha.0]: https://github.com/neogentrics/rt-press/releases/tag/v0.1.0-alpha.0
