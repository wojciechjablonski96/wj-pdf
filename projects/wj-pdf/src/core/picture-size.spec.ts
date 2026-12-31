import { pictureSize } from './picture-size';

const address = (type: string, bytes: readonly number[]) =>
  `data:image/${type};base64,${btoa(String.fromCharCode(...bytes))}`;
const text = (value: string) => Array.from(value, (letter) => letter.charCodeAt(0));

/** A picture as the browser writes it. */
function drawn(type: string, width: number, height: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')!.fillRect(0, 0, width, height);
  return canvas.toDataURL(`image/${type}`);
}

const PNG = [0x89, ...text('PNG\r\n\x1a\n'), 0, 0, 0, 13, ...text('IHDR')];
const webp = (kind: string, ...data: readonly number[]) => [
  ...text('RIFF'),
  ...[0, 0, 0, 0],
  ...text(`WEBP${kind}`),
  ...[0, 0, 0, 0],
  ...data,
  ...new Array<number>(20).fill(0),
];
/** The head of a JPEG frame of 700 by 300. */
const FRAME = [0xff, 0xc2, 0, 17, 8, 1, 44, 2, 188, 3];

const chunk = (name: string, length: number) => [
  ...[0, 0, 0, length],
  ...text(name),
  ...new Array<number>(length + 4).fill(0),
];
/** The first part of a PNG of 300 by 7, whole. */
const HEAD = [...PNG, 0, 0, 1, 44, 0, 0, 0, 7, ...new Array<number>(9).fill(0)];

it('reads a PNG whose image begins before it says to move', () => {
  const data = address('png', [...HEAD, ...chunk('IDAT', 1), ...chunk('acTL', 8)]);
  expect(pictureSize(data)).toEqual({ width: 300, height: 7 });
});

it.each(['png', 'jpeg'])('reads the size of a %s of the browser', (type) => {
  expect(pictureSize(drawn(type, 300, 7))).toEqual({ width: 300, height: 7 });
});

it('reads the size of a WebP of the browser, where it writes one', () => {
  const data = drawn('webp', 300, 7);
  // Safari writes a PNG in its place.
  expect(pictureSize(data)).toEqual({ width: 300, height: 7 });
});

it('reads a PNG that declares more than it has', () => {
  const data = address('png', [...PNG, 0, 0, 0x3e, 0x80, 0, 0, 0x3e, 0x80]);
  expect(pictureSize(data)).toEqual({ width: 16_000, height: 16_000 });
});

it.each([
  ['lossy', webp('VP8 ', 0, 0, 0, 0x9d, 1, 0x2a, 0x2c, 0x41, 7, 0x80), 300, 7],
  ['lossless', webp('VP8L', 0x2f, 0x2b, 0x81, 1, 0), 300, 7],
  ['lossless', webp('VP8L', 0x2f, 0, 0, 0, 0), 1, 1],
  ['extended', webp('VP8X', 0x10, 0, 0, 0, 0x2b, 1, 0, 6, 0, 0), 300, 7],
])('reads a %s WebP', (_, bytes, width, height) => {
  expect(pictureSize(address('webp', bytes))).toEqual({ width, height });
});

it('reads a JPEG after its other parts, wherever they end', () => {
  for (let length = 2; length < 8; length++) {
    const part = [0xff, 0xe1, 0, length, ...new Array<number>(length - 2).fill(0xff)];
    const bytes = [0xff, 0xd8, ...part, 0xff, 0xff, ...FRAME.slice(1)];
    expect(pictureSize(address('jpeg', bytes))).toEqual({ width: 700, height: 300 });
  }
});

it.each([
  ['nothing', 'png', []],
  ['a cut PNG', 'png', PNG],
  ['a PNG without its head', 'png', [...PNG.slice(0, 12), ...text('IDAT'), 0, 0, 0, 1, 0, 0, 0, 1]],
  ['a PNG that says to be a JPEG', 'jpeg', [...PNG, 0, 0, 0, 1, 0, 0, 0, 1]],
  ['a JPEG that says to be a PNG', 'png', [0xff, 0xd8, ...FRAME]],
  ['a JPEG that ends before its frame', 'jpeg', [0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1]],
  ['a JPEG with a cut frame', 'jpeg', [0xff, 0xd8, ...FRAME.slice(0, 6)]],
  ['a JPEG with a part of no length', 'jpeg', [0xff, 0xd8, 0xff, 0xe0, 0, 0, ...FRAME]],
  ['a JPEG whose image comes before its frame', 'jpeg', [0xff, 0xd8, 0xff, 0xda, 0, 2, ...FRAME]],
  ['a JPEG with something else between its parts', 'jpeg', [0xff, 0xd8, 0, ...FRAME]],
  ['a JPEG with a mark that browsers do not see', 'jpeg', [0xff, 0xd8, 0xff, 0, 0, 2, ...FRAME]],
  ['a JPEG with a mark without a length', 'jpeg', [0xff, 0xd8, 0xff, 1, 0, 2, ...FRAME]],
  ['a JPEG with a part that does not exist', 'jpeg', [0xff, 0xd8, 0xff, 0xf0, 0, 2, ...FRAME]],
  ['a PNG that moves', 'png', [...HEAD, ...chunk('tEXt', 5), ...chunk('acTL', 8)]],
  [
    'a PNG made only of small parts',
    'png',
    [...HEAD, ...new Array(1000).fill(chunk('tEXt', 0)).flat()],
  ],
  ['a WebP that moves', 'webp', webp('VP8X', 0x12, 0, 0, 0, 0x2b, 1, 0, 6, 0, 0)],
  ['a side of nothing', 'png', [...PNG, 0, 0, 0, 0, 0, 0, 0, 1]],
  ['a WebP of a kind that does not exist', 'webp', webp('VP9 ', 1, 1, 1, 1, 1, 1, 1, 1, 1, 1)],
  ['a lossy WebP without its mark', 'webp', webp('VP8 ', 0, 0, 0, 0, 0, 0, 1, 0, 1, 0)],
  ['a lossless WebP without its mark', 'webp', webp('VP8L', 0, 1, 1, 1, 1)],
  ['a RIFF that is not a picture', 'webp', text('RIFF0000WAVEfmt 0000000000000000000000')],
])('refuses %s', (_, type, bytes) => {
  expect(pictureSize(address(type, bytes))).toBeNull();
});

it('gives up on a JPEG made only of small parts', () => {
  const parts = new Array<number[]>(20_000).fill([0xff, 0xfe, 0, 2]).flat();
  let bytes = '';
  for (const byte of [0xff, 0xd8, ...parts, ...FRAME]) {
    bytes += String.fromCharCode(byte);
  }
  expect(pictureSize(`data:image/jpeg;base64,${btoa(bytes)}`)).toBeNull();
});

it.each([
  ['VP8X', 26, [0]],
  ['VP8L', 23, [0x2f]],
  ['VP8 ', 28, [0, 0, 0, 0x9d, 1, 0x2a]],
  ['ALPH', 40, []],
])('refuses a WebP that ends before its size: %s', (kind, length, data) => {
  expect(pictureSize(address('webp', webp(kind, ...data).slice(0, length)))).toBeNull();
});

it('refuses what is not base64', () => {
  expect(pictureSize('data:image/png;base64,=')).toBeNull();
  expect(pictureSize('data:image/png;base64,A')).toBeNull();
});
