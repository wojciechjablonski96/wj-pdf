import { addStyles, EngineHost } from '../../testing/engine-host';
import { pictureOf } from '../../testing/pictures';
import { emptyPages } from '../../testing/raw-pdf';
import type { EngineInputs } from './engine';
import type { WjPdfPicture } from './note-types';

const hosts: EngineHost[] = [];
let removeStyles: () => void;

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

afterEach(() => {
  hosts.splice(0).forEach((host) => host.unmount());
});

async function opened(inputs: Partial<EngineInputs> = {}): Promise<EngineHost> {
  const host = new EngineHost();
  hosts.push(host);
  host.give({ src: '/wj-test/fifty.pdf', ...inputs });
  host.mount();
  await host.until(() => {
    expect(host.engine.status()).toBe('ready');
    expect(host.host(1)?.querySelector('canvas')).toBeTruthy();
  });
  return host;
}

const noteIn = (host: EngineHost) => host.engine.notes.notes()[0] as WjPdfPicture;

/** Where the note is seen, and the part of its page that the reader sees. */
async function boxes(host: EngineHost, page = 1) {
  const drawn = () => host.host(page)!.querySelector('.wj-pdf-notes [role="img"]');
  await host.until(() => expect(drawn()).toBeTruthy());
  const window = host.scroller.getBoundingClientRect();
  const sheet = host.host(page)!.getBoundingClientRect();
  return {
    note: drawn()!.getBoundingClientRect(),
    seen: {
      left: Math.max(window.left, sheet.left),
      right: Math.min(window.left + host.scroller.clientWidth, sheet.right),
      top: Math.max(window.top, sheet.top),
      bottom: Math.min(window.top + host.scroller.clientHeight, sheet.bottom),
    },
  };
}

const middle = ({
  left,
  right,
  top,
  bottom,
}: Record<'left' | 'right' | 'top' | 'bottom', number>) => [(left + right) / 2, (top + bottom) / 2];

describe('a picture that the reader adds', () => {
  it.each([0, 90, 180, 270] as const)(
    'is in the middle of what is seen, upright, on a page turned by %i',
    async (rotation) => {
      const host = await opened({ rotation, zoom: 1 });
      const id = await host.engine.notes.addPicture(await pictureOf('png', 80, 40), {
        alt: 'A flag',
      });
      expect(noteIn(host)).toMatchObject({ id, kind: 'picture', page: 1, rotation, alt: 'A flag' });
      expect(host.engine.notes.selected()).toBe(id);
      const { note, seen } = await boxes(host);
      const [x, y] = middle(note);
      expect(Math.abs(x - middle(seen)[0])).toBeLessThan(1.5);
      expect(Math.abs(y - middle(seen)[1])).toBeLessThan(1.5);
      expect(note.width / note.height).toBeCloseTo(2, 0);
    },
  );

  it('is as large as the browser would show it, and at most half of what is seen', async () => {
    const host = await opened({ src: emptyPages([[600, 800]]), zoom: 0.5 });
    const { notes } = host.engine;
    await notes.addPicture(await pictureOf('png', 100, 40));
    expect(noteIn(host)).toMatchObject({ width: 75, height: 30 });
    notes.remove(noteIn(host).id);
    await notes.addPicture(await pictureOf('png', 1800, 900));
    const { note, seen } = await boxes(host);
    expect(note.width).toBeLessThanOrEqual((seen.right - seen.left) / 2 + 1);
    expect(note.height).toBeLessThanOrEqual((seen.bottom - seen.top) / 2 + 1);
    expect(
      Math.max(note.width / (seen.right - seen.left), note.height / (seen.bottom - seen.top)),
    ).toBeCloseTo(0.5, 1);
    notes.remove(noteIn(host).id);
    await notes.addPicture(await pictureOf('png', 4, 4));
    expect(noteIn(host)).toMatchObject({ width: 8, height: 8 });
  });

  it.each([0, 90] as const)('is as wide as the app says, on a page turned by %i', async (turn) => {
    const host = await opened({ src: emptyPages([[600, 800]]), zoom: 0.5, rotation: turn });
    const { notes } = host.engine;
    const widthOf = async (width: unknown) => {
      const id = await notes.addPicture(await pictureOf('png', 60, 20), { width: width as number });
      const note = notes.notes().find((one) => one.id === id) as WjPdfPicture;
      return turn ? note.height : note.width;
    };
    expect(await widthOf(150)).toBe(150);
    const { seen } = await boxes(host);
    // The zoom is a half.
    expect(await widthOf(9000)).toBeCloseTo(((seen.right - seen.left) * 72) / 96 / 0.5, 0);
    for (const wrong of [0, -5, Number.NaN, Infinity, '150', null]) {
      expect(await widthOf(wrong)).toBe(45);
    }
  });

  it('keeps the shape of a thin one, and is wider for it', async () => {
    const host = await opened({ src: emptyPages([[600, 800]]), zoom: 0.5 });
    await host.engine.notes.addPicture(await pictureOf('png', 1000, 20));
    expect(noteIn(host)).toMatchObject({ width: 400, height: 8 });
  });

  it('goes on the page of which the reader sees most', async () => {
    const host = await opened({ zoom: 0.5 });
    const { top } = host.host(2)!.getBoundingClientRect();
    host.scroller.scrollTop += top - host.scroller.getBoundingClientRect().top - 20;
    host.sync();
    await host.engine.notes.addPicture(await pictureOf('png', 20, 20));
    expect(noteIn(host).page).toBe(2);
  });

  it('is not added where the reader sees no page, nor from what is no picture', async () => {
    const host = await opened();
    const { notes } = host.engine;
    const file = await pictureOf('png', 20, 20);
    expect(await notes.addPicture(new Blob(['%PDF-1.7']))).toBeNull();
    expect(await notes.addPicture(file.slice(0, 60))).toBeNull();
    host.scroller.style.display = 'none';
    expect(await notes.addPicture(file)).toBeNull();
    host.scroller.style.display = '';
    host.unmount();
    expect(await notes.addPicture(file)).toBeNull();
    expect(notes.notes()).toEqual([]);
  });
});
