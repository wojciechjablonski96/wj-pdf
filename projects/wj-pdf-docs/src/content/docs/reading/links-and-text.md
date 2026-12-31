---
title: Links and text
description: What the links of a document do, how to stop them, and what is copied.
---

## Links

A link inside the document goes to its place. A link to the web, a `mailto:` or a `tel:` opens in a new tab, which cannot reach the app.

The address of a link is written by who made the document. The viewer shows only links with `http`, `https`, `mailto` or `tel`, never one with `javascript:`, `data:` or `file:`, nor one with a user name or a password in it, nor one
longer than 8,192 characters.

- **A shown link can still go anywhere.** Its text can name another site, it can cover the whole page, and its address can be in your app, where the reader is signed in. So the app must not change data at a `GET`.
- A link inside the document does not change the address of the app. The browser can still open it in a new tab from its menu, and there the app starts as usual.
- "Next page" and other commands of the file, and attachments, are not links here. An address that is only written in the text is one when the app wants it: see [Addresses in the text](#addresses-in-the-text).
- The title of a link to the web is its address, as the browser opens it. A reader with the mouse sees it before the click.
- After a link inside the document, the focus is on the page where it leads: `Tab` and the arrows go on from there. When the link with the focus leaves with its page, the focus goes to the whole document. See
  [Accessibility](../accessibility/).

### Addresses in the text

Many documents have web addresses that their author did not make into links. `textLinks` does it:

```html
<wj-pdf-viewer src="/report.pdf" [textLinks]="true" />
```

For all the viewers of the app: `provideWjPdf({ assets: '/pdfjs/', defaults: { textLinks: true } })`. It is off when nobody says, because these links are guesses, and a guess can be wrong.

- What begins with `http://`, `https://`, `mailto:` or `www.` becomes a link, with the same checks as the others. An email address alone stays text.
- At the end of a line nobody can know whether an address goes on. When it looks as if it did, there is no link: half an address would open another page.
- A link of the author wins over a guess that touches it. A slanted line, as a watermark, has no link.
- The first 200,000 characters of a page are read. A scanned page has no text to read, or a hidden one that can say something else than the picture.

### Ask before leaving

To stop the external links, or to ask first, listen on the viewer. `auxclick` is for the middle button, and comes for the right one too. The menu of the browser cannot be stopped.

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

- A selection can go over many pages. The first 50 are copied, counted from where the reader began; the browser may colour the text of others too.
- `Ctrl+A`, or `Cmd+A`, selects the whole document and nothing of your app, when the focus is in the viewer: after a click on a page, for example. `viewer.selectAll()` does the same from a button of yours. A copy then has **all the pages**.
- That copy has at once the text of the pages near the window, and that of the whole document takes its place when it is read: about two seconds for 500 pages. Meanwhile the pointer shows that something is on its way, and a screen reader says "Copying", then "Copied".
- The first text stays when the reader goes to another window before the end, when your app is not served with HTTPS, or when the browser refuses. Another copy in the page stops this one.
- A copy of the whole document has up to 200,000 characters of each page and 30 million in all. A page that does not come in 30 seconds is left out.
- The copy is plain text, without fonts and sizes. A page whose text is not ready yet, or cannot be read, is missing from it, with a warning in the console in development mode. After a copy of the whole document a screen reader says how many.
- When the selection begins or ends outside the viewer, the browser copies it by itself: only the pages in the DOM, with no new line between two of them.
- Inside a shadow root, such as that of a component with `ViewEncapsulation.ShadowDom`, all copies are the browser's, and the selected pages are not kept.
- A drag that starts on a link selects nothing, as in any web page. One that starts elsewhere goes through the links.
- A scanned page is a picture: it has no text to select.
