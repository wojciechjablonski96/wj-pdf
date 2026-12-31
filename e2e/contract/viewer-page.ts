import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { expect, type Locator, type Page } from '@playwright/test';

import type {
  HostCommands,
  HostDefaults,
  HostInputs,
  HostNote,
  HostPlace,
  HostPrintOptions,
  HostRotation,
  HostSearch,
  HostState,
  HostTool,
} from './host-api';

export const MIXED = '/fixtures/mixed.pdf';
export const SMALL = '/fixtures/small.pdf';
export const ENCRYPTED = '/fixtures/encrypted.pdf';
export const TEXT = '/fixtures/text.pdf';
export const ROTATED = '/fixtures/text-rotated.pdf';
export const LINKS = '/fixtures/links.pdf';
/** With addresses in its text: see addresses-source.mjs. */
export const ADDRESSES = '/fixtures/addresses.pdf';
export const SEARCH = '/fixtures/search.pdf';
export const OUTLINE = '/fixtures/outline.pdf';
/** It says all of itself: see details-source.mjs. */
export const DETAILED = '/fixtures/details.pdf';
/** With layers, and with files in it: see file-source.mjs. */
export const FILED = '/fixtures/file.pdf';
/** Three pages. The second one is not in the file. */
export const BROKEN = '/fixtures/broken.pdf';
/** It says what its parts are: see tagged-source.mjs. */
export const TAGGED = '/fixtures/tagged.pdf';
export const HEAVY = '/fixtures/heavy.pdf';

/** The bytes of a document, as they are on the disk. */
export function fixture(path: string): Promise<Buffer> {
  const folder = path === ENCRYPTED ? '../fixtures' : '../fixtures/generated';
  return readFile(join(__dirname, folder, path.slice('/fixtures/'.length)));
}

/** Half a line of the plain text of text.pdf, in CSS pixels at a zoom of 1. */
const HALF_LINE = 10;

/** The most pixels of a drawing (D9). A larger one is made with fewer, and stretched. */
const MAX_PIXELS = 16_000_000;

/** The space above each page, in CSS pixels at any zoom. `goTo` leaves it above the place it goes to. */
const SPACE = 16;

/**
 * Where to click for the end of a line. The mouse of Firefox and WebKit is on whole pixels: 1 px before
 * the end may be the first half of a full stop 3 px wide, and leave it out.
 */
export function endOfLine(box: { x: number; y: number; width: number; height: number }) {
  return { x: Math.floor(box.x + box.width), y: box.y + box.height / 2 };
}

/** The page of the document that is at the top edge of the window, with the space above it. */
export interface TopPage {
  readonly width: number;
  readonly height: number;
  /** Which part of its height is just below the space, as in `goTo`. */
  readonly position: number;
  /** Whether its drawing has something dark. */
  readonly hasInk: boolean;
}

/** Each property of the look but those of the selection and of the links, as the browser computed it. */
export interface Look {
  readonly background: string;
  readonly border: string;
  readonly shadow: string;
  readonly radius: string;
  readonly waiting: string;
  readonly scrollbar: string;
  readonly focusRing: string;
}

/** A part of the window, in CSS pixels. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** What is decided once for the whole app. */
export interface AppOptions {
  readonly renderWorker?: boolean;
  readonly texts?: 'it';
  readonly commands?: HostCommands;
  readonly defaults?: HostDefaults;
  /** Whether the policy of the app allows the pictures made by code. */
  readonly blob?: boolean;
}

/** Red, green and blue, from 0 to 255. */
export type Colour = readonly number[];

/** Parts from 0 to 1. A letter is a dark pixel of the drawing. */
export interface InkUnderText {
  readonly dark: number;
  /** The letters inside the boxes of the text. */
  readonly inside: number;
  /** The same, with the boxes moved by half a line. */
  readonly insideWhenMoved: number;
  /** The page under the boxes. */
  readonly covered: number;
}

/** The current hit of the search. The numbers are pixels of the window of the viewer. */
export interface CurrentHit {
  readonly text: string;
  /** Its middle. */
  readonly x: number;
  readonly y: number;
  /** From the top of the document. */
  readonly down: number;
  readonly width: number;
  readonly height: number;
  readonly isInside: boolean;
}

/** Not in the window: hits of different pages can come to the same point of it. */
function isSamePlace(a: CurrentHit, b: CurrentHit): boolean {
  return Math.abs(a.x - b.x) < 1 && Math.abs(a.down - b.down) < 1;
}

/** The app of a framework, open in a browser. It knows the names of `viewer.css`, which all share. */
export class ViewerPage {
  /** Errors of the console and of the page. */
  readonly problems: string[] = [];

  constructor(readonly page: Page) {
    page.on('console', (message) => {
      if (message.type() === 'error') this.problems.push(message.text());
    });
    page.on('pageerror', (error) => this.problems.push(error.message));
  }

  async start({
    renderWorker = true,
    texts,
    commands = {},
    defaults = {},
    blob = true,
  }: AppOptions = {}) {
    const address = new URLSearchParams({
      renderWorker: String(renderWorker),
      texts: texts ?? '',
      commands: JSON.stringify(commands),
      defaults: JSON.stringify(defaults),
      blob: String(blob),
    });
    const response = await this.page.goto(`/?${address}`);
    await this.page.waitForFunction(() => 'host' in window);
    return response;
  }

  open(inputs: HostInputs): Promise<void> {
    return this.page.evaluate((given) => window.host.open(given), inputs);
  }

  /** Opens a document, and waits until it can be read. */
  async read(inputs: HostInputs): Promise<void> {
    await this.open(inputs);
    await expect.poll(async () => (await this.get()).status).toBe('ready');
  }

  set(inputs: HostInputs): Promise<void> {
    return this.page.evaluate((given) => window.host.set(given), inputs);
  }

  /** Turns the pages, and waits until the reader sees them so. */
  async turn(rotation: HostRotation): Promise<void> {
    await this.set({ rotation });
    await expect(this.page.locator(`.wj-pdf-turned-${rotation}`)).toBeAttached();
  }

  get(): Promise<HostState> {
    return this.page.evaluate(() => window.host.get());
  }

  goTo(page: number, position?: number, options?: { remember?: boolean }): Promise<void> {
    return this.page.evaluate(([to, part, more]) => window.host.goTo(to, part, more), [
      page,
      position,
      options,
    ] as const);
  }

  back(): Promise<boolean> {
    return this.page.evaluate(() => window.host.back());
  }

  goToNext(): Promise<boolean> {
    return this.page.evaluate(() => window.host.goToNext());
  }

  goToPrevious(): Promise<boolean> {
    return this.page.evaluate(() => window.host.goToPrevious());
  }

  present(): Promise<boolean> {
    return this.page.evaluate(() => window.host.present());
  }

  stopPresenting(): Promise<void> {
    return this.page.evaluate(() => window.host.stopPresenting());
  }

  selectAll(): Promise<void> {
    return this.page.evaluate(() => window.host.selectAll());
  }

  download(fileName?: string, notes?: boolean): Promise<boolean> {
    return this.page.evaluate(
      ([name, withNotes]) => window.host.download(name, { notes: withNotes }),
      [fileName, notes] as const,
    );
  }

  print(options?: HostPrintOptions): Promise<boolean | string> {
    return this.page.evaluate((given) => window.host.print(given), options);
  }

  getAttachment(id: string): Promise<string | null> {
    return this.page.evaluate((asked) => window.host.getAttachment(asked), id);
  }

  downloadAttachment(id: string, fileName?: string): Promise<boolean> {
    return this.page.evaluate(([asked, name]) => window.host.downloadAttachment(asked, name), [
      id,
      fileName,
    ] as const);
  }

  setFileLayer(id: string, isVisible: boolean): Promise<void> {
    return this.page.evaluate(([asked, value]) => window.host.setFileLayer(asked, value), [
      id,
      isVisible,
    ] as const);
  }

  resetFileLayers(): Promise<void> {
    return this.page.evaluate(() => window.host.resetFileLayers());
  }

  cancelPrint(): Promise<void> {
    return this.page.evaluate(() => window.host.cancelPrint());
  }

  search(asked: HostSearch): Promise<void> {
    return this.page.evaluate((given) => window.host.search(given), asked);
  }

  openSearch(): Promise<void> {
    return this.page.evaluate(() => window.host.openSearch());
  }

  addNote(note: HostNote): Promise<string | null> {
    return this.page.evaluate((given) => window.host.addNote(given), note);
  }

  goToNote(id: string): Promise<boolean> {
    return this.page.evaluate((given) => window.host.goToNote(given), id);
  }

  takeTool(tool: HostTool | null): Promise<void> {
    return this.page.evaluate((given) => window.host.takeTool(given), tool);
  }

  /** Shows the file with the notes in the place of the one that is open, which has them over it. */
  async openWithNotes(): Promise<void> {
    await this.page.evaluate(() => window.host.openWithNotes());
    await expect.poll(async () => (await this.told('loaded')).length).toBe(2);
    await expect(this.page.locator('.wj-pdf-notes [role="img"]')).toHaveCount(0);
  }

  placeAt(x: number, y: number): Promise<HostPlace | null> {
    return this.page.evaluate(([left, top]) => window.host.placeAt(left, top), [x, y] as const);
  }

  /** The box of the title of a page of text.pdf, from 1. */
  async titleBox(page: number): Promise<Box> {
    return (await this.text(page).locator('span').first().boundingBox())!;
  }

  /** Selects from the title of a page of text.pdf to that of another, without the pointer. */
  async selectTitles(first: number, last = first): Promise<void> {
    const title = (page: number) => this.text(page).locator('span').first();
    const end = await title(last).elementHandle();
    await title(first).evaluate((from, to) => {
      getSelection()!.setBaseAndExtent(from.firstChild!, 0, to!, to!.childNodes.length);
    }, end);
  }

  /** Highlights what is in a part of the window, on one page. */
  async highlight({ x, y, width, height }: Box, more: object = {}): Promise<void> {
    const corners = await Promise.all([
      this.placeAt(x, y),
      this.placeAt(x + width, y),
      this.placeAt(x, y + height),
      this.placeAt(x + width, y + height),
    ]);
    const quad = corners.flatMap((corner) => [corner!.x, corner!.y]);
    const { page } = corners[0]!;
    const id = await this.addNote({ kind: 'highlight', page, quads: [quad], text: '', ...more });
    expect(id).not.toBeNull();
  }

  /** What changes the selected note. */
  get noteBar(): Locator {
    return this.page.locator('.wj-pdf-note-bar');
  }

  /** The frame of the note that is selected, which has the focus of the keyboard. */
  get selectedNote(): Locator {
    return this.page.locator('.wj-pdf-note-frame');
  }

  /** The notes over the pages, by their name for screen readers. */
  note(name: string): Locator {
    return this.page.locator('.wj-pdf-notes').getByRole('img', { name, exact: true });
  }

  /** Looks for a text in the whole document. Returns how many hits there are. */
  async find(asked: HostSearch): Promise<number> {
    await this.search(asked);
    // 500 pages take five seconds in WebKit when the machine of CI is busy. The bench is what measures.
    const status = async () => (await this.get()).search.status;
    await expect.poll(status, { timeout: 20_000 }).toBe('done');
    return (await this.get()).search.hits;
  }

  /** The texts that are marked: the current hit, or the others. */
  marks(name: 'wj-pdf-hit' | 'wj-pdf-current-hit'): Promise<string[]> {
    return this.page.evaluate((which) => {
      const texts = ([...(CSS.highlights.get(which) ?? [])] as StaticRange[]).map((range) => {
        const live = document.createRange();
        live.setStart(range.startContainer, range.startOffset);
        live.setEnd(range.endContainer, range.endOffset);
        return live.toString();
      });
      return texts;
    }, name);
  }

  /** Goes to the next hit, and waits until the reader sees it. */
  async nextHit(move: 'next' | 'previous' = 'next'): Promise<CurrentHit> {
    const before = await this.currentHit();
    await this.search({ move });
    const isNew = async () => {
      const hit = await this.currentHit();
      return hit !== null && hit.isInside && !(before && isSamePlace(hit, before));
    };
    await expect.poll(isNew, { timeout: 10_000 }).toBe(true);
    return (await this.currentHit())!;
  }

  currentHit(): Promise<CurrentHit | null> {
    return this.page.evaluate(() => {
      const [range] = [...(CSS.highlights.get('wj-pdf-current-hit') ?? [])] as StaticRange[];
      const scroller = document.querySelector('.wj-pdf-scroller');
      if (!range?.startContainer.isConnected || !scroller) return null;
      const live = document.createRange();
      live.setStart(range.startContainer, range.startOffset);
      live.setEnd(range.endContainer, range.endOffset);
      const box = live.getBoundingClientRect();
      const edges = scroller.getBoundingClientRect();
      const [left, top] = [box.left - edges.left, box.top - edges.top];
      // WebKit cuts the scroll to a whole pixel.
      const isInside =
        left >= -1 &&
        top >= -1 &&
        left + box.width <= scroller.clientWidth + 1 &&
        top + box.height <= scroller.clientHeight + 1;
      const middle = { x: left + box.width / 2, y: top + box.height / 2 };
      const { width, height } = box;
      const down = scroller.scrollTop + middle.y;
      return { text: live.toString(), ...middle, down, width, height, isInside };
    });
  }

  /** The colours where the current hit is. */
  async coloursOfHit(): Promise<{ paper: Colour; darkest: Colour }> {
    const { x, y, width, height } = (await this.currentHit())!;
    const edges = (await this.page.locator('.wj-pdf-scroller').boundingBox())!;
    const [left, top] = [edges.x + x - width / 2, edges.y + y - height / 2];
    return this.coloursAt({ x: left, y: top, width, height });
  }

  submit(password: string): Promise<void> {
    return this.page.evaluate((given) => window.host.submit(given), password);
  }

  close(): Promise<void> {
    return this.page.evaluate(() => window.host.close());
  }

  /** Whether a page has waited for its drawing, however shortly, from now to when the answer is asked. */
  async watchWaiting(): Promise<() => Promise<boolean>> {
    const seen = await this.page.evaluateHandle(() => {
      const found = { waiting: false };
      new MutationObserver((records) => {
        found.waiting ||= records.some(
          ({ oldValue, target }) =>
            oldValue?.includes('wj-pdf-waiting') ||
            (target as Element).classList.contains('wj-pdf-waiting'),
        );
      }).observe(document, { subtree: true, attributeFilter: ['class'], attributeOldValue: true });
      return found;
    });
    return () => seen.evaluate(({ waiting }) => waiting);
  }

  /** The values of an output, in order. */
  async told(name: string): Promise<unknown[]> {
    return (await this.get()).outputs.filter((output) => output.name === name).map((o) => o.value);
  }

  /** How many pages are in the document of the browser, and how many of them the reader sees. */
  mounted(): Promise<{ all: number; visible: number }> {
    return this.page.evaluate(() => {
      const pages = [...document.querySelectorAll('.wj-pdf-page')];
      const edges = document.querySelector('.wj-pdf-scroller')?.getBoundingClientRect();
      const visible = pages.filter((page) => {
        const { top, bottom } = page.getBoundingClientRect();
        return edges && bottom > edges.top && top < edges.bottom;
      });
      return { all: pages.length, visible: visible.length };
    });
  }

  /** The text over a page of text.pdf, from 1, or nothing when it is not there. */
  textOf(page: number): Promise<string> {
    return this.page.evaluate((title) => {
      const texts = [...document.querySelectorAll('.wj-pdf-text')].map((text) =>
        [...text.children]
          .map((part) => (part.tagName === 'BR' ? '\n' : part.textContent))
          .join(''),
      );
      return texts.find((text) => text.startsWith(title)) ?? '';
    }, `Page ${page}\n`);
  }

  /** Waits for a page of text.pdf, from 1: its text, and its drawing at the zoom in use. */
  async drawnWithText(page: number): Promise<void> {
    await expect.poll(() => this.textOf(page), { timeout: 10_000 }).not.toBe('');
    const missing = () =>
      this.text(page).evaluate((text, maxPixels) => {
        const host = text.parentElement!;
        const width = host.clientWidth * devicePixelRatio;
        const height = host.clientHeight * devicePixelRatio;
        const fit = Math.min(1, Math.sqrt(maxPixels / (width * height)));
        return Math.abs((host.querySelector('canvas')?.width ?? 0) - width * fit);
      }, MAX_PIXELS);
    await expect.poll(missing, { timeout: 10_000 }).toBeLessThan(2);
  }

  /** Clicks on the first or on the last letter of the title of a page of text.pdf, from 1. */
  async clickTitle(page: number, edge: 'start' | 'end', isShift = false): Promise<void> {
    await this.drawnWithText(page);
    const title = (await this.text(page).locator('span').first().boundingBox())!;
    const x = edge === 'start' ? title.x + 1 : title.x + title.width - 1;
    if (isShift) await this.page.keyboard.down('Shift');
    await this.page.mouse.click(x, title.y + title.height / 2);
    if (isShift) await this.page.keyboard.up('Shift');
    await this.selectionTold();
  }

  /** The browser tells of a selection at the next frame. No reader scrolls before, but a test does. */
  selectionTold(): Promise<void> {
    return this.page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
  }

  /**
   * What `Ctrl+C` puts in the clipboard. It is read from the event, because only Chromium lets a test
   * read the clipboard. When nobody answers to the event, the browser writes the selection.
   */
  async copied(): Promise<string> {
    // Two steps: the key can arrive before the listener when the page is busy.
    const copy = await this.page.evaluateHandle(() => {
      const text = new Promise<string>((resolve) => {
        const heard = (event: ClipboardEvent) =>
          resolve(
            event.defaultPrevented
              ? (event.clipboardData?.getData('text/plain') ?? '')
              : String(getSelection()),
          );
        window.addEventListener('copy', heard, { once: true });
      });
      return { text };
    });
    await this.page.keyboard.press('ControlOrMeta+C');
    return copy.evaluate(({ text }) => text);
  }

  /**
   * What replaces the text of a copy when it is ready. Only Chromium lets a test read the clipboard: the
   * page keeps here what the viewer gives it. Called before the copy.
   */
  async laterCopies(): Promise<() => Promise<string[]>> {
    const copies = await this.page.evaluateHandle(() => {
      const texts: string[] = [];
      navigator.clipboard.write = async ([item]) => {
        const blob = await item.getType('text/plain');
        texts.push(await blob.text());
      };
      return texts;
    });
    return () => copies.jsonValue();
  }

  /**
   * Whether the text of a page of text.pdf, from 1, is where its letters are drawn. All is measured as
   * the reader sees it, after the turn of the page.
   */
  inkUnderText(page: number): Promise<InkUnderText> {
    return this.text(page).evaluate((text, halfLine) => {
      const host = text.parentElement!;
      const canvas = host.querySelector('canvas')!;
      const { a, b } = new DOMMatrix(getComputedStyle(host).transform);
      const turn = Math.round(Math.atan2(b, a) / (Math.PI / 2));
      const [width, height] =
        turn % 2 ? [canvas.height, canvas.width] : [canvas.width, canvas.height];
      const edges = host.getBoundingClientRect();
      // One for each side: a canvas has whole pixels, and is stretched on its page.
      const [across, down] = [width / edges.width, height / edges.height];
      const copy = new OffscreenCanvas(width, height).getContext('2d')!;
      copy.translate(width / 2, height / 2);
      copy.rotate((turn * Math.PI) / 2);
      copy.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
      const { data } = copy.getImageData(0, 0, width, height);
      const quarters = Number(text.getAttribute('data-main-rotation')) / 90 + turn;
      const isUpright = quarters % 2 === 0;
      const zoom = Number(getComputedStyle(text).getPropertyValue('--wj-pdf-zoom'));

      /** 1 for each pixel under a box, with the boxes moved across the lines. */
      const boxes = (moved: number) => {
        const [x, y] = isUpright ? [0, moved] : [moved, 0];
        const context = new OffscreenCanvas(width, height).getContext('2d')!;
        for (const span of text.querySelectorAll('span')) {
          const box = span.getBoundingClientRect();
          const left = Math.floor((box.left - edges.left + x) * across);
          const top = Math.floor((box.top - edges.top + y) * down);
          const right = Math.ceil((box.right - edges.left + x) * across);
          const bottom = Math.ceil((box.bottom - edges.top + y) * down);
          context.fillRect(left, top, right - left, bottom - top);
        }
        return context.getImageData(0, 0, width, height).data;
      };
      const here = boxes(0);
      const moved = boxes(halfLine * zoom);
      const counts = { dark: 0, inside: 0, moved: 0, covered: 0 };
      for (let i = 0; i < data.length; i += 4) {
        counts.covered += here[i + 3] ? 1 : 0;
        if (data[i] < 100 && data[i + 3] > 200) {
          counts.dark++;
          counts.inside += here[i + 3] ? 1 : 0;
          counts.moved += moved[i + 3] ? 1 : 0;
        }
      }
      return {
        dark: counts.dark,
        inside: counts.inside / counts.dark,
        insideWhenMoved: counts.moved / counts.dark,
        covered: counts.covered / (width * height),
      };
    }, HALF_LINE);
  }

  /** The look of the viewer and of its first page. */
  async look(): Promise<Look> {
    await expect(this.page.locator('.wj-pdf-page').first()).toBeAttached();
    return this.page.evaluate(() => {
      const scroller = document.querySelector<HTMLElement>('.wj-pdf-scroller')!;
      const page = document.querySelector('.wj-pdf-page')!;
      const { backgroundColor, scrollbarColor } = getComputedStyle(scroller);
      const { boxShadow, borderTopLeftRadius, outlineColor } = getComputedStyle(page);
      // As the engine does while there is no drawing, and as the browser does with the keyboard.
      const isWaiting = page.classList.contains('wj-pdf-waiting');
      page.classList.add('wj-pdf-waiting');
      const light = getComputedStyle(page, '::before').backgroundImage;
      page.classList.toggle('wj-pdf-waiting', isWaiting);
      scroller.focus();
      const ring = getComputedStyle(scroller.parentElement!, '::after');
      return {
        background: backgroundColor,
        border: outlineColor,
        shadow: boxShadow,
        radius: borderTopLeftRadius,
        waiting: /, (rgb\([^)]*\)) 50%/.exec(light)?.[1] ?? light,
        scrollbar: scrollbarColor,
        focusRing: ring.outlineColor,
      };
    });
  }

  /** A link of the document, by its whole name. */
  link(name: string): Locator {
    return this.page.locator('.wj-pdf-links').getByRole('link', { name, exact: true }).first();
  }

  /** The areas of a link, which take the pointer: one for each of its lines. */
  areasOf(name: string): Locator {
    return this.link(name).locator('span');
  }

  /** Selects the title of the first page of text.pdf. Returns what the reader sees there. */
  async selectTitle(): Promise<{ paper: Colour; darkest: Colour }> {
    const title = this.text(1).locator('span').first();
    const box = (await title.boundingBox())!;
    const before = await this.coloursAt(box);
    await title.evaluate((element) => getSelection()?.selectAllChildren(element));
    // WebKit paints the selection some frames later.
    const paper = async () => (await this.coloursAt(box)).paper;
    await expect.poll(paper).not.toEqual(before.paper);
    return this.coloursAt(box);
  }

  /** The most common colour in a part of the window, and the darkest one. */
  async coloursAt(clip: Box): Promise<{ paper: Colour; darkest: Colour }> {
    const png = (await this.page.screenshot({ clip })).toString('base64');
    return this.page.evaluate(async (base64) => {
      const bytes = Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, image.width, image.height);
      const counts = new Map<string, number>();
      let darkest = [255, 255, 255];
      const sum = (colour: readonly number[]) => colour.reduce((all, part) => all + part, 0);
      for (let i = 0; i < data.length; i += 4) {
        const colour = [...data.slice(i, i + 3)];
        counts.set(colour.join(' '), (counts.get(colour.join(' ')) ?? 0) + 1);
        darkest = sum(colour) < sum(darkest) ? colour : darkest;
      }
      const none: [string, number] = ['', 0];
      const [paper] = [...counts].reduce((most, next) => (next[1] > most[1] ? next : most), none);
      return { paper: paper.split(' ').map(Number), darkest };
    }, png);
  }

  top(): Promise<TopPage | null> {
    return this.page.evaluate((space) => {
      const edge = document.querySelector('.wj-pdf-scroller')?.getBoundingClientRect().top ?? 0;
      for (const page of document.querySelectorAll('.wj-pdf-page')) {
        const { top, bottom, width, height } = page.getBoundingClientRect();
        // WebKit cuts the scroll to a whole pixel: a page can begin up to 1 px below the edge.
        if (top - space > edge + 1.5 || bottom <= edge + 1.5) continue;
        const canvas = page.querySelector('canvas');
        const copy = new OffscreenCanvas(canvas?.width || 1, canvas?.height || 1);
        const context = copy.getContext('2d');
        if (canvas?.width) context?.drawImage(canvas, 0, 0);
        const { data } = context?.getImageData(0, 0, copy.width, copy.height) ?? { data: [] };
        // Dark and opaque: an empty canvas is transparent.
        const hasInk = data.some((red, i) => i % 4 === 0 && red < 100 && data[i + 3] > 200);
        return { width, height, position: (edge + space - top) / height, hasInk };
      }
      return null;
    }, SPACE);
  }

  /** The first piece of each page is its title. */
  private text(page: number): Locator {
    const title = this.page.getByText(`Page ${page}`, { exact: true });
    return this.page.locator('.wj-pdf-text').filter({ has: title });
  }
}
