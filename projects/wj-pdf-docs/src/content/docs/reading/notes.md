---
title: Notes
description: Highlights, texts, drawings and pictures over a document, in layers that your app saves and applies again.
---

`viewer.notes` keeps notes over the open document: highlights, texts, drawings and pictures. They are in layers, as sheets of glass over the pages: one for the teacher, one for the student, each shown or hidden as a whole. The file does not change.

The notes are yours to save. The library gives them as plain data, and stores nothing by itself.

:::caution
This version has the data of the notes only. They are not drawn on the pages yet, and the reader has no tools to write them.
:::

## Saving and applying again

```ts
@Component({
  selector: 'app-root',
  imports: [WjPdfViewer],
  template: `
    <button type="button" [disabled]="!canSave()" (click)="save()">Save</button>
    @if (viewer().notes.incomplete()) {
      <p role="alert">Some notes could not be read. Saving is off, so that they are not lost.</p>
    }
    <wj-pdf-viewer src="/report.pdf" (loaded)="load()" />
  `,
})
export class App {
  protected readonly viewer = viewChild.required(WjPdfViewer);
  protected readonly canSave = computed(() => {
    const { unsaved, incomplete } = this.viewer().notes;
    return unsaved() && !incomplete();
  });

  /** The document is open: its notes can go over it. */
  protected load(): void {
    const saved = localStorage.getItem('notes of report.pdf');
    if (saved) this.viewer().notes.apply(JSON.parse(saved));
  }

  protected save(): void {
    const { notes } = this.viewer();
    const data = notes.export();
    if (!data) return;
    localStorage.setItem('notes of report.pdf', JSON.stringify(data));
    notes.markSaved(data);
  }
}
```

- Another document **forgets the notes** of the one before. Save them first: `unsaved()` says whether there is something to lose.
- Call `markSaved()` with the data that you saved, once it is safe. What the reader changes while your server answers stays unsaved.
- `apply()` takes data from anywhere, and checks all of it. What is wrong is left out, and the answer says how much. Then `incomplete()` is `true`: saving now would lose what was left out. If you save all the same, `markSaved()` ends it.
- `localStorage` is the shortest example, not the best place: it holds about 5 MB, so one large picture makes `setItem()` fail, and everybody who uses the same browser sees the same notes. Real notes belong on your server, with the reader they are of.
- The data knows its document. `apply()` refuses the notes of another one, unless you say `anyDocument: true`. A new version of the same document takes them, and the answer says `'changed'`.

## Layers

```ts
const { notes } = this.viewer();
notes.addLayer({ id: 'teacher', name: 'Teacher', access: 'fixed' });
notes.addLayer({ id: 'mine', name: 'My notes' });
notes.setCurrentLayer('mine');

// Only one layer goes to the server, and only one is replaced by what comes from it.
send(notes.export({ layers: ['mine'] }));
notes.apply(teacherData, { mode: 'layers', layers: ['teacher'] });
```

When the data is not of this reader, **say which layers you take from it**, as here. Without `layers`, data with a layer `mine` would take the place of the reader's notes, and the undo does not bring them back.

The current layer is where the reader writes. Without one, the first note makes it.

`access` says what the reader may do with the notes of a layer. It never stops your app, and it is not a protection: who has the data can read and change it. Data from outside can also bring a `'fixed'` layer, that the reader cannot remove: if you take files from your users, change its `access` after `apply()`.

## Writing notes from the app

```ts
const id = notes.add({ kind: 'text', page: 2, x: 72, y: 700, text: 'Check this number' });
if (id) notes.change(id, { color: '#c92a2a' });

// One step of the undo for both, or none with `{ undo: false }`. Not for what comes after an `await`.
notes.edit(() => {
  notes.addLayer({ id: 'review', name: 'Review' });
  notes.add({ kind: 'drawing', page: 1, layer: 'review', lines: [[72, 72, 300, 72]] });
});
notes.undo();
```

- Places are in points, 72 to an inch, from the bottom of the page upwards, as in the file. Zoom and rotation do not change them.
- A method that cannot do what you ask changes nothing, and answers `false` or `null`.
- What a new note does not say comes from `notes.style`, a signal that you can write.
- To show who wrote a note, give its `author`. The library does not know the reader.

## What to know

- A document takes 100 layers and 20,000 notes; a text has at most 10,000 characters, and a picture 10 million characters of base64. All the notes together have at most 100 million characters and 5 million numbers. A note over a limit is refused.
- The undo has 100 steps. It passes over the layers that are locked, and what your app has changed since. To show, hide or lock a layer is not a step.
- Places are rounded to a hundredth of a point.
- The texts of a note, its author, and the names of the layers are only texts: show them with `{{ }}`, never as HTML.

All the members are in the [reference](../../reference/#wjpdfnotes).
