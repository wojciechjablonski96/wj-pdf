# Print

Status: reviewed. Built as here. Issue #109, the first group of [the analysis of 0.4](51-print-forms-layouts.md), whose rules R1, R4 and R21 are approved. This document says how they are built, and changes three details of R4 (P2, P4, P7).
D numbers are decisions of [the plan](../wj-pdf-plan.md), P1 to P10 those of this document. The **window** is the print window of the browser, and a **sheet** is a page on paper.

## Goals and non-goals

- The reader prints the document from the toolbar or with `Ctrl+P`, sees how far it is, and can stop it.
- The app does the same without our toolbar: starts, follows, stops, limits, and sets it once for all its viewers.
- An app that does not print pays almost nothing: the work is in a file of its own, loaded at the first print.
- Not here: text that can be selected in the printed file, a choice of the printer or of the copies (only the window of the browser has them), the layers of the file (#110), the values of the fields (#113), the watermark (#114).

## What was measured

pdf.js 6.5.438 in Chromium on the development machine. The rest is in the table of [the analysis of 0.4](51-print-forms-layouts.md#what-was-measured).

| What                                                                                   | Result                                                                              |
| :------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------- |
| `render()` with `intent: 'print'`                                                      | Draws in the render worker, and on the main thread when it is off                   |
| One canvas for all the pages, with a new size for each, then `toBlob()`                | Right with the render worker and without it                                         |
| A page drawn for print while the same page is drawn for the screen                     | Both are right                                                                      |
| A note given with `printAnnotationStorage`                                             | Is drawn on its page only. The same page drawn without it has no trace of it        |
| `cancel()` of such a drawing                                                           | Ends with `RenderingCancelledException`, as for the screen                          |
| Five pages of four sizes, one of 300 × 300.5 points, each in a named `@page`           | Five sheets, each of its size (to the point), none empty                            |
| The same with the app in `position: fixed`, `body` a flex box without scroll, and a modal dialog open | The same five sheets, and nothing of the app                         |
| `window.print()` in a headless browser                                                 | Returns at once, with `beforeprint` and `afterprint` before it returns              |

By the data of MDN, a named `@page` with its size works in Chrome 85, Firefox 110 and Safari 18.2, and all the browsers of D7 are newer. **Not tried on paper in Firefox and Safari**: the contract tests check there what
comes before the window, and only Chromium can give the printed file to a test.

## Public API

```ts
/** What to print, and how. */
interface WjPdfPrintOptions {
  /** From 1, in this order, each of them once. All of them when absent. */
  readonly pages?: readonly number[];
  /** In dots for each inch, from 72 to 300. 150 when absent. */
  readonly resolution?: number;
  /** Whether the notes of the layers that are shown are printed. They are when absent. */
  readonly notes?: boolean;
}

/** How many pages are ready for the window. */
interface WjPdfPrintProgress { readonly done: number; readonly total: number }

/** The window was asked for. */
interface WjPdfPrinted { readonly pages: readonly number[] }

// WjPdfViewer
readonly printOptions = input<WjPdfPrintOptions | null>(null);
readonly printed = output<WjPdfPrinted>();
readonly printing: Signal<WjPdfPrintProgress | null>;
readonly focused: Signal<boolean>;
/** Those that print() would print with these options. */
pagesToPrint(options?: WjPdfPrintOptions): readonly number[];
print(options?: WjPdfPrintOptions): Promise<boolean>;
cancelPrint(): void;

// provideWjPdf()
interface WjPdfDefaults { readonly printOptions?: WjPdfPrintOptions }
interface WjPdfConfig { /* … */ readonly defaults?: WjPdfDefaults | (() => WjPdfDefaults) }

// WjPdfCommands: `print`, on by default. WjPdfToolbar: the output `printFailed`, like `downloadFailed`.
```

**P1. Each option is decided alone.** First what `print()` got, then `printOptions`, then `defaults`, then the library. A resolution out of the limits goes to the nearest one, and what is not a number counts as absent. Of `pages`,
those that do not exist are left out, and each is printed once, in the order given: the copies are chosen in the window. When none remains nothing is printed, and the answer is `false`.

**P2. `print()` answers in three ways.** `true`: the window was asked for; the browser does not tell whether something was printed. `false`: there is no document, or no page, or another print of this viewer is being prepared, or this
one was stopped, or the document was closed. It **fails** with a `WjPdfError`, like `getData()`, when the pages cannot be made. R4 had only `pageFailed` for this. `pageFailed` stays, because it says which page, but it cannot say that the code
of the print did not arrive, or that a policy forbids the pictures. So there is one place that always tells.

When a page fails, `pageFailed` comes first, then the answer. A second `print()` does not wait and does not replace the first: with two different sets of options any guess would be wrong. The app that wants the second calls
`cancelPrint()` before, and can print again at once, without waiting for the first to answer. **`pagesToPrint()`** says how many pages would come out: the toolbar needs it to ask before a long print, and may use only the public API (D17).

**P3. `printing` ends before the window opens.** In some browsers `window.print()` returns only when the window is closed. So `printing` becomes `null` first, the browser gets a turn to draw, and a progress bar does not stay behind
the window. In a hidden tab, which draws nothing, the turn is 100 ms. The order is: `printing` is `null`, the window, `printed`, the answer. `cancelPrint()` stops only what is being prepared: a web page cannot close the window.

## How it works

**P4. The notes need no lock.** R4 wanted that of `toPdf()`. But the notes are put in the storage, copied with `annotationStorage.print` and taken out without waiting in between, so neither a save nor another print can meet them. The
lock is there because two saves would give the same numbers to their objects, and a print makes no objects. The pictures of the notes are moved into the copy, which goes away with the print.

**P5. A print has the lowest place in the queue** (D5). The new kind `print` comes after `thumbnail`, and gives its place to a page or a text like it, but not to a thumbnail that comes later: when a page is needed on the screen, the drawing of the sheet is stopped, and begins again after. So the
reader can go on reading at full speed, and `rest()`, for which the search waits, does not count the print. The cost is a slower print for who scrolls meanwhile.

**P6. One page after the other, on one canvas.** For each: get the page, draw it, make a PNG; pdf.js frees by itself what a drawing for print has taken. The turn of the queue ends as soon as the PNG is asked for: `toBlob()` has already copied the
canvas. A turn has 30 seconds in all, and a second attempt without the render worker only if the first was in it, as on the screen: `draw-in-time.ts` does it for both. A turn that begins again after a page of the screen has its 30 seconds again. The canvas gets its size
at each attempt, which also cleans it. The size is that of the paper by the resolution, within the limits of
the canvas (D9). On paper the size is in CSS pixels, 96 for each inch. The rotation is that of the file only: a page turned by the reader would come out the same, on a sheet lying on its side.

**P7. The pictures wait for the next print, or for a sign that this one is over.** They are in a container at the end of `<html>`, beside `<body>`, hidden on the screen, with a sheet of rules made by code. There is one container for the whole app,
whichever viewer prints. `afterprint` is not a sure sign: it may come while the window is still reading the pages. So the container goes away:

1. at the first `pointerdown`, `wheel`, `keydown` or `beforeprint` after `afterprint`: the reader is back, or prints something else;
2. at the next `print()` of any viewer;
3. when the document or the viewer that made it is closed, but only after `afterprint`: an app may close its dialog while the window is open. Before it, point 1 does the rest.

**P8. The rules of the print hide the app and nothing more.** In `@media print`: `html` loses height, margin, scroll, zoom, transformation, background, `::before` and `::after`; `body` is hidden, and our container is beside it: inside, a word or a `::before` of the body took a sheet of its own (measured in Chromium); each sheet has the size of
its page, with a named `@page` for each size. If a browser ignores the names, `max-width` and `max-height` make the picture fit the sheet there is. The rules are in the document only as long as the container is. An app that prints itself has what it had before.

**P9. A strict policy needs nothing new.** The pictures are `blob:` addresses, which the documentation already asks for in `img-src`. The rules are in a `CSSStyleSheet`, which `style-src` does not limit. If the pictures are not allowed,
`print()` fails and the window does not open on white sheets.

**P10. `Ctrl+P` belongs to the toolbar, and the viewer says when it has the focus.** The toolbar may use only the public API (D17), and until now nothing there told it. The signal `focused` does, and is of use to an app
with keys of its own. With the command on, the toolbar listens in the whole document to `Ctrl+P` or `⌘P`, without other keys, and acts only when the focus is in itself or in its viewer. Elsewhere the browser prints the page of the app. A
key that something else already used, or that is part of a word being composed, is left alone, as in `undo-keys.ts`. With a document the key never opens the print of the browser, also while a print is being prepared: it would print the few pages near the window. With no document it does nothing
special. `focused` includes what is over the pages, such as the bar of a note. When what has the focus leaves the page, the viewer takes the focus back, so the signal stays right.

## In the toolbar

- A button "Print" between full screen and download, and an entry in the menu, as for them. In narrow bars only the entry.
- While it prepares, a small window with "Preparing page 12 of 99", a bar, and "Cancel". It is a `<dialog>`, but not a modal one: the reader can go on reading. It is a `popover="manual"`, so it is over everything, and what closes it is only the toolbar. A screen reader hears the beginning, each quarter, and the end.
- It is there only for a print that this toolbar started: the app that calls `print()` shows its own. When the toolbar goes away, it stops its print. `Escape` in the window is "Cancel", and at the end the focus goes back where it was, if it was in the window.
- Over 500 pages, by `pagesToPrint()`, the same window asks first, and says that it takes time and memory, and that the download is better.
- Everything it does goes through `print()`, `printing`, `cancelPrint()`. With `commands.print` off it is not there, and an app shows its own.

## Files

| File                                     | What                                                                                      |
| :--------------------------------------- | :---------------------------------------------------------------------------------------- |
| `core/print.ts`                          | `Print`: options, `printing`, start and cancel, loads the next one. In the main code       |
| `core/print-pages.ts`                    | Draws the pages one by one and gives the pictures. Loaded at the first print              |
| `core/print-sheets.ts`                   | The container, the rules, the window, and when they go away. Loaded with it               |
| `core/draw-in-time.ts`, `core/time-limit.ts` | The time limit and the second attempt, out of `page-canvas.ts`, which gives also `canvasSize` |
| `core/unless-aborted.ts`                 | A promise that ends as soon as a signal says it                                           |
| `core/focus-within.ts`                   | `focused`                                                                                 |
| `core/config.ts`, `ng/texts.ts`, `public-api.ts` | `defaults`, and the new types                                                   |
| `core/notes-pdf.ts`                      | `printedNotes(file, notes)`: the copy of the storage                                       |
| `core/render-queue.ts`                   | The kind `print`                                                                          |
| `core/engine.ts`, `ng/viewer.ts`         | The members above                                                                         |
| `core/print-commands.ts`                 | The rules of the print in the toolbar, without any framework                              |
| `core/print-key.ts`                      | `Ctrl+P` and `⌘P`                                                                          |
| `core/small-window.ts`                   | A window that is not modal: opens, closes, gives the focus back                            |
| `ng/print-window.*`, `core/print-window.css` | The small window, in the file of the toolbar: it is there also when the network is not |
| `core/commands.ts`, `ng/toolbar.*`, texts | The button, the entry, the key and the output                                             |

## Tests

- **Unit:** each option in each of its four places, and the wrong ones; the queue with a print among pages and thumbnails; a page that fails, is too slow, or fails once in the worker; cancel at each step; the document closed at each
  step; the container after each sign of P7, in any order, and with two viewers; that nothing of ours stays in the document at the end.
- **Contract, in three browsers, with a false `window.print()` that takes note of the document:** number and size of the pictures, a note that is there and one that is hidden, `printing`, `printed`, cancel, a file with a password, a strict
  policy, and all of R21 without the toolbar.
- **Contract, only Chromium:** the printed file, read again with pdf.js: 100 pages; pages of different sizes; nothing of the app.
- **Toolbar:** button, entry, keys in and out of the viewer, window, more than 500 pages, axe.
- **By hand, by the owner, before 1.0:** paper from Firefox, Safari and an iPhone. It goes in the list of the manual trials.

## Order

1. The engine and `WjPdfViewer`: everything above but the toolbar. An app can print. `Part of #109`.
2. The toolbar: button, entry, key, window. `Closes #109`.

## Risks

- **Safari may ask the reader for a confirmation**, because the window is opened some seconds after the click. We cannot avoid it, and the documentation says it.
- **An `<iframe>` with `sandbox` and without `allow-modals`** ignores `window.print()` in silence, and `print()` answers `true`. The documentation says it.
- **Memory:** 1 MB for each page of the mixed file, but 6.4 MB for one full of drawings: 500 pages like it are over 3 GB. Over 500 pages the toolbar asks first; the app that calls `print()` decides on its own.
- **A document that never rests:** who scrolls without stopping can make a slow sheet begin again more than once. The time limit counts for each attempt, so the print does not fail for this.
