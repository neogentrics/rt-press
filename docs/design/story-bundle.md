---
title: The Story Tracker bundle
subtitle: What RT Press expects when a finished book is wrapped up and handed over
date: 2026-12-15
tags: [rtbook, story-tracker, handoff]
---

# The Story Tracker bundle

When a book is finished, RT Story Tracker wraps it into one file for RT Press. Press then fixes the layout, the order and
the design. This page is the contract between the two apps.

The bundle is the [.rtbook file](rtbook.md) Story Tracker already writes, plain or locked with a password, with one optional
object added to `book.json`: **`bundle`**. A file without it opens exactly as it does today, and a Press from before this
ignores it. `format` stays `1`.

## The shape

```json
{
  "format": 1,
  "id": "the book's id",
  "title": "The Book's Title",
  "details": { "author": "", "dedication": "", "acknowledgements": "", "aboutAuthor": "", "alsoBy": "", "connect": "" },
  "sections": [
    { "type": "chapter", "id": "…", "title": "…", "role": "prologue", "document": {} },
    { "type": "part",    "id": "…", "title": "Part One" },
    { "type": "chapter", "id": "…", "title": "…", "document": {} },
    { "type": "chapter", "id": "…", "title": "…", "role": "epilogue", "document": {} }
  ],
  "bundle": {
    "version": 1,
    "front": ["copyright", "dedication"],
    "back": ["acknowledgements", "about-author", "also-by", "stay-connected"],
    "partPages": true,
    "layout": {
      "edition": "paperback",
      "trim": { "width_in": 5.5, "height_in": 8.5 },
      "paper": "black-cream",
      "bleed": false,
      "bookTheme": "classic",
      "chaptersStart": "right",
      "sceneBreak": "* * *",
      "titlePage": true,
      "contents": true
    }
  }
}
```

## What Press does with each part

| What | Where it is said | What Press does |
|---|---|---|
| Parts and chapters, and their order | `sections`, in reading order | Sets them in that order. Press never re-sorts |
| Where a part page goes | A `part` section, directly before the first chapter of the part | A part title page there |
| No part pages at all | `partPages: false` | Leaves the part sections out. The chapters run on |
| Prologue, epilogue | `role: "prologue"` or `"epilogue"` on a chapter | Set like a chapter, with no chapter number |
| Front matter, in order | `front` | The named pages, in that order, before the story. A page not named in either list is left out. No list means the usual order |
| Back matter, in order | `back` | The same, after the story. Acknowledgements can go in either |
| The words of those pages | `details` | As in [.rtbook](rtbook.md#the-details). A page with no words is not made |
| Scene breaks, where they are | A `horizontalRule` in a chapter's document | A scene break there |
| Scene breaks, how they look | `layout.sceneBreak`, 1 to 20 characters | Printed between scenes |
| In-story documents | A `blockquote` with `attrs.kind: "document"` | Set apart as a letter, a log or a sign |
| Edition, size, paper, bleed | `layout.edition`, `trim`, `paper`, `bleed` | Chosen on the Interior tab, if KDP prints that combination |
| Design | `layout.bookTheme`: `classic` or another of Press's book themes | That theme's fonts and spacing |
| Where chapters start | `layout.chaptersStart`: `right` or `next` | *Titles on right-hand pages* on or off |
| Title page, contents | `layout.titlePage`, `layout.contents` | Press makes them itself, or doesn't |

The names in `front` and `back` are `copyright`, `dedication`, `acknowledgements`, `about-author`, `also-by` and
`stay-connected`. A name Press doesn't know is passed over.

## Rules

- **Layout choices are for a book that is new to Press.** The same book sent again (same `id`) refreshes the words, the order
  and the pages, and keeps what the person has since chosen in Press.
- **All of `layout` is used or none of it.** If the combination is not one KDP prints, or the book theme isn't here, Press keeps
  its own choices, opens the book anyway and says so.
- **A `bundle.version` Press doesn't know is not guessed at.** The book opens without it, with a notice.
- **A locked file is decrypted in memory only**, after the person types the password, and is not deleted. A plain file is
  deleted once the book is safe in Press's encrypted project, as before.
- **A locked file is opened by the person:** *File → Open a Book File*, a double-click, or Story Tracker starting Press with
  the path. Over App Link's `open_document` it is refused, because there the sender is waiting and nobody may be at the screen.

## What Story Tracker asks before it sends

In this order. Each has an answer already filled in, so a person who doesn't care presses *Continue* four times.

1. **Chapter order.** *Is this the order of the book?* The outline, with parts, draggable. Mark a chapter as prologue or
   epilogue. Untick anything that stays behind.
2. **Part pages.** *Give each part its own title page?* Yes by default. Not asked if the book has no parts.
3. **Front and back.** *Which pages go before the story, and which after?* Two short lists of the pages that have words,
   draggable between and within them.
4. **Layout.** *What size is the book, on what paper, in which design?* Or *Decide in RT Press*, the default, which sends no
   `layout`.

Then the **order of operations**, with nothing asked until the last step:

1. Check the book: it has chapters, none is empty, an author is set.
2. Show the summary: title, chapters, words, cover or no cover.
3. Ask *Protect this file with a password?*
4. Write the whole file to a temporary name and rename it into place.
5. Open it in RT Press, or say where it was saved.

## Not in version 1

Epigraphs, footnotes, verse, tables and pictures inside chapters: Press can't set them yet. A cover wrap's blurb and art:
those are made on Press's Cover tab.
