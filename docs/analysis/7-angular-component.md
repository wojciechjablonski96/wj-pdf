# Angular component: the engine in a template

Status: reviewed with egm on 2026-12-29 and corrected. Approved by the owner on 2026-12-29. Issue #7, step 7 of [the plan](../wj-pdf-plan.md). D1 to D14 are decisions of the plan, E1 to E9
those of [the engine](6-engine.md), C1 to C8 those of this document.

## Problem

`core/engine.ts` does everything a viewer does, and says what it asks of a component. `ng/viewer.ts` is still empty. This step
writes the component, and with it three things that do not exist yet:

1. the public API of the library, which is hard to change after 0.1;
2. the contract tests, the first to see Firefox and WebKit, and the same later for React and Vue;
3. the bench, which decides whether the component is fast enough.

The engine has no answer yet for Ctrl and the wheel, which writes `zoom` from the inside.

## Goals and non-goals

- The component has a template, inputs, outputs and one `watch`. A rule that React and Vue would need too goes in `core/`.
- The contract tests know only the DOM and a small object of the test page, not Angular.
- Not here: text layer, links, `rotation`, `'page-fit'` (steps 8 to 10); keyboard, focus, labels and texts (step 15); SSR (step 16);
  a zoom around the pointer (C4).

## The component

```ts
export class WjPdfViewer {
  readonly src = input<WjPdfSource | null>(null);
  readonly password = input<string | null>(null);
  readonly page = model(1);
  readonly zoom = model<WjPdfZoom>('page-width');

  readonly loaded = output<WjPdfLoaded>();
  readonly failed = output<WjPdfError>();
  readonly passwordRequired = output<WjPdfPasswordRequest>();
  readonly pageFailed = output<WjPdfPageFailed>();

  readonly status: Signal<WjPdfStatus>;
  readonly error: Signal<WjPdfError | null>;
  readonly pageCount: Signal<number>;
  readonly progress: Signal<number | null>;
  readonly effectiveZoom: Signal<number>;

  goTo(page: number, position?: number): void;
}
```

```html
<div #scroller class="wj-pdf-scroller">
  <div class="wj-pdf-content" [style.height.px]="engine.contentHeight()">
    @for (page of engine.pages(); track page.index) {
    <div
      class="wj-pdf-page"
      [engine]="engine"
      [style.height.px]="page.height"
      [style.top.px]="page.top"
      [style.width.px]="page.width"
      [wjPdfPage]="page.index"
    ></div>
    }
  </div>
</div>
```

## Decisions

### C1. When the engine is called

| The engine wants | Angular gives                                                                                                                |
| :--------------- | :--------------------------------------------------------------------------------------------------------------------------- |
| `watch`          | an `effect` on a `computed` of `read`, with the injector of the component, created in `untracked`; `act` runs in `untracked` |
| `update`         | one `effect` that reads the four inputs                                                                                      |
| `attach`         | `afterNextRender`, which does not run on the server; its clean-up goes to `DestroyRef`                                       |
| `keepPlace`      | `afterRenderEffect` that reads `contentHeight` and `pages`: it runs in the same task as the render                           |
| `paint`          | `ngOnInit` of the directive `[wjPdfPage]`, on the host of a page; its clean-up goes to `DestroyRef`                          |

The `computed` is there because `act` runs only when the value changes, and a plain effect runs again when a dependency does. The creation is
in `untracked` because `watch` may be called from anywhere (E6), and Angular refuses an effect created while another one is running.

The directive is not exported: it is a file of its own, `ng/page-host.ts`, used only by this template. `track page.index` keeps the
host of a page when the range moves, so its `index` never changes, and `paint` is called once.

A component that is destroyed before its first render never called `attach`: nothing was started, and nothing must be stopped.

### C2. The models are written by the engine's events

`pageChanged` sets `page`, `zoomChanged` (C4) sets `zoom`. The effect of C1 then gives the value back to the engine, which knows it
as its own (E5). So the component has no rule against loops.

Angular adds one thing: a model keeps its value also when the app does not bind it in two ways. `[page]="5"` that never changes
does not pull the reader back.

All the events come from an effect, during the change detection of the component, except `zoomChanged`, which comes from a DOM event. An app
that keeps `page` and `zoom` in plain fields and not in signals was tried in development mode: its template shows the new values, without
`ExpressionChangedAfterItHasBeenChecked`.

### C3. `provideWjPdf`

`provideWjPdf(config: WjPdfConfig): EnvironmentProviders` puts the configuration in an `InjectionToken`. Without it the component fails at
creation: there is no default for `assets`, and a wrong guess would be a 404 to understand. In production Angular says only `NG0201`, without
the name of the token. So the component injects it as optional, and throws an error of its own: `wj-pdf-viewer needs provideWjPdf()`.

`warn` of the engine is `console.warn` in development mode, and nothing in production (D7). A function in `ng/provide.ts` chooses it from a
flag, so that a unit test can give both.

The settings of the workers are global to the page (D7). So two calls of `provideWjPdf` with different `assets`, in two routes, use the
first one for the workers, with the warning of D7. Fonts and character maps follow each configuration.

### C4. Ctrl and the wheel are in the engine

`attach` adds a `wheel` listener on the scroller, not passive, because it must stop the zoom of the browser. The three components get
it without a line of theirs. `EngineEvents` gains `zoomChanged(zoom: number)`.

For an event with `ctrlKey`, while `status` is `ready`, and that can be cancelled:

- it calls `preventDefault`, also when the zoom is already at its limit: otherwise the reader who goes on would zoom the whole app;
- the new zoom is `effectiveZoom × exp(−d / 100)`. For pixels, `d` is `deltaY` kept between −10 and 10. For lines and pages it is −10, 0 or
  10, by the sign. So a step of a mouse wheel, about 100 pixels, changes the zoom by 10 %, and the many small values of a pinch count
  as they are;
- it goes through `clampScale`. Only if it differs from `effectiveZoom`, the engine uses it at once and sends `zoomChanged`: a limit or a
  `deltaY` of 0 does not turn `'page-width'` into a number.

Any other event is left to the browser.

**What stays still is the top edge of the window**, as for each other zoom (D4), and not the point under the pointer. Keeping that
point needs an anchor inside the window and a horizontal position, and D4 has neither. It can be added later without
changing the API.

**`zoom` becomes a request only when the app changes it.** Today `update` applies `zoom` each time. In an app that does not give the new zoom
back, the next change of `page` would cancel the zoom of the reader. The engine compares with the last `zoom` received, by `Object.is`,
and after `attach` applies it in any case:

| Case                                                           | Result                                                                             |
| :------------------------------------------------------------- | :--------------------------------------------------------------------------------- |
| the app gives the new zoom back, at once                       | nothing changes                                                                    |
| the app never updates `zoom`, and then changes `page` or `src` | the zoom of the reader stays                                                       |
| `zoom` changes together with `src` or `page`                   | both are applied, `zoom` first (E1)                                                |
| the component is attached again                                | the last `zoom` received                                                           |
| `zoom` is 50                                                   | 10 is used; the model keeps 50, and `effectiveZoom` tells 10                       |
| the app gives back 1.1 after 1.2 was announced                 | **goes to 1.1, then to 1.2**, as a late `page` does (E5); step 20 decides for both |
| the app sets the value it had already given                    | nothing: see below                                                                 |

The last row has two consequences for an app with a one-way `[zoom]`. A "fit width" button that sets `'page-width'` again does nothing after
the reader has zoomed. And an app that answers 3.3 with its own limit of 3, when 3 is what it had given, stays at 3.3. With `[(zoom)]`
the button works, because the app has seen the number in between. So the README says to bind `zoom` both ways when the app
has zoom controls. Limits other than 0.1 and 10 are not in 0.1.

**The listener has a cost.** Because it can stop the browser, the browser asks the main thread before each scroll by wheel, also without
Ctrl. When the render worker draws, the main thread is free, and the frames are as before; without it they are slower (Measures). There
is no way around it: a pinch gives no sign before its first event, and at that event the browser has already decided.

### C5. Size and styles

The app decides the size. The host of the component is `display: block` and `position: relative`, and the scroller fills it with
`position: absolute; inset: 0`. So it works with `height`, `flex: 1` or a grid area, while `height: 100%` on the scroller would need a
height on each parent. The content cannot stretch the host: a viewer without a height is 0 pixels high, and the README says it first.

The rules for the host use the class `wj-pdf-viewer`, not the name of the element, which React and Vue do not have. They are inside
`:where()`, without specificity: `position: absolute` written by the app wins. `display: block` is not for a viewer with `hidden`, which it would show.

A page has a white background, also in `:where()`: before its drawing it looks like paper and not like a hole.

`viewer.css` stays in `core/` and is the `styleUrl` of the component, with `ViewEncapsulation.None`: ng-packagr puts it in the bundle.
Angular adds it as a `<style>`, which is why the CSP needs `style-src 'unsafe-inline'`. The nonce of Angular was not tried.

### C6. Public names

Every public type starts with `WjPdf`. So `PasswordRequest` of `core/loader.ts` becomes `WjPdfPasswordRequest`, now that no app uses it.
Two new names: `WjPdfZoom` (`number | 'page-width'`, which step 10 extends) and `WjPdfStatus`. The values of `loaded` and `pageFailed`
get `WjPdfLoaded` and `WjPdfPageFailed`, because an app writes them as the type of its own methods.

`public-api.ts` exports `WjPdfViewer`, `provideWjPdf`, `WjPdfError` as values, and as types `WjPdfConfig`, `WjPdfSource`, `WjPdfRequest`,
`WjPdfZoom`, `WjPdfStatus`, `WjPdfErrorKind`, `WjPdfPasswordRequest`, `WjPdfLoaded`, `WjPdfPageFailed`. The engine is `protected` in the
component, so that the template sees it and the types do not name it: it is marked `@internal`. The shared types live in
`core/`: the engine uses them, and React and Vue will need them. Of `WjPdfError` only `instanceof` and its fields are supported, not `new`; its comment
says so.

### C7. The contract between the tests and a host

A host is an app that has no viewer until a test asks for one. `e2e/contract/host-api.ts` has its type:

```ts
interface HostApi {
  /** Creates the viewer with these inputs. */
  open(inputs: {
    src?: string | null;
    password?: string | null;
    page?: number;
    zoom?: number | 'page-width';
  }): void;
  /** Changes the inputs, as an app does. Those not named stay as they are. */
  set(inputs: Parameters<HostApi['open']>[0]): void;
  /** The models as the app sees them, the readable signals, and the outputs received until now. */
  get(): HostState;
  goTo(page: number, position?: number): void;
  /** Answers to the last `passwordRequired`. */
  submit(password: string): void;
  close(): void;
}

/** Only plain data: it goes from the page to the test. */
interface HostState {
  readonly page: number;
  readonly zoom: number | 'page-width';
  readonly status: string;
  readonly error: { readonly kind: string; readonly httpStatus?: number } | null;
  readonly pageCount: number;
  readonly progress: number | null;
  readonly effectiveZoom: number;
  /** For `failed` the value is as in `error`, for `passwordRequired` its `reason`, for `pageFailed` its `page`. */
  readonly outputs: readonly { readonly name: string; readonly value: unknown }[];
}
```

The host binds `page` and `zoom` both ways.

The plan has `set`, `get` and `close`. `open` is new because an initial page of 41 is another case than a page that changes later, and
`goTo` and `submit` cannot be reached otherwise. The render worker is in the address, `?renderWorker=false`, because
`provideWjPdf` is read once.

`e2e/serve.mjs` gains two things: `encrypted.pdf`, which is in `e2e/fixtures/` and not in `generated/`, and `?hold=<id>`, which sends half of a
file, and the rest after `/release?id=<id>`. So the test of `progress` sees a number between 0 and 1 without depending on time. The tests run
together on one server, so each one has its own `id`. A release that comes first is remembered, and a file never released ends when the page
closes.

The test with visible scrollbars is in its own file, because Playwright takes the options of the browser for a whole file.
`--hide-scrollbars` is an option of Chromium only: in the other two the test checks what they show. It opens `small.pdf` in a window of 600×2220,
where the three pages need the scrollbar only when there is none (Measures).

### C8. The bench

- **Ours** is the host of the contract tests, already built from the packed library.
- **ng2-pdf-viewer** 11.1.0 is a page of a few lines, the Angular project `bench-ng2` in `e2e/bench/`. The package becomes a dev dependency of the
  workspace. It is not a dependency of the library.
- **Same work**: same files of pdf.js, whose two workers the page of ng2 sets by `window.pdfWorkerSrc` and `GlobalWorkerOptions.rendererSrc`, pages of the same width, and no text layer in ng2 (`[render-text]="false"`),
  because ours has none until step 8, which turns both on.
- **`npm run bench`** builds both, does one run to warm up, then the runs of each case in alternated order, and prints the medians and
  the ratios: 15 runs for the first ink, which changes by up to a third from run to run, and five for the scroll. First ink is the first dark pixel of the first canvas; frame p95 is over 150 steps of 60 px, one for each frame, made by a script. It
  prints also the longest frame, and the same p95 with 100 real wheel events, which see the cost of C4.
- It does not run on CI, whose machine is shared: the numbers would not be comparable.

## Measures

Taken on 2026-12-29 with a throwaway component, written as above and built from the packed library, in headless Chromium on the
developer's machine, under the CSP. Firefox and WebKit were not tried: CI will be the first.

- **It works**, with and without the render worker: initial page 41, 400, `goTo(500)`, 9999 announced as 500, zoom 0.5, 3 and 1 that stay on
  page 41, password, 404. There were 2 to 4 pages in the DOM, and no worker after closing.
- **Ctrl and the wheel**: three steps from 1 give 1.35. The page stays the same, and the zoom of the browser does not change.
- **`keepPlace`**: with a new zoom in each of 40 frames, at the moment of painting the page was always at the top edge.
- **Resize**: with a new width in each of 60 frames, 59 were painted with the page as wide as in the frame before, and always at the right
  height. A `ResizeObserver` runs after the animation frames, and Angular renders in the next task.
- **Visible scrollbars**: with `'page-width'` one value of `effectiveZoom` in 60 frames.
- **Scrollbar without `scrollbar-gutter`**: `small.pdf` at 600 px loops, one change for each of 30 frames, in windows from 2200 to 2250 px high.
  With the rule it never does.
- **Ctrl pressed during a scroll**: the events could still be cancelled, and the console had no message.
- **Quick opening and closing**, four times in one task: no error, and only the workers of the last one.
- **Bench**, heavy file, medians of five runs:

  | Render worker | First ink, ours and ng2 | Ratio (limit 1.3) | Frame p95, ours and ng2 | Ratio (limit 1.1) |
  | :------------ | :---------------------- | :---------------- | :---------------------- | :---------------- |
  | on            | 667 and 638 ms          | 1.05              | 16.8 and 16.8 ms        | 1.00              |
  | off           | 624 and 636 ms          | 0.98              | 66.8 and 83.3 ms        | 0.80              |

  16.8 ms is one frame at 60 Hz: with the render worker both keep up, which does not mean that they are equal.

- **Real wheel**, 100 events of 90 px on the same file, medians of five runs:

  | Render worker | Frame p95, ours and ng2 | Ratio | Answer to an event, ours and ng2 |
  | :------------ | :---------------------- | :---- | :------------------------------- |
  | on            | 16.8 and 16.8 ms        | 1.00  | 47 and 33 ms                     |
  | off           | 83.3 and 66.7 ms        | 1.25  | 54 and 36 ms                     |

  Without our listener the frame p95 with the render worker off went from 99.9 to 66.7 ms, in another session. So most of the
  difference comes from the listener, and this case is over the limit of 1.1, which the plan measures on a scroll made by a script.

- **Not measured**: a real pinch and a high-resolution wheel.

## Files

| File                                                                    | Content                                                                                                                   |
| :---------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------ |
| `core/engine.ts`, `core/wheel-zoom.ts`                                  | `zoomChanged`, `zoom` as a request; the new zoom of a wheel event, without DOM                                            |
| `core/loader.ts`, `core/viewer.css`, `testing/engine-host.ts`           | the name of C6, also in the specs; the rules of C5; the new event                                                         |
| `ng/viewer.ts`, `ng/viewer.html`                                        | the component                                                                                                             |
| `ng/page-host.ts`, `ng/provide.ts`, `ng/watch.ts`                       | the directive; the provider, its token and the choice of `warn`; the `Watch` of the engine                                |
| `public-api.ts`, `etc/wj-pdf.api.md`                                    | C6                                                                                                                        |
| `e2e/hosts/angular/**`, `angular.json`                                  | the host of C7, with the files of pdf.js in its `assets`                                                                  |
| `e2e/contract/host-api.ts`                                              | the type of C7                                                                                                            |
| `e2e/contract/viewer.spec.ts`, `scrollbars.spec.ts`                     | the tests, with `viewer-page.ts` for what they share; `smoke.spec.ts` expects an empty component, and goes into the first |
| `e2e/serve.mjs`                                                         | C7                                                                                                                        |
| `e2e/bench/**`, `package.json`, `package-lock.json`, `eslint.config.js` | C8, with its own `tsconfig.json` and the selectors of a host                                                              |
| `README.md`, `projects/wj-pdf/README.md`, the plan                      | no longer "nothing works yet": `provideWjPdf`, `assets`, the height; the plan below                                       |

## Tests

| Where                              | Cases                                                                                                                                                                                                     |
| :--------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/wheel-zoom.spec.ts`          | a step of the wheel, a pinch, lines, pages, 0, both limits, 8 events of 15 px                                                                                                                             |
| `core/engine.spec.ts`              | each row of the table of C4; the wheel without Ctrl, without a document, at the limit, and an event that cannot be cancelled (`defaultPrevented`); two steps before a render; no event after the clean-up |
| `ng/*.spec.ts`                     | no provider; each input reaches the engine and each output the app; destroyed before the first render; an app with `[(page)]` and `[(zoom)]` on plain fields; `warn` for both flags                       |
| Contract, render worker on and off | the list of step 7, on `mixed.pdf`, `small.pdf` and `encrypted.pdf`; `submit` wrong and then right; a second `open` after `close`; no error in the console                                                |
| Contract, scrollbars               | `'page-width'` settles; the rule is removed once, to see the test fail                                                                                                                                    |

Workers are counted with `page.workers()` of Playwright. If Firefox or WebKit does not tell them, the test counts the calls of `Worker` and
`terminate` in the page instead.

## Slices

Each one ends with green tests. The first is a pull request of its own, `Part of #7`; the others are a second one, `Closes #7`:

1. The engine: the wheel, `zoom` as a request, the names of C6.
2. The component, the provider, the styles, the public API, with the unit tests.
3. The host, the server and the contract tests.
4. The bench, with its output for the pull request.
5. The READMEs and the plan.

## Alternatives considered

| Alternative                                                 | Why not                                                                        |
| :---------------------------------------------------------- | :----------------------------------------------------------------------------- |
| The wheel in the component                                  | a rule written three times (C4)                                                |
| Only an output that asks for a zoom, and the app sets it    | the view would wait for the app, and an app that ignores it would have no zoom |
| `ApplicationRef.tick()` in the `ResizeObserver`             | removes the late frame, but renders the whole app from inside a library        |
| A default for `assets`                                      | C3                                                                             |
| A minimum height for the host                               | an invented number, which hides the mistake and breaks a small viewer          |
| The viewer always present in the host, with `src` at `null` | no test would see the first inputs of a component (C7)                         |
| The bench on CI, with limits                                | C8                                                                             |

## Risks

- **Pinch in Safari on the Mac.** The sources disagree: older ones say that Safari sends only its own `gesture` events, a report of 2024
  that Safari 18 sends `wheel` with `ctrlKey` like the others. The WebKit of Playwright on Linux cannot tell. If it does not, the
  pinch zooms the whole page, as it does today on any site. To try by hand before 0.1, with the iPhone of #1.
- **A touchpad scrolled with two fingers while Ctrl is held**, or a wheel with a high resolution, sends many events of more than 10 px, and each
  counts as a step of 10 %: the zoom can run away. Not measured, because no such device was tried. The step is one constant in one function.
- **Firefox and WebKit** may show defects of the engine, whose tests run in Chromium only. They are corrected here if small; otherwise each
  one gets an issue, and the owner decides whether this step waits.
- **A wheel that still turns by inertia** when the reader presses Ctrl zooms by surprise. Not handled.
- **The bench is near its limit of 1.3 on another day**: the prototype of the plan measured 1.16. The limits are ratios, taken in one
  session, for this reason.

## Changes to the plan

- **D2**: the event `zoomChanged`, and the wheel in the engine.
- **Rules of the public API**: the rows of C4 on `zoom`; `zoom` is a request only when it changes; Ctrl and the wheel keep the top edge of the window; the app gives the
  height.
- **Public API**: the names of C6.
- **Step 7**: the files above; the `window.host` of C7; the bench without the text layer, and with a real wheel.
- **Step 8**: the bench is run again, with the text layer in both.

## Decided by the owner

The five points were approved as recommended.

1. **C4, cost**: with the render worker off, a scroll by wheel on the heavy file is 1.25 times slower than in ng2-pdf-viewer, because of Ctrl and
   the wheel. With the render worker, the default, the frames are equal. Recommended: accept it, and keep the limit of 1.1 on the scroll made
   by a script, as in the plan.
2. **C4, pointer**: Ctrl and the wheel keep the top edge of the window, not the point under the pointer. Recommended for 0.1.
3. **C6**: the prefix `WjPdf` on every public type, with `PasswordRequest` renamed. Recommended.
4. **Resize**: while the window is being resized, the pages are painted one frame late. Recommended: accept it.
5. **C8**: `ng2-pdf-viewer` as a dev dependency, the bench only by hand, and without the text layer until step 8. Recommended.
