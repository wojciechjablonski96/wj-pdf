import { checkMember, isRecord } from './note-check';
import type { WjPdfNote, WjPdfNoteStyle } from './note-types';

export const NOTE_STYLE: WjPdfNoteStyle = Object.freeze({
  highlight: Object.freeze({ color: '#ffdd57', opacity: 1 }),
  text: Object.freeze({ color: '#000000', size: 14 }),
  drawing: Object.freeze({ color: '#e03131', opacity: 1, thickness: 2 }),
});

/** What a note of this kind begins with. A wrong value of the app counts as the one of the library. */
export function startOf(
  kind: WjPdfNote['kind'],
  style: unknown,
): Readonly<Record<string, unknown>> {
  const start: Record<string, unknown> = {};
  if (kind === 'text' || kind === 'picture') start['rotation'] = 0;
  // A picture has no style, and nobody has checked the kind yet.
  if (kind === 'picture' || !Object.hasOwn(NOTE_STYLE, kind)) return start;
  const given = isRecord(style) ? style[kind] : null;
  for (const [name, usual] of Object.entries(NOTE_STYLE[kind])) {
    start[name] = checkMember(kind, name, isRecord(given) ? given[name] : null) ?? usual;
  }
  return start;
}
