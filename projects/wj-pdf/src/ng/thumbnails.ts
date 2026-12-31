import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';

import { FocusKeeper } from '../core/focus-keeper';
import { scrollInto } from '../core/scroll-into';
import { ThumbnailList } from '../core/thumbnail-list';
import { injectLocale } from './locale';
import { injectTexts } from './texts';
import { ThumbnailHost } from './thumbnail-host';
import type { WjPdfViewer } from './viewer';
import { watchIn } from './watch';

/**
 * The pages of the document, small, in a list that goes to them. It is optional: it uses only the public
 * members of the viewer. It takes the height that the app gives, and draws only what is seen.
 */
@Component({
  selector: 'wj-pdf-thumbnails',
  imports: [ThumbnailHost],
  templateUrl: './thumbnails.html',
  styleUrl: '../core/thumbnails.css',
  // The styles are shared with the lists of the other frameworks, and use class names only.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wj-pdf-thumbnails',
    '(click)': 'choose($event)',
    '(focusin)': 'use($event)',
    '(keydown)': 'press($event)',
    '(pointerenter)': 'isPointed = true',
    '(pointerleave)': 'leave()',
    '(scroll)': 'readTop()',
  },
})
export class WjPdfThumbnails {
  /** The viewer of the document. */
  readonly viewer = input.required<WjPdfViewer>();

  private readonly injector = inject(Injector);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly rows = viewChild<ElementRef<HTMLElement>>('rows');
  private readonly numbers = new Intl.NumberFormat(injectLocale());

  /** @internal */
  protected readonly list = new ThumbnailList(this.viewer);
  /** @internal */
  protected readonly texts = injectTexts();
  /** @internal */
  protected readonly format = (page: number) => this.numbers.format(page);
  /** @internal */
  protected readonly nameOf = (page: number) => {
    const label = this.list.labelOf(page);
    const { namedPage, thumbnail } = this.texts();
    return label === null
      ? thumbnail(this.format(page))
      : namedPage(label, this.format(page), this.format(this.list.count()));
  };
  /** @internal */
  protected isPointed = false;
  /** The pages of the rows that are in the DOM: those of the list are there only after the next render. */
  private shown: readonly number[] = [];
  /** The row whose height is followed. */
  private measured: Element | null = null;
  /** The mark changed while the pointer was over the rows. */
  private isMarkLate = false;

  constructor() {
    const destroyRef = inject(DestroyRef);
    // Not on the server.
    afterNextRender(() => {
      const { injector } = this;
      const keeper = new FocusKeeper(this.element);
      const size = new ResizeObserver((entries) => this.measure(entries));
      size.observe(this.element);
      // In this order: where the list is, then its rows, then the mark.
      const effects = [
        afterRenderEffect(() => this.keepTop(), { injector }),
        afterRenderEffect(
          () => {
            this.shown = this.list.rows();
            this.list.stop();
            untracked(() => {
              this.followRow(size);
              this.keepFocus(keeper);
            });
          },
          { injector },
        ),
        afterRenderEffect(
          () => {
            this.viewer();
            if (this.list.isReady() && this.list.mark() !== null) {
              untracked(() => this.showMark());
            }
          },
          { injector },
        ),
      ];
      const stop = this.list.attach(watchIn(injector));
      destroyRef.onDestroy(() => {
        effects.forEach((each) => each.destroy());
        stop();
        size.disconnect();
        keeper.destroy();
      });
    });
  }

  /** @internal */
  protected readTop(): void {
    this.list.top.set(this.element.scrollTop);
  }

  /** The focus comes to a row. @internal */
  protected use({ target }: Event): void {
    const page = this.pageAt(target);
    if (page !== undefined) {
      this.list.focus(page);
    }
  }

  /** @internal */
  protected press(event: KeyboardEvent): void {
    if (this.list.press(event)) {
      // Or the page of the app would scroll.
      event.preventDefault();
      this.focusStop();
    }
  }

  /** @internal */
  protected choose(event: MouseEvent): void {
    const page = this.pageAt(event.target);
    if (page !== undefined && this.list.choose(page, event)) {
      this.focusStop();
    }
  }

  /** @internal */
  protected leave(): void {
    this.isPointed = false;
    if (this.isMarkLate) {
      this.showMark();
    }
  }

  private measure(entries: readonly ResizeObserverEntry[]): void {
    // The browser forgets it when the list is hidden, and does not say so.
    this.readTop();
    for (const { target, contentRect, borderBoxSize } of entries) {
      if (target === this.element) {
        this.list.window.set({ width: contentRect.width, height: contentRect.height });
      } else {
        this.list.measure(borderBoxSize[0].blockSize);
      }
    }
  }

  /** The rows have another height, and the one at the top is still there. */
  private keepTop(): void {
    this.list.rowHeight();
    const top = untracked(this.list.top);
    if (Math.abs(this.element.scrollTop - top) >= 1) {
      this.element.scrollTo({ top, behavior: 'instant' });
    }
  }

  /** All the rows have the same height, so any of them will do. */
  private followRow(size: ResizeObserver): void {
    if (this.measured?.isConnected) {
      return;
    }
    if (this.measured) {
      size.unobserve(this.measured);
    }
    this.measured = this.rows()?.nativeElement.firstElementChild ?? null;
    if (this.measured) {
      size.observe(this.measured);
    }
  }

  /** The focus goes with the `Tab` stop, whose row may have come only now. */
  private keepFocus(keeper: FocusKeeper): void {
    keeper.check();
    const { activeElement } = this.element.getRootNode() as Document | ShadowRoot;
    if (this.element.contains(activeElement) && activeElement !== this.stopRow()) {
      this.focusStop();
    }
  }

  private focusStop(): void {
    const row = this.stopRow();
    if (row) {
      this.bringIn(this.list.stop());
      row.focus();
    }
  }

  /** A row must not move under the pointer: it waits until it leaves. */
  private showMark(): void {
    this.isMarkLate = this.isPointed;
    if (!this.isPointed) {
      this.bringIn(this.list.mark());
    }
  }

  /** The row may not be in the DOM. */
  private bringIn(page: number | null): void {
    const rows = this.rows()?.nativeElement;
    if (rows && page !== null) {
      const top = rows.getBoundingClientRect().top + this.list.topOf(page);
      scrollInto(this.element, { top, bottom: top + this.list.rowHeight() });
    }
  }

  private pageAt(target: EventTarget | null): number | undefined {
    const row = (target as Element).closest('.wj-pdf-thumbnails-row');
    const all = Array.from<Element | null>(this.rows()?.nativeElement.children ?? []);
    return this.shown[all.indexOf(row)];
  }

  private stopRow(): HTMLElement | undefined {
    const index = this.shown.findIndex((page) => page === this.list.stop());
    return this.rows()?.nativeElement.children[index] as HTMLElement | undefined;
  }
}
