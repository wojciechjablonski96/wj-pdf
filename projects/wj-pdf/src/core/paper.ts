/** In millimetres. */
interface Sides {
  readonly width: number;
  readonly height: number;
}

export interface Paper extends Sides {
  /** `null` when it is none of the common ones. */
  readonly name: string | null;
}

const MILLIMETRES = 25.4 / 96;

/** The short side first. */
const PAPERS: readonly (readonly [name: string, short: number, long: number])[] = [
  ['A3', 297, 420],
  ['A4', 210, 297],
  ['A5', 148, 210],
  ['Letter', 215.9, 279.4],
  ['Legal', 215.9, 355.6],
];

/** The paper of a page whose sides are in CSS pixels, of which an inch has 96. */
export function paperOf(page: { readonly width: number; readonly height: number }): Paper {
  const width = page.width * MILLIMETRES;
  const height = page.height * MILLIMETRES;
  const [short, long] = [Math.min(width, height), Math.max(width, height)];
  const paper = PAPERS.find((it) => Math.abs(it[1] - short) <= 1 && Math.abs(it[2] - long) <= 1);
  return { width: Math.round(width), height: Math.round(height), name: paper?.[0] ?? null };
}
