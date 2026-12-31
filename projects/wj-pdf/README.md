# @wojciechjablonski/pdf-viewer-angular

A PDF viewer component for Angular, built on signals. [pdf.js](https://github.com/mozilla/pdf.js) reads and draws
the pages; the DOM and the state are ours, with no iframe.

It shows a document, scrolls, zooms, turns the pages, follows links and the outline, searches the text, downloads and prints the file, and lets the reader select and copy the text.
The reader can also highlight, draw and write on the pages, in layers that the app saves and puts back. A toolbar and a side panel, with the
thumbnails and the outline, are there for the apps that want them. It needs Angular 22, from 22.2.

**The guide, with live examples: <https://wojciechjablonski96.github.io/wj-pdf/>**.

## Install

The package is not on npm yet: the first version will be 1.0. Then:

```bash
npm install @wojciechjablonski/pdf-viewer-angular pdfjs-dist@6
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

An app that is served in a folder, such as `https://example.com/app/`, writes `'pdfjs/'` without the first slash: it follows the
`<base>` of the page.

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

## More

| In the guide                                                                                 | What it says                                                         |
| :------------------------------------------------------------------------------------------- | :------------------------------------------------------------------- |
| [Install](https://wojciechjablonski96.github.io/wj-pdf/start/install/)                       | These steps, and what to look at when nothing is seen                |
| [Content Security Policy](https://wojciechjablonski96.github.io/wj-pdf/start/policy/)        | The policy that the viewer needs, and an option of `ng build` for it |
| [Limits](https://wojciechjablonski96.github.io/wj-pdf/start/limits/)                         | What is not there yet, and which browsers were tried                 |
| [Where a document comes from](https://wojciechjablonski96.github.io/wj-pdf/document/source/) | Headers, cookies, bytes; then passwords, errors and downloads        |
| [The toolbar](https://wojciechjablonski96.github.io/wj-pdf/toolbar/ready/)                   | The ready one, its commands and its texts; or one of your own        |
| [Colours and shapes](https://wojciechjablonski96.github.io/wj-pdf/look/colours/)             | The CSS properties, and the theme for Angular Material               |
| [Reference](https://wojciechjablonski96.github.io/wj-pdf/reference/)                         | Everything that is public                                            |

## License

[MIT](https://github.com/wojciechjablonski96/wj-pdf/blob/main/LICENSE)
