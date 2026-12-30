# Outline

Status: reviewed with egm on 2026-12-30 and corrected. Issue #13, step 13 of [the plan](../wj-pdf-plan.md). D1 to D18 are decisions of the plan, K those of [the links](9-links.md), T those of
[the toolbar](49-toolbar.md), F those of [the search](12-search.md), O1 to O9 those of this document.

## Problem

A long document has its own table of contents, the outline, and the viewer does not show it. The reader who wants chapter 7 has to know its page. The app cannot show it either,
because the document of pdf.js is private to the engine.

## Goals and non-goals

- The reader sees the outline, opens and closes its branches, and goes to the exact place of an entry, with the mouse and with the keyboard alone.
- The entry of the page being read is marked.
- The app can build an outline of its own from public members, and drives ours from outside (D18).
- The toolbar gets a button for the side panel of the approved mock ([later](49-toolbar/later.png)).
- Not here: the panel with its two tabs, which comes with the thumbnails (step 14), because one tab alone is no choice; attachments and layers of the file, which are of 0.4;
  a change of the outline; a filter on its titles; right-to-left keys (step 17).

## What was measured

Chromium on the development machine, pdf.js 6.5.438, files written for the trial, whole on the same machine.

| What                                                                                         | Result                                            |
| :------------------------------------------------------------------------------------------- | :------------------------------------------------ |
| `getOutline()`: 1,000, 10,000, 100,000 entries                                               | 8 ms, 44 ms, 488 ms                               |
| The pages of 10,000 entries on 500 pages, asking once for each page: as lists, as names      | 5 ms, 62 ms                                       |
| 10,000 entries on 5,000 pages, all in one list of pages                                      | 25 ms: pdf.js knows them since the opening        |
| The same, when the last page is not in that list: 1,000, 2,000, 5,000 pages                  | 43 ms, 145 ms, 1 s: here pdf.js counts from the first page each time |
| The last case, 50 questions at a time                                                        | 0.9 s                                             |
| Entries one inside the other: 500 levels, 1,000 levels                                       | read; `getOutline()` fails with `UnknownErrorException` |
| Plain rows in the DOM, build and layout: 1,000, 10,000, 50,000                               | 12 ms, 68 ms, 380 ms                              |

Not measured: a slow connection. With range requests the pages of the entries can need parts of the file that are not here yet, and the titles come before them. The limit of the levels is that of Chromium: Firefox and WebKit may have another.

What pdf.js gives for each entry: `title`, `bold`, `italic`, `color`, `count`, `items`, and where it goes: `dest`, `url`, `action`, `attachment`, `setOCGState`. Its types do not have them all, nor the `null`: they
are read as something that nobody has checked, as the links are. It stops loops by itself, and gives `null` when there is no outline or when it could not read it: the two cannot be told apart.

## The parts

| Part                                                 | Does                                                                                                |
| :--------------------------------------------------- | :-------------------------------------------------------------------------------------------------- |
| `core/outline.ts`                                    | The outline of one viewer: reads it, finds the pages, says the current entry, goes to an entry      |
| `core/addresses.ts`                                  | `safeAddress()` and `shortText()`, moved out of `core/links.ts`: the same checks for both           |
| `core/outline-tree.ts`                               | The rules of the tree without a framework: rows shown, open branches, keys, the row in use          |
| `core/outline.css`                                   | The look                                                                                            |
| `ng/outline.ts`, `ng/outline.html`                   | `<wj-pdf-outline>`                                                                                  |
| `ng/texts.ts`                                        | The texts in use, taken out of the toolbar, which had them alone                                    |
| `core/engine.ts`, `core/search.ts`, `ng/viewer.ts`   | Give the document to the outline, bring the reader to an entry, forget what is old                  |
| `core/commands.ts`, `core/texts*.ts`, `core/icons.ts`, `ng/toolbar.*`, `public-api.ts`, `theme/material.scss` | The button, the texts, the names, the colours |
| `e2e/`, the examples, the site, `etc/`               | Fixtures, host, contract tests; an example and its page; the reference and the report of the API    |

## Decisions

### O1. The public API

`viewer.outline` is an object, the same for the whole life of the viewer, like `viewer.search`:

```ts
type WjPdfOutlineStatus = 'idle' | 'loading' | 'ready' | 'failed';

interface WjPdfDocumentOutline {
  /** `idle` without a document, or before `load()`. */
  readonly status: Signal<WjPdfOutlineStatus>;
  /** Those of the first level. Empty until it is `ready`, and when the document has no outline. */
  readonly entries: Signal<readonly WjPdfOutlineEntry[]>;
  /** The entry of the current page. `null` when there is none, or it is not known yet. */
  readonly current: Signal<WjPdfOutlineEntry | null>;
  /** Reads the outline of this document, and of those that come after it. After a failure, tries again. */
  load(): void;
  /** The page of an entry, from 1. `null` when it goes to none, `undefined` when it is not known yet. */
  pageOf(entry: WjPdfOutlineEntry): number | null | undefined;
  /** Goes to the place of an entry in the document, if it has one. */
  goTo(entry: WjPdfOutlineEntry): void;
}

interface WjPdfOutlineEntry {
  /** On one line, and never longer than 500 characters. It may be empty. */
  readonly title: string;
  readonly bold: boolean;
  readonly italic: boolean;
  /** An address outside the document, already checked, or `null`. */
  readonly url: string | null;
  /** Whether the file asks to show its children from the start. */
  readonly open: boolean;
  readonly children: readonly WjPdfOutlineEntry[];
}
```

- **Nothing is read before `load()`.** An app without an outline pays no requests and no time. `<wj-pdf-outline>` calls it when it is first seen (O7). While it is loading or ready, another call does nothing.
- **`goTo` of the viewer is not enough.** It takes a page and a part of its height, and only the engine can turn the numbers of the file into that part (`positionIn`). So the plan's "`Enter` calls `goTo`" becomes `outline.goTo(entry)`,
  which is public, so D12 holds.
- **Titles first, pages after.** `status` is `ready` when the titles are here. The pages come later, all together: half of them would mark a wrong entry. The entries are not made again, so who keeps one in a `Map` or a `Set` finds it.
- `pageOf` reads a signal, so a template follows it. An entry that has no `dest` is `null` at once. With `undefined` the app, and our tree, know that `goTo` is worth trying.
- **Each page is asked once**, by its reference, and 50 at a time.
- **After 30 seconds** (T1) the pages known by then are used, with a `warn`. The others stay `undefined`, and `goTo` asks for them again. The titles have no limit: when the connection is lost `status` stays `loading`, as `progress` stands still.
- `null` from pdf.js is `ready` with no entries, so "no outline" may also be an outline that cannot be read. `failed` is only for `getOutline()` that fails.
- `open` is true when `count` is above zero and there are children. Zero, missing or negative: closed.
- An entry of another document, or of another viewer: `pageOf` is `null` and `goTo` does nothing.
- The names: `WjPdfOutline` is the component, like `WjPdfToolbar`, so the object is a `WjPdfDocumentOutline`.
- As for the search, a viewer that is not in the DOM reads nothing, and when the document closes the entries go at once. Nobody is told of what was on its way.

### O2. Where an entry goes

The first row that fits is the one that counts:

| In the file                                         | The entry                                                                 |
| :-------------------------------------------------- | :------------------------------------------------------------------------ |
| `url`, accepted by `safeAddress()`                  | a link, in a new tab, with `noopener noreferrer` (K3)                     |
| `dest`                                              | goes to page and position. If the page does not exist, nowhere            |
| `action`, `attachment`, `setOCGState`, or nothing   | a title that goes nowhere: links do not give commands to the viewer (D15) |

`unsafeUrl` is never read. An entry that goes nowhere is shown: its children need it. `Enter` or a click on it opens or closes its branch.

`goTo` has two parts:

1. **Its target.** If it is not known, the engine asks for that entry alone. There is nothing near where the reader could go meanwhile, unlike with a link, so this wait has its own limit, 30 seconds. If the entry turns out to go nowhere, nothing happens.
2. **Its place**, as for a link, with `followLink` and its one second (K5).

The first part begins by forgetting every other move that is on its way. It is forgotten by a scroll, `goTo`, the `page` of the app, a link, `next()` and `previous()`, another `goTo` of the outline, and a new document.
Today the search says nothing to the engine until it has a hit, so a link that arrives after a `next()` would cancel it, though it is older. The search gets a call at the start of each move, and the engine forgets the rest there. This corrects the links too.

### O3. The entry of the current page

- The pages of the entries are looked at, and the largest one that is not after the current page is chosen. More entries can have it. In the order in which the open tree is read, parent before children:
  - when it is **the current page**, the first of them is the current entry: the page is seen from its top;
  - when it is **an earlier page**, the last of them: chapter 3 and 3.1 begin on page 10, 3.2 on page 15, so on page 12 the reader is in 3.1.
- **Except the one just followed.** When the reader arrives with `goTo` of an entry, that one is the current entry until the current page changes. Without this, a click on 3.2 would mark 3.1, when both begin on the same page.
- `current` is the true one, also in a closed branch. There the tree puts the mark on the nearest parent that is shown. Nothing opens by itself.
- The mark is `aria-current="location"`, with a background and a line at the start side: not the colour alone.
- **The tree scrolls to keep the mark in its window** when the mark changes, only as much as needed. Not while the pointer is over it, because the row would move under the hand: it does so when the pointer leaves. It sets its own `scrollTop`: `scrollIntoView()` would scroll the app too.
  The focus does not count: it stays on the row after a click (O5), and the tree would never follow again.
- The place inside the page is not used: it would need every page of the outline opened, and a new layout at each turn.

### O4. The tree

`<wj-pdf-outline [viewer]="viewer" />`, class `WjPdfOutline`.

- **A flat list of rows** with `role="treeitem"`, `aria-level`, `aria-posinset`, `aria-setsize`, and `aria-expanded` for those with children, in a `role="tree"` with a name. The template does not call itself, and only the rows of open branches exist.
- **`openEntries = model<ReadonlySet<WjPdfOutlineEntry> | null>(null)`**: which branches are open. `null` is what the file asks for (O6). The app opens and closes any of them, or all, and gives them back to a tree that it makes again (D18). A new document puts `null` in it.
- The tree is one stop of `Tab`: one row has `tabindex="0"`, the others `-1`. It is the row in use, the last one that had the focus or whose arrow was pressed. If its branch closes, in any way, it is the nearest parent that is shown. With none in use, it is the row with the mark, or the first.
- The keys are those of the [tree pattern](https://www.w3.org/WAI/ARIA/apg/patterns/treeview/):

| Key              | Does                                                                                                     |
| :--------------- | :------------------------------------------------------------------------------------------------------- |
| Down, Up         | the next row, the previous one                                                                           |
| Right            | opens a closed branch; on an open one goes to its first child                                            |
| Left             | closes an open branch; else goes to the parent                                                           |
| `Home`, `End`    | the first row, the last one                                                                              |
| `Enter`, `Space` | goes to the place of the entry, or opens its address, or opens and closes the branch of one that goes nowhere |
| a letter         | the next row whose title begins with what was typed, each letter within half a second of the one before  |

- `Shift` and the other keys that are only a part of a letter do not end a word.
- While typing, a blank is a letter ("chapter 2"), capitals and accents do not count, and after the last row comes the first.
- Keys with `Ctrl`, `Alt` or `Meta` are left to the browser and to the app. The `*` of the pattern, which opens all the branches of a level, is left out: `openEntries` can do it.
- **A row with an address** has a real `<a>` in it, so that the browser gives its menu, the middle button and the address on hover. It has `tabindex="-1"`: the row has the focus, and `Enter` and `Space` click the link. If it has children, only the arrow and the keys Right and Left open them.
- The arrow at the start of a row is a target of 24 px that only opens and closes. It is hidden from screen readers, which have `aria-expanded`. In a page written from right to left it points to the other side; the keys Right and Left change there with step 17.
- Instead of the rows, one line in a `role="status"`: while loading, without an outline, when it failed. With no document there is nothing.

### O5. The focus stays in the tree

After `Enter` or a click, the focus stays on the row. Who looks for a chapter often tries two or three, and would have to come back each time. To read, one `Tab` leaves the tree, because it is one stop. Step 15 checks that the next stop is the document.

A new document takes the rows away. If one had the focus, the element of the component gets it, with `tabindex="-1"`, as the scroller does for the links (D15). When the new rows arrive and it still has it, the row of the `Tab` stop gets it. The same goes for another `viewer` given to the component, which is also loaded.

### O6. Hostile and very large files

- **20,000 entries**, counted by our own walk, a level before the next one. The rest is left out, with a `warn`.
- **The file decides which branches are open, up to 1,000 rows.** When it asks for more, only the first level is shown. A document with 10,000 entries all open is slow to make and useless to read. The app may ask for all of them.
- One level alone can have 20,000 rows. Done when 20,000 rows of the component, in Chromium on the development machine, are in the DOM and laid out in 500 ms; else the limit goes down.
  **Measured on 2026-12-30**, in the example of the site, Chromium of Playwright, Windows 11, three times each. 20,000 rows with short titles took 120 to 360 ms, but with titles of 500 Chinese characters 3,500 ms. So **with more than 1,000 rows** each is on one line, with the whole title in a `title`, and `content-visibility: auto` lets the browser lay out only those that are seen. One line, so that a row has its true place before that.
  Then: 340 to 390 ms with the long titles when the document opens, 270 to 360 ms when all the branches are opened at once, 53 to 108 ms for a key. The limit stays.
- **Titles**: blanks together, 500 characters at most, written as text and never as HTML, with `dir="auto"`. The tree shows an empty one as "–".
- **All the titles together**: 1,000,000 characters. The ones that follow are cut at 80, with a `warn`. Thousands of entries can share one long title in a small file, and it is the text that costs, more than the rows.
- **All the addresses together**: 2,000,000 characters. The entries that follow have none, with a `warn`.
- In titles and in names of links, control characters and those that turn the order of the text are taken away. A title where nothing would be seen is empty.
- **An address says where it goes** before it is opened, because the title is of the file: an arrow at the end of the row, the host in the `title` of the link and in the `aria-description` of the row.
- **Not limited**: pdf.js reads the whole outline and copies it to the page before our limits count. A file made on purpose can use much memory, once its outline is asked for. The guide says it.
- **Depth**: pdf.js fails somewhere between 500 and 1,000 levels. `status` is `failed`, with a `warn`, and the document can be read. Our code does not call itself, and the indent stops growing at the eighth level.
- The addresses pass through the same check as the links: scheme, length, no user nor password. What a `warn` says passes through `withoutSecrets`.
- The colour of an entry is ignored: on a dark panel, or in the colours of the app, it could not be read. Bold and italic are kept.

### O7. The side panel and its button

- The toolbar gets `sidePanelOpen = model(false)` and the command `sidePanel` in `WjPdfCommands`. The button is the first of the toolbar, with `aria-expanded`, and stays there in a narrow toolbar, like that of the search. Under 380 px the toolbar has less space between its parts, or the zoom list would be too narrow to read.
- **Off by default**, unlike the search. The toolbar has no panel to show: an app that updates would find a button that does nothing. The app turns it on when it has a place for it:

```html
<wj-pdf-toolbar [viewer]="viewer" [commands]="{ sidePanel: true }" [(sidePanelOpen)]="isOpen" />
<div class="row">
  @if (isOpen()) {
    <wj-pdf-outline [viewer]="viewer" />
  }
  <wj-pdf-viewer #viewer [src]="src()" />
</div>
```

- The state says only open or closed, so it serves the thumbnails as it is. Which tab is shown will be a state of the panel of step 14, and not of the toolbar.
- When the command is off, `sidePanelOpen` is left alone, unlike `searchOpen`: the panel is of the app, which may open it with a button of its own.
- `<wj-pdf-outline>` takes the height that the app gives and scrolls inside. It has a width of its own, 240 px, that any rule of the app wins over.
- **`@if` or `[hidden]`.** With `@if` the open branches are forgotten when the panel closes, unless the app binds `openEntries`. An app that does so puts `null` in it when it changes the document with the panel closed: no component is there to do it. With `[hidden]` they stay, and nothing is read until the panel is first seen: the component calls `load()` when it gets a size.
  Each time it gets one again, it scrolls to the mark. Our `display` must not win over `[hidden]`, as in the toolbar.
- When the reader closes the panel with our button, the focus is on that button. An app that closes it in another way, while the focus is inside, gives the focus itself.
- Once loaded, the outline of the next documents is read also when the panel is closed. It costs little, and the panel is ready when it opens.

### O8. Look and texts

- The colours are `--wj-pdf-panel-background`, `-color`, `-border-color`, `-hover-background`, `-active-background`, named after the panel because the thumbnails will share them. The defaults are those of the toolbar, light and dark; the Material file gives them too. The focus ring is that of the viewer.
- With the forced colours of the system the mark has a border.
- New texts; `loading` exists:

| Name            | English                         | Italian                               |
| :-------------- | :------------------------------ | :------------------------------------ |
| `sidePanel`     | Side panel                      | Pannello laterale                     |
| `outline`       | Outline                         | Indice                                |
| `noOutline`     | This document has no outline    | Questo documento non ha un indice     |
| `outlineFailed` | The outline cannot be read      | L'indice non può essere letto         |

### O9. In the engine, not on demand

As for the search (F9), what stays in the engine is small: `core/outline.ts` alone. The tree, its rules and its look come only with the component, and the test on the code of the app gets their name.

## Alternatives considered

| Alternative                                              | Why not                                                                                                              |
| :------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------- |
| `getOutline(): Promise`, like `getData()`                | The titles would wait for the pages, or the pages would need a second call. Each app would handle the new document and the current entry by itself |
| Read always, when the document opens                     | Requests and time for apps that never show it: with range requests, parts of the file that nobody reads             |
| The tree of `@angular/cdk` or `@angular/aria`            | One more dependency, against the rules of the library, and React and Vue would need another one                     |
| Lists one inside the other, `role="group"`               | A template that calls itself, 500 levels deep if the file wants                                                      |
| `openAll()` and `closeAll()`                             | The app could not open one branch, nor keep those that the reader opened                                             |
| The outline inside the toolbar, as a menu                | It closes at each choice, and covers the page that the reader went to                                                |
| Opens the branch of the current page while reading       | The tree would grow and move by itself                                                                              |
| A `sidePanel` with the name of what is open              | The toolbar would know the tabs, and an app with a panel of its own could not add one                                |

## Tests

- **Units, `core/outline.ts`.** Nothing read before `load()`. Each row of O2; the order of the results, with a document that answers when the test says: closed or changed while loading, the 30 seconds; O3, with entries out of order, more on one
  page, an earlier page, none before the current page, the followed one until the page changes; the limits of O6; a file that fails, and `load()` again; an entry of another document.
- **Units, engine.** `goTo` before the pages; two `goTo`; each way to forget one; a `next()` after a link, which wins.
- **Units, `core/outline-tree.ts`.** Each key, also with `Ctrl`; typing; the row in use when its branch closes, by the reader and by the app; the first open rows, 1,000 and 1,001.
- **Units, component.** Another viewer; `[hidden]` and `@if`; the status lines; the pointer over the tree.
- **Contract, `outline.spec.ts`.** The fixtures: nested entries, one without destination, one with a page that does not exist, an address outside, one refused. The place reached, also in a turned page; a document without outline;
  the keys; `target` and `rel`; the mark follows the scroll, also in a closed branch and after a click; the focus after `Enter` and after a new document; two viewers; the forced colours.
- **Contract, toolbar.** The button, its state both ways, the narrow toolbar at 320 px, `sidePanelOpen` with the command off. The bundle without the outline.

## Order of the work

One pull request, `Closes #13`: the engine, the tree, the button, then the example, the page of the site and the reference. A picture for the owner in the report.

## What changes in the plan

- Step 13: `outline.goTo(entry)` and not `goTo`; the files above; the focus stays in the tree; the command `sidePanel`, off by default, and `sidePanelOpen`.
- Step 14 depends on 13 and gets the panel with the two tabs of the mock, over the same `sidePanelOpen`: it adds no button.
- Step 15 checks that `Tab` goes from the tree to the document. Step 17 gets the keys Right and Left of the tree.
- D12 gets a sentence: `viewer.outline` reads only when it is asked.
