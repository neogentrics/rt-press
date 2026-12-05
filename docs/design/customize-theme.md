# Customize Theme

The design for 1.1's *Customize Theme* ([roadmap](../../ROADMAP.md#v11--page-frames-and-ornaments)): a person's own colours
and fonts for the window, which work with every look. These are the window's colours. A book's pages are designed by its
book theme and are never touched, and the page preview stays white.

## In the window

*Customize colours & fonts…* on the theme button, *Customize Theme…* in *Preferences → Appearance* and in the *View* menu.
The dialog is RT Markdown Reader's, with its words and its swatches (`brand.js`): **Accent colour**, **Panel colour** and
**Background colour**, each with the suite's swatches or any colour; **Text font** and **Heading font**; and *Reset to
default*. Every change takes effect at once.

- **The accent** is the colour of filled buttons, exactly, and of the accent on the panels.
- **The panel colour** is the toolbar and the side panel. `brand.js` works out their words so that they read.
- **The background** is the desk the pages lie on.
- **High Contrast keeps its own colours.** Fonts apply there too.
- **Left out:** Reader's *Code font* and *Brand stylesheet*, which style a document written in Markdown. Press has no such
  page. *Typeface* isn't built.

It works on the suite's themes, so a copy of Press with no usable themes doesn't offer it.

## What is refused

✅ A theme that fails contrast is refused, as the roadmap asks. Text has to read at 4.5 to 1 under Solid, Metallic and
Glass alike, and both looks lay light and shade over a panel. Colours and accents are worked out by `brand.js` to read on
the flat colour; what a look takes away has to be spare. Measured in the real window on 4 December 2026:

| On a panel of your own | White words | Black words |
|---|---|---|
| Held under every look | 6.4 to 1 and up | 5.03 to 1 and up |
| Fell short under a look | 5.74 to 1 and under | 4.81 to 1 and under |

So **a panel colour is refused unless white words read on it at 6.5 to 1, or black words at 5.3 to 1**, whichever ink
`brand.js` writes. In practice mid greys and mid-strength colours are refused as panels; the suite's panel swatches all
pass. No accent and no background colour is refused.

To get that far, Press adds a little CSS of its own (`src/shared/custom-theme.js`); the shared files aren't edited:

- With a panel colour, under Metallic or Glass the quieter words on the panels are written as strongly as the rest.
- An accent with less than 5.5 to 1 to spare, such as the green swatch, keeps its colour exactly but loses the gloss on main
  buttons.
- With a background colour, Glass's sheets and dialogs are solid, with the sheen kept. Seen through, they took the colour
  behind them, and words fell to about 4 to 1.

## Your own themes

The roadmap says a theme made here or loaded from a file is kept once in the suite's shared folder, so that every app can
offer it. Under *Your own themes*, **Save this theme** keeps the colours and fonts under a name, **Load a theme file…** keeps
one from a file and puts it on, and **Use** and **Delete this theme** work on those saved. These words are Press's; Reader
has none for this yet.

**⚠️ Where they are kept, and what a file holds, are Press's proposal. The suite hasn't settled either, and no other app
reads them yet.** Both can still change before 1.1 is released.

- **Where:** a `themes` folder in the App Link folder, beside `installed`, one file for each theme.
- **What:** data only, at most 4 KB. Colours are written `#rrggbb`; every key but `kind`, `format` and `name` may be left
  out, and at least one has to be there.

```json
{
  "kind": "recon-towers-theme",
  "format": 1,
  "name": "Harbour",
  "accent": "#c2255c",
  "panel": "#12355b",
  "background": "#0f2a43",
  "bodyFont": "Georgia",
  "headingFont": "Inter",
  "codeFont": "Consolas"
}
```

- **Refused:** anything else in the file (a stylesheet above all), a colour or font name written wrong, and a panel colour
  that can't be read.
- Any program running as the same person can write in that folder, so Press reads each file as a stranger's. One that
  doesn't pass is passed over, and Press never changes or deletes it.
- Loading a file never replaces a theme: a second one of the same name takes a number after it. Saving under a name already
  used saves that theme again.
- A chosen theme is copied into Press's settings, so deleting its file elsewhere changes nothing on the window.

## How it's tested

`test/custom-theme.test.cjs` covers what is kept and refused, the file and the folder. `test/e2e/theme.e2e.cjs` goes through
the dialog in the real window and measures its real text in three sets of colours at the edge of what Press takes, under
all three looks, in Paper, Night and Blue. **The other twenty-three themes aren't measured with colours of one's own.** What
those colours replace is the same in every theme, but that is reasoning, not a measurement.
