import { BREAK, foldQuery } from './folded-text';

/** What to look for, and how. */
export interface SearchSettings {
  readonly query: string;
  readonly matchCase: boolean;
  readonly matchAccents: boolean;
  readonly wholeWord: boolean;
}

/** The browser refuses very long expressions, and the time grows with the length. */
export const MAX_QUERY = 200;

/** The marks that Latin, Greek and Cyrillic share. In other scripts a mark is part of the letter. */
const ACCENT = String.raw`[[\u0300-\u036f][\u1ab0-\u1aff][\u1dc0-\u1dff][\u20d0-\u20ff][\ufe20-\ufe2f]]`;
const ACCENTS = new RegExp(ACCENT, 'gv');
/** They make another letter of a Japanese one. */
const VOICED = String.raw`(?:\u3099|\u309a)`;
const IN_WORD = String.raw`[\p{L}\p{N}\p{M}_${BREAK}]`;

/** Letters with a stroke, or without their dot: Unicode does not take them apart. */
const STROKES = ['lł', 'LŁ', 'dđ', 'DĐ', 'oø', 'OØ', 'hħ', 'HĦ', 'tŧ', 'TŦ', 'iı'];
const STROKE_OF = new Map(
  STROKES.flatMap((pair) => [...pair].map((letter) => [letter, `[${pair}]`])),
);

function escaped(letter: string): string {
  return letter.replace(/[\\^$.*+?()[\]{}|/]/gu, String.raw`\$&`);
}

function letterPattern(letter: string, matchAccents: boolean): string {
  if (letter === '-') {
    return `[\\-${BREAK}]`;
  }
  if (letter === BREAK) {
    return `[\\-${BREAK}]?`;
  }
  return (!matchAccents && STROKE_OF.get(letter)) || escaped(letter);
}

/** Between two letters of the query a line of the page may end. */
function mayBreak(letter: string, next: string | undefined): boolean {
  const isHyphen = (sign: string) => sign === '-' || sign === BREAK;
  return next !== undefined && !isHyphen(letter) && !isHyphen(next) && !/\p{M}/u.test(next);
}

/** Also a query whose characters become too many: a single one can stand for eighteen letters. */
export function isTooLong(query: string): boolean {
  return (
    query.trim().length > MAX_QUERY || foldQuery(query).replace(ACCENTS, '').length > MAX_QUERY
  );
}

/** Finds a query in a `FoldedText`. `null` for a query with nothing to look for, or too long. */
export function searchPattern(settings: SearchSettings): RegExp | null {
  const { query, matchCase, wholeWord } = settings;
  const folded = isTooLong(query) ? '' : foldQuery(query);
  if (!folded) {
    return null;
  }
  const bare = folded.replace(ACCENTS, '');
  // Only an accent: that is what to look for.
  const matchAccents = settings.matchAccents || !bare;
  const letters = [...(matchAccents ? folded : bare)];
  const parts = letters.map(
    (letter, i) =>
      letterPattern(letter, matchAccents) +
      (matchAccents ? '' : `${ACCENT}*`) +
      (mayBreak(letter, letters[i + 1]) ? `${BREAK}?` : ''),
  );
  const after = matchAccents ? `(?!${ACCENT}|${VOICED})` : `(?!${VOICED})`;
  const pattern = parts.join('') + after;
  return new RegExp(
    wholeWord ? `(?<!${IN_WORD})${pattern}(?!${IN_WORD})` : pattern,
    matchCase ? 'gv' : 'giv',
  );
}
