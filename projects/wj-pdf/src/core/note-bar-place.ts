import type { NoteBox } from './note-shapes';

const AREA_CLASS = 'wj-pdf-note-bar-area';
/** On the area when the bar is above its note. */
const ABOVE_CLASS = 'wj-pdf-note-bar-above';

/** In `rem`, as the styles: between the note and its bar, where the frame and a handle are. */
const GAP = 0.875;

/**
 * Keeps the bar of a note near it: under it, or above when the page ends before, or over it when it is as
 * tall as the page. In an area as tall as the two together, where the styles keep the bar in the window.
 */
export class BarPlace {
  private readonly area: HTMLElement;
  private readonly spacer: HTMLElement;
  private readonly observer: ResizeObserver;
  private box: NoteBox = { left: 0, top: 0, right: 0, bottom: 0 };

  /** The bar goes after the sheet, which may be turned. */
  constructor(
    private readonly sheet: HTMLElement,
    private readonly bar: HTMLElement,
  ) {
    const make = () => sheet.ownerDocument.createElement('div');
    this.area = make();
    this.area.className = AREA_CLASS;
    // It gives way when the bar would go out of the page.
    this.spacer = make();
    this.area.append(this.spacer, bar);
    sheet.after(this.area);
    this.observer = new ResizeObserver(() => this.put());
    // The page at another zoom, or turned, which says nothing of the sheet; or a longer comment.
    this.observer.observe(sheet.parentElement!);
    this.observer.observe(bar);
    bar.addEventListener('pointerleave', () => this.put());
  }

  /** The place of the note as the reader sees it, as a part of the sides of the page. */
  follow(box: NoteBox): void {
    this.box = box;
    // A button must not go away from under the pointer that presses it again.
    if (!this.bar.matches(':hover')) {
      this.put();
    }
  }

  /** During a drag the bar would only be in the way. */
  hide(isHidden: boolean): void {
    this.area.hidden = isHidden;
  }

  remove(): void {
    this.observer.disconnect();
    this.area.remove();
  }

  private put(): void {
    const { height } = this.sheet.getBoundingClientRect();
    const { documentElement } = this.bar.ownerDocument;
    const rem = Number.parseFloat(getComputedStyle(documentElement).fontSize);
    const room = this.bar.offsetHeight + GAP * rem;
    const top = Math.max(0, this.box.top * height);
    const bottom = Math.min(height, this.box.bottom * height);
    const isUnder = bottom + room <= height;
    const isAbove = !isUnder && top >= room;
    const [from, to] = [isAbove ? top - room : top, isUnder ? bottom + room : bottom];
    this.area.classList.toggle(ABOVE_CLASS, isAbove);
    this.area.style.top = `${from}px`;
    this.area.style.height = `${to - from}px`;
    this.spacer.style.flex = `0 1 ${Math.max(0, this.box.left) * 100}%`;
  }
}
