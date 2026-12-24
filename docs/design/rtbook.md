# The .rtbook file

How a book gets from RT Story Tracker to RT Press. **RT Story Tracker doesn't write this file yet.** This page says what
Press reads, so the sending side can be built to match. It was written on 28 November 2026 from Story Tracker's own export
model (`src/main/export/model.js`), so the book is in the shape its exports already build. If Story Tracker needs it to be
different, this page and Press change together.

## The file

A zip with the extension `.rtbook`:

| Entry | What it is |
|---|---|
| `book.json` | The book, in UTF-8. Required. |
| `cover.jpg` or `cover.png` | The cover, if the book has one |
| `picture-1.png`, `picture-2.jpg`, ... | The pictures in chapters, each named by the pages that show it |

Press reads nothing else from it.

## book.json

One book, as `bookOf` in Story Tracker builds it:

```json
{
  "format": 1,
  "id": "the book's id in Story Tracker",
  "title": "The Book's Title",
  "language": "en",
  "details": { "subtitle": "", "author": "" },
  "cover": { "type": "image/jpeg", "file": "cover.jpg", "width": 1600, "height": 2560 },
  "sections": [
    { "type": "part", "id": "…", "title": "Part One" },
    { "type": "chapter", "id": "…", "title": "…", "document": { "type": "doc", "content": [] } }
  ]
}
```

| Field | What Press does with it |
|---|---|
| `format` | Optional; `1`. A higher number is refused with *Update RT Press to open it*. |
| `id` | **Keep it the same for the same book.** It is how Press knows a newer file is a refresh, not another book. |
| `sections[].id` | **Keep it the same for the same chapter or part.** The author's own pages are put back after the section they followed. |
| `sections` | Parts and chapters in reading order. At least one chapter. |
| `language` | Sets hyphenation and quotation marks (`en`, `es`, `fr`, `de`, `it`, `pt`, `nl`, `pl`, `sv`; others are named in a notice and set as English) |
| `cover` | Kept in the project for the cover wrap (1.3). The bytes are the zip entry named by `file`; `data` in the JSON isn't read. |

### The details

Press reads these of Story Tracker's details and leaves the rest alone: `subtitle`, `seriesName`, `seriesNumber`, `author`, `language`, `publisher`,
`edition`, `isbnPrint`, `copyrightYear`, `copyrightHolder`, `notice`, `dedication`, `acknowledgements`, `aboutAuthor`,
`alsoBy` and `connect`.

The matter in the details becomes pages, in this order: a copyright page (the lines Story Tracker's own exports print, and
the print ISBN), the dedication and the acknowledgements before the story; *About the Author*, *Also By …* and *Stay
Connected* after it. Like the chapters, they are read-only in Press and come again with each new file. The title page and
the contents page are Press's own.

### A chapter's document

The editor's saved document (TipTap).

| In the document | In print |
|---|---|
| `paragraph` | A paragraph. Empty ones are dropped. Centred text stays centred; right-aligned text is set like the rest, with a notice |
| `heading` | A subheading inside the chapter |
| `horizontalRule` | A scene break |
| `picture` (from 2.11.0) | The picture, centred, on lines of its own. See below |
| `table` (from 2.11.0) | A ruled table. See below |
| `blockquote` with `attrs.kind` = `"document"` | An in-story document (a letter, a log, a sign): indented, in the document look the theme gives it |
| `blockquote` with no `attrs.kind`, or any other kind | An ordinary quotation: indented like a document, set upright in the book's own body font. An unknown kind is not an error |
| `bulletList`, `orderedList` | Each item a line, with its bullet or number |
| `hardBreak` | A line break |
| `italic`, `bold` | Kept |
| `strike`, `underline`, `highlight`, `textColor` | Left out, with a notice: the inside of the book is set in black |
| `comment`, `mention` | Left out (Story Tracker's exports already remove them) |
| Anything else | Left out, with a notice |

### Pictures and tables (2.11.0)

A picture is a block: `{ "type": "picture", "attrs": { "file": "picture-1.png", "alt": "A map of the harbour" } }`. `file` is the
name of an entry in the zip (letters, digits, `.`, `_` and `-`, ending `.png`, `.jpg` or `.jpeg`, at most 40 MB). One picture
used twice is one entry. `alt` is optional; it is not printed, but goes into the ebook and the narration script. A PNG with
see-through parts is laid on white. A picture is printed as wide as the text if it has 300 pixels to the inch there, and
smaller if it hasn't.

A table is the editor's own: `table` > `tableRow` > `tableHeader` or `tableCell` (`attrs.colspan`, `attrs.rowspan`) >
paragraphs. Column widths aren't used. Rows of header cells at the top are repeated on each page. A picture or a table inside
a cell is left out, with a notice.

**What Story Tracker must write (agreed, 12 December 2026).** An *In-story document* style in its editor that sets
`attrs.kind` to the string `document` on a `blockquote` node. A `blockquote` without `attrs.kind` is a plain quotation. Press
reads `kind` and nothing else about a blockquote, and any other value is treated as a plain quotation, with no notice. Until
Story Tracker writes the style, every quotation arrives as a quotation.

The optional `bundle` object, which carries the page order and the layout choices, is described in
[the Story Tracker bundle](story-bundle.md).

## Sent back

A book that came from RT Story Tracker can be corrected in Press and returned (the owner's rule, 23 December 2026). Press
calls `send_back { book_id, title, note, path }` over App Link; `path` is an `.rtbook` whose `book.json` holds:

- `id`: the book's id in Story Tracker, and `title`.
- `sections`: only the chapters and parts changed in Press, each `{ id, title, subtitle?, document }`, with the ids Story
  Tracker sent. The list may be empty: the note says what needs looking at.
- `return.base`: the same sections as they arrived, in the same form, so that Story Tracker can merge the changes into its own
  text (both sides are after Press's own reading, so what Press does not hold never looks like an edit).
- `return.holds`: `["bold", "italic"]`, the marks a change can carry. Story Tracker leaves every other mark as it has it.
- `return.note`: the author's note.
- Tables and pictures can't be changed in Press. One in a section of `return.base` and not in `sections` was taken out here.

Answer `{ "ok": true }` once the person has seen it and the book was found; only then does Press mark the book as out for
re-editing. `not_found` or `declined` leave it as it was. Press deletes the file after the answer.

## After reading

Press keeps the book in its own encrypted project and **then deletes the `.rtbook` file**, because it holds the book
unencrypted ([working with the suite](working-with-the-suite.md#how-a-book-arrives)). The order is fixed:

1. Press checks the path, reads the file and shows the person the book's title, asking *Open “title” in RT Press?*
2. Only on *Open* is the book put in Press's own encrypted project (the same step that saves it).
3. Only after that step has finished is the file deleted, and the window says so, or says that it couldn't delete it.

**Not now leaves the file exactly where it is**, and so does a file Press couldn't read, a locked or too-big file, and a path
that was refused. RT Story Tracker sweeps what is left over at its next start. A book Press has already taken in is not lost if
the delete fails: the file is then the only unencrypted copy, and the window names it so the person can delete it.

Press never takes the book's text over App Link: only a path, to a file on this computer.

A locked project is never sent.

## The encrypted file

Added 12 December 2026, from the owner's decision that a book kept in the shared book folder is **encrypted with the book's
password**, so nothing readable sits in a synced folder. The file is named `book.rtbook`, in the book folder's `story` folder,
and any app that needs the book asks the person for the password once.

The plain `.rtbook` above stays as it is: it is for the private hand-off between two apps on one computer, deleted after it is
read. The encrypted file is the same zip, sealed:

| Bytes | Field | Value |
|---|---|---|
| 0–3 | magic | `RTBK` (`52 54 42 4B`) |
| 4 | version | `1`. A higher number is refused with *Update RT Press to open it* |
| 5 | key maker | `1` = scrypt |
| 6 | log2 N | `17` (N = 131072) |
| 7 | r | `8` |
| 8 | p | `1` |
| 9–24 | salt | 16 random bytes |
| 25–36 | nonce | 12 random bytes, new for every file |
| 37 … end−16 | ciphertext | the plain `.rtbook` zip, encrypted with AES-256-GCM |
| last 16 | tag | the GCM tag |

- **Key:** `scrypt(NFKC(password) as UTF-8, salt, N = 2^log2N, r, p)`, 32 bytes. Nothing but Node's `crypto` (or any standard
  scrypt and AES-GCM) is needed.
- **Header is checked:** bytes 0–36 are passed to GCM as additional authenticated data, so a changed setting, salt or nonce
  fails the check like a changed byte of the book.
- **A writer** makes a new salt each time the person unlocks the book and keeps the key it derived for that session, so
  saving doesn't ask for the password again. Every file still gets a fresh nonce. A key is never used for more than 2^32 files.
- **A reader** refuses a file whose settings are out of range (log2 N 14 to 20, r 1 to 16, p 1 to 4) **or whose memory use,
  128 × N × r bytes, is above 256 MiB** (log2 N 17 with r 8 uses 128 MiB), and does so **before it runs scrypt**, so a hostile
  file in a synced folder can't make it spend minutes or gigabytes. A file refused for its settings says *This file asks for
  more than this app will spend to open it*. When the tag doesn't match it says *The password is wrong, or the file was
  changed*: the two can't be told apart, and the message must not pretend to.
- **Memory and time:** Node's default `maxmem` is 32 MiB, too small for the normal file, so a reader passes `maxmem` of 320 MiB
  (the cap plus room) explicitly, and uses the asynchronous scrypt so the window doesn't freeze while the key is made.
- **Not in the file:** the password, any key, or any readable text. Nothing about the book is outside the ciphertext, not even
  its title.
- **The size limits above** apply to the plain zip after decrypting.

A test vector, made-up and safe to publish. Password `correct horse battery`, salt `000102030405060708090a0b0c0d0e0f`, nonce
`a0a1a2a3a4a5a6a7a8a9aaab`, log2 N 17, r 8, p 1, plain text (UTF-8) `PK-test-book: made-up text, not a real zip`:

```
key   af5ecdbec02ddf047a3df2b4942e217b0b69c80fd3276e1923abbe0d1c80ea89
file  5254424b0101110801000102030405060708090a0b0c0d0e0fa0a1a2a3a4a5a6a7a8a9aaab
      b1c20c10e06545a3ceaf899a0fb5fdeb5a247bd94dde27ce7798515e2c12b7038a9ca61fd24838
      230d27e750d52a99340cc23a999fab37e3fb02
```

(95 bytes: 37 of header, 42 of ciphertext, 16 of tag.) The same password with one letter changed must fail.

The shared code that writes and reads this file is the `book-file` piece of `neogentrics/recon-core`; Press takes it in with
the suite's other shared code rather than keeping a copy.

## Safety

The file is treated as coming from anywhere: its size and each entry's unpacked size are limited, nesting is limited, every
string is cleaned of control characters, and a file with anything wrong in its structure is refused whole.
