---
title: Layers of the document
description: Show and hide the parts of the pages that a drawing or a map has on layers.
---

Some documents, such as the drawing of a house or a map, have parts that can be hidden: the pipes, the measures, the names. These are the layers that are in the file. Those that the reader makes over the pages are the [layers of the notes](../../reading/notes/#layers).

`<wj-pdf-file-layers>` lists them with a checkbox for each, under the titles that the file gives:

```html
<wj-pdf-file-layers [viewer]="viewer" /> <wj-pdf-viewer #viewer [src]="src" />
```

It is also a tab of [the side panel](../../toolbar/ready/#the-side-panel), which is there when you ask for it: `[tabs]="['thumbnails', 'fileLayers']"`, with the array in a field of your component.

What the reader chooses is seen in the pages, in the thumbnails and in the print. The downloaded file stays as it is.

:::caution
**A hidden layer is not a secret.** Its text is still found by the search, selected and copied, and it is in the file. Take away what must not be read before the file gets to the browser.
:::

## From your app

`fileLayers()` has the layers and their titles, one in the other as in the file: see [`WjPdfFileLayerEntry`](../../reference/#wjpdffilelayerentry). It is `null` until they are read, and empty when there is none.

```ts
viewer.setFileLayer(id, false); // hides it
viewer.resetFileLayers(); // as the file says
```

- The `id` of a layer is good only for this document.
- Some layers show one at a time, as the languages of a map: `isOneOfMany` is `true`, and showing one hides the others.
- A file can say that a layer should not be changed. The viewer does not follow it: the choice is yours and of the reader.

### The choices of the last time

The viewer forgets the choices with the document. To put them back, call `setFileLayer()` in `(loaded)`: the pages wait for it, and nobody sees the layer that you hide.

```html
<wj-pdf-viewer #viewer [src]="src" (loaded)="hideLayers()" />
```

```ts
protected hideLayers(): void {
  for (const id of this.hidden) this.viewer().setFileLayer(id, false);
}
```

### In the print

A file can say that a layer is only for the paper, or only for the screen. The print follows it until a layer is changed; then it prints what is on the screen.
