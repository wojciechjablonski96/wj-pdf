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

## The look

It is light or dark as the `color-scheme` of the app; without one it is light. The paper is always white. The app changes the rest
with CSS properties, on the viewer or on any parent of it:

```css
wj-pdf-viewer {
  --wj-pdf-background: #fafafa;
  --wj-pdf-page-shadow: none;
}
```

| Property                        | What it changes                                           | Default, light and dark                      |
| :------------------------------ | :-------------------------------------------------------- | :------------------------------------------- |
| `--wj-pdf-background`           | What is around the pages                                  | `#e9e9ee`, `#1b1b1f`                         |
| `--wj-pdf-page-border-color`    | The edge of a page                                        | `#0000001a`, `#ffffff1f`                     |
| `--wj-pdf-page-shadow`          | The shadow of a page, a `box-shadow`                      | Two soft shadows, stronger in dark           |
| `--wj-pdf-page-border-radius`   | The corners of a page                                     | `2px`                                        |
| `--wj-pdf-page-waiting-color`   | The light on a page that waits for its drawing            | `#e4e4ea`                                    |
| `--wj-pdf-selection-background` | The selected text. The letters stay dark under any colour | `rgb(59 91 169 / 30%)`                       |
| `--wj-pdf-scrollbar-color`      | The scrollbar, a `scrollbar-color`: thumb, then track     | `#80808a`, `#70707a`, on a transparent track |
| `--wj-pdf-focus-ring-color`     | The ring when the keyboard is in the viewer               | `#3b5ba9`, `#a9c0f5`                         |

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
