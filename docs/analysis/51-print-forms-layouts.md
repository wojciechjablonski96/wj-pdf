# Printing, forms, layouts, and the rest before 1.0

Status: approved by the owner on 2026-12-31, with one more rule: what can be driven from outside, is (R21). Issue #51, milestone 0.4 of [the plan](../wj-pdf-plan.md). D1 to D19 are decisions of the plan, W1 to W13 those of [the notes](50-notes.md), T1 to T11 those of
[the toolbar](49-toolbar.md), and R1 to R21 those of this document. The list of functions is [here](functions.md).

In this document the **reader** is the person, the **app** is the program that uses the library, the **canvas** is the page as pdf.js draws it, a **field** is a field of a form, and a **file layer** is a layer that
the author of the file made. The layers of the notes are always called **note layers**.

## Problem

After 0.3 a reader can read, search and annotate. Six things are still missing: printing, forms, other ways to lay the pages out, what the file says of itself, changing the pages, and changing
the notes that the file already has. The owner added a seventh: options that make copying harder. They have little in common, so they become issues that are merged on their own: eight, because the ways to lay the pages out are two. This document decides what they share,
their public API, and their order.

## Goals and non-goals

- All [the functions](functions.md) that are planned there for 0.4.
- The app can do from outside all that the reader can, and can take each function away (D18).
- An app that does not use a function pays little for it: code that is needed only after a click is in a file of its own, as for the notes (W13).
- Not here:
  - scripts in a file, and with them the fields that compute or check their value;
  - forms made only with XFA, a format that PDF 2.0 dropped;
  - checking a digital signature: that needs a list of trusted authorities, and belongs to a server;
  - a protection against copying. The options make it harder, and the documentation says that they do not prevent it.

## What was measured

pdf.js 6.5.438 in Chromium, on the development machine. The files were those of the contract tests, and one written by hand with fields, file layers, an attachment, names of pages and a false signature. The printed file is
the PDF that Chromium makes when it prints.

| What                                                                     | Result                                                                                         |
| :----------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------- |
| 99 pages of three sizes, drawn at 150 dpi one after the other, as PNG    | 6.5 s, 113 MB of pictures. **Each printed page has its own size**, with a named `@page` for each |
| 100 pages of text at 150 dpi; 20 at 300 dpi                              | 4.1 s and 20 MB; 2.2 s and 10 MB                                                                |
| 10 pages of the heavy file at 150 dpi                                    | 10.9 s, 64 MB                                                                                  |
| The rules of print in a `CSSStyleSheet` made by code, without `<style>`  | Work, `@page` included. A strict policy (CSP) does not have to allow styles for them             |
| A note in `annotationStorage`, then `annotationStorage.print`, then the note removed | The copy stays, and `render()` draws it with `printAnnotationStorage`, text with `Ł 注` and pictures included, more than once |
| `AnnotationLayer` of the core with only the fields, and no script        | Works. What is written goes to `annotationStorage` |
| The canvas with `ENABLE_FORMS`                                           | **An unchecked box is drawn as checked**, unless `annotationCanvasMap` is given                  |
| `saveDocument()` after writing in the fields                             | The values are there. A value with `Ł` has no appearance in the file: it can be read, but pdf.js does not draw it. In print it is drawn |
| A signed file after `saveDocument()`                                     | The signature stays, and `modificationsAfterSignature` goes from 1 to 2                          |
| `getSignatures()`                                                        | Name, reason, place, time, whether it covers the whole file, how many changes came after         |
| `getOptionalContentConfig()`                                             | Names, order, shown or not. After `setVisibility()` the next drawing follows                     |
| `extractPages()`: order changed, one page twice, one left out, a file added | Right, with names of pages and the outline of the pages that stay. **The file layers are lost: what was hidden is drawn** |
| `extractPages()` after writing in a field                                | **What was written is lost.** With `saveDocument()` first, and the pages taken from its bytes, it is there |
| `extractPages()`: 10 pages of the heavy file                             | 59 ms, 10 MB                                                                                   |
| `extractPages()` of a file with a password                               | The result asks for the same password                                                           |
| The same, with a second file added                                       | **The result opens without a password**                                                        |
| `extractPages()` with a file that is not a PDF, or whose password is missing | The file is left out, with only a warning in the console. For the password, `onPassword` of the **open** document is called |
| The identifier of the document after `extractPages()`                    | Another one. With a password it stays the same, and the second one changes                     |
| A group of radio buttons on two pages, the second one pressed when the first page is not in the DOM | Without `fieldObjects` the first one stays on too; with them it goes off   |
| Two viewers with the same file, and a radio button pressed in one        | **The button of the other viewer changes.** With `name` and `data-element-id` made different for each viewer after `render()`, it does not |
| A push button with an address                                            | It is a link, and its address goes to the link service                                         |
| `getPermissions()`                                                       | `null` without limits, else what is allowed                                                      |
| `pageColors` of `render()`                                               | Colours the whole page, also the pictures                                                       |

Not tried: printing from Firefox and Safari, where a named `@page` may not work and `afterprint` may come too early, and on iOS; the time of the layouts on 5,000 pages. The issue of each group tries them first.

## What the groups share

**R1. One issue, one entry in the commands, one place in the interface.** `WjPdfCommands` gets `print`, `layout`, `present`, `properties` and `changePages`. As now, a command belongs to the toolbar: when it is `false` its
buttons and keys are not there, and the methods stay for the app. What the viewer does by itself, without a toolbar, has an input of the viewer. New buttons go in the menu of the toolbar, not in the bar, which is full at
1,280 pixels; only print is also in the bar.

**R2. Panels of the file are tabs of the side panel.** `WjPdfSidePanelTab` gets `'attachments'` and `'fileLayers'`: `layers` alone already means those of the notes. The default stays at two tabs (D18). A tab that has nothing to
show for this document says so.

**R3. What the file asks for is not obeyed.** A file can ask to open with a layout, a panel, or its print window. D15 already ignores the zoom of a link; these are ignored for the same reason: the app decides.

**R21. The app has the same reach as the reader, and more.** D18 says that the app can drive everything. For each function of 0.4 that means six things, and the contract tests of its issue do each of them without our toolbar:

1. **Taken away:** a command, or an input, so that the reader does not have it.
2. **Done:** a public method, or a model, that does the same.
3. **Read:** a signal says how things are now, so that an app shows it in its own way.
4. **Kept:** what the reader chose can be saved by the app, and given back at the next visit.
5. **Replaced:** our panel, window or button can give way to one of the app, which needs only public members.
6. **Set once:** a default for all the viewers, in `provideWjPdf({ defaults })`, an object or a function that follows signals, as for `commands`. An input of one viewer wins over it.

| Group         | Taken away                                   | Done                                                    | Read and kept                                             |
| :------------ | :------------------------------------------- | :------------------------------------------------------ | :-------------------------------------------------------- |
| Print         | `commands.print`                             | `print()`, `cancelPrint()`, the input `printOptions`      | `printing`, the output `printed`                          |
| The file      | `commands.properties`, `tabs`                | `downloadAttachment()`, `getAttachment()`, `setFileLayer()` | `properties`, `pageLabels`, `attachments`, `fileLayers`, `fileSignatures` |
| Small things  | `textLinks`, `pointerTool`                   | `back()`, `goTo()`, `[(pointerTool)]`, `pageColors`     | `canGoBack`, `place`                                      |
| Layouts       | `commands.layout`, `commands.present`        | `[(scroll)]`, `[(spread)]`, `present()`, `stopPresenting()` | `scroll`, `spread`, `presenting`                          |
| Forms         | `fillForms`, also for one field              | `forms.set()`, `reset()`, `focus()`, `fieldErrors`      | `forms.fields`, `values`, `missing`, `unsaved`            |
| Limits        | `textSelection`, `filePermissions`, `watermark` | the same                                                | `permissions`                                             |
| Pages         | `commands.changePages`, `actions`            | `changePages()`, `[(changes)]`                          | `changes`, the output `pagesChanged`                      |
| Notes of the file | nothing happens without the call         | `notes.adopt()`                                         | the notes, as in 0.3                                      |

**An option limits the reader, never the app.** So `forms.set()` writes in a field that `fillForms` closed, and `print()` works without the command.

## Print

**R4. `viewer.print(options?)` prints pictures of the pages.** The browser cannot print pages that are not in the DOM, and an `<iframe>` with the PDF is excluded (D1). So the pages are drawn one after the other, on one
canvas that is used again, and each becomes a PNG in a container at the end of `<body>`. While it prints, rules for `@media print` hide the rest of the app. The rules are in a sheet made by code. The container goes away
after `afterprint`, or, where that comes too early, at the next print, or when the document or the viewer is closed.

```ts
interface WjPdfPrintOptions {
  /** From 1. All the pages when absent. */
  readonly pages?: readonly number[];
  /** In dots for each inch, from 72 to 300. 150 when absent. */
  readonly resolution?: number;
  /** Whether the notes of the visible layers are printed. They are when absent. */
  readonly notes?: boolean;
}
print(options?: WjPdfPrintOptions): Promise<boolean>;   // whether window.print() was called: the browser tells no more
readonly printing: Signal<{ done: number; total: number } | null>;
cancelPrint(): void;
```

- The input `printOptions` has the same members, and holds for each print that does not say otherwise, also from our button. The output `printed` tells the pages, whoever started the print, once the window of the browser was asked for.

- The drawings go through the queue of the viewer (D5), after the pages in view, so that the reader can go on.
- Notes and fields are drawn by pdf.js: the notes are put in the storage as for `toPdf()`, the storage is copied with `print`, and they are taken out at once. The same lock as `toPdf()` is used, so that a save and a print
  never mix.
- The text of a printed page is a picture. The documentation says so. The app that needs text gives the PDF: `download()`.
- `Ctrl+P` with the focus in the viewer or in its toolbar prints the document. The toolbar listens to it, when the command is on. Elsewhere the browser does what it always does.
- The limit of the pixels of a canvas (D9) wins over the resolution: a page larger than about A3 is a little less sharp at 300 dpi.
- A page that cannot be drawn stops the print with `pageFailed`, and nothing is printed: a printed document with a hole is worse than none.
- [The analysis of the print](109-print.md) changes three details of this rule: `print()` fails with a `WjPdfError` too (P2), the notes need no lock (P4), and the pictures go away later (P7).
- Where a named `@page` does not work, all the sheets have the size of the first page, and the others are made to fit.

## What makes copying harder

All off by default, for all the viewers of the app in `provideWjPdf()`, or for one with an input. They limit the reader, never the app: its methods keep working (R1).

**R5. `textSelection: false` takes away selection and copy, not the text.** The text layer stays in the DOM with `user-select: none`, and `copy`, `cut` and the drag of the text are stopped. So a screen reader reads as
before, and the search works. The highlighter needs a selection: it is not offered. Hiding the text from the DOM would stop screen readers and nobody else, because the bytes are in the browser anyway.

**R6. `filePermissions: 'follow'` obeys the file.** The default is `'ignore'`. `viewer.permissions` is a signal with what the file allows, so that an app with buttons of its own can follow it too, or can obey only some of the flags: it leaves `'ignore'`, reads the signal, and sets its own inputs and commands.

| Flag of pdf.js that is missing                       | Then the reader                                              |
| :--------------------------------------------------- | :----------------------------------------------------------- |
| `COPY`                                               | Cannot select nor copy, as with `textSelection: false`       |
| `PRINT`                                              | Has no print command                                         |
| `PRINT_HIGH_QUALITY`                                 | Prints at 150 dpi at most                                    |
| `MODIFY_ANNOTATIONS`                                 | Has no tools for notes                                       |
| `FILL_INTERACTIVE_FORMS` and `MODIFY_ANNOTATIONS`    | Can only read the fields; one of the two is enough to fill in |
| `ASSEMBLE` and `MODIFY_CONTENTS`                     | Has no command for the pages; one of the two is enough       |
| `COPY_FOR_ACCESSIBILITY`                             | Has no less: screen readers always read                      |

No flag is about the download, which has its own command. pdf.js does not say which password opened the file, so the limits are also for who opened it with the password of the author.

**R7. `watermark` is drawn over each page.** `{ text, color?, size?, angle?, opacity? }`, or a function `(page) => watermark | null`, so that it can follow a signal, such as the name of who is reading, and differ from page to page. On the screen it is an element over
the page, hidden from screen readers and from the pointer. In print it is drawn in the picture. The text is written as text, never as HTML, and the colour is `#rrggbb` and nothing else, as in W4. The thumbnails and `download()` do not have it: a watermark in the file is the work of a server.

## The file

**R8. `viewer.properties` is a signal** with title, author, subject, keywords, dates, program, version, number and size of the pages, size of the file, and whether the file has a form, a signature, or tags. The
component `<wj-pdf-properties>` shows them, and the toolbar opens it in a window, with the model `propertiesOpen`, as for the search. The app can put it elsewhere.

**R9. The names of the pages are shown, and numbers stay the API.** `viewer.pageLabels` is a signal. With names, the field of the toolbar shows "iv" and "(4 of 120)", and accepts both: first a name, then a number.
`page` is always a number.

**R10. Attachments can only be downloaded.** The panel lists name, description and size when known. The name follows the rule of our download (no folders, no letters that are not seen or that change the order of the others), the
type is always `application/octet-stream`, and nothing is opened. From outside: `viewer.attachments`, `viewer.downloadAttachment(id)`, and `viewer.getAttachment(id)`, which gives the bytes to an app that wants to store them or show them itself. The files attached to a point of a page are not in the list that pdf.js gives, and stay out: the
documentation says so.

**R11. File layers are state of the viewer.** `viewer.fileLayers` is a signal with the tree, `setFileLayer(id, visible)` changes one, which is also how an app gives back what the reader chose, and the pages and thumbnails in view are drawn again. In a group where only one can be shown, showing one
hides the others. Print uses what is on the screen once the reader has changed something, and before that what the file says for print. **Only the drawing changes.** pdf.js gives the text without its layer, so the text of a hidden layer can
still be found, selected, copied and read by a screen reader. The documentation says it, because a hidden layer is not a way to hide a secret.

**R12. Signatures are told, not checked.** `viewer.fileSignatures`: who, when, why, where, whether it covers the whole file, whether something changed after. The name is not `signatures`, which #75 uses for the drawn ones. The
window of the properties shows them with the words "not verified by this viewer" next to them. No green mark, ever.

## Reading modes

**R13. A layout is rows of pages.** Today `layout.ts` gives where each page begins. It becomes a list of rows, each with its pages and their left side. `place.ts` keeps the anchor: page, and part of it (D4).

| Input                                                      | Rows                                                                   |
| :--------------------------------------------------------- | :--------------------------------------------------------------------- |
| `scroll="vertical"`, the default                           | One page for each row, or two with a spread                            |
| `scroll="wrapped"`                                         | As many pages as fit in the width                                      |
| `scroll="horizontal"`                                      | One row that is as wide as the document; the anchor is a part of the width |
| `scroll="page"`                                            | Only the row of the current page is in the DOM                         |
| `spread="none"`, the default, or `"odd"`, or `"even"`      | Two pages side by side, where the first one on the left is odd, or even |

`scroll` and `spread` are models, as `zoom` is. The bench is run on each change: the vertical layout may not become slower. What the words of today mean with rows:

- **`page`** is the page that the app or the reader went to, as long as its row is the first one in view; after a scroll it is the first page of that row. So `[(page)]="3"` stays 3 when 2 and 3 are side by side. At the end of the
  document it is the last page, as now.
- **`page-width`** follows page 1, as now: with a spread, twice its width, also when page 1 is alone in its row. Sizes that arrive late do not change the zoom.
- **`page-fit`** is the largest size at which the row of the current page is seen whole (D16).
- **The part of a page** is always of its height, also in `viewer.place` (R15), so a saved place is good in every layout. The part of the width that the horizontal scroll needs stays inside.

**R14. `viewer.present()` shows one row at a time on the whole screen**, with the scroll `page` and the zoom `page-fit`, on black. A click, the space bar, the arrows and the wheel move by one row, `Escape` goes out, and
the place from before comes back. `scroll` and `zoom` are models that an app may save: the presentation does not write them, it has a state of its own. A click on a link or a field, and the space bar in a field, stay theirs. Without the full screen of the browser, as on an iPhone, it does not start and says `false`. `viewer.presenting` says whether it is on, `stopPresenting()` ends it, and `goTo()` moves it: an app can drive a presentation from another window.

**R15. Four small things, on their own, before the layouts:**

- `zoom="auto"`: page width, at most 125 %. The default stays `page-width`.
- `viewer.back()` and `canGoBack`: after a link, an entry of the outline or a hit, back to the place before. In a search only the first hit adds a place, not each of the next ones. At most 50 places, forgotten with the document. Not in the history of the browser, which belongs to the router of the app.
- `viewer.place`: `{ page, position }`, with the same meaning as in `goTo(page, position)`, which exists already and goes back there. Today an app can go to a part of a page, but not know where the reader is.
- Web addresses in the text become links with `textLinks: true`, off by default: they are guesses of ours, not links of the author. Only `http`, `https`, `mailto` and `www.`, with the checks of D15; `www.` gets `https://`, and the title shows the whole address, as for the other links. The rule of pdf.js is not
  exported, so it is ours.

**R16. The hand tool and the colours of the page.** `pointerTool`, a model: `'text'`, the default, or `'hand'`, which drags the document with the mouse. A tool for notes in hand (W1) wins over both. With `textSelection: false`, `'text'` selects nothing. `pageColors`: `{ background, foreground }` or `null`, an input that
only the app sets, because it changes the pictures too. The documentation gives an example with a button for the reader.

## Forms

**R17. The fields are those of the `AnnotationLayer` of pdf.js**, which the core exports, with only the fields in it. Ours would mean writing again fields in combs, dates, lists, colours, letters that shrink to fit, and
the way each value is saved. What we add is the style, the accessible name, which pdf.js puts on the box and not on the field, and the order of the keyboard. No scripts: a field that computes its value stays as the file
has it. D1 gets this class next to `TextLayer`.

```ts
type WjPdfFormValues = Readonly<Record<string, string | boolean | readonly string[]>>;

readonly forms: WjPdfForms;
interface WjPdfForms {
  /** Empty when the document has no form. */
  readonly fields: Signal<readonly WjPdfField[]>;   // name, label, type, page, value, options, required, readOnly
  /** What the fields hold now, by name. An app that computes a total, or saves while the reader writes, follows it. */
  readonly values: Signal<WjPdfFormValues>;
  /** The names of the required fields that are still empty. */
  readonly missing: Signal<readonly string[]>;
  readonly unsaved: Signal<boolean>;
  /** Fills in, and returns the names that were left out: unknown, read only, or with a value that is not good. */
  set(values: WjPdfFormValues): readonly string[];
  /** Only these, or all of them. */
  reset(names?: readonly string[]): void;
  /** Goes to the page of a field, and puts the focus in it. False when there is none. */
  focus(name: string): Promise<boolean>;
  /** Takes what `values` held. What was written meanwhile stays unsaved, as in W5. */
  markSaved(values: WjPdfFormValues): void;
}
```

- **Values are plain, by name**, without the mark of the document that the notes have: an app fills a form also with data of its own, and a name that is not there comes back from `set()`.
- **Each viewer has its own names.** pdf.js looks for the fields in the whole page of the browser, so two viewers would write in each other's. After `render()` we change `name` and `data-element-id` of the elements, and give pdf.js
  `getFieldObjects()`: it then writes in the storage, and we bring the fields that are in the DOM up to date from there. Contract tests: a group of radio buttons over pages that are not mounted, and two viewers.
- **A button is a link.** Its address goes through `safeAddress`, its place goes where our links go (D15), and one that empties the form empties it. The other commands do nothing.
- **Keyboard:** from the last field of a page, `Tab` goes to the next field of the document, also when its page is not in the DOM yet; `fields` has the order.
- **The canvas** is drawn with `ENABLE_FORMS` and always with `annotationCanvasMap`. The thumbnails show the file as it was opened.

**R18. The fields can be filled in by default, the app decides each one, and `download()` gives what was written.**

```ts
readonly fillForms: InputSignal<boolean | ((field: WjPdfField) => boolean)>;
/** Messages by the name of the field. Shown next to it, and read by screen readers. */
readonly fieldErrors: InputSignal<Readonly<Record<string, string>>>;
```

- `true` is the default. With `false` there is no element over the page: the canvas draws the fields, as now, with what the app wrote with `forms.set()`.
- With a function, a field that gets `false` shows its value without the look of a field, and cannot be changed. The function can follow signals: a customer code stays closed, and a part of the form opens after a choice.
- A field that is read only in the file stays closed, whatever the function says. `forms.set()` leaves it out as well.
- The library checks no value: the app follows `forms.values`, and gives `fieldErrors`. This also takes the place of the scripts of the file, which do not run.

Unlike the notes, a field is part of the document, and a reader
who filled it in expects to find it. This changes W6, where `download()` gives the opened file:

| Call                          | Fields as written | Notes          |
| :---------------------------- | :---------------- | :------------- |
| `getData()`                   | No: the opened file | No           |
| `download()`                  | Yes               | No             |
| `download(name, { notes: true })` | Yes           | Visible layers |
| `toPdf()`                     | Yes               | As in W6       |
| `print()`                     | Yes               | Visible layers, or none |

When nothing was written and no note is asked for, the bytes are the original ones. The documentation says that saving a signed file leaves the signature there and marks it as changed after.

## Pages

**R19. Changing the pages makes a new document, in one go.** Two ways were possible. One keeps the open document and a map from the pages in view to those of the file, which all parts must follow: notes, search,
outline, links, selection. The other way keeps a draft of the order in the panel, and when the reader has finished calls `extractPages()` once. The second one is chosen: the engine does not change, undoing is
changing a list, and a mistake cannot damage the open document.

- `<wj-pdf-pages>` is the panel with the thumbnails in a grid: choose, move, turn, copy, delete, add a file, export the chosen ones. Everything with the keyboard too. `actions` takes away each of them, and `[(changes)]` is the draft: the app can show it, save it, start from one of its own, or add a file that comes from its server.
- "Done" gives `(pagesChanged)` with `{ data, notes }`: the bytes, and the notes with their new pages. **The app** puts the bytes in `src`, because the document is of the app (D17), and the notes in `apply()`.
- From outside, `viewer.changePages(changes, options?)` gives the same result. `changes` is a list of `{ page, rotation? }` and `{ file, pages?, password? }`.
- **What was written in the fields is kept:** when there is something, the pages are taken from the bytes of `saveDocument()`.
- **The notes fit the new document.** The result is opened once, which also shows that it is good, and `notes` gets its mark: otherwise `apply()` would answer `'other'`. The notes of a page that is there twice get new ids. The guide
  says to replace the stored notes together with the bytes: the old ones would land on the wrong pages.
- **Each added file is opened first, on its own.** A file that is damaged, made only with XFA, or without its password is an error that says which one: pdf.js would leave it out in silence.
- **A password never disappears in silence.** With more than one file the result has none, whichever of them had it. The call is refused, unless the option `dropPassword` is `true`; the panel asks the reader.
- **Hidden file layers would appear.** When the file, or an added one, hides a layer when it opens, the call is refused, with the reason, unless the option `showHiddenLayers` is `true`; the panel asks the reader.
- With a signed document the panel asks the reader first: the signature is no longer valid. An app that calls `changePages()` knows it from `fileSignatures`. With `filePermissions: 'follow'`, an added file that does not allow it is refused.
- The errors are `WjPdfPagesError`, with `reason: 'damaged' | 'password' | 'unprotected' | 'hiddenLayers' | 'notAllowed'` and which file.
- The look is chosen by the owner from pictures, before the code.

## Notes that the file already has

**R20. They become notes of ours when the app asks.** `notes.adopt()` reads highlights, texts, drawings and pictures of the file into a note layer of their own, where they are changed like all the others, and says how many it could not
take: those stay as they are. Without the call, nothing changes (W7).

- **An original is deleted from the PDF only when its replacement is written in the same save**, or when the reader deleted it. A note in a hidden layer, or a picture that cannot be decoded, is not written (W6): then its original stays, and
  `toPdf()` says it in the console, because it is seen again there.
- **The saved data must say which originals were adopted or deleted.** Otherwise the next visit shows them twice. That is a new member, so the version of the data goes up (W4).
- What is lost on the way, such as answers and styles of another program, is not known. So the group begins with a trial, **which comes before 1.0 because it decides the form of the data**. The function itself may come later.

## Order

| Issue | Group                        | Pull requests                                                                                         | After |
| :---- | :--------------------------- | :---------------------------------------------------------------------------------------------------- | :---- |
| #109  | Print                        | Engine; button, keys and progress                                                                     | 0.3   |
| #110  | The file                     | Properties, names of the pages, signatures; attachments and file layers                               | 0.3   |
| #111  | Small things of reading      | R15; the hand tool and the colours of the page                                                         | 0.3   |
| #112  | Layouts                      | Rows, with the vertical one only and the bench; the other scrolls and the spreads; the presentation      | #111     |
| #113  | Forms                        | Fields, keyboard, names; `forms` from outside, save and print                                         | #109     |
| #114  | What makes copying harder    | Selection and permissions; watermark                                                                  | #109, #113  |
| #115  | Pages                        | `changePages()`; the panel                                                                            | #110, #113  |
| #116  | Notes that the file has      | A trial; `adopt()`                                                                                     | #115     |

Print and file layers do not wait for each other: the one that is merged second makes the print follow the layers.

**Each issue begins with a page of its own in `docs/analysis/`**, with parts, files, types and tests, and with the trials that this document leaves open. Here is only what the groups share, and what would be hard to change after 1.0.

#109, #113 and #115 are the ones that people ask for most in a viewer; #116 is the one with the least certain result, and after its trial it can move after 1.0.

## Risks

- **Memory of the print.** 113 MB of pictures for 99 pages: 1,000 pages would be over a gigabyte. Over 500 pages the documentation advises the download, and the print of the toolbar asks first. The contract tests print 100 pages.
- **Shapes that pdf.js does not document**: the storage of the fields and of the notes, `extractPages()`. The weekly job with the newest pdf.js must cover all of them.
- **The layouts touch the centre of the engine**: place, mounted pages, selection over pages, notes dragged from one page to another. That is why the first pull request changes the structure and nothing that is seen.
- **Fields and notes on the same point.** With a tool for notes in hand, the tool wins; without one, the field does.

## What changes in the plan

- D1 gets `AnnotationLayer`, for the fields only, next to `TextLayer`.
- D15 is also for buttons in a form, addresses found in the text, and what a file asks for when it opens.
- D16 is about rows, not only pages.
- D18 says what "drive" means, as in R21.
- D20 to D23 are the choices below.
- W6 changes for `download()` and `toPdf()`: they have what was written in the fields.
- The milestone 0.4 gets the table of "Order".

## What the owner chose

On 2026-12-31, together with R21: each default is a start, and the app can change it.

| Question                                                       | Answer                                                                                |
| :------------------------------------------------------------- | :------------------------------------------------------------------------------------ |
| Can fields be filled in without the app asking (R18)?          | Yes. The app can close the whole form, or one field                                   |
| Do the permissions of the file count by default (R6)?          | No: the app turns them on. They also limit the author                                 |
| Changing the pages: on the open document, or as a draft (R19)? | A draft, that gives a new document when it is finished                                |
| Does a change that would take the password away go on (R19)?   | Only after the reader, or the app, says yes                                           |
| Changing the notes of the file (R20): before 1.0?              | Only the trial, which decides the form of the data; the function when the result is good |
