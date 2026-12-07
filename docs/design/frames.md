# Page frames

The design for 1.1's page frames ([roadmap](../../ROADMAP.md#v11--page-frames-and-ornaments)). **Built so far:** frames drawn
from lines, and frames from an author's own drawing, chosen on the *Interior* tab under *Page frame*, with a frame of their
own for Part pages if wanted; and ornaments from a drawing, at scene breaks, under chapter titles and on Part pages.
*Customize Theme*, the rest of 1.1, is about the window and has [a page of its own](customize-theme.md).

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
check, so a page whose only marks, apart from its number, are the frame's still counts as blank. A frame of lines is known by
its unfilled lines keeping within 1.75 in of an edge. A frame that widens the bottom margin lifts the page number, and the
checks look for it up to that margin.

## A drawing of your own

✅ **Drawings only (SVG), the owner's choice,** passed on by the planning session on 4 December 2026. It follows from his
rule of 2 December that every frame line is at least 0.75 pt: Press can't read the lines in a picture, so it can't thicken
them. Anything it can't thicken is refused with a plain message.

**Press doesn't put the file in the book. It reads the shapes and draws them again** (`src/main/artwork`), so that it sees
every line. No picture goes into the PDF, and so none the size of the page, which KDP's previewer has been found to treat as
reaching into the margins.

- **What it reads:** paths, boxes, circles, ovals, lines and many-sided shapes; groups, copies (`use`), transforms, and the
  plain style sheets drawing programs write.
- **What it refuses:** anything that isn't an SVG drawing; a picture inside one; lettering as text (turn it into shapes);
  gradients and patterns; clipping, masks, filters and arrowheads; dashed lines; white shapes over ink; marks in the middle of
  the page; and anything else it doesn't draw. Nothing is left out quietly.
- **Black.** Every colour but white is drawn in solid black. White over bare paper, such as a sheet behind the drawing, is
  the paper itself and is left out.
- **At least 0.75 pt.** A thinner line is drawn at 0.75 pt. A filled shape gets a 0.75 pt line round it, unless it is an
  upright box or oval already that wide, since Press doesn't measure how thin an odd shape is somewhere. **So most filled
  shapes come out 0.375 pt fatter all round, thick ones too.** Small lettering turned into shapes will look bolder.
- **Placed by its ink,** which fills the rectangle between the distances from the edges. A drawing whose shape differs is
  **stretched** to fit, so draw it near the shape of the page.
- **Mirrored on left-hand pages,** unless turned off. A drawing with lettering in it would read backwards mirrored.
- **Room for the words** is the largest rectangle round the middle of the page that no ink of the drawing reaches, found to
  within 1.5 pt. Running heads and page numbers stay inside it too. Ornaments in the corners therefore cost room above and
  below rather than at the sides.
- **How much:** up to 300 KB, 500 shapes and 4,000 steps of path, since it is drawn again on every page.
- **Kept** in the book's project, and in a book theme saved from it. Choosing a theme with no drawing leaves yours in the
  book, unused. The line thickness setting doesn't apply to a drawing; its lines are its own.

The checks read the finished file as they read any other. A blank page that carries only the frame and its number is still
counted as blank: for a drawing, that means nothing on it comes into the room the drawing leaves.

## Ornaments from a drawing

An ornament can be an SVG drawing of the author's own in three places. The same reading, refusals, black ink and 0.75 pt
least apply as for a frame. An ornament from a font is what it was in 1.0: the characters typed under *Scene break* or as
the mark under a chapter's title.

| Where | Takes the place of | Width | Tallest |
|---|---|---|---|
| At a scene break | the characters of the break | 0.25 to 4 in, 1 in to begin with | 4 lines of text |
| Under a chapter's title | the mark made of characters | 0.25 to 4 in, 1 in to begin with | 8 lines of text |
| On a Part's title page, under the title | nothing: it is extra | 0.25 to 6 in, 2 in to begin with | 0.4 of the height between the margins |

- **Its own shape is kept.** It is set at the width asked for, narrower where the text is narrower than that or the drawing
  would stand taller than its place allows. Nothing is stretched or mirrored.
- **Whole lines.** At a scene break and under a chapter's title it takes a whole number of lines, as the characters did, so
  full pages still end on the same line.
- **On a Part's page** it stands in what is left under the title. Where there isn't room, the build stops and says to make
  the drawing narrower. That message comes from the typesetter and is in English whatever the window's language. A Part
  title long enough to run onto a second page by itself isn't caught; it wasn't before either.
- **Part of the design,** like a frame: a book theme saved from the book keeps its drawings.

## In the window

*Page frame* is a group on the *Interior* tab: the style, and once there is one, its line's thickness, its distance from the
spine and from the other edges, and whether blank pages carry it. *Your drawing…* asks for the file at once, and then shows
its name, a button to choose another, and whether to mirror it. A choice KDP won't take is refused beside the settings.
After a build, the summary says when the frame set the inside margin rather than the page count. Choosing a book theme sets
the frame too, since a frame is part of the design.

Each ornament is a box to tick beside the thing it decorates (*Scene break*, the mark under a title, *A drawing on Part
pages*). Ticking it asks for the file, and then shows its name, a button to choose another, and the width.

## How it's tested

`test/frame.test.cjs` and `test/art-frame.test.cjs` build made-up books and read every page of the finished file: the frame
where it was set, mirrored, the words clear of it, no line under 0.75 pt, every check passing, and each ornament in its
place at its width. The drawings used are made up for the tests (`test/fixtures/art`). The window test chooses a frame, is
refused a distance KDP won't take, saves the file and reads the lines in it, and ticks the ornaments. The theme and layout
tests open the group with the others. CI also compares two framed books (lines, and a drawing with ornaments) line for line
across Windows, Mac and Linux. That compares where the text falls, not the drawings' own shapes.

**1.1's own test, that a framed book passes KDP's previewer with no warning about content near the edge, can't be run
here.** It needs the owner's KDP account.
