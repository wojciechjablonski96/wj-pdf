import { shortText } from './addresses';
import type { WjPdfNote } from './note-types';

/** Enough for a name that is said, or for a row. */
const MAX_WORDS = 200;

/** What a note says or shows, on one line. Empty when it has no words. */
export function wordsOf(note: WjPdfNote): string {
  if (note.kind === 'drawing') return '';
  return shortText(note.kind === 'picture' ? note.alt : note.text, MAX_WORDS);
}

export function commentOf({ comment }: WjPdfNote): string {
  return shortText(comment, MAX_WORDS);
}

/** What a note is, and what it says, for screen readers. */
export function nameOfNote(note: WjPdfNote, kindName: (kind: WjPdfNote['kind']) => string): string {
  return [kindName(note.kind), wordsOf(note), commentOf(note)].filter(Boolean).join(', ');
}
