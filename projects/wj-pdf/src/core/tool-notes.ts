import { isName } from './note-check';
import type { Notes } from './notes';

/** The reader must see what they write. */
export function showCurrentLayer(notes: Pick<Notes, 'currentLayer' | 'changeLayer'>): void {
  const current = notes.currentLayer();
  if (current !== null) notes.changeLayer(current, { visible: true });
}

/** Who writes, for a new note. Nothing when the app does not say it, or says it in a wrong way. */
export function authorOf(notes: Pick<Notes, 'author'>): { readonly author?: string } {
  const author = notes.author();
  return author && isName(author) ? { author } : {};
}
