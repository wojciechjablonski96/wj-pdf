import { MAX_PICTURE } from './note-check';
import { MAX_DECLARED, pictureIn } from './picture-size';

/** A picture as a note has it, with its size as the browser shows it: a photo can say that it is turned. */
export interface ReadPicture {
  readonly data: string;
  readonly width: number;
  readonly height: number;
}

/** In bytes. Of a larger file nothing is read. */
const MAX_FILE = 50_000_000;
/** In pixels: sharp on a whole page, and light in the data that the app saves. */
const MAX_SIDE = 2_000;
/** Of a photo. Nobody sees the difference. */
const QUALITY = 0.9;
/** How much smaller each try is, when the data of a picture is too long. */
const LESS = 0.7;

/** What a picture is by its bytes: the name of a file, and what the system says of it, do not count. */
async function typeOf(file: Blob): Promise<string | null> {
  if (file.size > MAX_FILE) {
    return null;
  }
  const picture = pictureIn(new Uint8Array(await file.arrayBuffer()));
  return picture && picture.size.width * picture.size.height <= MAX_DECLARED ? picture.type : null;
}

/** Draws it again with its longer side of this length, in pixels. */
function redrawn(bitmap: ImageBitmap, side: number, type: string): ReadPicture {
  const scale = side / Math.max(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d')!;
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return {
    // A browser that does not write a WebP gives a PNG.
    data: canvas.toDataURL(type, QUALITY),
    width: canvas.width,
    height: canvas.height,
  };
}

/**
 * The picture in a file, drawn again: smaller when it is large, and without the rest of what is in the
 * file, such as the place where a photo was taken. `null` when it is not a PNG, a JPEG or a WebP, when
 * it moves, or when it is too large to open.
 */
export async function readPicture(file: Blob): Promise<ReadPicture | null> {
  const type = await typeOf(file);
  if (type === null) {
    return null;
  }
  const bitmap = await createImageBitmap(new Blob([file], { type }));
  try {
    let side = Math.min(Math.max(bitmap.width, bitmap.height), MAX_SIDE);
    let picture = redrawn(bitmap, side, type);
    while (picture.data.length > MAX_PICTURE) {
      side *= LESS;
      picture = redrawn(bitmap, side, type);
    }
    return picture;
  } finally {
    bitmap.close();
  }
}
