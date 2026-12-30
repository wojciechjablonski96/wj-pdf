# Rotation and page fit

Status: reviewed with egm on 2026-12-30 and corrected, and approved by the owner. Issue #10, step 10 of [the plan](../wj-pdf-plan.md). D1 to D16 are decisions of the plan, T1 to T8 those of
[the text layer](8-text-layer.md), L1 to L9 those of [the look](41-look.md), K1 to K8 those of [the links](9-links.md), R1 to R9 those of this document.

## Problem

A page scanned on its side cannot be read: the reader has to turn it. And a reader who wants to see a page as a whole has to look for the right zoom by hand, again at each size of
the window.

The plan already gives the API: an input `rotation: 0 | 90 | 180 | 270`, and `'page-fit'` as a value of `zoom`. This document says how they work with what is there: a drawing, a text and
links one over the other, a place that is a page and a part of its height (D4), and pages whose size is known late.

## Goals and non-goals

- `rotation` turns every page clockwise, added to the rotation that the file gives to each page. Text, links and selection stay on the letters.
- A turn keeps the current page, and four turns bring back the same place.
- `zoom="page-fit"` gives the current page the largest size at which it is seen whole, in a wide window and in a tall one.
- A link still brings its target into the window, at each rotation.
- Not here: buttons, the rotation of one page only, a gesture, a rotation that the component writes by itself, saving the rotation in the file.

## The parts

| Part                                            | Does                                                                                                |
| :---------------------------------------------- | :-------------------------------------------------------------------------------------------------- |
| `core/layout.ts`                                | `turned(size, rotation)`: the size after a turn; `pageFitScale(window, page)`                       |
| `core/engine.ts`                                | the rotation as a signal, brought to one of the four values; the turned sizes; the zoom of page fit |
| `core/mounted-page.ts`                          | one sheet for each page, which holds the drawing, the text and the links (R1)                       |
| `core/viewer.css`                               | turns the sheets                                                                                    |
| `core/destinations.ts`, `core/link-follower.ts` | where a target is on a turned page (R8)                                                             |
| `ng/viewer.ts`, `ng/viewer.html`                | the input, and the rotation as a class on the content, next to the zoom                             |

## Decisions

### R1. The browser turns the pages

Today the drawing, the text and the links are three children of the page host. They go in one element more, the sheet: the page as the file gives it. The host has the size of
the turned page, and CSS turns the sheet inside it.

```text
.wj-pdf-content.wj-pdf-turned-90      the zoom and the rotation
  .wj-pdf-page                        the host: the size of the page as it is seen
    .wj-pdf-sheet                     the page as in the file, turned by CSS
      canvas, .wj-pdf-text, .wj-pdf-links
```

```css
.wj-pdf-sheet {
  position: absolute;
  inset: 0;
  transform-origin: 0 0;
}

.wj-pdf-turned-90 .wj-pdf-sheet,
.wj-pdf-turned-270 .wj-pdf-sheet {
  inset: 0 auto auto 0;
  width: calc(var(--wj-pdf-zoom) * var(--wj-pdf-sheet-width) * 1px);
  height: calc(var(--wj-pdf-zoom) * var(--wj-pdf-sheet-height) * 1px);
}

.wj-pdf-turned-90 .wj-pdf-sheet {
  transform: rotate(90deg) translateY(-100%);
}
```

At 180 the transform is `rotate(180deg) translate(-100%, -100%)`, at 270 `rotate(270deg) translateX(-100%)`: the same as for a text whose page is rotated in the file. The real stylesheet writes
the variables that come from outside with `--global--`.

- **A turn draws nothing by itself.** It changes a class and the sizes of the hosts. When it also changes the zoom, as `'page-width'` does at a quarter turn, the pages are stretched at once and
  drawn again after 150 ms, as for any zoom (D6). In both cases the text and the links are not made again on the pages that stay mounted, so the selection and the focus stay.
- `mounted-page.ts` makes the sheet when the page has arrived, writes the two variables, which are the sides of the page in the file at zoom 1, and removes it when the page is unmounted.
- The sheet turns about its corner. About its centre, half pixels appear, and the drawing changes even without a turn.
- At 0 there is no `transform`: there is one element more, and what is seen is the same.
- The links are in % of the sheet and the text follows its variables, so `core/links.ts`, `core/text-layer.ts` and `core/page-canvas.ts` do not change.
- The light of a page that waits (L7) stays on the host, and is not turned.

### R2. The values of `rotation`

- The type is `WjPdfRotation = 0 | 90 | 180 | 270`, exported.
- An app without strict types, or one that adds 90 at each click, can give 360 or −90. A multiple of 90 is brought into the range. Anything else, such as 45 or `NaN`, counts as 0.
- It is an input and not a model: only the app changes it. It stays when `src` changes, like `zoom`.

### R3. The sizes are kept as in the file

There are two computed lists: the sizes as in the file, with the rotation of the file, and the same sizes turned by the reader. The layout uses the second. **`keepSize` compares a page that
arrives with the first.** With the second, at 90 and 270 a landscape page in a portrait document would look like page 1, and its size would never be kept.

So a turn before a page has arrived, or while it arrives, needs nothing more. `'page-width'` goes on using page 1 (as the plan says), turned.

### R4. A turn keeps the page and the part of its height

The anchor of D4 does not change with a turn. The page at the top edge stays the current one, and what is above the edge is the same part of its height as before.

The words at the top edge do change: the top of a turned page is another side of it. No rule can keep them there, because the same line is now a column. The gain is that the page
never changes and that four turns bring back the very same place. Mozilla's viewer goes to the start of the page instead, and loses the place.

`goTo(page, position)` keeps its meaning: a part of the height, as the reader sees the page.

### R5. Page fit

The zoom is the smaller of the two that make the page fit:

```text
(width of the window − 32) / width of the page
(height of the window − 32) / height of the page
```

- 32 is the space at the two sides, or the space above the page and below it (`GAP`), so the shadow is seen on all sides.
- The width is that inside the vertical scrollbar, as for `'page-width'`. **The height is that of the whole scroller, with the horizontal scrollbar in it** (`offsetHeight`). Otherwise, in a
  document with a page wider than the others, the scrollbar appears because of the zoom and changes the zoom. When it is there, it covers the space below the page. That is 16 px, and the scrollbar is
  15 in Chromium here; where the system makes it larger, it covers a pixel or two of the page.
- This height is a signal of its own. `Place` needs the present one, which excludes the scrollbar and is 0 when the viewer is hidden; page fit keeps the last one above 0. Only `measure()` writes it,
  never `keepPlace`: like the width, it changes the layout.
- The zoom is kept between 0.1 and 10, as always: a page of 10 m is not seen whole.
- A page not seen yet counts as large as page 1, as everywhere (see "Sizes" in the plan). When it arrives, the zoom is corrected and the place kept.
- Ctrl and the wheel start from `effectiveZoom()` and write a number, as from `'page-width'`.

### R6. The page that page fit looks at

In most documents all pages are equal, and there is nothing to choose. In the others the plan says "the whole current page", and there are three ways:

| Which page                                   | In a document of mixed sizes                                                                                                  |
| :------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------- |
| **the current one, always** (recommended)    | The current page always has the size that fits. While the reader scrolls, the zoom changes at each page of another size       |
| the one of the last request (`goTo`, a turn) | The zoom is still while the reader scrolls, but the current page can be cut, or small                                         |
| page 1, or the largest                       | One zoom for all, as for `'page-width'`. With page 1 a larger page is cut; with the largest, one map makes all the text small |

The first has no hidden state: what is seen depends only on the current page. It cannot swing: the zoom follows the anchor, only the reader writes the anchor, and a scroll that the zoom
causes does not (D4).

The zoom reads the index of the anchor, limited by the number of pages, and **never `place.page` or the offsets**, which depend on the zoom: it would be a circle.

The price:

- The drawings of the mounted pages are made again at each change of size, 150 ms after the last one (D6), and the thumb of the scrollbar makes small jumps.
- **Near the end of the document `page` can stop before the last.** Tried with two landscape pages at the end of a portrait document, in a window of 500×900: at page 9 of 10 the zoom becomes
  smaller, the last two pages are both whole in the window, and there is nothing left to scroll, so `page` says 9. `goTo(10)`, or a "next" button of the app, does go to 10. It is not new:
  today `goTo` to the page before the last, when both are in the window, ends in the same state. It stays a known limit.

### R7. Choosing page fit goes to the start of the page

If `'page-fit'` kept the place like any other zoom, a reader in the middle of a page would see the end of it and the start of the next. So **when `zoom` becomes `'page-fit'`, the reader goes
to the start of the current page**. It is the only value of `zoom` that moves the reader.

Only then, and not with the first inputs: when the document opens, `page` decides. A `page` or a `src` given in the same update is applied after it, and wins. A resize, a turn or a late size
keeps the place, as always.

### R8. Links on a turned page

`positionIn` (K4) reads the target through a viewport turned as the reader sees it: `page.rotate + rotation`. The table of K4 then gives the right number, with the top on an upright page and
the left on one turned by a quarter.

pdf.js gives `/Rotate` as the file writes it. A file that writes a text, as `(90)`, or a list would make this sum a text, and the document would not open. So the rotation of the file goes
through `toRotation` too, in `pageViewport`, the only place that reads it.

One thing is new. At 180 and 270 the text goes on upwards: with the target at the top edge, its words would be just above the window. **At these two rotations the target goes near the bottom
edge of the window**, 16 px above it. The rotation of the file does not count, because the file is turned to be read.

The place stays what it is, a part of the page that is at the top edge. For these rotations it is

```text
max(0, position of the target − (height of the window − 32) / height of the page)
```

While the viewer is hidden the window has no height: the last one counts, as in R5.

For example, an A4 page at zoom 1 is 1123 px high. Its target is at a quarter of the page in the file, so at 0.75 when it is turned by 180. A window of 800 px shows 0.68 of the page, and the
reader goes to 0.07.

- **The page of the target is always the current one**, because the result is never below 0. When the page is shorter than the window, and so always with `'page-fit'`, the reader goes to its start and
  sees all of it.
- After that it is a place like any other: a resize keeps the top edge, not the target.
- The engine does it: it knows the window and the layout. It first goes to the page, because with `'page-fit'` that can change the zoom, and then computes the height. `LinkFollower` has the page
  in its hands, and gives its size to `keepSize` before all this: the layout may not know it yet.
- `positionIn` now returns `null` when no number of the destination is a height as the reader sees it: `Fit`, or `FitH` on a page turned by a quarter. The reader then goes to the start
  of the page, at any rotation. Today it returns 0, which is also a real place.
- For `FitR` at 180 and 270 it takes the lower of the two sides on the screen. With the upper one, all the rectangle would be below the window.
- The rotation in use is that of the moment when the page has arrived, not that of the click (K5).
- The place across the page is still ignored (D15). A page turned by a quarter and wider than the window can have its target out of sight at one side.

### R9. What follows from D2

`EngineInputs` gets `rotation`, and the engine gives it back as a signal for the class of the content. React and Vue will do the same. In `update` the order is: zoom, rotation, `src`,
password, page. A change of `rotation` with `page` in the same render goes to the page that is asked.

## Measures

Taken on 2026-12-30 in headless Chromium 161 with pdf.js 6.5.438, on a prototype of these decisions built from the library. The prototype is not in the repository.

- **Text over the letters**, with the measure of step 8 on the canvas turned in the same way: page 3 of `text.pdf` and the four pages of `text-rotated.pdf`, at zoom 0.5, 1 and 3 and at the four
  rotations. At least 99.3 % of the dark pixels are under the text, and at most 61 % with the text moved by half a line. The last page at zoom 0.5 is missing: it does not reach the top of the window.
- **A turn**, at zoom 1: about 1 ms until the page has its new layout, in `heavy.pdf`, `text.pdf` and `mixed.pdf`. The five canvases are the same elements before and after, and the selection stays.
- **The place**: at page 40 and 0.37 of its height, four turns give page 40 each time and then the same `scrollTop`. The same at the end of the 500 pages.
- **Scrolling by script**: p95 of 18 to 21 ms, turned or not. `npm run bench` was not run.
- **Links**: from `links.pdf` at the four rotations, each of the five links goes to its page, and the computed place of the target is in the window. No word is written there in the fixture:
  the contract test adds it. The prototype did not have the last corrections of R8: `null`, the lower side of `FitR` and the size of a page not seen yet.
- **Page fit**, with visible scrollbars, in 1400×700 and in 500×900: after a `goTo` to each of the pages 1 to 6 of `mixed.pdf`, which has pages of several sizes, the page is whole.
- **The wheel with page fit**, in the same document and windows: 400 steps down and 400 up. The reader never went back, and nothing moved at rest. Near the end of a document there is the limit of R6.
- **Sharpness**: a drawing turned by CSS was compared with one that pdf.js draws already turned, at three zooms, four pixel ratios and the three turns, by the contrast between
  neighbouring pixels. Neither wins: mostly between 0.6 and 1.5 times, with a worst case of 0.31 at 180°, zoom 1.13 and pixel ratio 1. The next section gives the likely reason.

### Found on the way: a softness that is already there

It does not depend on the rotation. A canvas has a whole number of pixels, and CSS stretches it to the exact size of the page: 896 pixels on 896.41, for example. The browser then mixes
neighbouring pixels. In the viewer of today, a canvas shown at exactly its own pixels has more contrast in 9 of the 15 combinations of zoom and pixel ratio that were tried, up to 1.7 times,
and the same or less in the others.

It is not part of this step. It would be an issue of its own, which also helps the turned pages. To see if it is worth it, it must be tried in the three browsers.

## Files

| File                                                                                   | Content                                                                 |
| :------------------------------------------------------------------------------------- | :---------------------------------------------------------------------- |
| `core/rotation.ts`, new                                                                | R2: the type, its values, and which ones put the text upwards           |
| `core/layout.ts`, `core/place.ts`                                                      | R3, R5; the index of the anchor, for R6                                 |
| `core/engine.ts`                                                                       | R2 to R9, and its contract with a component, in the comment of `Engine` |
| `core/mounted-page.ts`, `core/viewer.css`                                              | R1, and the rule `.wj-pdf-page > canvas`, which must name the sheet     |
| `core/page-viewport.ts`, `core/destinations.ts`, `core/link-follower.ts`               | R8                                                                      |
| `ng/viewer.ts`, `ng/viewer.html`, `public-api.ts`                                      | R2, R9                                                                  |
| `testing/engine-host.ts`, `e2e/hosts/angular/`, `e2e/contract/host-api.ts`             | `rotation` and `'page-fit'` in the hosts of the tests                   |
| `e2e/contract/viewer-page.ts`                                                          | `inkUnderText` on a turned sheet                                        |
| `e2e/contract/links.spec.ts`, `e2e/contract/look.spec.ts`, `core/mounted-page.spec.ts` | they look for the canvas as a child of the host                         |
| `e2e/fixtures/make-pdf.mjs`, `e2e/fixtures/links-source.mjs`                           | a word at the place of each target of `links.pdf`                       |
| `e2e/contract/rotation.spec.ts`, `e2e/contract/page-fit.spec.ts`                       | the contract tests                                                      |
| `projects/wj-pdf/etc/`, `projects/wj-pdf/README.md`                                    | the report of the public API, which changes; the input and page fit     |

`core/page-canvas.ts`, `core/text-layer.ts` and `core/links.ts`, which the plan lists, do not change (R1). It is one pull request.

## Tests

| Where                           | Cases                                                                                                                                                                                                                                                                                                                                                                                                                          |
| :------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/layout.spec.ts`           | a size at the four rotations; page fit limited by the width, by the height, and by 0.1 and 10                                                                                                                                                                                                                                                                                                                                  |
| `core/engine-rotation.spec.ts`  | each value of R2, wrong ones included; at 90, a landscape page that arrives in a portrait document; the sizes with a late page, before and after a turn; the same anchor after a turn; `rotation` with `page` and with `src`                                                                                                                                                                                                   |
| `core/engine-zoom.spec.ts`      | page fit: each page of another size; a scroll that it causes does not change the page; hidden and shown again; a horizontal scrollbar changes nothing; the start of the page when it is chosen, not at a resize nor with the first inputs, and not when `page` comes with it; the end of a document with two landscape pages, and `goTo` to the last; Ctrl and the wheel from it                                               |
| `core/destinations.spec.ts`     | each kind of K4 at the four rotations of the reader, on pages at the four rotations of the file; `null` when there is no height; the lower side of `FitR`                                                                                                                                                                                                                                                                      |
| `core/engine-links.spec.ts`     | at 180 and 270: the target near the bottom edge, in the lower and in the upper part of its page, with page fit, and on a page of another size not seen yet; the start of the page without a height; a turn while a click waits                                                                                                                                                                                                 |
| `core/mounted-page.spec.ts`     | one sheet with the three layers, and its removal                                                                                                                                                                                                                                                                                                                                                                               |
| `e2e/contract/rotation.spec.ts` | the measure of step 8 at the four rotations, also with `text-rotated.pdf`; a selection by mouse on a turned page, and its copied text; a click on a link brings its word into the window, at the four rotations; a turn keeps the page, the place and the selection, and at a numeric zoom the same canvases                                                                                                                   |
| `e2e/contract/page-fit.spec.ts` | page fit in a wide and in a tall window, on pages of other sizes, with visible scrollbars; page fit after a turn                                                                                                                                                                                                                                                                                                               |

`inkUnderText` compares the pixels of the canvas with the boxes of the text on the screen. On a turned page it first draws the canvas turned in the same way, and moves the boxes across
the lines as they are seen.

At the end, `npm run bench`: the extra element for each page must not cost anything.

## Alternatives considered

- **Draw again, turned**, as pdf.js does: with a page such as those of `heavy.pdf` the reader waits at each turn, the text and the links must be made again, and the selection is lost. The drawing is
  sharper in some cases and softer in others.
- **Turn at once and draw again later**, as for the zoom (D6): two states for each page, and in most cases nothing to see for it.
- **At 180 and 270, a link goes to the start of its page**: much less code than R8, but the target can be out of sight on a page taller than the window.
- **Turn the three layers one by one**: no extra element, but the same rule three times, and the text already has a transform for the rotation of the file.
- **Turn the whole content**: the scroll would go sideways.
- **`page-fit` with the height inside the scrollbar**: see R5.

## Risks

- **Firefox and WebKit** were not tried: Windows blocks them here, and CI will be the first. A selection inside a turned element is what may differ.
- **Not tried**: a finger, a high-resolution wheel with page fit in a document of mixed sizes, a drag of the scrollbar by hand there.
- **CSS of an app** that names `.wj-pdf-page > canvas` stops working: the structure of the page is not public, and nothing is published yet.

## Changes to the plan

- D16, new: the decisions of the owner.
- "Public API": `WjPdfRotation` in the list of the types; the rules for `rotation` and for `'page-fit'`.
- Step 10, "Files": as above.
- Step 14: the thumbnails follow `rotation`.

## Decisions for the owner

All six were taken as recommended. The first five are D16 of the plan.

1. **R1**: the browser turns the pages. They are drawn again only when the turn also changes the zoom, as with `'page-width'`. _Recommended._
2. **R4**: a turn keeps the page and the part of its height, not the start of the page as Mozilla's viewer does. _Recommended._
3. **R6**: page fit follows the current page always, so in a document of mixed sizes the zoom changes while the reader scrolls, and near its end `page` can stop before the last. _Recommended_; the other choice is the page of the last request.
4. **R7**: choosing page fit goes to the start of the current page. _Recommended._
5. **R8**: at 180 and 270 the target of a link goes near the bottom edge of the window. _Recommended_; the simpler choice is the start of the page.
6. **The softness that is already there**: an issue of its own, after this step. _Recommended._
