import { frames } from '../../testing/engine-host';
import { MAX_AREAS, type PageLinks, type WrittenLink } from './links';
import { PageMarks, type TextItem } from './marked-text';
import type { ShownText } from './text-layer';
import { TextLinks, writtenLinks } from './text-links';

let host: HTMLElement;
let sheet: HTMLElement;

beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'));
  sheet = host.appendChild(document.createElement('div'));
  Object.assign(host.style, { position: 'absolute', left: '30px', top: '20px' });
  Object.assign(sheet.style, { position: 'relative', width: '400px', height: '200px' });
});

afterEach(() => host.remove());

/** Pieces of a monospaced text on one line, 20 px high, each one after the other from 40 px. */
function shown(...texts: string[]): ShownText {
  const container = sheet.appendChild(document.createElement('div'));
  let left = 40;
  const items: TextItem[] = [];
  const pieces = texts.map((str) => {
    const piece = container.appendChild(document.createElement('span'));
    piece.textContent = str;
    Object.assign(piece.style, { position: 'absolute', whiteSpace: 'pre', top: '60px' });
    Object.assign(piece.style, { left: `${left}px`, font: '10px/20px monospace' });
    const { width } = piece.getBoundingClientRect();
    items.push({ str, width, transform: [10, 0, 0, 10, left, 0], hasEOL: false } as never);
    left += width;
    return piece;
  });
  return { container, pieces, items, marks: new PageMarks() };
}

/** In CSS pixels of the sheet as it is without a turn. */
const placeOf = ({ area }: WrittenLink) =>
  [area.left * 400, area.top * 200, area.right * 400, area.bottom * 200].map(Math.round);

describe('writtenLinks', () => {
  it('gives the place of the letters, also over two pieces', () => {
    const text = shown('to www.a.', 'test, ok');
    const letter = text.pieces[0].getBoundingClientRect().width / 9;
    const [link, ...others] = writtenLinks(text, sheet);
    expect(others).toEqual([]);
    expect(link).toMatchObject({ written: 'www.a.test', href: 'https://www.a.test/' });
    const [left, top, right, bottom] = placeOf(link);
    expect([left, right]).toEqual([Math.round(40 + 3 * letter), Math.round(40 + 13 * letter)]);
    expect(top).toBeGreaterThanOrEqual(60);
    expect(bottom).toBeLessThanOrEqual(80);
  });

  it.each([
    ['rotate(90deg) translateY(-100%)', 90],
    ['rotate(180deg) translate(-100%, -100%)', 180],
    ['rotate(270deg) translateX(-100%)', 270],
  ])('gives the same place on a sheet that is turned: %s', (transform) => {
    const text = shown('to www.a.test');
    const before = writtenLinks(text, sheet).map(placeOf);
    Object.assign(sheet.style, { transform, transformOrigin: '0 0' });
    expect(writtenLinks(text, sheet).map(placeOf)).toEqual(before);
    host.style.transform = 'scale(2)';
    expect(writtenLinks(text, sheet).map(placeOf)).toEqual(before);
  });

  it('leaves out an address with a part that nobody sees', () => {
    const cases: ((text: ShownText) => void)[] = [
      ({ pieces }) => (pieces[1].style.display = 'none'),
      ({ pieces }) => (pieces[1].style.left = '500px'),
      ({ pieces }) => pieces[1].replaceChildren(),
      ({ pieces }) => (pieces[1].textContent = 't'),
      ({ pieces }) => (pieces as HTMLElement[]).pop(),
    ];
    for (const spoil of cases) {
      const text = shown('www.a.', 'test');
      expect(writtenLinks(text, sheet)).toHaveLength(1);
      spoil(text);
      expect(writtenLinks(text, sheet)).toEqual([]);
    }
  });

  it('reads no place when there is no address', () => {
    const read = vi.spyOn(sheet, 'getBoundingClientRect');
    expect(writtenLinks(shown('nothing'), sheet)).toEqual([]);
    expect(read).not.toHaveBeenCalled();
  });
});

describe('TextLinks', () => {
  function ready(hadFocus = false) {
    const links = {
      addWritten: vi.fn<PageLinks['addWritten']>(),
      removeWritten: vi.fn(() => hadFocus),
      remove: vi.fn(),
    };
    const focusLost = vi.fn();
    return { links, focusLost, all: new TextLinks(sheet, focusLost) };
  }

  it('waits for the text, for the links of the file and for the app, in any order', () => {
    const text = shown('www.a.test');
    const steps = (
      [
        [0, 1, 2],
        [0, 2, 1],
        [1, 0, 2],
        [1, 2, 0],
        [2, 0, 1],
        [2, 1, 0],
      ] as const
    ).map((order) => {
      const { links, all } = ready();
      const done = [() => all.setText(text), () => all.setLinks(links), () => all.setWanted(true)];
      done[order[0]]();
      done[order[1]]();
      expect(links.addWritten).not.toHaveBeenCalled();
      done[order[2]]();
      done[2]();
      return links.addWritten.mock.calls.map(([found]) => found.length);
    });
    expect(steps).toEqual(Array.from({ length: 6 }, () => [1]));
  });

  it('waits for the size of a page that is hidden', async () => {
    const { links, all } = ready();
    all.setText(shown('www.a.test'));
    all.setLinks(links);
    host.style.display = 'none';
    all.setWanted(true);
    expect(links.addWritten).not.toHaveBeenCalled();
    host.style.display = '';
    await vi.waitFor(() => expect(links.addWritten).toHaveBeenCalledOnce(), { timeout: 10_000 });
    expect(links.addWritten.mock.calls[0][0]).toHaveLength(1);
  });

  it('waits no more when the links have left', async () => {
    const { links, all } = ready();
    all.setText(shown('www.a.test'));
    all.setLinks(links);
    host.style.display = 'none';
    all.setWanted(true);
    all.setLinks(null);
    host.style.display = '';
    await frames(5);
    expect(links.addWritten).not.toHaveBeenCalled();
  });

  it('measures no more addresses than a page may have', () => {
    const count = MAX_AREAS + 10;
    const text = shown('www.a.test');
    const all = {
      ...text,
      items: Array.from({ length: count }, () => ({ ...text.items[0], hasEOL: true })),
    };
    const pieces = Array.from({ length: count }, () => text.pieces[0]);
    expect(writtenLinks({ ...all, pieces }, sheet)).toHaveLength(MAX_AREAS + 1);
  });

  it('adds them again to the links that come back', () => {
    const { links, all } = ready();
    all.setText(shown('www.a.test'));
    all.setWanted(true);
    all.setLinks(links);
    all.setLinks(null);
    all.setLinks(links);
    expect(links.addWritten).toHaveBeenCalledTimes(2);
    expect(links.removeWritten).not.toHaveBeenCalled();
  });

  it.each([true, false])('takes them away when the app says so, focus on one: %s', (hadFocus) => {
    const { links, all, focusLost } = ready(hadFocus);
    all.setText(shown('www.a.test'));
    all.setLinks(links);
    all.setWanted(false);
    expect(links.removeWritten).not.toHaveBeenCalled();
    all.setWanted(true);
    all.setWanted(false);
    expect(links.removeWritten).toHaveBeenCalledOnce();
    expect(focusLost).toHaveBeenCalledTimes(hadFocus ? 1 : 0);
  });
});
