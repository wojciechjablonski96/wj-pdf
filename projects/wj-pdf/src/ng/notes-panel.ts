import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from '@angular/core';

import { NotesList } from './notes-list';
import type { WjPdfViewer } from './viewer';

/**
 * The layers of the notes, and the notes in them. It is optional: it uses only the public members of the
 * viewer. It takes the height that the app gives. What is in it comes when it is needed: an app that has
 * the side panel, and not its tab for the notes, does not download it.
 */
@Component({
  selector: 'wj-pdf-notes',
  imports: [NotesList],
  templateUrl: './notes-panel.html',
  styleUrl: '../core/notes-panel.css',
  // The styles are shared with the panels of the other frameworks, and use class names only.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wj-pdf-notes-panel' },
})
export class WjPdfNotesPanel {
  /** The viewer of the document. */
  readonly viewer = input.required<WjPdfViewer>();
  /** Whether the reader sees the layers, and may move a note to another one. */
  readonly layers = input(true);
}
