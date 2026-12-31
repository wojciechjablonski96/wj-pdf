import { MAX_AREAS, type Area, type PageLinks, type WrittenLink } from './links';
import { addressesIn, type TextPart } from './text-addresses';
import type { ShownText } from './text-layer';

/**
 * Makes links of the addresses written in the text of a page (`textLinks`), as soon as its text and the
 * links of the file are there. The links of the file may leave and come back, and take ours with them.
 */
export class TextLinks {
  private text: ShownText | null = null;
  private links: PageLinks | null = null;
  private isWanted = false;
  private areShown = false;
  private stopWaiting: () => void = () => undefined;

  constructor(
    private readonly sheet: HTMLElement,
    private readonly focusLost: () => void,
  ) {}

  /** The text is in the page, and stays as long as the page. */
  setText(text: ShownText): void {
    this.text = text;
    this.check();
  }

  /** The links of the file are in the page, also when it has none. `null` when they have left. */
  setLinks(links: PageLinks | null): void {
    this.links = links;
    this.areShown = false;
    this.check();
  }

  setWanted(isWanted: boolean): void {
    this.isWanted = isWanted;
    this.check();
  }

  private check(): void {
    const { links, text } = this;
    this.stopWaiting();
    if (!links || !text || this.isWanted === this.areShown) {
      return;
    }
    if (this.isWanted && !this.sheet.getBoundingClientRect().width) {
      // The viewer is hidden: nothing has a place.
      this.stopWaiting = whenSized(this.sheet, () => this.check());
      return;
    }
    this.areShown = this.isWanted;
    if (this.isWanted) {
      links.addWritten(writtenLinks(text, this.sheet));
    } else if (links.removeWritten()) {
      this.focusLost();
    }
  }
}

/** Calls when the element has a size. It can be stopped before. */
function whenSized(element: HTMLElement, sized: () => void): () => void {
  const observer = new ResizeObserver(([{ contentRect }]) => {
    if (contentRect.width) {
      sized();
    }
  });
  observer.observe(element);
  return () => observer.disconnect();
}

/**
 * The addresses in the text of a page, with their places on its sheet. All of them are read together,
 * and one more than a page may have, which says that there are others.
 */
export function writtenLinks({ items, pieces }: ShownText, sheet: HTMLElement): WrittenLink[] {
  const addresses = addressesIn(items);
  if (!addresses.length) {
    return [];
  }
  const { a, b } = new DOMMatrix(getComputedStyle(sheet).transform);
  const quarters = Math.round(Math.atan2(b, a) / (Math.PI / 2));
  const around = sheet.getBoundingClientRect();
  const links: WrittenLink[] = [];
  for (const { written, href, parts } of addresses) {
    if (links.length > MAX_AREAS) {
      break;
    }
    const areas = parts.map((part) => areaOf(part, pieces, around, quarters));
    // The reader would not see the whole address.
    if (areas.every((area) => area !== null)) {
      links.push({ written, href, area: areas.reduce((all, area) => union(all, area), areas[0]) });
    }
  }
  return links;
}

/** The place of some letters on the sheet as it is before it is turned, or `null` when they have none. */
function areaOf(
  { piece, from, to }: TextPart,
  pieces: readonly HTMLElement[],
  around: DOMRect,
  quarters: number,
): Area | null {
  const letters = pieces[piece]?.firstChild;
  // pdf.js puts the letters there as they are. If not, another part of the text would be the link.
  if (!(letters instanceof Text) || letters.length < to) {
    return null;
  }
  const range = document.createRange();
  range.setStart(letters, from);
  range.setEnd(letters, to);
  const { left, top, right, bottom } = range.getBoundingClientRect();
  const [x1, x2] = [left, right].map((x) => partOf(x - around.left, around.width));
  const [y1, y2] = [top, bottom].map((y) => partOf(y - around.top, around.height));
  const area = turnedBack({ left: x1, top: y1, right: x2, bottom: y2 }, quarters);
  return area.right > area.left && area.bottom > area.top ? area : null;
}

/** What is out of the page is cut. Not a number when the page has no size. */
function partOf(distance: number, whole: number): number {
  return Math.min(1, Math.max(0, distance / whole));
}

/** The sheet was turned clockwise by so many quarters, or the other way when they are less than 0. */
function turnedBack(area: Area, quarters: number): Area {
  const { left, top, right, bottom } = area;
  switch (quarters & 3) {
    case 1:
      return { left: top, top: 1 - right, right: bottom, bottom: 1 - left };
    case 2:
      return { left: 1 - right, top: 1 - bottom, right: 1 - left, bottom: 1 - top };
    case 3:
      return { left: 1 - bottom, top: left, right: 1 - top, bottom: right };
    default:
      return area;
  }
}

/** The parts of an address are always on one line. */
function union(one: Area, other: Area): Area {
  return {
    left: Math.min(one.left, other.left),
    top: Math.min(one.top, other.top),
    right: Math.max(one.right, other.right),
    bottom: Math.max(one.bottom, other.bottom),
  };
}
