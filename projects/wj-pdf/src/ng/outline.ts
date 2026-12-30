import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';

import { FocusKeeper } from '../core/focus-keeper';
import type { WjPdfOutlineEntry } from '../core/outline';
import { OutlineTree, type OutlineRow, type TreeAnswer } from '../core/outline-tree';
import { injectTexts } from './texts';
import type { WjPdfViewer } from './viewer';
import { watchIn } from './watch';

/** The rows of the levels after this one begin at the same place. */
const MAX_INDENT = 7;

/**
 * The outline of the document as a tree, which goes to its places. It is optional: it uses only the
 * public members of the viewer. It takes the height that the app gives, and reads nothing until it is
 * seen for the first time.
 */
@Component({
  selector: 'wj-pdf-outline',
  templateUrl: './outline.html',
  styleUrl: '../core/outline.css',
  // The styles are shared with the outlines of the other frameworks, and use class names only.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wj-pdf-outline',
    '(click)': 'choose($event)',
    '(focusin)': 'use($event)',
    '(keydown)': 'press($event)',
    '(pointerenter)': 'isPointed = true',
    '(pointerleave)': 'leave()',
  },
})
export class WjPdfOutline {
  /** The viewer of the document. */
  readonly viewer = input.required<WjPdfViewer>();
  /**
   * The entries whose children are shown. `null` is what the file asks for, and what it goes back to
   * with another document.
   */
  readonly openEntries = model<ReadonlySet<WjPdfOutlineEntry> | null>(null);

  private readonly injector = inject(Injector);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');
  private readonly outline = computed(() => this.viewer().outline);
  /** It has a size: the app may keep it with `hidden`. */
  private readonly isSeen = signal(false);

  /** @internal */
  protected readonly tree = new OutlineTree(this.outline, this.openEntries);
  /** @internal */
  protected readonly texts = injectTexts();
  /** @internal */
  protected isPointed = false;
  /** The rows that are in the DOM: those of the tree are there only after the next render. */
  private shown: readonly OutlineRow[] = [];
  /** The row that has to get the focus is not in the DOM yet. */
  private isFocusLate = false;
  /** The mark changed while the pointer was over the rows. */
  private isMarkLate = false;

  constructor() {
    const destroyRef = inject(DestroyRef);
    effect(() => {
      const outline = this.outline();
      if (this.isSeen()) {
        untracked(() => outline.load());
      }
    });
    // Not on the server.
    afterNextRender(() => {
      const keeper = new FocusKeeper(this.element);
      const size = new ResizeObserver(([{ contentRect }]) =>
        this.isSeen.set(contentRect.width > 0),
      );
      size.observe(this.element);
      const rows = afterRenderEffect(
        () => {
          this.shown = this.tree.rows();
          untracked(() => this.keepFocus(keeper));
        },
        { injector: this.injector },
      );
      // After the one above, which knows the rows. Not when the mark moves because a branch opens or
      // closes: the reader is looking at that branch.
      const mark = afterRenderEffect(
        () => {
          if (this.isSeen() && this.outline().current()) {
            untracked(() => this.showMark());
          }
        },
        { injector: this.injector },
      );
      const stop = this.tree.attach(watchIn(this.injector));
      destroyRef.onDestroy(() => {
        rows.destroy();
        mark.destroy();
        stop();
        size.disconnect();
        keeper.destroy();
      });
    });
  }

  /** @internal */
  protected indentOf({ level }: OutlineRow): number {
    return Math.min(level - 1, MAX_INDENT);
  }

  /** The focus comes to a row, or to the link in it. @internal */
  protected use({ target }: Event): void {
    const row = this.rowAt(target);
    if (row) {
      this.tree.use(row.entry);
    }
  }

  /** @internal */
  protected press(event: KeyboardEvent): void {
    const answer = this.tree.press(event);
    if (answer) {
      // Or the page of the app would scroll.
      event.preventDefault();
      this.focusStop();
      this.follow(answer);
    }
  }

  /** @internal */
  protected choose({ target }: Event): void {
    const row = this.rowAt(target);
    if (!row) {
      return;
    }
    this.tree.use(row.entry);
    this.focusStop();
    const pressed = target as Element;
    if (pressed.closest('.wj-pdf-outline-arrow')) {
      this.tree.toggle(row.entry);
    } else if (!pressed.closest('a')) {
      // The browser follows a link by itself.
      this.follow(this.tree.choose(row.entry));
    }
  }

  /** @internal */
  protected leave(): void {
    this.isPointed = false;
    if (this.isMarkLate) {
      this.showMark();
    }
  }

  private follow(answer: TreeAnswer): void {
    if (answer === 'link') {
      this.elementOf(this.tree.stop())?.querySelector('a')?.click();
    }
  }

  /** The rows may have left the DOM with the focus, and others may have come. */
  private keepFocus(keeper: FocusKeeper): void {
    keeper.check();
    const { activeElement } = this.element.getRootNode() as Document | ShadowRoot;
    const isLate = this.isFocusLate && this.element.contains(activeElement);
    this.isFocusLate = false;
    if (isLate || activeElement === this.element) {
      this.focusStop();
    }
  }

  private focusStop(): void {
    const row = this.elementOf(this.tree.stop());
    this.isFocusLate = !row;
    if (row) {
      this.bringIn(row);
      row.focus();
    }
  }

  /** A row must not move under the pointer: it waits until it leaves. */
  private showMark(): void {
    this.isMarkLate = this.isPointed;
    const row = this.elementOf(this.tree.mark());
    if (row && !this.isPointed) {
      this.bringIn(row);
    }
  }

  /** `scrollIntoView()` would scroll the page of the app too. */
  private bringIn(row: HTMLElement): void {
    const { element } = this;
    const top = element.getBoundingClientRect().top + element.clientTop;
    const box = row.getBoundingClientRect();
    const above = box.top - top;
    const below = box.bottom - top - element.clientHeight;
    if (above < 0) {
      element.scrollTop += above;
    } else if (below > 0) {
      element.scrollTop += Math.min(below, above);
    }
  }

  private rowAt(target: EventTarget | null): OutlineRow | undefined {
    const element = (target as Element).closest('.wj-pdf-outline-row');
    const all = Array.from<Element | null>(this.list()?.nativeElement.children ?? []);
    return this.shown[all.indexOf(element)];
  }

  private elementOf(row: OutlineRow | null): HTMLElement | undefined {
    const index = this.shown.findIndex(({ entry }) => entry === row?.entry);
    return this.list()?.nativeElement.children[index] as HTMLElement | undefined;
  }
}
