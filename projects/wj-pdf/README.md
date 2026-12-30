# @wojciechjablonski/pdf-viewer-angular

A PDF viewer component for Angular, built on signals. [pdf.js](https://github.com/mozilla/pdf.js) reads and draws
the pages; the DOM and the state are ours, with no iframe.

It shows a document, scrolls, zooms, turns the pages, follows links, and lets the reader select and copy the text. Search, the outline and
the thumbnails are not there yet: see the [plan](https://github.com/wojciechjablonski96/wj-pdf/blob/main/docs/wj-pdf-plan.md). It needs Angular 22.2 or later.

## Install

The package is not on npm yet. When it is:

```bash
npm install @wojciechjablonski/pdf-viewer-angular pdfjs-dist
```

The app serves the files of pdf.js. In `angular.json`, add them to the `assets` of the `build` target:

```json
{
  "glob": "{build/pdf.worker.min.mjs,build/pdf.renderer.min.mjs,cmaps/*,standard_fonts/*,wasm/*,iccs/*}",
  "input": "node_modules/pdfjs-dist",
  "output": "pdfjs"
}
```

Then say where they are, once for the whole app:

```ts
import { provideWjPdf } from '@wojciechjablonski/pdf-viewer-angular';

bootstrapApplication(App, { providers: [provideWjPdf({ assets: '/pdfjs/' })] });
```

## Use

```ts
import { WjPdfViewer, type WjPdfZoom } from '@wojciechjablonski/pdf-viewer-angular';

@Component({
  selector: 'app-root',
  imports: [WjPdfViewer],
  template: `<wj-pdf-viewer src="/report.pdf" [(page)]="page" [(zoom)]="zoom" />`,
  styles: `
    wj-pdf-viewer {
      height: 100vh;
    }
  `,
})
export class App {
  readonly page = signal(1);
  readonly zoom = signal<WjPdfZoom>('page-width');
}
```

**The app gives the height.** The viewer fills the size it gets and has none of its own: without a height nothing is seen.

| Member                                                      | What it is                                                                                  |
| :---------------------------------------------------------- | :------------------------------------------------------------------------------------------ |
| `src`                                                       | An address, the bytes, or `{ url, headers?, withCredentials? }`; `null` closes the document |
| `password`                                                  | The password, when the app knows it                                                         |
| `[(page)]`                                                  | The page at the top of the window, from 1                                                   |
| `[(zoom)]`                                                  | `'page-width'`, the default, `'page-fit'`, or a number: 1 is 100 %                          |
| `rotation`                                                  | 0, 90, 180 or 270 degrees clockwise, for every page, on top of the rotation in the file     |
| `(loaded)`, `(failed)`                                      | `{ pageCount }`; a `WjPdfError`, with its `kind`                                            |
| `(passwordRequired)`                                        | `{ reason, submit(password) }`, again after a wrong password                                |
| `(pageFailed)`                                              | `{ page, cause }`: a page that could not be drawn. The others go on                         |
| `status`, `error`, `pageCount`, `progress`, `effectiveZoom` | Signals to read, from a template reference or `viewChild`                                   |
| `goTo(page, position?)`                                     | Goes to a page, and to a part of its height, from 0 to 1                                    |

- The reader zooms with Ctrl and the wheel, or with a pinch on a trackpad. An app with zoom buttons binds `zoom` both ways, and
  starts from `effectiveZoom()`, which is a number also when `zoom` is a word.
- `'page-width'` fills the width of the window with page 1. `'page-fit'` shows the whole current page, and follows the reader from one
  page to the next: where the pages have several sizes, the zoom changes with them. When it is chosen, the reader goes to the start of
  the page.
- With `'page-fit'`, when several short pages at the end of a document are in the window together, the scroll can stop with `page` before
  the last one. `goTo` and `page` still reach it.
- A turn keeps the page and the place of the reader. `rotation` stays when `src` changes.
- Pages are drawn in a worker of their own. `provideWjPdf({ assets, renderWorker: false })` draws them on the main thread.
- The message and the `cause` of a `WjPdfError` can contain the whole address of the document. If yours has a token, remove it before
  you log the error.

## The look

It is light or dark as the `color-scheme` of the app; without one it is light. The paper is always white. The app changes the rest
with CSS properties, on the viewer or on any parent of it:

```css
wj-pdf-viewer {
  --wj-pdf-background: #fafafa;
  --wj-pdf-page-shadow: none;
}
```

| Property                         | What it changes                                                          | Default, light and dark                              |
| :------------------------------- | :----------------------------------------------------------------------- | :--------------------------------------------------- |
| `--wj-pdf-background`            | What is around the pages                                                 | `#e9e9ee`, `#1b1b1f`                                 |
| `--wj-pdf-page-border-color`     | The edge of a page                                                       | `#0000001a`, `#ffffff1f`                             |
| `--wj-pdf-page-shadow`           | The shadow of a page, a `box-shadow`                                     | Two soft shadows, stronger in dark                   |
| `--wj-pdf-page-border-radius`    | The corners of a page                                                    | `2px`                                                |
| `--wj-pdf-page-waiting-color`    | The light on a page that waits for its drawing                           | `#e4e4ea`                                            |
| `--wj-pdf-selection-background`  | The selected text. The letters stay dark under any colour                | `rgb(59 91 169 / 30%)`                               |
| `--wj-pdf-scrollbar-color`       | The scrollbar, a `scrollbar-color`: thumb, then track                    | `#80808a`, `#70707a`, on a transparent track         |
| `--wj-pdf-link-hover-background` | A link under the pointer                                                 | `rgb(59 91 169 / 12%)`                               |
| `--wj-pdf-focus-ring-color`      | The ring around the viewer, or around a link, when the keyboard is there | `#3b5ba9`, `#a9c0f5`. Around a link always the first |

When the system forces its colours, they win over these. Only the paper, its corners and the light of a page that waits stay.

**Angular Material 3.** Load the theme file once, in the global styles, not in those of a component. The viewer then has the colours of
the app, and follows them from light to dark:

```scss
@use '@wojciechjablonski/pdf-viewer-angular/theme/material';
```

- The theme sets the properties on the viewer. So with the theme, set yours on the viewer too: a value on a parent does not arrive,
  for those that the theme sets.
- The theme is in `@layer wj-pdf`, and what is outside a layer wins over it. If your styles are in a layer, put it after:
  `@layer wj-pdf, app;`.
- With `provideCssVarNamespacing()`, write `--global--wj-pdf-background` in the styles and the templates of a component. In the global
  styles the names do not change.

## Links

A link inside the document goes to its place. A link to the web, a `mailto:` or a `tel:` opens in a new tab, which cannot reach the app.

- The address of a link is written by who made the document: the viewer shows only links with `http`, `https`, `mailto` or `tel`, never one with
  `javascript:`, `data:` or `file:`, nor one with a user name or a password in it.
- A shown link can still go anywhere: its text can name another site, it can cover the whole page, and its address can be in your app,
  where the reader is signed in. So the app must not change data at a `GET`.
- A file made to do harm can use a lot of memory for its links: about 1 GB with 5,000 links over the same long text. Open files that you do not trust with this in mind.
- A link inside the document does not change the address of the app. The browser can still open it in a new tab from its menu, and there
  the app starts as usual.
- "Next page" and other commands of the file, attachments, and web addresses written as plain text are not links here.
- When the link with the focus leaves with its page, the focus goes to the pages, so the arrows scroll from there.

To stop the external links, or to ask first, listen on the viewer. `auxclick` is for the middle button, and comes for the right one too;
the menu of the browser cannot be stopped:

```ts
@Component({
  // …
  template: `<wj-pdf-viewer src="/report.pdf" (click)="ask($event)" (auxclick)="ask($event)" />`,
})
export class App {
  ask(event: MouseEvent) {
    const link = (event.target as Element).closest('a');
    const isRight = event.button === 2;
    if (link?.target === '_blank' && !isRight && !confirm(`Open ${link.href}?`)) {
      event.preventDefault();
    }
  }
}
```

## Selecting and copying

- A selection can go over many pages. The first 50 are copied, counted from where the reader began; the browser may colour the text of
  others too.
- `Ctrl+A` does not reach the whole document yet: only the pages around the window, and those that the last selection kept. The first
  50 are counted from the first of them.
- The copy is plain text, without fonts and sizes. A page whose text is not ready yet, or cannot be read, is missing from it, with a
  warning in the console in development mode.
- When the selection begins or ends outside the viewer, the browser copies it by itself: only the pages in the DOM, with no new line
  between two of them.
- Inside a shadow root, such as that of a component with `ViewEncapsulation.ShadowDom`, all copies are the browser's, and the selected
  pages are not kept.
- A drag that starts on a link selects nothing, as in any web page. One that starts elsewhere goes through the links.
- A scanned page is a picture: it has no text to select.

## Content Security Policy

The library is tested with this policy, for documents and files of pdf.js on the origin of the app:

```text
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:
```

`'unsafe-inline'` is for the styles of the component, which Angular adds as a `<style>`. The nonce of Angular was not tried. For
documents on another origin, add that origin to `connect-src`.
