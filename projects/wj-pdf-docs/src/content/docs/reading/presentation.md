---
title: Presentation
description: Show the pages on the whole screen, one at a time, from the toolbar or from your app.
---

The reader begins it with "Present", in the menu of [the ready toolbar](../../toolbar/ready/). From your app:

```html
@if (viewer.canPresent()) {
  <button type="button" (click)="viewer.present()">Present</button>
}
<wj-pdf-viewer #viewer src="/slides.pdf" />
```

Each page is as large as the screen, on black. With [`spread`](../page-and-zoom/#pages-side-by-side-and-the-grid) there are two pages at a time.

## What the reader does

| What                                     | What it does                          |
| :--------------------------------------- | :------------------------------------ |
| A click, the space bar, `Page Down`      | The next page                         |
| `Shift` and the space bar, `Page Up`     | The page before                       |
| The arrows                               | The page before and the next          |
| `Home`, `End`                            | The first and the last page           |
| The wheel, a finger to the side          | The page before and the next          |
| `Escape`                                 | Ends it                               |

- A click on a link, on a note or in a field does what it always does. So does one with a tool of the notes in hand.
- On the last page a click does nothing.
- At the end the reader is back where they were, with the same zoom, and the focus is where it was before.
- `Tab` and `Shift` and `Tab` reach the links of the page and three buttons, to turn the pages and to end it. The buttons are seen only when they have the focus. A screen reader finds them before the document.

## From your app

| Member             | What it is                                                                                     |
| :----------------- | :--------------------------------------------------------------------------------------------- |
| `present()`        | Begins, and says whether it did. Call it when the reader presses something: a browser refuses otherwise |
| `stopPresenting()` | Ends it                                                                                        |
| `presenting()`     | Whether it is on                                                                               |
| `canPresent()`     | Whether the browser has the whole screen for the viewer. An iPhone does not. `false` until the viewer is in the page |

- `present()` answers `false` when the browser refuses, or when there is no open document. Nothing changes then.
- `goTo()`, `goToNext()` and `goToPrevious()` turn the pages also from here, for example from a second window with the notes of the speaker. `present()` does not work from another window.
- `[(scroll)]`, `[(zoom)]` and `[(spread)]` keep what the reader has chosen. When your app changes `scroll` or `zoom` meanwhile, it is seen at the end.
- **`page()`, `place()` and `effectiveZoom()` are of what is on the screen.** An app that saves the place of the reader waits until `presenting()` is `false`.
- With another `src` it goes on with the new document. It ends when that one cannot be opened, or asks for a password.
- It also ends when another element of your app goes on the whole screen. When your app had something there before, `stopPresenting()` goes back to it, and `Escape` leaves everything.

To stay at the end on the last page that was shown:

```ts
private readonly viewer = viewChild.required(WjPdfViewer);
private shown: number | null = null;

constructor() {
  effect(() => {
    const viewer = this.viewer();
    if (viewer.presenting()) {
      this.shown = viewer.page();
    } else if (this.shown !== null) {
      const { shown } = this;
      this.shown = null;
      untracked(() => viewer.goTo(shown));
    }
  });
}
```

`commands: { present: false }` takes the entry away from the menu, in one toolbar or, in `provideWjPdf()`, in the whole app. `present()` still works. The colour around the pages is `--wj-pdf-presentation-background`: see [Colours](../../look/colours/).

:::caution
In an `<iframe>` the browser needs `allow="fullscreen"`, unless the page inside is of the same site as the one around it: same `https`, same name, same port. The whole screen was not tried on Android.
:::
