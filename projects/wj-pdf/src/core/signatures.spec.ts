import { pictureOf } from '../../testing/pictures';
import { readPicture } from './picture-file';
import { labelled, placedAs, signaturesIn } from './signatures';

const dataOf = async (type: string, width: number, height: number) =>
  (await readPicture(await pictureOf(type, width, height)))!.data;

describe('labelled', () => {
  it('tells apart those with the same name', () => {
    const list = ['Ada', 'Bob', 'Ada'].map((name, id) => ({ id: String(id), name, data: '' }));
    expect(labelled(list).map(({ label }) => label)).toEqual(['Ada', 'Bob', 'Ada (2)']);
  });
});

/** A PNG that says that it has this size. */
function declaring(width: number, height: number): string {
  const bytes = new Uint8Array(33);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return `data:image/png;base64,${btoa(String.fromCharCode(...bytes))}`;
}

describe('signaturesIn', () => {
  it('leaves out what is wrong in those of the app', async () => {
    const data = await dataOf('png', 30, 10);
    const good = { id: 'a', name: 'Ada', data };
    expect(
      signaturesIn([
        good,
        null,
        'a',
        { ...good, id: 7 },
        { ...good, name: undefined },
        { ...good, name: ' ' },
        { ...good, name: 'a'.repeat(10_001) },
        { ...good, data: 'https://example.com/a.png' },
        { ...good, data: 'data:image/svg+xml;base64,PHN2Zy8+' },
        { ...good, data: 'data:image/png;base64,AAAA' },
        { ...good, id: 'b' },
      ]),
    ).toEqual([good, { ...good, id: 'b' }]);
  });

  it('leaves out what would fill the memory: few bytes can be a very large picture', async () => {
    const data = await dataOf('png', 2000, 2000);
    const many = Array.from({ length: 18 }, (_none, id) => ({ id: String(id), name: 'Ada', data }));
    expect(signaturesIn([{ id: 'a', name: 'Ada', data: declaring(2001, 2000) }])).toEqual([]);
    // The last ones are those that the reader has just kept.
    expect(signaturesIn(many)).toEqual(many.slice(2));
    const small = await dataOf('png', 1, 1);
    const list = Array.from({ length: 101 }, (_none, id) => ({
      id: String(id),
      name: 'Ada',
      data: small,
    }));
    expect(signaturesIn(list)).toEqual(list.slice(1));
  });

  it('has each `id` once, and nothing in what is no list', async () => {
    const data = await dataOf('png', 30, 10);
    const [one, other] = ['Ada', 'Bob'].map((name) => ({ id: 'a', name, data }));
    expect(signaturesIn([one, other])).toEqual([other]);
    expect(signaturesIn(null)).toEqual([]);
    expect(signaturesIn({ length: 1 })).toEqual([]);
  });
});

describe('placedAs', () => {
  it('is the same file, as large as people sign', async () => {
    const data = await dataOf('jpeg', 600, 100);
    const { file, options } = placedAs({ name: 'Ada', data });
    expect(options).toEqual({ alt: 'Ada', width: 150 });
    expect((await readPicture(file))!).toMatchObject({ width: 600, height: 100 });
  });

  it('has no picture in it when it is not what it says', async () => {
    const data = await dataOf('png', 40, 80);
    const { file } = placedAs({ name: 'Ada', data: `${data}=a=a` });
    expect(file.size).toBe(0);
  });

  it('is not higher than a line or two, when it is not wide', async () => {
    const { options } = placedAs({ name: 'Ada', data: await dataOf('png', 40, 80) });
    expect(options.width).toBe(25);
  });
});
