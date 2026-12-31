import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  untracked,
  viewChildren,
  ViewEncapsulation,
} from '@angular/core';

import { FocusKeeper } from '../core/focus-keeper';
import type { WjPdfOutlineEntry } from '../core/outline';
import {
  chosenTab,
  hasNotesToSee,
  shownTabs,
  tabAfter,
  type WjPdfSidePanelTab,
} from '../core/side-panel';
import { WjPdfAttachments } from './attachments';
import { WjPdfFileLayers } from './file-layers';
import { Icon } from './icon';
import { WjPdfNotesPanel } from './notes-panel';
import { WjPdfOutline } from './outline';
import { injectTexts } from './texts';
import { WjPdfThumbnails } from './thumbnails';
import type { WjPdfViewer } from './viewer';

/** For the names of the elements, in a page with more than one panel. */
let panels = 0;

/**
 * The thumbnails, the outline, the notes, the attachments and the layers of the file of a viewer, in tabs.
 * It is optional, as they are: an app can have a panel of its own with them. It takes the height that the app gives.
 */
@Component({
  selector: 'wj-pdf-side-panel',
  imports: [
    Icon,
    WjPdfAttachments,
    WjPdfFileLayers,
    WjPdfNotesPanel,
    WjPdfOutline,
    WjPdfThumbnails,
  ],
  templateUrl: './side-panel.html',
  styleUrl: '../core/side-panel.css',
  // The styles are shared with the panels of the other frameworks, and use class names only.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wj-pdf-side-panel' },
})
export class WjPdfSidePanel {
  /** The viewer of the document. */
  readonly viewer = input.required<WjPdfViewer>();
  /** The tabs there are, in this order. With one, there is nothing to choose, and no button. */
  readonly tabs = input<readonly WjPdfSidePanelTab[]>(['thumbnails', 'outline']);
  /** The tab that is shown. When it is not among `tabs`, it is the first of them. */
  readonly tab = model<WjPdfSidePanelTab>('thumbnails');
  /** The entries of the outline whose children are shown, as in `<wj-pdf-outline>`. */
  readonly openEntries = model<ReadonlySet<WjPdfOutlineEntry> | null>(null);
  /** Whether the tab of the notes has their layers, as in `<wj-pdf-notes>`. */
  readonly noteLayers = input(true);

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly buttons = viewChildren<ElementRef<HTMLElement>>('button');
  private readonly contents = viewChildren<ElementRef<HTMLElement>>('content');
  private readonly id = `wj-pdf-side-panel-${++panels}`;

  /** @internal */
  protected readonly texts = injectTexts();
  /** @internal */
  protected readonly shown = computed(() => shownTabs(this.tabs()));
  /** @internal */
  protected readonly chosen = computed(() => chosenTab(this.shown(), this.tab()));

  constructor() {
    const injector = inject(Injector);
    const destroyRef = inject(DestroyRef);
    // Not on the server.
    afterNextRender(() => {
      const keeper = new FocusKeeper(this.element);
      destroyRef.onDestroy(() => keeper.destroy());
      afterRenderEffect(
        () => {
          this.shown();
          this.chosen();
          untracked(() => {
            // A tab that the app took away.
            keeper.check();
            this.keepFocus();
          });
        },
        { injector },
      );
    });
  }

  /** @internal */
  protected idOf(tab: WjPdfSidePanelTab): string {
    return `${this.id}-${tab}`;
  }

  /** Nothing in it can have the focus. @internal */
  protected isEmpty(tab: WjPdfSidePanelTab): boolean {
    const { attachments, fileLayers, notes, outline, pageCount } = this.viewer();
    switch (tab) {
      case 'outline':
        return outline.entries().length === 0;
      case 'notes':
        return !this.noteLayers() && !hasNotesToSee(notes);
      case 'attachments':
        return !attachments()?.length;
      case 'fileLayers':
        return !fileLayers()?.length;
      default:
        return pageCount() === 0;
    }
  }

  /** @internal */
  protected press(event: KeyboardEvent): void {
    const chosen = this.chosen();
    if (!chosen || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    const next = tabAfter(event.key, this.shown(), chosen);
    if (next) {
      // Or the page of the app would scroll.
      event.preventDefault();
      this.tab.set(next);
      this.focusTab(next);
    }
  }

  /** The app chose another tab, or took one away, while the reader was in it. */
  private keepFocus(): void {
    const chosen = this.chosen();
    const { activeElement } = this.element.getRootNode() as Document | ShadowRoot;
    const isHidden = this.contents().some(
      ({ nativeElement: content }) => content.hidden && content.contains(activeElement),
    );
    // The panel has it only when the tab that had it is gone.
    if (chosen && (isHidden || activeElement === this.element)) {
      this.focusTab(chosen);
    }
  }

  private focusTab(tab: WjPdfSidePanelTab): void {
    this.buttons()[this.shown().indexOf(tab)]?.nativeElement.focus();
  }
}
