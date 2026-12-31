import { addStyles } from '../../testing/engine-host';
import { quadsIn } from './highlight-quads';

let removeStyles: () => void;
let layer: HTMLElement;

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

beforeEach(() => {
  layer = document.createElement('div');
  layer.className = 'wj-pdf-text';
  layer.style.cssText = 'left: 200px; top: 200px; width: 600px; height: 400px; overflow: visible;';
  layer.style.setProperty('--total-scale-factor', '1');
  document.body.append(layer);
});

afterEach(() => layer.remove());

interface Words {
  readonly x?: number;
  readonly y?: number;
  readonly size?: number;
  readonly angle?: number;
  readonly stretch?: number;
}

/** A piece of text, as pdf.js puts it in the page. */
function write(text: string, words: Words = {}): HTMLElement {
  const { x = 0, y = 0, size = 20, angle = 0, stretch = 1 } = words;
  const span = document.createElement('span');
  span.textContent = text;
  span.style.cssText = `left: ${x}px; top: ${y}px; font-family: monospace;`;
  span.style.setProperty('--font-height', `${size}px`);
  span.style.setProperty('--rotate', `${angle}deg`);
  span.style.setProperty('--scale-x', String(stretch));
  layer.append(span);
  return span;
}

/** The range of the whole layer, or of a part of its first text. */
function rangeOf(start?: number, end?: number): Range {
  const range = document.createRange();
  range.selectNodeContents(layer);
  const text = layer.querySelector('span')!.firstChild!;
  if (start !== undefined) range.setStart(text, start);
  if (end !== undefined) range.setEnd(text, end);
  return range;
}

/** How wide a letter is, without what turns and stretches it. */
function letterOf(span: HTMLElement): number {
  const upright = span.cloneNode(true) as HTMLElement;
  upright.style.setProperty('--rotate', '0deg');
  upright.style.setProperty('--scale-x', '1');
  layer.append(upright);
  const { width } = upright.getBoundingClientRect();
  upright.remove();
  return width / span.textContent!.length;
}

/** The corners of a line that begins at this place of the layer. */
function lineAt(x: number, y: number, length: number, height: number, degrees: number) {
  const [cos, sin] = [Math.cos, Math.sin].map((of) => of((degrees * Math.PI) / 180));
  const { left, top } = { left: layer.offsetLeft, top: layer.offsetTop };
  return [
    [0, 0],
    [length, 0],
    [0, height],
    [length, height],
  ].map(([u, v]) => [left + x + u * cos - v * sin, top + y + u * sin + v * cos]);
}

function expectNear(quad: readonly (readonly number[])[], wanted: number[][]): void {
  quad.flat().forEach((value, index) =>
    // The browser puts the letters on whole pixels.
    expect(Math.abs(value - wanted.flat()[index])).toBeLessThan(1),
  );
}

describe('quadsIn', () => {
  it.each([0, 30, 45, 90, 135, 180, 200, 270, -60])('finds a line turned by %i', (angle) => {
    const span = write('twenty letters, here', { x: 250, y: 200, angle, stretch: 1.5 });
    const letter = letterOf(span) * 1.5;
    const [quad, ...others] = quadsIn(layer, rangeOf(), 0);
    expect(others).toEqual([]);
    expectNear(quad, lineAt(250, 200, 20 * letter, 20, angle));
  });

  it.each([0, 45, 90, 200])('takes only the letters in the range, turned by %i', (angle) => {
    const span = write('twenty letters, here', { x: 250, y: 200, angle });
    const letter = letterOf(span);
    const [quad] = quadsIn(layer, rangeOf(7, 14), 0);
    const [start] = lineAt(250, 200, 7 * letter, 20, angle).slice(1);
    const [x, y] = [start[0] - layer.offsetLeft, start[1] - layer.offsetTop];
    expectNear(quad, lineAt(x, y, 7 * letter, 20, angle));
  });

  it.each([90, 180, 270] as const)('follows a page turned by %i', (turn) => {
    const span = write('words', { x: 20, y: 30 });
    const length = 5 * letterOf(span);
    layer.style.transform = `rotate(${turn}deg)`;
    layer.style.transformOrigin = '0 0';
    const [quad] = quadsIn(layer, rangeOf(), turn);
    const [[x, y]] = lineAt(0, 0, 0, 0, 0);
    const [cos, sin] = [Math.cos, Math.sin].map((of) => Math.round(of((turn * Math.PI) / 180)));
    const turned = lineAt(20, 30, length, 20, 0).map(([cx, cy]) => [
      x + (cx - x) * cos - (cy - y) * sin,
      y + (cx - x) * sin + (cy - y) * cos,
    ]);
    expectNear(quad, turned);
  });

  it('follows an app that makes the viewer larger', () => {
    write('words');
    layer.style.transform = 'scale(2)';
    layer.style.transformOrigin = '0 0';
    const [[topLeft, , bottomLeft]] = quadsIn(layer, rangeOf(), 0, 2);
    expect(bottomLeft[1] - topLeft[1]).toBeCloseTo(40, 0);
    // The browser rounds to half a pixel, here twice as large.
    expect(Math.abs(topLeft[1] - layer.offsetTop)).toBeLessThanOrEqual(1);
  });

  it('makes one of the pieces of a line, also over a blank', () => {
    const letter = letterOf(write('one', { y: 50 }));
    write(' ', { x: 3 * letter, y: 50 });
    write('two', { x: 4 * letter, y: 50 });
    // Smaller and higher, as a number of a note.
    write('1', { x: 7 * letter, y: 48, size: 12 });
    const quads = quadsIn(layer, rangeOf(), 0);
    expect(quads).toHaveLength(1);
    expectNear(quads[0], lineAt(0, 48, 7 * letter + (letter * 12) / 20, 22, 0));
  });

  it('makes one of the pieces of a turned line', () => {
    const letter = letterOf(write('one', { x: 100, y: 50, angle: 90 }));
    write('two', { x: 100, y: 50 + 4 * letter, angle: 90 });
    const quads = quadsIn(layer, rangeOf(), 0);
    expect(quads).toHaveLength(1);
    expectNear(quads[0], lineAt(100, 50, 7 * letter, 20, 90));
  });

  it('keeps apart the lines, the columns, and what is turned in another way', () => {
    write('a line', { y: 0 });
    write('the next', { y: 22 });
    write('a column', { x: 300, y: 22 });
    write('turned', { x: 420, y: 22, angle: 10 });
    expect(quadsIn(layer, rangeOf(), 0)).toHaveLength(4);
  });

  it('has nothing for blanks, for what is not shown, and for a text out of the range', () => {
    write('  ');
    write('hidden').style.display = 'none';
    expect(quadsIn(layer, rangeOf(), 0)).toEqual([]);
    write('words');
    expect(quadsIn(layer, rangeOf(0, 1), 0)).toEqual([]);
  });
});
