---
title: What it is
description: What wj-pdf does, what it is made of, and how stable it is.
---

`@wojciechjablonski/pdf-viewer-angular` is a component that shows a PDF inside an Angular app. The reader scrolls, zooms, turns the pages,
follows links and the outline, searches, selects and copies the text, highlights, draws and writes on the pages, and downloads the file. A toolbar and a side panel, with the thumbnails and the outline, are there for the apps that want them.

[pdf.js](https://github.com/mozilla/pdf.js), of Mozilla, reads the file and draws its pages. All the rest is ours: there is no iframe and none of the viewer that comes with pdf.js, so the
page, the zoom, the look and the commands belong to your app.

- **The state is in signals.** The page, the zoom and the rotation are bound both ways. What the viewer knows, such as the number of pages, is a signal to read.
- **Only the pages near the window are in the DOM**, so a document of hundreds of pages opens as one of ten.
- **Pages are drawn in a worker**, where the browser allows it, and the app stays quick while they are.
- **It adds one dependency**, `pdfjs-dist`, which your app installs and serves.

[Install it](../install/) and show a document. [Limits](../limits/) is worth reading before you choose it.

## Versions

| What      | Which                                                                     |
| :-------- | :------------------------------------------------------------------------ |
| Angular   | 22.2 or later, in version 22                                               |
| pdf.js    | `pdfjs-dist` 6.5.438 or later, in version 6                               |
| Browsers  | See [Limits](../limits/#browsers)                                         |

## Stability

Nothing is published on npm yet. The first version will be 1.0, when the viewer is finished: until then **names and behaviour can change**, and this guide follows them.
From 1.0 only a new major version will break your code.

What is public is in the [reference](../../reference/), and nothing else is: the classes and the elements inside the components can change at any time.
