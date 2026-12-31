/** A piece of a line in the window: its middle, how long it is and how high its letters are. */
interface Piece {
  readonly x: number;
  readonly y: number;
  readonly length: number;
  readonly height: number;
  /** Clockwise, in radians. */
  readonly angle: number;
}

/** A point of the window. */
export type Corner = readonly [x: number, y: number];

/** The corners of a line, as its reader sees it: top left, top right, bottom left, bottom right. */
export type Quad = readonly [Corner, Corner, Corner, Corner];

const RADIANS = Math.PI / 180;
/** Two pieces of a line are turned the same, but for the rounding. */
const SAME_ANGLE = 0.01;
/** For a sine or a cosine that is 0, but for the rounding. */
const NOTHING = 1e-6;

/** The part of a text that is in the range. */
function partOf(node: Text, range: Range): Range {
  const part = document.createRange();
  part.setStart(node, node === range.startContainer ? range.startOffset : 0);
  part.setEnd(node, node === range.endContainer ? range.endOffset : node.length);
  return part;
}

/** How long a line is along itself, from the box around it: that of a turned line is larger than it. */
function lengthIn(box: DOMRect, height: number, cos: number, sin: number): number {
  return cos >= sin ? (box.width - height * sin) / cos : (box.height - height * cos) / sin;
}

/**
 * The browser gives only the upright box around the letters. Their middle is that of the box, whatever
 * the angle; the height is that of the font, which is also that of the line.
 */
function pieceOf(part: Range, element: Element, turn: number, scale: number): Piece | null {
  const box = part.getBoundingClientRect();
  if (!box.width || !box.height) {
    return null;
  }
  const { transform, fontSize } = getComputedStyle(element);
  const { a, b, c, d } = new DOMMatrix(transform);
  const angle = Math.atan2(b, a) + turn * RADIANS;
  const height = Number.parseFloat(fontSize) * Math.hypot(c, d) * scale;
  const [cos, sin] = [Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))];
  let inkHeight = height;
  if (Math.min(cos, sin) > NOTHING) {
    // The box of the letters may be higher than their line.
    const all = document.createRange();
    all.selectNodeContents(element);
    const [ink, line] = [all.getBoundingClientRect(), element.getBoundingClientRect()];
    inkHeight += cos >= sin ? (ink.height - line.height) / cos : (ink.width - line.width) / sin;
  }
  const length = lengthIn(box, inkHeight, cos, sin);
  const [x, y] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
  return length > 0 && height > 0 ? { x, y, length, height, angle } : null;
}

/** One piece for the two, when the second one goes on with the line of the first. */
function joined(one: Piece, other: Piece): Piece | null {
  const [cos, sin] = [Math.cos(one.angle), Math.sin(one.angle)];
  const [dx, dy] = [other.x - one.x, other.y - one.y];
  const [along, across] = [dx * cos + dy * sin, dy * cos - dx * sin];
  const height = Math.max(one.height, other.height);
  const isTurned = Math.cos(one.angle - other.angle) < Math.cos(SAME_ANGLE);
  const gap = Math.abs(along) - (one.length + other.length) / 2;
  if (isTurned || Math.abs(across) > height / 2 || gap > height) {
    return null;
  }
  const [left, right] = around(one.length, along, other.length);
  const [top, bottom] = around(one.height, across, other.height);
  const [u, v] = [(left + right) / 2, (top + bottom) / 2];
  return {
    x: one.x + u * cos - v * sin,
    y: one.y + u * sin + v * cos,
    length: right - left,
    height: bottom - top,
    angle: one.angle,
  };
}

/** Where two parts begin and end, from the middle of the first one. */
function around(size: number, distance: number, other: number): readonly [number, number] {
  return [Math.min(-size / 2, distance - other / 2), Math.max(size / 2, distance + other / 2)];
}

function quadOf({ x, y, length, height, angle }: Piece): Quad {
  const [cos, sin] = [Math.cos(angle) / 2, Math.sin(angle) / 2];
  const corner = (along: number, across: number): Corner => [
    x + along * length * cos - across * height * sin,
    y + along * length * sin + across * height * cos,
  ];
  return [corner(-1, -1), corner(1, -1), corner(-1, 1), corner(1, 1)];
}

/**
 * The lines of the text of a page that are in the range, in the window. `turn` is how far the page is
 * turned, clockwise, and `scale` how much the app makes the viewer larger or smaller.
 */
export function quadsIn(layer: Element, range: Range, turn: number, scale = 1): Quad[] {
  const texts = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
  const lines: Piece[] = [];
  while (texts.nextNode()) {
    const node = texts.currentNode as Text;
    const part = range.intersectsNode(node) ? partOf(node, range) : null;
    // A blank alone is no text to highlight. Between two words, they are joined over it.
    const piece = part?.toString().trim() && pieceOf(part, node.parentElement!, turn, scale);
    if (piece) {
      const last = lines.at(-1);
      const line = last && joined(last, piece);
      if (line) lines.pop();
      lines.push(line ?? piece);
    }
  }
  return lines.map((line) => quadOf(line));
}
