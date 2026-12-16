# The paperback cover wrap

How Press sets the cover for a paperback or a hardcover, and what was and wasn't checked. A hardcover's case wrap is the same code
with its own geometry (`wrapFor` with `format: 'hardcover'`). KDP's figures are in
[print-rules.md](print-rules.md#kdp-covers); the plan is [v1.3 in the roadmap](../../ROADMAP.md#v13--the-paperback-cover-wrap).
**Built on the `cover-wrap` branch, not released.** A hardcover's case wrap is v1.4.

## What it is

One PDF, one page: bleed + back + spine + front + bleed wide, bleed + trim + bleed tall. The author chooses the words on the
back, the ISBN, the art, the colours and the sizes of the type; Press works out the rest.

| Piece | Where | What it does |
|---|---|---|
| `src/shared/cover-wrap.js` | both | KDP's numbers as data (the spine's width per page by paper, the bleed, the safe margin, the barcode's box) and `wrapFor`, which gives each rectangle of the page in inches from the top left. Nothing draws. |
| `src/shared/barcode.js` | both | Checks an ISBN-13 (or an ISBN-10, which it converts) and gives the bars of its EAN-13. |
| `src/main/artwork/image-size.js` | main | Reads a PNG's or a JPEG's size from its header, so a picture can be checked without being decoded. |
| `src/main/typeset/cover-source.js` | main | Writes the Typst source: the background, the art fitted to cover its panel, the type in the book's fonts, the barcode on white, and optionally the guides. It also asks Typst how much room each piece of type took. |
| `src/main/checks/cover.js` | main | The cover's checks, in the interior's shape (`id`, `title`, `ok`, `summary`, `advice`). |
| `src/main/press/cover.js` | main | The choices and their limits, reading a picture, and `buildCover`, which sets the cover and measures it. |
| `src/main/press/session.js` | main | Keeps the choices (`cover_design`) and the pictures (`cover_art`) in the encrypted project, and saves the files. |
| `src/renderer/cover-ui.js` | window | The Cover tab. |

## Decisions

- **The spine is the page count times KDP's figure, and the page count is the book's.** It is read from the last build; where
  there is none yet the author can give a number. When the pages change after a cover was made, the tab says the spine is
  now another width, and the cover is out of date. KDP's standard-colour paper has two figures (0.002252 on one page, 0.002347
  on another); Press takes the larger, so spine text is never set wider than the spine.
- **Spine text from 80 pages.** KDP says both "at least 79" and "more than 79"; Press takes the stricter. A thinner book's spine is
  left plain and the checks say so.
- **A cover is out of date when anything that goes into it changes** (the choices, the pictures, the book's title, subtitle and
  author, the trim, the paper, the fonts, the page count). Out of date, it can't be saved.
- **A cover that fails a check isn't saved**, as the interior isn't.
- **The art is placed, not painted.** A picture is fitted to cover its panel and the part outside is cut off; the check says how
  much, and how many pixels per inch it has (300 or more is wanted). There are no tools to draw or edit.
- **The front falls back to the book's own cover** from RT Story Tracker (`cover` in the project) when none is chosen.
- **The ISBN is the author's.** Press doesn't look one up. Author Desk supplying it over App Link is later and isn't built.
- **No back-cover blurb checks and no Listing kit link yet.** The Writing patterns check on the blurb and *Use the listing
  description* wait for the owner's go.
- **The template** is the same page with the bleed, the trim, the spine and the safe areas drawn on it, for a cover artist, as a
  PDF or a PNG at 300 ppi.

## What was checked, and what wasn't

Checked by tests, with real Typst and the bundled fonts: the spine and the size of the wrap for each paper; the type staying
inside the safe area on both covers; the barcode's box and its bars; a book too short for spine text; a picture too small;
the template's size; the choices kept with the project; the Cover tab used end to end in the real window; and every message
translated into Spanish, French and German.

**Not checked:** KDP's own cover previewer has not seen a file Press made, and no printed cover has been seen. Press writes
colours in RGB, and KDP's guide asks for CMYK pictures; the checks say so, and Press does not convert. Nobody has looked at the
Cover tab on Windows or on a Mac by hand.
