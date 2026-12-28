# Browsers: what the prototype does outside headless Chromium

Status: the computer is measured, 2026-12-28. **Safari, the iPhone and Android are not**: see [What is missing](#what-is-missing).
This is step 1 of [the plan](../wj-pdf-plan.md), issue #1.

## Answer

- Firefox, Chrome and Edge are within the limits of the plan on the text document.
- On the 500 pages they reach the last page without a crash. Firefox went over the limit of 200 ms between two frames in one
  run of the table and in one earlier trial (see [Pauses in Firefox](#pauses-in-firefox)).
- For these three browsers: the **modern** build of pdf.js, and the **render worker on**.
- Nothing here says that iOS works. The version 0.1 must not be released before the iPhone is tried.

## How it was measured

`docs/analysis/spike/public/bench.js` runs in the page, one measure for each page load, and sends the results to `serve.mjs`.
The browsers are the installed ones, in a window of about 1000×900 on one Windows 11 computer, with a pixel ratio of 1.5 and a
screen of 240 Hz. The page has the Content Security Policy of the plan. The raw results are in `spike/results/`.

- **Text**: a scientific paper of 14 pages. Medians of 3 runs. Scrolled for 2.5 s at 7,200 pixels a second.
- **Heavy**: 40 pages with 40,000 curves each. The slower of 2 runs. Scrolled for 2.5 s at 3,600 pixels a second.
- **500 pages**: scrolled whole at 20 pages a second. It stops 21 times and waits for ink on the page in the middle.
  The slower of 2 runs.

At 240 Hz a frame lasts 4 ms. The numbers are not comparable with those of the spike's README, which are at 60 Hz.

## Results

Times in ms. "Longest" is the longest gap between two frames.

|                                     | Limit | Firefox 162 | Chrome 159 | Edge 159 |
| :---------------------------------- | ----: | ----------: | ---------: | -------: |
| Text, render worker: finished page  |  2000 |         220 |        127 |      244 |
| Text, render worker: frame p95      |    34 |           8 |          6 |        6 |
| Text, render worker: longest        |   200 |          14 |         51 |       92 |
| Text, main thread: finished page    |  2000 |         213 |        109 |      177 |
| Text, main thread: frame p95        |    34 |          10 |          6 |        8 |
| Text, main thread: longest          |   200 |          18 |         23 |       29 |
| Heavy, render worker: finished page |     – |         850 |       1109 |     1397 |
| Heavy, render worker: frame p95     |     – |           6 |          6 |        5 |
| Heavy, main thread: finished page   |     – |         972 |       1019 |     2608 |
| Heavy, main thread: frame p95       |     – |          25 |        107 |      119 |
| 500 pages, render worker: longest   |   200 |     **791** |         79 |       72 |
| 500 pages, main thread: longest     |   200 |          45 |         71 |       88 |

|                                        | Firefox 162 |  Chrome 159 |    Edge 159 |
| :------------------------------------- | ----------: | ----------: | ----------: |
| Largest square canvas, side in pixels  |      23,108 |      16,318 |      16,318 |
| The same, megapixels                   |         534 |         266 |         266 |
| Longest side of a canvas               |      65,453 |      65,453 |      65,453 |
| Canvases of 4 megapixels kept together | 100 or more | 100 or more | 100 or more |
| Custom Highlight API                   |         yes |         yes |         yes |
| `longtask` entries                     |          no |         yes |         yes |

The sides are found by trying, to within 1 %. The next size tried for the square canvas failed at 23,243 and 16,414.

### Pauses in Firefox

A single gap of 791 ms in one of the four runs of the table, and one of 1,108 ms in an earlier trial whose results were not kept.
Both runs came right after the heavy document. In 8 more runs of the 500 pages alone the longest gap was 98 ms. Memory of the
heavy document being freed is a possible cause; it was not verified.

### A blank page in Chrome

One stop of the 500 pages, without the render worker, found no ink for 8 s. The test looked at the exact middle of the window,
which can be the space between two pages. With that corrected, 4 more runs in Chrome and 4 in Edge found no blank page. The
wrong run is still in `results/chrome.json`.

## Decisions

| Question                   | Answer                                                                                                         | Holds for                                   |
| :------------------------- | :------------------------------------------------------------------------------------------------------------- | :------------------------------------------ |
| Build of pdf.js            | modern: as fast as the legacy one, and 153 kB of estimated transfer for the app against 171                    | Firefox, Chrome, Edge; to confirm on Safari |
| `renderWorker: 'auto'`     | on                                                                                                             | Firefox, Chrome, Edge; to decide on Safari  |
| Largest canvas (D9)        | 16 megapixels everywhere until the iPhone is measured. It is a cautious guess, far below the limits found here | to replace with the measure                 |
| Custom Highlight API (D11) | usable                                                                                                         | Firefox, Chrome, Edge; to confirm on Safari |

One more thing for steps 4 and 5: pdf.js falls back to the main thread by itself when the browser has no `OffscreenCanvas`, or
when the render worker fails. The setting then still says "worker". The queue must look at how the page is really drawn before it
shows an unfinished canvas (D5).

## What is missing

- **Safari on an iPhone**: put off by the owner on 2026-12-28.
- **WebKit on the computer**: Playwright's WebKit is not signed, and Windows Smart App Control blocks it. The CI of step 2 runs it
  on Linux.
- **Chrome on Android**: no phone at hand.
- Fingers: scrolling, pinch and selection by touch.

To try a phone, on the same network, with the screen lock and the low power mode off. The two test documents are written by
`make-pdf.mjs` and `heavy.mjs`; any text document becomes `public/real.pdf`:

```sh
cd docs/analysis/spike
npm install && node make-pdf.mjs && node heavy.mjs
npx ng build spike && npx ng build legacy
node serve.mjs 4700   # then open http://<address of the computer>:4700 on the phone
```
