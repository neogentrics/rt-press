# Print rules

The rules RT Press checks a book against. KDP's are the printer's rules and can't be switched off. The house rules are a
preset any author can turn on, change or leave off.

Every KDP number below was read from KDP's own help pages on 6 November 2026. They're read again before each release.

**Read again on 27 November 2026,** for custom sizes: *Set Trim Size, Bleed, and Margins*, *Print Options*, the *Paperback
Submission Guidelines*, *Paperback Printing Cost* and *Create a Paperback Cover*. The custom size range, what makes a trim
large and the inside margin table were unchanged. **None of the five gives page limits for a custom size, or a way to work
them out.** The submission guidelines say only that the most pages depend on ink, paper and trim size.

**Read again on 28 November 2026,** for the interior checks: the *Paperback Submission Guidelines*, *Set Trim Size, Bleed,
and Margins* and *Print Options*. Three things this page had wrong or missing, now corrected below: the guidelines list
**metadata** among what a file should not contain; the 10% grey fill is a **recommendation**; and **no page gives a number
for blank pages**. They list "excessive blank pages" and "missing pages" among common reasons a file fails. The guidelines
are written for paperbacks; no page read gives interior rules of their own for hardcovers.

## KDP: trim and page count

Source: [Set trim size, bleed and margins](https://kdp.amazon.com/en_US/help/topic/GVBQ3CMEQW3W2VL6) and
[Print options](https://kdp.amazon.com/en_US/help/topic/G201834180).

**Paperback**, pages from minimum to maximum:

| Trim (inches) | Black, white | Black, cream | Black, groundwood | Standard colour | Premium colour |
|---|---|---|---|---|---|
| 5 × 8, 5.06 × 7.81, 5.25 × 8, 5.5 × 8.5, 6 × 9 | 24–828 | 24–776 | 24–812 | 72–600 | 24–828 |
| 6.14 × 9.21, 6.69 × 9.61, 7 × 10, 7.44 × 9.69, 7.5 × 9.25, 8 × 10 | 24–828 | 24–776 | 24–812 | 72–600 | 24–828 |
| 8.25 × 6, 8.25 × 8.25 | 24–800 | 24–750 | 24–784 | 72–600 | 24–800 |
| 8.5 × 8.5, 8.5 × 11 | 24–590 | 24–550 | 24–578 | 72–600 | 24–590 |
| 8.27 × 11.69 | 24–780 | 24–730 | 24–764 | not offered | 24–590 |

Custom paperback trim: 4 to 8.5 inches wide, 6 to 11.69 inches tall. Wider than 6.12 or taller than 9 inches is a large
trim and costs more to print.

**Press's own rule for a custom size's page limits, since KDP publishes none:** those of the smallest listed paperback size
(by area) that is at least as wide and as tall. Where several are that small, or none is large enough, the strictest of them.
A paper that size isn't sold in isn't offered. Press says these are its own wherever it uses them, and KDP's previewer has the
last word.

**Hardcover**: 5.5 × 8.5, 6 × 9, 6.14 × 9.21, 7 × 10 and 8.25 × 11, all 75–550 pages, on white or cream with black ink, or
premium colour. No groundwood, no standard colour, no custom size.

## KDP: margins and bleed

| Page count | Inside margin | Outside, top and bottom, no bleed | With bleed |
|---|---|---|---|
| 24–150 | 0.375 in | at least 0.25 in | at least 0.375 in |
| 151–300 | 0.5 in | at least 0.25 in | at least 0.375 in |
| 301–500 | 0.625 in | at least 0.25 in | at least 0.375 in |
| 501–700 | 0.75 in | at least 0.25 in | at least 0.375 in |
| 701–828 | 0.875 in | at least 0.25 in | at least 0.375 in |

KDP gives this table for paperback. No KDP page gives one for hardcover, so Press uses it for both until one does.

The table is the least KDP allows, not a design. Left to the page count, Press's inside margin is the table's figure and
0.375 in more: 0.75 in up to 150 pages, then 0.875, 1, 1.125 and 1.25. An author can set their own, and the check still holds
it to the table. Press's other margins are 0.625 in outside, 0.8 in at the top and 0.9 in at the bottom.

Bleed is 0.125 in on the top, bottom and outside edges: the page is 0.125 in wider and 0.25 in taller than the trim. If any
page bleeds, the whole interior is set up with bleed, and it has to be a PDF.

## KDP: the file

Source: [Paperback submission guidelines](https://kdp.amazon.com/en_US/help/topic/G201857950).

| KDP's rule | How Press checks it | Stops the file? |
|---|---|---|
| Single pages, not spreads; every page the same way up | Every page is the size of the trim and bleed, and none is turned | Yes |
| Every font embedded | Read from each page's fonts; Type 3 fonts are refused too | Yes |
| Transparency and layers flattened | No transparent graphics, soft masks or blend modes, and no layers | Yes |
| Pictures at least 300 dpi | Each picture's pixels against the size it is drawn at | Yes |
| No maximum; 600 dpi recommended at most | The same measure | No, points it out |
| Lines at least 0.75 pt | Each line's width as drawn | Yes |
| Grey fills at least 10% (**recommended**) | Each grey fill | No, points it out |
| Text at least 7 pt | Each piece of text as drawn | Yes |
| No crop or trim marks | No line drawn wholly outside the trim | Yes |
| No bookmarks, comments, annotations or invisible objects | Read from the file; text drawn invisible counts | Yes |
| No placeholder text | "Lorem ipsum", "TODO", "TK TK", "XXXX", and words in square brackets such as "[insert …]" | Yes |
| No metadata | The file has no details dictionary and no XMP | Yes |
| Not locked or encrypted | Read from the file | Yes |
| Page numbers in order, even on the left and odd on the right; roman numerals may open the book | A number at the foot of a page must be that page's place in the file | Yes |
| No excessive or missing blank pages | **No number is given.** Press points out a blank first page, two blank pages together before the end, or more than 10 at the end | **No**: the numbers are Press's own |
| At most 650 MB | The file's size | Yes |
| No emoji in the file's name | Checked when saving | Refuses the name |

Not checked: "PDF creation logos or watermarks" (Press adds none, but nothing reads a page for one), and whether pages
are missing from the author's own book. A right-to-left book is not something KDP prints, except in three languages Press
doesn't set.

## KDP: covers

Source: [Create a paperback cover](https://kdp.amazon.com/en_US/help/topic/G201953020),
[Create a hardcover cover](https://kdp.amazon.com/en_US/help/topic/GDTKFJPNQCBTMRV6) and
[Barcodes](https://kdp.amazon.com/en_US/help/topic/G5HDYGP4BXLX4RUW).

**Paperback width** = bleed + back + spine + front + bleed; **height** = bleed + trim height + bleed; bleed is 0.125 in.

| Paper | Spine width per page |
|---|---|
| White, black ink | 0.002252 in |
| Cream, black ink | 0.0025 in |
| Groundwood, black ink | 0.00235 in |
| Premium colour | 0.002347 in |
| Standard colour | 0.002252 in on the cover page; 0.002347 in on the submission page |

- Spine text only when the book has more than 79 pages (the cover page says both "at least 79" and "more than 79", so Press
  uses 80), at least 0.0625 in from each spine edge.
- Text at least 0.125 in inside the trim, and nothing from the front or back reaching into the spine.
- Barcode space: 2 × 1.2 in suggested, 1.4 × 0.8 in at least, at least 0.25 in from the spine and the trim, on solid white.
  If no barcode is supplied, KDP places one in the lower right of the back cover.
- One PDF: back, spine and front together. Images CMYK, no spot colours. 40 MB or less is recommended.

**Hardcover** (case laminate). KDP's help page gives no spine width or board size; these are read off KDP's
[cover calculator](https://kdp.amazon.com/cover-calculator) on 16 December 2026, and fit all five trims, white, cream and premium
colour exactly. The readings are in `test/cover-wrap.test.cjs`.

| Piece | Size |
|---|---|
| Each cover as seen, from the spine to its outer edge | trim width + 0.197 in (5 mm), trim height + 0.236 in (6 mm) |
| Spine | pages × the paperback's figure for the paper + 0.189 in (4.8 mm) |
| Wrap, all four sides | 0.591 in (15 mm) |
| Hinge, each side of the spine, inside the cover's width | 0.394 in (10 mm) on the calculator, 0.4 in on the help page; Press takes 0.4 |
| Type, inside each cover's edges | 0.125 in |
| Barcode | 0.25 in from the hinge and 0.375 in from the cover's bottom edge (0.966 in from the file's; the help page asks 0.76 in or more) |

The help page gives the wrap as "0.51 in (15 mm)" and the safe distance as 0.635 in from the edge. 15 mm is 0.591 in, and the
calculator uses 0.591, so 0.51 reads as a misprint and 0.635 as worked out from it.

**Still unsettled at the source:** the standard-colour spine figure, the 79 or 80 page spine-text line, and a barcode
distance from the spine given as 6.3 mm on one page and 6 mm on another. Press takes the stricter figure each time.

## House rules

The owner's rules, taken from how his books are built. They're a preset: on for him, offered to everyone, each one a
setting. In 1.0, titles on the right, the blank even last page, links (none are printed), pinning, page turns with the keep
list, even bottoms, the dash rule and folio position are settings or always so; unpaired quotation marks and a word split
across a page turn are pointed out after a build. Press also keeps words whole across page turns.

| Rule | Setting |
|---|---|
| Body text 13 pt (13 to 14 for readability) | Body size |
| Every title in the contents starts on a right-hand page | Titles on the right |
| End on a blank page, with an even page count | End on a blank even page |
| No links in print | Links in print: off |
| Keep the published page count on a re-upload, so the cover still fits | Pin page count |
| No sentence split across a page turn, except the ones kept for suspense | Page turns, with a keep list |
| Every full page ends on the same bottom line | Even page bottoms |
| A dash never starts a line | Dash stays with the word before it |
| Curly quotes everywhere, and every quote paired | Quote check |
| No character falls back to another font | Missing-glyph check (stops the build) |
| Page numbers on the outside edge | Folio position |
| A page frame stays clear of the spine | Frame clearance (0.625 in by default; never less than KDP's inside margin for the page count). 1.1, [frames](frames.md) |
