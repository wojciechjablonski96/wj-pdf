import { checkMember, isRecord } from './note-check';
import { pictureSize } from './picture-size';

/** A signature that the reader has kept, as plain data, to save. It is a picture: it proves nothing. */
export interface WjPdfSignature {
  readonly id: string;
  /** What screen readers say of it, and the `alt` of the notes made from it. */
  readonly name: string;
  /** A PNG, a JPEG or a WebP, as an address that begins with `data:`. */
  readonly data: string;
}

/** A signature as a file, and how it goes on a page. */
export interface PlacedSignature {
  readonly file: Blob;
  readonly options: { readonly alt: string; readonly width: number };
}

/** In points. About as large as people sign, whatever the size of its picture. */
const WIDEST = 150;
const HIGHEST = 50;
/** The largest that the window makes. */
const MAX_PIXELS = 4_000_000;
/** Of all those that are shown: a small file can be a very large picture. */
const MAX_SHOWN = { count: 100, pixels: 64_000_000 };

/** How many pixels it has, or `null` when it is not a signature that can be shown and used. */
function pixelsOf(one: unknown): number | null {
  if (
    !isRecord(one) ||
    typeof one['id'] !== 'string' ||
    typeof one['name'] !== 'string' ||
    one['name'].trim() === '' ||
    checkMember('picture', 'alt', one['name']) === undefined ||
    checkMember('picture', 'data', one['data']) === undefined
  ) {
    return null;
  }
  const size = pictureSize(one['data'] as string);
  const pixels = size ? size.width * size.height : Infinity;
  return pixels <= MAX_PIXELS ? pixels : null;
}

/** What the app gave as a list, also with what is wrong in it: it is not ours to delete. */
export function listOf(given: unknown): readonly WjPdfSignature[] {
  return Array.isArray(given) ? (given as WjPdfSignature[]) : [];
}

/** Those that can be shown, each `id` once: they may come from a server. When they are too many, the last ones. */
export function signaturesIn(given: unknown): readonly WjPdfSignature[] {
  const shown = new Map<string, WjPdfSignature>();
  let free = MAX_SHOWN.pixels;
  for (const one of [...listOf(given)].reverse()) {
    const pixels = shown.size < MAX_SHOWN.count ? pixelsOf(one) : null;
    if (pixels !== null && pixels <= free && !shown.has(one.id)) {
      free -= pixels;
      shown.set(one.id, one);
    }
  }
  return [...shown.values()].reverse();
}

/** Two with the same name must not look the same to who does not see them. */
export function labelled(
  signatures: readonly WjPdfSignature[],
): readonly { readonly one: WjPdfSignature; readonly label: string }[] {
  const times = new Map<string, number>();
  return signatures.map((one) => {
    const time = (times.get(one.name) ?? 0) + 1;
    times.set(one.name, time);
    return { one, label: time === 1 ? one.name : `${one.name} (${time})` };
  });
}

/** Nothing when it is not what it says: then no picture is found in it, and the reader is told. */
function bytesOf(data: string): Uint8Array<ArrayBuffer> {
  try {
    return Uint8Array.from(atob(data.slice(data.indexOf(',') + 1)), (letter) =>
      letter.charCodeAt(0),
    );
  } catch {
    return new Uint8Array();
  }
}

/** Not with `fetch()`: the rules of a page for what it loads often leave `data:` out. */
export function placedAs({ name, data }: Pick<WjPdfSignature, 'name' | 'data'>): PlacedSignature {
  const { width, height } = pictureSize(data)!;
  return {
    file: new Blob([bytesOf(data)]),
    options: { alt: name, width: Math.min(WIDEST, (HIGHEST * width) / height) },
  };
}
