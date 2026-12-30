import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  viewChild,
} from '@angular/core';

import { MAX_QUERY } from '../core/search-pattern';
import { SWITCHES, type SearchRules } from '../core/search-rules';
import type { WjPdfTexts } from '../core/texts';
import { Icon } from './icon';

/** The search of the toolbar: a button, and the bar that it opens over the pages. */
@Component({
  selector: 'wj-pdf-search-bar',
  imports: [Icon],
  templateUrl: './search-bar.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wj-pdf-search-bar',
    '(document:fullscreenchange)': 'raise()',
    '(keydown.escape)': 'escape($event)',
  },
})
export class SearchBar {
  readonly rules = input.required<SearchRules>();
  readonly texts = input.required<WjPdfTexts>();
  /** Writes a number for the reader. */
  readonly format = input.required<(value: number) => string>();

  private readonly opener = viewChild.required<ElementRef<HTMLElement>>('opener');
  private readonly bar = viewChild.required<ElementRef<HTMLElement>>('bar');
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  /** The keys are of the window where the reader composes a word, as in Japanese. */
  private isComposing = false;
  private composed: ReturnType<typeof setTimeout> | undefined;
  protected readonly maxLength = MAX_QUERY;
  protected readonly switches = SWITCHES;
  protected readonly result = computed(() => this.rules().result(this.texts(), this.format()));
  protected readonly spoken = computed(() => this.rules().spoken(this.texts(), this.format()));

  constructor() {
    // The app opens and closes it too.
    afterRenderEffect(() => this.show(this.rules().isOpen()));
  }

  /** Opens it, if it is not open, for the reader who is going to write. */
  open(): void {
    const field = this.field().nativeElement;
    this.rules().open();
    this.show(true);
    // The template writes it later.
    field.value = this.rules().text();
    field.focus();
    field.select();
  }

  /** It looks at the bar itself: the browser closes it when the app moves the toolbar. */
  protected toggle(): void {
    if (this.bar().nativeElement.matches(':popover-open')) {
      this.close();
    } else {
      this.open();
    }
  }

  protected close(): void {
    this.rules().close();
    this.show(false);
    this.opener().nativeElement.focus();
  }

  protected enter(event: Event, where: 'next' | 'previous'): void {
    if (!this.isComposing) {
      // Or it would send the form that the toolbar may be in.
      event.preventDefault();
      this.rules().go(where);
    }
  }

  protected escape(event: Event): void {
    if (this.rules().isOpen() && !this.isComposing) {
      // Or it would also close the dialog that the toolbar may be in.
      event.preventDefault();
      event.stopPropagation();
      this.close();
    }
  }

  protected startComposing(): void {
    clearTimeout(this.composed);
    this.isComposing = true;
  }

  protected endComposing(): void {
    // WebKit tells of the key that ends the word after this event.
    this.composed = setTimeout(() => (this.isComposing = false));
  }

  /** What enters the full screen goes over what was open: the bar has to open again. */
  protected raise(): void {
    const bar = this.bar().nativeElement;
    const { fullscreenElement } = bar.ownerDocument;
    // Not over a film of the page.
    const isInside = !fullscreenElement || fullscreenElement.contains(bar);
    if (isInside && bar.matches(':popover-open')) {
      const focused = bar.querySelector<HTMLElement>(':focus');
      bar.hidePopover();
      bar.showPopover();
      focused?.focus();
    }
  }

  private show(isOpen: boolean): void {
    const bar = this.bar().nativeElement;
    if (!bar.isConnected || bar.matches(':popover-open') === isOpen) {
      return;
    }
    const hadFocus = bar.matches(':focus-within');
    bar.togglePopover(isOpen);
    if (hadFocus) {
      this.opener().nativeElement.focus();
    }
  }
}
