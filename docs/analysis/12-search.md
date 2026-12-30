# Search

Status: reviewed with egm on 2026-12-30 and corrected. Issue #12, step 12 of [the plan](../wj-pdf-plan.md). D1 to D18 are decisions of the plan, T1 to T11 those of
[the toolbar](49-toolbar.md), F1 to F10 those of this document. Where the text of the issue differs from the plan, the plan wins.

## Problem

The browser finds only what is in the DOM, and the viewer keeps in the DOM only the pages near the window. So `Ctrl+F` of the browser finds a word
on page 3 and says that the one on page 300 does not exist. The viewer has to search by itself, and the app has to be able to drive it.

## Goals and non-goals

- Find a text in the whole document, mark what is found, and go from one hit to the next. All of it from the app too (D18).
- The reader finds what they mean: small and capital letters, accents, words broken at the end of a line, curly quotes.
- The page never stops answering while a long document is read.
- A search bar in the toolbar, like that of the approved mock ([later](49-toolbar/later.png)).
- Not here: text inside pictures; regular expressions; several words at once; a list of hits with the text around them, which an app can build later;
  a hit that begins on a page and ends on the next one; right-to-left documents (step 17); keys for the whole page such as `Ctrl+F`, which belong
  to the app, as for the toolbar. The example of the site shows the four lines that the app needs.

## What was measured

Chromium on the development machine, pdf.js 6.5.438, `mixed.pdf`: 500 pages, 3.3 million characters.

| What                                                       | Result                                   |
| :--------------------------------------------------------- | :--------------------------------------- |
| Read the text of all pages, one at a time                  | 1.3 s, longest gap between frames 17 ms  |
| The same, 2 or 4 pages at a time                           | 1.3 s: pdf.js has one worker, nothing to gain |
| Prepare all the text for the search (F3)                   | 0.25 s in all, 9 ms the slowest page     |
| Look for a word in all the prepared text                   | 2 to 4 ms                                |
| Look for the letter `e`                                    | 14 ms, 417,839 hits                      |
| A query of 1,000 characters                                | 30 ms                                    |
| A query of 10,000 characters                               | the browser refuses the expression       |
| Mark 4,873 hits on 6 mounted pages                         | 3 ms, then the scroll stays at 17 ms a frame |
| Text read by `getTextContent()` against that of the layer  | equal, character by character, on 28 pages of 4 files |

The [picture](12-search/hits.png) is from the same trial, which marked every "the" and "box" to have many hits, with the colours of F7. A colour given with a `--wj-pdf-*` property on the viewer works there.
Not tried yet: that property in Firefox and in WebKit. The contract tests on CI will say it.

## The parts

| Part                     | Does                                                                                                               |
| :----------------------- | :----------------------------------------------------------------------------------------------------------------- |
| `core/page-text.ts`      | Reads a page: its text, and where a hit is on the page (F6)                                                        |
| `core/folded-text.ts`    | Makes the text that is searched, and brings a position in it back to the text of the page (F3)                     |
| `core/search-pattern.ts` | Makes the expression for a query and its switches (F4)                                                             |
| `core/search.ts`         | The search of one viewer: the signals, the reading, the hits, the current one                                      |
| `core/hit-marks.ts`      | Marks the hits of a text layer, and keeps the shared highlights of the browser page (F7)                           |
| `core/engine.ts`         | Gives the document to the search, goes to a hit (F6), gives each new text layer to `hit-marks`                     |
| `core/text-layer.ts`, `core/mounted-page.ts` | Say when a text layer has come and when it goes                                                |
| `core/search-bar.ts`     | The rules of the bar, without a framework, over the public members only                                            |
| `ng/search-bar.*`        | The bar, a component inside the toolbar, not exported                                                              |
| `core/commands.ts`, `texts*.ts`, `icons.ts`, `toolbar.css`, `viewer.css`, `public-api.ts` | The command, the texts, the icons, the look, the names |

## Decisions

### F1. The public API

`viewer.search` is an object of type `WjPdfSearch`, the same for the whole life of the viewer:

```ts
type WjPdfSearchStatus = 'idle' | 'searching' | 'done';

interface WjPdfSearch {
  /** What to look for. Empty, or only blanks: nothing. */
  readonly query: WritableSignal<string>;
  readonly matchCase: WritableSignal<boolean>; // false
  readonly matchAccents: WritableSignal<boolean>; // false
  readonly wholeWord: WritableSignal<boolean>; // false
  /** Marks every hit. When off, only the current one. */
  readonly highlightAll: WritableSignal<boolean>; // true

  /** In the order of the document. While the search goes on, those found until now. */
  readonly hits: Signal<readonly WjPdfHit[]>;
  /** The place in `hits` of the current one, from 0. `null` when there is none. */
  readonly current: Signal<number | null>;
  readonly status: Signal<WjPdfSearchStatus>;
  /** How many pages have a text that could not be read, or not whole. */
  readonly missing: Signal<number>;

  next(): void;
  previous(): void;
}

interface WjPdfHit {
  /** From 1. */
  readonly page: number;
  /** Characters of the text of the page, as pdf.js reads it: another version may count differently. */
  readonly start: number;
  /** After the last one. */
  readonly end: number;
}
```

- `status` is `idle` without a query or without an open document.
- The five writable signals are not inputs of the component: an app writes them, and the bar too, without a second copy to keep equal.
- **No signal is ever late.** The engine hears of a written signal only after the running code has ended. So the four results are computed from one internal
  state, which carries the query, the switches and the document it belongs to: when they are not those of now, `hits` is empty, `current` is `null` and `status` is `searching`.
  `next()` and `previous()` first bring that state up to date, so `query.set('x'); next()` works in one go.
- When `src` changes the query stays, and is looked for in the new document. The hits of the old one go at once.
- `highlightAll` is on by default, unlike in Firefox: an app that only sets `query` sees something.

### F2. A new query marks, and only `next()` moves

Writing `query` never scrolls the document. It leaves no current hit, and marks what it finds. `next()` makes a hit the current one and shows it. So an app can open a
document with a word already marked, on the page that it wants.

- **Without a current hit**, `next()` begins at the current page. If the last search had a current hit and the reader has not moved since, it begins at
  that same hit, that hit included. So who types "ca", then "caf" stays on "café" and does not go to the next one. This also holds when the query was empty in between. `previous()` begins there and goes back.
- **With one**, it goes to the hit after that one, also when the reader has scrolled far from it: the count goes from 3 to 4, as in the browsers.
- **While the search goes on**, `next()` goes to a hit only when all pages between the start and that hit are read: if not, it would skip some. Until then it waits, and the pages it waits for are read first (F5).
  The last of several calls counts. A scroll of the reader, a `goTo`, a link, a new query or a new document forget it.
- `next()` after the last hit goes to the first one, and `previous()` the other way round. With only one hit it shows it again.
- A change of a switch is like a new query, except `highlightAll`, which only changes the marks.

### F3. The text that is searched

Each page is read with the same options as its text layer, so positions are the same in both. From that text the engine makes, once for each document, a second one:

| In the page                                                                        | In the text that is searched                                                       |
| :--------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------- |
| a letter with its marks (`é`)                                                      | the letter and the marks apart, by NFKD. So `²` is 2 and `ﬁ` is f and i too         |
| a Korean syllable                                                                  | itself, in one piece: `가` does not find `각`                                      |
| an accent alone, such as `´`                                                       | itself                                                                             |
| one or more blanks and ends of line                                                | one blank                                                                          |
| an end of line between two Chinese or Japanese characters                          | nothing                                                                            |
| `-`, U+2010 or a soft hyphen at the end of a line, between two letters             | one special mark, U+0002, which a query finds both with a hyphen and with nothing  |
| the first two at the end of a line, after anything else but a blank                | `-`, without the end of line: `COVID-` and `19` are `COVID-19`                     |
| curly quotes and apostrophes, the other hyphens and dashes, the slash of a fraction | `'`, `"`, `-`, `/`                                                                 |
| null characters, U+0002, soft hyphens and blanks of no width elsewhere             | nothing                                                                            |

- `auto-` and `matic` on two lines are found by both `automatic` and `auto-matic`: nobody can know from the file which one it was.
- The query passes through the same rules, and loses the blanks at its two ends.
- A hit goes from the first character of the page that it touches to the last one, whole: looking for `1` in `½` marks `½`.
- Only the second text is kept, and a list of the points where the two get out of step, which is short: a page of plain English has one for each line.
  500 pages are about 3.3 million characters. It is all let go with the document.

### F4. The query

One regular expression, with the flags `g` and `u`, and `i` unless `matchCase` is on. Every character of the query is escaped. Between two of them there can be U+0002, and a `-` of the query finds U+0002 too.

- **Accents, when `matchAccents` is off.** The marks of the query are taken away, and after each letter of the page there can be any. `cafe` and `café` both find both.
  The marks that count are the ones that Latin, Greek and Cyrillic share. In other scripts a mark is part of the letter: `か` does not find `が`. The points of Hebrew and the vowels of Arabic wait for step 17.
- The stroke of `ł`, `đ`, `ø`, `ħ`, `ŧ` and the missing dot of `ı` count as accents too, though Unicode does not take them apart. `jablonski` finds `Jabłoński`. pdf.js does not do it.
- **When it is on**, a letter of the query is found only when no other of those marks follows it.
- **Whole word.** Before and after the hit there is no letter, digit, mark, `_` or U+0002.
- **Limits.** The browser refuses very long expressions, and the worst time is the length of the page times that of the query. So a query has at most 200 characters, and of a page
  the first 200,000 are searched, and it counts in `missing`. Both limits hold also after the preparation, where a character can become eighteen; of the query without its accents. A longer query finds nothing, and a `warn` says why; the field of the bar does not take more.

### F5. Reading and looking

- The first query starts the reading of the document, one page at a time. Before each page the engine chooses it again: the nearest one not read yet, from where the waiting `next()` or `previous()` begins and in its direction, or
  else from the current page on; then around from the other end. So after a jump in the document the near pages come first.
- The reading does not depend on the query: a new one goes on with it, and looks again in what is already read. An empty query stops it after the page being read.
- A page is searched as soon as it is read. For those already read, the search gives the control back to the browser every 10 ms.
- `hits`, `current` and `status` change together, at most every 100 ms, at once for a move and at the end: with a new list for each page, 400,000 hits would be copied 500 times.
  A page before the current one puts its hits before it, so `current` can grow while the search goes on. The hit itself stays the same.
- **It does not pass through the queue of the drawings (D5).** There, a page that waits for the server would stop the drawings for as long.
  pdf.js reads in its worker, which it shares with the drawings: how much it slows the first ink is measured in the implementation, and the limit is 10 %, as for the thumbnails. Without other care it was
  17 % on pages of text. So before each page the reading waits until nothing is being drawn, at most 500 ms, unless a `next()` or a `previous()` waits for its hit. With it, the first ink takes at most 10 % more, and ten hits in 500 pages 1.8 s.
- With range requests, a search asks for the whole file. There is no other way to know what is in it.
- **A page that cannot be read** counts in `missing`, and the search goes on. After a page that does not come in 30 seconds it does not: when the connection is lost pdf.js never answers, and 500 pages would
  be four hours of waiting. Every page not read counts in `missing`, and `status` is `done`. The next query tries again.
- A read is stopped like that of the text layer, through its stream. Nothing of the page is cleaned up: pdf.js gives the same object to the page that is mounted.
- The reading belongs to `attach`: a viewer that is not in the DOM reads nothing. Closing the document stops it, and nobody is told of what was on its way.

### F6. Showing a hit

The page of a hit may never have been in the DOM, and the viewer may not know its size. So when a hit becomes the current one the engine opens its page and reads the text once more, which is about 3 ms, and finds the place of
the hit from the pieces of text, also in a turned page and in a text that goes upwards. It does it as for the links (K4): the size of the page is kept first, and a move of the reader meanwhile wins.

- **Up and down.** If the hit is already in the middle half of the window, nothing moves. If not, its line goes to the middle of the window. `Place` gets a second way to go: to a point of the newest layout, which it turns into its anchor. `goTo`
  is not enough, because it stays inside the page, and a hit in the first lines would be at the top edge, under the bar.
- So the page before can be at the top edge, and `page` is that one, as after any scroll. The bar says the page of the hit.
- With `'page-fit'` the viewer goes to the start of the page of the hit: it is all in the window, and the zoom is the right one (D16).
- On the first lines of page 1 there is nothing above to scroll to, and the bar can cover them when the margin of the page is small.
- **Left and right.** Only when the page is wider than the window and the hit is out of it: the hit goes to the middle. `Place` knows nothing of this side, and a page that is not mounted
  gives no width to the scroller. So the engine waits for the render in which the page is there. Another move, or a scroll of the reader on either side, forgets it.
- A later zoom keeps the top edge, as always (D4): it can take the hit out of the window. `next()` and `previous()` bring back.
- A hidden viewer uses the last height it had.
- The focus does not move: the reader stays in the field of the bar.

### F7. Marks

Two names for the whole browser page, `wj-pdf-hit` and `wj-pdf-current-hit`, in `CSS.highlights`. Each viewer adds its own ranges, and takes away only those. Who comes first makes the
highlight, and it goes away with the last range. The current hit is only in the second.

- The ranges are `StaticRange`: the DOM of a text layer never changes, and the browser has nothing to keep up to date.
- They are made when the text layer comes, when the hits of that page change, and when the current one changes. Not at a zoom, nor at a turn: the browser moves the marks with the text.
- At most 2,000 for each page, and always the current one: a file can have a million letters in a page. pdf.js stops a text layer after 100,000 pieces, so a hit may have no text to mark: it is left out.
- Without the API, in an old browser, everything works except the marks.
- The colours are `--wj-pdf-hit-background`, a yellow, `--wj-pdf-current-hit-background`, an orange, both half transparent, so the letters stay dark, and `--wj-pdf-current-hit-underline-color`. With the forced colours of the system they are `Mark` and
  `Highlight`. The current one also has a line under it, of its own colour, for who does not tell the two apart. The text of the layer is transparent, so the line cannot take its colour from there.

### F8. The bar

A button with a lens at the start of the toolbar opens it, at any width. It is over the upper left corner of the document, under the toolbar, and does not move the pages. When there is little space it goes on more lines.

| Part                                            | Does                                                                                                     |
| :---------------------------------------------- | :------------------------------------------------------------------------------------------------------- |
| the field                                       | 250 ms after the last letter writes `query` and calls `next()`. `Enter` does it at once, and then goes on; `Shift+Enter` goes back |
| "3 of 12", or "No results"                      | follows `current`, `hits` and `missing`: "No results, pages not searched: 40", which needs no plural. "0 of 12" when no hit is the current one                        |
| previous, next                                  | off without a text, and when the search is done without hits                                                          |
| highlight all, match case, accents, whole words | the four switches, as buttons with `aria-pressed`. The last three call `next()` too                      |
| close, or `Esc`                                 | closes, and gives the focus back to the button                                                           |

- **It is a `popover="manual"`**, placed from the toolbar like the menu (T9). The viewer comes after the toolbar and is painted over it, and the app may put the toolbar under the viewer: there the bar opens upwards.
  Being in the top layer, it is also over what the app opens without a popover or a dialog.
- **The text of the field.** While the bar is open, the field and `query` are the same text: what the app writes shows in the field, except when it is what the bar has just written. Closing, by the reader or by the app, keeps the text aside and empties `query`, so
  the marks go. Opening takes `query` if the app has written one meanwhile, or else the text kept, and selects it. Opening does not move the document.
- `searchOpen = model(false)` of the toolbar says and changes whether it is open (D18). `openSearch()` opens it, gives the focus to the field and selects the text, also when it is open already: that is for the `Ctrl+F` of the app. Open from the start, it does not take the focus.
- The command `search` in `WjPdfCommands`, on by default (T11). Turned off, the button goes away and the bar closes.
- **For the keyboard and screen readers.** `role="search"` with a name; the field has a name; the button has `aria-expanded`. In the order of `Tab` the bar comes right after the button.
  Keys while a Japanese word is being composed are left alone. `Esc` does not reach a dialog around the viewer (T10). What is read aloud waits for the end of the typing and of the search, and has the page: "3 of 12, page 45".
- A new document does not close the bar nor turn off the field, which would lose the focus.
- The texts follow T7, in English and Italian. An app without the toolbar does not carry the bar: the test on the code of the app, which exists, gets its name too.

### F9. Not loaded on demand

D18 says that a heavy part is imported when it is needed. The search is a few KB, less than what a second request costs: it stays in the engine.

### F10. Hostile files and queries

The text of the file is never written in the page by the search, only compared and counted. The query is escaped. What a file can do is to be large: F4 limits a page and a query, F5 the waiting, F7 the marks. The number of pages is the choice of the file too, and all can share one
text: after 1,000,000 hits the pages are not searched, and after 30,000,000 characters they are not read. They count in `missing`. At most 30 accents on a letter are put in order together, because the time grows
with their square: 200,000 took 7 seconds. An expression that the browser refuses leaves its page out, with a `warn` that does not repeat the query. The time of the worst page with the worst query is measured in the
implementation: over 500 ms, the limits of F4 go down. They did, from 500 characters and 500,000 to those written there.

## Tests

- **Units.** Each row of F3 and its way back to the positions of the page; each rule of F4; F2 with a document of our own that answers when the test says: `query.set` and `next()` in one go, `previous()` and a jump while reading, a new document, a closed viewer
  and a scroll with a move waiting, a connection that is lost.
- **Contract, `search.spec.ts`.** The fixtures of the plan: accents, a hit across lines, a hyphen, `COVID-19` across lines. Each switch alone; a new query cancels the old one; next wraps; `next()` to a page that is not
  mounted, to the first and the last line of a page, turned by 90, 180 and 270 degrees, with the page fit and pages of different sizes, at 400 % in the right column; forced colours; ten hits in 500 pages, without a time.
- **Units, two viewers.** They do not touch each other's marks; one closed leaves the marks of the other.
- **Bench, `npm run bench -- search`.** First ink while the search reads, against without: within 10 %. Ten hits in 500 pages in less than 5 s, no gap between frames over 100 ms: on CI the machine is shared, and
  the times change too much.
- **The bar.** Keyboard alone, `Esc`, also inside a dialog; the kept text; `searchOpen` and `openSearch()` twice; a narrow toolbar; the toolbar under the viewer; full screen.

## Order of the work

1. **First pull request, `Part of #12`:** the engine and `viewer.search`, F1 to F7, with the contract tests, the reference and a page of the site.
2. **Second, `Closes #12`:** the bar, F8, its texts and its example, with pictures for the owner.

## What changes in the plan

- Step 12: the files above; "`query` marks, `next()` moves"; `missing`; `highlightAll` on by default; the command `search`, `searchOpen` and `openSearch()`; the bench.
- D11 gets a sentence: the search reads out of the queue of the drawings.
- The text of issue #12 says `matchCase` for the accents: it is corrected to `matchAccents`.
