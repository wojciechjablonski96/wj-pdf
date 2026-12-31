# Small things of reading: automatic zoom, back, the place, web addresses, the hand, the colours of the page

Status: reviewed on 2026-12-31 by `egm:egm-synthesizer`, and corrected. Issue #111, part of [the analysis of 0.4](51-print-forms-layouts.md), whose rules R1, R15, R16 and R21 are approved. This document says how they are built, and changes one detail: how the colours of the page are made (S9). That goes in the plan as a decision.
D numbers are decisions of [the plan](../wj-pdf-plan.md), W numbers those of [the notes](50-notes.md), S1 to S12 those of this document. The **reader** is who reads the document, the **app** is who uses the library.

## Goals and non-goals

- The reader goes back after a link, opens an address that is only written in the text, moves the page with the mouse, and reads with the colours that the app offers.
- The app does the same without our toolbar, with public members only, and can save where the reader is and bring them back there.
- What is off costs nothing.
- Not here:
  - going forward again after going back, and the history of the browser, which belongs to the router of the app;
  - a button of ours for the colours of the page: the app sets them (R16);
  - `textSelection: false` (#114), and the layouts (#112), which use `place` as it is defined here;
  - addresses in pictures of text, and phone numbers;
  - the colours of the page on paper.

## What was measured

pdf.js 6.5.438 in Chromium, on the development machine. Safari and Firefox run only in CI: what is said of them here comes from the tables of MDN, and the contract tests must confirm it.

| What | Result |
| :--- | :----- |
| `pageColors` of pdf.js | At the end of a drawing it paints the canvas again through an SVG filter, with `CanvasRenderingContext2D.filter` |
| The same in Safari | Safari has `CanvasRenderingContext2D.filter` only behind a flag, so there the page would keep its own colours, and nothing would say it |
| The same with the render worker | pdf.js does not use the worker for a page with `pageColors`: it draws in the page |
| The same, with a colour that does not exist | No error, and the colours of the file |
| Changing the colours, with pdf.js | Every page is drawn again |
| An SVG filter of ours on the canvas element, with a smooth change of colour: five large pages, 120 steps of scrolling | 16.7 ms for each frame, at most 16.8, with the filter and without it |
| `CSS.supports('color', …)` | Is `true` also for `var(--x)` and `inherit`, which are not colours by themselves. The canvas takes `red`, `#1e1e1e`, `oklch(…)`, `light-dark(…)`, `CanvasText`, and refuses those two |
| The rule of pdf.js that finds addresses in a text | It is in its viewer, and is not exported by the core |

From the code of today:

- The place of the reader is an anchor: a page, a part of its height, and up to 16 px of the space above the page (D4). `goTo(page, position)` always leaves that space visible, so the same `position` read from the anchor alone would come back 16 px higher.
- Links, entries of the outline, hits and notes all move the reader in the engine, and some of them only when a page has arrived, up to a second later.
- Selection and hits are painted by the text layer, and highlights by the layer of the notes. Both **multiply** the colours of the page: on a dark page they would disappear.

## Public API

```ts
type WjPdfZoom = number | 'page-width' | 'page-fit' | 'auto';
type WjPdfPointerTool = 'text' | 'hand';

interface WjPdfPlace {
  readonly page: number; // From 1.
  readonly position: number; // From 0 to 1, as in `goTo()`.
}
interface WjPdfPageColors {
  readonly background: string; // Any CSS colour that needs nothing else.
  readonly foreground: string;
}

// The viewer
textLinks = input<boolean | undefined>(); // Off without a default.
pageColors = input<WjPdfPageColors | null | undefined>(); // `null`: the colours of the file.
pointerTool = model<WjPdfPointerTool>('text');
place: Signal<WjPdfPlace | null>;
canGoBack: Signal<boolean>;
back(): boolean; // Whether there was a place to go back to.
goTo(page: number, position?: number, options?: { remember?: boolean }): void;

// provideWjPdf({ defaults })
interface WjPdfDefaults {
  readonly printOptions?: WjPdfPrintOptions; // As today.
  readonly zoom?: WjPdfZoom;
  readonly pointerTool?: WjPdfPointerTool;
  readonly textLinks?: boolean;
  readonly pageColors?: WjPdfPageColors | null;
}

// WjPdfCommands, both on by default
readonly back?: boolean;
readonly pointerTool?: boolean;
```

## Rules

**S1. `zoom="auto"` is the page width, but never more than 125 %.** It follows the width of the window as `page-width` does, and everything else about a zoom by name stays the same: `Ctrl` with the wheel starts from what is seen, and the toolbar shows "Automatic" in its list. The default of `zoom` stays `page-width`.

**S2. `place` is what `goTo()` needs to come back.** `position` is the part of the height of the page, as it is turned now, for which `goTo(page, position)` puts the window where it is.

- *How exact it is.* At the same zoom and rotation it comes back to the same place, within the 2 px that rounding costs today. Two cases are less exact: the last 16 px of a page, because `position` stops at 1 (up to 16 px off), and another zoom, because the space above a page does not grow with it (16 px times how much the page has grown, less one: 48 px from 50 % to 200 %).
- *It depends on the rotation*, so an app that turns the pages saves `rotation` too. The documentation says so.
- *At the end of the document* it is the last page and 1, also when a page before it is at the top of the window (D4).
- *It is `null` without a document that is ready*, so an app that saves each value never saves the start of a document that is not there yet.
- *It changes while the reader scrolls*, at most once for each scroll event.
- *Coming back.* For the first document, `goTo()` can be called at once and waits, as today. When `src` changes in a viewer that is already there, it is called in `(loaded)`. The example of the documentation reads the saved place before it begins to save, takes the key of the document together with the place, and drops a save that is still waiting when the document changes.

**S3. `back()` goes to the place before the last jump.** A jump is a link of the page, an entry of the outline, a hit of the search, or `goTo()` with `remember: true`, for an app with links or an index of its own. A page asked for with the field, the thumbnails, the keys, `[(page)]` or `goTo()` alone is not one, and neither is a note.

- *What is kept is the anchor*, not the `position` of S2, so another zoom or another width in between changes nothing. The rotation, the zoom and the sideways scroll do not come back. `back()` sets a copy of it: a search or a link on its way knows by the object whether somebody moved.
- *It is read before anything else of the move*, at the moment when the reader is moved. Until the page of a link arrives the reader can still scroll.
- *It is added when the window has really moved:* its place in the document, with the layout after the move, differs by more than 2 px. A hit that is already in the middle adds nothing, and neither does a move that is only sideways or one in a document that fits the window.
- *A link whose page does not arrive in time* moves the reader near, to the start of that page, as today: that is a move, and adds the place. A jump that is forgotten, because the reader has scrolled meanwhile, adds nothing.
- *`back()` while a jump is on its way* only stops it: the reader is still where they pressed. It returns `true`, and `canGoBack` is `true` during the wait.
- *It returns `false`* when there is nothing to stop and nowhere to go, and then nothing changes.
- *At most 50 places.* The oldest goes away. They are all forgotten when the document changes or closes. Without a document that is ready, `remember` adds nothing.
- *The focus:* a link gives it to the page where it goes. When it is in the pages, `back()` gives it to the page where it returns, or a reader with the keyboard would be left on a page that is not seen. On a button of the toolbar or of the app it stays.

**S4. A search is one jump.** The first hit that moves the reader adds the place; the next ones do not.

| What happens | The same search? |
| :--- | :--- |
| Another hit of the same text, also after the reader has scrolled between the two | Yes |
| Another text, or another option, while the reader is where the last hit left them: they are typing | Yes |
| Another text after the reader has moved | No |
| The text is emptied, which closing the bar does too | No |
| Another jump of S3, or a `back()` | No |
| Another document | No |

**S5. `textLinks` makes links of the addresses written in the text.** Off by default: they are guesses of ours, not links of the author.

- *What is found* (R15): what begins with `http://`, `https://`, `mailto:` or `www.` at the start of a word. `www.` gets `https://`. An email address alone is not found: inside `https://bank.example@evil.example`, which D15 refuses, there is one.
- *Where it ends:* at a blank, at `<`, `>`, a double quote, a guillemet or a backtick, or the punctuation of Chinese and Japanese. A single quote can be an apostrophe inside an address: it only goes away at the end. One that is refused uses up its text: nothing is looked for inside it.
- *A character that nobody sees* (control, format, or one that Unicode says to ignore) ends it too. When a letter follows at once there is no link: `paypal.co`, one of these and `m/login` would be read as one address and open another.
- *A backslash* refuses it: the browser reads it as a slash, so `https://evil.example\@bank.example` would pass where D15 refuses a user name.
- *Then the end is cleaned:* the punctuation goes away, and a closing bracket without its opening one.
- *At the end of a line* nobody can know whether the address goes on, and it is never joined with the next line. This is looked at **before** the cleaning. With a next line, there is no link when the last character is one of `/ - _ = & ? % #` (the other hyphens, `‐` and the soft one, count as `-`), or when it is a full stop and the next line begins with a small letter or a digit. So `https://a.example/x?`, and `https://example.` with `com/x` under it, give no link: half an address would open the wrong page.
- *Pieces of text are joined only when they touch:* on the same line, with letters of a similar size, and a gap smaller than a fifth of that size. Two columns do not make one address. A gap larger than that size is the end of the line: it is between two columns, or two cells of a table, and the address may go on under it.
- *The checks are those of all links* (D15): `safeAddress`, a new tab, `noopener noreferrer`.
- *The title is the address as the browser opens it*, so a letter that only looks like another one is seen. R15 says "as for the other links", but these have no title today: all the links to the web get it. With the keyboard or a finger the browser shows the address in its own way, as for any link.
- *The accessible name* is the address as it is written, cut like the others. The words of the page are read too, as for the links of a file without tags.
- *Limits:* the first 200,000 characters of a page, 8,192 for one address, and the 5,000 areas of a page, of which the author's links take theirs first. The time is linear, also for a hostile text: brackets are counted once, and the layer is walked once for all the guesses. At most 5,001 guesses are measured. Each one is compared with each area of the author, 25 million times at worst.

**S6. The place of a guess comes from the letters in the DOM.** pdf.js gives text in pieces that are often a whole line, and the width of a part of one is known only to the browser.

- *When:* the text and the links of a page have both ended (links that fail count as none), the page is near, and its sheet has a size. In a viewer that is hidden they wait until it is seen. A page that goes far loses them with its links, and gets them again when it comes back, with the text that it has kept.
- *How:* all the rectangles are read together, before anything is written, and kept in parts of the page as it is without its rotation, like the areas of the author. They follow the zoom and the rotation without being measured again.
- *The links of the author win:* a guess that touches one of them is dropped. So is one that has a part without an area, because the reader would not see the whole address. Two guesses that are one over the other for more than a half are dropped too, unless they have the same address: the first one stays. A slanted line, as in a watermark, has no link: its area would cover a large part of the page.
- *Where:* in the same layer, after those of the author and in the order of the text. Keyboard, focus and styles are the same. The layer is made also when the author has no links.
- Turning `textLinks` on or off changes the pages that are in the DOM at once. If the focus was on a guess, it goes to its page.

**S7. The hand moves the document with the mouse.** With `pointerTool="hand"`, pressing the main button on a page or beside it and moving scrolls the document in both directions, and nothing is selected. It takes a pen too, and never a finger, which already scrolls.

| State | What happens |
| :--- | :--- |
| Pressed | The browser does not begin a selection, and the scroller gets the focus by code, without scrolling. A press on a link leaves the focus to the link. Nothing is captured yet, so a click arrives where it must |
| Moved by 4 px: dragging | The pointer is captured. Each move scrolls by its own distance: at an edge the document stops, and moves again as soon as the pointer comes back. A jump on its way is forgotten, as for any scroll |
| Released after a drag | The click that follows is dropped, but only that one: the next press forgets it, and a click of the keyboard is never dropped |
| Released without a drag | A click, as always. It opens the link, or selects the note under it, also when a text is selected, and a selection of text is cleared |
| Cancelled | `pointercancel`, a lost capture, a move without buttons, a second pointer, a tool of the notes, another `pointerTool`, another document: the drag ends where it is |

- *A drag leaves the selected text as it is*, and it can be copied.
- *It keeps away* from the frame and the bar of a selected note, from fields, from the scroll bars, and from the other buttons of the mouse. The browser does not drag a link away.
- *A tool of the notes wins.* While one is in use, the hand waits, and `pointerTool` keeps its value.
- The pointer is an open hand, and a closed one during the move. Any other value of `pointerTool` is `'text'`.
- *A pen* gets the same, with `touch-action` as it is: where the browser takes it for a scroll, it cancels the drag and scrolls by itself.

**S8. A default is a start or a rule.** `textLinks` and `pageColors` are inputs of the app only: an input that is not given, or is `undefined`, follows the default, also when it changes. `zoom` and `pointerTool` are models that the reader changes too: the default is only their first value, read when the viewer is made, and a later change of it does not move a reader. This is a limit on R21, on purpose. What the app gives to a viewer always wins, and a wrong value is treated as it is in the input.

**S9. The colours of the page are a filter of ours, not that of pdf.js.** R16 took `pageColors` from pdf.js; the names and the meaning stay, but the drawing stays that of the file and the browser colours it on the way to the screen.

- *Why:* it keeps the render worker, and a change of colours is seen at once, with nothing drawn again. It is also the only way that works in Safari: see the trial below.
- *The arithmetic:* the lightness of each point, as the eye sees it, chooses a colour between `foreground` for black and `background` for white. pdf.js goes there in six steps, which leave bands in pictures and few steps on the edge of a letter. Ours is smooth, and it is the smooth one that was measured. Pictures change too.
- *The filter:* `sRGB` numbers, the transparency as it is, the region exactly that of the drawing, a name that is used once, and an element of no size that is not `display: none`. Black on white uses no filter: it would only take away the colours of the pictures, and the documentation says that `null` is the way to the colours of the file.
- *Where:* each drawing has the filter beside it, in the same root, so it works also in a shadow root and leaves with its page. The filter is never on the page or on its sheet.
- *Thumbnails:* the viewer hands the colours to `drawThumbnail()`, which puts the filter on the canvas that it makes, also in an element of the app. The element around it, also one of the app, gets the two classes and the two colours of S10, so that its paper follows, and loses them at the end.
- **Print keeps the colours of the file**, and so do `getData()` and the download.
- *Wrong colours* give the colours of the file and tell the developer: one that the canvas does not take, or two that are the same. A colour that is partly transparent is taken over white. The canvas that reads them is in no page: `light-dark()` and the colours of the system give their light value, so an app that follows the scheme gives the colour of the scheme. On a server nothing is checked and nothing is drawn.
- *The contrast is for the app to choose.* The documentation gives three pairs that are good to read, and an example with a button.

**S10. What is over the page stays readable.** A page is *dark* when its `background` is darker than its `foreground`. On a light one, such as sepia, multiplying works as today, and nothing changes but the ink of the reader. The element that scrolls has the class `wj-pdf-coloured` with any colours, and `wj-pdf-dark-page` with a dark page.

| What | With colours | On a dark page |
| :--- | :--- | :--- |
| Texts, drawings, pictures and signatures of the reader, and the line or the text while it is made | The same filter as the page. Their colours in the data, in the bar and in the file never change | The same |
| Highlights | Multiplied, as today, and without the filter: readers sort them by colour | Laid over the page at 35 % |
| Selection, hits, the current hit | Multiplied, as today | Laid over the page at 35 %; the current one keeps its line, in `foreground` |
| Ring of a link, hover on a link, frame and handles of a note | As today | The light colours of the ring that the dark scheme has |
| Paper, light of a page that waits, message of a page that fails, line of a thumbnail that fails | Mixed from `background` and `foreground` | The same |

- *The numbers are tested:* on the pairs of the documentation, 4.5:1 for the words under a highlight, a hit and a selection and for the message, and 3:1 for the rings.
- *The public CSS properties still win*, and the forced colours of the system win for the selection, the hits and the rings. The pages keep the colours of the app, as without them they keep those of the file.

**S11. The toolbar gets two entries in its menu** (R1): "Go back", which is not available while `canGoBack` is `false`, and "Hand tool", which is on or off (`aria-pressed`). Both are commands, on by default, and either of them is enough for the menu to be there. The second one is not shown where no pointer is fine, as on a phone. No key: `Alt+←` belongs to the browser. The colours and `textLinks` have no entry. In the rules of the toolbar `goBack` already means the page before, so the new names there are `canReturn` and `return`.

**S12. Each of the six things of R21, without our toolbar:**

| | `zoom="auto"` | Back | Place | `textLinks` | Hand | Colours |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Taken away | Another `zoom` | `commands.back` | Nothing is shown | `false` | `commands.pointerTool` | `null` |
| Done | `[(zoom)]` | `back()`, `goTo()` with `remember` | `goTo()` | The input | `[(pointerTool)]` | The input |
| Read | `zoom()`, `effectiveZoom()` as today | `canGoBack` | `place` | The app sets it | `pointerTool()` | The app sets it |
| Kept | Value of the model | Not kept: it lives as long as the document | `{ page, position }` | By the app | Value of the model | By the app |
| Replaced | A list of the app | A button of the app | – | Links of the file stay | A button of the app | – |
| Set once | `defaults.zoom` | `provideWjPdf({ commands })` | – | `defaults` | `defaults` | `defaults` |

## Files

| File | What |
| :--- | :--- |
| `core/engine.ts`, `core/toolbar.ts` (`isWord` too), `ng/toolbar.html` | S1 |
| `core/place.ts` | S2, and going back to an anchor |
| `core/places.ts` (new) | S3 and S4: the list, without the engine |
| `core/engine.ts` | Calls them where the reader is moved. It is long already: only calls, no rules |
| `core/text-addresses.ts` (new) | S5: from a text to addresses with their start and end |
| `core/text-links.ts` (new), `core/links.ts`, `core/mounted-page.ts` | S6 |
| `core/hand-tool.ts` (new), `core/note-input.ts`, `core/selection.ts`, `core/way-out.ts`, `core/viewer.css` | S7 |
| `core/page-colors.ts` (new), `core/page-canvas.ts`, `core/thumbnail.ts`, `core/viewer.css`, `core/thumbnails.css`, `ng/thumbnails.ts` | S9 and S10 |
| `core/config.ts`, `core/commands.ts`, `core/texts*.ts`, `core/icons.ts`, `ng/viewer.ts`, `ng/toolbar.*`, `public-api.ts` | The new names, S8 and S11. In `ng/viewer.ts` the defaults must be read before the models |
| `projects/wj-pdf/etc/wj-pdf.api.md`, the pages of the site, `docs/wj-pdf-plan.md` | The report, the documentation, and S9 as a decision |

## Tests

- **Unit:** the two new functions without a DOM (`places`, `text-addresses`), with hostile texts of 200,000 characters and a limit on the time; `place` and back at the start, in the space between two pages, at the end, on a page shorter than the window, turned; a jump that arrives late, one that ends near, one that is forgotten, one that does not move, `back()` during one; each row of the table of S4; the two addresses of S5 at the end of a line, an address in two columns; colours that are not colours, each of the two; each row of the table of S7, the hand on a link, on a note with a text selected, at an edge, with a tool of the notes, with a finger.
- **Contract, without our toolbar:** each row "done" and "read" of S12. A link and back, to the same place. "Automatic" chosen from the list. A place saved, the page loaded again, and the same place. An address in the text that opens a tab, one at the end of a line that must not, one under a link of the author. A drag of the hand. The colour of a pixel of the page, of a thumbnail, and of the sheet for print, in the three browsers, with `<base href>` and an address of the page that is not the base.
- **Contract, with the toolbar:** the two entries with the keyboard, and axe.
- **New fixture:** `addresses`.

## Order

1. S1 to S6, with their parts of S8, S11 and S12. `Part of #111`.
2. S7, S9 and S10, with the rest. `Closes #111`. It begins with **a trial of the filter in Safari**, in CI: with a `<base href>`, in a shadow root, and on the largest canvas that the engine makes. If it fails, the colours are made there with layers that blend with the page; if that fails too, `pageColors` does nothing in Safari, the developer is told, and the owner decides whether it goes out like that.

## Risks

- **The filter was tried in Safari only with a canvas in software.** On 2026-12-31, on the machines of GitHub: Safari 27.2 on macOS 15 has the exact colours, also in a shadow root, and scrolls as without the filter (p50 17 ms, p95 17 to 18). Canvases in the graphics card stay white on that virtual machine even without a filter, so nothing can be said of them; WebKit 27.2 of Playwright has them right on macOS and on Ubuntu. Chromium 161 is exact, Firefox 162 is within one unit of 255. A Mac of a person is still the last word. The address of the filter is only its name (`#…`), which CSS reads in the same document whatever the base is; in full it would break when the router of the app changes the address.
- **A filter over a large canvas costs memory** in the part of the browser that puts the page together. It was measured only on one machine and with five pages: the engine has fewer large ones in the window.
- **A guess can be wrong.** That is why it is off, and why the title shows the address. In a scanned page with invisible text, what is seen and what is written can differ, and nobody can tell from outside.
- **Links of the reader's own notes are not touched:** an address in a text note stays text.
