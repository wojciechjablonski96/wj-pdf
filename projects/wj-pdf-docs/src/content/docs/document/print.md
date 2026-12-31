---
title: Print
description: Print the document from the toolbar or from your app, follow it, stop it, and choose the pages.
---

[The ready toolbar](../../toolbar/ready/#the-print) has a button for it, and `Ctrl+P` or `⌘P`. From your app, `print()` prepares the pages and opens the print window of the browser:

```ts
const isAsked = await viewer.print();
```

It prints the document and nothing of your app. Each page has a sheet of its own size, and is as it is in the file: the zoom and the turn on the screen do not count.

## What is printed

```ts
await viewer.print({ pages: [1, 2, 5], resolution: 200, notes: false });
```

| Option       | When nobody says | What it does                                                                     |
| :----------- | :--------------- | :------------------------------------------------------------------------------- |
| `pages`      | All of them      | The pages, from 1, in this order. Each is printed once: the copies are chosen in the window |
| `resolution` | `150`            | The dots for each inch, from 72 to 300. More are sharper, slower, and take more memory |
| `notes`      | `true`           | Whether [the notes](../../reading/notes/) of the layers that are shown are printed |

They can be decided in three places. Each option is looked for alone, in this order:

1. in `print()`;
2. in the input of one viewer: `[printOptions]="{ resolution: 200 }"`;
3. for all the viewers of the app: `provideWjPdf({ assets: '/pdfjs/', defaults: { printOptions: { notes: false } } })`.

`viewer.pagesToPrint(options?)` gives the pages that would be printed, for example to ask the reader first when they are many.

## Follow it, and stop it

```html
@if (viewer.printing(); as printing) {
  <progress [max]="printing.total" [value]="printing.done"></progress>
  <button type="button" (click)="viewer.cancelPrint()">Cancel</button>
} @else {
  <button type="button" (click)="print()">Print</button>
}
<wj-pdf-viewer #viewer [src]="src" (printed)="log($event.pages)" />
```

```ts
private readonly viewer = viewChild.required(WjPdfViewer);

protected async print(): Promise<void> {
  try {
    await this.viewer().print();
  } catch (error) {
    // a WjPdfError: tell the reader that it was not printed
  }
}
```

- `printing()` has how many pages are ready. It becomes `null` just before the window opens.
- `cancelPrint()` stops the preparation. A web page cannot close the window of the browser.
- The reader can go on reading meanwhile: the pages on the screen come first.
- `(printed)` says that the window was asked for, with its pages, whoever asked. **No browser tells whether something was printed.**

## What it answers

| Answer            | When                                                                                                   |
| :---------------- | :----------------------------------------------------------------------------------------------------- |
| `true`            | The window was asked for                                                                               |
| `false`           | There is no document or no page to print, another print is being prepared, or this one was stopped     |
| A `WjPdfError`    | A page cannot be drawn, does not arrive, or cannot be shown. Nothing is printed: a document with a hole is worse than none |

When it is one page that fails, `(pageFailed)` says which.

## Your own `Ctrl+P`

Without the ready toolbar, `Ctrl+P` is that of the browser, which prints only the pages near the window. `viewer.focused()` is `true` while the focus of the keyboard is in the viewer. With the `print()` above:

```ts
@HostListener('document:keydown', ['$event'])
protected onKey(event: KeyboardEvent): void {
  const isPrint = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'p';
  if (isPrint && this.viewer().focused()) {
    event.preventDefault();
    void this.print();
  }
}
```

## What to know

- **The sheets are pictures.** Who prints to a file cannot select the text in it. To give the document with its text, offer the [download](../download/).
- **Memory.** The pictures stay in memory until the reader comes back from the window and clicks, scrolls with the wheel or presses a key: from 1 to 7 MB for each page at 150 dots an inch. For hundreds of pages, ask the reader first, as the ready toolbar does over 500, or offer the download.
- **The policy** of the app must have `blob:` in `img-src`, as in [ours](../../start/policy/). Without it `print()` fails, and no white sheets come out.
- **Safari can ask the reader to confirm**, because the window opens some time after the click.
- **In an `<iframe>` with `sandbox`**, the browser opens no window unless there is `allow-modals`, and does not say it: `print()` answers `true`. The same when the reader refuses in Safari. If the next thing they do is to print from the menu of the browser, the sheets of the document come out.
- **Paper was tried only as a file, in Chromium.** In Firefox and WebKit the tests stop just before the window.
