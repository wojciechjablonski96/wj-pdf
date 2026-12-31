---
title: Limits
description: What is not there yet, what to know before you choose the viewer, and which browsers were tried.
---

## Not there yet

| What                                                                              | When it is planned |
| :-------------------------------------------------------------------------------- | :----------------- |
| Headings, lists, tables and descriptions of pictures, for screen readers          | 0.2                |
| Notes of the reader over the pages, in layers that can be saved and applied again | 0.3                |
| Printing, forms, two pages side by side, attachments, properties of the file      | 0.4                |
| Server-side rendering, texts written from right to left in selection and search   | 1.0                |

The [plan](https://github.com/wojciechjablonski96/wj-pdf/blob/main/docs/wj-pdf-plan.md) has the details. It can change.

- **Printing.** The browser prints only the pages that are near the window. Offer the [download](../../document/download/) instead.
- **Forms** are drawn as they are in the file, and cannot be filled in.
- **What a file can do by itself**, such as scripts and links that give commands to the viewer, does not run, and will not.

## Selecting and copying

- A selection can go over many pages, and the first 50 are copied.
- `Ctrl+A` selects the whole document, and all of it is copied, when the focus is in the viewer. Elsewhere in your app it is the browser's, and has only the pages near the window.
- The copy is plain text. A scanned page is a picture: it has no text to select.

[Links and text](../../reading/links-and-text/) has the rest.

## Memory

- A [download](../../document/download/) needs about three times the size of the file for a moment.
- An image that declares more than 600 million pixels is left out, and the rest of the page is drawn. A sheet of 841 by 1189 mm scanned at 600 dots an inch has 558 million.
- This is not a limit to the memory that a file can take: masks, JPEG images larger than they declare, or many images together can take more. **A file made to do harm** can use about 1 GB for its links alone.
- When a file makes the worker of pdf.js crash, some workers can stay in memory until the page is loaded again
  ([issue 36](https://github.com/wojciechjablonski96/wj-pdf/issues/36)).

## Page and zoom

- With `'page-fit'`, when several short pages at the end of a document are in the window together, the scroll can stop with `page` before the last one. `goTo()` and `page` still reach it.
- The same `src` again changes nothing. To open a document again, close it first: see [Errors](../../document/errors/#open-it-again).

## Content Security Policy

The policy of the app needs `'unsafe-inline'` for the styles, not for the scripts: see [the policy](../policy/).

## Browsers

The aim is the last two versions of Chrome, Edge, Firefox and Safari, on iOS too. What was tried is less than that:

| Browser                          | How it was tried                                                     |
| :------------------------------- | :------------------------------------------------------------------- |
| Chromium, Firefox, WebKit        | Automatic tests at every change, on Linux                            |
| Chrome 159, Edge 159, Firefox 162 | The prototype, by hand and with measures, on Windows 11              |
| Safari on a Mac                  | Never. WebKit is its engine, but not the whole of it                 |
| iPhone and iPad                  | Not yet. The first release waits for it                              |
| Chrome on Android                | Never                                                                |

- Full screen is not possible on an iPhone, which allows it only for videos. The toolbar does not show the command there.
- Selecting, scrolling and zooming with the fingers were not tried on a real screen.
