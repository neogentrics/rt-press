# Art on the page: picture pages

How Press sets a picture on a page of its own, and what was and wasn't checked. The plan is [v1.2 in the roadmap](../../ROADMAP.md#v12--art-on-the-page).
**Picture pages are built on the `art-pages` branch, not released.** The rest of v1.2 (a picture for each Part, in-story documents,
epigraphs, verse and tables, footnotes, pictures inside a chapter) is not started.

## What it is

A **Picture page** is one picture alone on one page. A map, a plate and a sketch are all the same kind of page; the name the author
gives it is for the author and is never printed. It is added under *Pages and their order*, where Press asks for the picture first.

| Choice | Values | What it does |
|---|---|---|
| The picture goes | *To the edge of the page (with bleed)* or *Whole, inside the margins* | To the edge covers the trim and its bleed, and is cut to the page (it needs Bleed on). Inside the margins shows the whole picture, fitted into the page's margins, with nothing cut off. |
| The page is | *On a right-hand page*, *On a left-hand page* or *On the next page* | A weak page break to an odd or an even page, or a plain one. A picture set on a left-hand page after a chapter that ends on a right-hand page fills the page that would otherwise be blank. |

The page has no running head and no page number printed on it, and it counts in the book's page numbers as any page does.

## Where the pieces are

| Piece | What it does |
|---|---|
| `src/shared/book-model.js` | The `art` section type: `{ type: 'art', id, title, image: { name, type, width, height }, fit, side }`, with `ART_FITS` and `ART_SIDES`. |
| `src/main/artwork/image-size.js` | Reads a picture's size from its header, and says whether a PNG has transparency (colour type 4 or 6, or a `tRNS` chunk). |
| `src/main/typeset/typst-source.js` | Writes the page: for *to the edge*, a margin-less page whose background is the picture covering the trim and the bleed; for *inside the margins*, a page with its usual margins and the picture contained in them. |
| `src/main/typeset/typeset-book.js` | `placeImages` writes each picture beside the document as `art-<id>.png` or `.jpg` for Typst to read. |
| `src/main/checks/art.js` | The check `art-bleed`: a picture to the edge when Bleed is off. |
| `src/main/checks/index.js` | The outside, top and bottom margin check measures a page that has a picture to the edge from its text alone. |
| `src/main/press/book-pages.js` | Adding, reading and editing a picture page (`addArtPage`, `fit`, `side`, `image`). |
| `src/main/press/session.js` | Reads and keeps the pictures (`image:<id>` in the encrypted project, with the list of ids) and drops a picture when its page is removed. |
| `src/renderer/pages-ui.js` | The *Picture page* entry, and the page editor's name, *Choose another picture…*, *The picture goes* and *The page is*. |

## Decisions

- **One kind of page, not three.** A map, a plate and a sketch differ in the picture, not in how they are set. The name is the only
  difference. Fewer kinds means fewer places a book can be set wrongly.
- **A picture with transparency is refused.** Flattening it would pick a background colour for the author. The message says why, and
  that the picture should be saved without it.
- **PNG or JPEG, 40 MB at most**, as for the cover. They are read from their headers, not decoded, so a check doesn't need the whole
  picture in memory.
- **The picture is kept in the encrypted project**, not beside the book's files, so a book moved to another computer takes its
  pictures with it. A picture no page uses is dropped the next time the book is kept.
- **Sharpness is the existing check's.** The check *Pictures are sharp enough* reads the finished file and fails a picture under
  300 pixels to the inch where it is printed. A second check on the source would be a second answer to the same question.
- **Margins are for what is read.** On a page whose picture reaches the trim, the outside, top and bottom margins are measured from
  the text; a page of only a picture has none to measure. A picture *inside the margins* is held there by how it is set.
- **Blank-page detection counts a picture as a mark**, so a picture page is never reported as a blank page.
- **A missing picture stops the build with a plain message** (the picture isn't in this project; choose it again) rather than
  leaving a hole in the book.

## What was checked

- Unit tests (`test/art-pages.test.cjs`) with the real Typst: the page stands on the side asked for; a picture to the edge fills the
  trim and bleed, and one inside the margins stays inside them; a missing picture is said; a picture page is added from a file,
  edited, checked, kept with the project and let go with its page; Bleed turned off while a picture reaches the edge fails
  `art-bleed` and the book is not ready.
- The whole of `test/e2e/app.e2e.cjs` in a real window under Xvfb, including adding a picture page, naming it, putting it on a
  left-hand page, choosing another picture, building with every check passing, and removing it. The page's wording is checked in
  Spanish, French and German as the rest of the window is.

## What was not checked

- **KDP's previewer hasn't seen a Press picture page.** The checks are Press's own reading of KDP's published rules.
- **No colour conversion.** Pictures are written as RGB; Press does not convert them to CMYK.
- **Windows and macOS** were not tried by hand; the tests run on all three in CI.
- **Not built yet:** a picture for each Part, in-story documents, epigraphs, verse and tables, footnotes and endnotes, and pictures
  inside a chapter.
