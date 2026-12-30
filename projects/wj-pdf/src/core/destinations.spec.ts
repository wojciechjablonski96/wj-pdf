import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

import { positionIn, resolveDestination, type Destination } from './destinations';
import { Loader } from './loader';

let pdf: PDFDocumentProxy;
let close: () => void;

beforeAll(async () => {
  const loader = new Loader({ assets: '/wj-test/pdfjs/' });
  close = loader.load('/wj-test/links.pdf');
  await vi.waitFor(() => expect(loader.state().status).toBe('ready'), 10_000);
  const state = loader.state();
  if (state.status === 'ready') {
    pdf = state.document;
  }
});

afterAll(() => close());

afterEach(() => vi.restoreAllMocks());

/** The destination that the file gives to a link of page 1. */
async function destinationOf(text: string): Promise<unknown> {
  const annotations = await (await pdf.getPage(1)).getAnnotations();
  return annotations.find(({ overlaidText }) => overlaidText === text).dest;
}

describe('resolveDestination', () => {
  it('finds the page of a name', async () => {
    const target = await resolveDestination(pdf, 'chapter');
    expect(target).toEqual({
      index: 29,
      destination: [expect.anything(), { name: 'XYZ' }, 0, 421, 0],
    });
  });

  it('finds the page of a reference', async () => {
    const target = await resolveDestination(pdf, await destinationOf('A page and a place'));
    expect(target?.index).toBe(19);
  });

  it('takes a page that is already a number, from 0', async () => {
    const destination = [39, { name: 'Fit' }];
    expect(await resolveDestination(pdf, destination)).toEqual({ index: 39, destination });
  });

  it.each([
    ['a name that is not in the document', 'nowhere'],
    ['an empty name', ''],
    ['a page after the last one', [40, { name: 'Fit' }]],
    ['a page before the first one', [-1, { name: 'Fit' }]],
    ['a page that is not whole', [1.5, { name: 'Fit' }]],
    ['a page that is not a number', [Number.NaN, { name: 'Fit' }]],
    ['a reference to nothing', [{ num: 9999, gen: 0 }, { name: 'Fit' }]],
    ['a reference to something else', [{ num: 1, gen: 0 }, { name: 'Fit' }]],
    ['no page', []],
    ['a page that is something else', [{ name: 'Fit' }]],
    ['nothing', null],
    ['no list', { name: 'Fit' }],
  ])('has no target for %s', async (_, dest) => {
    expect(await resolveDestination(pdf, dest)).toBeNull();
  });

  it('has no target for a name that is not a list, or when pdf.js counts too far', async () => {
    vi.spyOn(pdf, 'getDestination').mockResolvedValue('zzz' as never);
    expect(await resolveDestination(pdf, 'chapter')).toBeNull();
    vi.spyOn(pdf, 'getPageIndex').mockResolvedValue(40);
    expect(await resolveDestination(pdf, [{ num: 6, gen: 0 }, { name: 'Fit' }])).toBeNull();
  });

  it('has no target when pdf.js refuses at once, as for a closed document', async () => {
    vi.spyOn(pdf, 'getDestination').mockImplementation(() => {
      throw new Error('closed');
    });
    expect(await resolveDestination(pdf, 'chapter')).toBeNull();
  });
});

describe('positionIn', () => {
  /** An A4 page, 595 by 842, or the same page turned in the file. */
  async function pageTurnedBy(rotation: number): Promise<PDFPageProxy> {
    const page = await pdf.getPage(1);
    vi.spyOn(page, 'rotate', 'get').mockReturnValue(rotation);
    return page;
  }
  const targetOf = (kind: string, ...numbers: unknown[]) => ({
    index: 0,
    destination: [0, { name: kind }, ...numbers] as Destination,
  });
  const at = (page: PDFPageProxy, kind: string, ...numbers: unknown[]) =>
    positionIn(page, targetOf(kind, ...numbers), 0);

  it.each([
    // The first number is from the left, the second from the bottom.
    [0, 0.25],
    [90, 0.2],
    [180, 0.75],
    [270, 0.8],
  ])('finds a point on a page turned by %i', async (rotation, position) => {
    const page = await pageTurnedBy(rotation);
    expect(at(page, 'XYZ', 119, 631.5, 3)).toBeCloseTo(position, 5);
  });

  it.each([
    [0, 0.25, null],
    [90, null, 0.2],
    [180, 0.75, null],
    [270, null, 0.8],
  ])('finds a line on a page turned by %i', async (rotation, across, down) => {
    const page = await pageTurnedBy(rotation);
    for (const kind of ['FitH', 'FitBH']) {
      expect(at(page, kind, 631.5)).toEqual(across && expect.closeTo(across, 5));
    }
    for (const kind of ['FitV', 'FitBV']) {
      expect(at(page, kind, 119)).toEqual(down && expect.closeTo(down, 5));
    }
  });

  it.each([
    [0, 0.25],
    [90, 0.2],
    [180, 0.5],
    [270, 0.4],
  ])('finds the upper side of a rectangle on a page turned by %i', async (rotation, position) => {
    const page = await pageTurnedBy(rotation);
    // Left, bottom, right, top. A file can also write the corners the other way.
    expect(at(page, 'FitR', 119, 421, 357, 631.5)).toBeCloseTo(position, 5);
    expect(at(page, 'FitR', 357, 631.5, 119, 421)).toBeCloseTo(position, 5);
  });

  it.each([
    ['Fit', []],
    ['FitB', []],
    ['Unknown', [100, 100]],
    ['XYZ', []],
    ['XYZ', [100, null, 2]],
    ['XYZ', [100, Number.NaN]],
    ['XYZ', [100, Infinity]],
    ['XYZ', [100, '400']],
    ['FitH', [null]],
    ['FitR', [100, 200, 300]],
  ])('is unknown for %s %j', async (kind, numbers) => {
    expect(at(await pageTurnedBy(0), kind, ...numbers)).toBeNull();
  });

  /** Where they are on a page seen at 0, 90, 180 and 270. A rectangle has an upper and a lower side. */
  const SEEN = {
    point: [0.25, 0.2, 0.75, 0.8],
    across: [0.25, null, 0.75, null],
    down: [null, 0.2, null, 0.8],
    upper: [0.25, 0.2, 0.5, 0.4],
    lower: [0.5, 0.6, 0.75, 0.8],
  };

  it.each(
    [0, 90, 180, 270].flatMap((file) =>
      ([0, 90, 180, 270] as const).map((reader) => [file, reader] as const),
    ),
  )('counts on a page turned by %i in the file and by %i by the reader', async (file, reader) => {
    const page = await pageTurnedBy(file);
    const seen = ((file + reader) % 360) / 90;
    for (const [target, places] of [
      [targetOf('XYZ', 119, 631.5), SEEN.point],
      [targetOf('FitH', 631.5), SEEN.across],
      [targetOf('FitV', 119), SEEN.down],
      [targetOf('FitR', 119, 421, 357, 631.5), reader < 180 ? SEEN.upper : SEEN.lower],
      [targetOf('Fit'), [null, null, null, null]],
    ] as const) {
      const place = places[seen];
      expect(positionIn(page, target, reader)).toEqual(place && expect.closeTo(place, 5));
    }
  });

  it('needs only the number that decides', async () => {
    expect(at(await pageTurnedBy(0), 'XYZ', null, 421)).toBeCloseTo(0.5, 5);
    expect(at(await pageTurnedBy(90), 'XYZ', 297.5, null)).toBeCloseTo(0.5, 5);
  });

  it('stays inside the page', async () => {
    const page = await pageTurnedBy(0);
    expect(at(page, 'XYZ', 0, 5000)).toBe(0);
    expect(at(page, 'XYZ', 0, -5000)).toBe(1);
  });

  it('is unknown when the destination has no kind', async () => {
    const page = await pageTurnedBy(0);
    expect(positionIn(page, { index: 0, destination: [0] }, 0)).toBeNull();
    expect(positionIn(page, { index: 0, destination: [0, null, 1, 2] }, 0)).toBeNull();
  });

  it('counts from the edge of a page that is cut', async () => {
    const cut = await resolveDestination(pdf, await destinationOf('A cut page'));
    expect(positionIn(await pdf.getPage(6), cut!, 0)).toBeCloseTo(0.5, 5);
  });

  it('counts on a page that the file turns', async () => {
    const turned = await resolveDestination(pdf, await destinationOf('A rotated page'));
    expect(positionIn(await pdf.getPage(5), turned!, 0)).toBeCloseTo(0.5, 5);
  });
});
