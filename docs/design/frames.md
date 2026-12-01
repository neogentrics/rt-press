# Page frames

The design for 1.1's page frames ([roadmap](../../ROADMAP.md#v11--page-frames-and-ornaments)). **Built so far:** frames drawn
from lines, in the engine. **Not yet:** the window's controls, frames from an author's own artwork, Part-page frames,
ornaments from artwork, and *Customize Theme*, which waits for a yes from the planning session.

## What a frame is

- **Three drawn styles:** one line; two lines (the outer one as thick as chosen, the inner one 0.75 pt, 2.5 pt apart); and
  corners, each arm 36 pt or less. A line is 0.75 to 4 pt, because 0.75 pt is KDP's thinnest.
- **Placed by its ink.** Each distance is from the trim to the nearest edge of the ink: one from the spine, and one from the
  other three edges. The book's settings keep one figure for those three; the theme can hold each.
- **Mirrored.** The distance from the spine is on the left of a right-hand page and on the right of a left-hand one.
- **Defaults:** 0.625 in from the spine (the house rule in [print rules](print-rules.md#house-rules)) and 0.375 in from the
  other edges, which is KDP's least with bleed.
- **On every page,** blank ones too unless turned off for them. Page numbers on blank pages have their own switch, as before.

## KDP's rules stay hard

- The frame never comes nearer the spine than KDP lets anything come to the binding of a book that thick. At 501 pages and
  up, that is further than 0.625 in, and the frame moves in.
- With bleed, a frame nearer than 0.375 in to the outside, top or bottom is refused before a build. Without bleed, 0.25 in.
- The finished file's margin checks read the frame like anything else, **to the full thickness of its lines**. Before 1.1 a
  line was measured along its middle, which would have let half a thick line past. No book made by 1.0 draws a line.

## Room for the words

A frame and the text share the margins. Press's top, bottom and outside margins can't be set by the author, so Press widens
whichever margins a frame needs, and no others:

- **At the sides,** 9 pt between the frame and the text, and half the body size more, because the typesetter lets punctuation
  hang past the edge of the text. Measured on made-up books, the closest any mark came was within half a point of 9 pt.
- **Page numbers and running heads** stay inside the frame, at least 4 pt from it.
- **An inside margin the author set is never widened.** Where the frame needs more, the build says how much.

Wider margins can add pages, so the margin and the page count are worked out together, as they already were. With no frame,
every margin and every page is as it was in 1.0: the seven books CI compares across systems came out the same as on `main`.

## Blank pages

KDP names excessive blank pages as a common failure, and Press points them out. A frame would have hidden them from that
check, so a page whose only marks, apart from its number, are stroked lines keeping within 1.75 in of an edge still counts
as blank. **Artwork brought in as a picture will not be recognised this way;** the artwork step has to settle that.

## Artwork, next

- **Never a picture the size of the page.** KDP's previewer has been found to treat one as reaching into the margins, even
  where it is white. Artwork is to be placed as the box round its ink.
- **Pictures** must reach 300 dpi at the size they are drawn, and must not be transparent: both are checks already.
- **Thin lines are an open question.** A drawing with lines under 0.75 pt fails the line check as a vector drawing. Made into
  a picture, its lines are no longer read as lines, but KDP's rule is about the printed line either way.

## How it's tested

`test/frame.test.cjs` builds made-up books and reads every page of the finished file: the frame where it was set, mirrored,
the words clear of it, and every check passing. CI also compares a framed book line for line across Windows, Mac and Linux.

**1.1's own test, that a framed book passes KDP's previewer with no warning about content near the edge, can't be run
here.** It needs the owner's KDP account.
