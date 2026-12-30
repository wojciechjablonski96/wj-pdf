# The look

Status: approved by the owner on 2026-12-29: the look A, and the Material 3 look on it. Issue #41, between step 8 and step
9 of [the plan](../wj-pdf-plan.md). D1 to D14 are decisions of the plan, L1 to L9 those of this document.

## Problem

The viewer has almost no look. Pages have no edge and no shadow, and nothing is behind them: in a white app they cannot be told
from the background ([picture](41-look/today.png)). The first page touches the top. A page that is not drawn yet looks like an
empty one. The only colour, the one of the selection, cannot be changed by the app without a rule on our inner classes.

## Goals and non-goals

- A finished look with no work from the app, light and dark.
- The app changes each colour with a `--wj-pdf-*` property, and all of them at once with a theme file for Material 3.
- Links, search, outline and thumbnails (steps 9 to 14) add their own properties with the same rules.
- Not here: a toolbar (the plan says no), a dark paper, a picture for a page that failed (the app has `pageFailed`), and anything
  while the document loads: only the background is seen, and the app has `status` and `progress`.

## The proposals

Pictures of the real component, with throwaway styles. In each: light above, dark below; reading with a selection, a page that
waits with the focus ring, a phone. The bar at the top belongs to the sample app, not to the library.

|                   | [A. Desk](41-look/a.png)           | [B. Flat](41-look/b.png) | [C. Gallery](41-look/c.png)                                                            |
| :---------------- | :--------------------------------- | :----------------------- | :------------------------------------------------------------------------------------- |
| Background        | neutral grey                       | almost white             | blue grey                                                                              |
| Page              | thin edge, soft shadow, 2px corner | edge only, square corner | wide shadow, 6px corner                                                                |
| Between the pages | 16px                               | 12px                     | 28px                                                                                   |
| At the two sides  | 32px in all                        | 24px in all              | 64px in all                                                                            |
| Selection         | blue                               | yellow                   | brighter blue                                                                          |
| A page that waits | a soft light that moves            | white                    | three dots                                                                             |
| For               | any app; the paper stands out      | dense, sober apps        | one document in the middle of a screen                                                 |
| Against           | the least personal                 | the least pleasant       | a phone loses 32px more than with A; round corners cut a drawing that reaches the edge |

**Chosen: A.** It is finished without imposing a colour on the app, and takes little room on a phone.

[Material 3](41-look/material.png) is drawn on A with the baseline colours, written by hand: Angular Material is not installed
here.

## Decisions

### L1. The properties

| Property                        | Default, light / dark                     | Material 3                    |
| :------------------------------ | :---------------------------------------- | :---------------------------- |
| `--wj-pdf-background`           | `#e9e9ee` / `#1b1b1f`                     | `surface-container`           |
| `--wj-pdf-page-border-color`    | `#0000001a` / `#ffffff1f`                 | `outline-variant`             |
| `--wj-pdf-page-shadow`          | `0 1px 2px` and `0 6px 16px`, see below   | not set                       |
| `--wj-pdf-page-border-radius`   | `2px`                                     | not set                       |
| `--wj-pdf-page-waiting-color`   | `#e4e4ea`                                 | not set                       |
| `--wj-pdf-selection-background` | `rgb(59 91 169 / 30%)`                    | `primary` at 30 %             |
| `--wj-pdf-scrollbar-color`      | `#80808a` / `#70707a`, then `transparent` | `outline`, then `transparent` |
| `--wj-pdf-focus-ring-color`     | `#3b5ba9` / `#a9c0f5`                     | `primary`                     |

The two colours of the shadow are `#0000001f` and `#00000014` in light, `#0009` and `#0006` in dark. `light-dark()` takes colours
only, so it is one list with two colours that change.

`viewer.css` never sets the properties: it only reads them, each in one place, as
`var(--global--wj-pdf-background, light-dark(#e9e9ee, #1b1b1f))`. So the app can set them on the viewer or on any parent. Light or
dark follows the `color-scheme` that the app gives, as in our grid; an app without one gets the light look.

The contrast of the scrollbar with the background is 3.2 in light and 3.5 in dark, above the 3 that WCAG asks. The owner chose
with a paler one (2.1 and 2.6). For the same reason Material uses `outline` (4.0 and 5.1) and not `outline-variant` (1.5) as our
grid does.

### L2. The paper is always white

A PDF paints on white and does not know about dark mode. What lies **on** the paper is therefore the same in both schemes: the
text layer and the light of a page that waits get `color-scheme: light`. Not the page itself: its edge and its shadow are on the
background, and must change with it.

This also gives the right colour to Material in dark, whose `primary` is pale: its variables hold `light-dark(…)`, which is
resolved where it is used, so on the paper it is the light one, inside `::selection` too. Tried in Chromium. An app that writes
plain dark values instead gets a paler selection, still readable.

### L3. The selection multiplies

Today the colour lies over the letters and fades them. With `mix-blend-mode: multiply` on the text layer it colours the paper and
leaves the letters dark, as a highlighter does. `isolation: isolate` on the page keeps the effect inside it. Contrast of a black
letter with its background, computed:

| Selection                                        | Over the letters | Multiplied |
| :----------------------------------------------- | ---------------: | ---------: |
| Today, with the blue `#0078d7` for `AccentColor` |              5.5 |       10.3 |
| A                                                |             10.8 |       13.3 |
| B                                                |              3.7 |       17.3 |
| Material, light                                  |             10.8 |       13.3 |

On a dark drawing the selection becomes hard to see: white letters on black change only a little. Over the letters it was visible
there. This is the price; dark pages are rare, and the copy does not change.

### L4. The edge is an `outline`, not a border or a shadow

A border would take room from the drawing. An `outline` takes none, follows the round corner, and stays when the system forces its
colours, where shadows go away.

### L5. Forced colours

With `forced-colors: active` the background, the focus ring and the scrollbar are those of the system. The page keeps
`forced-color-adjust: none`, so that it is white before its drawing too; then nothing changes by itself, and the page gets
`box-shadow: none` and an edge in `CanvasText` directly, not through the properties: a value of the app does not win. The
selection is `Highlight` at 50 %, multiplied, also directly.

### L6. The spaces are fixed

They are in `layout.ts`, because the engine computes every position: a CSS property could not change them alone. `GAP` becomes 16
and `SIDE_MARGIN` 32. They are not settable: an input can come later without breaking anything, if someone asks.

There is also a space above the first page: the space is **before** each page instead of after it.

- `offsets[i]` is where the space above page `i` begins, and `offsets[count]` is the end of the last page. So the offsets keep
  their values, and `pageHeight` stays right.
- `pageTop(offsets, i)` is `offsets[i] + GAP`: what `pages[].top` gives.
- `mountedPages` does not count a page of which only the space above is in the window.
- `documentHeight(offsets)` is `offsets[count] + GAP`, and 0 without pages: for `contentHeight` and for `endOf` in `Place`.

The anchor of `Place` becomes `{ index, part, before }`: `before` is how much of the space above the page is above the edge of the
window, from 0 to `GAP`. Its position is `offsets[index] + before + part × height`.

| The edge is               | Anchor                                       |
| :------------------------ | :------------------------------------------- |
| in the space above a page | `part` 0, `before` the pixels above the edge |
| in the page               | `part` as today, `before` = `GAP`            |
| at the end of the scroll  | the last page, `part` 1, `before` = `GAP`    |
| where `goTo` puts it      | the `part` that was asked, `before` 0        |

So `goTo` always leaves the same space above what was asked, at position 0 and at any other: no jump between them. Links and
search will use the same.

**The current page changes 16 px earlier**: the space between two pages belongs to the one below, where today it belongs to the
one above. This turns around the test "keeps the page when the edge is in the space after it".

### L7. A page that waits

CSS cannot know it: a page that failed has no canvas either, and would move for ever. So the engine puts the class
`wj-pdf-waiting` on the host, with one rule: **the page is near, no canvas is in view, and the page or a drawing is still
awaited.**

| What happens                                          | Waiting |
| :---------------------------------------------------- | :------ |
| mounted near, `getPage` has not answered (up to 30 s) | yes     |
| the first frame, or the finished drawing, is in view  | no      |
| `getPage` or the drawing failed, or took too long     | no      |
| the page arrives after its time limit                 | yes     |
| a new try at another zoom, after a failure            | yes     |
| only kept for the selection                           | no      |
| kept, then near again                                 | yes     |
| unmounted, also with a host used again                | no      |

`PageCanvas` tells only the end of a drawing today: it gets a callback for a canvas that comes into view or goes away, first
frames included. The class is in `core/mounted-page.ts`, outside the guard that tells a failure only once.

The light is `::before` of the page, under the text and without the pointer. It starts after 400 ms, so a page that comes quickly
never blinks, and moves with `transform`, which does not paint again at each frame while pdf.js works. `overflow: clip` on the
page cuts it, and the drawing at the round corners; the edge and the shadow of the page are not cut. With `prefers-reduced-motion`
the page is plain, in the waiting colour. It has no text for screen readers: that is step 15.

For step 9: the focus ring of a link is cut at the edge of the page too.

### L8. The focus ring

The scroller can take the focus from the keyboard, in the browsers that allow it. An `outline` on the scroller is painted under
the pages (tried in Chromium), so the ring is a pseudo-element of the viewer, over everything and without the pointer:
`.wj-pdf-viewer:has(> .wj-pdf-scroller:focus-visible)::after`. The `outline` of the browser on the scroller is removed, or there
would be two.

### L9. The theme file

`theme/material.scss`, an asset of the package with an entry in `exports`, loaded once in the global styles:

```scss
@use '@wojciechjablonski/pdf-viewer-angular/theme/material';
```

It is a list of `--wj-pdf-*: var(--mat-sys-*)` on `.wj-pdf-viewer`, in the cascade layer `wj-pdf`. A rule of the app outside any
layer wins on it; an app with layers of its own declares the order first: `@layer wj-pdf, app;`. No dependency on Angular
Material. A value set on a **parent** of the viewer loses against the theme: the README says to set it on the viewer.

Names: `provideCssVarNamespacing` renames the variables in the styles and in the templates of components. `--global--` in ours
keeps the plain name. An app with a namespace that sets a property in a component must write `--global--wj-pdf-…` too, in both.
The theme must be loaded in the global styles, never in those of a component. The README says all this.

## What was measured

In Chromium on Windows only. Frames during a wheel scroll on the text document, three runs each: median 4.2 ms and 95th percentile
at most 4.8 ms for the look of today, A, A without `multiply`, and C. The screen sets the 4.2 ms, so a small cost would not be
seen. The heavy file was not tried.

## Risks

| Risk                                                                         | Answer                                                                                                                                                               |
| :--------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `multiply` or shadows slow the scroll on a heavy file                        | the bench of step 7 before the merge, render worker off included; a way out is to multiply only while something is selected; if a limit is missed, the owner decides |
| `multiply`, or `light-dark()` in `::selection`, differs in Firefox or WebKit | a contract test reads the pixels of a selected letter, in light and dark, in the three browsers, in CI                                                               |
| `scrollbar-color` is missing in an older Safari                              | the bar of the system is shown                                                                                                                                       |
| L6 changes positions that tests and apps know                                | nothing is published yet; what changes is listed in Files                                                                                                            |

## Files

- Spaces: `core/layout.ts`, `core/place.ts`, `core/engine.ts` and their specs, and the numbers written in `ng/viewer.spec.ts`.
  - `top()` in `e2e/contract/viewer-page.ts` looks for the page at the edge of the window: it must count from the space above it,
    as L6 does.
  - `e2e/contract/scrollbars.spec.ts` has a window chosen for the old spaces: remove the gutter rule once and see the test fail.
  - The bench: 16 px on each side instead of 12, in `bench.mjs` and in `ng2/src/host.css`.
- Look: `core/viewer.css`, `core/page-canvas.ts`, `core/mounted-page.ts` and their specs, a contract test
  `e2e/contract/look.spec.ts`.
- Theme: `projects/wj-pdf/theme/material.scss`, `ng-package.json` (`assets`), `package.json`
  (`"./theme/*": { "sass": "./theme/*.scss" }` in `exports`), the host, the READMEs.

## Slices

1. **The spaces** (L6), with today's look. Part of #41.
2. **The look and the theme** (all the others), with the bench. Closes #41.

## Tests

- Unit: `layout` and `Place` with the space above: each row of the table of L6, a document without pages, a zoom with the edge in
  the space and in the page. Each row of the table of L7. Each property set by the app, with a namespace and without.
- Contract, in the three browsers: each property set by the app is what the element has; light and dark after `color-scheme`, edge and
  shadow included; a selected letter stays dark; forced colours, in Chromium.
- The theme: the host loads the file from the packed library with `--mat-sys-*` values of its own, and follows them in light and
  dark. Angular Material is not needed.
- A script test compares the properties of the README with those of `viewer.css`, without `--global--`, and of the theme.

## Alternatives considered

- **A CSS rule for "page without canvas"** instead of a class: it never stops on a page that failed.
- **Spaces as CSS properties, read by the engine**: reading computed styles at each layout, and an event that does not exist when
  they change.
- **`AccentColor` for the selection**: it changes with the system, and may not go with the app. An app that wants it sets the
  property.

## Changes to the plan

- Step 3: the gap is 16 px, before each page, and the side margin 32 px in all.
- "After step 8: the look": the choice, a link to this document, two pull requests.

## Decisions of the owner

1. The look: **A**, chosen on 2026-12-29, as in its picture: the light for a page that waits, the selection of L3, the fixed
   spaces.
2. The Material 3 look on A: approved on 2026-12-29, as in its picture.
