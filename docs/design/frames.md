# Page frames

The design for 1.1's page frames ([roadmap](../../ROADMAP.md#v11--page-frames-and-ornaments)). **Built so far:** frames drawn
from lines, chosen on the *Interior* tab under *Page frame*, with a frame of their own for Part pages if wanted. **Not
yet:** frames or extra artwork from an author's own files, ornaments from artwork, and *Customize Theme*, which waits for a
yes from the planning session.

## What a frame is

- **Three drawn styles:** one line; two lines (the outer one as thick as chosen, the inner one 0.75 pt, 2.5 pt apart); and
  corners, each arm 36 pt or less. A line is 0.75 to 4 pt, because 0.75 pt is KDP's thinnest.
- **Placed by its ink.** Each distance is from the trim to the nearest edge of the ink: one from the spine, and one from the
  other three edges. The book's settings keep one figure for those three; the theme can hold each.
- **Mirrored.** The distance from the spine is on the left of a right-hand page and on the right of a left-hand one.
- **Defaults:** 0.625 in from the spine (the house rule in [print rules](print-rules.md#house-rules)) and 0.375 in from the
  other edges, which is KDP's least with bleed.
- **On every page,** blank ones too unless turned off for them. Page numbers on blank pages have their own switch, as before.

## Part pages

A Part's title page carries the book's frame, none, or a drawn style of its own, whether or not the other pages have one. A
style of its own shares the thickness and the distances. **Where it needs more room than the book's margins give, only that
page's margins widen,** so the running text is set exactly as without it, and an inside margin the author set is no obstacle.
The blank page that may follow a Part is an ordinary blank page.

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
- **Lines are at least 0.75 pt, in artwork too.** The owner chose on 2 December 2026 that thinner frame lines are thickened to
  KDP's least, and that there is to be no way of keeping them thin by making a picture of them. For a drawing, Press can read
  each line and thicken it. **A drawing supplied already as a picture has no lines Press can read**, so the artwork step has
  to settle what it asks of one.

## In the window

*Page frame* is a group on the *Interior* tab: the style, and once there is one, its line's thickness, its distance from the
spine and from the other edges, and whether blank pages carry it. A choice KDP won't take is refused beside the settings.
After a build, the summary says when the frame set the inside margin rather than the page count. Choosing a book theme sets
the frame too, since a frame is part of the design.

## How it's tested

`test/frame.test.cjs` builds made-up books and reads every page of the finished file: the frame where it was set, mirrored,
the words clear of it, and every check passing. The window test chooses a frame, is refused a distance KDP won't take, saves
the file and reads the lines in it. The theme and layout tests open the group with the others. CI also compares a framed book
line for line across Windows, Mac and Linux.

**1.1's own test, that a framed book passes KDP's previewer with no warning about content near the edge, can't be run
here.** It needs the owner's KDP account.
