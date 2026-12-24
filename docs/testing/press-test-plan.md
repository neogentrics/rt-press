# RT Press: test list

For testing RT Press with a real manuscript, on the author's own computer. **Written against RT Press 1.9.0** (17 December 2026).

## Before you start

- **Nothing from the manuscript leaves that computer.** Don't commit, upload or paste its text, its title, its characters or its
  pages into this repository, an issue, a chat or another machine. Report a fault by its test number, the app version, and what
  happened in your own words ("a chapter title was cut off on a left-hand page"). A screenshot of a page of the book counts as text.
- Work on a **copy** of the manuscript, and save Press's files into a new folder.
- Write down: app version (Help, About), Windows version, the file type imported, the trim size, roughly how many pages.
- Mark each row **Pass**, **Fail** or **Missing**. Rows already marked **Missing** are not built yet in 1.9.0: skip them until a
  release says they are in.

## 1. Install and open

| No. | Steps | What should happen | Result |
|---|---|---|---|
| 1.1 | Run `Setup.exe` from the Releases page | Press installs and opens. Windows may warn that the file is unsigned first | |
| 1.2 | Run `Portable.exe` from an empty folder | Press opens with nothing installed | |
| 1.3 | Help, About | The version is the one you downloaded | |
| 1.4 | Help, Check for Updates | It says you are up to date, or offers the newer version | |
| 1.5 | Open Press with no book loaded | A start screen: Open recent, Open a book, Start a new book, with the recent list | Missing (1.4.0) |

## 2. Import

| No. | Steps | What should happen | Result |
|---|---|---|---|
| 2.1 | File, Import Chapters, choose the folder or file of a `.docx` manuscript | Every chapter arrives, in order, with its title | |
| 2.2 | The same with Markdown (`.md`) chapters | Every chapter arrives, in order | |
| 2.3 | Compare three chapters' first and last sentences with the source | No words lost, added or re-spelled. A misspelling in the source stays as it is | |
| 2.4 | Find a passage with italics and one with bold | Both are exactly where the source has them | |
| 2.5 | Find curly quotes, dashes, ellipses and accented letters | All are right in the preview | |
| 2.6 | Import a manuscript with an empty chapter | Press says so and offers to leave empty chapters out | |
| 2.7 | With edits made in Press, import another book | Press asks before replacing anything | |
| 2.8 | File, Open a Book File, choose an `.rtbook` | The book opens with its chapters and details | |
| 2.9 | Open an `.rtbook` locked with a password; type a wrong password, then the right one | The wrong one is refused plainly. The right one opens the book. The file stays as it was | |

## 3. Chapters, Parts, front and back matter

| No. | Steps | What should happen | Result |
|---|---|---|---|
| 3.1 | File, Pages and Their Order: move a chapter, then build | The book is in the new order, and so is the contents page | |
| 3.2 | Add a Part before a chapter | The Part has its own title page, on a right-hand page | |
| 3.3 | Add a title page | Title, subtitle and author from the Book tab, no page number | |
| 3.4 | Add a copyright page and a dedication | Each is set its own way, with no page number | |
| 3.5 | Turn on the contents page | Every chapter is listed, with the page it really starts on | |
| 3.6 | Add a prologue and an epilogue | They sit before the first and after the last chapter | |
| 3.7 | Add an epigraph under a chapter title | It is under the title, with its source | |
| 3.8 | Add Acknowledgements, Also By, and A Preview of the Next Book | Each is at the back, with the text you typed and nothing filled in from another book | |
| 3.12 | Write an Also By page, choose "Use in new books" on it, then import another book | The new book has that page at the back, the notes from the import say so, and the first book is unchanged | |
| 3.13 | Import a Word file whose Author property is set, with the Author name in Preferences empty | The Author box is empty, and no name is on the title page or in the file name offered for the PDF | |
| 3.14 | Import a Word file with "Epilogue" in a chapter-label style above a Heading 3 title | The Epilogue is a page of its own with that title under it, and is in the Book tab’s list | |
| 3.15 | Import a Word file with a caption and an Epigraph-style paragraph under a Part’s heading, and an Epigraph-style paragraph under a chapter’s | Both are on the Part’s page; the chapter’s epigraph is in italic and the large first letter is on the text after it | |
| 3.9 | Add a "Now Available" or "Coming Soon" page as its own kind of page | It is offered by name | Missing |
| 3.10 | Add a picture page, to the edge and then inside the margins | The picture is whole, on the side of the spread you chose | |
| 3.11 | Give each Part its own full-page picture from the Part itself | The picture belongs to the Part and moves with it | Missing |

## 4. Layout and print rules

Build with File, Build the Interior (Ctrl+Enter), then look at the pages.

| No. | Steps | What should happen | Result |
|---|---|---|---|
| 4.1 | Choose 6 x 9, then 5 x 8, and build each | The pages are that size and the text stays inside the margins | |
| 4.2 | Switch between paperback and hardcover | Margins and page limits follow the choice | |
| 4.3 | Turn bleed on and off | The file's page size changes by the bleed, and the text does not move relative to the trim | |
| 4.4 | Leave "titles on right-hand pages" on | Every chapter and Part starts on a right-hand page | |
| 4.5 | Choose chapters to start on a left-hand page, or on either | Each choice is offered and followed | Missing (only right-hand on or off today) |
| 4.6 | A book that reads right to left | Binding and page order are reversed | Missing |
| 4.7 | Leave "end on a blank even page" on | The page count is even and the last page is blank | |
| 4.8 | Pin the page count to an exact number (as for a re-upload) and build | The file has that many pages, or Press says it can't and why | |
| 4.9 | Set body text to 13 pt and build | The body is 13 pt | |
| 4.10 | Under House rules set the smallest text size to 13, then try 11 pt | Press refuses 11 pt and says why. A book design with smaller type is taken at 13 | Missing |
| 4.11 | Choose different fonts for titles, subtitles and body | Each is used where it belongs, and all are embedded in the PDF | |
| 4.12 | Choose a book theme with drop caps, then turn drop caps off | Drop caps appear on chapter openings, then don't | |
| 4.13 | Choose a font that suits drop caps badly (a script face) | Press warns, or leaves drop caps off | Missing |
| 4.14 | Choose an accent colour for the interior | Titles or ornaments take the colour in a colour book | Missing |
| 4.15 | Add a page frame, drawn and then from your own artwork | Mirrored on left and right pages, clear of the spine and the text | |
| 4.16 | Give Part pages a different frame | Only the Part pages change | |
| 4.17 | Place your own publisher mark at the bottom of the frame | It is on the frame, and no page number sits on it | Missing |
| 4.18 | Interior art in a black-and-white book, with a colour version for colour print and the ebook | Each output gets the right version | Missing |
| 4.19 | Untick "Letters, logs and signs in italic" and read an in-story document whose source is not italic | It is upright, in print and in the ebook. Subtitles have their own switch | Missing (in-story documents, and subtitles in most themes, are italic today) |
| 4.20 | Scene breaks with a text ornament, then with a drawing | Each break shows the ornament, centred | |
| 4.21 | A point-of-view or frame shift marked in the source | A small-caps marker line | Missing |
| 4.22 | A time mark in the middle of a chapter | Clear space above it | Missing |
| 4.23 | A letter or notice marked as an in-story document (lines starting with `>`) | Set apart from the story, within the normal page | |
| 4.24 | Type "To Be Continued..." in "A line after the last paragraph" and build | It is centred after the last paragraph | Missing |
| 4.25 | Running heads on, then off | Author and title or chapter at the top; never on openers, Part pages or blank pages | |
| 4.26 | Page numbers on blank pages, on and off | They follow the switch | |
| 4.27 | Page through for lines that start with a dash, words split over a page turn, sentences split over a page turn | None of the first two. Split sentences are repaired or listed with the reason | |
| 4.28 | Look at the bottoms of facing pages | Full pages end on the same line, or the checks say which don't | |
| 4.29 | Fill in Series, Number in the series, Edition and Edited by, choose "Written by:" and build | The title page has them in that order, with a rule and the author and editor at the foot; a box left empty leaves no gap | |
| 4.30 | Switch on the half title and build | A first page with the title, subtitle and series and no author’s name, then the full title page | |

## 5. Preview

| No. | Steps | What should happen | Result |
|---|---|---|---|
| 5.1 | Build, then use First, Back, Next, Last | Two facing pages at a time, in order, matching the saved PDF | |
| 5.2 | View, Go to (Ctrl+K) | You reach the page or command you typed | |
| 5.3 | Change a setting after a build | Press shows the book needs building again and doesn't offer a stale file | |
| 5.4 | Open a book and don't build yet | The main area says how to see its pages, with a Build button | Missing (it is empty today) |

## 6. Export

| No. | Steps | What should happen | Result |
|---|---|---|---|
| 6.1 | File, Save PDF (Ctrl+S) after a build that passed | One PDF, which opens in a PDF reader at the trim size | |
| 6.2 | Try to save a book that failed a check (for example one too short for KDP) | Press won't save it and says which check | |
| 6.3 | Save again after a change, with the same name suggested | The Save window offers the name with v2, and the earlier file is kept | Missing (today Windows asks, then replaces it) |
| 6.4 | Upload the PDF to KDP's previewer | It is accepted. Note every warning KDP gives, in KDP's words | |
| 6.5 | Read Press's checks for a book with a full-page border | The checks say what KDP's previewer may say about the border, and what to do | Missing |
| 6.6 | Look for links in the saved print PDF | There are none | |
| 6.8 | File, Export: Word Manuscript, Markdown, Web Page, Plain Text, Narration Script | Each file opens in its program with the chapters in order; the narration script starts and ends with credits | |
| 6.7 | File, Save Ebook (EPUB) (Ctrl+Shift+E) | An `.epub` with a working contents list, italics kept, and the cover if there is one | |
| 6.8 | Open that EPUB in Kindle Previewer or KDP's online previewer | It opens with no errors | |
| 6.9 | Cover tab: choose front, back and spine details, Make the cover, Save the cover | One PDF, back + spine + front, sized for the page count, with a barcode if there is an ISBN | |
| 6.10 | Change the page count and make the cover again | The spine width follows | |
| 6.11 | Cover tab, Save a template for a cover artist | A template with the folds and safe areas marked | |
| 6.12 | Upload the cover to KDP's previewer | It is accepted | |
| 6.13 | Choose a cover preset | A starting look (place, light, lettering colour) you can change or ignore | Missing |
| 6.14 | Set the Edition to Hardcover, build a book of 75 to 550 pages, then Make the cover and upload it to KDP as a hardcover | A case wrap the size KDP's cover calculator gives, with the spine text off the hinges, and KDP accepts it | |

## 7. Sent from RT Story Tracker

| No. | Steps | What should happen | Result |
|---|---|---|---|
| 7.1 | In Story Tracker, export or send a book to RT Press | Press asks before opening it, then opens it ready to build | Missing until Story Tracker ships its side |
| 7.2 | Send the same book again after changing one sentence | The change arrives. Choices you made in Press stay | Missing until Story Tracker ships its side |
| 7.3 | Send a book whose file sets size, paper, Parts and page order | Press starts from those choices (built on Press's side) | Missing until Story Tracker ships its side |

## 8. Projects and Preferences

| No. | Steps | What should happen | Result |
|---|---|---|---|
| 8.1 | Quit and reopen Press | The book, its details and its settings are as you left them | |
| 8.2 | File, Close book (also a button, and Ctrl+W) | Unsaved work is saved or asked about, then the start screen | Missing (1.4.0) |
| 8.3 | Open Preferences (Ctrl+,); close it with the X, then with Esc; open Help from it | All three work | |
| 8.4 | Change theme, look and language; restart | They are kept | |
| 8.5 | Preferences: defaults for new books | A new book starts from them | Missing (1.5.0) |
| 8.6 | Preferences: import and export choices, including the folder and file naming | They are followed | Missing (1.5.0) |
| 8.7 | Preferences: proofing (spellcheck), privacy, about, update channel | Each page is there and does what it says | Missing (1.5.0) |
| 8.8 | Preferences, Backups: recent books, autosave and backup | Recent books are listed; work is saved as you go; a backup copy opens as a book of its own | Missing (1.5.0) |

## 9. When things go wrong

| No. | Steps | What should happen | Result |
|---|---|---|---|
| 9.1 | Import a file that isn't a manuscript (a photo renamed to `.docx`) | A plain message. The book already open is untouched | |
| 9.2 | Save to a name with an emoji in it | Press refuses and says KDP won't take the name | |
| 9.3 | Save while the same PDF is open in another program | Either it saves or a plain message says why not. No half-written file | |
| 9.4 | Close Press while it is building | It closes, and the book is fine when you reopen | |
| 9.5 | Turn the internet off and build and save | Everything works. Only the update check needs the internet | |
| 9.6 | Pin a page count far too small for the book | Press says it won't fit and the lowest count that would, in plain words | |
| 9.7 | Type a new title and leave the cursor in the box, then close the window with the X, choose File, Quit, or Close book | The title is kept; nothing is asked | |
| 9.8 | Open a page to edit it, type something, then close the window | Save and quit, Quit without saving and Keep editing. Keep editing leaves the window and the book as they were; Save and quit saves the page and quits | |
| 9.9 | On the start screen choose Clear recent, then File, Open Recent | The list is empty. Preferences, Backups still lists every book, and each opens | |
| 9.10 | Take one book off the list with its × button | Only that book leaves the list. It is not deleted | |
| 9.11 | Under Crystal, Metallic and Glass, look at the start screen, a book, Preferences and a dialog | The look runs below the toolbar too; the printed pages and the preview stay flat | |

## Reporting

One line per Fail: test number, app version, what you did, what you expected, what happened. No text from the book.
