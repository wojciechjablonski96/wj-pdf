import type { PDFDocumentProxy } from 'pdfjs-dist';

import { dataOf, type OpenFile } from './document-data';
import { toError } from './errors';
import type { Size } from './layout';
import { areasOf } from './note-areas';
import { boxAround, LINE_HEIGHT, linesOf, rightOf, type NoteBox } from './note-shapes';
import type {
  WjPdfDrawing,
  WjPdfHighlight,
  WjPdfNote,
  WjPdfPicture,
  WjPdfTextNote,
} from './note-types';
import { MAX_DECLARED, pictureSize } from './picture-size';

// pdf.js does not document the names in its storage, nor the shape of what is in it. All that this library
// knows of them is in this file, and the contract tests read the result again.

/** As the editors of pdf.js name what they store: it writes only those as new notes. */
const KEY = 'pdfjs_internal_editor_wj_';
/** The kinds of notes, in pdf.js. */
const KIND = { text: 3, highlight: 9, picture: 13, drawing: 15 };

/** How many pixels a picture has at most for a point of the page: those that a screen shows at 400 %. */
const PIXELS_PER_POINT = (4 * 96) / 72;
/** Of one picture: what every browser can draw. */
const MAX_PIXELS = 16_000_000;
const MAX_SIDE = 8_192;
/** Of all the pictures together, which are in the memory at the same time, with 4 bytes for each pixel. */
const MAX_ALL_PIXELS = 64_000_000;

/** The place of the window with the comment, in the programs that have one. */
const COMMENT = { width: 180, height: 100 };

const FONT = 'Helvetica, Arial, sans-serif';
/** The letters of a program may be wider than those of this browser. */
const ROOM = 1.1;

/** Every program has these letters: those of WinAnsi, as pdf.js writes them. */
const PLAIN = /^[\x20-\x7e\xa1-\xac\xae-\xffŒœŠšŸŽžƒˆ˜–—‘’‚“”„†‡•…‰‹›€™\n]*$/;

type Rect = [left: number, bottom: number, right: number, top: number];

/** What pdf.js writes for a note. */
interface Stored extends Readonly<Record<string, unknown>> {
  readonly annotationType: number;
  readonly pageIndex: number;
  readonly rect: Rect;
  readonly rotation: number;
}

/** A note with a picture, before the picture is made. */
interface Planned {
  /** In pixels. */
  readonly size: Size;
  /** `null` when it cannot be read. */
  readonly draw: (size: Size) => Promise<ImageBitmap | null>;
  readonly store: (bitmap: ImageBitmap) => Stored;
}

/** The part of a text that is on its page: from its left and its top, in points, to its right and down. */
interface TextPart extends Size {
  readonly left: number;
  readonly top: number;
}

type Warn = (message: string) => void;

/** What a text is in the file: its lines, or `null` when it has letters that not every program has. */
export function plainText(text: string): string | null {
  const plain = linesOf(text)
    .join('\n')
    .normalize('NFC')
    .replaceAll(/[\t\xa0]/g, ' ');
  return PLAIN.test(plain) ? plain : null;
}

/** What pdf.js draws on the pages that it prints. */
export type PrintedNotes = PDFDocumentProxy['annotationStorage']['print'];

/** The last save of each document. Two at the same time would give the same numbers to their objects. */
const saves = new WeakMap<object, Promise<unknown>>();

/**
 * The bytes of the file with these notes in it, from the lowest. `null` when the document is closed
 * meanwhile.
 */
export function writeNotes(
  file: OpenFile & { readonly document: PDFDocumentProxy },
  notes: readonly WjPdfNote[],
  warn?: Warn,
): Promise<Uint8Array | null> {
  const { document: pdf } = file;
  const save = async () => {
    const data = await dataOf(file);
    const stored = data && (await untilClosed(file.closed, storedOf(file, notes, warn)));
    if (!stored) {
      return null;
    }
    // Without notes pdf.js would give the same bytes, and a warning.
    return stored.length
      ? untilClosed(
          file.closed,
          withStored(pdf, stored, () => pdf.saveDocument()),
        )
      : data;
  };
  const result = (saves.get(pdf) ?? Promise.resolve()).then(save);
  saves.set(
    pdf,
    result.catch(() => null),
  );
  return result.catch((cause: unknown) => {
    throw toError(cause);
  });
}

/** `null` as soon as the document is closed: pdf.js may never answer any more. */
function untilClosed<T>(closed: AbortSignal, result: Promise<T>): Promise<T | null> {
  return new Promise((resolve, reject) => {
    const giveUp = () => resolve(null);
    if (closed.aborted) giveUp();
    closed.addEventListener('abort', giveUp);
    result
      .finally(() => closed.removeEventListener('abort', giveUp))
      .then(resolve, (cause: unknown) => (closed.aborted ? giveUp() : reject(toError(cause))));
  });
}

/**
 * What pdf.js needs to draw these notes on the pages that it prints, from the lowest. It does not wait
 * for a save: that has a turn for the numbers of the new objects, and here there are none.
 */
export async function printedNotes(
  file: OpenFile & { readonly document: PDFDocumentProxy },
  notes: readonly WjPdfNote[],
  warn?: Warn,
): Promise<PrintedNotes> {
  const stored = await storedOf(file, notes, warn);
  // A copy, which also takes the pictures with it.
  return withStored(file.document, stored, () => file.document.annotationStorage.print);
}

/** Nothing waits in here, so that nobody else finds the notes in the storage. */
function withStored<T>(pdf: PDFDocumentProxy, stored: readonly Stored[], use: () => T): T {
  const storage = pdf.annotationStorage;
  stored.forEach((note, index) => storage.setValue(KEY + index, note));
  try {
    return use();
  } finally {
    stored.forEach((_, index) => storage.remove(KEY + index));
  }
}

/** In the order of the screen, where the highlights are under the others. */
async function storedOf(
  { document: pdf, closed }: OpenFile & { readonly document: PDFDocumentProxy },
  notes: readonly WjPdfNote[],
  warn?: Warn,
): Promise<Stored[]> {
  const isHighlight = ({ kind }: WjPdfNote) => kind === 'highlight';
  const inOrder = [...notes.filter(isHighlight), ...notes.filter((note) => !isHighlight(note))];
  const planned = new Map<WjPdfNote, Planned>();
  for (const note of inOrder) {
    const plan = await planOf(note, pdf);
    if (plan) planned.set(note, plan);
  }
  const pixels = [...planned.values()].reduce((sum, { size }) => sum + size.width * size.height, 0);
  const share = Math.min(1, Math.sqrt(MAX_ALL_PIXELS / pixels));
  const stored: Stored[] = [];
  for (const note of inOrder) {
    if (closed.aborted) break;
    const plan = planned.get(note);
    // One after the other: a photo takes much more memory before it is made smaller.
    const bitmap = plan && (await plan.draw(scaled(plan.size, share)));
    if (bitmap === null) {
      warn?.('A picture in the notes cannot be read: the PDF is without it.');
    } else {
      stored.push(plan && bitmap ? plan.store(bitmap) : storedNote(note));
    }
  }
  return stored;
}

/** Whole pixels, and at least one. */
function scaled({ width, height }: Size, scale: number): Size {
  // 384 may be here as 383.99999.
  const whole = (side: number) => Math.max(1, Math.floor(side * scale + 0.001));
  return { width: whole(width), height: whole(height) };
}

/** As large as it is useful, and possible. */
function possible({ width, height }: Size): Size {
  const side = MAX_SIDE / Math.max(width, height);
  return scaled({ width, height }, Math.min(1, side, Math.sqrt(MAX_PIXELS / (width * height))));
}

/** The picture that a note needs, if it needs one. */
async function planOf(note: WjPdfNote, pdf: PDFDocumentProxy): Promise<Planned | null> {
  if (note.kind === 'picture') {
    return planOfPicture(note);
  }
  if (note.kind === 'text' && plainText(note.text) === null) {
    const { view } = await pdf.getPage(note.page);
    return planOfText(note, partOnPage(note, view));
  }
  return null;
}

function planOfPicture(note: WjPdfPicture): Planned {
  const { data, width, height, rotation } = note;
  const store = (bitmap: ImageBitmap) => storedPicture(note, bitmap);
  const size = pictureSize(data);
  if (!size || size.width * size.height > MAX_DECLARED) {
    return { size: { width: 0, height: 0 }, draw: async () => null, store };
  }
  const [across, down] = rotation % 180 ? [height, width] : [width, height];
  const needed = Math.max(across / size.width, down / size.height) * PIXELS_PER_POINT;
  const scale = Math.min(1, needed);
  return {
    size: possible({ width: size.width * scale, height: size.height * scale }),
    draw: (pixels) => drawPicture(data, pixels).catch(() => null),
    store,
  };
}

function planOfText(note: WjPdfTextNote, part: TextPart): Planned {
  const { width, height } = part;
  return {
    size: possible({ width: width * PIXELS_PER_POINT, height: height * PIXELS_PER_POINT }),
    draw: async (pixels) => drawText(note, part, pixels),
    store: (bitmap) => storedStamp(note, part, bitmap),
  };
}

/** A line can be much longer than the page: as one picture, nobody could read it. */
function partOnPage(note: WjPdfTextNote, view: readonly number[]): TextPart {
  const { x, y, rotation } = note;
  const all = textSize(note);
  const [right, up] = rightOf(rotation);
  // From where to where the page is, from the corner of the text and in this direction.
  const along = (dx: number, dy: number) =>
    [0, 2].map((at) => (view[at] - x) * dx + (view[at + 1] - y) * dy).sort((a, b) => a - b);
  const [fromLeft, toRight] = along(right, up);
  const [fromTop, toBottom] = along(up, -right);
  const left = Math.max(0, fromLeft);
  const top = Math.max(0, fromTop);
  const width = Math.min(all.width, toRight) - left;
  const height = Math.min(all.height, toBottom) - top;
  // One that is outside the page is not seen in any case.
  return width > 0 && height > 0 ? { left, top, width, height } : { left: 0, top: 0, ...all };
}

async function drawPicture(data: string, { width, height }: Size): Promise<ImageBitmap> {
  const image = new Image();
  image.src = data;
  await image.decode();
  return drawn({ width, height }, (context) => context.drawImage(image, 0, 0, width, height));
}

/** In points, and with some room. */
function textSize({ text, size }: WjPdfTextNote): Size {
  const context = contextOf({ width: 1, height: 1 });
  context.font = `${size}px ${FONT}`;
  const lines = linesOf(text);
  const widest = lines.reduce((most, line) => Math.max(most, context.measureText(line).width), 0);
  return { width: widest * ROOM + 1, height: lines.length * size * LINE_HEIGHT };
}

function drawText(note: WjPdfTextNote, part: TextPart, pixels: Size): ImageBitmap {
  const { text, size, color } = note;
  return drawn(pixels, (context) => {
    context.scale(pixels.width / part.width, pixels.height / part.height);
    context.translate(-part.left, -part.top);
    context.font = `${size}px ${FONT}`;
    context.direction = 'ltr';
    context.fillStyle = color;
    linesOf(text).forEach((line, index) => {
      context.fillText(line, 0, size * (1 + LINE_HEIGHT * index));
    });
  });
}

function contextOf({ width, height }: Size): OffscreenCanvasRenderingContext2D {
  const context = new OffscreenCanvas(width, height).getContext('2d');
  if (!context) {
    throw new Error('No room for a picture');
  }
  return context;
}

function drawn(
  size: Size,
  draw: (context: OffscreenCanvasRenderingContext2D) => void,
): ImageBitmap {
  const context = contextOf(size);
  context.imageSmoothingQuality = 'high';
  draw(context);
  return context.canvas.transferToImageBitmap();
}

function storedNote(note: WjPdfNote): Stored {
  switch (note.kind) {
    case 'highlight':
      return storedHighlight(note);
    case 'drawing':
      return storedDrawing(note);
    case 'text':
      return storedText(note);
    case 'picture':
      throw new Error('A picture needs its pixels');
  }
}

/** What pdf.js wants for every note. `words` is what a program shows as its text, if there is one. */
function common(note: WjPdfNote, box: NoteBox, words = note.comment) {
  const { left, bottom, right, top } = box;
  const { width, height } = COMMENT;
  const rect: Rect = [left, bottom, right, top];
  return {
    annotationType: KIND[note.kind],
    pageIndex: note.page - 1,
    rect,
    rotation: 0,
    date: new Date(note.created),
    ...(note.author && { user: note.author }),
    ...(words && { popup: { contents: words, rect: [right, top - height, right + width, top] } }),
  };
}

/** From 0 to 255. */
function channelsOf(color: string): number[] {
  return [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));
}

function storedHighlight(note: WjPdfHighlight): Stored {
  const { quads, color, opacity } = note;
  return {
    ...common(note, boxAround(quads)),
    color: channelsOf(color),
    opacity,
    quadPoints: quads.flat(),
    outlines: areasOf(quads),
  };
}

function storedDrawing(note: WjPdfDrawing): Stored {
  const { lines, color, opacity, thickness } = note;
  return {
    ...common(note, boxAround(lines, thickness / 2)),
    color: channelsOf(color),
    opacity,
    thickness,
    paths: { points: lines, lines: lines.map(strokeOf) },
  };
}

/** For each point 6 numbers, of which only the last two count without a curve. */
function strokeOf(points: readonly number[]): number[] {
  const stroke: number[] = [];
  // A line of one point is a dot: it goes from there to there.
  const all = points.length === 2 ? [...points, ...points] : points;
  for (let at = 0; at < all.length; at += 2) {
    stroke.push(Number.NaN, 0, 0, 0, all[at], all[at + 1]);
  }
  return stroke;
}

/** pdf.js has one place for the two. */
const wordsOf = ({ text, comment }: WjPdfTextNote) => (comment ? `${text}\n\n${comment}` : text);

function boxOfText({ x, y, rotation }: WjPdfTextNote, { left, top, width, height }: TextPart) {
  const [right, up] = rightOf(rotation);
  const corners = [
    [left, top],
    [left + width, top + height],
  ];
  return boxAround(corners.map(([a, d]) => [x + right * a + up * d, y + up * a - right * d]));
}

function storedText(note: WjPdfTextNote): Stored {
  const { size, color, rotation, text, comment } = note;
  const box = boxOfText(note, { left: 0, top: 0, ...textSize(note) });
  return {
    // Without a comment it has its words already.
    ...common(note, box, comment && wordsOf(note)),
    rotation,
    color: channelsOf(color),
    fontSize: size,
    value: plainText(text),
  };
}

/** A text as a picture. */
function storedStamp(note: WjPdfTextNote, part: TextPart, bitmap: ImageBitmap): Stored {
  return {
    ...common(note, boxOfText(note, part), wordsOf(note)),
    annotationType: KIND.picture,
    rotation: note.rotation,
    ...pictureOf(note, bitmap),
  };
}

/** pdf.js finds the picture of a note by its name. */
const pictureOf = ({ id }: WjPdfNote, bitmap: ImageBitmap) => ({ bitmapId: id, bitmap });

function storedPicture(note: WjPdfPicture, bitmap: ImageBitmap): Stored {
  const { x, y, width, height, rotation, alt } = note;
  return {
    ...common(note, { left: x, bottom: y, right: x + width, top: y + height }),
    rotation,
    ...pictureOf(note, bitmap),
    // For who does not see it.
    ...(alt && { accessibilityData: { type: 'Figure', alt } }),
  };
}
