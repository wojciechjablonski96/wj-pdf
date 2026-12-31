# Accessibility

Status: reviewed with egm on 2026-12-31 and corrected. Issue #15, step 15 of [the plan](../wj-pdf-plan.md). D1 to D18 are decisions of the plan, T those of
[the text layer](8-text-layer.md), K those of [the links](9-links.md), O those of [the outline](13-outline.md), N those of [the thumbnails](14-thumbnails.md), A1 to A10 those of this document.

## Problem

The toolbar, the outline and the thumbnails have names, roles and keys. The document itself, which is what people come to read, has none:

- a screen reader finds a scrolling box without a name, and in it pieces of text with no sign of where a page begins, what is a heading, and what a picture shows;
- the keyboard reaches it in some browsers only, and loses its place after a link is followed;
- `Ctrl+A` selects the whole app, and copies only the few pages that are in the DOM.

## Goals and non-goals

- The document and its pages have names, and the app can change them.
- Everything can be done with the keyboard alone, in the three browsers, and `Tab` goes on from where the reader is.
- The headings, lists, tables and descriptions of pictures that a file declares reach the screen reader.
- `Ctrl+A` in the viewer, then a copy, gives the text of the whole document.
- Nothing changes for who opens a document: neither the time of its first page nor the selection of its text.
- Not here: guessing headings in a file that declares none; formulas read as mathematics; pictures described by a model (excluded for good); right-to-left (step 17);
  the release, which waits for the finished viewer.

## What was measured

Chromium on the development machine, axe-core 4.14.1, pdf.js 6.5.438.

**axe on the examples**, light and dark, with the pages, each tab of the side panel, the search and the menu. It finds nothing wrong in the library. What it reports is about
the page of the example (no heading of the first level), and `skip-link` on links such as `#page=3`, which it takes for links that skip the menus of a site. axe cannot
compute the contrast of a text over a drawing, and does not look at edges and rings. By our own computation:

| What                                                     | Light | Dark | WCAG asks |
| :------------------------------------------------------- | ----: | ---: | --------: |
| Text on the toolbar, and on an active row                |  13.3 |  7.9 |       4.5 |
| Ring of the focus on the toolbar, a panel and the window |   5.0 |  5.1 |         3 |
| Scrollbar                                                |   3.2 |  3.5 |         3 |
| **Edge of the field of the page and of the list of zooms** | 1.5 |  1.6 |         3 |
| **Background of the button of an open panel**            |   1.2 |  1.5 |         3 |
| **Ring of the window, where a wide page is under it**    |   6.5 |  1.8 |         3 |

The chosen tab, the current entry of the outline and the pressed switches of the search have a line in the colour of the text, and the current thumbnail has a ring.

**The scroller with `tabindex="0"`.** A click on the text gives it the focus without a ring; `PageDown`, `Home` and `End` work without code of ours, up to the end of
the document. At a scroll of 2,200 px, `Tab` went to the first link in the DOM, 580 px above the window, and took the reader back.

**The structure of a tagged file**, in a prototype: headings, nested lists, a table with its headers and the description of a picture appear in the accessibility tree of
Chromium, in the order of the document, and the elements of the text do not move. For each page:

| What                                             |            Time |
| :----------------------------------------------- | --------------: |
| The text, as today                               |          3.5 ms |
| The text with its marks, which tell what is what |          3.6 ms |
| The structure, tagged file of 120 pages          |          0.4 ms |
| The structure, file without tags                 | 0.04 ms at most |

The pieces and the text are the same with and without the marks in the eight files tried, all made by Chromium or by our generator. By the code of pdf.js they can differ only when
a mark is left open at the end of a block of text.

**A copy whose text comes later**: `navigator.clipboard.write()` called in the `copy` event, with a promise, works after 9 seconds without any permission.

**Not measured**: Firefox and WebKit, which only CI can run; any real screen reader; files tagged by Word, InDesign or LibreOffice; a phone.

## Decisions

### A1. Names

- The scroller is `role="region"`, with the new input `label` of the viewer or, when it is empty, the text `document`, "PDF document". Two viewers on a page need two labels.
- Each page is `role="region"`, named "Page 3 of 120" (text `documentPage`). A region, and not a group: screen readers have a key that goes from one region to the next.
  Those near the window are few; a long selection keeps up to 50.
- A link inside the document without a name in the file is "Page 4" (text `linkToPage`), and no longer "4". It is written when the link is made: a change of language
  reaches those that come after it. All the other names change at once.
- The template of each framework writes the names of what it renders: the scroller, the hosts of the pages, the line of A5. The engine writes only what it makes, the links: it
  gets `linkToPage: (page: number) => string` with its inputs. The numbers are written as in the language of the app, as in the toolbar.

### A2. The keyboard in the document

- The scroller always has `tabindex="0"`. The browser then scrolls it with the arrows, the space bar, `Page Up`, `Page Down`, `Home` and `End`. No key of ours replaces them.
  The engine sets it, so that every framework has it.
- `FocusKeeper` gives it the focus when a page leaves with what had it, as today, and no longer adds and removes a `tabindex`.
- It is one more stop of `Tab` in every app. It is the only way to scroll without a mouse in WebKit, and in the other two it exists already when a page has no links.

### A3. After a link is followed

The focus goes to the page where the link leads: the screen reader says "Page 30 of 120" and goes on from there, and so does `Tab`.

- **Only for a link in a page.** After an entry of the outline or a thumbnail the focus stays in the list, as decided there (O, N6). One `Tab` leaves the list, and the next stop is
  the document.
- It is asked after the move, and never scrolls (`preventScroll`): the link may lead to the middle of the page, and the place is ours (D4). If the page is in the DOM it is done at once;
  if not, after the render that brings it, before `FocusKeeper` looks for what has left.
- Another move, another document, or a focus that is by then outside the pages, forgets it.
- The page has a `tabindex="-1"` only while it has the focus. With one from the start, each click on its text would give it the focus, and the focus keeps a page in the DOM.
- The ring is that of the window, which is always in sight. One around the page could be all outside of it, when the page is zoomed.

### A4. `Tab` between the links

From the scroller, `Tab` goes to the first link that is in the window or after it. The links above the window are taken out of the order for that one key, and put back when the
focus has moved, or 100 ms later. `Option+Tab` does the same: Safari on a Mac wants it to reach the links. From a page (A3) the scroller gets the focus first, so that a reader who has scrolled back does not miss the links in view.
From a link, and with `Shift`, the browser decides, and the order is that of the pages.

**After the last link in the DOM, `Tab` leaves the viewer**, also when a far page has more. To know where the next one is, we would have to read all the pages between, and
a reader who wants to leave the viewer could not. Who follows the links one by one brings the next pages in the DOM while going.

### A5. A page that cannot be drawn says so

Today it is a white paper, for everybody. It gets a line in the middle, "This page cannot be shown" (text `pageNotShown`).

- It is there while the last attempt has failed **and no drawing is in view**: after a zoom that fails, the old drawing stays and can be read. A new attempt takes it away.
- The engine tells which pages they are, in a signal, and the template writes the line in the host: not in the sheet, which turns with the page. It cannot be selected.
- The text of such a page, when there is one, is read after it.
- The output `pageFailed` stays as it is, once for each page. An app that shows its own message gives an empty text, and there is no line.

### A6. Edges and rings

- The field of the page and the list of zooms get their own variable, `--wj-pdf-toolbar-field-border-color`, `#85858f` and `#82828e`: 3.5 and 3.7. In the Material theme it is
  the colour of the outline of its fields. The edges of the menu, of the bars and of the panels only decorate, and stay light.
- The button of an open panel, and that of the open menu, get the line that the chosen tab has.
- The ring of the window gets a second line inside, in the colour of the background of the window: over white paper in the dark, one of the two is always seen.

### A7. The structure that the file declares

`core/struct-tree.ts` makes, for each page that has one, a tree of empty elements with roles, beside the text. Each leaf takes its pieces of text with `aria-owns`, as the viewer of
Mozilla does. **The elements of the text stay where they are**: the selection, the copy and the marks of the search work on a flat list of pieces, and go on as they are.

1. The text layer asks pdf.js for the text with its marks (`includeMarkedContent`), and removes the marks from the stream before the `TextLayer` of pdf.js sees them. **Every chunk is
   passed on, with its `styles` and its `lang`, also when nothing else is left in it**: a style is sent once. The search reads in the same way, so that its pieces are the same whatever the file does.
2. Marks are one inside the other. A piece belongs to the innermost one whose id is in the tree. It is decoration when any of those open is an `Artifact`.
3. The tree is asked for with `page.getStructTree()` when the stream had a mark with an id, also without text: a scan with a description is a picture and nothing else. It is asked
   after the drawing, the text and the links of the page, and nothing waits for it. A file without tags pays nothing more.
4. Parts of the tree with nothing of this page are removed first: pdf.js gives the whole of a table or a list on each page that it crosses. The empty cells of a row that has something stay.
5. The pieces that are owned get an `id` made by us, with a number for each viewer (those of pdf.js are the same in two viewers of one document), and lose the `role="presentation"` of pdf.js.
6. The tree goes before the text in the sheet. What it does not own is read after it: a file tagged in part loses nothing.

| In the file                                  | Role                                                                            |
| :------------------------------------------- | :------------------------------------------------------------------------------ |
| `H1` to `H6`, `H`, `Title`                   | `heading`, with its level; `H` is 2, and `Title` is 1                           |
| `P`                                          | `paragraph`                                                                     |
| `L`, `LI`                                    | `list`, `listitem`, only one inside the other                                   |
| `Table`, `THead` `TBody` `TFoot`, `TR`       | `table`, `rowgroup`, `row`, only one inside the other                           |
| `Caption`                                    | `caption`, in a table or a figure                                               |
| `TH`, `TD`                                   | `rowheader` or `columnheader`, by its `Scope` or, without one, by whether it is in a `TBody`; `cell`; spans up to 1,000 |
| `Figure`, `Formula`                          | `img` with the description; with text in it too, a `figure` with an empty `img` and then the text |
| `BlockQuote`, `Code`, `Note`, `Em`, `Strong` | `blockquote`, `code`, `note`, `emphasis`, `strong`                              |
| `Link`                                       | A8                                                                              |
| Anything else                                | none: its children take its place                                               |

**A description counts only for `Figure` and `Formula`.** pdf.js gives in the same field the text that replaces a word (`ActualText`), for any role: a heading with one would become a
picture. A blank one is none.

A role in the wrong place, such as a cell without a row, is left out and its text stays: a broken table confuses more than none. Decoration, such as a number at the foot of each page, is
hidden from screen readers, as in the viewer of Mozilla, and only on pages whose tree owns something.

**No option turns it off.** It is what the file says, it is not seen, and it costs nothing to who has no tags.

### A8. Links inside the structure

Today the links of a page come after all its text. In a tagged file a `Link` names its annotation, so the tree owns the `<a>` in its place in the sentence. The text of the `Link` is
hidden only when, without its spaces, it is the name of the `<a>`; if they differ, both are read: twice is better than never. The links and the text arrive in either order, and
links leave when a page is far (K5): `core/structure-layer.ts` is told of both, and shows the text again when its link goes. A `Link` with several annotations, or with one that we do not
show, keeps its text, and its `<a>`, if any, stay after the text, as all those of a file without tags.

### A9. Language

A screen reader takes the language from the parents in the DOM, and does not follow `aria-owns`. So the language of the document goes on the text layer and on the root of the tree,
and that of a part on its element and on each piece that it owns, and on a link that says the same text. Never on what we say ourselves. A document that says none has an empty one
on its text: pdf.js measures the letters so, and those of the language of the app could be wider. The value is used only when `Intl.getCanonicalLocales()` accepts it; it throws on the others.
A browser chooses the letters by the language too: a piece said to be in Japanese or Arabic would become wider or narrower than its drawing. So the pieces in another language than the
document are measured before and after, and their `--scale-x` corrected; all together, with two layouts. pdf.js measures the others with letters of the language of the document.

### A10. `Ctrl+A` and the copy of the whole document

- `Ctrl+A`, or `Cmd+A` on a Mac, with the focus in the viewer selects from the start to the end of our scroller, and nothing of the app. In a field that the app put there it does what
  it does everywhere. `viewer.selectAll()` does the same for the app (D18).
- **The whole** is that selection only: from (scroller, 0) to (scroller, its last child). Any other one with an end outside the pages is what it is today; also this one, once `Shift` has changed it.
- For the whole, **no page is kept in the DOM**: its ends are in none, and those that come later are born selected. The pages to copy are all of them, without the limit of 50. So "which
  pages to keep" and "which pages to copy", one function today, become two.
- **The copy.** The event always gets the text of the pages in the DOM, at once. If some are missing, the same handler calls `clipboard.write()` with a promise, whose text takes the place
  of the first when it is ready: 500 pages take about two seconds. When the browser has no clipboard (an app without HTTPS) or refuses, the first one stays.
- The text is read with `readPage`, as when a page is copied today, one page at a time, and waits for the drawings as the search does. A page that fails, or takes more than 30 seconds, is skipped
  and counted. The other limits are those of the search: 200,000 characters a page, 30 million in all.
- **The reader is told**, by the pointer and by a `role="status"` in the viewer: copying, copied, copied without so many pages.
- It stops when the document is closed, when the viewer goes away, with a second copy, and with a `copy` or `cut` anywhere in the app. What the app writes in the clipboard by code, and a copy
  in another program, cannot be seen: it also stops when the window loses the focus, and the first text stays.
- Decided while it was written: after two pages in a row that did not come in time the reading ends, and the rest is counted, or a stuck file would keep the reader for hours. The text that
  is read takes the place of the first only when it is longer. A page of which only a part was read counts among those without their text.

## Texts

| Key            | English                             | Italian                                 |
| :------------- | :---------------------------------- | :-------------------------------------- |
| `document`     | PDF document                        | Documento PDF                           |
| `documentPage` | Page 3 of 120                       | Pagina 3 di 120                         |
| `linkToPage`   | Page 4                              | Pagina 4                                |
| `pageNotShown` | This page cannot be shown           | Questa pagina non può essere mostrata   |
| `copying`      | Copying                             | Copia in corso                          |
| `copied`       | Copied                              | Copiato                                 |
| `copiedPart`   | Copied. Pages without their text: 3 | Copiato. Pagine senza il loro testo: 3  |

## Hostile and very large files

- **The size of the tree.** pdf.js limits its depth to 40, not its elements: a file of a few KB, whose elements are each twice in their parent, can keep the worker busy for ever. No other page
  of that document would then arrive. We cannot stop it from outside. A file can do the same today with its drawings, and what it blocks is only its own worker (one for each document). So: the
  tree is asked for last, **after one that did not come in 30 seconds no other is asked for in that document**, and a test keeps the case. The app sees `pageFailed` for the pages that
  follow, and closing the document ends the worker.
- **The page.** The same file with fewer levels ends in time, and 2.5 KB give 800,000 elements. They pass from the worker to the page of the app, about a second for each million, and we cannot
  stop that. We read 200,000 at most, and then no other tree is asked for in that document. The time counts also when the page has left meanwhile.
- **Ours** stops at 5,000 elements a page, after the empty parts are removed, and at 100,000 marks in the text: over either, that page has no tree and its text is as today. Our code does not call itself.
  The marks over the limit still arrive, in parts, within the time of the text.
- **Texts of the file** (descriptions, languages) go only in attributes, never in HTML. A description is cut at 1,000 characters.
- **Names**: a role comes from the table above, never from the file. The ids of the file are only keys of a `Map`. When two elements claim one id, its pieces stay without an owner: a form
  in the page has numbers of its own, and a heading could take its text.
- **Lies**: a description can say what the picture does not show. It is so in any viewer. A text can be marked as decoration, and is then not read. On the page itself nothing changes.

## Limits, to be written in the documentation

- A screen reader finds the pages near the window, not the whole document. The outline, the thumbnails and the field of the page lead to the others.
- After a link it starts from the top of the page, not from the point where the link leads.
- Without tags there are no headings and no descriptions. The order is that in which the file writes its text.
- The links of a page come after its drawing: a `Tab` before that goes past them.
- In Safari `Tab` skips links until the reader turns them on in its settings.
- "Select all" in the menu of the browser, or on a phone, selects the whole app, as today.

## The parts

Three pull requests.

1. **Names and keyboard** (A1 to A6): `ng/viewer.*`, `core/engine.ts`, `core/focus-keeper.ts`, `core/tab-order.ts` (A4), `core/links.ts`, `core/mounted-page.ts`, `core/texts*.ts`, the styles
   and the Material theme. With axe in the contract tests: `@axe-core/playwright`, a development dependency.
2. **Structure** (A7 to A9): `core/marked-text.ts`, which reads the text of a page for the layer and for the search; `core/struct-tree.ts`, from the tree of pdf.js to ours, without
   the DOM; `core/structure-layer.ts`, which puts it in the page with its links; `core/text-layer.ts`, `core/page-text.ts`, `core/links.ts`.
3. **The whole text** (A10): `core/whole-copy.ts`, `core/selection.ts`, `core/selected-pages.ts`.

Each one updates the report of the API, `reference.md` and the pages of the site. The first adds a page on accessibility to the site, instead of the `docs/accessibility.md` of the plan.

## Tests

- **Fixture**: `tagged.pdf`, printed by Chromium with headings, a list in a list, a table, a picture with a description, a paragraph in Italian, a link to the web and one inside; a table over
  many pages; elements that are twice in their parent. What Chromium never writes, such as a cell without a row or an `ActualText`, are objects given to `struct-tree.ts` in its unit tests.
- **Contract, `a11y.spec.ts`**, three browsers: axe on the pages, the outline, the thumbnails, the search and the menu, light and dark, without its rule `skip-link` (the links of a document lead
  to a page, not to an element); the keyboard alone from the toolbar to the panel, the document, a link, the page it leads to and the next link; a link to the middle of a page keeps
  its place; a page that failed. axe must first be seen to fail, with a name removed.
- **`toMatchAriaSnapshot` of the tagged page** checks our markup: Playwright computes the tree by itself. Only in Chromium the real one is read too.
- **Copy**: 120 pages, with `navigator.clipboard.write` replaced in the page; a write that is refused; a document closed meanwhile; a second copy; a page that cannot be read. In CI, that in
  Firefox and WebKit the text of the event does not win over the one that comes later.
- **Existing tests that change**: `links.spec.ts`, "follows a link with Enter" (the focus is on the page) and "Tab reaches a document without links" (in WebKit too);
  `engine-links.spec.ts`, those on the focus after a link and on the `tabindex` that comes and goes. The `Ctrl+A` of `selection.spec.ts` presses the key outside the viewer, and stays.
- **Text of the search and of the selection**: the same as before, on the files of today.
- **Bench**: the limits of today, 1.10 against the commit before.
- **By hand, with the owner, before any release**: NVDA with Firefox and Chrome, VoiceOver with Safari on a Mac and on an iPhone: the name of the document and of a page, headings, text in order,
  picture, table, a link inside a sentence, the list of the thumbnails; and whether continuous reading goes on into the pages that arrive while it reads. The issue stays open until
  then. Where the tree is read worse than the flat text, that browser does not get it.

## Alternatives considered

- **`StructTreeLayerBuilder` of pdf.js**: it is part of the viewer, which D1 does not use, and wants the text in nested elements.
- **Nested elements in the text layer**, as pdf.js makes them: the selection, the copy and the marks of the search would have to be written again.
- **`ariaOwnsElements`**, without ids: too new for the browsers that we support, and neither axe nor Playwright follows it.
- **The `<a>` owns its text, and has no other name**, as in the viewer of Mozilla: the name of a link would depend on two layers that come and go. It comes back if the reading twice is a nuisance.
- **All the pages in the DOM, empty**, as in the viewer of Mozilla: a screen reader would find them all, but 10,000 elements change the layout and the memory that D4 was made for.
  If the trials by hand show that the reading stops, this comes back.
- **The arrows from one link to the next, and no `Tab`**: nobody would expect it.
- **A message to screen readers for each page that is scrolled**: it would talk over the text being read. The field of the toolbar tells the page.

## What changes in the plan

- Step 15: the files above, three pull requests, a page on the site instead of `docs/accessibility.md`, and the release that waits for the finished viewer.
- D10: a selection of the whole document keeps no page, and its copy has the text of all of them.
- D15: after a link is followed, the focus goes to its page.
- Step 16: the server renders the scroller with its role and its name.
