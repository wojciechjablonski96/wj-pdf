# Small things of reading: automatic zoom, back, the place, web addresses, the hand, the colours of the page

Status: draft. Issue #111, part of [the analysis of 0.4](51-print-forms-layouts.md), whose rules R1, R15, R16 and R21 are approved. This document says how they are built, and changes one detail: how the colours of the page are made (S9).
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
| An SVG filter of ours on the canvas element, with the same arithmetic: five large pages, 120 steps of scrolling | 16.7 ms for each frame, at most 16.8, with the filter and without it |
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

- *The space above the page is counted.* At the same zoom the way back is exact to the pixel. At another zoom it can be up to 16 px off.
- *At the end of the document* it is the last page and 1, also when a page before it is at the top of the window (D4).
- *It is `null` without a document that is ready*, so an app that saves each value never saves the start of a document that is not there yet.
- *It changes while the reader scrolls*, at most once for each scroll event, and a little when the zoom changes. The documentation shows how to save it with a delay.
- *Coming back.* `goTo()` before the document is ready waits for it, as today. The documentation says to read the saved place **before** the effect that saves: when the document becomes ready, `place` is at first its start.

**S3. `back()` goes to the place before the last jump.** A jump is a link of the page, an entry of the outline, a hit of the search, or `goTo()` with `remember: true`, for an app with links or an index of its own. A page asked for with the field, the thumbnails, the keys, `[(page)]` or `goTo()` alone is not one, and neither is a note.

- *The place is taken when the reader is moved*, not when the jump is asked for: until the page arrives the reader can still scroll. A jump that never arrives adds nothing.
- *A jump that does not move the window adds nothing.* This is so for a hit that is already in the middle, and for a link to where the reader is.
- *What is kept is the anchor*, not the `position` of S2, so another zoom or another width in between changes nothing. The rotation and the zoom themselves do not come back.
- *At most 50 places.* The oldest goes away. They are all forgotten when the document changes or closes.
- *`back()` is a move like the others*: it stops one that is on its way. It returns `false` when there is nowhere to go, and then it does not move.
- *The focus stays where it is*, unless it was in a page that leaves the DOM: then it goes to the scroller, as always.

**S4. A search is one jump.** The first hit that moves the reader adds the place. The next ones add nothing, also when the text of the search changes in between, because the bar searches while the reader types. The search begins again when its text is emptied, or after another jump, a `goTo()` or a `back()`.

**S5. `textLinks` makes links of the addresses written in the text.** Off by default: they are guesses of ours, not links of the author.

- *What is found:* what begins with `http://`, `https://`, `mailto:` or `www.` at the start of a word, and an email address, which becomes `mailto:`. `www.` gets `https://`. R16 names only the four beginnings; the email address is what a reader expects from `mailto`, and nothing new can be opened by it.
- *Where it ends:* at a blank, at `<`, `>`, a quote, or the punctuation of Chinese and Japanese. Then the punctuation at the end is dropped, and a closing bracket without its opening one.
- *At the end of a line* nobody can know whether the address goes on. It is never joined with the next line. When its last character says that it is not finished (`/`, `-`, `_`, `=`, `&`, `?`, `%`, `#`), and there is a next line, there is no link: half an address would open the wrong page.
- *The checks are those of all links* (D15): `safeAddress`, a new tab, `noopener noreferrer`. The title shows the address as the browser opens it, so a letter that only looks like another one is seen.
- *The links of the author win.* Where one of them covers the middle of a guess, there is no guess.
- *The time is linear* in the length of the text, for a hostile one too. The limit on the areas of a page is the one that links have.

**S6. The place of a guess comes from the letters in the DOM.** pdf.js gives text in pieces that are often a whole line, and the width of a part of one is known only to the browser. So the areas are measured on the text layer, once it is there, and kept in parts of the page as those of the author. They follow the zoom without being measured again. They are in the same layer, after those of the author and in the order of the text: keyboard, focus and styles are the same. A page that goes far loses them with the others.
Turning `textLinks` on or off changes the pages that are in the DOM at once.

**S7. The hand moves the document with the mouse.** With `pointerTool="hand"`, pressing the main button on a page or beside it and moving scrolls the document in both directions, and nothing is selected.

- *It takes a pen too, and never a finger*, which already scrolls.
- *A click is still a click.* Until the pointer has moved by 4 px, links and notes work as always. After that, the click at the end is dropped, and the browser does not drag the link away.
- *It keeps away* from the frame and the bar of a selected note, from fields, from the scroll bars, and from the other buttons of the mouse.
- *A tool of the notes wins.* While one is in use, the hand waits, and `pointerTool` keeps its value.
- *A text that is already selected stays selected*, and can be copied.
- *At an edge the document stops*, and moves again as soon as the pointer comes back, without the distance that was lost.
- The pointer is an open hand, and a closed one during the move. Any other value of `pointerTool` is `'text'`.

**S8. A default is a start or a rule.** `textLinks` and `pageColors` are inputs of the app only: an input that is not given, or is `undefined`, follows the default, also when it changes. `zoom` and `pointerTool` are models that the reader changes too: the default is only their first value, read when the viewer is made, and a later change of it does not move a reader. What the app gives to a viewer always wins.

**S9. The colours of the page are a filter of ours, not that of pdf.js.** R16 took `pageColors` from pdf.js; the names and the meaning stay, but the drawing stays that of the file and the browser colours it on the way to the screen.

- *Why:* it is the only way that works in Safari. It also keeps the render worker, and a change of colours is seen at once, with nothing drawn again.
- *The arithmetic is that of pdf.js:* the lightness of each point, as the eye sees it, chooses a colour between `foreground` for black and `background` for white. Pictures change too.
- *Where:* on pages and thumbnails, and on the paper that is seen before the drawing. **Print keeps the colours of the file**, and so do `getData()` and the download.
- *Wrong colours* give the colours of the file and tell the developer: one that the canvas does not take, or two that are the same. A colour that is partly transparent is taken over white.
- *The contrast is for the app to choose.* The documentation gives three pairs that are good to read, and an example with a button.
- Each drawing has the filter beside it, in the same root, so it works also in a shadow root and leaves with its page.

**S10. What is over the page stays readable.** The class `wj-pdf-coloured` on the viewer changes what multiplies the page:

- Highlights, the selection and the hits are laid over the page with a lower opacity, in place of multiplying it. The highlights keep their colours, by which readers sort them.
- Texts, drawings, pictures and signatures of the reader go through the same filter as the page: black ink on a dark page would not be seen. Their colours in the data, in the bar and in the file never change.
- The public CSS properties for these colours still win. The documentation says that who sets them should look at both.

**S11. The toolbar gets two entries in its menu** (R1): "Go back", which is not available while `canGoBack` is `false`, and "Hand tool", which is on or off. Both are commands, on by default. The second one is not shown where no pointer is fine, as on a phone. No key: `Alt+←` belongs to the browser. The colours and `textLinks` have no entry.

**S12. Each of the six things of R21, without our toolbar:**

| | `zoom="auto"` | Back | Place | `textLinks` | Hand | Colours |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Taken away | Another `zoom` | `commands.back` | Nothing is shown | `false` | `commands.pointerTool` | `null` |
| Done | `[(zoom)]` | `back()`, `goTo()` with `remember` | `goTo()` | The input | `[(pointerTool)]` | The input |
| Read | `zoom()`, `scale()` as today | `canGoBack` | `place` | The app sets it | `pointerTool()` | The app sets it |
| Kept | Value of the model | Not kept: it lives as long as the document | `{ page, position }` | By the app | Value of the model | By the app |
| Replaced | A list of the app | A button of the app | – | Links of the file stay | A button of the app | – |
| Set once | `defaults.zoom` | `provideWjPdf({ commands })` | – | `defaults` | `defaults` | `defaults` |

## Files

| File | What |
| :--- | :--- |
| `core/layout.ts`, `core/toolbar.ts` | S1 |
| `core/place.ts` | S2, and going back to an anchor |
| `core/places.ts` (new) | S3 and S4: the list, without the engine |
| `core/engine.ts` | Calls them where the reader is moved. It is long already: only calls, no rules |
| `core/text-addresses.ts` (new) | S5: from a text to addresses with their start and end |
| `core/text-links.ts` (new), `core/links.ts`, `core/mounted-page.ts` | S6 |
| `core/hand-tool.ts` (new) | S7 |
| `core/page-colors.ts` (new), `core/page-canvas.ts`, `core/viewer.css`, `core/thumbnails.css` | S9 and S10 |
| `core/config.ts`, `core/commands.ts`, `core/texts*.ts`, `core/icons.ts`, `ng/viewer.ts`, `ng/toolbar.*`, `public-api.ts` | The new names, S8 and S11 |

## Tests

- **Unit:** the two new functions without a DOM (`places`, `text-addresses`), with hostile texts of 200,000 characters and a limit on the time; `place` and back at the start, in the space between two pages, at the end, on a page shorter than the window, turned; a jump that arrives late, one that does not arrive, one that does not move; a search typed letter by letter; colours that are not colours; the hand on a link, on a note, at an edge, with a tool of the notes, with a finger.
- **Contract, without our toolbar:** each row "done" and "read" of S12. A link and back, exact to the pixel. A place saved, the page loaded again, and the same place. An address in the text that opens a tab, one at the end of a line that must not, one under a link of the author. A drag of the hand. The colour of a pixel of the page, of a thumbnail, and of the sheet for print, in the three browsers, with `<base href>` and an address of the page that is not the base.
- **Contract, with the toolbar:** the two entries with the keyboard, and axe.
- **New fixture:** `addresses`.

## Order

1. S1 to S6, with their parts of S8, S11 and S12. `Part of #111`.
2. S7, S9 and S10, with the rest. `Closes #111`.

## Risks

- **The filter in Safari was not tried.** SVG filters on elements are old there, but `url(#…)` with a `<base>` has had defects. If the contract test finds one, the address of the filter is written in full.
- **A filter over a large canvas costs memory** in the part of the browser that puts the page together. It was measured only on one machine and with five pages: the engine has fewer large ones in the window.
- **A guess can be wrong.** That is why it is off, and why the title shows the address.
- **Links of the reader's own notes are not touched:** an address in a text note stays text.
