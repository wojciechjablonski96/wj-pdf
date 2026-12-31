import { INK, type SignaturePad } from './signature-pad';

/** In pixels for each one of the pad: sharp when it is printed. */
const SHARP = 4;
/** In pixels. */
const LETTERS = 160;
/** A long name is made smaller, as a large picture is. */
const MAX_SIDE = 2_000;
/** What the systems have that looks written by hand: the library brings no font. */
export const HANDWRITING =
  '"Segoe Script", "Brush Script MT", "Apple Chancery", "Snell Roundhand", "Dancing Script", cursive';

/** Paints on a transparent ground of this size. */
function painted(
  width: number,
  height: number,
  paint: (context: CanvasRenderingContext2D) => void,
): string {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width * scale));
  canvas.height = Math.max(1, Math.ceil(height * scale));
  const context = canvas.getContext('2d')!;
  context.scale(scale, scale);
  paint(context);
  return canvas.toDataURL('image/png');
}

/** What is on the pad, without the empty space around it. */
export function drawnSignature(pad: SignaturePad, color: string): string {
  const { x, y, width, height } = pad.box();
  return painted(width * SHARP, height * SHARP, (context) => {
    context.scale(SHARP, SHARP);
    context.translate(-x, -y);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.lineWidth = INK;
    context.strokeStyle = color;
    context.stroke(new Path2D(pad.path()));
  });
}

/** The text as if written by hand. `null` when there is nothing to see in it. */
export function typedSignature(text: string, color: string): string | null {
  const font = `${LETTERS}px ${HANDWRITING}`;
  const ruler = document.createElement('canvas').getContext('2d')!;
  ruler.font = font;
  const size = ruler.measureText(text);
  // Letters that lean go out of their own space, so not `width`.
  const width = size.actualBoundingBoxLeft + size.actualBoundingBoxRight;
  const height = size.actualBoundingBoxAscent + size.actualBoundingBoxDescent;
  if (!(width > 0 && height > 0)) {
    return null;
  }
  // The edges of the letters are soft, and go a little out of the box.
  const edge = LETTERS / 40;
  return painted(width + 2 * edge, height + 2 * edge, (context) => {
    context.font = font;
    context.fillStyle = color;
    context.fillText(text, size.actualBoundingBoxLeft + edge, size.actualBoundingBoxAscent + edge);
  });
}
