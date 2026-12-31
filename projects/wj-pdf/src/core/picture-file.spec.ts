import { pictureOf, turned } from '../../testing/pictures';
import { MAX_PICTURE } from './note-check';
import { readPicture } from './picture-file';
import { pictureSize } from './picture-size';

const wordsIn = async (file: Blob) => new TextDecoder('latin1').decode(await file.arrayBuffer());

/** The colours of the first and of the last pixel in the row in the middle. */
async function endsOf(data: string) {
  const picture = new Image();
  picture.src = data;
  await picture.decode();
  const canvas = document.createElement('canvas');
  canvas.width = picture.naturalWidth;
  canvas.height = picture.naturalHeight;
  const context = canvas.getContext('2d')!;
  context.drawImage(picture, 0, 0);
  return [2, canvas.width - 3].map((x) => [
    ...context.getImageData(x, canvas.height / 2, 1, 1).data,
  ]);
}

describe('readPicture', () => {
  it.each(['png', 'jpeg', 'webp'])('keeps the kind and the size of a small %s', async (type) => {
    const { data, width, height } = (await readPicture(await pictureOf(type, 300, 200)))!;
    expect([width, height]).toEqual([300, 200]);
    expect(data.startsWith(`data:image/${type};base64,`)).toBe(true);
    expect(pictureSize(data)).toEqual({ width: 300, height: 200 });
  });

  it('leaves behind what is in the file besides the picture', async () => {
    const photo = new Blob([await turned(await pictureOf('jpeg', 300, 200)), 'after the end']);
    expect(await wordsIn(photo)).toMatch(/Exif.*after the end/s);
    const { data } = (await readPicture(photo))!;
    expect(await wordsIn(await (await fetch(data)).blob())).not.toMatch(/Exif|after the end/);
  });

  it('looks at the bytes, not at what the file says it is', async () => {
    const png = await pictureOf('png', 30, 20);
    const read = await readPicture(new File([png], 'photo.jpg', { type: 'image/jpeg' }));
    expect(read!.data).toMatch(/^data:image\/png;/);
    const named = new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'a.png', {
      type: 'image/png',
    });
    expect(await readPicture(named)).toBeNull();
    expect(await readPicture(new Blob([]))).toBeNull();
  });

  it.each(['jpeg', 'png', 'webp'])('makes a large %s smaller', async (type) => {
    const { data, width, height } = (await readPicture(await pictureOf(type, 3000, 1000)))!;
    expect([width, height]).toEqual([2000, 667]);
    expect(data.startsWith(`data:image/${type};base64,`)).toBe(true);
    expect(pictureSize(data)).toEqual({ width: 2000, height: 667 });
    const [left, right] = await endsOf(data);
    expect(left[0]).toBeGreaterThan(240);
    expect(right[2]).toBeGreaterThan(240);
  });

  it('keeps a side of a very thin one', async () => {
    const { width, height } = (await readPicture(await pictureOf('png', 9000, 2)))!;
    expect([width, height]).toEqual([2000, 1]);
  });

  it('is as it is seen, for a photo that says it is turned', async () => {
    const photo = await turned(await pictureOf('jpeg', 300, 200));
    const { data, width, height } = (await readPicture(photo))!;
    expect([width, height]).toEqual([200, 300]);
    expect(pictureSize(data)).toEqual({ width: 200, height: 300 });
  });

  it('tries smaller until the data is short enough', async () => {
    // Noise, which no file makes shorter.
    const canvas = document.createElement('canvas');
    canvas.width = 1900;
    canvas.height = 1900;
    const context = canvas.getContext('2d')!;
    const noise = context.createImageData(1900, 1900);
    for (let at = 0; at < noise.data.length; at += 60_000) {
      crypto.getRandomValues(noise.data.subarray(at, at + 60_000));
    }
    noise.data.forEach((_, at) => {
      if (at % 4 === 3) noise.data[at] = 255;
    });
    context.putImageData(noise, 0, 0);
    const file = await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!)));
    expect(file.size).toBeGreaterThan(MAX_PICTURE * 0.75);
    const { data, width } = (await readPicture(file))!;
    expect(data.length).toBeLessThanOrEqual(MAX_PICTURE);
    expect(width).toBeGreaterThan(900);
    expect(width).toBeLessThan(1900);
  });

  it('does not open what would fill the memory', async () => {
    const open = vi.spyOn(globalThis, 'createImageBitmap');
    const head = new Uint8Array(await (await pictureOf('png', 30, 20)).arrayBuffer());
    // 20,000 by 20,000.
    head.set([0, 0, 0x4e, 0x20, 0, 0, 0x4e, 0x20], 16);
    expect(await readPicture(new Blob([head]))).toBeNull();
    const heavy = new Blob([head]);
    const read = vi.spyOn(heavy, 'arrayBuffer');
    Object.defineProperty(heavy, 'size', { value: 50_000_001 });
    expect(await readPicture(heavy)).toBeNull();
    expect(read).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('fails with a file that is gone, and with one that is broken', async () => {
    const png = await pictureOf('png', 30, 20);
    const broken = new Blob([(await png.arrayBuffer()).slice(0, 60)]);
    await expect(readPicture(broken)).rejects.toThrow();
    vi.spyOn(png, 'arrayBuffer').mockRejectedValue(new DOMException('gone', 'NotFoundError'));
    await expect(readPicture(png)).rejects.toThrow('gone');
  });
});
