# Engine: how the parts are joined

Status: reviewed with egm on 2026-12-29, corrected, and approved by the owner the same day. Issue #6, step 6 of
[the plan](../wj-pdf-plan.md). D1 to D14 are decisions of the plan; E1 to E9 are decisions of this document.

## Problem

The parts exist and are tested alone, in `projects/wj-pdf/src/core/`:

| Part                        | What it does                                                               |
| :-------------------------- | :------------------------------------------------------------------------- |
| `Loader`                    | opens one document at a time and closes it, with its workers               |
| `Place`                     | keeps the place of the reader: page, and part of its height                |
| `layout.ts`                 | from page sizes and scale, where each page is and which are mounted        |
| `DrawScale`                 | the scale to draw for: the zoom, 150 ms after it stops, by the pixel ratio |
| `RenderQueue`, `PageCanvas` | one drawing at a time; the canvas of one page                              |
| `startTimeLimit`            | calls back after a time that does not pass in a hidden tab                 |

Nothing calls them yet. `core/engine.ts` does, for one viewer, without knowing Angular, React or Vue (D2). What is hard is not
in the parts but between them:

1. `Place` asks its owner for calls in a given order, and ignores the scroll of the reader until it gets them.
2. The `page` of the app is both a request and a report, and the two must not be confused.
3. A page can fail, or arrive, after its host or its document has gone.

A mistake in the engine appears in three components, so this document fixes the contract before the code.

## Goals and non-goals

- A component contains a template, the inputs, the outputs and one `watch` function. It contains no rule about `page`, sizes,
  order of calls or time limits.
- Everything is tested without a component.
- Not here: text layer, links, rotation, search, thumbnails, Ctrl and wheel (steps 7 to 14); the horizontal position after a
  zoom, which D4 does not cover.

## The contract

```ts
/** What the app gives to the component. */
interface EngineInputs {
  readonly src: WjPdfSource | null;
  readonly password: string | null;
  readonly page: number;
  readonly zoom: number | 'page-width';
}

/** What the component gives back to the app. */
interface EngineEvents {
  pageChanged(page: number): void; // from 1
  loaded(event: { readonly pageCount: number }): void;
  failed(error: WjPdfError): void;
  passwordRequired(request: PasswordRequest): void;
  /** `page` is from 1. */
  pageFailed(event: { readonly page: number; readonly cause: unknown }): void;
}

/** A page to put in the DOM. Lengths are CSS pixels, from the top of the content. */
interface MountedPage {
  readonly index: number; // from 0
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

class Engine {
  constructor(config: LoaderConfig, watch: Watch, events: EngineEvents);

  // What the app reads.
  readonly status: Signal<LoadState['status']>;
  readonly error: Signal<WjPdfError | null>;
  readonly pageCount: Signal<number>;
  readonly progress: Signal<number | null>;
  readonly effectiveZoom: Signal<number>;

  // What the template reads.
  readonly contentHeight: Signal<number>;
  readonly pages: Signal<readonly MountedPage[]>;

  // What the component calls.
  attach(scroller: HTMLElement): () => void;
  update(inputs: EngineInputs): void;
  paint(index: number, host: HTMLElement): () => void;
  keepPlace(): void;
  goTo(page: number, position?: number): void; // from 1; part of its height, from 0 to 1
}
```

A component does this, and nothing else:

1. It creates the scroller, in it one element as high as `contentHeight`, and in that one host for each of `pages`, keyed by
   `index`.
2. It calls `attach` when the scroller is in the DOM, and what `attach` returned when the component goes away.
3. It calls `update` with all the inputs when one of them changes. Before `attach` the inputs are only remembered.
4. It calls `paint` when a host is created, and what `paint` returned when the host goes away.
5. It calls `keepPlace` after each render in which `contentHeight` or `pages` changed, before the browser paints.

## Decisions

"The window" is the inside of the scroller, `clientWidth` by `clientHeight`. "A host" is the element of one page.

### E1. One `update` with all the inputs, instead of `load(src)`

D2 gives the engine `load(src)`. Then each component must compare the old source with the new one, and call `load` before `goTo`
when `src` and `page` change together: in the other order the new page is applied to the old document, and then lost. Angular
runs the effects of a component in the order of their creation, but we found no documentation of it.

`update` receives everything, compares with the inputs applied before, and applies the changes in one `batch`, in this order:
`zoom`, `src` with `password`, `page`.

- **`src`** is new when the absolute address, the headers or `withCredentials` differ. So `'a.pdf'`, a `URL` and `{ url }` with
  the same address are the same source, and no headers are the same as empty ones. Bytes are compared by reference. This is the
  rule of the plan "an object with the same content is not a new source", and React creates such an object at each render.
- **`password`** goes to the loader with a new `src`. When it changes and `src` does not:

  | The document                   | What the engine does                                                          |
  | :----------------------------- | :---------------------------------------------------------------------------- |
  | asks for it                    | answers with it                                                               |
  | is loading                     | opens the same document again with it; this does not count as leaving it (E5) |
  | is ready or failed, or none is | nothing: it is used with the next `src`                                       |

  `null` is never an answer, and does nothing. Opening again starts the download again, but holds no password for later, and
  the app never sees a `status` of `password` that is answered at once. The same wrong password twice is not a change: for that
  the app has `submit()`.

### E2. `attach` starts everything, its clean-up stops everything

The constructor opens nothing: no listener, no `watch`, no worker. React in StrictMode creates two instances and throws one away
without telling, and Angular creates one on the server (step 16).

`attach` does this, in this order:

1. it measures the window, and makes a `DrawScale`, whose constructor already listens to the screen;
2. it applies the last inputs received as if all were new, and then the last `goTo` received while not attached. Without inputs yet, both wait for the first `update`;
3. it starts the listeners and the watches.

Its clean-up stops the watches, the listeners and the `DrawScale`, closes the document, and forgets what E5 keeps, the
late sizes and which inputs were applied. The anchor stays, and the page of the inputs replaces it at the next `attach`. Only the last inputs received remain. So attaching again opens the same `src` at
the same `page`, which is what StrictMode does at the start. There is no `destroy`.

| Call while not attached | What it does                                                |
| :---------------------- | :---------------------------------------------------------- |
| `update`                | remembers the inputs, with a copy of `src` but not of bytes |
| `goTo`                  | is remembered; the last one counts                          |
| `paint`                 | waits for a document; what it returned must be called too   |
| `keepPlace`             | nothing                                                     |

No event is sent before the first inputs are applied, nor after the clean-up. All the methods read signals in `untracked`, so
that an effect that calls them does not depend on what they read.

### E3. The state is derived, not copied

Nothing is copied from the loader when a document is ready. These are `computed`:

| Value                    | Made from                                                      |
| :----------------------- | :------------------------------------------------------------- |
| sizes                    | the document and the size of page 1, from `Loader`; late sizes |
| `effectiveZoom`          | `zoom`, the width of the window, the size of page 1            |
| offsets, `contentHeight` | sizes, `effectiveZoom`                                         |
| range of mounted pages   | offsets, the position in `Place`, the height of the window     |
| `pages`                  | range, offsets, sizes, `effectiveZoom`                         |

So no reader finds a document that is ready with no pages. The engine writes only: the inputs, the size of the window, the late
sizes, the anchor through `Place`, the `DrawScale`, and `known` (E5). Closing a document clears the late sizes in the same `batch`.

- The range is compared by its two ends, because `mountedPages` returns a new object each time. So `pages` is computed again when
  the range or the layout changes, not at each scroll event. It is a list and not a range, because in step 8 a selection keeps
  pages that are not next to each other (D10).
- `effectiveZoom` with `'page-width'` and no document, or a window never measured, is 1. `NaN` counts as 1. Other numbers go
  through `clampScale`.

### E4. The engine sets the scroll position by itself when the DOM is already right

`Place` ignores scroll events after `goTo` until `restore` is called. A `goTo` to another part of the same page may change
neither `pages` nor `contentHeight`: no render, no `keepPlace`, and the viewer would not follow the reader any more.

The engine knows if the DOM has the newest layout: `offsets()` is the same array as at the last `restore`. After each `goTo` and
each call of the `ResizeObserver`:

- **the same**: it restores the position at once;
- **another one**: a render is on its way, and its `keepPlace` restores it. Doing it now would be wrong: the old content may be
  too short, and the position that the browser limits would later be taken for a scroll of the reader.

The second case needs a render for each new `offsets`. `pages` guarantees it: it reads `offsets` also when the range is empty, and
is a new array each time, also when its content is equal. It must never get an `equal` function.

Who measures the window, and what:

| When             | Measures         | Why                                                                                                                      |
| :--------------- | :--------------- | :----------------------------------------------------------------------------------------------------------------------- |
| `ResizeObserver` | width and height | then always does the check above, also when nothing is new: a scroll event may have measured first                       |
| a scroll event   | width and height | before `scrolled`: in a frame the browser sends scroll events before the observer is called                              |
| `keepPlace`      | height only      | the render may have changed it. A new width would change `offsets`, and `restore` would take a layout for one in the DOM |

Without the height in `keepPlace` the reader loses the place. Three pages of 800×600, a window 700 high, at page 3. One render
makes the window 1500 high and the zoom 1.2, as a "full screen" button does. The browser limits the position to 690. With the old
height `Place` expects 1130, takes 690 for a scroll of the reader, and goes to page 2.

The position is written with `scrollTo({ top, behavior: 'instant' })`: with `scroll-behavior: smooth` in the styles of the app, an
assignment would be an animation, and its first event would be taken for a scroll of the reader.

### E5. A page is a request only when the app changes it

The engine keeps two values. `given` is the last `page` of the inputs. `known` is the last page exchanged with the app, in either
direction. They are compared with `Object.is`, for `NaN`.

- **An input equal to `given`** is nothing.
- **Any other input** is a request if it differs from `known`, and then it is a `goTo`. In both cases it becomes `given` and `known`.
- **`pageChanged`** is sent when the current page differs from `known`, and the page becomes `known`. `known` is a signal, read by the
  watch together with the page. So `page = 500` in a document of 3 pages announces 3, also when the reader was already there, and
  a first `page` within range is not announced back.
- **Leaving a document** is giving another `src`, or `null`, when `src` was not `null`, whatever the status was. The place goes back
  to page 1, and `known` to `given`, so that a `page` that changes from now on is always a request. What is asked for after that, or
  before the first `src`, is kept until the document is ready.

| Case                                                              | Result                              |
| :---------------------------------------------------------------- | :---------------------------------- |
| `page` 41 while `src` is `null`, then a `src`                     | opens at 41                         |
| a new `src`, same `page` 7                                        | page 1, announced                   |
| a new `src` and a new `page` together                             | the new page                        |
| the same, and the new `page` is the one the reader was at         | the new page                        |
| a new `src`, then a new `page` while it loads                     | the new page                        |
| `page` 41, the load fails, then another `src`                     | page 1, announced                   |
| the app never updates `page`, which stays 5; the reader goes to 7 | stays at 7                          |
| the same app then sets 6                                          | goes to 6                           |
| the reader goes to 7, the app gives 7 back, then sets 8, then 7   | goes to 8, then to 7                |
| the reader goes to 7 and 8; the app gives back 7, then 8, at once | stays at 8                          |
| the same, but 7 and 8 come back after 8 was announced             | **goes to 7, then to 8**: see below |

Two cases cannot be told apart, and the engine takes both for a request:

- **A late echo**, the last row. It looks like an app that never updates `page` and now asks for 7. Remembering all the announced
  values would keep the view still, but would ignore a button of the app, which is worse and more common. The view moves, and ends
  at the last value. An echo is late only when the app sends `page` through something asynchronous. Step 20 decides, in React, with
  a real case.
- **An echo that arrives together with a new `src`.** The new document opens at the page of the old one. It needs a page announced in
  the same turn in which the app changes `src`.

`goTo` called by the app right after changing `src` still acts on the old document, because the component has not received the
new `src` yet. The documentation says to change `page` with `src`, or to call `goTo` when `status` is `loading`.

### E6. `paint` follows the document and the draw scale

`paint(index, host)` watches the document, until its clean-up. For each document that has a page `index`, it:

1. starts a limit of 30 seconds and calls `getPage`;
2. on the answer, stops the limit, and writes the size of the page if it is not the one in use for that page;
3. makes a `PageCanvas`, watches the draw scale, and calls `draw` at each value that is not 0.

A change of document, and the clean-up, stop what was started for the document before: the limit, the watch of the draw scale and the
`PageCanvas`. So a component never paints again a host that survives a change of document. A host past the end of a shorter
document does nothing, until the next render removes it.

- **`pageFailed`** is sent when `getPage` is rejected, when the limit ends, or when a drawing fails, and at most once for each document in
  each host. It means "not drawn until now", not "never": a late answer of `getPage` is still used, and `PageCanvas` already tries
  again at another zoom, where a page may well succeed. When the page is mounted again it is tried again. pdf.js keeps the
  answer of `getPage`, so a rejected one fails again.
- **Two limits**: the 30 seconds of `getPage` and those of the drawing (D5) are separate, and the wait in the queue is in neither.
- **After the end**: closing a document can reject the waiting `getPage` calls before `watch` has told `paint`. So each answer first
  checks that the document is still the open one, and not only that the clean-up has run. Otherwise closing a document would
  send `pageFailed`.
- **Late sizes** are written also when the page has been unmounted in the meantime, if the document is the same: the next visit
  does not move the layout.

### E7. The first drawing of each document does not wait

`DrawScale` applies its first zoom at once and the next ones after 150 ms. A new document must count as a first time. A watch on
the scale alone is not enough: with a fixed zoom the scale is the same for both documents, nothing is told, and after `reset` the
pages stay white. The same happens to a viewer hidden from the start, when it is shown.

So the engine watches one `computed` made of the document and the zoom to draw for, which is 0 until the window has been
measured with a width, and `effectiveZoom` after. On another document it calls `reset`; then always `follow`.
`follow` multiplies by the pixel ratio itself.

### E8. A hidden viewer keeps its width

In a hidden tab panel the scroller measures 0 by 0. The engine writes the height, so that `Place` keeps the place and no page is
mounted, and the canvases are freed. It keeps the last width that was not 0: otherwise `'page-width'` would fall to the smallest
scale, and `effectiveZoom` would tell the app 0.1.

### E9. `viewer.css`

| Class             | Rule                                                         | Why                                                                                     |
| :---------------- | :----------------------------------------------------------- | :-------------------------------------------------------------------------------------- |
| `wj-pdf-scroller` | `overflow: auto; overflow-anchor: none`                      | asked by `Place`                                                                        |
|                   | `scrollbar-gutter: stable`                                   | without it `'page-width'` can loop for ever: see Measures                               |
| `wj-pdf-content`  | `position: relative`, as wide as the window                  | not as the widest page: a wide page that arrives late does not move the others sideways |
| `wj-pdf-page`     | `position: absolute; left: 0; right: 0; margin-inline: auto` | centred when narrower than the window, from its left edge when wider                    |

The template writes the height of the content from `contentHeight`, and `top`, `width` and `height` of each host from `pages`, in
pixels. The engine writes no style.

## Watch

```ts
/**
 * Runs `act` with what `read` returns: once soon, and then when that changes, by `Object.is`.
 * Several changes may be told as one. `act` never runs before `watch` returns, nor after the
 * returned function was called. What `act` reads is not followed. `watch` may be called anywhere:
 * in an `act`, in an effect of the framework, after a promise.
 */
export type Watch = <V>(read: () => V, act: (value: V) => void) => () => void;
```

An Angular effect runs later by itself. It cannot be created inside another effect, so the Angular `watch` creates it in `untracked`.
The React and Vue ones of the prototype ran `act` at once, and will use a microtask.

The engine uses `watch` for the state of the document, for `pageChanged` (E5), for the draw scale (E7), and twice in each `paint` (E6).

## Measures

Taken on 2026-12-29 in headless Chromium, on one Windows machine. The other browsers were not tried: the unit tests run in Chromium
only, and the contract tests of step 7 are the first to see Firefox and WebKit. The scripts were throwaway and are not in the
repository.

- **Scrollbar.** Visible scrollbars, a window of 600×800 and a page a little higher than it. With `overflow: auto` the width went 600,
  585, 600, 585, one change for each of 60 frames, with no end. With `scrollbar-gutter: stable`, and with `overflow-y: scroll`, it
  was measured once and did not change.
- **Scrollbar in the unit tests.** Playwright hides scrollbars, also one made with CSS: the loop cannot happen there. The space of
  `scrollbar-gutter` is there all the same, 15 px, and is 0 without the rule.
- **Wide page.** Window of 585 px, a page of 500 and one of 900. With the content as wide as the widest page, as in the
  prototype, the narrow page starts at 200 px and its right side is out of the window. With the content as wide as the window it
  starts at 43 px.
- **Open pages.** 500 pages rendered one after the other and most of them cancelled, at different moments, then `cleanup()`: one
  page still held its operators right after, none after 300 ms, with and without the render worker. `getPage` took 22 ms at most.
  pdf.js keeps one object for each page ever opened until the document is closed; there is no call to drop it.

"Number of open pages" in the plan therefore means the pages for which pdf.js holds operators. No public call tells it: the test
reads the private `_intentStates`, only in the spec, and waits for it to be empty.

## Files

In `projects/wj-pdf/src/core/`, each with its spec:

| File               | Content                                                                                                                                       |
| :----------------- | :-------------------------------------------------------------------------------------------------------------------------------------------- |
| `engine.ts`        | the class above: signals, listeners, `update`, events                                                                                         |
| `mounted-page.ts`  | one page of one document in a host (E6): `mountPage(document, index, host, options): () => void`; `options` has the time limit, for the tests |
| `page-exchange.ts` | `given` and `known` (E5), with no DOM: `received(page): boolean`, true for a request; `known`; `announced(page)`; `left()`; `forget()`        |
| `source.ts`        | `isSameSource(a: WjPdfSource \| null, b: WjPdfSource \| null): boolean` (E1)                                                                  |
| `watch.ts`         | the type `Watch`                                                                                                                              |
| `viewer.css`       | E9                                                                                                                                            |
| `place.ts`         | gains `isRendered(): boolean`, whether the newest layout is in the DOM (E4)                                                                   |

Outside: `projects/wj-pdf/testing/engine-host.ts`, the fake component of the tests, which must not be in `src/` or it would be
compiled into the library; `vitest.config.mjs`, which must serve `mixed.pdf` and `viewer.css`; the plan. `public-api.ts` does
not change: the component arrives in step 7.

## Tests

The fake component has a `watch` made of `computed` values that are compared at each `flush()`, and a `render()` that puts the pages in
the DOM and calls `keepPlace`. The test decides when each happens, so it can send a scroll event before a late render, which a
real framework does only now and then. It uses only `core/signals.ts`, so in step 19 the same specs run on our own signals.

| Group       | Cases                                                                                                                                                                                                                 |
| :---------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page        | each row of the table of E5; 0, 2.5, `NaN` and 500 of 3, before and after loading; 500 when already on page 3                                                                                                         |
| Place       | `goTo` in the same page, then a scroll is followed; a zoom, a resize and a late size keep the place, with a scroll event before the render; the "full screen" case of E4; a resize that a scroll event measured first |
| Layout      | a scroll in the same range gives the same `pages`; new offsets give a new array; late sizes do not pass to the next document                                                                                          |
| Source      | each row of `isSameSource`; the same content is not opened again                                                                                                                                                      |
| Password    | with `src`; for each row of the table of E1; `null`                                                                                                                                                                   |
| Events      | `loaded`, `failed`, `passwordRequired` for `needed` and `wrong`                                                                                                                                                       |
| Drawing     | a second document with the same fixed zoom is drawn at once; hidden from the start, then shown; a redraw 150 ms after a zoom; a host that survives a change of document, also a shorter one                           |
| Failure     | `getPage` rejected, never answering, and answering after the limit; one event for each mount; tried again when mounted again; closing while `getPage` waits sends nothing; a size after the unmount                   |
| Life        | never attached: no listener and no worker; clean-up while loading, asking for a password and drawing leaves no worker, canvas or event; attached again, it opens the same `src` at the same `page`                    |
| Two viewers | a change in one runs no `act` of the other                                                                                                                                                                            |
| Window      | hidden and shown again: same place, same `effectiveZoom`                                                                                                                                                              |
| Styles      | the space of the scrollbar is kept; where a narrow and a wide page start; `scroll-behavior: smooth` in the app                                                                                                        |
| 500 pages   | scrolled to the end and back: canvases and open pages as at the start                                                                                                                                                 |

Each rule is removed once, to see a test fail. The 500 pages are made at the first request, so that a run of another spec does not
pay for them. The loop of the scrollbar is a contract test of step 7, in a browser started with visible scrollbars.

## Alternatives considered

| Alternative                                                    | Why not                                                                                           |
| :------------------------------------------------------------- | :------------------------------------------------------------------------------------------------ |
| `load(src)` and `goTo(page)` called by the component, as in D2 | the order of calls and the comparison of sources would be written three times (E1)                |
| A password that arrives while loading is held                  | one more state, unclear after a wrong answer, and a `status` of `password` seen for a moment (E1) |
| A timer or an animation frame after each `goTo`                | the reader can scroll before it, and a hidden tab has no frames (E4)                              |
| Always wait for the render of the component                    | there may be none (E4)                                                                            |
| Remember every announced page                                  | a real request is taken for an echo (E5)                                                          |
| Stop at the first `pageFailed` until the page is mounted again | a page that fails at a large zoom would stay white at a small one (E6)                            |
| `overflow-y: scroll`                                           | also stops the loop, but shows a scrollbar for a document of half a page                          |

## Risks

- **Safari on iOS** may stop a scroll by inertia when the position is written, which happens when a late size changes the layout
  above the reader. Not tried: it belongs to the iPhone trial of #1, before 0.1.
- **React** may show an older layout than the newest one, because it renders at its own pace. `keepPlace` assumes the newest. To
  look at in step 20.
- **A dead parsing worker** still leaves workers behind on close. That is #36, and nothing here changes it.

## Changes to the plan

- **D2**: `update(inputs)` in the place of `load(src)`; events; `pages` and `contentHeight`; `act` never runs before `watch` returns;
  `keepPlace` is needed only after a render that changed `pages` or `contentHeight`.
- **Rules of the public API**: a page out of range is announced back; a load that failed is tried again by setting `src` to `null`,
  letting the component render, and setting it back, with the `page` wanted; `password` changed while loading; `goTo` right after a
  change of `src`; `pageFailed` can be followed by a page that is drawn; the 30 seconds are counted once for opening the page and once
  for drawing it.
- **Step 6**: the files above, and what "open pages" means.
- **Step 7**: a contract test with visible scrollbars; an event for the `zoom` that Ctrl and the wheel write.
- **Step 20**: today it says that a parent that updates `page` late does not move the view. With E5 it can, and ends at the last value.

## Decided by the owner

On 2026-12-29, all as recommended:

1. **E1**: `update(inputs)` in the place of `load(src)`.
2. **E5**: a `page` that the app gives back late moves the view for a moment, until step 20 decides.
3. **A load that failed** is tried again only through `src = null`, in 0.1. A `reload()` can be added later without breaking anything.
4. **E9**: a page wider than the window starts from its left edge, and the others stay centred in the window.
