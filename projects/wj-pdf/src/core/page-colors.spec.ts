import { addStyles } from '../../testing/engine-host';
import {
  ColorFilter,
  dressPages,
  luminanceOf,
  readPageColors,
  type PageColors,
} from './page-colors';

type Rgb = readonly [number, number, number];

const NIGHT = { background: '#101828', foreground: '#e0d0b0' };
const READ: PageColors = { background: [16, 24, 40], foreground: [224, 208, 176], isDark: true };

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('readPageColors', () => {
  it('reads the colours as the browser does, and tells whether the page is dark', () => {
    const warn = vi.fn();
    expect(readPageColors(null, warn)).toBeNull();
    expect(readPageColors(NIGHT, warn)).toEqual(READ);
    expect(readPageColors({ background: 'ivory', foreground: 'hsl(0 0% 0%)' }, warn)).toEqual({
      background: [255, 255, 240],
      foreground: [0, 0, 0],
      isDark: false,
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('takes a colour that is partly transparent as it is over white', () => {
    const colors = readPageColors({ background: '#fff', foreground: 'rgb(0 0 0 / 50%)' }, vi.fn());
    colors?.foreground.forEach((value) => expect(Math.abs(value - 127.5)).toBeLessThan(2));
    expect(colors?.isDark).toBe(false);
  });

  it.each([
    ['background', { ...NIGHT, background: 'paper' }],
    ['background', { ...NIGHT, background: '' }],
    ['foreground', { ...NIGHT, foreground: 'var(--ink)' }],
    ['foreground', { ...NIGHT, foreground: undefined as unknown as string }],
  ])('keeps the colours of the file when %s is not a colour', (name, colors) => {
    const warn = vi.fn();
    expect(readPageColors(colors, warn)).toBeNull();
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(`\`${name}\``));
  });

  it('keeps the colours of the file when the two are the same', () => {
    const warn = vi.fn();
    expect(readPageColors({ background: 'white', foreground: '#ffffff' }, warn)).toBeNull();
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('the same'));
    expect(readPageColors({ background: 'red', foreground: '#f00' }, undefined)).toBeNull();
  });

  it('keeps the colours of the file when the browser has no canvas left', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(readPageColors(NIGHT, vi.fn())).toBeNull();
  });
});

describe('ColorFilter', () => {
  const host = () => document.body.appendChild(document.createElement('div'));
  const nameIn = ({ style }: HTMLElement) => style.getPropertyValue('--wj-pdf-filter');

  it('is beside the drawing with a name of its own, a new one for other colours', () => {
    const [one, other] = [host(), host()];
    const filter = new ColorFilter(one);
    filter.set(READ);
    new ColorFilter(other).set(READ);
    const first = nameIn(one);
    expect(first).toBe(`url("#${one.querySelector('filter')!.id}")`.replaceAll('"', ''));
    expect(nameIn(other)).not.toBe(first);

    filter.set({ ...READ, foreground: [255, 255, 255] });
    expect(nameIn(one)).not.toBe(first);
    expect(one.querySelectorAll('filter')).toHaveLength(1);

    filter.set(null);
    expect(nameIn(one)).toBe('');
    expect(one.childElementCount).toBe(0);
  });

  it('is not there for black on white, which would only take the colours away', () => {
    const element = host();
    new ColorFilter(element).set({
      background: [255, 255, 255],
      foreground: [0, 0, 0],
      isDark: false,
    });
    expect(nameIn(element)).toBe('');
    expect(element.childElementCount).toBe(0);
  });
});

describe('dressPages', () => {
  it('gives the styles the two colours, and takes them back', () => {
    const element = document.createElement('div');
    dressPages(element, READ);
    expect(element.className).toBe('wj-pdf-coloured wj-pdf-dark-page');
    expect(element.style.getPropertyValue('--wj-pdf-paper')).toBe('rgb(16 24 40)');
    expect(element.style.getPropertyValue('--wj-pdf-ink')).toBe('rgb(224 208 176)');
    dressPages(element, { ...READ, isDark: false });
    expect(element.className).toBe('wj-pdf-coloured');
    dressPages(element, null);
    expect(element.className).toBe('');
    expect(element.style).toHaveLength(0);
  });
});

/** Those that the documentation gives. */
describe('The colours over a page', () => {
  let removeStyles: () => void;
  beforeAll(async () => {
    removeStyles = await addStyles();
  });
  afterAll(() => removeStyles());

  const contrast = (one: Rgb, other: Rgb) => {
    const [dark, light] = [luminanceOf(one), luminanceOf(other)].sort((a, b) => a - b);
    return (light + 0.05) / (dark + 0.05);
  };

  /** A colour of the styles on this element, with how much of it there is. */
  function seen(element: HTMLElement, color: string): { rgb: Rgb; alpha: number } {
    const probe = element.appendChild(document.createElement('i'));
    // Numbers from 0 to 1 also for `color-mix()`.
    probe.style.color = `color(from ${color} srgb r g b / alpha)`;
    const parts = getComputedStyle(probe).color.match(/[\d.]+(?:e-?\d+)?/g)!;
    probe.remove();
    const [red, green, blue, alpha = 1] = parts.map((part) => Number(part));
    return { rgb: [red * 255, green * 255, blue * 255], alpha };
  }

  /** A page with these colours, and what is laid on it. */
  function laidOut(background: string, foreground: string) {
    const colors = readPageColors({ background, foreground }, undefined)!;
    document.body.innerHTML = `
      <div class="wj-pdf-viewer" style="color-scheme: light"><div class="wj-pdf-pages">
        <div class="wj-pdf-page"><div class="wj-pdf-text"></div>
          <svg class="wj-pdf-notes wj-pdf-highlights"></svg><div class="wj-pdf-links"></div>
        </div></div></div>`;
    const find = (name: string) => document.querySelector<HTMLElement>(`.wj-pdf-${name}`)!;
    dressPages(find('pages'), colors);
    /** The contrast of the words under a colour, which is multiplied or laid over. */
    const under = ({ rgb, alpha }: ReturnType<typeof seen>, blend: string) => {
      const mixed = (page: Rgb) =>
        page.map((value, i) => {
          const top = blend === 'multiply' ? (value * rgb[i]) / 255 : rgb[i];
          return value * (1 - alpha) + top * alpha;
        }) as unknown as Rgb;
      return contrast(mixed(colors.background), mixed(colors.foreground));
    };
    return { colors, find, under };
  }

  it.each([
    ['#1e1e1e', '#e0e0e0', true],
    ['#101828', '#e0d0b0', true],
    ['#f4ecd8', '#433422', false],
  ])('leave the words readable, on %s with %s', (background, foreground, isDark) => {
    const { colors, find, under } = laidOut(background, foreground);
    expect(colors.isDark).toBe(isDark);
    const text = find('text');
    const blend = getComputedStyle(text).mixBlendMode;
    expect(blend).toBe(isDark ? 'normal' : 'multiply');
    for (const name of ['--selection', '--hit', '--current-hit']) {
      expect(under(seen(text, `var(${name})`), blend), name).toBeGreaterThanOrEqual(4.5);
    }
    // The colour that a highlight has when nobody chooses one.
    const { mixBlendMode, opacity } = getComputedStyle(find('highlights'));
    const highlight = { rgb: [255, 221, 87] as const, alpha: Number(opacity) };
    expect(under(highlight, mixBlendMode)).toBeGreaterThanOrEqual(4.5);
    const message = seen(find('page'), 'var(--message)').rgb;
    expect(contrast(message, colors.background)).toBeGreaterThanOrEqual(4.5);
    const ring = seen(find('links'), 'light-dark(#3b5ba9, #a9c0f5)').rgb;
    expect(contrast(ring, colors.background)).toBeGreaterThanOrEqual(3);
  });
});
