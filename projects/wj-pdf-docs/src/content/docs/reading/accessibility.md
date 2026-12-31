---
title: Accessibility
description: What the keyboard does in the viewer, what a screen reader is told, and what your app has to give.
---

## What your app gives

- **A name for the document**, with `label`. Without it a screen reader says "PDF document", and two viewers in one page have the same name.

  ```html
  <wj-pdf-viewer src="/report.pdf" label="Report of 2026" />
  ```

- **The language.** The names and the messages of the viewer are among its [texts](../../toolbar/ready/#texts), in English when the app gives no others.
- **Colours that can be read**, when you change those of the [look](../../look/colours/).

## With the keyboard

| Key                                                  | What it does                                                                                      |
| :--------------------------------------------------- | :------------------------------------------------------------------------------------------------ |
| `Tab`                                                | Reaches the document, then the first link in the window or after it, then the links that follow   |
| `Enter` on a link                                    | Follows it. After a link inside the document, `Tab` and the arrows go on from the page where it leads |
| `Ctrl+A`, or `Cmd+A` on a Mac                        | Selects the whole document, when the focus is in it. A [copy](../links-and-text/#selecting-and-copying) then has all its pages |
| The arrows, `Page Up`, `Page Down`, `Home`, `End`    | Scroll the document, when the focus is in it. [One page at a time](../page-and-zoom/#one-page-at-a-time), all but the arrows up and down also turn the page |

- Safari on a Mac reaches the links with `Option` and `Tab`, or with `Tab` alone when its setting to highlight each item is on.
- After the last link of the pages near the window, `Tab` leaves the viewer, even when a page further on has more links.
- The focus moves to another page only after a link in a page, and with `back()` when it is in the pages. `goTo()`, the toolbar, the search, the outline and the thumbnails leave it where it is. The panel of the notes gives it to the note that the reader chose.
- The [toolbar](../../toolbar/ready/), the [outline](../outline/), the [thumbnails](../thumbnails/) and the [panel of the notes](../notes/#the-panel-of-the-notes) have keys of their own.

## With a screen reader

- The document and each of its pages are regions with a name: "Report of 2026", "Page 3 of 120".
- The text of a page is there while the page is near the window, in the order that a tagged file declares, or else in the one in which it is written.
- **Headings, lists, tables, quotes and the descriptions of the pictures are told when the file is tagged**, that is when it says what its parts are. A program that writes documents often has an option for it, such as "Document structure tags for accessibility" in Word. The viewer invents nothing: without tags there is only the text.
- A part in another language is read in its own, when a tagged file says which it is.
- What a tagged file marks as decoration, such as a number at the foot of each page, is not read.
- A link has the name that the file gives it, or the words that it covers. One without either is called "Page 12", or by its address. In a tagged file it is read in its sentence, in the others after the text of its page.
- A page that cannot be drawn says "This page cannot be shown". An app that shows a message of its own, at `pageFailed`, can take it away with an empty text, `pageNotShown: ''`.
- A scanned page is a picture, without text to read.
- A copy of the whole document says when it begins and when it is ready, and how many pages have no text in it.
- In the [presentation](../presentation/) there are three buttons before the document: the page before, the next, and the end. `Tab` never goes to the app behind it.
- Only the pages near the window are there. The [outline](../outline/), the [thumbnails](../thumbnails/) and the field of the page lead to the others.
- After a link inside the document, reading goes on from the top of the page where it leads.
- A page with more than 5,000 parts has only its text. When the structure of a page does not come in 30 seconds, or is far too large, the pages after it have only their text too.

## What was tried

The automatic tests check, in Chromium, Firefox and WebKit, the way of the keyboard, the names, the parts of a tagged document, and the contrast of the texts in the default look, with [axe](https://github.com/dequelabs/axe-core). No one has tried the viewer with a real screen
reader yet.
