# @wojciechjablonski/pdf-viewer-angular

A PDF viewer component for Angular, built on signals. [pdf.js](https://github.com/mozilla/pdf.js) reads and draws
the pages; the DOM and the state are ours, with no iframe.

It shows a document, scrolls, zooms, turns the pages, follows links, and lets the reader select and copy the text. A toolbar is there for
the apps that want one. Search, the outline and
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
| `[(rotation)]`                                              | 0, 90, 180 or 270 degrees clockwise, for every page, on top of the rotation in the file     |
| `wheelZoom`                                                 | `false` leaves Ctrl and the wheel, and the pinch on a trackpad, to the browser              |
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

## The toolbar

`<wj-pdf-toolbar>` has the commands for the page, the zoom and the turn. It is a component of its own: the app puts it where it wants, and
an app that does not import it does not carry it.

```ts
import { WjPdfToolbar, WjPdfViewer } from '@wojciechjablonski/pdf-viewer-angular';

@Component({
  selector: 'app-root',
  imports: [WjPdfToolbar, WjPdfViewer],
  template: `
    <wj-pdf-toolbar [viewer]="viewer" />
    <wj-pdf-viewer #viewer src="/report.pdf" />
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      height: 100vh;
    }
    wj-pdf-viewer {
      flex: 1;
    }
  `,
})
export class App {}
```

Under 760 px of its own width it has fewer buttons: the page field, the zoom list and the menu stay.

**Which commands.** `commands` hides those that the app does not want, by group: `page`, `zoom` and `rotation`. What it does not name is
decided by `provideWjPdf()`, for the whole app, and is on when nobody says:

```html
<wj-pdf-toolbar [viewer]="viewer" [commands]="{ rotation: false }" />
```

```ts
provideWjPdf({ assets: '/pdfjs/', commands: { rotation: false } });
// or a function, when it depends on something that changes: open toolbars follow
provideWjPdf({ assets: '/pdfjs/', commands: () => ({ rotation: !inject(Layout).isSmall() }) });
```

This is about the look, and protects nothing. Without the commands for the zoom, the reader still zooms with Ctrl and the wheel; with
`[wheelZoom]="false"` too, it is the browser that then zooms the whole page.

**The texts** are in English. `WJ_PDF_IT` is the Italian set. `texts` changes some or all of them, and can be a function too, for an app
that changes language while it is open:

```ts
import { provideWjPdf, WJ_PDF_IT, type WjPdfTexts } from '@wojciechjablonski/pdf-viewer-angular';

const FRENCH: Partial<WjPdfTexts> = { nextPage: 'Page suivante', pageCount: (count) => `sur ${count}` };

provideWjPdf({ assets: '/pdfjs/', texts: () => (inject(Language).isItalian() ? WJ_PDF_IT : FRENCH) });
```

- Give your own set the type `Partial<WjPdfTexts>`: a new version can add texts, and those that are missing are in English.
- Numbers are written as in the `LOCALE_ID` of the app, which does not change while the app is open.
- **A toolbar of your own** can do all that this one does: it uses only what is in the table above, such as `goTo()`, `[(zoom)]` and
  `[(rotation)]`.
- The password and the errors stay with the app, with `(passwordRequired)` and `(failed)`.

## The look

It is light or dark as the `color-scheme` of the app; without one it is light. The paper is always white. The app changes the rest
with CSS properties, on the viewer, on the toolbar, or on any parent of the two:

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
| `--wj-pdf-focus-ring-color`      | The ring around the viewer, a link or a command, when the keyboard is there | `#3b5ba9`, `#a9c0f5`. Around a link always the first |
| `--wj-pdf-toolbar-background` | The toolbar and its menu | `#f9f9fb`, `#2b2a33` |
| `--wj-pdf-toolbar-color` | Its texts and its icons. What is off has 40 % of it | `#1b1b1f`, `#ececf1` |
| `--wj-pdf-toolbar-border-color` | Its lower edge, and the edges of the field, the list and the menu | `#cfcfd8`, `#4a4a55` |
| `--wj-pdf-toolbar-hover-background` | A command under the pointer | `#0000000f`, `#ffffff17` |
| `--wj-pdf-toolbar-active-background` | A command that is pressed, or whose menu is open | `#dbe3f6`, `#3a4668` |
| `--wj-pdf-toolbar-field-background` | The page field and the zoom list | `#fff`, `#1f1f26` |
| `--wj-pdf-progress-color` | The line that shows how much of the document has arrived | `#3b5ba9`, `#a9c0f5` |

When the system forces its colours, they win over these. Only the paper, its corners and the light of a page that waits stay.

**Angular Material 3.** Load the theme file once, in the global styles, not in those of a component. The viewer and the toolbar then have the
colours of the app, and follow them from light to dark:

```scss
@use '@wojciechjablonski/pdf-viewer-angular/theme/material';
```

- The theme sets the properties on the viewer and on the toolbar. So with the theme, set yours there too: a value on a parent does not
  arrive, for those that the theme sets.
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
