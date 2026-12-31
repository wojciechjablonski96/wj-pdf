# Layouts of the pages, and the presentation

Status: reviewed on 2026-12-31 by `egm:egm-synthesizer`, and corrected. Issue #112, part of [the analysis of 0.4](51-print-forms-layouts.md), whose rules R1, R3, R13, R14 and R21 are approved. This document says how they are built, and names what it changes in them: the words of R13 for the horizontal scroll (L2), `page-fit` in the wrapped scroll (L5), and the selection when a page is turned (L8, a change of D10).
D numbers are decisions of [the plan](../wj-pdf-plan.md), S numbers those of [the small things](111-small-things.md), L1 to L15 those of this document. The **reader** is who reads the document, the **app** is who uses the library. The **edge** is where the window begins: its top, or its left side in the horizontal scroll.

## Goals and non-goals

- The reader sees the pages in a column, in a row, wrapped, or one at a time, and two side by side as in a book.
- The reader shows the document to others on the whole screen, one page or two at a time.
- The app does the same without our toolbar, with public members only, and can save the layout.
- No layout moves the reader: the page and the part of it stay (D4).
- An app that changes nothing sees what it sees today, as fast as today (the limit is in the risks).
- Not here:
  - books that are read from right to left: a later option, which would only turn the rows around;
  - the layout that the file asks for (R3);
  - two pages side by side in the horizontal and the wrapped scroll (L3);
  - keys of ours in the horizontal scroll, where the arrows, the scroll bar and a finger work as the browser wants;
  - animations between two pages, a timer that turns them, a laser pointer, notes for the speaker;
  - the zoom with two fingers on a touch screen, which is as today.

## What was measured

Node 24 on the development machine, a layout by rows against the one of today. Median and 95th percentile of 200 runs, in milliseconds.

| Pages | Today | Column | Two by two | Wrapped | Row |
| ----: | :---- | :----- | :--------- | :------ | :-- |
| 500 | 0.004, 0.029 | 0.011, 0.042 | 0.005, 0.025 | 0.008, 0.020 | 0.007, 0.033 |
| 5,000 | 0.041, 0.047 | 0.075, 0.141 | 0.050, 0.204 | 0.056, 0.150 | 0.068, 0.082 |
| 50,000 | 0.215, 0.367 | 0.907, 1.382 | 0.583, 1.490 | 0.367, 0.644 | 0.808, 1.719 |

A layout by bands takes up to four times the one of today, and still less than 0.3 ms with 5,000 pages, where a frame is 16.7 ms. It is computed at a change of zoom, of size or of turn, and also at a change of page with the zoom `page-fit` or the scroll `page`: never at each scroll.

Measured with the second pull request, in Chromium: a document of 2,000 pages of 298 by 420 points in the wrapped scroll, in a window of 1,280 by 900 pixels, with a scroll of 60 pixels at each frame.

| Layout            | Pages in the DOM | A frame, 95th percentile |
| :---------------- | ---------------: | -----------------------: |
| Vertical, 100 %   |                3 |                  17.9 ms |
| Wrapped, 25 %     |               70 |                  17.7 ms |
| Wrapped, 10 %     |              286 |     24 ms, at most 40 ms |

At 10 % all the pages are drawn after about three seconds.

The whole screen, in Chromium and in Edge with its window:

- An element inside the one on the whole screen can go over it. `exitFullscreen()` goes back by one, and `Escape` leaves all of them.
- Asking for the element that is already there succeeds, also without a gesture of the reader.
- `exitFullscreen()` while an element is on its way is refused, and the element enters afterwards. So a presentation that was stopped on its way leaves after it has entered.
- `exitFullscreen()` and then `requestFullscreen()` at once: the element is there at the end.
- An element taken out of the page on its way does not enter, and the promise is rejected.
- The promise can come just before `fullscreenchange`, with `fullscreenElement` already right.
- The border of the element stays, and the focus stays on the button that was pressed: the viewer changes both.

Not measured: the wheel of a real touchpad and a real finger (L9), and the presentation on Android.

## The API

```html
<wj-pdf-viewer [src]="src" [(scroll)]="scroll" [(spread)]="spread" />
```

| Member | What it is |
| :----- | :--------- |
| `[(scroll)]`: `WjPdfScroll` | `'vertical'` (the default), `'horizontal'`, `'wrapped'`, `'page'` |
| `[(spread)]`: `WjPdfSpread` | `'none'` (the default), `'odd'`, `'even'`: which page can be on the left |
| `defaults.scroll`, `defaults.spread` | With what a viewer begins, as `defaults.zoom` |
| `goToNext()`, `goToPrevious()`: `boolean` | Go to the first page of the next band, or of the one before. `false` when there is none |
| `hasNext`, `hasPrevious`: `Signal<boolean>` | Whether there is one |
| `present(): Promise<boolean>` | Starts the presentation. `false` when the browser does not allow it, or there is no document |
| `stopPresenting(): void` | Ends it |
| `presenting: Signal<boolean>` | Whether it is on |
| `canPresent: Signal<boolean>` | Whether the browser has the whole screen for the viewer: an iPhone does not |
| `commands.layout`, `commands.present` | On by default, in the menu of the toolbar (R1) |

A value that does not exist, from an app without types, counts as `'vertical'` or `'none'`.

The two methods are new against R21: with two pages side by side, `page + 1` can be the page that is already there, and an app cannot know it. The arrows of our toolbar use them too. With one page for each band they do what the arrows do today.

## Design of the rows

**L1. A layout is bands along one axis.** A **band** is what R13 calls a row: one page, or some side by side. The bands follow each other along the axis of the scroll, which is the height in all the layouts but the horizontal one. `layout.ts` gives an object with two typed arrays, where each band begins (what `offsets` is today) and the first page of each band, and the sizes of the pages at that zoom. The band of a position and the band of a page are found by binary search.

**L2. The horizontal scroll has one band for each page, along the width.** R13 says one row as wide as the document. It is the same for the reader, but so the code that keeps the place has one rule for all the layouts, on another axis, and not a case of its own. This changes the words of R13, not what is seen.

**L3. The spreads are for the scrolls `vertical` and `page`.** In the wrapped scroll the width decides how many pages are in a band, and in the horizontal one the next page is already at the side. There `spread` keeps its value and does nothing; the documentation says so, and our toolbar disables that choice.

| Spread | Bands |
| :----- | :---- |
| `none` | 1, 2, 3, 4 |
| `odd` | 1 and 2, 3 and 4 |
| `even` | 1, then 2 and 3, then 4 and 5, as in a book with a cover |

**L4. The place of a page in its band.**

- The two pages of a spread touch, so a picture on both is whole. Pages of the wrapped scroll have the usual space between them.
- A band is in the middle of the window, and begins at its left edge when it is wider, as a page today. The vertical layout of single pages keeps its CSS. In the other layouts the engine gives each page its distance from the left of the band, and the width of the band: `left: calc(max(0px, 50% - band / 2) + distance)`. A change of the width of the window needs no new layout, except in the wrapped scroll.
- The pages of a band have their top edges on one line.
- In the scroll `page`, a band that is lower than the window is in the middle of its height, by CSS: the scroller is a flex box, and the content has automatic margins above and below. The top of a page stays a number.
- In an app that is written from right to left, page 1 stays on the left: the direction of the interface says nothing of the document. The layouts with a distance set `direction: ltr` on the scroller, and the style sheet gives the pages theirs back with `:dir(rtl)`, which reads the `dir` of the app and not the style: for their messages and the notes.

**L5. What the zooms mean.** `page-width` is that of page 1, or of twice its width where a spread counts (L3). `auto` is the same, at most 125 %. `page-fit` is the largest at which the band of the current page is whole. In the wrapped scroll the band depends on the zoom, and with pages of different sizes a zoom of the current page would move all the bands during a scroll: there `page-fit` follows page 1. With `page-width` the wrapped scroll looks like the vertical one, since one page fills the width: the documentation says so.

**L6. `page` is the one that the app or the reader went to, while its band is the first in view** (R13). The anchor of D4 stays a page and a part of it. When a scroll ends in another band, the page is the first of that band. When it ends in the same band, the page stays. The end of the document wins over both: there it is the last page, as now and as R13 says.

A page can be shorter than its neighbour, and the edge can be below its end. The part is then more than 1, up to the end of the band. What `viewer.place` says is limited to 1, so in that one case `goTo(place)` comes back to the end of the page, and not to the same line. The part counts only as far as the end of the band: when the spread is taken away, the edge is at the end of the page, and not in the next one.

**L7. The place has names that do not depend on the axis.** The anchor is `{ index, down, across, above, beside }`: the part of the height, the part of the width, and what is out of the window of the space above the page and of that on its left. A change of layout converts nothing, and an old mark (S2) is good in every layout.

- `across` counts only in the horizontal scroll. Elsewhere no scroll writes it, and a move to a page, or a scroll that brings another page to the edge, sets it to 0.
- A scroll writes only the part of the axis that has moved. So a page that is lower than the window keeps its `down` in the horizontal scroll, although nothing there can go down.
- `scrolled({ top, left })` and `restore({ top, left })` take and give both; in the vertical scrolls `left` is given back as it came.
- **Two marks are the same place** (`isAt`) when they have the same band and the same line, on each axis. The band counts because in the scroll `page` every band begins at the same line: without it, `back()` would lose the jumps from the top of a page to the top of another.

**What goes to a place in the page** (a hit, a note, an entry of the outline, a link) says the page and the part first, and then how far from the edge it wants it. Today a hit gives a line in pixels, and the page is read back from it: with a spread, a hit on the right page would say the left one, and in the scroll `page` a line cannot name another band. `page` is the page of the hit when its band is the first in the window; otherwise it is the page at the top, as today.

**Sideways, in a band wider than the window.** Every move to a page beside another brings its left edge into view when it is not seen; a hit or a note, its own part, whatever the width of its page. The edge counts as seen in the left half of the window, or when the whole page is in the window: farther to the right, the reader sees above all the page before. A page that is alone in its band moves nothing while it is in the middle of the window, as today: who reads one page after the other at a large zoom keeps their column. After the page on the right of a pair, a cover alone would be out of the window: then its left edge is brought into view. A change of the scroll or of the spread is a move too, because another page can come on the left of the current one. A change of the zoom is not: it keeps the horizontal scroll, as today. A new band in the scroll `page` begins at its left edge, or at that of the page that was asked for. In the horizontal scroll this is the work of the place, and `SideScroll` is off.

**L8. The scroll `page` has only one band in the height of the content.** The layout knows the current page, as the zoom `page-fit` does today. A scroll inside a band never leaves it, and its end is the end of the document only in the last band.

- The bands before and after are in the DOM too, so that a turn does not begin with an empty page: `visibility: hidden`, out of what can be scrolled, away from the focus and from screen readers. The queue draws the pages that are seen before the others (a change for all the spreads: with page 3 current in 2 and 3, page 2 comes before page 4).
- A selection with an end in a page ends when the page is turned: the other layouts keep the selected pages in the DOM, but here they would have no place. This changes D10 for this scroll only. "Select all" stays, and copies the whole document as now. A browser that does not let us write in the clipboard gets the text of the pages in the DOM, as today, which here are fewer.

**L9. How the reader turns the pages in the scroll `page`.** The browser goes no further than the end of the band, and a reader without our toolbar would be stuck on page 1.

| What | What it does |
| :--- | :----------- |
| `Page Down`, space bar | Down, and at the end the next band |
| `Page Up`, `Shift` and space bar | Up, and at the start the end of the band before |
| Left and right arrows | The band before and after, when the band is not wider than the window |
| Up and down arrows | As the browser does |
| `Home`, `End` | The first and the last page |
| The wheel | As the browser does; a gesture that begins at the end of the band turns once |
| One finger to the side | The band before and after, when the band is not wider than the window |

- **Keys:** when the focus is on the viewer, on a page, or on a link, which keeps only `Enter`. Not in a field or on a note, and not with `Ctrl`, `Alt` or `Meta`. An event with `defaultPrevented` is left alone; an app that wants to be first listens with `capture`, and the documentation says so.
- **Wheel:** a gesture that has scrolled never turns. A gesture ends after a time without events, about 150 ms, or with a change of direction, or when the steps grow again. The number and the last rule have to be tried with a mouse that has notches and with a touchpad, which was not done yet: a touchpad goes on by itself, and must not turn ten pages; two quick notches of a mouse at the end must turn. Only the height counts, and only events that can be cancelled. At the first and at the last band the event goes to the app, which may scroll its own page. `Ctrl` and the wheel stay the zoom.
- **Finger:** `touch-action: pan-y pinch-zoom` on the scroller while the band is not wider than the window. A swipe is one finger, at least 48 px to the side and twice as much as up or down. Not with a tool for notes in hand, on a note or in a field, nor while the browser has zoomed its own page. When the band is wider, the finger moves it, and the arrows of the toolbar or of the app turn.
- **Screen readers:** a `role="status"` of the viewer says the page, or the two pages, at each change of band, whoever made it. No scroll says it here.

**L10. The pages in the DOM** are those of the bands in the window, and one band on each side.

**L11. The horizontal scroll** has the page and both its parts (L7). The wheel of a mouse moves it to the side only when the content is not higher than the window; otherwise it goes up and down, and `Shift` with the wheel goes to the side, as everywhere. The content is as high as the highest page. A page that is lower than the window stays in the middle of it at any height, or a small page beside a large one would be out of sight: `position: sticky` does it. `page-fit` uses the height without the horizontal bar, which is always there, as the vertical one is: with only the space for a bar, Chromium stops before the end of the row by as much. `Tab` leaves out the links on the left of the window, as it does now for those above it. A hit and a note come into the window from both sides, and move nothing when they are there already. A link to a part of the width is not obeyed, as now (D15): only its height is.

## Design of the presentation

**L12. It has a state of its own.** While it is on, the engine uses the scroll `page` and the zoom `page-fit`, on black (`--wj-pdf-presentation-background`), without the spaces around the pages, without room for a scroll bar, and without the border, the shadow and the round corners. The models `scroll`, `zoom` and `spread` do not change, so an app that saves them saves what the reader chose. `spread` counts: with it, two pages are on the screen.

- `page`, `viewer.place` and `effectiveZoom` say what is on the screen. An app that saves the place on its own does not save it while `presenting` is `true`; the documentation says so.
- Every rule that asks which zoom or scroll there is reads the one in use, and not the model: a hit on a page that is seen whole does not centre it.
- `Ctrl` and the wheel do nothing, and do not zoom the app. A `scroll` or a `zoom` that the app sets meanwhile is seen at the end, and does not move the reader.

**L13. The viewer itself goes on the whole screen**, not the element of the toolbar's own button. `FullScreen` gets `enter(): Promise<boolean>` and `leave()`; it knows shadow roots already. The engine gets the element of the viewer when it is attached.

| Case | What happens |
| :--- | :----------- |
| `present()` while it is on its way, or on | The same promise; `true` |
| `present()` without a document, before the viewer is in the page, or on a server | `false` |
| The browser refuses: no gesture of the reader, an iPhone, a frame without the permission | `false`, and nothing has changed |
| `stopPresenting()`, or the end of the viewer, while it is on its way | `false`. If the browser enters later, it leaves at once |
| `Escape`, `stopPresenting()`, or another element that goes on top | It ends, and does not start again by itself when that element leaves |
| The viewer is on the whole screen already, because of the app | It starts at once. At the end the whole screen stays: it is the app's |
| Another element of the app was on the whole screen | `stopPresenting()` goes back to it. `Escape` leaves everything: the browser decides |
| Another document | It goes on while that one loads, and the place from before is forgotten. Without a document, with an error or a password to ask, it ends: the message of the app would be behind it |

- Nothing is awaited before the browser is asked, or the gesture of the reader would be lost. The place from before is taken at that moment.
- At the end that place comes back (R14). An app that wants to stay on the last page follows `page` while `presenting` is `true`, and calls `goTo` when it is `false`.
- The call from another window is refused, but once it is on, `goTo()` and `goToNext()` from another window move it.
- The turns are not places for `back()`; a link is.
- **The focus** goes to the scroller at the start, wherever it was: the button that was pressed is behind the black. At the end it goes back, if that element is still there; from our menu, to the button of the menu.

**L14. What moves it.** The keys, the wheel and the finger of L9; the up and down arrows turn too, because the whole band is always seen. A click of the main button goes on by one band. These keep their click: a link, a note with its frame and its bar, a field, a tool for notes in hand, the end of a drag that selected text, and an event with `defaultPrevented`. On the last band a click does nothing: a black end or the way out would surprise. The hand tool is off, since there is nothing to move, and takes no click.

Who uses a screen reader, whose keys never reach the page, has three buttons at the start of the viewer: previous, next, end. `Tab` never goes to the app behind the black: Chromium leaves it out by itself (measured), and the viewer sees to it in the others. They are seen only when they have the focus, and only here: in the scroll `page` the toolbar or the app has them.

**L15. In the toolbar.** Two lists in the menu, "Scroll" and "Pages side by side", with the names of the values, and the entry "Present", only where the browser can. Lists, and not seven buttons: the menu has already ten entries. New texts, in English and Italian, also for "pages 2 and 3 of 10".

## R21

| | Layouts | Presentation |
| :- | :------ | :----------- |
| Taken away | `commands.layout` | `commands.present` |
| Done | `[(scroll)]`, `[(spread)]`, `goToNext()`, `goToPrevious()` | `present()`, `stopPresenting()`, `goTo()` |
| Read | The same, `hasNext`, `hasPrevious` | `presenting`, `canPresent` |
| Kept | The two models | Nothing to keep |
| Replaced | Lists of the app on the models | A button of the app |
| Set once | `defaults.scroll`, `defaults.spread` | `commands` of `provideWjPdf` |

## Alternatives

- **CSS lays out the pages** (flex, or a grid). It needs all the pages in the DOM, or their sizes in it: 5,000 elements against ten. The place could not be known before the render.
- **A viewer of its own for the presentation**, over the first one. The document would be shared, but selection, notes and search would be there twice, and the memory of the drawings too.
- **`scroll-snap` for the scroll `page`**, with all the bands in the content. Browsers do not agree on when it ends, and the reader could stop between two pages at a large zoom.
- **A click in the left half goes back.** Many readers click where they look: they would go back without wanting it. `Shift` and click is taken: it extends the selection.
- **Keys of ours in the horizontal scroll.** At `page-width` a page is higher than most windows, and `Page Down` would have to go down first and then to the side: the browser and `goToNext()` are enough.

## Risks

- **The centre of the engine changes.** So the first pull request has the bands with the vertical layout only. The contract tests and those of the engine pass without a change; in `layout.spec.ts`, `place.spec.ts` and `places.spec.ts` only the set-up changes, with the same numbers expected. The bench runs on it and on `main`, one after the other, and the 95th percentile of a frame stays within 1.1 times. R13 wants the bench on each change, so the later ones run it too, with the vertical scroll.
- **Many pages in the DOM.** In the wrapped scroll at a zoom of 10 %, a window of 1,280 by 800 pixels has about 170 pages, a very large screen more than 1,000. The trial on 2,000 small pages (see what was measured) asks for no remedy: every page keeps its text, which screen readers and the search need.
- **The time of a turn**, in `page` and in the presentation, is measured with the heavy document: the next band must be drawn before the reader asks for it, when they stay a second on a page. In `page`, after 2.5 seconds on each page, a turn took 2 to 8 ms and the page was already drawn (Chromium, 1280×720, `page-fit`).
- **Safari** goes past the ends of a scroll and comes back: as today, a position past the end is the end, on both axes. The contract tests run in the three browsers.
- **The whole screen in the tests.** If a browser of Playwright refuses it, its test checks that `present()` says `false` and nothing changes, and the rest is tested with a false whole screen in the unit tests.

## Files

- `core/layout.ts`: the bands. `core/place.ts`, `core/places.ts`, `core/side-scroll.ts`: L6, L7. `core/render-queue.ts`: the pages that are seen come first.
- New `core/turn-pages.ts` (keys, wheel, finger) and `core/presentation.ts` (L12, L13). `core/full-screen.ts`: `enter` and `leave`.
- `core/engine.ts` puts them together; `core/viewer.css`, `ng/viewer`, `ng/toolbar`, `core/toolbar.ts`, `core/config.ts`, `core/commands.ts`, the texts.

## Pull requests

1. **Bands in the engine**, vertical only (L1 and L6). `refactor:`, no change of the API.
2. **The spreads and the wrapped scroll** (L3 to L7, L10, the lists of L15, `goToNext()` and `goToPrevious()`), with the documentation, an example, and contract tests from outside for each row of R21.
3. **One page at a time** (L8, L9), its value in the list of L15 and in the documentation.
4. **The presentation** (L12 to L14, its entry of L15), its page in the documentation, contract tests.
5. **The horizontal scroll** (L2, L11): the only one with a second axis, and nothing else needs it.

## Tests that decide

- For each layout: go to page 40 and a half of it, change the zoom, the width of the window, the turn, and then each other layout: `viewer.place` is the same, within the rounding of the browser. The exception is the page shorter than its neighbour (L6).
- In `page`: to the bottom of a tall page in the middle of the document, alone and in a spread, and `page` stays. A link from the top of a page to the top of another, then `back()`.
- `[(page)]="3"` stays 3 with `spread="even"`, where 2 and 3 are together, and after a small scroll in that band; at 200 %, page 3 is what is seen.
- A hit, a note and an entry of the outline are in the window in each layout, also on the right page of a spread larger than the window. A link, for the height.
- Each row of the table of L9, with the events of the browser; a field and a note keep their keys, a link its `Enter`.
- The presentation from the menu with `Enter`, then the space bar: it turns. Each row of the table of L13. The models have not changed, not even after `Ctrl` and the wheel. The place is the one from before. A click on a link follows the link.
- Print, and the copy of the whole document, give the same in each layout.

## What changes in the plan

- D23, which speaks of rows: a layout is bands along one axis; the place keeps a page, and the parts of its height and of its width.
- D25: the presentation is a state of the viewer, on the browser's whole screen, and never writes the models.
