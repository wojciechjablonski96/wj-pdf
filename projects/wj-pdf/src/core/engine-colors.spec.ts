import { addStyles, EngineHost } from '../../testing/engine-host';
import { NEW } from '../../testing/note-samples';
import type { EngineInputs } from './engine';
import type { WjPdfPageColors } from './page-colors';

const hosts: EngineHost[] = [];
const papers: HTMLElement[] = [];
let removeStyles: () => void;

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

afterEach(() => {
  hosts.splice(0).forEach((host) => host.unmount());
  papers.splice(0).forEach((paper) => paper.remove());
});

const NIGHT: WjPdfPageColors = { background: '#101828', foreground: '#e0d0b0' };

async function opened(inputs: Partial<EngineInputs> = {}, warn = vi.fn()) {
  const host = new EngineHost('/wj-test/pdfjs/', warn);
  hosts.push(host);
  host.give({ src: '/wj-test/three.pdf', zoom: 0.75, ...inputs });
  host.mount();
  await host.until(() => expect(host.host(1)?.querySelector('canvas')).toBeTruthy());
  return { host, warn };
}

const filterOf = (element: Element | null | undefined) => getComputedStyle(element!).filter;
const canvasOf = (element: HTMLElement | undefined) => element!.querySelector('canvas');

describe('Engine, the colours of the pages', () => {
  it('are on each drawing with the filter of its page, and change without a new drawing', async () => {
    const { host } = await opened({ pageColors: NIGHT });
    const canvas = canvasOf(host.host(1));
    const filter = host.host(1)!.querySelector('filter')!;
    expect(filterOf(canvas)).toBe(`url("#${filter.id}")`);
    expect(host.scroller.classList).toContain('wj-pdf-dark-page');
    expect(getComputedStyle(host.host(1)!).backgroundColor).toBe('rgb(16, 24, 40)');

    host.give({ pageColors: { background: '#f4ecd8', foreground: '#433422' } });
    host.sync();
    expect(canvasOf(host.host(1))).toBe(canvas);
    expect(host.scroller.classList).toContain('wj-pdf-coloured');
    expect(host.scroller.classList).not.toContain('wj-pdf-dark-page');
    expect(filterOf(canvas)).not.toContain(filter.id);
    expect(filterOf(canvas)).toContain('url(');

    host.give({ pageColors: null });
    host.sync();
    expect(canvasOf(host.host(1))).toBe(canvas);
    expect(filterOf(canvas)).toBe('none');
    expect(host.scroller.className).not.toMatch(/coloured|dark-page/);
    expect(getComputedStyle(host.host(1)!).backgroundColor).toBe('rgb(255, 255, 255)');
  });

  it('are said once when they are wrong, also when the app gives them again', async () => {
    const { host, warn } = await opened({ pageColors: { ...NIGHT, background: 'paper' } });
    host.give({ pageColors: { ...NIGHT, background: 'paper' } });
    host.sync();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(filterOf(canvasOf(host.host(1)))).toBe('none');
    host.give({ pageColors: { ...NIGHT } });
    host.sync();
    const { id } = host.host(1)!.querySelector('filter')!;
    host.give({ pageColors: { ...NIGHT } });
    host.sync();
    expect(host.host(1)!.querySelector('filter')!.id).toBe(id);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('leave the element of the app as it was', async () => {
    const { host } = await opened({ pageColors: NIGHT });
    const { scroller } = host;
    expect(scroller.classList).toContain('wj-pdf-dark-page');
    host.unmount();
    expect(scroller.classList).not.toContain('wj-pdf-dark-page');
    expect(scroller.classList).not.toContain('wj-pdf-coloured');
    expect(scroller.style.getPropertyValue('--wj-pdf-paper')).toBe('');
  });

  it('are on the notes of the reader too, but not on the highlights', async () => {
    const { host } = await opened({ pageColors: NIGHT });
    const { notes } = host.engine;
    notes.add(NEW.text);
    notes.add(NEW.highlight);
    const page = host.host(1)!;
    await host.until(() =>
      expect(page.querySelectorAll('.wj-pdf-notes > *').length).toBeGreaterThan(1),
    );
    const { id } = page.querySelector('filter')!;
    expect(filterOf(page.querySelector('.wj-pdf-notes:not(.wj-pdf-highlights)'))).toContain(id);
    expect(filterOf(page.querySelector('.wj-pdf-highlights'))).toBe('none');
  });

  it('are on a thumbnail, in an element of the app, which gets nothing to clean', async () => {
    const { host } = await opened({ pageColors: NIGHT });
    const paper = document.body.appendChild(document.createElement('div'));
    papers.push(paper);
    Object.assign(paper.style, { width: '120px', height: '160px' });
    const stop = host.engine.drawThumbnail(2, paper);
    await host.until(() => expect(canvasOf(paper)?.width).toBeGreaterThan(0));
    const canvas = canvasOf(paper);
    expect(filterOf(canvas)).toContain(paper.querySelector('filter')!.id);
    expect(paper.classList).toContain('wj-pdf-dark-page');

    host.give({ pageColors: null });
    host.sync();
    await host.until(() => expect(filterOf(canvas)).toBe('none'));
    expect(canvasOf(paper)).toBe(canvas);

    host.give({ pageColors: NIGHT });
    host.sync();
    await host.until(() => expect(filterOf(canvas)).toContain('url('));
    stop();
    expect(paper.childElementCount).toBe(0);
    expect(paper.className).toBe('');
    expect(paper.style.cssText).toBe('width: 120px; height: 160px;');
  });
});
