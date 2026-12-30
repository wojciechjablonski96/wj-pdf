import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  LOCALE_ID,
  runInInjectionContext,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';

import { shownCommands, type WjPdfCommands } from '../core/commands';
import { resolveTexts } from '../core/texts';
import { Toolbar, ZOOM_PERCENTS } from '../core/toolbar';
import { Icon } from './icon';
import { WJ_PDF_CONFIG } from './provide';
import type { WjPdfViewer } from './viewer';

/** For the names of the elements, in a page with more than one toolbar. */
let toolbars = 0;

/**
 * The commands of a viewer: page, zoom, rotation. It is optional: it uses only the public members of
 * the viewer, so an app can have a toolbar of its own instead.
 */
@Component({
  selector: 'wj-pdf-toolbar',
  imports: [Icon],
  templateUrl: './toolbar.html',
  styleUrl: '../core/toolbar.css',
  // The styles are shared with the toolbars of the other frameworks, and use class names only.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wj-pdf-toolbar',
    role: 'group',
    '[attr.aria-label]': 'texts().toolbar',
    '(keydown.escape)': 'keepEscape($event)',
  },
})
export class WjPdfToolbar {
  /** The viewer that it commands. */
  readonly viewer = input.required<WjPdfViewer>();
  /** Which commands it shows. What is missing is decided by `provideWjPdf()`. */
  readonly commands = input<WjPdfCommands | null>(null);

  private readonly injector = inject(Injector);
  // The viewer already says what to do when it is missing.
  private readonly config = inject(WJ_PDF_CONFIG, { optional: true });
  // Angular takes "en_US" too, and the browser does not.
  private readonly locale = inject(LOCALE_ID).replaceAll('_', '-');
  private readonly numbers = new Intl.NumberFormat(this.locale);
  private readonly percentages = new Intl.NumberFormat(this.locale, { style: 'percent' });

  private readonly menu = viewChild<ElementRef<HTMLElement>>('menu');
  private readonly menuButton = viewChild<ElementRef<HTMLElement>>('menuButton');

  /** The press of the pointer that is going on, or was the last, is what gives the focus to the field. */
  private isEntering = false;

  /** @internal */
  protected readonly rules = new Toolbar(this.viewer);
  /** @internal */
  protected readonly texts = computed(() => resolveTexts(this.read(this.config?.texts)));
  /** @internal */
  protected readonly shown = computed(() =>
    shownCommands(this.commands(), this.read(this.config?.commands)),
  );
  /** @internal */
  protected readonly pageCount = computed(() =>
    this.rules.isReady() ? this.texts().pageCount(this.numbers.format(this.rules.pageCount())) : '',
  );
  /** @internal */
  protected readonly percents = ZOOM_PERCENTS;
  /** @internal */
  protected readonly menuId = `wj-pdf-toolbar-menu-${++toolbars}`;
  /** @internal */
  protected readonly countId = `wj-pdf-toolbar-count-${toolbars}`;

  constructor() {
    // What was written for a document is not for the next one, nor for another viewer.
    effect(() => {
      this.viewer();
      this.rules.isReady();
      untracked(() => this.rules.cancelPage());
    });
  }

  /** @internal */
  protected percentText(percent: number): string {
    return this.percentages.format(percent / 100);
  }

  /** @internal */
  protected pressField(field: HTMLInputElement): void {
    this.isEntering = !field.matches(':focus');
  }

  /** @internal */
  protected releaseField(event: Event, field: HTMLInputElement): void {
    if (!this.isEntering) {
      return;
    }
    // Or WebKit, after this event and the click, puts the cursor where the click is.
    event.preventDefault();
    if (field.selectionStart === field.selectionEnd) {
      field.select();
    }
  }

  /** @internal */
  protected enterPage(field: HTMLInputElement): void {
    this.rules.enterPage();
    this.showPage(field);
  }

  /** @internal */
  protected cancelPage(event: Event, field: HTMLInputElement): void {
    if (this.rules.cancelPage()) {
      this.showPage(field);
      // Or it would also close the dialog that the toolbar may be in: that of the browser asks
      // whether the key was used, and those of Angular Material listen to it from outside.
      event.preventDefault();
      event.stopPropagation();
    }
  }

  /** @internal */
  protected keepEscape(event: Event): void {
    // The browser closes the menu by itself, and only the menu.
    if (this.menu()?.nativeElement.matches(':popover-open')) {
      event.stopPropagation();
    }
  }

  /** @internal */
  protected closeAfter(isDone: boolean): void {
    if (isDone) {
      this.menu()?.nativeElement.hidePopover();
      this.menuButton()?.nativeElement.focus();
    }
  }

  /** The template does not write again a text that it did not see change, as with two fast keys. */
  private showPage(field: HTMLInputElement): void {
    field.value = this.rules.pageText();
  }

  /** The app gives a value, or a function that can use `inject()` and signals. */
  private read<V extends object>(value: V | (() => V) | undefined): V | undefined {
    return typeof value === 'function'
      ? runInInjectionContext(this.injector, value as () => V)
      : value;
  }
}
