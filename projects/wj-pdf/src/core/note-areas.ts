/** The left and the right of an area, as the places of its sides at the bottom and at the top. */
type Side = readonly [low: number, high: number];

/** A side of a quad, from its bottom up. */
interface Edge {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** Levels that are nearer than this are one. Places have two decimals. */
const NEAR = 0.001;
/** More than any text needs. Notes come from anywhere, and the areas can grow with the square of the quads. */
const MAX_AREAS = 5_000;

/**
 * The areas of a highlight, none over another. Where two are, pdf.js leaves a hole, and lines of text are
 * often so near that their quads are. So they are cut in bands, at each height where something begins,
 * ends or crosses, and what touches in a band is one. With too many areas the quads stay as they are.
 */
export function areasOf(quads: readonly (readonly number[])[]): number[][] {
  // The file has the two corners on the left, or on the right, one after the other.
  const shapes = quads.map(([ax, ay, bx, by, cx, cy, dx, dy]) => [ax, ay, bx, by, dx, dy, cx, cy]);
  const edges = shapes.map(edgesOf);
  const levels = levelsOf(edges);
  const areas: number[][] = [];
  for (let at = 1; at < levels.length; at++) {
    areas.push(...bandOf(edges, levels[at - 1], levels[at]));
    if (areas.length > MAX_AREAS) {
      return shapes;
    }
  }
  return areas;
}

/** Without those that are flat, which no band crosses. */
function edgesOf(corners: readonly number[]): Edge[] {
  return [0, 2, 4, 6].flatMap((at) => {
    const next = (at + 2) % 8;
    const [ax, ay, bx, by] = [corners[at], corners[at + 1], corners[next], corners[next + 1]];
    if (ay === by) {
      return [];
    }
    return ay < by ? [{ x0: ax, y0: ay, x1: bx, y1: by }] : [{ x0: bx, y0: by, x1: ax, y1: ay }];
  });
}

/** From the lowest. */
function levelsOf(edges: readonly (readonly Edge[])[]): number[] {
  const fromBottom = edges.flat().sort((a, b) => a.y0 - b.y0);
  const all = new Set(fromBottom.flatMap(({ y0, y1 }) => [y0, y1]));
  for (let at = 0; at < fromBottom.length && all.size <= MAX_AREAS; at++) {
    const edge = fromBottom[at];
    for (let next = at + 1; next < fromBottom.length && fromBottom[next].y0 < edge.y1; next++) {
      const y = crossingOf(edge, fromBottom[next]);
      if (y !== null) all.add(y);
    }
  }
  const levels: number[] = [];
  for (const level of [...all].sort((a, b) => a - b)) {
    if (!levels.length || level - levels[levels.length - 1] > NEAR) levels.push(level);
  }
  return levels;
}

/** At which height two edges cross, if they do. */
function crossingOf(a: Edge, b: Edge): number | null {
  const bottom = Math.max(a.y0, b.y0);
  const top = Math.min(a.y1, b.y1);
  if (bottom >= top) {
    return null;
  }
  const low = xAt(a, bottom) - xAt(b, bottom);
  const high = xAt(a, top) - xAt(b, top);
  return low * high < 0 ? bottom + ((top - bottom) * low) / (low - high) : null;
}

function xAt({ x0, y0, x1, y1 }: Edge, y: number): number {
  const part = Math.min(1, Math.max(0, (y - y0) / (y1 - y0)));
  return x0 + (x1 - x0) * part;
}

/** What is filled between two levels. No edges cross there, so their order is that of the middle. */
function bandOf(edges: readonly (readonly Edge[])[], bottom: number, top: number): number[][] {
  const middle = (bottom + top) / 2;
  const sides = edges.flatMap((ofQuad) => {
    const here = ofQuad
      .filter(({ y0, y1 }) => y0 < middle && y1 > middle)
      .map((edge): Side => [xAt(edge, bottom), xAt(edge, top)])
      .sort((a, b) => sum(a) - sum(b));
    return here.length ? [{ left: here[0], right: here[here.length - 1] }] : [];
  });
  return joined(sides).map(({ left, right }) => [
    ...[left[1], top, right[1], top],
    ...[right[0], bottom, left[0], bottom],
  ]);
}

const sum = ([low, high]: Side) => low + high;

/** From the left, with those that touch made one. */
function joined(sides: { left: Side; right: Side }[]): { left: Side; right: Side }[] {
  const all: { left: Side; right: Side }[] = [];
  for (const { left, right } of sides.sort((a, b) => sum(a.left) - sum(b.left))) {
    const last = all.at(-1);
    if (last && sum(left) <= sum(last.right)) {
      if (sum(right) > sum(last.right)) last.right = right;
    } else {
      all.push({ left, right });
    }
  }
  return all;
}
