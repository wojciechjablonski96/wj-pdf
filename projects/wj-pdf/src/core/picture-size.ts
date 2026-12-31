import type { Size } from './layout';

/**
 * In pixels. Of a picture that declares more, nothing is read: it could fill the memory. A page does not
 * show it either.
 */
export const MAX_DECLARED = 64_000_000;

/** Some bytes of a file, or `null` when they are not all there. */
type Bytes = (at: number, count: number) => Uint8Array | null;

const ADDRESS = /^data:image\/(png|jpeg|webp);base64,/;
/** Of a file, before what is looked for. A photo has some tens of them. */
const MAX_PARTS = 1000;

/** Decodes only the characters that have the bytes: a photo has millions of others. */
function bytesOf(base64: string): Bytes {
  return (at, count) => {
    const first = Math.floor(at / 3);
    const text = atob(base64.slice(4 * first, 4 * Math.ceil((at + count) / 3)));
    const start = at - 3 * first;
    return text.length < start + count
      ? null
      : Uint8Array.from(text.slice(start, start + count), (letter) => letter.charCodeAt(0));
  };
}

/** Whether the file says this here. */
function has(bytes: Bytes, at: number, text: string): boolean {
  const found = bytes(at, text.length);
  return !!found && String.fromCharCode(...found) === text;
}

/** A number of more bytes, the highest first. */
function numberOf(bytes: Uint8Array): number {
  return bytes.reduce((value, byte) => 256 * value + byte, 0);
}

function pngSize(bytes: Bytes): Size | null {
  const sides = bytes(16, 8);
  return sides &&
    has(bytes, 0, '\x89PNG\r\n\x1a\n') &&
    has(bytes, 12, 'IHDR') &&
    !isAnimatedPng(bytes)
    ? { width: numberOf(sides.subarray(0, 4)), height: numberOf(sides.subarray(4)) }
    : null;
}

/** It says so before its image, or it is not one. */
function isAnimatedPng(bytes: Bytes): boolean {
  let at = 8;
  for (let count = 0; count < MAX_PARTS; count++) {
    const length = bytes(at, 4);
    if (!length || has(bytes, at + 4, 'IDAT')) {
      return false;
    }
    if (has(bytes, at + 4, 'acTL')) {
      return true;
    }
    // Its length, its name and its sum have 4 bytes each.
    at += 12 + numberOf(length);
  }
  return true;
}

/** Whether a part of a JPEG is the head of the image: the others in this row are tables. */
function isFrame(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
}

/**
 * Whether a part of a JPEG is a table, a comment or data of an app, with its length. After any other the
 * browsers look for the next one in their own way, so what is read here could be another picture.
 */
function isPassedOver(marker: number): boolean {
  return (
    [0xc4, 0xcc, 0xdb, 0xdc, 0xdd, 0xfe].includes(marker) || (marker >= 0xe0 && marker <= 0xef)
  );
}

function jpegSize(bytes: Bytes): Size | null {
  if (!has(bytes, 0, '\xff\xd8')) {
    return null;
  }
  let at = 2;
  for (let count = 0; count < MAX_PARTS; count++) {
    const head = bytes(at, 4);
    if (head?.[0] !== 0xff) {
      return null;
    }
    const [, marker] = head;
    if (marker === 0xff) {
      // A byte that only fills.
      at++;
      continue;
    }
    if (isFrame(marker)) {
      const sides = bytes(at + 5, 4);
      return (
        sides && { width: numberOf(sides.subarray(2)), height: numberOf(sides.subarray(0, 2)) }
      );
    }
    const length = numberOf(head.subarray(2));
    if (length < 2 || !isPassedOver(marker)) {
      return null;
    }
    at += 2 + length;
  }
  return null;
}

/** In the flags of a WebP. */
const ANIMATED = 0x02;

/** Here the lowest byte is the first. */
function webpSize(bytes: Bytes): Size | null {
  if (!has(bytes, 0, 'RIFF') || !has(bytes, 8, 'WEBP')) {
    return null;
  }
  if (has(bytes, 12, 'VP8X')) {
    const [flags] = bytes(20, 1) ?? [ANIMATED];
    const sides = bytes(24, 6)?.reverse() ?? null;
    return flags & ANIMATED
      ? null
      : sides && {
          width: numberOf(sides.subarray(3)) + 1,
          height: numberOf(sides.subarray(0, 3)) + 1,
        };
  }
  // The two others have 14 bits for each side.
  if (has(bytes, 12, 'VP8L') && has(bytes, 20, '\x2f')) {
    const sides = bytes(21, 4)?.reverse() ?? null;
    if (!sides) {
      return null;
    }
    const value = numberOf(sides);
    return {
      width: (value % 2 ** 14) + 1,
      height: (Math.floor(value / 2 ** 14) % 2 ** 14) + 1,
    };
  }
  if (has(bytes, 12, 'VP8 ') && has(bytes, 23, '\x9d\x01\x2a')) {
    const sides = bytes(26, 4)?.reverse() ?? null;
    return (
      sides && {
        width: numberOf(sides.subarray(2)) % 2 ** 14,
        height: numberOf(sides.subarray(0, 2)) % 2 ** 14,
      }
    );
  }
  return null;
}

const READERS = { png: pngSize, jpeg: jpegSize, webp: webpSize };

/** The kind of picture that these bytes are, and how many pixels it declares: as `pictureSize()`. */
export function pictureIn(file: Uint8Array): { readonly type: string; readonly size: Size } | null {
  const bytes: Bytes = (at, count) =>
    at + count > file.length ? null : file.slice(at, at + count);
  for (const [name, sizeIn] of Object.entries(READERS)) {
    const size = sizeIn(bytes);
    if (size && size.width > 0 && size.height > 0) {
      return { type: `image/${name}`, size };
    }
  }
  return null;
}

/**
 * How many pixels a picture declares, read from its first bytes: a small file can declare a picture that
 * fills the memory, and the browser would make room for it. `null` when it is not a picture of the kind
 * that its address says, or when it moves: each of its frames would take as much.
 */
export function pictureSize(address: string): Size | null {
  const head = ADDRESS.exec(address);
  if (!head) {
    return null;
  }
  try {
    const size = READERS[head[1] as keyof typeof READERS](bytesOf(address.slice(head[0].length)));
    return size && size.width > 0 && size.height > 0 ? size : null;
  } catch {
    // Not base64.
    return null;
  }
}
