# wj-pdf: a PDF viewer component built on signals

Status: draft, revised after [the egm review](reviews/wj-pdf-plan-review.md) of 2026-12-28.

## Terms

- **pdf.js**: the library that reads and draws PDFs. The version tried is 6.5.438.
- **Parsing worker**: the web worker of pdf.js that reads the file. It is always used.
- **Render worker**: a second, optional worker of pdf.js that draws the pages away from the main thread.
- **First ink**: the first visible drawing of a page. **Finished page**: the page drawn completely.
- **Mounted page**: a page that has elements in the DOM.
- **wj-grid**: the sister project, a data grid (`wojciechjablonski96/wj-grid`). Its design #796
  (`docs/designs/wj-grid-796-react-and-vue.md`) says how one engine serves Angular, React and Vue. Its decisions are
  cited here as "#796 D2"; a plain "D2" is a decision of this document.
- **egm** and **ecc**: the Claude Code plugins used for reviews of documents and for the development workflow.

## Problem

An Angular app that shows a PDF inside its own page has these options today:

- An iframe, or the browser's own viewer: the app cannot style it, follow its page or react to it.
- `ng2-pdf-viewer`: an Angular component around the `PDFViewer` class of pdf.js. That class owns the DOM and
  the state, and the component copies values in and out.
- `ngx-extended-pdf-viewer`: a whole application with toolbar and editor. Version 32.1.6 is about 58 MB unpacked.

We want a component to embed, whose state is signals and whose DOM is ours.

## Goals

- Built on the core of pdf.js, which parses and draws and nothing else.
- `<wj-pdf-viewer [src] [(page)] [(zoom)]>` in a zoneless Angular app, with no iframe.
- The number of mounted pages does not depend on the length of the document. Supported and tested up to 2,000 pages.
- 0.1: scrolling, zoom, rotation, passwords, selectable text, links, and an optional toolbar, whose texts the app can replace.
- 0.2: search, outline, thumbnails, keyboard and screen reader use, texts that the app can translate.
- 1.0: works in an app with server-side rendering; right-to-left documents are selected and searched correctly.
- After 0.2: the same engine under a React and a Vue component.
- 0.3: notes of the reader over the pages, in more than one layer, that can be exported, saved and applied again.
- 0.4: the rest of [the functions](analysis/functions.md): printing, forms, reading modes, details of the file.
- Everything can be driven by the app from outside (D18).
- Browsers: the last two versions of Chrome, Edge, Firefox and Safari, iOS included.

## Non-goals

- No toolbar inside the viewer: it is a separate, optional component (D17), and an app can build its own.
- No change of the text and pictures that a file already has, no scripts of the file, and no signing with a certificate.
- No use of `pdfjs-dist/web/pdf_viewer.mjs`.
- No own pinch gesture on touch screens: the browser's page zoom stays available.
- Until the forms of 0.4 (#113), form fields are drawn as pictures and cannot be filled in.

## Evidence

Measured on a throwaway prototype, in headless Chromium on one Windows machine, in a 1000×900 window. Scripts and full
results are in [the spike](analysis/spike/README.md). "Heavy" is 40 pages with 40,000 curves each.

| Heavy file, medians of 5 runs                 | Ours, render worker | ng2, render worker | Ours, main thread | ng2, main thread |
| :-------------------------------------------- | ------------------: | -----------------: | ----------------: | ---------------: |
| First ink                                     |              806 ms |             696 ms |            705 ms |           635 ms |
| Frame time while scrolling, p95               |               19 ms |              32 ms |             72 ms |            74 ms |
| Tasks over 50 ms while scrolling, full length |                0 ms |               0 ms |              0 ms |           170 ms |

ng2-pdf-viewer does not turn the render worker on by itself; the test did it through pdf.js's global setting.

What this says:

- **Speed is not the reason to build this.** The large gain comes from the render worker of pdf.js, which
  ng2-pdf-viewer can use too. With the same setting the two are close: ours scrolls a little better, ng2 shows the
  first ink of a heavy page a little earlier.
- The Angular app is smaller: 153 kB against 199 kB of estimated transfer in the Angular build. Both also download the
  parsing worker (379 kB gzip) and, when used, the render worker.
- One engine under Angular, React and Vue works: the three pass the same checks of links, place kept on zoom, end of
  document, 20 document changes without growth of workers or JS heap, and no worker left after closing.
- No console errors with a Content Security Policy that allows `script-src 'self' 'wasm-unsafe-eval'`,
  `worker-src 'self'` and `style-src 'self' 'unsafe-inline'`. A policy without `'unsafe-inline'` was not tried.

Defects found in the prototype, which the library must not repeat:

1. The page was computed from new offsets and an old scroll position. React then jumped after a zoom. Fixed by D4.
2. Attaching a canvas before drawing on it made the main thread block for 3 to 4 s in total on the heavy file, when there
   is no render worker. Attaching it when finished brings the sum to the level of ng2-pdf-viewer. Fixed by D5.
3. `goTo(40)` on a document of 40 pages reports page 39 when the last page is shorter than the window. Open: D4 has the rule.

Not tested: Firefox, Safari, touch, high-density screens, canvas and worker memory, screen readers, SSR,
slow networks, password, rotation, right-to-left text, selection across pages that leave the DOM.

## Architecture

- **D1. pdf.js is used through its core API only.** `getDocument`, page rendering, `TextLayer`, and `AnnotationLayer` for the
  fields of forms only. Links are our own anchors. The viewer of pdf.js, its CSS and its event bus are not used.
- **D2. One engine, thin components.** `core/` holds loading, layout, render queue, search and state, and imports no
  framework, except through `core/signals.ts` (D3). `core/engine.ts` joins the parts. It offers a component:
  `attach(scroller)`, `update(inputs)` with all the inputs together, `paint(index, host)`, `goTo(page, position?)`, `keepPlace()`,
  the state and the mounted pages as signals, and events for the outputs. The framework supplies one function, `watch(read, act)`,
  which runs `act` when what `read` returns changes, and never before `watch` returns. It calls `keepPlace()` after each render
  that changed the mounted pages or the height of the content. The component creates the scroller and the page hosts. Ctrl and
  the wheel are handled by the engine, which sends the new zoom as an event. The contract is in
  [the analysis of step 6](analysis/6-engine.md), and how Angular fulfils it in [that of step 7](analysis/7-angular-component.md).
- **D3. Signals come from one file, `core/signals.ts`.** It re-exports Angular's. The React and Vue builds replace the
  file with our own implementation. As #796 D2 asks: the core changes related values inside `batch()` from the first step,
  the published types name no `@angular/` import, and an engine notifies only its own component.
- **D4. The page is state, not a reading of the scroll position.** An anchor (page, and part of its height) is the only
  truth. Scrolling by the user writes it. Zoom, resize, rotation, late page sizes and `goTo` set the scroll position from
  it, and the scroll events they cause do not write it. The current page is the one at the top edge of the window; when the
  user reaches the end of the scroll, it is the last page.
- **D5. One render queue per viewer.** One drawing at a time. Jobs have a priority: pages before thumbnails, then
  the nearest to the current page, the next before the previous. A job is cancelled when its page is unmounted. When
  the render worker really draws, which its first frame tells, the canvas is shown while it is drawn; on the main thread, also
  after a fallback of pdf.js, only when finished. When the render worker breaks during a drawing, the page is drawn once
  more. A redraw replaces the old canvas when finished. A drawing that takes more than 30 seconds fails and the queue goes
  on, because pdf.js waits for ever for lost data or a dead worker. The time does not pass in a hidden tab. A page interrupts a
  thumbnail, which is drawn again later, and no thumbnail begins while a page is on its way.
- **D6. Zoom is CSS first.** The old drawing is stretched at once, and pages are redrawn 150 ms after the scale stops
  changing. The scale of a drawing includes the pixel ratio of the screen, so a move to another screen redraws.
- **D7. The app serves pdf.js's files.** `provideWjPdf()` says where, and the docs give the `angular.json` entry that
  copies them. `pdfjs-dist` is a peer dependency. Worker URLs end in `?v=<version>`, so that a cached old worker is not
  used after an upgrade. pdf.js is imported on demand, in `core/loader.ts` only. Its worker settings are global to
  the page: we set them when they are empty, and otherwise use what is there and warn in development mode.
- **D8. Everything opened has a clean-up.** Loading returns a function that destroys the task and its worker. An
  unmounted page releases its canvas, also that of an unfinished drawing, and calls pdf.js's `cleanup()`. A
  thumbnail calls it only when the viewer does not have the page.
- **D9. Canvas area is limited.** Above 16 megapixels, a guess until step 1 has measured an
  iPhone, a page is drawn at a lower resolution and stretched.
- **D10. A selection may keep pages mounted.** Visible pages and one on each side are mounted. Pages between the two ends of
  a selection also stay, with the text layer and without canvas, up to 50, counted from where the reader began. The page of a click
  stays too, for a later `Shift` and click. The viewer writes the copied text itself, plain, with a new line between pages; from a longer selection it
  ends at the 50th page, and the docs say so. A selection of the whole document, made by the viewer, keeps no page, and its copy has the text of all of them.
- **D11. Search keeps the text by page in the engine.** Hits are page and character range, so they exist for pages that are
  not mounted. A mounted page paints its own hits with the CSS Custom Highlight API. The highlight is one for the whole
  browser page, and each viewer adds and removes its own ranges. The search reads the text out of the queue of the drawings, but waits for them, at most half a second
  for each page, unless the reader is going to a hit. It does not wait for thumbnails.
- **D12. Toolbar, outline, thumbnails and side panel are separate components.** They take the viewer as input (`[viewer]="viewer"`), and
  use only its public members. An app that does not use them does not download them. `viewer.outline` reads the outline only when it is asked. The reasons are in
  the analyses of [the outline](analysis/13-outline.md) and of [the thumbnails](analysis/14-thumbnails.md).
- **D13. One package per framework.** `@wojciechjablonski/pdf-viewer-angular`, then `pdf-viewer-react`
  and `pdf-viewer-vue`. Each contains the
  shared source; there is no shared npm package. This is #796 D5.
- **D14. Angular 22.2 is the minimum**, the same as wj-grid, so that one app can use both.
- **D15. A link moves the reader, and changes nothing else.** It ignores the zoom that the file asks for, and an internal one never opens
  a new tab nor changes the address of the app. Named actions, such as "next page", are not shown, and the borders that a file asks for are not
  drawn. There is no output for external links: the app can stop them with `preventDefault()`. The focus goes to the page where
  the link leads, and to the scroller when what has it leaves the DOM with its page. The reasons are in the analyses of [the links](analysis/9-links.md) and of
  [accessibility](analysis/15-accessibility.md).
- **D16. The browser turns the pages, and page fit follows the current page.** A turn draws nothing by itself: the pages are drawn again
  only when it also changes the zoom (D6). It keeps the page and the part of its height. With `'page-fit'` the zoom always follows the current page, also while
  the reader scrolls, so near the end of a document of mixed sizes `page` can stop before the last one. Choosing `'page-fit'` goes to the start of the page. At
  180 and 270 the target of a link goes near the bottom edge of the window, because its text goes on upwards. The reasons are in
  [the analysis](analysis/10-rotation.md).
- **D17. The toolbar shows only what works, and leaves the document to the app.** It uses only the public members of the viewer. `src`, the
  password and the messages of errors stay with the app: "open a file" is off by default, and gives the app the file that was chosen. The download is
  made of the bytes that the viewer has, not of its address. Texts are in English, with an Italian set ready, and can follow a change of
  language. The reasons are in [the analysis](analysis/49-toolbar.md).
- **D18. The app can drive everything from outside.** What a command of ours does, the app can do too: with a public member of the viewer, with a state of a component that it can
  bind, or with the browser, as for full screen. Each group of commands can be hidden, for the whole app in `provideWjPdf({ commands })` or for one toolbar. Each
  colour of ours is a `--wj-pdf-*` property, and each text can be replaced. Each new step follows this rule. An app does not download the
  components, the sets of texts and the themes that it does not use, and a heavy part of the viewer is imported when it is needed, as in D7. From 0.4 on, each function
  can be taken away, done, read, kept for the next visit, replaced by one of the app, and set once for all the viewers (R21 in [the analysis of 0.4](analysis/51-print-forms-layouts.md)).
  An option limits the reader, never the app.
- **D19. The notes are data of ours, and the PDF is a copy to give away.** They are drawn by us over the canvas, with places in the units of the PDF. A JSON of ours keeps the
  layers and is applied again to the original file; the app saves it, and the library stores nothing. `toPdf()` writes the notes of the visible layers in the file, for
  other programs, without the layers. The tools are off by default. The reasons are in [the analysis](analysis/50-notes.md).
- **D20. A form can be filled in, and the app decides each field.** `fillForms` is `true` by default; the app can close the whole form or one field, read and write the values by name,
  and show its own errors. Scripts of the file never run. `download()` and `toPdf()` have what was written; `getData()` stays the opened file.
- **D21. What makes copying harder is off by default, and is not a protection.** No selection, the permissions of the file, and a watermark are options of the app. Screen readers always read.
- **D22. Changing the pages makes a new document.** The open one never changes, and the app decides what to do with the new bytes. A password that would disappear, or a hidden layer that would
  appear, stops the change until the reader or the app says yes.
- **D23. A layout is bands of pages along one axis.** A band is one page, or some side by side. The axis goes down, or to the right in the horizontal scroll. The scrolls and the spreads are models of the viewer. A place is always a page and a part of its height, so it is good in every layout.
- **D24. The colours of the pages are a filter of ours.** The drawing stays that of the file, and the browser colours it on the way to the screen: the render worker stays, a change
  is seen at once, and the print and the saved file keep the colours of the file. The reasons are in [the analysis](analysis/111-small-things.md).
- **D25. The presentation is a state of the viewer, on the whole screen of the browser.** It shows one band at a time and never writes the models of the scroll and of the zoom. The viewer
  leaves the whole screen only when it was the one to ask for it, and at the end the reader is back where they were.

The reasons for D20 to D23 are in [the analysis of 0.4](analysis/51-print-forms-layouts.md), and for D23 and D25 in
[that of the layouts](analysis/112-layouts.md).

### Public API of 0.1

| Kind             | Members                                                                                                                                                                    |
| :--------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Provider         | `provideWjPdf({ assets: string, renderWorker?: 'auto' \| boolean, texts?, commands? })`; `'auto'` is the default and follows the table of step 1. `texts` is a `Partial<WjPdfTexts>`, or a function that returns it; `commands` is a `WjPdfCommands`, or a function that returns it |
| Inputs           | `src: string \| URL \| Uint8Array \| { url, headers?, withCredentials? } \| null`, `password: string \| null`, `wheelZoom: boolean`, on by default                                                              |
| Models           | `page: number`, `zoom: number \| 'page-width' \| 'page-fit'`, `rotation: 0 \| 90 \| 180 \| 270`                                                                            |
| Outputs          | `loaded: { pageCount }`, `failed: WjPdfError`, `passwordRequired: { reason: 'needed' \| 'wrong', submit(password) }`, `pageFailed: { page, cause }`                        |
| Readable signals | `status: 'idle' \| 'loading' \| 'password' \| 'ready' \| 'failed'`, `error`, `pageCount`, `progress` (0 to 1, or `null` when the size is unknown), `effectiveZoom: number` |
| Methods          | `goTo(page, position?)`; the position is a part of the height, 0 to 1. `getData(): Promise<Uint8Array \| null>`, the file as it was opened. `download(fileName?, { notes? }): Promise<boolean>`, with `notes` a copy with the notes in it; the signal `downloading` follows it. `selectAll()`, from step 15 |
| `WjPdfToolbar`   | inputs `viewer`, `commands`, `fullscreenElement`, `fileName`; outputs `fileOpened: File`, `downloadFailed: WjPdfError`                                         |

The public types start with `WjPdf`: `WjPdfConfig`, `WjPdfSource`, `WjPdfRequest`, `WjPdfZoom`, `WjPdfRotation`, `WjPdfStatus`, `WjPdfLoaded`,
`WjPdfPageFailed`, `WjPdfPasswordRequest`, `WjPdfError`, `WjPdfErrorKind`, `WjPdfToolbar`, `WjPdfTexts`, `WjPdfCommands`. `WJ_PDF_IT` is the Italian set of texts.

`WjPdfError` has `kind: 'network' | 'invalid' | 'version' | 'unknown'`, `httpStatus?` and `cause`.

Rules:

- **`zoom`**: 1 is 100 %, that is 96 CSS pixels for an inch of paper. The default is `'page-width'`, which uses the width of
  page 1. Numbers are kept between 0.1 and 10. The component writes `zoom` only for Ctrl and wheel, which is also the pinch
  of a trackpad: the top edge of the window stays where it is, not the point under the pointer. `effectiveZoom` gives the number
  in use, from which a "+" button starts. As for `page`, a value is a request only when it changes, so an app that does not update
  it does not undo the zoom of the reader. An app with zoom controls must bind it both ways.
- **`'page-fit'`**: the current page always has the largest size at which it is seen whole. When `zoom` becomes `'page-fit'`, the reader goes to
  the start of the current page. No other value of `zoom` moves the reader (D16).
- **`rotation`**: clockwise, for every page, added to the rotation that the file gives to each page. Another multiple of 90 is brought into the
  range, and anything else counts as 0. The app or the toolbar changes it, never the viewer, and it stays when `src` changes. As for `page`, a value is a
  request only when it changes. The position of `goTo` is a part of the height of the page
  as the reader sees it.
- **Size**: the app gives the height of the component, which fills it. Without a height nothing is seen.
- **`page`**: starts from 1. A value is a request only when it changes, so a value the component itself announced is not a
  new request, and an app that does not update it does not pull the view back. A page asked for before loading is kept, then
  brought within range; a page out of range is corrected, and announced to the app. A new `src` starts from page 1, unless the app
  changes `page` with it or while it loads. `goTo` called right after a change of `src` still acts on the old document: change
  `page` with `src` instead. A value that the app gives back late, after a newer one was announced, moves the view for a moment
  (step 20).
- **`src`**: bytes are copied at once, because pdf.js takes ownership of them. They must not change while they are the `src`: a
  document opened again reads them again. An object with the same content is not a new source.
  So a load that failed is tried again by setting `src` to `null`, letting the component render, and setting it back, with the
  `page` wanted.
- **`password`**: changed while the document asks for it, it is the answer. Changed while the document loads, the document is
  opened again with it. Otherwise it is used with the next `src`.
- **`pageFailed`**: sent at most once each time a page is mounted. The page can still appear later: a drawing is tried again at
  another zoom, and a page that arrives after the limit is drawn. The 30 seconds are counted once for opening the page and once
  for drawing it.
- **Sizes**: until a page is opened, it is taken to be as large as page 1. The place is kept when the real size arrives.
- **Connection lost after opening**: a large file is read in parts, so that page 1 is fast. When a part is lost, pdf.js
  does not ask for it again: `status` stays `ready`, and the pages that need it end in `pageFailed` until the
  document is opened again. On a very slow network a heavy page can end in the same way.
- **Page damaged in part**: what can be drawn is shown, without `pageFailed`. pdf.js only writes a warning in the console.

| Event                                                       | `status`      | Output                       |
| :---------------------------------------------------------- | :------------ | :--------------------------- |
| Password needed, and no `password` given                    | `password`    | `passwordRequired`, `needed` |
| `password` or `submit()` was wrong, also the same one twice | `password`    | `passwordRequired`, `wrong`  |
| 404, or no network                                          | `failed`      | `failed`, `network`          |
| Damaged file, or more than 100 000 pages declared           | `failed`      | `failed`, `invalid`          |
| Worker and API of different versions                        | `failed`      | `failed`, `version`          |
| One page cannot be drawn, or not in 30 seconds              | stays `ready` | `pageFailed`                 |

## Alternatives considered

| Alternative                                          | Why not                                                                                                                                                                                                                              |
| :--------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Use ng2-pdf-viewer, with the render worker turned on | **The strongest alternative**: it exists and is as fast. It is right if Angular alone is needed and its behaviour is enough. The state stays in its `PDFViewer`, the bundle is larger, and it gives nothing for React and Vue. |
| Wrap `pdf_viewer.mjs` ourselves                      | Less code, but the same two sources of truth and 169 kB of CSS.                                                                                                                                                                      |
| PDFium in WebAssembly, as EmbedPDF does              | Not evaluated: building on pdf.js is a condition of the project.                                                                                                                                                                     |
| A second project inside the wj-grid repository       | Possible: the rule on dependencies there is about the library. It would share CI and tooling, and mix the releases, issues and CI time of two products.                                                                              |
| Angular only, no shared engine                       | Simpler at first. In the prototype the shared engine cost one signals file, one `watch` function and a small component for each framework.                                                                                           |

## Risks

| Risk                                                          | Mitigation                                                                                                                                                                                                                                                                    |
| :------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Safari and phones: memory limits, no or partial render worker | Step 1 tests them before anything is built. D9 limits the canvas. Without the render worker the page is drawn on the main thread, which the prototype does at the level of ng2-pdf-viewer.                                                                                    |
| The render worker is a recent part of pdf.js                  | It can be turned off. Contract tests run in both modes from step 7. If it dies while drawing, the page is drawn once more on the main thread.                                                                                                                                 |
| A pdf.js release changes the core API                         | The peer range is one major, from 6.5.438. Dependabot opens a pull request for each new release, which runs the contract tests; one more CI job runs them with the oldest that we accept (step 11).                                                                                                                                                      |
| Hostile PDFs                                                  | Link URLs are limited to `http`, `https`, `mailto` and `tel`. `unsafeUrl` of pdf.js is never read. At most 5,000 link areas for each page, 200 characters for the name of a link and 8,192 for its address, which has no user name or password. A file can still use gigabytes of memory with many links over the same text: pdf.js collects it for each link. PDF scripting is never enabled. The contract tests run under the CSP given in Evidence. |
| Little gain over ng2-pdf-viewer for an Angular-only app       | The owner decides after step 1, with the numbers of the real browsers.                                                                                                                                                                                                        |
| Three packages to maintain                                    | React and Vue start only after Angular 0.2, and pass the same contract tests.                                                                                                                                                                                                 |

## Open decisions

The plan assumes the second column. Step 1 does not depend on any of them. Step 2 waits for the first two.

| Decision       | Assumed                                                                       |
| :------------- | :---------------------------------------------------------------------------- |
| Name           | decided: packages `@wojciechjablonski/pdf-viewer-*`, selector `wj-pdf-viewer` |
| Repository     | its own, `wojciechjablonski96/wj-pdf`, public before the first publish         |
| Browsers       | the list in Goals                                                             |
| Fillable forms | in 0.4, before 1.0, asked by the owner on 2026-12-30                          |
| Printing       | in 0.4, before 1.0; it needs every page drawn at print resolution             |

## Detailed Implementation Plan

Each step is one GitHub issue, one branch and one pull request. Step N is issue #N. From step 2 on, every step ends with lint, format check, unit tests and contract tests green.

- `core/`, `ng/` and `public-api.ts` are in `projects/wj-pdf/src/`. Every source file has its spec beside it.
- Unit tests run in Vitest browser mode, because they need real workers and canvases. Core specs do not use `TestBed`.
- **Contract tests** (`e2e/contract/`, Playwright) know only the DOM and the test page. The page is
  `e2e/hosts/<framework>/` and sets `window.host = { open(inputs), set(inputs), get(), goTo, submit(password), close() }`, with the names of the
  public API. The same files run for each framework.
- A step adds the fixtures it needs to `e2e/fixtures/`, made by a script or with a licence that allows it.
- A step that changes the public API updates `public-api.ts`, the API report and, from step 11, the docs.

```text
projects/wj-pdf/src/core/      engine, no framework
projects/wj-pdf/src/ng/        Angular component
projects/wj-pdf-docs/          documentation and live examples
packages/react/  packages/vue/ components of milestone M4
e2e/contract/  e2e/hosts/  e2e/bench/  e2e/fixtures/
```

### Order

| Milestone        | Steps    | Result                                                          |
| :--------------- | :------- | :-------------------------------------------------------------- |
| M0 Foundations   | 1, 2     | an answer on Safari and phones; workspace and CI                |
| M1 Angular 0.1   | 3 to 11, #49 | read, scroll, zoom, rotate, select, follow links, toolbar; the site |
| M2 Angular 0.2   | 12 to 15 | search, outline, thumbnails, accessibility                      |
| Angular 0.3      | after its analysis | notes in layers                                         |
| Angular 0.4      | after its analysis | printing, forms, layouts, the file, pages               |
| M3 Angular 1.0   | 16 to 18 | SSR, right-to-left, stable API                                  |
| M4 React and Vue | 19 to 21 | the two other packages                                          |

These can go in parallel, and the second to merge rebases:

- 4 and 5, after 3. They share no file: step 5 takes the canvas limit as a parameter.
- 8 and 9, after 7. Both change `core/engine.ts` and `core/viewer.css`.
- 12, 13 and 14, after 11. They share `public-api.ts`, the API report, the docs and the files of the toolbar (`core/commands.ts`,
  `core/icons.ts`, the texts, `core/toolbar.ts`, the template): merge in this order.

**Nothing goes on npm before the viewer is finished**, as the owner decided on 2026-12-30: the first version is 1.0.0, after step 18. The numbers
from 0.1 to 0.4 are milestones, not releases, and "the release" of a step before 18 is the end of its milestone. The repository and the site are
public from 2026-12-31, by a second decision of the owner. So only parts 6 and 7 of step 11 come after step 18.

0.3 comes before 0.4, and both before step 18. Steps 16 and 17 can go beside them.

M4 needs M2, not M3. What is released after M4 has started comes to every package in the same step, because the contract tests are the same. Step 19 does not overlap with 16 and 17: finish one side first, as both change the contract tests.

### Step 1: Try the prototype on Firefox, Safari and phones

- **Depends on:** nothing.
- **Files:** `docs/analysis/spike/**`, `docs/analysis/browsers.md` (new).
- **Do:** a page in the spike that runs the measures by itself and shows the results, so that a phone needs only its address
  on the local network. It measures first ink, finished page, frame p95 and the longest gap between two frames, because
  `longtask` entries may not exist outside Chromium. It grows a canvas until it fails, to find the limit. Run it in
  Playwright's Firefox and WebKit, in Safari on a real iPhone and in Chrome on a real Android phone, with the render worker on
  and off. Compare the modern and the legacy build of pdf.js.
- **Proposed limits, on a real text document:** finished page within 2 s on a computer and 4 s on a phone; frame p95 within
  34 ms; no gap over 200 ms; a scroll through the 500 pages without a crash or a blank page.
- **Done when:** `browsers.md` has the numbers, the canvas limit, the default of `renderWorker` for each browser, the build of
  pdf.js to use and whether the Custom Highlight API is everywhere. The owner then says go or no-go. The real iPhone decides
  for iOS. **On a no-go, stop and revise this plan.**
- **State:** the computer is measured, in [browsers.md](analysis/browsers.md). The iPhone is put off: step 2 can start without it,
  this issue stays open, and nothing is released before it is tried.

### Step 2: Create the workspace and CI

- **Depends on:** 1, and the name and repository decisions.
- **Files:** `package.json`, `angular.json`, `tsconfig.json`, `eslint.config.js`, `.prettierrc`, `CLAUDE.md`,
  `.github/workflows/ci.yml`, `sonar-project.properties`, `release-please-config.json`, `.release-please-manifest.json`,
  `projects/wj-pdf/**`, `playwright.config.ts`, `e2e/hosts/angular/**`, `e2e/contract/smoke.spec.ts` (step 7 replaces it), `e2e/fixtures/make-pdf.mjs`.
- **Do:** Angular library with ng-packagr. Copy from wj-grid the lint, format, API report, commit and release conventions, with
  both of its lint rules against framework imports: `core/` may import `@angular/*` only in `core/signals.ts`. CI installs Chromium,
  Firefox and WebKit, runs SonarQube (project key
  `wojciechjablonski96_wj-pdf_2cde0214-3c1b-4490-9125-8044487a4a69`) with the repository secrets `SONAR_TOKEN` and
  `SONAR_HOST_URL`, and ends in one `ci-ok` job. The
  fixtures are the 500 mixed pages and the 40 heavy pages.
- **Test:** the smoke test opens the Angular host, built from the packed library, and finds the empty component.
- **Done when:** CI is green in three browser engines, the API report exists, and an Angular import added to another core file
  fails the lint. Then `main` is protected and requires `ci-ok`.
- **State:** GitHub does not protect branches of a private repository on the free plan. `main` is protected when the repository
  becomes public, in part 5 of step 11. The release jobs are there from part 4, and are turned on for 1.0.0.

### Step 3: Signals, layout and place

- **Depends on:** 2.
- **Files:** `core/signals.ts`, `core/layout.ts`, `core/place.ts`.
- **Do:** `signal`, `computed`, `untracked` and `batch`. Page offsets from sizes and scale, with a gap of 10 px and a side margin
  of 24 px in all (after step 8: 16 px before each page, and 32 px); page at a position by binary search; range of mounted pages. The anchor of D4, with
  `scrolled(top)`, `goTo(page, position?)` and `restore()`.
- **Test:** 0, 1 and 2,000 pages; mixed sizes; zoom from page 41 keeps page and part; a late page size above the current page does
  not move it; `goTo` to a last page shorter than the window reports the last page; `goTo` to a position in the current page.
- **Done when:** the tests pass, and no test sees the page change because of a zoom, a resize or a late size.

### Step 4: Load documents

- **Depends on:** 3.
- **Files:** `core/loader.ts`, `core/config.ts`, `core/errors.ts`.
- **Do:** import pdf.js on demand (D7), the choice and fallback of the render worker, every kind of `src`, progress, the password flow
  and the table of events above, the clean-up of D8. A load replaced before it ends reports nothing.
- **Fixtures:** one encrypted (made with `qpdf`), one damaged.
- **Test:** each row of the table of events; bytes that the caller can still use afterwards; change of `src` while loading;
  global settings of pdf.js already set.
- **Done when:** the tests pass, and 20 changes of document leave only the workers of the open one.

### Step 5: Render queue

- **Depends on:** 3.
- **Files:** `core/render-queue.ts`, `core/page-canvas.ts`, `core/draw-scale.ts`, `core/page-viewport.ts`.
- **Do:** D5, D6 and D9.
- **Test:** order by priority and distance; page and thumbnail with the same number do not replace each other; cancel while
  waiting and while drawing; a failed page does not stop the queue; every canvas is released, also of a cancelled redraw; on the
  main thread the canvas is attached only when finished; a page above the limit gets a smaller canvas.
- **Done when:** the tests pass.

### Step 6: Engine

- **Depends on:** 4, 5.
- **Files:** `core/engine.ts`, `core/mounted-page.ts`, `core/page-exchange.ts`, `core/source.ts`, `core/watch.ts`, `core/viewer.css`,
  `core/place.ts`, `testing/engine-host.ts`.
- **Do:** join the parts as in D2 and in [the analysis](analysis/6-engine.md): state, scroll and resize listeners, late page sizes,
  `update`, `paint`, `goTo`, `keepPlace`, and the rules on `page`. Everything is tested here with a `watch` written for the tests, without a component.
- **Test:** a page asked for before loading; a new `src` with and without a new `page`; two engines on one page do not notify each
  other; destroying while loading and while drawing.
- **Done when:** the tests pass, and a scroll through the 500 pages and back leaves the canvas count and the number of open pages at
  their starting level. An open page is one for which pdf.js holds operators.

### Step 7: Angular component

- **Depends on:** 6.
- **Files:** `core/engine.ts`, `core/wheel-zoom.ts`, `ng/viewer.ts`, `ng/page-host.ts`, `ng/provide.ts`, `ng/watch.ts`, `public-api.ts`, `e2e/hosts/**`,
  `e2e/contract/viewer.spec.ts`, `e2e/contract/scrollbars.spec.ts`, `e2e/bench/**`.
- **Do:** the API of 0.1 without `rotation` and `'page-fit'`, zoneless, with `ViewEncapsulation.None` for the shared stylesheet. The bench
  opens this component and ng2-pdf-viewer with the same render setting, and without the text layer of ng2. The details are in
  [the analysis](analysis/7-angular-component.md). Two pull requests: the engine first, then the rest.
- **Test (contract, under the CSP, render worker on and off):** two-way `page` and `zoom`; an initial page of 41; jump to 400; the last page;
  zoom keeps the place; Ctrl and wheel; `'page-width'` settles with visible scrollbars; password, 404 and progress; at most the visible pages plus two mounted; no iframe; no
  worker after closing.
- **Done when:** the contract tests pass in the three engines, and the bench is within these limits on the heavy file, with the render
  worker on and off: first ink within 1.3 times and frame p95 within 1.1 times those of ng2-pdf-viewer. Protocol: Chromium,
  alternated runs in one session, 15 for the first ink and five for the scroll, medians, on the developer's machine, with the output in the
  pull request. If a limit is missed,
  the owner decides before the merge. Frame p95 is that of a scroll made by a script. With a real wheel and without the render worker
  the prototype was 1.25 times slower than ng2-pdf-viewer, because of the listener for Ctrl and the wheel: accepted by the owner.
  Measured again in step 8, it is 1.50 times: accepted too.

### Step 8: Text layer and selection

- **Depends on:** 7.
- **Files:** `core/text-layer.ts`, `core/selected-pages.ts`, `core/selection.ts`, `core/engine.ts`, `core/viewer.css`,
  `e2e/fixtures/print-pdf.mjs`, `e2e/fixtures/text-source.mjs`, `e2e/contract/text.spec.ts`, `e2e/contract/selection.spec.ts`, `e2e/contract/viewer-test.ts`, `e2e/bench/**`.
- **Do:** pdf.js `TextLayer` over the canvas, scaled by CSS, and D10. The bench of step 7 is run again, with the text layer in both, on the
  heavy file and on the text document. The details are in [the analysis](analysis/8-text-layer.md). Two pull requests: the text over the page
  first, then the selection.
- **Fixtures:** a text document made by printing a page of ours to PDF with Chromium, and four of its pages rotated in the file.
- **Test:** the copied text equals the expected text; a selection from page 2 to page 6 survives scrolling to page 100, and its canvases are
  released; a selection over 50 pages ends at the 50th.
- **Done when:** the contract tests pass, and at zoom 0.5, 1 and 3 at least 99 % of the dark pixels of the page are inside the text boxes.

### After step 8: the look (issue #41)

- **Depends on:** 8.
- **Do:** the look A, "Desk", chosen by the owner among three in [the analysis](analysis/41-look.md). Two pull requests: the spaces, then the look with the `--wj-pdf-*`
  properties, with that look as their default, and an optional theme file for Material 3. It comes before step 9, so that links, search,
  outline and thumbnails are born with it. The issue has the details.
- **Done when:** as in the issue.

### Step 9: Links

- **Depends on:** 7.
- **Files:** `core/links.ts`, `core/destinations.ts`, `core/mounted-page.ts`, `core/engine.ts`, `core/selection.ts`, `core/viewer.css`,
  `theme/material.scss`, `e2e/contract/links.spec.ts`.
- **Do:** D15, as in [the analysis](analysis/9-links.md). Real `<a>` elements. Internal links go to page and position, through one file that resolves destinations and that the outline
  uses later. External ones open in a new tab with `rel="noopener noreferrer"`. A link with a scheme not listed in Risks, or without a
  target, is not rendered.
- **Fixtures:** named and explicit destinations, a link without target, links with `javascript:`, `data:` and `file:`.
- **Test:** each fixture; keyboard focus and Enter; a link to another position of the same page.
- **Done when:** the contract tests pass, and `ecc:security-reviewer` was run and its findings answered in the pull request.

### Step 10: Rotation and page fit

- **Depends on:** 8, 9.
- **Files:** `core/layout.ts`, `core/place.ts`, `core/engine.ts`, `core/mounted-page.ts`, `core/destinations.ts`, `core/link-follower.ts` (now `core/follower.ts`),
  `core/viewer.css`, `ng/viewer.ts`, `public-api.ts`, `e2e/contract/rotation.spec.ts`.
- **Do:** D16, as in [the analysis](analysis/10-rotation.md). `rotation`, added to the rotation written in the page, and `zoom="page-fit"`, which shows the whole current page.
- **Fixtures:** the pages rotated in the file of step 8; in the document of step 9, a word at the place of each target.
- **Test:** the measure of step 8 at the four rotations; a link lands on its text; `page-fit` in a wide and in a tall window; a rotation
  keeps the current page.
- **Done when:** the contract tests pass.

### After step 10: the toolbar (issue #49)

- **Depends on:** 10.
- **Do:** D17 and D18, as in [the analysis](analysis/49-toolbar.md), where the files and the tests are. Two pull requests: `rotation` as a model, `wheelZoom`, the texts, `commands`, and the toolbar with page, zoom,
  turn, loading line, look and menu; then `getData()`, download, full screen and "open a file".
- **Done when:** the contract tests pass, and an app without the toolbar does not contain it.

### Step 11: Documentation site and first publish

- **Depends on:** 10, and the toolbar (issue #49).
- **Files:** `projects/wj-pdf-examples/**`, `projects/wj-pdf-docs/**`, `e2e/examples/**`, `README.md`, `SECURITY.md`, `docs/releasing.md`,
  `angular.json`, `.github/dependabot.yml`, `.github/workflows/`.
- **Do:** as in [the analysis](analysis/11-docs-and-release.md), in its seven parts: examples in one app, a site that shows them with their
  code, Dependabot and a job with the oldest pdf.js in place of a weekly one, a public repository with the site online, then 1.0.0 by CI, as in
  [Releasing](releasing.md#the-first-version). Parts 6 and 7 come after step 18 (see [Order](#order)).
- **Test:** each example works in the three browsers, with the recommended policy, served from a folder, without console errors.
- **Done when:** a new Angular app that follows only the install page shows a PDF. npm trusts a workflow only for a package that
  exists, so the first publish uses a token that lives one day, and needs the owner's go.

### Step 12: Search

- **Depends on:** 11, its first three parts.
- **Files:** in [the analysis](analysis/12-search.md). Two pull requests: the engine with `viewer.search`, then the bar.
- **Do:** D11. `viewer.search` with the writable signals `query: string`, `matchCase: boolean`, `matchAccents: boolean`, `wholeWord: boolean`,
  `highlightAll: boolean`, the readable ones
  `hits: readonly { page, start, end }[]`, `current: number | null`, `status: 'idle' | 'searching' | 'done'`, `missing: number`, and `next()` and `previous()`.
  `query` marks, and only `next()` and `previous()` move the document.
  `cafe` finds `café` unless `matchAccents` is on. `highlightAll` is on by default; off, only the current hit is marked. The toolbar gets its button and its bar, with the command `search`,
  `searchOpen` and `openSearch()`.
- **Fixtures:** accents, hits across lines and hyphens.
- **Test:** each fixture; each switch alone; a new query cancels the old one; next wraps around; a hit on a page not mounted is shown after `next()`; two viewers
  on one page do not touch each other's hits.
- **Done when:** the contract tests pass, and in the bench (`npm run bench -- search`) ten hits in 500 pages take less than 5 s, with no gap between frames over
  100 ms, and the first ink while the search reads is within 10 % of that without. The times are not in the contract tests: the machine of CI is shared.

### Step 13: Outline

- **Depends on:** 11, its first three parts.
- **Files:** in [the analysis](analysis/13-outline.md).
- **Do:** `viewer.outline` with `status`, `entries`, `current`, `load()`, `pageOf(entry)` and `goTo(entry)`. `<wj-pdf-outline [viewer]>` as an ARIA tree (D12), whose open branches the app can bind with
  `openEntries`. `Enter` calls `outline.goTo`, and the focus stays in the tree. The entry of the current page is marked. The toolbar gets the button of the side panel, with the command `sidePanel`, off by default, and
  `sidePanelOpen`, which serves the thumbnails too.
- **Fixtures:** nested entries, an entry without destination.
- **Test:** each fixture; a document without outline; arrow keys, Home, End and Enter.
- **Done when:** the contract tests pass, and 20,000 rows are laid out in 500 ms, measured by hand as in the analysis.

### Step 14: Thumbnails

- **Depends on:** 13.
- **Files:** in [the analysis](analysis/14-thumbnails.md).
- **Do:** `viewer.pageSize(page)` and `viewer.drawThumbnail(page, host)`, whose drawings use the queue at the lower priority of D5, and follow `rotation` (D16). `<wj-pdf-thumbnails [viewer]>`, a virtual list (D12).
  `<wj-pdf-side-panel [viewer]>`, that of [the mock](analysis/49-toolbar/later.png), with a tab for the thumbnails and one for the outline, over the `sidePanelOpen` of step 13. Two pull requests: the engine, then the components.
- **Test:** 500 pages with a limited number of thumbnails mounted; the current page is marked and scrolled into view; pages are drawn first.
- **Done when:** the contract tests pass, and in the bench the median first ink of the viewer is within 10 % of that without thumbnails.

### Step 15: Accessibility, texts and release 0.2

- **Depends on:** 12, 13, 14.
- **Files:** in [the analysis](analysis/15-accessibility.md).
- **Do:** three pull requests. The names of the document and of its pages, the input `label`, the focus after a link (D15), `Tab` between far links, a page that says that it cannot be shown, edges and rings with
  enough contrast. Then the structure that a tagged file declares, beside the text. Then `Ctrl+A` and `selectAll()`, with the copy of the whole document (D10). A page on the site.
- **Fixtures:** a tagged document with headings, lists, tables, and a picture with a description.
- **Test:** axe finds no violation; document, links, outline and thumbnails are used with the keyboard alone; every text can be replaced.
- **Done when:** the contract tests pass, and NVDA and VoiceOver, tried by hand, read the list of the thumbnails, the page number, the headings, the text in order and
  the description of the picture. The release waits for the finished viewer, and needs the owner's go.

### Step 16: Server-side rendering

- **Depends on:** 15.
- **Files:** `ng/viewer.ts`, `ng/provide.ts`, `e2e/hosts/angular-ssr/**`, `e2e/contract/ssr.spec.ts`.
- **Do:** the server renders the empty scroller, with its role and its name. pdf.js is already imported on demand (step 4).
- **Test:** the SSR host builds, renders and hydrates.
- **Done when:** the server does not load pdf.js, and there is no warning on the server or in the console.

### Step 17: Right-to-left documents

- **Depends on:** 15.
- **Files:** `core/text-layer.ts`, `core/search.ts`, `core/viewer.css`, `e2e/contract/rtl.spec.ts`.
- **Do:** selection and search in Arabic and Hebrew documents, and a viewer inside a page with `dir="rtl"`, with the keys Right and Left of the outline and of the tabs. The pages still go from top to
  bottom.
- **Fixtures:** one Arabic and one Hebrew document.
- **Test:** the copied text is in reading order; a word is found; scrolling and links work inside `dir="rtl"`.
- **Done when:** the contract tests pass.

### Step 18: Stable API and release 1.0

- **Depends on:** 16, 17, and the milestones 0.3 and 0.4.
- **Files:** `public-api.ts`, the API report, `docs/stability.md`, the documentation.
- **Do:** review every public name; say what is stable; state the supported range of pdf.js and of browsers.
- **Done when:** `egm:egm-synthesizer` on `stability.md` and `ecc:typescript-reviewer` on the library were run, and their blockers are solved
  or answered. The release needs the owner's go.

### Step 19: Build the engine without Angular

- **Depends on:** 15.
- **Files:** `core/signals.own.ts`, `packages/build.mjs`, `package.json`, `.github/workflows/ci.yml`, `release-please-config.json`,
  `playwright.config.ts`.
- **Do:** our own signals; the build replaces `core/signals.ts` with them (D3); the contract tests take the framework as a parameter; the release
  configuration for three packages, where a change in the core releases all three (#796 D5).
- **Test:** the core specs run against both signal files.
- **Done when:** neither the bundle nor the published types name `@angular`, and a trial run of the release tool proposes three versions for a
  change in the core.

### Step 20: React package

- **Depends on:** 19.
- **Files:** `packages/react/**`, `e2e/hosts/react/**`, documentation pages.
- **Do:** `PdfViewer`, `PdfToolbar`, `PdfOutline`, `PdfThumbnails` and `configurePdf()` for React 19, with the whole API that is released when the step starts. A model becomes `page` and
  `onPageChange`, an output `onLoaded`, and the readable signals and `search` come from the hook `usePdfViewer()`.
- **Test:** all contract tests but the SSR one, also in StrictMode; a parent that never updates `page` or `zoom` does not move the view; one that
  updates them late moves it at most for a moment, and this step decides whether that is acceptable.
- **Done when:** the tests pass. The first publish is by hand and needs the owner's go.

### Step 21: Vue package

- **Depends on:** 20, so that what React teaches is used here, as in #796 D9.
- **Files:** `packages/vue/**`, `e2e/hosts/vue/**`, documentation pages.
- **Do:** the same components for Vue 3.5, with `v-model:page`, `v-model:zoom` and `v-model:rotation`, and `usePdfViewer()`.
- **Test:** all contract tests but the SSR one.
- **Done when:** the tests pass. The first publish is by hand and needs the owner's go.

### Milestone 0.3: notes in layers

Asked by the owner on 2026-12-30. After step 15 and before step 18, because 1.0 fixes the API. The reader writes notes over the pages, in more than one
layer; they can be exported, saved, and applied again to the document later. The decision is D19, and the design, the tests and the reasons are in
[the analysis](analysis/50-notes.md). Each step is an issue and a pull request:

| Step | What                                                                             | Needs      |
| :--- | :------------------------------------------------------------------------------- | :--------- |
| A1   | The data: notes, layers, undo, check, `export()`, `apply()`                      |            |
| A2   | The notes on the pages, `goTo()`, `placeAt()`; example, guide, bench             | A1         |
| B    | `toPdf()` and the download with the notes                                        | A1         |
| C1   | Select, move, size, delete, undo with the keys. The owner chooses the look first | A2         |
| C2   | Highlight                                                                        | C1         |
| C3   | Drawing                                                                          | C1         |
| C4   | Text                                                                             | C1         |
| D1   | The buttons of the toolbar                                                       | C2, C3, C4 |
| D2   | The panel: layers, list, comments                                                | C1         |
| E    | Pictures and signatures chosen by the reader                                     | B, D1      |

### Milestone 0.4: printing, forms, layouts, and the rest

After 0.3 and before step 18. The list is in [the functions](analysis/functions.md), the decisions are D18 and D20 to D24, and the design is in
[the analysis](analysis/51-print-forms-layouts.md), with the order of its eight groups. Each group gets its issue, which begins with an analysis of its own.
The last one is to change the notes that the file already has: before 1.0 only a trial, because it decides the form of the saved data. Printing takes the notes of the visible layers.

One more group, asked by the owner on 2026-12-30: **what makes copying harder**. Each is an option of the app (D18), for all its viewers or for one, and off by
default:

- The text cannot be selected nor copied. How a screen reader still reads it is decided in the analysis.
- The permissions written in the file, such as "no copy" and "no print", are followed. pdf.js gives them with `getPermissions()`.
- A watermark over the pages, on the screen and in print: its text, colour, size, angle and opacity are given by the app.

None of these protects the file: its bytes are in the browser, and whoever may read it can keep it. The documentation says so, and says what does
help: access checked by the server, and a watermark that the server writes in the file.

## How to use this plan

- **GitHub:** one milestone for each row of the table in "Order", one issue for each step. An issue carries the step and the decisions it cites, so that
  it can be read alone.
- **ecc:** `/ecc:orch-add-feature` with the number of the issue for each step from 2 on. Step 1 is a trial, not a feature.
- **egm:** a step with open design questions, above all 6, 12 and 19, first gets a short design in `docs/designs/`, reviewed with
  `egm:egm-synthesizer`.
