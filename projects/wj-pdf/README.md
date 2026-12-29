# @wojciechjablonski/pdf-viewer-angular

A PDF viewer component for Angular, built on signals. [pdf.js](https://github.com/mozilla/pdf.js) reads and draws
the pages; the DOM and the state are ours, with no iframe.

It shows a document, scrolls, zooms, and lets the reader select and copy the text. Links, search, rotation, the outline and the thumbnails are not there yet: see the
[plan](https://github.com/wojciechjablonski96/wj-pdf/blob/main/docs/wj-pdf-plan.md). It needs Angular 22.2 or later.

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
| `[(zoom)]`                                                  | `'page-width'`, the default, or a number: 1 is 100 %                                        |
| `(loaded)`, `(failed)`                                      | `{ pageCount }`; a `WjPdfError`, with its `kind`                                            |
| `(passwordRequired)`                                        | `{ reason, submit(password) }`, again after a wrong password                                |
| `(pageFailed)`                                              | `{ page, cause }`: a page that could not be drawn. The others go on                         |
| `status`, `error`, `pageCount`, `progress`, `effectiveZoom` | Signals to read, from a template reference or `viewChild`                                   |
| `goTo(page, position?)`                                     | Goes to a page, and to a part of its height, from 0 to 1                                    |

- The reader zooms with Ctrl and the wheel, or with a pinch on a trackpad. An app with zoom buttons binds `zoom` both ways, and
  starts from `effectiveZoom()`, which is a number also when `zoom` is `'page-width'`.
- Pages are drawn in a worker of their own. `provideWjPdf({ assets, renderWorker: false })` draws them on the main thread.
- The message and the `cause` of a `WjPdfError` can contain the whole address of the document. If yours has a token, remove it before
  you log the error.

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
- A scanned page is a picture: it has no text to select.

## Content Security Policy

The library is tested with this policy, for documents and files of pdf.js on the origin of the app:

```text
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:
```

`'unsafe-inline'` is for the styles of the component, which Angular adds as a `<style>`. The nonce of Angular was not tried. For
documents on another origin, add that origin to `connect-src`.
