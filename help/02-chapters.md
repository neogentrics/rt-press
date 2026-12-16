# Bringing in your book

There are two ways in.

- [Import Chapters…](#do=import-chapters): a folder of Word (`.docx`) files, one for each chapter.
- [Open a Book File…](#do=open-book): one file with the whole book. It can be an `.rtbook` from RT Story Tracker, or a Word, Markdown or EPUB file.

## A folder of chapters

- **The order** comes from the last number in each file's name, when every file has one. Otherwise the files are taken in name order.
- **The chapter's title** is its first line. A leading "Chapter 3:" is taken off.

## A whole book in one file

- **Word**: give each chapter's title the *Heading 1* style. With parts, give each part *Heading 1* and each chapter *Heading 2*. Without heading styles, lines such as "Chapter 3" or "Prologue" start chapters.
- **Markdown**: `#` headings make chapters. With parts, `#` is a part and `##` a chapter. A single `#` at the top that names the book is its title. A few lines between `---` at the start can give `title`, `author`, `subtitle` and `language`.
- **EPUB**: the book's pages are read in order, and chapters take their headings, or their names in the book's contents list. A protected (DRM) EPUB can't be read.

Headings such as *Dedication*, *Acknowledgements*, *Prologue*, *Epilogue* or *Also By* become those pages. A contents list in your file is left out, because RT Press makes its own.

## What RT Press keeps

- **Italic and bold** are kept. Indented paragraphs in Word, and quoted passages elsewhere, are set as documents inside the story, such as letters.
- A line with only `* * *`, `#` or a similar mark is a **scene break**.
- Your **quotes** are kept as you typed them. Straight ones are curled when the pages are set, for the [book's language](#help=interior).
- Pictures, footnotes, links, tables and colours aren't set. When something is left out or changed, **Notes from the import** says so.

If a quotation mark has no partner, the import says which chapter it is in.

Your Word, Markdown and EPUB files are only read. RT Press never changes them.

## Empty chapters

In a book from one file, a heading with no words under it comes in as a chapter, and would print as a title with nothing under it. **Notes from the import** names each one, and **Leave out empty chapters**, on the Book tab, takes them all out. Your file isn't changed, and opening it again brings them back. To take out just one, or an empty page of front or back matter such as one headed *Epilogue*, use [Pages and Their Order…](#do=book-pages). In a folder of chapters, a file with no text is left out for you, and the notes say so.

## Correcting words here

A book from files can be corrected in [Pages and Their Order…](#do=book-pages). If you then bring the file in again, RT Press asks first, because the file's words replace your corrections.

## A book from RT Story Tracker

Its words stay as Story Tracker has them: change them there, send the book again, and open the new `.rtbook` file. Your design, your keep list and the pages you added are kept.

**Sending the book to RT Press.** RT Story Tracker's *Send to RT Press* opens the book here. If the two apps are linked (App Link, in [Preferences](#do=preferences)), it is sent directly. If they are not, RT Story Tracker starts RT Press with the file, and a second start hands the file to the RT Press that is already open. Double-clicking an `.rtbook` file does the same. Either way RT Press asks first, *Open “the book’s title” in RT Press?*, and nothing opens until you choose *Open*.

**RT Press deletes an `.rtbook` file after reading it**, because the file holds your book unencrypted. It deletes it only once the book is saved in RT Press's own encrypted project, and tells you. If you choose *Not now*, or RT Press can't read the file (a locked file, one that is too big, or one that isn't on this computer), the file is left where it is.

**Quotations and in-story documents.** A letter, a log or a sign that you mark in RT Story Tracker with its *In-story document* style is set as a document, indented and in the document look. Any other quotation is an ordinary indented quotation in the book's own type.

## Bringing a book in again

When it is the same book, the pages you added go back where they were. For files, that means a file or folder of the same name that is in the same place or holds much of the same text. For Story Tracker, it means the same book there. After the next build, RT Press says which pages changed and which chapters now start somewhere else. A different book takes the place of the one that is open, and RT Press asks first if you would lose work.

RT Press holds one book at a time.
