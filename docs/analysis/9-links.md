# Links

Status: reviewed with egm on 2026-12-30, corrected, and approved by the owner the same day. Issue #9, step 9 of [the plan](../wj-pdf-plan.md). D1 to D14 are decisions of the plan, T1 to T8 those of
[the text layer](8-text-layer.md), L1 to L9 those of [the look](41-look.md), K1 to K8 those of this document.

## Problem

A link of a PDF is an area of the page with an action, kept apart from the drawing: pdf.js calls it a link annotation. Today the reader
sees a blue text and nothing happens at a click. pdf.js draws links in its `AnnotationLayer`, which needs the link service of its viewer; we do
not use that viewer (D1), so we make the elements ourselves from the data of `page.getAnnotations()`.

The file is written by a stranger. It chooses the address, the area and the destination of each link.

## Goals and non-goals

- A link inside the document goes to its page and position. A link to the web opens in a new tab.
- Links work with the mouse, a finger and the keyboard, and the keyboard goes on working after a link is followed.
- An address with a scheme outside `http`, `https`, `mailto` and `tel` never becomes the address of an element.
- One file resolves destinations, and the outline (step 13) uses it too.
- Not here: the `rotation` input (step 10), names of links that the app can translate and the rest of screen reader use (step 15), a way to go back
  after a link, addresses written as plain text in the page.

## The parts

| Part                   | Does                                                                                                                                              |
| :--------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ |
| `core/destinations.ts` | `resolveDestination(document, dest)`: the target, which is a page and an explicit destination, or `null`; `positionIn(page, target)`: from 0 to 1 |
| `core/links.ts`        | `showLinks(page, host, …)`: reads the links of a page, puts them over the text, and returns what removes them                                     |
| `core/mounted-page.ts` | says when the links of a page are made and removed (K5)                                                                                           |
| `core/engine.ts`       | `follow(target)`, called by a click on an internal link (K5), and the focus (K7)                                                                  |
| `core/viewer.css`      | the look of the links                                                                                                                             |

`core/links.ts` knows neither the engine nor the scroll: it gets a function to call when an internal link is followed.

## Decisions

### K1. Which links are shown

The first row that fits an annotation decides:

| The annotation                                                                              | Shown as         |
| :------------------------------------------------------------------------------------------ | :--------------- |
| its `subtype` is not `Link`: notes, and the buttons of forms, which can have an address too | nothing          |
| hidden in the file (flag 2)                                                                 | nothing          |
| with a `url` whose scheme is `http:`, `https:`, `mailto:` or `tel:`                         | an external link |
| with a `dest` that has a target (K4)                                                        | an internal link |
| any other                                                                                   | nothing          |

- We read `url` again with `new URL()`, check its `protocol`, and write its `href` in the element: what is checked is what is used. pdf.js alone is not
  enough, because it lets `ftp:` pass. `unsafeUrl`, which is what the file wrote, `javascript:` included, is never read.
- Not shown: named actions such as "next page", attachments, layers to turn on, forms to send, programs to launch, files. A relative address is not
  shown either, unless the file declares its own base: we do not know what it is relative to. pdf.js reads `www.example.com` as `http://www.example.com`.
- pdf.js finds the address in three simple scripts, such as `app.launchURL('…')`, and in the actions that open a program or a file, when what they open is on the web. It runs
  nothing, and the address passes the same check.
- **Limits, for a hostile file.** For each page, 5,000 areas (K2) are shown, counted in the order of the file before any destination is resolved; a `warn` says that there are more.
  A name is cut at 200 characters: a file can put the whole text of a page under each link.

### K2. The elements

After the text, each page gets one `div.wj-pdf-links`, as large as the page, with one `<a>` for each link, in the order of the file:

```html
<div class="wj-pdf-links">
  <a
    href="#page=12"
    aria-label="Chapter 2"
    draggable="false"
    style="left: 7%; top: 12%; width: 30%; height: 4%"
  >
    <span style="left: 0%; top: 0%; width: 100%; height: 50%"></span>
    <span style="left: 0%; top: 50%; width: 40%; height: 50%"></span>
  </a>
</div>
```

- The `<a>` has the rectangle of the link, and each `<span>` one of its areas: a link that begins at the end of a line and goes on in the next has two
  (`quadPoints`). A link without them has one, as large as itself.
- Only the spans take the pointer (`pointer-events: auto`; `none` on the layer and on the `<a>`), so what is between them stays text. The layer has `user-select: none`.
- A link is in % of the page, an area in % of its link. Both are computed once from the viewport at zoom 1, which includes the rotation written in the page. A zoom runs nothing.
- An area is cut at the edges of the page. A link with nothing left in the page is not shown: the keyboard would stop on something that is not seen.
- The layer is above the text (`z-index: 1`), also when the text arrives later.
- The borders that a file asks for its links, such as the red boxes of LaTeX, are not drawn. Mozilla's viewer draws them.

**The name** of the link is the text under it, which pdf.js gives as `overlaidText`. If that is empty or only spaces, it is the description written in the file (`contentsObj`), then the
address, or the number of the page. No word of ours is in it: step 15 brings texts that the app can translate.

### K3. External links

`target="_blank"` and `rel="noopener noreferrer"`, for `mailto:` and `tel:` too: the address may be handled by a web page, which would take the place of the
app. The browser does the rest, and shows the true address when the pointer is on the link.

There is no output for it. The links are real elements, so an app that wants to ask first listens to `click` and `auxclick` (the middle button) on the viewer and calls
`preventDefault()`. The README says so, with an example. The menu of the browser cannot be stopped.

### K4. Destinations

A destination is a name or a list: `[page, { name: kind }, …numbers]`. `resolveDestination` finds its page:

- a name is looked up with `getDestination`; not found is `null`;
- the page is a reference, resolved with `getPageIndex`, or already a number, from 0. In both cases a page outside the document is `null`: pdf.js does not check it;
- a reference to something that is not a page makes pdf.js reject: it is `null` too.

`positionIn` needs the page, because a page can be cut (`CropBox`) or rotated in the file. One number of the list decides the height at which the reader arrives: the top on an upright
page, the left on a page rotated by a quarter.

| Kind            | Top                                 | Left                                |
| :-------------- | :---------------------------------- | :---------------------------------- |
| `XYZ`           | 4th                                 | 3rd                                 |
| `FitH`, `FitBH` | 3rd                                 | none                                |
| `FitV`, `FitBV` | none                                | 3rd                                 |
| `FitR`          | 6th or 4th, the upper on the screen | 3rd or 5th, the upper on the screen |
| `Fit`, `FitB`   | none                                | none                                |

The number goes through the viewport of the page, and is limited to 0–1. When it is missing, the position is 0. Tried: on a page cut from 100 to 742, the height 421 is
exactly the middle.

**The zoom of a destination is ignored**, and so is the place across the page: the reader keeps their own zoom. Mozilla's viewer changes it, and has an option not to. For `page-width`,
the default, a change would also turn the word into a number.

### K5. When links are made and followed

**Made** like the text (T1): after the first drawing has succeeded or failed, only for a page near the window. A page that only a selection keeps has no links: up to 50 far
pages would be in the way of `Tab`. Its links are removed with its drawing, and made again when it is near.

- The destinations of a page are resolved together, and then all its links are shown: a link without a target must not appear, and the page goes in the `href`.
- One destination that fails loses only its own link. After 30 s, the time limit of T1, the links known by then are shown.
- If the links cannot be read, or the time is over, there is a `warn`, never a `pageFailed`: the page can be read without them. pdf.js fails also when the text under
  the links is bad.
- After each wait, nothing is done if the page was unmounted or the document closed, and no `warn` is given.

**Followed**: `follow(target)` asks for the page, computes the position and does what `goTo` does. `Place` keeps the page and the position, so a page whose size is known later does not
move the reader (D4). pdf.js has often read the page already; otherwise it took about 1 ms.

- While the file arrives, the page can take much longer. After **one second**, or at once if the page fails, the reader goes to its start, and stays there: a second jump, when they
  have begun to read, would be worse than an imprecise one. The second is a choice, not a measure.
- A click that waits is forgotten when the reader scrolls, at any other change of place (`goTo`, the `page` input, another link), and when the document closes.

### K6. Internal links are never opened in a new tab

`href="#page=12"` makes the link reachable by keyboard and gives it the look and the menu of a link. `core/links.ts` always calls `preventDefault()` at `click`, and follows the link, with
`Ctrl` too. At `auxclick` with the middle button it only calls `preventDefault()`: nothing happens. Otherwise the browser opens a second copy of the app at its first page: tried in
Chromium.

The address of the app never changes: its router may use the `#`. "Open in a new tab" in the menu of the browser cannot be stopped, and opens the
app at `#page=12`. It is a known limit.

### K7. The focus

Tried in Chromium: after `Enter` on a link to page 50, the page of the link leaves the DOM and the focus falls on `body`. The arrows scroll nothing, and
`Tab` goes to what the app has after the viewer. The same happens without following it: `Tab` to a link, then `Page Down` until its page leaves.

One rule covers both: **when what has the focus leaves the DOM with its page, and nothing else has taken the focus, the scroller gets it**, without scrolling.

- The scroller never leaves, and already has a ring (L8). The browser shows the ring only for the keyboard. It gets a `tabindex="-1"` only while it has this focus: with one that
  stays, `Tab` no longer reaches a document without links in Chromium, which otherwise lets it stop on what scrolls. A contract test found it.
- The engine keeps the last element of a page that received the focus, and looks at it in `keepPlace`, which runs after each render, and when it removes the links of a page that stays.
- Tried: the arrows and `Page Down` go on scrolling, with the keyboard and after a click.

**The price**: `Tab` then goes to the first link of the mounted pages, which can be on the page before the one in view, and the view goes back to it. Giving the focus to the page of the
destination avoids it only until that page leaves, and needs more rules. Step 15, which owns the keyboard, looks at it again.

`Tab` from the last link of a page goes to the first of the next one, which is mounted, and the page follows (tried). Where the next link is further than the
mounted pages, `Tab` leaves the viewer: this too is for step 15.

### K8. Links, selection and look

- **A drag that selects** must go through links as if they were not there. Tried: a selection that arrives on a link stops growing, because the link covers
  the text. So from a press inside the viewer to its end, links do not take the pointer, unless the press is on a link.
- **A drag that begins in the margin** gets the class of T6, `wj-pdf-selecting`, when the pointer reaches the text. In a table of contents links can cover all of it. The first idea was
  to count an area of a link as text, but the contract test showed that such a selection never begins. With the rule above it is the same as without links.
- **A drag that begins on a link** selects nothing, as in any web page, and drags no picture of the link (`draggable="false"`).
- **The look**: nothing until the pointer comes, because the file already draws its links. Then the areas get a light colour, a new property,
  `--wj-pdf-link-hover-background`: `rgb(59 91 169 / 12%)`, and in the Material theme `primary` at 12 %. A link with the focus of the keyboard has a ring of 2px inside each
  area, because the page cuts what is out of it, in the colour of the ring of L8. Both are on the paper, so they are the light ones (L2). With forced colours the ring is `Highlight`.
- `viewer.css` reads each property in one place, and a test checks it: `--wj-pdf-focus-ring-color` goes in a private variable of `.wj-pdf-viewer`, used by both rings. `light-dark()` is
  still resolved where the variable is used.

## Security

| What a hostile file can try                      | What happens                                                                                                               |
| :----------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------- |
| `javascript:`, `data:`, `file:`, `blob:`, `ftp:` | not shown (K1). Also with a tab inside, a space before or other capitals: `new URL()` reads it as the browser does         |
| HTML in a name or in a text                      | only attributes and properties of elements are set, never HTML. The text of a name can be `javascript:…`, and is only text |
| the opened page acts on the app                  | `noopener` and `noreferrer`: it has no `window.opener` and no address of the app                                           |
| a text that says one site, an address of another | possible, as in any document. The browser shows the true address, and we never hide or change it                           |
| a link as large as the page                      | possible: a click opens a tab, never replaces the app                                                                      |
| an `http` address of the app itself              | possible, as from any web page: the app must not change data at a `GET`                                                    |
| too many links or areas, long names or addresses | the limits of K1, and at most 8,192 characters for an address. They protect the DOM only: see below                        |
| `https://bank.example@other.example`             | not shown: it looks like the first site and goes to the second                                                             |
| numbers without sense                            | positions are limited to 0–1, areas to the page; what is not a finite number counts as missing                             |
| scripts of the PDF                               | never run: scripting stays off                                                                                             |

**A known limit: memory.** For each link pdf.js collects all the text under it, and sends it to the page before any limit of ours. A file of 2 KB with 5,000 links over the same 3,000
characters took 1.3 s and 990 MB in Node, one with 20,000 took 7.1 s and 2.9 GB (`ecc:security-reviewer`). `getAnnotations` has no option against it.

`ecc:security-reviewer` read the code before the pull request, as the plan asks.

## Measures

Taken on 2026-12-30 with pdf.js 6.5.438: the data in Node, the behaviour in headless Chromium 161 with links added by hand to the built host.

- **What pdf.js says** of about 40 links. `javascript:` (also ` JavaScript:` and `java<tab>script:`), `data:`, `file:`, `blob:`, relative addresses and `//host`
  have no `url`. `ftp:` has one. A page number of 99 or −1 is given as it is.
- **Reading the links**: 3.7 ms for 100, 273 ms for 20,000. For their names, pdf.js reads the text of the page again, but only in a page with links. This happens
  after the drawing, so the first ink does not wait.
- **Resolving**: 100 names 3.7 ms, 100 references to different pages about 1 ms, 20,000 references to 2,000 pages 126 ms. `getPage` of a page not yet read 0.9 ms.
- **DOM**: 20,000 links, one area each, 36 ms to make and 68 ms of layout.
- **`npm run bench`** with the finished code, on files without links: the first ink is 0.87 to 1.03 times that of ng2-pdf-viewer (limit 1.3), the frame p95 of the scroll by script
  1.00 to 1.01 (limit 1.1), and that of the wheel 0.99 to 1.00.

## Files

| File                                                          | Content                                                                  |
| :------------------------------------------------------------ | :----------------------------------------------------------------------- |
| `core/destinations.ts`, `core/links.ts`                       | K1, K2, K3, K4, K6                                                       |
| `core/mounted-page.ts`, `core/engine.ts`                      | K5, K7                                                                   |
| `core/selection.ts`, `core/viewer.css`, `theme/material.scss` | K8                                                                       |
| `e2e/fixtures/make-pdf.mjs`                                   | `links.pdf`                                                              |
| `e2e/contract/links.spec.ts`, `e2e/contract/viewer-page.ts`   | the contract tests                                                       |
| `projects/wj-pdf/README.md`                                   | links are there; K3 with its example; the limits of K6; the new property |
| `docs/wj-pdf-plan.md`                                         | the changes below                                                        |

The public API does not change: `npm run api:pdf` must give the same report. It is one pull request.

## Tests

| Where                        | Cases                                                                                                                                                                                                                                                                                                                                                                                                                               |
| :--------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/destinations.spec.ts`  | each kind of K4, upright and rotated by 90, 180 and 270; missing numbers; a cut page; a name found, not found, and wrong; a page outside the document; a reference to another object                                                                                                                                                                                                                                                |
| `core/links.spec.ts`         | each row of K1, with the forbidden schemes written in several ways; one and two areas; an area cut and one outside; each kind of name; both limits; one destination that fails; the time limit; a failed reading; unmounted or closed while it waits                                                                                                                                                                                |
| `core/mounted-page.spec.ts`  | links after the drawing, also a failed one; none for a page that a selection keeps, and again when it is near                                                                                                                                                                                                                                                                                                                       |
| `core/engine-links.spec.ts`  | the place after a click; one second without the page; a page that fails; each way to forget a click; the focus when a page leaves, when its links leave, and when the app has taken it                                                                                                                                                                                                                                              |
| `e2e/contract/links.spec.ts` | a named and an explicit destination; another position of the same page; `Enter`, then the arrows; a focused link that scrolls away; an external link opens a tab without `opener`, and the app stays; the forbidden ones are not in the DOM; the middle button; a link in two lines; a selection that crosses a link, and one from the margin of a table of contents; the text under a link at zoom 0.5 and 3 and on a rotated page |

The external link goes to an address that Playwright answers itself: no test needs the network. In `mixed.pdf` the title of page 1 is already a link, which now works: the tests that click
there must be looked at.

## Alternatives considered

- **The `AnnotationLayer` of pdf.js**: it needs a link service, brings the styles of forms and notes, and we would still have to filter its links (D1).
- **One `<a>` for each area**: simpler, but a link in two lines would be two stops of `Tab` and two names.
- **`clip-path` on one `<a>`**, as pdf.js does: no element for each area, but it cuts the focus ring too.
- **Internal links without `href`**, with `role="link"`: no "open in a new tab" that goes to the wrong place, but the browser no longer helps with the keyboard.
- **The focus on the page of the destination**: K7.

## Risks

- **Firefox and WebKit** were not tried: Windows blocks them here, and CI will be the first. Safari does not give the focus to a link that is clicked, so there K7 does nothing after a click.
- **Not tried**: a finger, a screen reader, a file that arrives in parts, `mailto:` and `tel:` in a new tab, which may leave an empty tab in some browsers.
- **A link in a layer that the file hides** is shown and works: pdf.js only tells which layer it is in.

## Changes to the plan

- D15, new: the decisions of the owner.
- Step 9, "Files" and "Do": add `core/selection.ts`, the focus of K7, and that internal links do not open a new tab.
- Step 13: the outline shares `core/destinations.ts`. It goes to its entries with `outline.goTo` ([O1](13-outline.md)), and decides by itself about the focus.
- Step 15: the order of `Tab` between far links, and after a link is followed (K7).
- Risks, "Hostile PDFs": add the limits of K1, and that `unsafeUrl` is never read.

## Decisions of the owner

Taken on 2026-12-30, as recommended. They are D15 of the plan:

1. **K4**: a link does not change the zoom, also when the file asks for one.
2. **K6**: an internal link never opens a new tab and never changes the address of the app.
3. **K1**: named actions such as "next page" are not shown.
4. **K8, K2**: links have a light colour under the pointer, and the borders that a file asks for are not drawn.
5. **K7**: the focus goes to the scroller, and the order of `Tab` waits for step 15.
6. **K3**: no output for external links; the app can stop them with `preventDefault()`.
