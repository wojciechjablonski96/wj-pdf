---
title: Attachments
description: The files that are inside a document, as a list for the reader and as bytes for your app.
---

A PDF can carry other files: the table behind a chart, or the data of an invoice. The viewer reads their names just after the first page, and `attachments()` has them. It is `null` until then, and empty when there is none.

`<wj-pdf-attachments>` is a list ready to use. A press on a name downloads the file:

```html
<wj-pdf-attachments [viewer]="viewer" /> <wj-pdf-viewer #viewer [src]="src" />
```

It is also a tab of [the side panel](../../toolbar/ready/#the-side-panel), which is there when you ask for it: `[tabs]="['thumbnails', 'attachments']"`, with the array in a field of your component.

:::caution
**Nothing checks what is in an attachment.** It is a file that the document brings, of any kind, and it is as safe as whoever made the document. When the documents are not yours, think of it before you show the list. The viewer never opens an attachment by itself: it only gives it to the reader.
:::

## From your app

Each one has an `id`, a `name` and a `description`: see [`WjPdfAttachment`](../../reference/#wjpdfattachment). The `id` is good only for this document.

```ts
const invoice = viewer.attachments()?.find(({ name }) => name === 'factur-x.xml');
if (invoice) {
  // To the reader, with its name or with one of yours.
  await viewer.downloadAttachment(invoice.id);
  // To your app.
  const bytes = await viewer.getAttachment(invoice.id);
}
```

- **The name** has no folders and no letters that cannot be seen, which could hide what kind of file it is. It can still have two endings, such as `photo.jpg.exe`, and some systems do not show the last one. One that you give is used as it is.
- **The size** is not known before the file is read. A small attachment can be very large once it is open, and it can fill the memory of the page.
- **With a password.** Some documents open without a password but ask one for their attachments. The viewer cannot ask for it: the two methods fail with a `WjPdfError` whose `kind` is `'password'`, and the list says it under the name.

A file that a note of the document carries, on a page, is not in the list.
