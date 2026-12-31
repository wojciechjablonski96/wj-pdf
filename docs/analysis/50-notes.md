# Notes in layers

Status: reviewed with egm on 2026-12-31, and corrected. Issue #50, milestone 0.3 of [the plan](../wj-pdf-plan.md). D1 to D19 are decisions of the plan, W1 to W13 those of this document.
The list of functions, and the first trial, are [here](functions.md).

In this document the **reader** is the person, a **program** is another PDF viewer, the **canvas** is the page as pdf.js draws it, and a **drawing** is one kind of note.

## Problem

A reader who studies or reviews a document has nowhere to write in the viewer. The app cannot show the remarks of a person, or of a program, over the pages. When more than one person writes, their notes must stay
apart: each in a layer that can be shown or hidden. And the notes must outlive the visit: saved by the app, applied again later, or given to somebody inside the PDF.

## Goals and non-goals

- The reader highlights, writes, draws, puts pictures and a signature by hand, comments, changes, deletes, and undoes.
- The notes are in layers, which have a name and an order, and can be hidden or locked.
- The app saves the notes in a form of the library, which keeps everything, and applies them again to the same document.
- The notes can be written inside the PDF, for other programs.
- The app can do from outside all that the reader can (D18), and choose what the reader can do.
- An app that does not use the notes pays little for them (W13).
- Not here:
  - a server, people who write together at the same time, answers to a comment;
  - digital signatures, which prove who signed: ours is only a picture or a drawing;
  - printing, which comes in 0.4 and will take the notes with it;
  - the layers that the author of a file made, forms, scripts;
  - changing the notes that the file already has (W7), an eraser (W9).

## What was measured

pdf.js 6.5.438 in Chromium, on the development machine. The notes were given to `annotationStorage` as plain objects, `saveDocument()` wrote the file, and three other programs drew it: MuPDF 1.28, PDFium (the one in
Chrome) and the one of Windows.

| What                                                                 | Result                                                                                      |
| :------------------------------------------------------------------- | :------------------------------------------------------------------------------------------ |
| Highlight, drawing, picture with transparency, drawn signature       | Right in all the programs                                                                   |
| A text with Latin letters, `è ü €`                                   | Right in all the programs                                                                   |
| A text with `Ł Ж 注 😀`                                              | pdf.js writes no appearance for it. pdf.js and MuPDF still draw it, MuPDF without the emoji. **PDFium draws an empty box, Windows nothing** |
| A comment on a note, author, date                                    | Written as `Contents` with a `Popup`, `T` and `CreationDate`, with any letter, also on a picture |
| A comment on a text                                                  | **It takes the place of the words** in `Contents`                                           |
| Pages turned in the file                                             | Places are those of the page before the turn. Text and pictures are upright with `rotation` equal to the turn |
| Saving twice from the same open document                             | The second time fails with `DataCloneError` if the picture is the same object: it was moved to the worker. With a new picture each time it works |
| Two saves at the same time                                           | Each file had its own notes and could be read. They share one counter for the numbers of the new objects, though |
| Saving with nothing in the storage                                   | The original bytes                                                                          |
| Time of `saveDocument()`: 10.8 MB and 500 pages, 40.8 MB and 40 pages | 27 ms, 39 ms, when the whole file is already here. It asks for the whole file first        |
| `fingerprints` of a file with an identifier                          | The first one stays the same. The second one is `null`, and **after each save it is a new value** |
| `fingerprints` of a file without an identifier                       | A hash of its first bytes, and `null`: the same before and after a save                     |
| One `<path>` of 100 points for each drawing: 100, 1,000, 5,000 on one page | One step of the zoom takes 17 ms (one frame), 22 ms, 120 ms                           |
| The same as JSON: 1,000 drawings of 100 points                       | 1.3 MB                                                                                      |
| A path that multiplies its colour, inside an `<svg>` shared with others | Right in Chromium. The standard lets a browser keep the effect inside the `<svg>`; pdf.js uses one `<svg>` for each highlight |
| `import()` of a file of ours, in the packed library                  | ng-packagr makes a file of its own, which the app downloads when it is needed               |

Not tried: Acrobat, which needs a licence and a person; Preview on macOS; a pen and a finger on a real device; Firefox and WebKit, which the contract tests will cover.

## The parts

| Part                                       | Does                                                                                    | Step |
| :----------------------------------------- | :-------------------------------------------------------------------------------------- | :--- |
| `core/notes.ts`                            | `viewer.notes`: the state, the methods, what is unsaved                                 | A1   |
| `core/note-types.ts`                       | The public types                                                                        | A1   |
| `core/note-check.ts`                       | What is a valid note, layer and set of data, with the limits                            | A1   |
| `core/note-store.ts`                       | The layers and the notes in their order, and the moves between two states               | A1   |
| `core/note-reader.ts`                      | Reads the data that `apply()` is given                                                  | A1   |
| `core/note-style.ts`                       | What a new note begins with                                                             | A1   |
| `core/note-history.ts`, `core/note-trial.ts` | Undo and redo, and whether a step can still be undone                                 | A1   |
| `core/notes-view.ts`                       | The notes over the pages. Imported on demand. Its few styles are in `viewer.css`        | A2   |
| `core/note-shapes.ts`                      | Geometry: the box and the outline of a note; what is at a point, from C1. No DOM        | A2, C1 |
| `core/notes-pdf.ts`                        | Writes the notes in the PDF. Imported on demand                                         | B    |
| `core/note-tools.ts` and one file for each tool | The pointer and the keys. Imported on demand                                       | C    |
| `ng/notes.*`, `ng/toolbar.*`, `ng/side-panel.*` | The components                                                                     | D, E |

## Decisions

### W1. `viewer.notes`

One object, the same for the whole life of the viewer, as `viewer.search`. The components of the library use only this.

```ts
interface WjPdfNotes {
  /** From the lowest to the highest. */
  readonly layers: Signal<readonly WjPdfNoteLayer[]>;
  /** Those of all the layers. In a layer, the last one is over the others. */
  readonly notes: Signal<readonly WjPdfNote[]>;
  /** The layer where the reader writes. `null`: the next note of the reader makes one. */
  readonly currentLayer: Signal<string | null>;
  setCurrentLayer(id: string | null): boolean;
  readonly selected: Signal<string | null>;
  select(id: string | null): boolean;

  /** What the pointer does on the pages. `null` at the start: it reads. */
  readonly tool: WritableSignal<WjPdfNoteTool | null>;
  /** What the tools use for a new note. */
  readonly style: WritableSignal<WjPdfNoteStyle>;
  /** Written in each new note of the reader. `null` at the start. */
  readonly author: WritableSignal<string | null>;

  addLayer(layer?: WjPdfNewNoteLayer): string | null;
  changeLayer(id: string, change: WjPdfNoteLayerChange): boolean;
  /** `index` from 0, counted without the layer that moves. */
  moveLayer(id: string, index: number): boolean;
  /** Its notes go with it. */
  removeLayer(id: string): boolean;

  add(note: WjPdfNewNote): string | null;
  /** All of the change, or nothing. With `layer` the note goes to another layer. */
  change(id: string, change: WjPdfNoteChange): boolean;
  remove(id: string): boolean;
  /** One step of the undo for all that `run` does, or none with `undo: false`. */
  edit(run: () => void, options?: { undo?: boolean }): void;
  readonly canUndo: Signal<boolean>;
  readonly canRedo: Signal<boolean>;
  undo(): boolean;
  redo(): boolean;

  /** Brings the reader to a note and selects it. `false` when its layer is hidden. */
  goTo(id: string): boolean;
  /** The place in the document under a point of the window. `null` when no page is there. */
  placeAt(clientX: number, clientY: number): WjPdfNotePlace | null;

  /** The notes as plain data, to save. `null` without a document. */
  export(options?: { layers?: readonly string[] }): WjPdfNotesData | null;
  apply(data: unknown, options?: WjPdfNotesApplyOptions): WjPdfNotesApplied;
  /** Whether there is something to save (W5). */
  readonly unsaved: Signal<boolean>;
  /** Whether an `apply()` refused its data or left something out. Saving now would lose it (W5). */
  readonly incomplete: Signal<boolean>;
  /** Tells that this data, from `export()`, is safe. `false` when it is not the whole of an `export()`. */
  markSaved(data: WjPdfNotesData): boolean;

  /** The file with the notes inside. */
  toPdf(options?: { layers?: readonly string[] }): Promise<Uint8Array | null>;
}
```

- The notes belong to the open document. Another document, or none, forgets the layers, the notes, the selection and the undo, as the search forgets its results; `tool` goes back to `null`; `style` and `author` stay. The viewer never asks the reader
  anything by itself: the app looks at `unsaved` before it changes `src`.
- `apply()` works from `(loaded)` on, and inside its handler. So the state is tied to its document and brought up to date at the start of each method, not by a watch that could come later and wipe it.
- A method that cannot do what it is asked (no document, an id that does not exist, a wrong value) changes nothing and says so with `false` or `null`. It does not throw. Only `toPdf()` can reject.
- `currentLayer` is always `null` or a layer in which the reader can write. When its layer is locked or removed, and after `apply()`, it becomes `null`, also when the layer comes back. Only an undo that takes the layer away, and its
  redo, leave the reader where they were.
- With `null`, the next note of the reader makes a new layer, on top, whatever layers there are. So the notes of a reader never end in the layer of a teacher. The name is a text of the library.
- `add()` of the app names its layer. Without one, it takes the current layer, or makes one as above.
- Only a tool of the reader shows a hidden current layer again: a note that disappears while it is made looks lost. `add()` does not.
- `selected` becomes `null` when its note is deleted or hidden.
- `tool` and `style` are writable, as in `viewer.search`: a wrong value counts as the default one.

### W2. A note

Plain, frozen data, which goes through `JSON.stringify()` as it is.

```ts
interface WjPdfNoteCommon {
  readonly id: string;
  readonly layer: string;
  /** From 1. */
  readonly page: number;
  readonly comment?: string;
  readonly author?: string;
  /** Dates as `toISOString()` writes them. */
  readonly created: string;
  readonly changed: string;
}
interface WjPdfHighlight extends WjPdfNoteCommon {
  readonly kind: 'highlight';
  readonly color: string;
  readonly opacity: number;
  /** For each line of text 8 numbers: x and y of the top left, top right, bottom left and bottom right corner. */
  readonly quads: readonly (readonly number[])[];
  readonly text: string;
}
interface WjPdfTextNote extends WjPdfNoteCommon {
  readonly kind: 'text';
  readonly color: string;
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly rotation: WjPdfRotation;
  readonly text: string;
}
interface WjPdfDrawing extends WjPdfNoteCommon {
  readonly kind: 'drawing';
  readonly color: string;
  readonly opacity: number;
  readonly thickness: number;
  /** For each line x and y in turn. */
  readonly lines: readonly (readonly number[])[];
}
interface WjPdfPicture extends WjPdfNoteCommon {
  readonly kind: 'picture';
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rotation: WjPdfRotation;
  /** `data:image/png`, `jpeg` or `webp`, in base64. */
  readonly data: string;
  readonly alt?: string;
}
```

| Member      | Values                             | Default    |
| :---------- | :--------------------------------- | :--------- |
| `color`     | `#rrggbb`; kept in small letters   | of `style` |
| `opacity`   | 0.05 to 1                          | highlight and drawing: 1 |
| `size`      | 4 to 200                           | 14         |
| `thickness` | 0.25 to 100                        | 2          |
| `rotation`  | 0, 90, 180, 270                    | 0          |

- `WjPdfNewNote` has the members of its kind, without `created` and `changed`; `id`, `layer`, and what has a default may be left out. `WjPdfNoteChange` has any member but `id`, `kind`, `created` and `changed`; `undefined` takes away an
  optional one.
- `WjPdfNoteStyle` has, for each tool, what the notes it makes begin with: `{ highlight: { color, opacity }, text: { color, size }, drawing: { color, opacity, thickness } }`.
- **Places are in the user space of the page, as in the file**: points, y upwards, before any turn, and not from the corner that is seen when the page does not start from 0, 0. They do not depend on zoom, turn or screen, `saveDocument()`
  wants them, and the tools for PDF use them too. They are rounded to two decimals. `placeAt()` gives them, with `rotation`: how far the page is turned, clockwise, for who looks at it now.
- `rotation` is clockwise, and is the turn of the page in the file plus the turn of the viewer when the note was made: what was upright for the writer stays so.
- `x`, `y` of a text are the top left corner of its first line, as the writer saw it. Lines are 1.35 × `size` apart, as pdf.js writes them. A line ends only where the writer ended it: programs do not all wrap in the same way.
- `x`, `y`, `width`, `height` of a picture are its box in the file, `x`, `y` the lowest left corner. `rotation` turns what is inside.
- An id has 1 to 100 characters. One made by the library is random, from `crypto.getRandomValues()`: `randomUUID()` does not exist on plain `http`. The layers have such ids too, also the first one: with a constant, the layers of two people
  would be taken for the same.
- A signature is not a kind: it is a drawing or a picture (W9).

### W3. A layer

`id`, `name`, `visible`, `access`.

- **`visible: false`**: not on the pages, not selectable, not in the PDF unless the app asks (W6). It is in the JSON.
- **`access`**: `'open'`; `'locked'`, the notes cannot be changed until the reader unlocks the layer in the panel; `'fixed'`, as locked, and the reader cannot unlock, rename, move or delete it, only hide it. One member, because "not locked but
  fixed" would mean nothing.
- `access` binds the reader: the tools, the keys, the components. **The methods of the app are never refused for it.** `'fixed'` is for the notes of a teacher, or of a check made by a program. It is not a protection: the data is in the browser.
- App and reader can both create layers. The app takes this away from the reader with an option of the panel (W12).
- No colour: the colour is of the note. No author: an app that wants a layer for each person names it so, and each note has its `author`.
- Data from outside can bring a `'fixed'` layer. An app that takes files from its users changes `access` after `apply()`.

### W4. The saved form

```ts
interface WjPdfNotesData {
  readonly format: 'wj-pdf-notes';
  readonly version: 1;
  readonly document: { readonly fingerprint: string; readonly revision: string | null; readonly pages: number };
  readonly layers: readonly WjPdfNoteLayer[];
  readonly notes: readonly WjPdfNote[];
}

interface WjPdfNotesApplyOptions {
  readonly mode?: 'replace' | 'layers';
  readonly anyDocument?: boolean;
  /** The only ones to take. The others in the data are not looked at. */
  readonly layers?: readonly string[];
}

interface WjPdfNotesApplied {
  readonly status: 'applied' | 'no-document' | 'unknown-format' | 'newer-version' | 'other-document';
  readonly document: 'same' | 'changed' | 'other' | null;
  /** How many were applied, and how many layers and notes were left out. */
  readonly layers: number;
  readonly notes: number;
  readonly skipped: number;
}
```

`apply()` takes `unknown`, because the data comes from a server or a file, and nobody has checked it:

- With a status other than `'applied'` the layers and the notes do not change. `incomplete` does (W5).
- Each layer and each note is checked alone. A wrong one is left out and counted, the others are applied. Left out are also: a second one with the same id, a note whose layer is not in the data, a note on a page that does not exist.
- Only the known members are copied. So **a new kind, or a new member that holds something the reader made, makes the version go up**: otherwise an old viewer would strip it and save the rest.
- Limits: 100 layers; 20,000 notes; 10,000 characters for a text, a comment or an `alt`; 200 for a name or an author; 2,000 quads; 200,000 numbers for a drawing and 5,000,000 for all; for the `data` of a picture 10 million characters, and 100 million
  for all of them together.
- The size in pixels of a picture is not known to the check: a small file can declare 16,000 × 16,000, and take 1 GB when it is drawn. **Step A2 reads it from the head of the file before it draws one, step B before it writes one**, and both refuse what is
  too large or is not a picture. In A2 the pictures of a page may have 64 million pixels together, 256 MB. Ids, names and authors are any text: they never go into HTML, a selector or an address.
- A picture has no other address than `data:`: the notes of a stranger must not make requests. No SVG. Colours go into styles, so they are `#rrggbb` and nothing else. Texts go in the page as text, never as HTML.
- **What `export()` gives, `apply()` takes whole.** The same check serves `add()`, `change()`, `addLayer()`, `changeLayer()` and the tools, so that the viewer never holds what it would refuse at the next visit.

The modes:

- `'replace'`, the default: what was there goes away, the undo is emptied, `unsaved` is `false`.
- `'layers'`: each layer that comes in takes the place of the one with the same id, whole, with its notes; new layers go on top; the others stay. It serves both one layer for each person, and a new version of the teacher's layer. The steps of the undo that touch a
  replaced layer are dropped. A note whose id is already in a layer that stays gets a new id. `unsaved` is `true`.

`layers` names the only layers to take. Without it, data of a stranger that has a layer with the id of the reader's one takes its place, and no undo brings it back. So the guide uses it wherever the data is not of the reader.

There is no union of two versions of the same layer: it would need to remember what was deleted, and to trust the clocks of two machines.

### W5. Saving, and the document they belong to

**Saving.** The app saves when `unsaved` is `true`, a moment after the last change, and never while `incomplete` is `true`:

```ts
constructor() {
  effect((onCleanup) => {
    const { notes, layers, unsaved, incomplete } = this.viewer().notes;
    notes();
    layers();
    if (!unsaved() || incomplete()) return;
    const timer = setTimeout(() => this.save(), 1000);
    onCleanup(() => clearTimeout(timer));
  });
}
```

- `unsaved` starts `false`, also with a new document: an app that saved each `export()` would write an empty set over the notes that have not arrived yet.
- `markSaved(data)` takes the object that `export()` gave. If something changed while it was travelling, `unsaved` stays `true`. The `export()` of some layers does not count.
- Hiding or showing a layer does not make the notes unsaved: looking is not work. It is in the data when they are saved for something else. Undoing back to what was saved is a change like the others.
- While a line, a drag or a text is in progress, `export()` and `toPdf()` have the state before it. An open field with words in it makes `unsaved` `true`.
- `incomplete` is `false` again after a `'replace'` that took everything, or with another document. An `apply()` of other layers does not end it: what was missing is still missing. An app that wants to save all the same can: nothing is refused, and
  `markSaved()` with that data ends it.

**The document.** `fingerprint` is the first one of pdf.js: the identifier in the file, or a hash of its first bytes. `revision` is the second one.

| `document`  | When                                                                                                   |
| :---------- | :----------------------------------------------------------------------------------------------------- |
| `'same'`    | Fingerprint, revision and number of pages are equal                                                    |
| `'changed'` | Same fingerprint, but another revision or number of pages. The notes are applied                       |
| `'other'`   | Another fingerprint. Nothing is applied, unless `anyDocument` is `true`: an answer that comes late must not destroy the notes of the document that is open now |

`'changed'` is also what a copy with the notes written inside gives, and there each note would be seen twice. But many files have no identifier, and then the copy looks like the original. So the guide says it: keep the original file and the JSON, and make the PDF
to give away.

### W6. Inside the PDF

From #113 on, `toPdf()` and `download()` also have what the reader wrote in the fields of a form (D20 of the plan). `getData()` stays the opened file.

`toPdf()` copies the notes at the call, imports `core/notes-pdf.ts`, waits for the file as `getData()` does, and decodes the pictures. Then, without waiting in between, it fills `annotationStorage`, calls `saveDocument()` and empties it, so nobody else sees
the notes there. One save at a time for each document. It gives `null` when the document is closed meanwhile, rejects with the errors of `getData()`, and without notes gives the same bytes as `getData()`.

| Note        | In the PDF                                                                                   |
| :---------- | :------------------------------------------------------------------------------------------- |
| `highlight` | `Highlight`                                                                                  |
| `drawing`   | `Ink`                                                                                        |
| `picture`   | `Stamp`; `alt` is its text for screen readers. Each has a bitmap of its own                  |
| `text`      | `FreeText` when each letter is in the set that every program has (WinAnsi). Otherwise a `Stamp`: a picture of the text, sharp up to 400 %, with the words in `Contents` |

- The comment of a text, in both forms, is written after its words: the words, an empty line, the comment. pdf.js has one place for the two.
- **The notes of hidden layers are not written.** The file is what the reader sees, and what was hidden on purpose does not leave by mistake. With `layers` the app chooses, also hidden ones.
- The PDF does not say which layer a note was in: nothing in the core writes it. The order is that of the screen (W8).
- A picture that cannot be decoded is left out, with a warning in the console. On the page it is an empty frame with its `alt`.
- The original bytes stay as they are, and the notes come after. A file with a digital signature keeps it, but a program that checks signatures says that the file was changed after. The guide says so.
- The names in the storage and the shape of its objects are not documented by pdf.js. They are in one file, and a contract test reads the result again, so the pull request of Dependabot for a new pdf.js shows a change.
- `getData()` and `viewer.download()` stay as they are: the file as it was opened. `download(fileName, { notes: true })` saves the copy with the notes; it is not the same running download as the one without. The button of the toolbar does that when there are
  notes to write, unless its input `downloadNotes` is `false`.

### W7. Notes that the file already has

They are drawn by pdf.js, in the canvas, as today. They are not in `viewer.notes.notes`, so neither the JSON nor `toPdf()` has them a second time.

Changing them moves to 0.4, with an analysis of its own. pdf.js can hide, change and delete one (measured), but there is more to it: the canvas must be drawn again while the storage holds an entry; what was deleted must be remembered in the JSON; and an original must
never be deleted when its replacement is not written.

### W8. On the page

- Two `<svg>` in the sheet of each page near the window, between the canvas and the text of the page: the highlights, which multiply their colour with what is under them so that the words stay black, and over it the rest. The effect is on the `<svg>`, as pdf.js
  does. **So highlights are always under the other notes, whatever their layer.** Layers and notes are in order inside each of the two, and in the PDF.
- They have the units of the page, so zoom and turn are only CSS, as for the page (D6, D16).
- They are under the text, so that a selection still works over a note, and a link still wins. A click that selects no text and meets no link looks for the note on top at that point, with geometry. A note wholly under a link is selected from the panel.
- If the import of a part fails, the viewer warns in the console and tries again at the next use.
- Pages that a selection keeps mounted far away have no notes, as they have no canvas. The thumbnails do not show the notes.

### W9. The tools

`WjPdfNoteTool` is `'highlight' | 'text' | 'drawing'`.

- **`highlight`.** The reader selects text, and it is highlighted when the pointer goes up. With a text already selected, choosing the tool highlights it: so it works from the keyboard too. Over more pages it makes one note for each page, and one step of the undo.
  A selection with pages that are not mounted any more is not highlighted, and the viewer says so.
- **`text`.** A click opens a field there. It ends with a click elsewhere or `Escape`; an empty one is no note. A double click on the note, or `Enter` when it is selected, opens it again.
- **`drawing`.** Pen, finger or mouse. The points are thinned at the end, less than half a pixel away from what was seen. The note exists from the end of its first line, and each further line is added to it, one step each. The next line starts a new note after a change of tool, page,
  current layer, style or author, or of the note itself from outside.
- While `text` or `drawing` is on, a surface lies over the text and the links of the page: otherwise a line that starts on a link would open it. The selection of text leaves alone that surface, the handles and the field.
- With `drawing`, `touch-action: pinch-zoom`: one finger draws, two move the page. A second finger while a line is made throws the line away. The wheel, the keys and the scrollbars work as always.
- `Escape` ends what is in progress (it keeps a text and throws a line away), then the selection of the note, then the tool. The tools stay on until then.
- Another document, or `apply()`, throws away what is in progress.
- **Pictures and signatures are not tools.** The components of the library choose a file, or open a small window where the reader draws, types or loads a signature, and then call `add()` with a place in the middle of what is seen; the reader moves it from there. An app can do the same.
  A picture larger than 2,000 pixels is made smaller. The signatures already made are a model of the component, `[(signatures)]`: they belong to the person, not to the document, and the library stores nothing in the browser.
- Not in this version: an eraser: `Delete` and the undo do its work; a marker where there is no text: a drawing with opacity does it.

### W10. Undo

- One history for the document, 100 steps. A step holds the frozen notes and layers before and after, not copies, and their place in the order.
- Steps are: adding, changing, moving and removing a note or a layer, by the reader or by the app. `visible` and `access` are not: `Ctrl+Z` must not unlock what the app locked. A layer that comes back is as it was when it went away.
- A drag, a line, a text from its opening to its end, an `edit()`: one step each. A program that adds 200 notes does it in `edit(…, { undo: false })`, so that the reader does not undo them one by one.
- `undo()` takes the last step that the reader may undo: one that touches a layer which is not open is passed over, and stays. So is a step whose notes were changed since in another way: it may only wait for one that was passed over.
- It puts back the very note that was there, with its `changed`.
- `Ctrl+Z`, `Ctrl+Y`, `Ctrl+Shift+Z`, with `Cmd` on Apple, when the focus is in the viewer, its toolbar or its panel, and not in a field. In the field of a text the undo is that of the browser. No key counts while a word is being composed.

### W11. For everyone

- Each note on the page has a name for screen readers: its kind, its words or its `alt`, and its comment. The notes are not stops of the `Tab` key: there may be thousands.
- The panel (W12) has a list of all the notes, for the keyboard: go to, comment, delete, move to another layer. Going to a note from there gives the focus to it.
- With the focus on the selected note: the arrows move it by 1 point, or 10 with `Shift`; `Delete` deletes it, and the focus goes back to the pages. Without a selected note the arrows scroll, as today. The size is changed with the buttons of its bar. So nothing needs a drag, but drawing
  itself.
- `text` from the keyboard: when its button is pressed with `Enter` or `Space`, the field opens in the middle of the part of the page that is seen.
- What was done is said: highlighted, deleted, undone. The viewer has no `role="status"` of its own today: step C1 adds it.
- With the forced colours of the system the notes keep their colours, as the page does, and the frame takes those of the system.

**As built in the first part of C1:**

- `notes.selected` and `notes.select()` are public, for an app with its own panel. `goTo()` selects too. Neither moves the focus: only a click of the reader does.
- The selection ends when its note is deleted or hidden, and does not come back with the undo. It stays after `apply()` when the same id is still shown.
- The reader moves and deletes only in an `'open'` layer, and can select a note of any layer that is seen.
- A note moves as far as its middle is on the page, so it cannot be lost outside. A highlight does not move: it is of its words.
- A key that is held is one step of the undo. The arrows go where the reader sees them go, on a page that is turned too.
- `Escape` leaves the note also when the focus is on the pages. `Delete` needs the focus on the note.
- The frame lets the pointer through, so the text and the links under it still work. The handles of the second part take it.
- The undo keys work in the pages. The toolbar and the panel get them with their own controls (D1, D2).

**As built in the second part of C1**, the drag and the handles. The small bar is the third:

- The frame takes the pointer only when the note can move. Then the text and the links under it wait until the reader leaves the note.
- Only the drawing of the note moves during a drag, with an SVG `transform`. The note changes once, when the pointer is let go: one step of the undo, and one change for an app that saves.
- `Escape`, a second finger anywhere, a menu that hides the end of the press, a pointer that the browser takes away, and a change of that note or of its layer throw the drag away. A change of another note does not.
- A handle keeps the corner on the other side where it is, and the proportions. The size stays in what the data allows, the longest side does not go under 8 points, and the middle stays on the page.
- A note under 48 pixels on both sides has one handle: four would leave nothing to move it by.
- A note is dragged after it is selected, not with the same press: a finger that scrolls would move the notes it meets.
- The buttons for the size, for who cannot drag (WCAG 2.5.7), come with the bar. #69 is not finished without them.

**As built in the third part of C1**, the small bar:

- It has five colours, smaller and larger, the comment, and delete. A highlight has no size and a picture no colour. A note of a colour that is not among the five has it first, to go back to.
- The light colours are for the highlights, the dark ones for the texts and the drawings. The toolbar shows the same ones, and the app can give its own for each kind, with `notes.colors`: a signal, as `notes.style`. A wrong colour in it is left out.
- It is a part of the page and not of the sheet, so it stays upright on a page that is turned. It is under the note, above it at the end of the page, and over a note as tall as the page. It stays in the window while the note does, and is hidden during a drag.
- It does not move while the pointer is on it: who presses "larger" twice finds the button still there.
- It is over the links and over the frame. A press that begins in it and ends on the page, as when the reader selects what is written in the field, selects no other note.
- It keeps its names when the app changes the language, until another note is selected, as the rest of the notes.
- It is a `toolbar` for the screen readers: one stop of `Tab`, after the note, and the arrows inside.
- The comment is kept when the reader leaves the field or the note, and with `Escape`, which closes only the field. A change of the app does not write over what the reader is writing. What is still being written is lost when the app removes the viewer, or closes the layer.
- In a layer that is not open there is only the comment, to read. Without a comment there is no bar.
- It takes the colours of the toolbar, with no new properties.
- `placeAt()` answers `null` on the bar, so a click there does not write a note in an app that puts one where the reader clicks.

**As built in C2**, the highlighter:

- A line is as tall as its letters and goes along them, also when they are turned or oblique. The pieces of a line that are near are one, so that the colour has no holes between the words.
- The text is highlighted after the click that ends the selection: during it, the click would select the new note. The new note is not selected, and the caret stays at the end of the words.
- With three clicks the line takes the place of the word that the second one has highlighted.
- A finger selects with a long press, which does not end as a press of the mouse: there the reader selects first, and then chooses the tool.
- Another document takes the tool away, so an app that wants it on from the start sets it after `(loaded)`.
- When a page has no room for its note, no page has one.
- A press highlights only what it has selected itself: one on a scrollbar or on a link leaves an old selection alone.

**As built in C3**, the pen:

- There is no surface over the page: while the tool is on, the text and the links let the pointer through.
- The line is painted in an `<svg>` of its own over the page, in pixels of the screen, and stays until its note is on the page: there is no moment without it.
- An undo of the last line leaves the note open for the next one. Any other change of the note closes it.
- A pen has priority over the hand: a finger does not stop its line, and it can begin while a finger is down.
- When the pointer leaves the page, the line goes along the edge.
- The next line begins a new note also when the note has 20,000 numbers: each line checks and paints the whole note again, and each step of the undo keeps the one before. When there is no room at all, the line is taken away and the reader is told.

**As built in C4**, the text:

- There is no surface over the page here either: while the tool is on, the text and the links let the pointer through. A click on a text that is there selects it, and a double click opens it.
- The field is in the page, not over the viewer: it turns and grows with the page. Its size and its place on the page are made with CSS only.
- The field stays, still, until its note is painted: there is no moment without the words.
- The click that ends a text opens no other one. After an empty field it does.
- When the app changes a note that is open, the words of the reader win at the end, and the rest of the change stays. A note that is gone, or whose layer has been closed, takes no words.
- When the page goes out of the DOM, what is written is kept.
- "With the keyboard" is a click without a pointer (`detail` 0) in the second before the tool is set: the app sets a signal, which does not say how.

### W12. Commands and components

- The toolbar gets a group `notes`: a button for each tool, for pictures and for signatures, and undo and redo. `WjPdfCommands.notes` is `boolean`, as the others: which tools are there is an input of the toolbar, `noteTools`. **Off by default**: an app that has not thought of saving would
  let the reader lose their work. The guide shows how to save and apply.
- The side panel can have a third tab, `notes`: the layers, with show, lock, rename, order, add and delete, and the list of the notes with their comments. Its tabs by default stay two. It is loaded with `@defer`, so an app without it does not download it. The part inside is `<wj-pdf-notes>`,
  which can also be used alone; its input `layers`, `true` by default, takes the layers away from the reader. The panel passes it on, as `noteLayers`.
- The selected note has a frame with handles, and a small bar: colour, size, comment, delete.
- An app that only shows notes gives them in a `'fixed'` layer and leaves the tools off: the reader can select a note and read its comment, and nothing else.
- New texts, in English and Italian, and new `--wj-pdf-*` properties. The engine takes the few it needs, such as the name of the first layer, from the texts of the viewer.
- The look is chosen by the owner on a picture, before steps C and D.

**As built in the first part of D1** (the owner chose look A on the pictures: one toolbar, not a second bar for the notes):

- The tools, the undo and the redo are at the end of the toolbar, before the full screen. Under 1000 px of the toolbar there is one button for all, and its menu has the tools with their names.
- Under the button of the tool in use there is what a new note begins with, for that tool only: `notes.style` is written at once. It opens when the reader takes the tool, not when the app does, and closes at the first press on the page, which already draws or writes.
- The highlighter has the colour only: it marks text, so it has no thickness, which the picture showed.
- With the keyboard the text tool opens its field on the page, so the choices stay closed: the arrow down on the button opens them.
- The lines on the numbers are narrower than what a note can have: size from 6 to 72, thickness from 1 to 20, opacity from 10 %. A value of the app outside of them stays, until the reader moves the line.
- The keys of the undo, and `Escape` for the tool, work in the whole toolbar when the command `notes` is on. In its fields they are of the field.
- The buttons come with `@defer`: an app without them does not download them.

**As built in D2**, the panel:

- `<wj-pdf-notes>` is only a light frame. What is in it is an internal component that comes with `@defer`: Angular puts in a file of its own only a component that is not public. So an app with the side panel and without this tab does not download it.
- The layers are in the order of the glass: the highest first. The one where the new notes go is marked. A layer that the reader adds becomes that one, and its name is ready to be written.
- The panel keeps the access of a layer: what cannot be done has no menu. The methods of `viewer.notes` do not refuse, because they are of the app.
- The two lists are grids, with one stop of the keyboard each. A row that goes away with the focus gives it to the nearest one.
- A click on a note gives it the focus, because the reader goes there to work on it. The outline and the thumbnails leave it where it is. For this `goTo()` has `{ focus: true }`, which waits for a page that is far.
- The words of a note and its comment take one line each. The whole is in the title, and for screen readers in the name.
- What the reader writes in a field is theirs. The app may change the name or the comment, move the row or hide the layer: what was written goes on, or is saved. Only a layer that the app locks or removes loses it.
- 500 notes at first, and a button for 500 more.

**As built in the first part of E**, the pictures:

- The public method is `viewer.notes.addPicture(file, { alt })`, so an app with its own toolbar, or a drop, does the same as our button. It resolves to the `id`, or to `null`: an app needs one answer for "it is not there". What reads the file comes with the first picture.
- The place is that of the page of which most is seen, when the file has been read: the reader may scroll meanwhile. The picture is upright as the reader sees the page, 0.75 points for each pixel, at most half of what is seen, and at least 8 points.
- The type is found in the bytes, with the same check as the other notes. Before anything is decoded: at most 50 MB, and 64 million declared pixels.
- Every picture is drawn again, also a small one: the review found that our button gives the app no way to take the place of a photo out of the file, and who reads the notes would have it. A photo that says that it is turned is written upright. The cost: a small JPEG is compressed twice, and a browser that hides what a canvas has (Tor Browser) spoils the picture, as it already did for the large ones and in the PDF. `add()` keeps the bytes.
- A thin picture keeps its shape: to have 8 points it grows as a whole, while all of it is seen.
- As the tools do, it shows the current layer and writes the `author`.
- Known: a turned photo that an app gives with `add()` loses some detail in the PDF, because its size is read as it is stored.
- When it is still over 10 million characters, it is made smaller by 30 % at a time.
- `noteTools` takes `WjPdfNoteButton`: the tools and `'picture'`. A picture is still not a tool, and `viewer.notes.tool` does not know it.
- The button puts down the tool in use, and the picture gets the focus, so that the arrows move it.
- The panel looks as the picture that the owner chose. The lock of a `'fixed'` layer is a picture, not a button.

**As built in the second part of E**, the signatures:

- All are pictures, the drawn ones too. A drawing note would take the thickness and the colours of the pen, its size could not change without its lines, and what an app saves would have two forms. The picture has four pixels for each one of the pad, and no background.
- `[(signatures)]` is a model of the toolbar, which has the button, not of the viewer. An entry is `{ id, name, data }`. What comes from the app is checked as the pictures of the notes are, so an address on the network is never loaded. The declared pixels are counted before anything is decoded. What is wrong is not shown, and stays in the list of the app.
- The window is a `<dialog>` of the browser: what is behind it is inert, and `Escape` closes it. It is downloaded when the reader presses the button.
- Drawing needs a pointer, so there are two other ways, to type and to load. The typed one takes the handwriting font that the system has: none comes with the library.
- It is about as large as people sign, 150 points wide and at most 50 high. For this `addPicture()` takes a `width`.
- To keep a signature is a choice of the reader, off at the start: a computer may be shared.

### W13. What is downloaded

The state, the check of the data, the undo and `export()` are in the engine, because the methods answer at once. What paints the notes, moves the tools and writes the PDF is imported at the first note, tool or `toPdf()`. The components come only with those who use them. The first
part is 5.7 kB compressed at the end of step A1, and `scripts/note-size.test.mjs` holds it there. The selected note takes it to 6.1 kB in C1, and the limit from 6,000 to 6,200 bytes.

## Alternatives considered

| Alternative                                                     | Why not                                                                                                  |
| :-------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------- |
| The editors of pdf.js, `AnnotationEditorUIManager`              | They need the event bus and the look of its viewer (D1), have no layers, and give no data to save        |
| Only the PDF as the saved form                                  | No layers; the whole file is sent and saved for each change; other programs change what we wrote          |
| XFDF, the standard form for notes                               | No layers, and no other program reads our additions. A converter can come later from the same data        |
| Web Annotation of W3C                                           | Made for web pages: it says where a text is, and has nothing for drawings, pictures and layers            |
| Places as a part of the page, 0 to 1                            | Thickness and letters would need the size of the page; each app would have to convert to talk to a PDF tool |
| Notes drawn on the canvas                                       | Each change would draw the whole page again; blurred during the zoom; nothing for screen readers          |
| The notes above the text of the page                            | The words under a highlight could not be selected or copied                                              |
| Highlights in the order of the layers                           | One `<svg>` for each run of highlights. It can come later without a change of the data                   |
| A model, `[(notes)]`                                            | Two owners of the data, and all of it checked again at each stroke of the pen                            |
| A mode that merges note by note                                 | W4: it brings back what was deleted, and depends on clocks                                               |

## Risks

| Risk                                                         | Answer                                                                                      |
| :----------------------------------------------------------- | :------------------------------------------------------------------------------------------ |
| pdf.js changes the shape of what it writes                   | One file, a contract test on each new pdf.js                                                |
| Hostile data in `apply()`                                    | W4, and `ecc:security-reviewer` on A1, A2 and E                                              |
| The first canvas of the pages becomes later                  | The notes come after it. The bench is run again on the steps that touch the page            |
| A page with thousands of drawings                            | 1,000 of 100 points take a frame and a half in Chromium. More are slower, and nothing is lost |
| The reader closes the browser before the app has saved       | `unsaved`, and the example, which saves by itself                                           |
| Two viewers on one document, each saving by itself           | Two states: the last one wins. The guide says so                                             |
| A text looks different in another program                    | Helvetica on the screen as in the file, or what the system has for it                        |
| Acrobat or Preview draw something wrong                      | Asked of the owner with a file from step B, before the tools are finished                    |

## Order of the work

Each one is a pull request, and leaves something that works.

| Step | What                                                                                              | Needs          |
| :--- | :------------------------------------------------------------------------------------------------ | :------------- |
| A1   | The data: the four kinds, layers, undo, check, `export()`, `apply()`, `unsaved`                    |                |
| A2   | The notes on the pages, `goTo()`, `placeAt()`; example, guide, bench                               | A1             |
| B    | `toPdf()` for the four kinds, download with the notes                                             | A1             |
| Look | A picture of the tools, the bar, the panel, chosen by the owner                                   |                |
| C1   | Select, move, size, delete, undo with the keys; the spoken messages                               | A2, look       |
| C2   | `highlight`                                                                                       | C1             |
| C3   | `drawing`                                                                                         | C1             |
| C4   | `text`                                                                                            | C1             |
| D1   | The buttons of the toolbar                                                                        | C2 to C4       |
| D2   | The panel: layers, list, comments                                                                 | C1, look       |
| E    | Pictures and signatures chosen by the reader                                                      | B, D1          |

## Tests

- **Units, A1.** Each method and each refusal, also without a document. Undo: order, limit, layers not open, notes changed since, `edit()`. `unsaved` and `markSaved()`: a change while saving, a partial export, a layer hidden. `apply()`: each check and each limit, wrong types everywhere,
  `__proto__` as an id, a newer version, half of the notes wrong, both modes, the three answers on the document, a call inside `(loaded)`. For many sets of notes, `apply(export())` leaves out nothing.
- **Units, A2 to C.** Hits on each kind; places on the four turns, on a page whose corner is not at 0, 0, and with `UserUnit`; the thinning of the points. **B:** which letters are WinAnsi.
- **Contract, three browsers.** A2: notes of the app on turned pages and at more zooms; the colour of a highlight over black and over white; a selection over a highlight; a link in the same place as a drawing; a note on a page far away with `goTo()`; axe; the example of the guide with notes that
  arrive late; an app without notes does not download the rest. B: `toPdf()` opened again, with a comment on a text, a text that is not WinAnsi, a hidden layer, a picture that cannot be decoded, a file with a password, two at the same time, and one closed meanwhile. C: each tool, over two pages, with the
  keys, `Escape`, a second finger. D: each command from the keyboard.
- **By hand, with the owner.** A pen, a finger, Acrobat and Preview.

## What changes in the plan

- D19: the notes are data of ours, drawn by us, with places in the units of the PDF; a JSON keeps the layers, and the PDF is a copy to give away.
- The milestone 0.3 gets the steps above.
- 0.4 gets the notes that the file already has, and its printing takes the notes of the visible layers.
