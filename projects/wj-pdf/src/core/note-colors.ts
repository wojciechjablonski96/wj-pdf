import { checkMember, isRecord } from './note-check';
import type { WjPdfNoteColor, WjPdfNoteTool } from './note-types';
import type { NoteTexts } from './texts';

/** The text that names each colour, and the colour as in a note: `#rrggbb`, in small letters. */
type Colors = readonly (readonly [name: keyof NoteTexts, color: string])[];

/** Light: the words under a highlight must still be read. The first is what a new one begins with. */
const LIGHT: Colors = [
  ['yellow', '#ffdd57'],
  ['green', '#8be28b'],
  ['blue', '#80c7ff'],
  ['pink', '#ff9ec4'],
  ['coral', '#ff8a70'],
];

/** Dark: what is written or drawn must be seen on the paper. */
const DARK: Colors = [
  ['black', '#000000'],
  ['red', '#e03131'],
  ['pink', '#c2255c'],
  ['green', '#2b7a37'],
  ['blue', '#3558a8'],
];

/** Those of the app without what is wrong in them, each colour once. */
function checkedColors(kind: WjPdfNoteTool, given: readonly unknown[]): readonly WjPdfNoteColor[] {
  const names = new Map<string, string>();
  for (const one of given) {
    const { name, color } = isRecord(one) ? one : {};
    const good = checkMember(kind, 'color', color) as string | undefined;
    if (good && !names.has(good) && typeof name === 'string' && name.trim()) {
      names.set(good, name);
    }
  }
  return [...names].map(([color, name]) => ({ name, color }));
}

/**
 * What the reader chooses from: the colours that the app gives for this kind of note, or ours. A note of
 * another colour has it first, to go back to.
 */
export function colorsFor(
  kind: WjPdfNoteTool,
  color: string,
  given: unknown,
  texts: NoteTexts,
): readonly WjPdfNoteColor[] {
  const own = isRecord(given) ? given[kind] : null;
  const usual = kind === 'highlight' ? LIGHT : DARK;
  const colors = Array.isArray(own)
    ? checkedColors(kind, own)
    : usual.map(([name, one]) => ({ name: texts[name], color: one }));
  const isThere = colors.some((one) => one.color === color);
  return isThere ? colors : [{ name: texts.otherColor, color }, ...colors];
}
