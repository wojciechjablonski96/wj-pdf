import { signal } from './signals';
import type { SignaturePad } from './signature-pad';
import { drawnSignature, typedSignature } from './signature-picture';

/** The colour of each pixel, four numbers for each. */
async function pixelsOf(data: string) {
  const image = new Image();
  image.src = data;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d')!;
  context.drawImage(image, 0, 0);
  const at = (x: number, y: number) => [...context.getImageData(x, y, 1, 1).data];
  const all = context.getImageData(0, 0, canvas.width, canvas.height).data;
  /** Whether something is painted in this part of the picture. */
  const isPainted = (test: (x: number, y: number) => boolean) =>
    all.some(
      (value, index) =>
        index % 4 === 3 &&
        value > 0 &&
        test(((index - 3) / 4) % canvas.width, Math.floor((index - 3) / 4 / canvas.width)),
    );
  return { at, isPainted, width: canvas.width, height: canvas.height };
}

/** What a pad has with this line on it. */
const padOf = (path: string, box: ReturnType<SignaturePad['box']>) =>
  ({ path: signal(path), box: signal(box) }) as unknown as SignaturePad;

describe('A signature as a picture', () => {
  it('has what is drawn, without the empty space, on nothing', async () => {
    const data = drawnSignature(
      padOf('M100 50L140 50', { x: 97.5, y: 47.5, width: 45, height: 5 }),
      '#ff0000',
    );
    expect(data).toMatch(/^data:image\/png;base64,/);
    const { at, height, width } = await pixelsOf(data);
    expect([width, height]).toEqual([180, 20]);
    expect(at(90, 10)).toEqual([255, 0, 0, 255]);
    expect(at(0, 0)[3]).toBe(0);
  });

  it('is never too large', async () => {
    const data = drawnSignature(
      padOf('M0 50L1000 50', { x: 0, y: 0, width: 1000, height: 100 }),
      '#000000',
    );
    const { height, width } = await pixelsOf(data);
    expect([width, height]).toEqual([2000, 200]);
  });

  it('has what is typed, whole and without empty space', async () => {
    const { height, isPainted, width } = await pixelsOf(typedSignature('Ada fj', '#0000ff')!);
    expect(width).toBeGreaterThan(height);
    // The letters get close to each side, and never touch it.
    expect(isPainted((x) => x < 12)).toBe(true);
    expect(isPainted((x) => x > width - 12)).toBe(true);
    expect(isPainted((_x, y) => y < 12)).toBe(true);
    expect(isPainted((_x, y) => y > height - 12)).toBe(true);
    expect(isPainted((x, y) => x === 0 || y === 0 || x === width - 1 || y === height - 1)).toBe(
      false,
    );
  });

  it('makes a long name smaller, and has none without letters', async () => {
    const { width } = await pixelsOf(typedSignature('Ada Lovelace '.repeat(8), '#000000')!);
    expect(width).toBe(2000);
    expect(typedSignature('\u200b', '#000000')).toBeNull();
  });
});
