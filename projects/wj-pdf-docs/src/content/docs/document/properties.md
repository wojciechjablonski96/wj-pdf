---
title: Properties and signatures
description: What the file says of itself, the names of its pages, and its digital signatures.
---

The viewer reads them by itself, just after the first page. They are three signals, `null` until they are read:

```html
<wj-pdf-viewer #viewer [src]="src" />
<p>{{ viewer.properties()?.title }}</p>
```

[The ready toolbar](../../toolbar/ready/#the-properties) shows them in a window. `<wj-pdf-properties>` is the same list without the window, to put where you want:

```html
<wj-pdf-properties [viewer]="viewer" />
```

It shows only what the file has, with the words and the language of your texts, and the size of the page in use.

## The properties

`properties()` has the title, the author, the dates, the program, the size of the file and more: see [`WjPdfFileProperties`](../../reference/#wjpdffileproperties). What the file does not say is `null`.

**Nobody checks them**: whoever writes the file writes them too. Show them as text, never as HTML.

The number of the pages is `pageCount()`, and their size `pageSize(page)`.

## The names of the pages

A book can call its first pages i, ii, iii, and start from 1 after them. `pageLabels()` has these names, one for each page, with an empty text where there is none. The list is empty when they say no more than the numbers.

With names, the field of the toolbar shows the name, and "(4 of 120)" after it. The reader can write a name or a number there: a name wins, and capitals do not count. The thumbnails have the names too.

`page`, `goTo()`, the search and the print are always about the number, from 1. To go to a name from your app:

```ts
const index = viewer.pageLabels()?.indexOf('iv') ?? -1;
if (index >= 0) viewer.goTo(index + 1);
```

## The signatures

`fileSignatures()` has the digital signatures, as the file tells them: see [`WjPdfFileSignature`](../../reference/#wjpdffilesignature).

:::caution
**The viewer does not check them.** The name is what the file writes, not the one in the certificate, and anybody can write it. The list says "Not verified by this viewer" above them. When it matters who signed, check the file on your server.
:::

`changedAfter` is `true` when something was added to the file after the signature, a second signature included. `false` does not mean that the file is as it was signed.

`properties()?.hasSignatures` with an empty list means that the file has a place where nobody signed yet, or a signature that cannot be read.

These are not the [signatures that the reader draws](../../reading/notes/#the-signatures), which are pictures.
