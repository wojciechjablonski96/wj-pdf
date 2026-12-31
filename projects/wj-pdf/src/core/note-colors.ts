import type { NoteTexts } from './texts';

export interface NoteColor {
  /** The text that names it. */
  readonly name: keyof NoteTexts;
  /** As in a note: `#rrggbb`, in small letters. */
  readonly color: string;
}

/** Light: the words under a highlight must still be read. The first is what a new one begins with. */
export const LIGHT_COLORS: readonly NoteColor[] = [
  { name: 'yellow', color: '#ffdd57' },
  { name: 'green', color: '#8be28b' },
  { name: 'blue', color: '#80c7ff' },
  { name: 'pink', color: '#ff9ec4' },
  { name: 'coral', color: '#ff8a70' },
];

/** Dark: what is written or drawn must be seen on the paper. */
export const DARK_COLORS: readonly NoteColor[] = [
  { name: 'black', color: '#000000' },
  { name: 'red', color: '#e03131' },
  { name: 'pink', color: '#c2255c' },
  { name: 'green', color: '#2b7a37' },
  { name: 'blue', color: '#3558a8' },
];

/** What the reader chooses from. A note of another colour has it first, to go back to. */
export function colorsFor(isHighlight: boolean, color: string): readonly NoteColor[] {
  const usual = isHighlight ? LIGHT_COLORS : DARK_COLORS;
  const isUsual = usual.some((one) => one.color === color);
  return isUsual ? usual : [{ name: 'otherColor', color }, ...usual];
}
