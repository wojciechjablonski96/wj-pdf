/** The text of a page as it is searched, and the way back to the text of the page. */
export interface FoldedText {
  readonly text: string;
  /** Where in the page a hit begins that begins here. Of a letter written as two, its start. */
  readonly startOf: (position: number) => number;
  /** Where in the page a hit ends that ends here. Of a letter written as two, its end. */
  readonly endOf: (position: number) => number;
  /** Whether the page has more than the limit. */
  readonly isCut: boolean;
}

/**
 * A hyphen at the end of a line inside a word: nobody knows whether it belongs to the word. A page
 * cannot have this character, because it is one of `UNSEEN`.
 */
export const BREAK = '\u0002';

/** They are not text, or have no width. */
const UNSEEN = String.raw`\0\u0002\u00ad\u200b\u2060\ufeff`;
const JAPANESE = String.raw`\p{scx=Han}\p{scx=Hira}\p{scx=Kana}`;

/**
 * The most accents that go together, as in the stream-safe text of Unicode: to put them in order takes
 * a time that grows with the square of their number.
 */
const MARKS = String.raw`\p{M}{0,30}`;

/** The first that matches wins. What none of them matches is searched as it is. */
const RULES = [
  { name: 'broken', pattern: String.raw`(?<=\p{L}${MARKS})[\-\u2010\u00ad][^\S\n]*\n\s*(?=\p{L})` },
  { name: 'hyphen', pattern: String.raw`(?<=\S)[\-\u2010][^\S\n]*\n\s*` },
  { name: 'joined', pattern: String.raw`(?<=[${JAPANESE}])[^\S\n]*\n\s*(?=[${JAPANESE}])` },
  { name: 'blank', pattern: String.raw`[\s${UNSEEN}]{2,}|[^\S ]|[${UNSEEN}]` },
  {
    name: 'korean',
    pattern: String.raw`[\u1100-\u115f][\u1160-\u11a7][\u11a8-\u11ff]?|[\uac00-\ud7a3]`,
  },
  { name: 'letter', pattern: String.raw`[^\0-\x7f]${MARKS}|[!-~](?=\p{M})${MARKS}` },
] as const;
type Rule = (typeof RULES)[number]['name'];

const SPECIAL = new RegExp(
  RULES.map(({ name, pattern }) => `(?<${name}>${pattern})`).join('|'),
  'gu',
);
const BLANK = new RegExp(String.raw`[^\S${UNSEEN}]`, 'u');

const SIGNS: Readonly<Record<string, string>> = {
  ...Object.fromEntries([...'\u2018\u2019\u201a\u201b'].map((quote) => [quote, "'"])),
  ...Object.fromEntries([...'\u201c\u201d\u201e\u201f'].map((quote) => [quote, '"'])),
  ...Object.fromEntries(
    [...'\u2010\u2011\u2012\u2013\u2014\u2015\u2212'].map((dash) => [dash, '-']),
  ),
  '\u2044': '/',
};
const SIGN = new RegExp(`[${Object.keys(SIGNS).join('')}]`, 'gu');

function lettersOf(piece: string): string {
  const letters = piece.normalize('NFKD').replace(SIGN, (sign) => SIGNS[sign]);
  // An accent alone is a blank with an accent, for Unicode.
  return letters.startsWith(' ') ? piece : letters;
}

const FOLDS: Readonly<Record<Rule, (piece: string) => string>> = {
  broken: () => BREAK,
  hyphen: () => '-',
  joined: () => '',
  blank: (piece) => (BLANK.test(piece) ? ' ' : ''),
  korean: (piece) => piece.normalize('NFC'),
  letter: lettersOf,
};

/**
 * Parts of the two texts, one after the other: where each begins. In a part with the same length in
 * both, the characters go in pairs. Any other goes as a whole.
 */
class Parts {
  private readonly folded: Uint32Array;
  private readonly page: Uint32Array;

  /** Where each part begins: in the folded text, and in the page. */
  constructor(folded: readonly number[], page: readonly number[]) {
    // They take much less memory than the lists.
    this.folded = Uint32Array.from(folded);
    this.page = Uint32Array.from(page);
  }

  startOf(position: number): number {
    const part = this.partAt(position);
    return this.page[part] + (this.isInPairs(part) ? position - this.folded[part] : 0);
  }

  endOf(position: number): number {
    const part = this.partAt(position - 1);
    return this.isInPairs(part)
      ? this.page[part] + position - this.folded[part]
      : this.page[part + 1];
  }

  /** The last part that begins at a position or before: those before it there are empty. */
  private partAt(position: number): number {
    let first = 0;
    let end = this.folded.length;
    while (end - first > 1) {
      const middle = (first + end) >> 1;
      if (this.folded[middle] <= position) {
        first = middle;
      } else {
        end = middle;
      }
    }
    return first;
  }

  private isInPairs(part: number): boolean {
    const { folded, page } = this;
    const isLast = part === folded.length - 1;
    return isLast || folded[part + 1] - folded[part] === page[part + 1] - page[part];
  }
}

/**
 * Prepares the text of a page, so that a reader finds what they mean. A query goes through it too. It
 * gives at most `limit` characters: one of the page can become eighteen.
 */
export function foldText(page: string, limit = Infinity): FoldedText {
  const folded = [0];
  const starts = [0];
  const addPart = (at: number, start: number) => {
    if (folded.at(-1) !== at || starts.at(-1) !== start) {
      folded.push(at);
      starts.push(start);
    }
  };
  let text = '';
  let done = 0;
  for (const { 0: piece, index, groups } of page.matchAll(SPECIAL)) {
    if (text.length > limit) {
      break;
    }
    const rule = RULES.find(({ name }) => groups?.[name] !== undefined);
    const letters = rule ? FOLDS[rule.name](piece) : piece;
    text += page.slice(done, index);
    done = index + piece.length;
    if (letters.length === piece.length) {
      text += letters;
    } else {
      addPart(text.length, index);
      text += letters;
      addPart(text.length, done);
    }
  }
  text += page.slice(done);
  const parts = new Parts(folded, starts);
  return {
    text: text.slice(0, limit),
    startOf: (position) => parts.startOf(position),
    endOf: (position) => parts.endOf(position),
    isCut: text.length > limit,
  };
}

/** The query, as it can be found in a `FoldedText`. */
export function foldQuery(query: string): string {
  return foldText(query).text.trim();
}
