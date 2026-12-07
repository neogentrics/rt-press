# Setting the interior

These settings are on the **Interior** tab, beside your pages. The ones changed less often are in groups that open: **Fonts and text**, **Chapter openers and running heads**, **Page frame**, **House rules** and **Pages, page turns and margins**. The groups you leave open stay open next time.

## The book you're printing

- **Edition**: paperback or hardcover.
- **Trim size**: the size of the finished page. The sizes KDP prints are listed. A paperback can also take **Custom size…**, 4 to 8.5 in wide and 6 to 11.69 in tall. A size wider than 6.12 in or taller than 9 in costs more to print.
- **Paper and ink**: only the papers KDP offers for that trim are listed, with their page limits. KDP publishes no page limits for a custom size, so RT Press holds one to the limits of the smallest listed size that is at least as wide and as tall, and says so. KDP's previewer has the last word.
- **Bleed**: turn it on if anything in your book reaches the edge of the page. RT Press adds 0.125 in on the top, bottom and outside edges, and none at the spine.

## The book theme

A **book theme** is the design of your printed pages. It has nothing to do with the window's colours. Choose one under **Book theme**:

- **Classic**: Garamond, centred titles in capitals and a drop cap. No running heads.
- **Inscription**: a Palatino-style text under carved capitals, with "Chapter One" and a diamond between scenes.
- **Literary**: Baskerville with display titles and italic running heads.
- **Modern**: a clear serif under sans titles on the left, numbered chapters and the chapter in the running head.
- **Plain**: one quiet serif, no drop cap and no running heads.

Choosing a theme fills in the settings below. Change any of them, then use **Save as my theme…** to keep the design under a name of your own, for any book. Changing or deleting a theme never changes a book you have already set.

Once pages are showing, a change shows in them in a moment. That quick preview doesn't mend page turns or check the file: **Build the Interior** does.

## Type, margins and page count

These are in **Fonts and text** and **Pages, page turns and margins**, apart from the openers' own group.

- **Body font**, **title font** and **subtitle font** can be any that comes with RT Press, or one on your computer that allows being put in a PDF. The large first letter of a chapter goes with the titles. Ornaments are set in Noto Sans Symbols 2.
- If a book asks for Book Antiqua, Felix Titling or Segoe UI Symbol and your computer hasn't it, or it can't be put in a PDF, RT Press sets the book in an open stand-in (TeX Gyre Pagella, Cinzel or Noto Sans Symbols 2) and says so after the build.
- If a font lacks a character or a style your book uses, the build stops and names it and where it is. Nothing is taken from another font.
- **Body text** and **line spacing** set the size of the type.
- **Page numbers** go on the outside edge or in the middle, with dashes round them if you like.
- **Scene break** is what stands between two scenes.
- **Drop cap**, **title page** and **contents page** can each be turned on or off.
- **Chapter openers and running heads** holds what stands above a chapter's title (nothing, its number, Roman numerals, "Chapter 1" or "Chapter One"; numbers in words are English only), where titles stand and how big they are, the space round them, a mark under them, and the **running heads**: your name on left-hand pages and the book's title or the chapter's on right-hand pages. No head is printed on a chapter's first page, a part's page or a blank page.
- A chapter's heading, a scene break and a document inside the story each take a whole number of lines, so full pages end on the same line.
- **Inside margin** is the one at the spine. Left empty, it comes from the page count: what KDP asks the binding of that many pages to have, and 0.375 in more. A book of 151 to 300 pages gets 0.875 in. You can set your own; a build then fails its check if it is narrower than KDP allows. The other margins are 0.625 in outside, 0.8 in at the top and 0.9 in at the bottom.
- **Pin the page count** keeps a published page count, so an existing cover still fits. RT Press adds blank pages to reach it, and says so if the book is too long.

## Page frame

**Frame** draws lines round every page: **One line**, **Two lines** or **Corners**, or **None**. Left-hand and right-hand pages mirror each other.

- **Line thickness** is in points. 0.75 pt is the thinnest KDP prints.
- **From the spine** and **From other edges** run from the edge of the finished page to the frame. With bleed, KDP keeps everything at least 0.375 in from the edge; without it, 0.25 in. In a thick book the frame stands as far from the spine as KDP asks, even if you chose less.
- **The margins widen where the words need room.** The build says when the frame has set the inside margin. An inside margin you set yourself is left as it is, and the build says how much the frame needs.
- **On Part pages** gives a Part's title page the same frame as the others, none, or a style of its own, even in a book with no frame elsewhere. Its thickness and distances are the ones set here. Where it needs more room than the book's margins give, only the Part's page changes.
- **Frame on blank pages** can be turned off. Page numbers on blank pages are a house rule of their own.

- **Your drawing…** frames the pages with an SVG drawing of your own, for the whole book, Part pages or both. It is placed between the distances you set and stretched to fit them, so draw it close to the shape of your page, and leave the middle clear. The words keep inside the clear space.
- **Mirror the drawing on left-hand pages** can be turned off, for a drawing that mustn't read backwards.

Press draws your drawing in solid black, and makes sure nothing in it is thinner than KDP's 0.75 pt: thinner lines are drawn at 0.75 pt, and filled shapes may come out a little bolder. It refuses what it can't check, and says why: pictures (PNG, JPEG, or a picture inside the drawing), lettering that is still text (turn it into shapes first), gradients, masks, dashed lines and white shapes laid over black ones.

A frame is part of the book's design, so choosing a book theme sets it too. The themes that come with RT Press have none; your drawing stays with the book, to be chosen again.

## Ornaments of your own

An SVG drawing can stand in three places. Tick the box, choose the file and set its width.

- **At a scene break,** in place of the characters. It is no taller than four lines of text.
- **Under a chapter's title,** in place of the mark made of characters. It is no taller than eight lines.
- **On Part pages,** under the title. It is no taller than two fifths of the page between its top and bottom margins. If there isn't room under a title, the build stops and says so; make the drawing narrower.

The drawing keeps its own shape, and comes out narrower than you asked if it would be too tall or wider than the text. It is drawn in black with no line thinner than 0.75 pt, and the same things are refused as for a frame.

## House rules

Each is its own switch, and all are on to begin with:

- **Every title starts on a right-hand page**, with a blank page before it when needed.
- **End on a blank page, with an even page count.**
- **Page numbers on blank pages.**
- **A dash never starts a line.** Only the setting changes; your words don't.
- **Break words at line ends (hyphenation)**, by the book's language.

## The book's language

**Book language**, on the **Book** tab, sets how words break at line ends, which quotation marks your straight quotes become (for example “ ” in English, „ “ in German and « » in French), and the words RT Press prints itself, such as "Chapter" and the contents page's heading. Quotes you typed as curly marks are left as you typed them.
