---
title: Thumbnails
description: Small drawings of the pages, in elements of your own, which the viewer keeps up to date.
---

`viewer.drawThumbnail(page, host)` keeps a small drawing of a page in an element of yours, and gives back a function that takes it away. A list of thumbnails with its panel, ready to use, will come with version 0.2.

```html
@for (page of pages(); track page) {
  <button type="button" (click)="viewer.goTo(page)">
    <span #paper class="paper"></span>
    Page {{ page }}
  </button>
}
```

```ts
readonly viewer = viewChild.required(WjPdfViewer);
readonly papers = viewChildren<ElementRef<HTMLElement>>('paper');
readonly pages = signal([1, 2, 3]);

constructor() {
  effect((onCleanup) => {
    const stops = this.papers().map((paper, index) =>
      this.viewer().drawThumbnail(this.pages()[index], paper.nativeElement),
    );
    onCleanup(() => stops.forEach((stop) => stop()));
  });
}
```

```css
.paper {
  display: block;
  width: 110px;
  height: 156px;
  background: white;
}
```

- **The size is yours.** The drawing is as large as fits in the element, in the middle, and follows it when it changes. Without a size nothing is drawn, so a panel that is hidden costs nothing.
- **`viewer.pageSize(page)`** is the size of a page as the reader sees it, to give the element the same shape. It is that of page 1 until the page has arrived. A template or a `computed` follows it. Give the height a limit, such as twice the width: a file can have a page 1 px wide and 100,000 high.
- **It lasts through the documents**, and follows the rotation of the viewer. It can begin before a document is open.
- **The pages to read go first.** A page that must be drawn interrupts a thumbnail, which is drawn again later.
- **Only what is in view.** Each drawing takes memory, up to 4 MB: with a long document, make the elements near the window only.
- **A name.** A screen reader does not see the drawing: give the page a name, as the button above does.
- **A page that cannot be drawn** has a line across it, from the class `wj-pdf-thumbnail-failed`. The `warn` of the configuration says why.
