import type { LoaderConfig } from './config';
import { newId } from './new-id';

/**
 * The two colours that the pages are shown with, each as CSS writes it. What is white in the file takes
 * `background`, what is black takes `foreground`, and the rest goes between the two.
 */
export interface WjPdfPageColors {
  readonly background: string;
  readonly foreground: string;
}

/** Red, green and blue, from 0 to 255. */
type Rgb = readonly [red: number, green: number, blue: number];

/** The colours of the app, as the browser has read them. */
export interface PageColors {
  readonly background: Rgb;
  readonly foreground: Rgb;
  /** Whether the letters are lighter than the paper. */
  readonly isDark: boolean;
}

/** On what holds pages that have colours of the app. */
export const COLORED_CLASS = 'wj-pdf-coloured';

/** There too, when the letters are lighter than the paper. */
export const DARK_CLASS = 'wj-pdf-dark-page';

/** How much of the light of a colour comes from its red, its green and its blue. */
const LIGHT: Rgb = [0.2126, 0.7152, 0.0722];

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

/** The light of a part of a colour, from 0 to 1. The numbers are those of sRGB. */
function lightOf(value: number): number {
  const part = value / 255;
  return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
}

/** From 0, black, to 1, white. */
export function luminanceOf(color: Rgb): number {
  return color.reduce((sum, value, i) => sum + lightOf(value) * LIGHT[i], 0);
}

const isSame = (one: Rgb, other: Rgb) => one.every((value, i) => value === other[i]);

/** Puts a colour in a canvas that has another one. The canvas keeps the old one if this is not a colour. */
function taken(context: CanvasRenderingContext2D, before: string, value: string): string {
  context.fillStyle = before;
  context.fillStyle = value;
  return String(context.fillStyle);
}

/** `null` if it is not a colour. One that is partly transparent is taken over white. */
function readColor(context: CanvasRenderingContext2D, value: unknown): Rgb | null {
  if (typeof value !== 'string') {
    return null;
  }
  const color = taken(context, '#000', value);
  if (color !== taken(context, '#fff', value)) {
    return null;
  }
  // The usual case, without the pixels: some browsers change them, so that nobody knows the reader by them.
  if (/^#[\da-f]{6}$/.test(color)) {
    const [red, green, blue] = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));
    return [red, green, blue];
  }
  context.fillStyle = '#fff';
  context.fillRect(0, 0, 1, 1);
  context.fillStyle = value;
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  return [red, green, blue];
}

/** `null` for the colours of the file: when the app wants them, or when it gave wrong ones. */
export function readPageColors(
  colors: WjPdfPageColors | null,
  warn: LoaderConfig['warn'],
): PageColors | null {
  if (!colors) {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d');
  if (!context) {
    return null;
  }
  const background = readColor(context, colors.background);
  const foreground = readColor(context, colors.foreground);
  if (!background || !foreground) {
    const name = background ? 'foreground' : 'background';
    warn?.(
      `The pages keep the colours of the file: \`${name}\` of \`pageColors\` is not a colour.`,
    );
    return null;
  }
  if (isSame(background, foreground)) {
    warn?.('The pages keep the colours of the file: those of `pageColors` are the same.');
    return null;
  }
  const isDark = luminanceOf(background) < luminanceOf(foreground);
  return { background, foreground, isDark };
}

/** Whether the app has given the same colours again, maybe in another object. */
export function isSamePageColors(
  one: WjPdfPageColors | null,
  other: WjPdfPageColors | null,
): boolean {
  return one?.background === other?.background && one?.foreground === other?.foreground;
}

/** Tells the styles the colours of the pages that this element holds. */
export function dressPages(element: HTMLElement, colors: PageColors | null): void {
  element.classList.toggle(COLORED_CLASS, !!colors);
  element.classList.toggle(DARK_CLASS, !!colors?.isDark);
  const set = (name: string, color: Rgb | undefined) =>
    color
      ? element.style.setProperty(name, `rgb(${color.join(' ')})`)
      : element.style.removeProperty(name);
  set('--wj-pdf-paper', colors?.background);
  set('--wj-pdf-ink', colors?.foreground);
}

/** First the light of each point, then the colour that stands for it. */
function filterOf(document: Document, id: string, { background, foreground }: PageColors) {
  const make = (name: string, attributes: Readonly<Record<string, string>>) => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', name);
    Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
    return element;
  };
  const tableValues = Array.from({ length: 256 }, (_, i) => lightOf(i).toFixed(5)).join(' ');
  const light = make('feComponentTransfer', {});
  light.append(
    ...['R', 'G', 'B'].map((part) => make(`feFunc${part}`, { type: 'table', tableValues })),
  );
  const rows = foreground.map((from, i) => {
    const way = (background[i] - from) / 255;
    return [...LIGHT.map((part) => part * way), 0, from / 255].join(' ');
  });
  const filter = make('filter', {
    id,
    // That of the drawing, and not the larger one that a filter has by itself.
    ...{ x: '0', y: '0', width: '1', height: '1' },
    'color-interpolation-filters': 'sRGB',
  });
  filter.append(
    light,
    make('feColorMatrix', { type: 'matrix', values: [...rows, '0 0 0 1 0'].join(' ') }),
  );
  // `display: none` would turn it off in some browsers.
  const root = make('svg', { width: '0', height: '0', 'aria-hidden': 'true' }) as SVGSVGElement;
  root.style.position = 'absolute';
  root.append(filter);
  return root;
}

/**
 * The filter that gives a drawing its colours, beside the drawing: it works in a shadow root too, and
 * leaves with its page. The styles read its address and put it on what has the colours of the file.
 */
export class ColorFilter {
  private root: SVGSVGElement | null = null;

  constructor(private readonly host: HTMLElement) {}

  set(colors: PageColors | null): void {
    const { host } = this;
    this.root?.remove();
    this.root = null;
    // Black on white would only take away the colours of the pictures.
    if (!colors || (isSame(colors.background, WHITE) && isSame(colors.foreground, BLACK))) {
      host.style.removeProperty('--wj-pdf-filter');
      return;
    }
    // A new one each time: a browser may not see that a filter has changed.
    const id = `wj-pdf-colors-${newId()}`;
    this.root = filterOf(host.ownerDocument, id, colors);
    host.append(this.root);
    host.style.setProperty('--wj-pdf-filter', `url(#${id})`);
  }
}
