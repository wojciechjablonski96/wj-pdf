import { Sheets } from './print-sheets';

/** What the browser does when its window opens: some tell both things before `print()` returns. */
let openWindow: () => void;
const tell = (event: string) => window.dispatchEvent(new Event(event));

const container = () => document.querySelector<HTMLElement>('html > .wj-pdf-print');
const sheetsInPlace = () => [...document.querySelectorAll('.wj-pdf-print-sheet')];

let revoked: string[];
let all: Sheets[];
/** Of the document. */
let closing: AbortController;

beforeEach(() => {
  revoked = [];
  all = [];
  closing = new AbortController();
  openWindow = () => tell('beforeprint');
  vi.spyOn(window, 'print').mockImplementation(() => openWindow());
  const revoke = URL.revokeObjectURL.bind(URL);
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((address) => {
    revoked.push(address);
    revoke(address);
  });
});

afterEach(() => {
  all.forEach((sheets) => sheets.dispose());
  vi.restoreAllMocks();
});

function picture(): Promise<Blob> {
  const canvas = new OffscreenCanvas(4, 2);
  canvas.getContext('2d');
  return canvas.convertToBlob();
}

/** Sheets of these widths and heights. */
async function sheetsOf(...sizes: [number, number][]): Promise<Sheets> {
  const sheets = new Sheets();
  all.push(sheets);
  for (const [width, height] of sizes) {
    await sheets.add({ width, height, picture: await picture() });
  }
  return sheets;
}

const expectNothing = () => {
  expect(container()).toBeNull();
  expect(document.adoptedStyleSheets).toEqual([]);
};

describe('Sheets', () => {
  it('come in the document only for the window', async () => {
    const sheets = await sheetsOf([600, 450], [300, 600]);
    expectNothing();
    let seen = 0;
    openWindow = () => (seen = sheetsInPlace().length);
    sheets.print(closing.signal);
    expect(seen).toBe(2);
    expect(document.documentElement.lastElementChild).toBe(container());
  });

  it('go away when the browser refuses the window', async () => {
    const sheets = await sheetsOf([600, 450]);
    openWindow = () => {
      throw new Error('Refused');
    };
    expect(() => sheets.print(closing.signal)).toThrow('Refused');
    expectNothing();
    expect(revoked).toHaveLength(1);
  });

  it('are not seen on the screen', async () => {
    (await sheetsOf([600, 450])).print(closing.signal);
    expect(getComputedStyle(container()!).display).toBe('none');
  });

  it('have a paper for each size', async () => {
    (await sheetsOf([600, 450], [300, 600], [600, 450])).print(closing.signal);
    const papers = sheetsInPlace().map((sheet) => sheet.classList[1]);
    expect(papers).toEqual(['wj-pdf-paper-0', 'wj-pdf-paper-1', 'wj-pdf-paper-0']);
    const rules = [...document.adoptedStyleSheets[0].cssRules].filter(
      (rule) => rule instanceof CSSPageRule,
    );
    expect(rules.map(({ selectorText }) => selectorText)).toEqual([
      'wj-pdf-paper-0',
      'wj-pdf-paper-1',
    ]);
  });

  it('are refused when the browser cannot show a picture', async () => {
    const sheets = await sheetsOf();
    const picture = new Blob(['no picture'], { type: 'image/png' });
    await expect(sheets.add({ width: 1, height: 1, picture })).rejects.toThrow('img-src');
  });

  it('give all the memory back, also when they never came in the document', async () => {
    const sheets = await sheetsOf([600, 450], [600, 450]);
    sheets.dispose();
    expect(revoked).toHaveLength(2);
    sheets.dispose();
    expect(revoked).toHaveLength(2);
  });
});

describe('Sheets, after the window', () => {
  it.each(['pointerdown', 'wheel', 'keydown', 'beforeprint'])('go away at a %s', async (event) => {
    (await sheetsOf([600, 450])).print(closing.signal);
    tell('afterprint');
    expect(container()).not.toBeNull();
    tell(event);
    expectNothing();
    expect(revoked).toHaveLength(1);
  });

  it.each([
    { end: 'has loaded', given: () => picture(), status: 'fulfilled' },
    { end: 'has refused', given: async () => new Blob(['no picture']), status: 'rejected' },
  ])('keep the address of a picture until the browser $end it', async ({ given, status }) => {
    const sheets = await sheetsOf([600, 450]);
    const coming = sheets.add({ width: 600, height: 450, picture: await given() });
    sheets.dispose();
    expect(revoked).toHaveLength(1);
    const [settled] = await Promise.allSettled([coming]);
    expect(settled.status).toBe(status);
    expect(revoked).toHaveLength(2);
  });

  it('stay while the window reads them', async () => {
    const sheets = await sheetsOf([600, 450]);
    sheets.print(closing.signal);
    tell('keydown');
    closing.abort();
    expect(container()).not.toBeNull();
    tell('afterprint');
    tell('keydown');
    expectNothing();
  });

  it('go away when the document is closed after it', async () => {
    const sheets = await sheetsOf([600, 450]);
    sheets.print(closing.signal);
    tell('afterprint');
    closing.abort();
    expectNothing();
  });

  it('go away at the first key when it never opened', async () => {
    openWindow = () => undefined;
    (await sheetsOf([600, 450])).print(closing.signal);
    tell('keydown');
    expectNothing();
  });

  it('stay for a window that opens late', async () => {
    openWindow = () => undefined;
    (await sheetsOf([600, 450])).print(closing.signal);
    tell('beforeprint');
    tell('keydown');
    expect(container()).not.toBeNull();
  });

  it('leave their place to those of another viewer, and take nothing of theirs', async () => {
    const first = await sheetsOf([600, 450]);
    const second = await sheetsOf([300, 600], [300, 600]);
    first.print(closing.signal);
    second.print(closing.signal);
    expect(sheetsInPlace()).toHaveLength(2);
    expect(revoked).toHaveLength(1);
    first.dispose();
    expect(sheetsInPlace()).toHaveLength(2);
    expect(document.adoptedStyleSheets).toHaveLength(1);
  });
});
