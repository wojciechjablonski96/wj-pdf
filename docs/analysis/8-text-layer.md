# Text layer and selection

Status: approved by the owner on 2026-12-29. Issue #8, step 8 of [the plan](../wj-pdf-plan.md). D1 to D14 are decisions of the plan, E1 to E9 those of
[the engine](6-engine.md), C1 to C8 those of [the component](7-angular-component.md), T1 to T8 those of this document.

## Problem

A page is only a picture: its text cannot be selected or copied. pdf.js has a `TextLayer` that puts transparent text over the picture.
Two things are not solved by it:

1. only the pages near the window are in the DOM, so a long selection would lose its pages while the reader scrolls (D10);
2. the text that the browser copies from many pages is wrong: it has no new line between two pages, and nothing where a page is missing.

## Goals and non-goals

- Text can be selected and copied as D10 says, with the first ink within 5 % of what it was, and the same scroll.
- The rules are in `core/`. The component gets one binding (T2).
- Not here: links (step 9), the `rotation` input (step 10), search (step 12), keyboard, `Ctrl+A` limited to the viewer and screen readers
  (step 15), right-to-left (step 17).
- Not here either: a better answer than the browser's when a drag starts in a blank part of a page (T6).

## The parts

| Part                     | Does                                                                                                        |
| :----------------------- | :---------------------------------------------------------------------------------------------------------- |
| `core/text-layer.ts`     | `showText(page, host, …)`: reads the text of a page, puts it over the drawing, and returns what removes it  |
| `core/selected-pages.ts` | from the selection, the pages to keep and the text to copy; it knows the hosts of the pages, not the engine |
| `core/selection.ts`      | listens to the document and to the scroller while the engine is attached                                    |
| `core/engine.ts`         | adds the kept pages to `pages`, and gives each mounted page a signal, `isNear`                              |

`isNear` is true while the page is in the range of today. A page that becomes only kept calls `PageCanvas.destroy()`, which frees the canvas; one that comes
near again calls `draw()`. `pageFailed` is told as today, also for a page that is only kept.

## Decisions

### T1. When the text of a page is made

Once for each mount: **when its first drawing has succeeded or failed**, or as soon as the page is only kept, without a drawing. A drawing that
is cancelled by a zoom does not count: the next one does. A zoom makes nothing again (T2).

pdf.js reads the text in the same worker that reads the drawing. On `heavy.pdf` reading takes about 35 ms for each page, even though that file has no
text, and asking for it first delayed the first ink (Measures). For the same reason the texts of kept pages, up to 50, are jobs of
`RenderQueue`, of a new kind after the pages and before the thumbnails: one at a time, the nearest first.

`TextLayer` comes from the same `import()` as the rest of pdf.js (D7): `core/loader.ts` stays the only file that imports it. It reads
`streamTextContent()`, which can be stopped, with the options of pdf.js as they are: the text is already normalised, so a ligature `ﬃ` becomes `ffi`, and the
characters on the page are those that step 12 will search. Marked content, which gives the structure to a screen reader, waits for step 15: it needs ids,
which two viewers in one app would share.

The reading is stopped when the page is unmounted, when the document is closed, and after 30 seconds, counted from when it starts. Otherwise pdf.js
leaves a hidden canvas in `body`. It is stopped through the stream, piped with an `AbortSignal`, and not with `TextLayer.cancel()`: when a part of the text has just
arrived, that one throws where nobody can catch it. If the text cannot be read, what was made of it is removed, and the page stays as it is drawn. The engine
calls `warn`, unless the page or the document is gone, and there is no `pageFailed`: the reader sees the page.

### T2. Zoom is only CSS

pdf.js writes positions in % of the page and the size of the letters as `--font-height`, multiplied by the variable `--total-scale-factor`. The
content element gets `--wj-pdf-zoom`, bound to `effectiveZoom` in the template, at the same moment as the height of the content. Each layer
has `--total-scale-factor: calc(var(--wj-pdf-zoom) * 96 / 72 * <userUnit>)`.

An app can ask Angular to put a namespace in the CSS variables of all its components (`provideCssVarNamespacing`), and pdf.js does not know it: the letters
would lose their size. So the variables that pdf.js or the engine writes are `--global--name` in our styles and in the template: Angular removes `--global--`
and adds no namespace. The hosts of React and Vue will have to remove it themselves.

So a zoom changes one variable, in the same frame as the sizes of the pages, and no JavaScript runs for the text.

**A page rotated in the file** is already drawn rotated, but pdf.js places its text as if it were not. So the layer has the size that pdf.js writes on
it, which is the one before the rotation, and three rules turn it by its `data-main-rotation`. That size needs `--scale-round-x` and
`--scale-round-y`, set to `0.01px` on the layer. Step 10 will only add its angle.

`viewer.css` gets the rules of pdf.js that the text needs, under our names (`.wj-pdf-text`), because its CSS belongs to its viewer (D1):

- the letters: `color: transparent`, `white-space: pre`, `line-height: 1`, `text-align: initial`, normal letter and word spacing;
- the place: `position`, `transform-origin`, the transform with `--scale-x` and `--rotate`, the variables of the smallest font size, the rotations;
- the browser: `text-size-adjust: none`, `forced-color-adjust: none`;
- the selection: half-transparent `AccentColor` with transparent letters, and nothing on a `br`. So the drawing stays readable under it.

The file has `user-select` without the prefix that Safari needs. The build of the Angular package adds it, as seen in the package; those of
React and Vue must do the same.

### T3. The order inside a page

The canvas goes before the text in the DOM: `PageCanvas` uses `prepend`, since a new canvas arrives after each zoom. The text has
`z-index: 0` and its spans `z-index: 1`. The canvas has `user-select: none`. The links of step 9 will go after the text.

### T4. The pages that a selection keeps

`pages` becomes the visible range of today **and** the kept pages, sorted, without repetition. The list can have a hole: 2 to 6 and 99 to 101.
Frameworks identify a page by its `index`, so a page that stays is never moved in the DOM. A page has a canvas only when it is near.

The kept pages are a signal `{ first, end }`, compared by value as `range` is, so a drag inside one page makes no new layout. They are computed **only at
`selectionchange`**, and do not change until the next one, whatever is scrolled. They are the pages between the two ends of the selection:

- **They are counted from where the reader began**, up to 50, in the direction of the selection. From page 80 back to page 2 they are 31 to 80. So the page where the
  selection began always stays, and the browser can go on extending it.
- **The page of a click is kept too.** A click leaves a caret, which is a selection without text. Many readers click, scroll and then press `Shift` and
  click. Without this rule the first page is gone by then, and the browser selects nothing. It costs one page without canvas. A caret outside a text layer keeps nothing.
- **An end outside the viewer** counts as the last page, among those mounted at that moment, that the selection touches. `Ctrl+A` in Chromium selects from the
  first to the last mounted page, usually three, and they stay three after a scroll. The README says so, and step 15, which gives the viewer the focus, can do better.
- **The far end may leave the DOM**, beyond 50 pages: the browser then moves it to the content element. As long as the selection begins in a kept page and
  its other end is in no page, the kept pages stay the same.
- **Several ranges.** Firefox can split a selection around what has `user-select: none`. The selection goes from the start of the first range to the end
  of the last, and its direction comes from `anchorNode` and `focusNode`.
- **When the document is closed**, also to open it again with a password, and when the engine is detached, nothing is kept, in the same batch. If the selection of
  the browser has an end in this viewer, it is removed: otherwise it falls on the new document.

A `Shift` and click far away selects first, and the pages in between arrive after. They are part of the selection, because its ends do not move.

Beyond 50 pages the browser can colour pages that are not copied: from 2 to 80, those from 52 on when the reader scrolls there. The README says so.

A viewer that is hidden has an empty range: its kept pages stay, without canvas.

### T5. Copying

The scroller has a `copy` listener. When both ends of the selection are inside the viewer and there is text between them, it writes the text itself and calls
`preventDefault()`: the characters of the layers in order, a new line where pdf.js has one and between two pages, up to the 50 pages of T4, without
null characters. It writes only `text/plain`: the HTML of the browser would have transparent letters. If there is no text to write it does nothing, because
an empty copy would clear the clipboard.

It is needed, and not only nicer. After a selection from 2 to 80, the mounted pages are 2 to 51 and 79 to 81: the browser would copy both, without a
word on the 27 pages in between.

**A page without its text yet, or whose text failed, is missing from the copy**, because a `copy` event must be answered at once. The engine calls `warn` with the
number of those pages. On a normal file 50 texts take less than 0.1 s; on pages like those of `heavy.pdf` they would take about 2 s.

If an end is outside the viewer, the browser copies, because the text of the app is part of it. Then the hole can happen, and pages have no new line between them. The
README says so. Dragging the selected text, and "search the web" of the browser's menu, also use the text of the browser.

A `copy` that the app has already handled (`defaultPrevented`) is left alone. Inside a shadow root `document.getSelection()` does not give the real ends: there the
browser copies, and no page is kept. It is a known limit.

### T6. A drag over a blank part

When the pointer goes over a blank part of the layer, the browser moves the end of the selection to the end of the page, and back at the next line: the
selection flashes. pdf.js avoids it with an element, `endOfContent`, and in some browsers moves it in the DOM during the drag.

We use one class on the scroller, `wj-pdf-selecting`, with `user-select: none` on the scroller and on the layers, and always `user-select: text` on the spans. So the
browser finds only text, and over a blank the selection stays as it is.

A fast pointer can go from the middle of a line to a blank in one step: the browser would leave out the letters in between (#88). `way-out.ts` goes back along
the way of the pointer, finds where it left the text, and takes the selection there, as in a slow drag. The first
move after the press is left alone: with it the browser looks whether what was pressed is selected, and would drag the text away. The second one
finds the way from the press.

- Only a drag with the primary button that began in this scroller counts. Two viewers do not disturb each other.
- The class goes on at `pointerdown` when the pointer is on text. Otherwise, when the selection has text **and** the pointer has come on text: if it were on before, a drag
  that starts from a margin would select nothing.
- It goes off at `pointerup` and `pointercancel`, heard on the document, when the window loses the focus, and at each new `pointerdown`, because a menu can swallow the
  `pointerup`.

A drag that starts on text, the common one, is steadier than Mozilla's. What stays wrong (Measures):

- a drag that **starts** in a blank part of the page selects from the end of the text, backwards, as in the viewer of Mozilla;
- a drag that starts **outside the page**, in the grey, selects from the top of the page to the pointer. Mozilla's selects from the pointer to the end of the page. Neither is
  what the reader meant;
- while the pointer is in a blank part the selection does not follow it. Mozilla's selects to the end of the page there.

### T7. Fixtures and tests

A new script, `e2e/fixtures/print-pdf.mjs`, prints `text.pdf` with the Chromium of Playwright: 120 A4 pages, each with its number, two columns, small, bold and
fixed-width letters, accents and an explicit `ﬃ` (U+FB03), with fixed line breaks. It is apart from `make-pdf.mjs`, which the unit tests import and which must not load
Playwright. `npm run fixtures` runs both; CI installs the browsers before already. It also writes `text-rotated.pdf`, four of those pages at 0, 90, 180 and 270 degrees.

The bytes change with the fonts of the machine, the text does not. The expected text is the text of the source, in
`e2e/fixtures/text-source.mjs`: the contract tests import it without loading the script that prints. The two are compared after
NFKC, with `\r\n` as `\n` and one new line between pages.

The measure of "Done when" reads the canvas and the boxes of the spans in the page. At least 99 % of the dark pixels must be inside the boxes, at 0.5, 1
and 3, also on the rotated pages. Large boxes would pass without being right, so the test also asks that the boxes cover less than 30 % of the page, and that
less than 90 % of the pixels are inside when the layer is moved by half a line.

### T8. The bench

`[render-text]` is on in the page of ng2, and the first ink and the scroll are measured on two files: `heavy.pdf`, as before, which has no text, and
`text.pdf`. The limits are those of step 7: 1.3 for the first ink and 1.1 for the scroll by script. The real wheel with the render worker off has no
limit in the plan: it is reported, and the owner decides (Measures).

ng2-pdf-viewer 11.1.0 puts all the text of `text.pdf` in the corner of the page: its CSS lacks a rule that this pdf.js needs. It makes
the same number of elements, so the comparison of the cost holds; the comparison of the selection was made with the rule added.

## Measures

Taken on 2026-12-29 with a throwaway copy of the library, written as above, in the Angular host under the CSP, in headless Chromium 161 on
the developer's machine. **Firefox and WebKit were not tried**: CI will be the first.

- **Selection from 2 to 6** by click, `goTo(6)`, `Shift` and click: at page 100 there are 5 kept pages and 3 around the window, and 3 canvases. The copied text
  is the same before, at 100, back at 4.
- **From 2 to 80**: 53 pages in the DOM, 50 texts ready 84 ms after the click, 50 pages copied, 2 to 51. From 80 to 2: 31 to 80. Both stay the same after
  `goTo(110)` and back: the far end has moved to the content element, without a new `selectionchange`. `Selection.toString()` gives the headings of pages 3 to 51,
  79 and 80: the selection began after the heading of page 2, and 52 to 78 are missing.
- **`Ctrl+A` at page 5**: pages 4 to 6 are copied, and the same three at pages 60 and 110.
- **Another document after a selection from 2 to 6**, without the rule of T4: the ends fall on the content element, and a copy writes an empty text.
- **Click without a kept page**: the first version did not keep the page of a caret, and `Shift` and click selected nothing.
- **Dark pixels inside the boxes**, page 3 of `text.pdf`:

  | Zoom | Inside  | Boxes, part of the page | Moved by half a line | Moved by one line |
  | :--- | :------ | :---------------------- | :------------------- | :---------------- |
  | 0.5  | 99.52 % | 16.5 %                  | 55.9 %               | 74.3 %            |
  | 1    | 100 %   | 15.6 %                  | 46.3 %               | 73.4 %            |
  | 3    | 99.66 % | 15.0 %                  | 40.1 %               | 73.2 %            |

- **Pages rotated in the file**, at 90, 180 and 270 degrees and the three zooms: from 99.61 % to 100 % inside.
- **One page of text**, 38 to 75 elements: 1.2 to 5 ms to read, 0.4 to 1.2 ms to build. On `heavy.pdf` 33 to 44 ms to read, for no text.
- **Drags**, characters selected at eight points of a straight way, ours and pdf.js in ng2-pdf-viewer with its CSS corrected. In Chromium from 148 and in Firefox
  pdf.js does not move `endOfContent` in the DOM: only that variant is measured here, and Safari uses the other.

  | Drag                                                | Ours                            | pdf.js                                 |
  | :-------------------------------------------------- | :------------------------------ | :------------------------------------- |
  | text to text, three lines down                      | 1 96 97 97 191 192 284 285      | 1 96 97 **807** 191 192 284 285        |
  | text, past the right end of the line, down          | 12 119 131 131 245 257 363 363  | 12 119 131 **807** 245 257 363 **939** |
  | first letter of a line, left and down in the margin | 0 at each point                 | 719 764 807 807 850 895 895 **939**    |
  | page's margin to text                               | 0 45 88 88 530 529 435 434      | the same                               |
  | between two lines to text                           | 669 668 668 574 573 572 480 479 | 669 668 **43** 574 573 572 480 479     |
  | outside the page to text                            | 819 864 907 907 950 289 384 386 | 0 45 88 88 533 530 436 434             |

- **Bench**, medians in ms of 11 runs for the first ink and 5 for the scroll; `npm run bench` in slice 2 does the 15 of the plan. "None" is ours without text, "early" reads the text before the drawing.

  | File, render worker | Measure               | None  | T1    | Early | ng2   | T1 / ng2 |
  | :------------------ | :-------------------- | :---- | :---- | :---- | :---- | :------- |
  | heavy, on           | first ink             | 706.7 | 708.8 | 777.5 | 706.7 | 1.00     |
  | heavy, on           | script and wheel, p95 | 16.8  | 16.8  | 16.8  | 16.8  | 1.00     |
  | heavy, off          | first ink             | 692.5 | 728.0 | 827.7 | 775.8 | 0.94     |
  | heavy, off          | script, p95           | 83.3  | 83.3  | 83.2  | 83.3  | 1.00     |
  | heavy, off          | wheel, p95            | 100.0 | 99.9  | 100.0 | 50.0  | **2.00** |
  | text, on            | first ink             | 157.1 | 158.9 | 157.4 | 168.3 | 0.94     |
  | text, off           | first ink             | 139.9 | 146.3 | 154.6 | 174.2 | 0.84     |
  | text, on and off    | script and wheel, p95 | 16.8  | 16.8  | 16.8  | 16.8  | 1.00     |

  The wheel with the render worker off is as slow without text, so this step does not cause it. But step 7 measured 1.25 there, and the owner accepted that
  number: slice 2 measures it again with `npm run bench`. It has no limit in the plan.

- **Bench of slice 2**, `npm run bench` with the text in both viewers, ours / ng2 in ms: 15 runs for the first ink, 5 for the scroll. The limits
  are 1.3 for the first ink and 1.1 for the script.

  | File, render worker | First ink            | Script, p95        | Wheel, p95              |
  | :------------------ | :------------------- | :----------------- | :---------------------- |
  | heavy, on           | 700.0 / 687.3 = 1.02 | 16.7 / 16.7 = 1.00 | 16.8 / 16.8 = 1.00      |
  | heavy, off          | 739.8 / 736.8 = 1.00 | 83.3 / 83.4 = 1.00 | 100.0 / 66.7 = **1.50** |
  | text, on            | 157.5 / 169.5 = 0.93 | 16.8 / 16.7 = 1.01 | 16.8 / 16.8 = 1.00      |
  | text, off           | 168.8 / 172.4 = 0.98 | 16.8 / 16.8 = 1.00 | 16.8 / 16.8 = 1.00      |

  The wheel on the heavy file with the render worker off, again with 15 runs: 99.9 / 66.8 = 1.50, accepted by the owner.

- **Not measured**: 50 texts read one at a time in the queue, touch, Safari, a screen reader, a page with tens of thousands of elements.

## Files

| File                                                                                                                                     | Content                                                                                      |
| :--------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------- |
| `core/text-layer.ts`, `core/loader.ts`                                                                                                   | T1, T2; `TextLayer` given by the loader                                                      |
| `core/selected-pages.ts`, `core/selection.ts`                                                                                            | T4 and T5 without the engine; the listeners of T4 to T6                                      |
| `core/engine.ts`, `core/mounted-page.ts`                                                                                                 | the kept pages in `pages`, `isNear`, `warn` kept from the config; the text after the drawing |
| `core/page-canvas.ts`, `core/render-queue.ts`                                                                                            | `prepend`; it tells when a drawing has ended; the kind `text`                                |
| `core/viewer.css`, `ng/viewer.html`                                                                                                      | the rules of T2, T3 and T6; the binding of T2                                                |
| `e2e/fixtures/print-pdf.mjs`, `e2e/fixtures/text-source.mjs`, `package.json`, `e2e/contract/text.spec.ts`, `e2e/contract/viewer-test.ts` | T7                                                                                           |
| `e2e/contract/selection.spec.ts`, `e2e/contract/viewer-page.ts`                                                                          | the contract tests of T4 to T6                                                               |
| `e2e/bench/**`                                                                                                                           | T8                                                                                           |
| `README.md`, `projects/wj-pdf/README.md`, the plan                                                                                       | the 50 pages and their colour, `Ctrl+A`, plain text, pages without text yet; the plan below  |

The public API does not change.

## Tests

| Where                                            | Cases                                                                                                                                                                                                                                                                                                                                                     |
| :----------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/text-layer.spec.ts`                        | the text; stopped while it is being read, without leaving anything in `body`; an error and the 30 seconds remove what was made and call `warn`; no `warn` for a page that is gone                                                                                                                                                                         |
| `core/mounted-page.spec.ts`                      | text after the drawing, and after one that failed; the first drawing cancelled by a zoom, and by a page that is only kept                                                                                                                                                                                                                                 |
| `core/selected-pages.spec.ts`                    | forward, backward, 50 and 51 pages, a caret in and out of the text, an end outside, the far end in the content element, several ranges; the text with `br`, two pages, cut at both ends, a page without text                                                                                                                                              |
| `core/engine-selection.spec.ts`                  | `pages` with a hole; the same `pages` after a drag inside one page; a kept page without canvas, drawn again on return; a hidden viewer; a shorter document; another selection in the app; two viewers; the clean-up removes the listeners                                                                                                                 |
| `ng/viewer.spec.ts`                              | a page that stays is the same element, also when the list has a hole                                                                                                                                                                                                                                                                                      |
| Contract, `text.spec.ts` and `selection.spec.ts` | the copied text of a page; 2 to 6, page 100, back; 2 to 80 and 80 to 2; `Ctrl+A` and 100 pages of scroll; a new document, then a copy; a drag over a gap and one past the end of a line never select more than their lines; a drag from outside the page selects up to the pointer; the measure of T7; selected text is readable; no error in the console |

The contract tests read the copied text from the `copy` event, because only Chromium lets a test read the clipboard.

## Slices

Two pull requests, each one with green tests:

1. **The text over the page**, `Part of #8`: T1 for pages near the window, T2, T3, the fixtures and the measure of T7, with the text of one page selected and copied by the browser.
2. **The selection**, `Closes #8`: T4, T5, T6, their contract tests, T8, the READMEs and the plan.

## Alternatives considered

| Alternative                                         | Why not                                                                                     |
| :-------------------------------------------------- | :------------------------------------------------------------------------------------------ |
| `TextLayerBuilder` of pdf.js                        | it belongs to the viewer of pdf.js (D1)                                                     |
| `endOfContent`, as in pdf.js                        | in Chromium, less steady than one class (Measures)                                          |
| The first 50 pages in the order of the document     | after a selection from 80 back to 2, page 80 would leave the DOM, and its end would be lost |
| All the pages of a selection stay                   | 500 pages in the DOM, against D10                                                           |
| Reading the text of missing pages when copying      | a `copy` event must be answered at once, and reading is not                                 |
| No text on pages rotated in the file, until step 10 | three CSS rules are enough, and they are measured                                           |
| Text before the drawing                             | 70 to 100 ms later on the first ink of `heavy.pdf` (Measures)                               |
| The engine sets `--wj-pdf-zoom`                     | it could change in another frame than the sizes, which the component writes                 |

## Risks

- **WebKit and Firefox may treat `user-select` in another way** during a drag. The contract tests tell. A small defect is corrected here; for a large one the owner
  decides. For WebKit the way out is the variant of
  pdf.js that moves `endOfContent` in the DOM, not measured yet.
- **Touch.** When the finger selects, the browser may send `pointercancel`, and the class of T6 goes off: the selection could flash over a blank. To try with the iPhone of #1.
- **The 99 % has a margin of half a point.** The printed file and its fonts change with the machine: on CI the first run tells. The limit is not lowered
  without the owner.
- **A page with very many elements** makes the scroll slow. pdf.js stops at 100,000 for each page.

## Changes to the plan

- **D10**: counted from where the reader began; the page of a caret stays; the copied text is ours, plain, with a new line between pages.
- **Step 8**: the files above; the bench on two files.
- **Step 15**: `Ctrl+A` with the focus in the viewer; marked content.

## Decisions of the owner

All approved as recommended.

1. **T4**: the 50 pages are counted from where the reader began, in the direction of the selection. Beyond them the browser may colour text that is not copied, and the README
   says so. Recommended.
2. **T4**: `Ctrl+A` copies only the mounted pages until step 15, and the README says so. Recommended.
3. **T5**: the viewer writes the copied text itself, only as plain text. A page whose text is not ready is missing, with a `warn`. Recommended.
4. **T6**: one class instead of the element of pdf.js. It is steadier when the drag starts on text; over a blank part the selection does not follow the pointer, and a drag that starts
   outside the page selects from the top of the page. Recommended.
5. **T8**: the bench on two files, which takes about twice the time. Recommended.
6. **Slices**: two pull requests. Recommended.
