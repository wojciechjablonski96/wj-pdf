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
| The arrows, `Page Up`, `Page Down`, `Home`, `End`    | Scroll the document, when the focus is in it                                                      |

- Safari on a Mac reaches the links with `Option` and `Tab`, or with `Tab` alone when its setting to highlight each item is on.
- After the last link of the pages near the window, `Tab` leaves the viewer, even when a page further on has more links.
- The focus moves to another page only after a link in a page. `goTo()`, the toolbar, the search, the outline and the thumbnails leave it where it is.
- The [toolbar](../../toolbar/ready/), the [outline](../outline/) and the [thumbnails](../thumbnails/) have keys of their own.

## With a screen reader

- The document and each of its pages are regions with a name: "Report of 2026", "Page 3 of 120".
- The text of a page is there while the page is near the window, and in the order in which the file has it. **Headings, lists, tables and the descriptions of the pictures are not told yet**, also when the file has them.
- A link has the name that the file gives it, or the words that it covers. One without either is called "Page 12", or by its address.
- A page that cannot be drawn says "This page cannot be shown". An app that shows a message of its own, at `pageFailed`, can take it away with an empty text, `pageNotShown: ''`.
- A scanned page is a picture, without text to read.

## What was tried

The automatic tests check, in Chromium, Firefox and WebKit, the way of the keyboard, the names, and the contrast of the texts in the default look, the last two with [axe](https://github.com/dequelabs/axe-core). No one has tried the viewer with a real screen
reader yet.
