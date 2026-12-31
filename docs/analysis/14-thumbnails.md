# Thumbnails and the side panel

Status: reviewed. Issue #14, step 14 of [the plan](../wj-pdf-plan.md). D1 to D18 are decisions of the plan, O those of [the outline](13-outline.md), N1 to N9 those of this document.

## Problem

A page is often known by how it looks: the one with the big table, the one with the signature. The reader of a long document has to scroll all of it to find that page.
And the side panel of [the approved mock](49-toolbar/later.png) has two tabs, of which only the outline exists.

## Goals and non-goals

- The reader sees all the pages, small, with their numbers, and goes to one with the mouse and with the keyboard alone. The page being read is marked.
- A document opens as quickly with the thumbnails as without. A page that arrives later does not wait for the end of a thumbnail.
- The side panel of the mock, with its two tabs.
- The app can draw thumbnails of its own from public members, and drives ours from outside (D18).
- Not here: the names that a file gives to its pages (i, ii, iii), which come in 0.4 for the toolbar too; pages selected, copied, moved and exported (0.4); more columns; right-to-left keys (step 17).

## What was measured

Chromium on the development machine, pdf.js 6.5.438. Medians of seven pages in the first table and of eleven in the second, in ms, with the render worker.

| What                                                              | `text.pdf` | `heavy.pdf` |
| :---------------------------------------------------------------- | ---------: | ----------: |
| The page, 953 px wide                                             |         17 |         370 |
| A thumbnail, 112 px wide, of a page that pdf.js does not keep     |         15 |         220 |
| The same, right after the page, whose operations pdf.js still has |         14 |         124 |

A page drawn when a thumbnail of **another** page has been going for a while:

| The thumbnail                    | `text.pdf` | `heavy.pdf` | `heavy.pdf`, no render worker |
| :------------------------------- | ---------: | ----------: | ----------------------------: |
| none                             |         13 |         392 |                           403 |
| cancelled after 5 ms             |         17 |         463 |                           498 |
| cancelled after 50 ms            |         12 |         499 |                           557 |
| cancelled after 120 ms           |         10 |         425 |                           544 |
| not cancelled, 50 ms on its way  |         14 |         605 |                           728 |

- **A thumbnail of a heavy page takes more than half the time of the page**, whatever its size: what costs is reading the page.
- **Cancelling helps, and is not free.** The page comes 35 to 155 ms later than alone, because the worker of pdf.js goes on for a moment, and 210 to 325 ms later if it waits. So a thumbnail must also not begin when a page is about to come.
- With text alone the differences are within the noise.
- **How it looks.** Drawn at its size, the text of a thumbnail is too heavy, and lines are lost. Drawn at double size and reduced by the CSS of the browser, it is good, at a pixel ratio of 1 and of 2, and as good as when we reduce it.

Not measured: Firefox and WebKit, which may reduce a picture in another way; a phone; a screen reader on the list.

## The parts

First pull request, the engine:

| Part                                        | Does                                                                                    |
| :------------------------------------------ | :-------------------------------------------------------------------------------------- |
| `core/thumbnail.ts`                         | One thumbnail in its host: when to ask for the page, when to draw                        |
| `core/thumbnails.ts`                        | All of them, and the pages that cannot be drawn                                         |
| `core/render-queue.ts`                      | A page interrupts a thumbnail (N3)                                                      |
| `core/page-canvas.ts`                       | `cleanup()` only when nobody else has the page                                          |
| `core/engine.ts`, `ng/viewer.ts`            | `pageSize()` and `drawThumbnail()`                                                      |
| `core/viewer.css`                           | The sheet of a thumbnail, and how it turns                                              |
| `e2e/bench/bench.mjs`, `e2e/hosts/angular/` | The bench, with thumbnails made by the host                                             |

Second pull request, the components:

| Part                                         | Does                                                                                                  |
| :------------------------------------------- | :---------------------------------------------------------------------------------------------------- |
| `core/thumbnail-list.ts`                     | The rules of the list without a framework: which rows exist, where, the keys, the row in use           |
| `core/scroll-into.ts`                        | Brings a row into the window of its list; the outline uses it too                                     |
| `core/thumbnails.css`, `core/side-panel.css` | The look                                                                                              |
| `ng/thumbnails.ts`, `ng/side-panel.ts`       | `<wj-pdf-thumbnails>` and `<wj-pdf-side-panel>`, each with its template                               |
| `core/texts*.ts`, `core/icons.ts`            | The texts, the two icons of the tabs                                                                  |
| `core/commands.ts`                           | The comment of `sidePanel`                                                                            |
| `e2e/`, the examples, the site, `etc/`       | Inputs of the host, contract tests, an example and its page, the reference and the report of the API  |

These say that there are no thumbnails, and change: `projects/wj-pdf/README.md`, and `index.mdx` and `start/limits.md` of the site.

## Decisions

### N1. The public API of the viewer

```ts
/** The size of a page, from 1, at 100 %, as the reader sees it. `null` when there is no such page. */
pageSize(page: number): WjPdfPageSize | null;

/** Keeps a small drawing of a page, from 1, in an element of the app. Returns what takes it away. */
drawThumbnail(page: number, host: HTMLElement): () => void;
```

- `WjPdfPageSize` is `{ readonly width: number; readonly height: number }`, in CSS pixels.
- **Two methods and no object**, unlike `search` and `outline`: there is no state to follow, and nothing to start.
- `pageSize` reads a signal, so a template follows it, and `rotation` with it. Until a page arrives, it is the size of page 1, as in the viewer (D4). In React and Vue the wrapper exposes it as its other readable members.
- `drawThumbnail` fills the host, to which the app gives the shape of `pageSize`. It follows the size of the host: without a size nothing is asked, and when the host needs a larger drawing it is made again, 150 ms after the last change, with the old one in view. A turn may need it too.
- It lasts until its function is called, through other documents, other screens, and a viewer that goes and comes back. Without a document the host is empty. A page that does not exist gives an empty host. Calling the function twice, or after the viewer is destroyed, does nothing.
- It follows the pixel ratio of the screen, and not the zoom.
- The number is a position in the document. If one day pages can be moved, the host shows the page that is there now. A third argument, for options, stays free.
- The canvas is `aria-hidden`: the app names the page.

### N2. One small drawing for each host

- A thumbnail is a `PageCanvas` with the kind `thumbnail`: **at double the size** that the host needs, reduced by the browser, at most 1 megapixel, without the frames of an unfinished drawing. It turns with CSS, as the pages do (D16).
- **No copy of the page and nothing kept**, although a copy takes some ms and a drawing up to 220. The viewer has the drawings of three or four pages; whoever reads forward sees the thumbnail before the page; a copy may show notes and forms, which come later, when a thumbnail does not. If the bench or the use asks for them, they are added behind the same two methods.
- **The page is asked for 100 ms after the host has a size**, out of the queue, so that rows that only pass by ask for nothing, and a slow network does not stop the queue. The same pause lets the first pages of a new document go first. It has 30 seconds, as those of the viewer.
- **The size of the page goes to the viewer too** (`keepSize`), which keeps its place (D4). Without it, a landscape page that nobody has read would be stretched. The height of the document in the viewer may so change while the reader looks at the thumbnails, as it does when pages arrive.
- **`cleanup()` of pdf.js only when the viewer does not have the page mounted near the window.** The two share one `PDFPageProxy`. The check is made at each end: drawn and removed, cancelled, failed. When the viewer leaves the page, it cleans, and pdf.js puts it off while a thumbnail is being drawn.
- **A page that fails is remembered** until the document is closed, so it does not cost 30 seconds each time its row comes back. Its host gets the class `wj-pdf-thumbnail-failed`, which shows a grey paper with a line across. There is a `warn` through `withoutSecrets`; `pageFailed` is not told, since it is about the pages that are read.
- What arrives after another document has been opened is thrown away: page, size and drawing.

### N3. A page interrupts a thumbnail

- When a job of another kind arrives, or a page is on its way (`expect()`), and a thumbnail is being drawn, the thumbnail is cancelled, and goes back among those that wait. The queue knows for each job if it was interrupted, removed or finished: only one that was interrupted, and is neither of the others, goes back.
- **No thumbnail begins while a page is on its way** (`expect()`). The end of an expectation calls `next()`, because no job may follow it.
- `rest()`, with which the search waits for the pages, ends when no page and no text is waiting, being drawn or expected. Thumbnails do not count.
- A thumbnail that is always interrupted comes when the reader stops: this is what we want. The limit of 30 seconds begins again each time.
- Among thumbnails the order is that of D5. In the list the row above the window may be drawn before those in it: one row, so it is accepted.
- The text of a page is read when the page is drawn, out of the queue, so a thumbnail may delay it. The bench reports by how much.

### N4. A list where all the rows are the same

- **All the rows have the same height**: a box with the shape of page 1, plus the number under it. A page of another shape is made smaller, with its own shape, in the middle of the box. The box is never higher than twice its width, nor lower than half.
- So a row is found by arithmetic, and nothing in the list moves when the true size of a page arrives. Rows with their own heights would need the whole work of D4 again. A document that mixes sizes shows some empty space: this is the price.
- **The width of the box is a CSS property, `--wj-pdf-thumbnail-width`**, 110 px, never more than the list. No input: it is a matter of look, as the width of the panel.
- **The height of a row is measured** on a row that exists, with a `ResizeObserver`: the number follows the font of the app and the spacing that the reader wants. Until the first one is measured there is only that one.
- In the DOM there are the rows in the window, one on each side, and the one of the `Tab` stop, wherever it is. The latter is not drawn when it is out of the window.
- When the height of the rows changes, the row at the top stays the same, or the marked one stays in the window if it was in it.
- **The rows give no height to the list** (`contain: size`). Without a height from the app it would be as high as all of them, and it would draw the whole document.
- Browsers limit the height of an element, Firefox to about 17 million pixels: 90,000 pages of A4 at 110 px. Beyond it the last rows cannot be reached there by scrolling. The viewer itself has this limit much earlier.

### N5. The mark, and how the list follows

- The row of `viewer.page()` has `aria-current="page"`, on the element that gets the focus. It has a background and a border around the paper. The focus has a ring around the whole row, so the two are never the same, also with forced colours.
- When the page changes, the list scrolls only as much as needed to show the whole row. **Not while the pointer is over it**: it does so when the pointer leaves, as in O3. It moves its own scroll, at once, also when the app asks for smooth scrolling.
- With another document, another viewer, and each time the list is seen again, it shows the marked row.

### N6. The list and the keyboard

- **`role="listbox"`, with an `option` for each row**, named "Page 3", with `aria-setsize` and `aria-posinset`. A screen reader then leaves the arrows to the list, and says how many pages there are although few are in the DOM. A `list` of buttons gives neither.
- Nothing is selected, as in the tree of the outline: `aria-current` says where the reader is, and `aria-selected` stays free for the pages that will be selected in 0.4.
- One stop of `Tab`: the row in use, or the marked one if none was used.

| Key                    | Does                                                            |
| :--------------------- | :-------------------------------------------------------------- |
| Down, Up               | the next row, the previous one                                  |
| `Page Down`, `Page Up` | as many whole rows as are in the window, at least one           |
| `Home`, `End`          | the first row, the last one                                     |
| `Enter`, `Space`       | goes to the start of the page, `goTo`                           |

- All of them stop at the ends. Keys and clicks with `Ctrl`, `Alt`, `Meta` or `Shift` do nothing here.
- The focus stays on the row, as in O5. When it goes to a row that is not in the DOM, the old one stays until the new one has it. All the rows come from one array, in order, each with its page as key.
- A new document, or another viewer, forgets the row in use. If the focus was in the list, it goes to the new `Tab` stop, or to the element of the component while there is none.

### N7. The side panel

```html
<wj-pdf-toolbar [viewer]="viewer" [commands]="{ sidePanel: true }" [(sidePanelOpen)]="isOpen" />
<div class="row">
  @if (isOpen()) {
    <wj-pdf-side-panel [viewer]="viewer" [(tab)]="tab" />
  }
  <wj-pdf-viewer #viewer [src]="src()" />
</div>
```

```ts
type WjPdfSidePanelTab = 'thumbnails' | 'outline';

readonly viewer = input.required<WjPdfViewer>();
/** The tabs there are, in this order. */
readonly tabs = input<readonly WjPdfSidePanelTab[]>(['thumbnails', 'outline']);
readonly tab = model<WjPdfSidePanelTab>('thumbnails');
readonly openEntries = model<ReadonlySet<WjPdfOutlineEntry> | null>(null);
```

- **A component of its own**, and not a part of the toolbar: an app may want the panel without our toolbar, or a panel of its own with our two lists in it, which stay public. Our panel downloads both lists, whatever `tabs` says; an app that wants one alone uses the list.
- `tabs` lets the app take one away, as `commands` does in the toolbar. With one, there are no tabs and no roles of tabs. With none, the panel is empty. A `tab` that is not in `tabs` shows the first one, and the model is left alone.
- **Notes (0.3), attachments and layers of the file (0.4) will be other names.** From 1.0, the type may grow in a minor version, and the default of `tabs` may not: an app that only updates sees the same panel. An app that must have a tab of its own makes its panel.
- Two buttons with an icon, as in the mock, 32 px each, with a name and a tooltip, in a `role="tablist"` with a name. The `tabpanel` is named by its tab, and gets `tabindex="0"` when nothing in it can have the focus. The ids are different for each panel.
- Left, Right, `Home` and `End` move between the tabs, go round at the ends, and choose at once.
- If the app changes `tab` while the focus is in the content, or takes away the tab that has it, the focus goes to the button of the tab that is shown. Without buttons it goes to the panel.
- **The tab that is not chosen stays in the DOM, with `hidden`**, so the open branches remain. By O7 and N8, a list that is not seen reads and draws nothing.
- The width is 240 px, as that of the outline, and any rule of the app wins over it. In the panel the lists are as wide as it is, and have no border of their own.

### N8. Nothing for who does not see it

`[hidden]` or `@if`, as in O7. Without a size, the list has no rows in the DOM, so nothing is asked or drawn. `core/thumbnail.ts` is in the engine and must stay small; the lists, the panel and their styles come only with the components, and the test on the code of the app gets their names.

### N9. Look and texts

- The colours are the `--wj-pdf-panel-*` of O8. The paper has the border, the round corners and the shadow of the pages, from the same `--wj-pdf-page-*`. The chosen tab has a line under its icon too, so that it does not depend on a background alone. The width of a thumbnail is `--wj-pdf-thumbnail-width`, 110 px. With forced colours the mark is a `Highlight` border around the paper, and the focus a ring around the row.
- A row that waits is a white paper with its number: no moving picture for each one.
- New texts. The numbers are already written for the reader, as in the others:

| Name         | English            | Italian              |
| :----------- | :----------------- | :------------------- |
| `thumbnails` | Pages              | Pagine               |
| `thumbnail`  | `Page ${page}`     | `Pagina ${page}`     |

  The name of the tabs is `sidePanel`, that of the outline is `outline`.

## Hostile and very large files

- 100,000 pages: the rows are found by arithmetic, and only the ones near the window exist.
- A page made on purpose to be slow costs its 30 seconds once, and the pages interrupt it.
- A page 1 px wide and 14,000 high is limited by the box, and by the megapixel of N2.
- Nothing of the file becomes text or HTML here.

## Alternatives considered

| Alternative                                                    | Why not                                                                                      |
| :------------------------------------------------------------- | :------------------------------------------------------------------------------------------- |
| Copy the page when the viewer has it, and keep the pictures    | N2: seldom of use, and three more parts. It can come later                                    |
| Only copies of the pages, as they are read                     | The pages never read, which are those that one looks for, would be white                     |
| A second worker for the thumbnails                             | It would open the document twice, with twice the memory and the requests                     |
| A `viewer.thumbnails` that gives images or their addresses     | The app would have to free them, and making a PNG takes time                                 |
| A `grid` with one column                                       | More roles for the same thing; of use only with buttons inside the rows                      |
| All the rows in the DOM, with `content-visibility`             | 100,000 of them: 20,000 of the outline already took 340 ms (O6)                              |
| The panel inside the viewer, opened by the engine              | Against D12, and the app could not put it on the other side                                  |
| Load the outline to hide its tab when there is none            | Requests for something that nobody asked for (O1)                                            |

## Tests

- **Units, `render-queue`.** A page interrupts a thumbnail, which is drawn after; removed while it is interrupted; finished in the same moment; nothing begins while a page is expected, and it does when the expectation ends without a job; `rest()` with thumbnails.
- **Units, `thumbnail` and engine.** No size, a size that comes, a larger one, a turn; a host that passes by; the page of the viewer is not cleaned; a landscape page never read; a page that fails is asked once; the document closed at each moment; `pageSize` before the document, turned, with a late size.
- **Units, `thumbnail-list` and components.** The rows by the place; each key; the row in use out of the window; the pointer over the list; another viewer; `hidden`; the tabs with two, one, none, and an unknown one.
- **Contract, `thumbnails.spec.ts`.** 500 pages with less than 20 rows; the mark follows the scroll; a click and `Enter`; the picture is that of its page, and turns; the focus after `End` and after a new document; the tabs with the keyboard; forced colours; the bundle. The tests of the outline open the panel on its tab.
- **Bench, `npm run bench -- thumbnails`.** First ink of the viewer, looked for in `.wj-pdf-page`, with and without a column of thumbnails that is there from the start, in a window wider by that column: 15 runs each, in turn, on three documents, with and without the render worker. The limit is 10 %. Reported without a limit: a jump to a far page while thumbnails are drawn, the text of the first page, the frames of the scroll.
- **By hand, in step 15:** NVDA and VoiceOver on the list, with those of the document. If they contradict N6, it changes there, before 0.2.

Measured on 30 December 2026 in Chromium on Windows, medians of 15 runs, six thumbnails of 110 px beside the viewer. The ratio is with the thumbnails against without:

| Document    | Render worker | First ink | Text of the first page | Jump to a far page | Frame p95 of a scroll |
| :---------- | :------------ | :-------- | :--------------------- | :----------------- | :-------------------- |
| `heavy.pdf` | on            | 1.02      | 1.00                   | 0.95               | 0.99                  |
| `heavy.pdf` | off           | 1.06      | 1.07                   | 1.06               | 1.00                  |
| `text.pdf`  | on            | 0.95      | 0.99                   | 1.08               | 1.00                  |
| `text.pdf`  | off           | 1.00      | 1.00                   | 0.97               | 0.99                  |
| `mixed.pdf` | on            | 0.92      | 0.93                   | 0.95               | 0.99                  |
| `mixed.pdf` | off           | 1.05      | 1.05                   | 1.00               | 1.00                  |

The first ink is within its limit of 1.10 everywhere. The other three have no limit.

Measured again on 31 December 2026, on the same machine, with `<wj-pdf-side-panel>` open from the start instead of the thumbnails of the host:

| Document    | Render worker | First ink | Text of the first page | Jump to a far page | Frame p95 of a scroll |
| :---------- | :------------ | :-------- | :--------------------- | :----------------- | :-------------------- |
| `heavy.pdf` | on            | 1.03      | 1.03                   | 1.10               | 1.01                  |
| `heavy.pdf` | off           | 1.08      | 1.08                   | 0.97               | 1.00                  |
| `text.pdf`  | on            | 1.00      | 1.09                   | 0.73               | 1.01                  |
| `text.pdf`  | off           | 1.07      | 1.08                   | 1.15               | 1.00                  |
| `mixed.pdf` | on            | 1.08      | 1.10                   | 0.95               | 1.01                  |
| `mixed.pdf` | off           | 1.08      | 1.08                   | 1.06               | 1.01                  |

The first ink is within the limit again, and closer to it: on the light documents 7 or 8 % is 10 to 16 ms. An earlier run ended when a page of the browser crashed, after three of the six rows (1.00, 0.95 and 1.09). It happened around the end of the time given to the command, and not again in the whole run; the cause was not looked for.

## Order of the work

1. Queue, `pageSize()` and `drawThumbnail()`, with the bench on thumbnails made by the host. `Part of #14`.
2. The list and the panel, with the example, the page of the site and the reference. The bench again, with the panel. `Closes #14`. A picture for the owner.

## What changes in the plan

- Step 14: the files above, `pageSize()` and `drawThumbnail()`, `<wj-pdf-side-panel>`.
- D5 gets: a page interrupts a thumbnail, which is drawn again later, and no thumbnail begins while a page is on its way.
- D8 gets: a thumbnail cleans the page only if the viewer does not have it.
- D11 gets: the search does not wait for thumbnails.
- D12 gets the side panel in its list.
- Step 15 gets the list among what is tried with NVDA and VoiceOver. Step 17 gets the keys Left and Right of the tabs.
