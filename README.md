<div align="center">

<img src="assets/banner.svg" alt="wj-pdf: a PDF viewer for Angular. Angular signals, no iframe, notes in layers." width="100%">

[![CI](https://github.com/wojciechjablonski96/wj-pdf/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/wojciechjablonski96/wj-pdf/actions/workflows/ci.yml)
![Angular 22](https://img.shields.io/badge/Angular-22-0F0F11?logo=angular&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![WCAG 2.2 AA is the aim](https://img.shields.io/badge/aim-WCAG%202.2%20AA-2b5bb5)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue)](LICENSE)

**Read, search, select, highlight, draw and write on a PDF, in an Angular component.**<br>
[pdf.js](https://github.com/mozilla/pdf.js) reads the file. The page, the look and the state belong to your app.

[Quick start](#quick-start) · [Features](#features) · [Guides and live examples](https://wojciechjablonski96.github.io/wj-pdf/) · [Plan](docs/wj-pdf-plan.md)

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/overview-dark.png">
  <img src="assets/overview-light.png" alt="A document with its thumbnails on the left. On the page a sentence is highlighted, the title has a ring drawn round it, and a note is written beside it." width="100%">
</picture>

> [!NOTE]
> The package is not on npm yet: the first version will be 1.0, when the viewer is finished. Until then names and behaviour can change. [Status](#status) says what is there and what was tried.

## Why wj-pdf

- 🅰️ **Made for Angular.** The page, the zoom and the rotation are signals, bound both ways. No zone.js, and no iframe with a
  viewer of others inside.
- 📄 **Long documents.** Only the pages near the window are in the DOM, and they are drawn in a worker where the browser
  allows it.
- 🖍️ **Notes that are yours.** Highlights, drawings and texts, in layers. Save them as data, put them back later, or download a
  PDF that has them inside.
- 🎛️ **Driven by your app.** Hide the commands you do not want, change any text, or leave our toolbar out and write your own: what
  it does, the public API does too.
- ⌨️ **Keyboard and screen readers.** The headings, lists and tables of a tagged file reach the screen reader. axe checks the
  viewer and the toolbar in every build.
- 🎨 **Your look.** CSS custom properties, light and dark, and a theme for Angular Material. The texts are in English and in
  Italian, and any of them can be replaced.

## A closer look

<table>
<tr>
<td width="50%">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/notes-dark.png">
  <img src="assets/notes-light.png" alt="A page of coloured polygons, with a red ring drawn by hand round the pentagon." width="100%">
</picture>

**Notes** with a highlighter, a pen and a text tool, with undo and redo. The app chooses which of them it offers.

</td>
<td width="50%">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/search-dark.png">
  <img src="assets/search-light.png" alt="The search bar found 20 results, which are marked on the page." width="100%">
</picture>

**Search** in the whole document, with every result marked.

</td>
</tr>
<tr>
<td width="50%">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/panel-dark.png">
  <img src="assets/panel-light.png" alt="A panel beside the page lists the chapters of the document." width="100%">
</picture>

**A side panel** with the thumbnails and the outline.

</td>
<td width="50%">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/look-dark.png">
  <img src="assets/look-light.png" alt="The same viewer with a green toolbar." width="100%">
</picture>

**Your colours**, with a few CSS properties.

</td>
</tr>
</table>

## Quick start

When the package is on npm, install it with pdf.js (Angular 22, from 22.2):

```sh
npm install @wojciechjablonski/pdf-viewer-angular pdfjs-dist@6
```

Serve the files of pdf.js with your app. In `angular.json`, add this to the `assets` of the `build` target:

```json
{
  "glob": "{build/pdf.worker.min.mjs,build/pdf.renderer.min.mjs,cmaps/*,standard_fonts/*,wasm/*,iccs/*}",
  "input": "node_modules/pdfjs-dist",
  "output": "pdfjs"
}
```

Say where they are, once for the whole app:

```ts
import { provideWjPdf } from '@wojciechjablonski/pdf-viewer-angular';

bootstrapApplication(App, { providers: [provideWjPdf({ assets: '/pdfjs/' })] });
```

Then show a document, with the toolbar or without it. The viewer has no height of its own: your app gives it.

```ts
import { Component, signal } from '@angular/core';
import { WjPdfToolbar, WjPdfViewer } from '@wojciechjablonski/pdf-viewer-angular';

@Component({
  selector: 'app-report',
  imports: [WjPdfToolbar, WjPdfViewer],
  template: `
    <wj-pdf-toolbar [viewer]="viewer" [commands]="{ notes: true }" />
    <wj-pdf-viewer #viewer src="/report.pdf" label="The report of 2026" [(page)]="page" />
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      height: 100vh;
    }
    wj-pdf-viewer {
      flex: 1;
      min-height: 0;
    }
  `,
})
export class Report {
  protected readonly page = signal(1);
}
```

`notes` shows the tools for the notes, which are hidden until the app asks for them:
[Notes](https://wojciechjablonski96.github.io/wj-pdf/reading/notes/) says how to save what the reader adds.
[Install](https://wojciechjablonski96.github.io/wj-pdf/start/install/) says what to look at when nothing is seen, and
[Content Security Policy](https://wojciechjablonski96.github.io/wj-pdf/start/policy/) which policy the viewer needs.

## Features

|                  |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **The document** | [from an address or from bytes](https://wojciechjablonski96.github.io/wj-pdf/document/source/), [with a password](https://wojciechjablonski96.github.io/wj-pdf/document/password/), [errors](https://wojciechjablonski96.github.io/wj-pdf/document/errors/), [download](https://wojciechjablonski96.github.io/wj-pdf/document/download/), [print](https://wojciechjablonski96.github.io/wj-pdf/document/print/), [properties and signatures](https://wojciechjablonski96.github.io/wj-pdf/document/properties/), [attachments](https://wojciechjablonski96.github.io/wj-pdf/document/attachments/), [layers](https://wojciechjablonski96.github.io/wj-pdf/document/layers/)                                                                                                                                                                          |
| **Reading**      | [page and zoom](https://wojciechjablonski96.github.io/wj-pdf/reading/page-and-zoom/), [a place to come back to](https://wojciechjablonski96.github.io/wj-pdf/reading/place/), [links, selection and copy](https://wojciechjablonski96.github.io/wj-pdf/reading/links-and-text/), [search](https://wojciechjablonski96.github.io/wj-pdf/reading/search/), [outline](https://wojciechjablonski96.github.io/wj-pdf/reading/outline/), [thumbnails](https://wojciechjablonski96.github.io/wj-pdf/reading/thumbnails/) |
| **Notes**        | [highlight, draw, write, undo, save and apply again](https://wojciechjablonski96.github.io/wj-pdf/reading/notes/)                                                                                                                                                                                                                                                                                                                                                                                                 |
| **The toolbar**  | [the ready one](https://wojciechjablonski96.github.io/wj-pdf/toolbar/ready/), [one of your own](https://wojciechjablonski96.github.io/wj-pdf/toolbar/own/)                                                                                                                                                                                                                                                                                                                                                        |
| **The look**     | [colours and shapes](https://wojciechjablonski96.github.io/wj-pdf/look/colours/), [Angular Material](https://wojciechjablonski96.github.io/wj-pdf/look/material/)                                                                                                                                                                                                                                                                                                                                                 |
| **Everybody**    | [keyboard and screen readers](https://wojciechjablonski96.github.io/wj-pdf/reading/accessibility/)                                                                                                                                                                                                                                                                                                                                                                                                                |

Not there yet, and planned before 1.0:
[forms, two pages side by side and more](https://github.com/wojciechjablonski96/wj-pdf/issues/51). React and Vue come later, on the same engine.

## Status

|            |                                                                                                       |
| ---------- | ----------------------------------------------------------------------------------------------------- |
| ✅ Checked | Chromium, Firefox and WebKit, the engine of Safari: the packed library in a real app, on every change |
| ⏳ Not yet | Safari itself, a real phone, and a full pass with a screen reader                                     |

[Limits](https://wojciechjablonski96.github.io/wj-pdf/start/limits/) says what to know before you choose it.

## Development

```sh
npm ci
npx playwright install chromium        # once: the unit tests run in a browser
npm test

npm ci --prefix projects/wj-pdf-docs   # once: the site has its own packages
npm run start:docs                     # the guides and the live examples
```

[CLAUDE.md](CLAUDE.md#commands) lists every command, the [plan](docs/wj-pdf-plan.md) the decisions and the steps, and
[Releasing](docs/releasing.md) how a version comes out.

## Contributing

Questions, bugs, ideas and pull requests are welcome: [Contributing](CONTRIBUTING.md) says where and how.
Report a vulnerability [in private](SECURITY.md).

## License

[MIT](LICENSE)
