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
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';

import { DraftField, type Field } from '../core/draft-field';
import { FocusKeeper } from '../core/focus-keeper';
import { GridFocus } from '../core/grid-focus';
import { MAX_NAME, MAX_TEXT } from '../core/note-check';
import { commentOf, nameOfNote, wordsOf } from '../core/note-name';
import type { WjPdfNote } from '../core/note-types';
import { NotesPanel, type Writing } from '../core/notes-panel';
import { scrollInto } from '../core/scroll-into';
import { Icon } from './icon';
import { injectLocale } from './locale';
import { injectTexts } from './texts';
import type { WjPdfViewer } from './viewer';

/** For the names of the elements, in a page with more than one panel. */
let panels = 0;

interface NoteLabel {
  readonly name: string;
  readonly words: string;
  readonly comment: string;
}

/** What is in the panel of the notes: the layers, and the notes in them. */
@Component({
  selector: 'wj-pdf-notes-list',
  imports: [Icon],
  templateUrl: './notes-list.html',
  styleUrl: '../core/notes-list.css',
  // The styles are shared with the panels of the other frameworks, and use class names only.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wj-pdf-notes-list', '(keydown)': 'press($event)' },
})
export class NotesList {
  readonly viewer = input.required<WjPdfViewer>();
  readonly layers = input.required<boolean>();

  private readonly injector = inject(Injector);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly numbers = new Intl.NumberFormat(injectLocale());
  /** Of the name of a layer, or of a comment: there is only one at a time. */
  private readonly field = viewChild<ElementRef<Field>>('field');
  private readonly layerMenu = viewChild<ElementRef<HTMLElement>>('layerMenu');
  private readonly noteMenu = viewChild<ElementRef<HTMLElement>>('noteMenu');

  protected readonly maxName = MAX_NAME;
  protected readonly maxText = MAX_TEXT;
  protected readonly id = `wj-pdf-notes-${++panels}`;
  protected readonly texts = injectTexts();
  protected readonly rules = new NotesPanel(this.viewer);
  private readonly layerAsked = signal<string | null>(null);
  private readonly noteAsked = signal<string | null>(null);
  /** What the menus are for. */
  protected readonly layerOfMenu = computed(() => this.rules.rowOf(this.layerAsked()));
  protected readonly noteOfMenu = computed(() => this.rules.noteOf(this.noteAsked()));
  protected readonly targets = computed(() =>
    this.layers() ? this.rules.targetsOf(this.noteOfMenu()) : [],
  );

  private isSeen = false;
  /** What the rows say of each note, until it changes. */
  private readonly labels = computed(() => {
    this.texts();
    return new WeakMap<WjPdfNote, NoteLabel>();
  });

  constructor() {
    const { injector } = this;
    const destroyRef = inject(DestroyRef);
    // Not on the server.
    afterNextRender(() => {
      const { element, rules } = this;
      const grids = new GridFocus(element);
      const keeper = new FocusKeeper(element);
      const draft = new DraftField<Writing>(element, (writing, text) =>
        rules.endWriting(writing, text),
      );
      const size = new ResizeObserver((entries) => this.measure(entries));
      size.observe(element);
      // In this order: what is open for a row that is gone, then the rows, then the field in one of them.
      const effects = [
        afterRenderEffect(
          () => {
            this.layers();
            rules.layers();
            rules.pages();
            const isGone = rules.writing() !== null && rules.written() === null;
            untracked(() => {
              if (isGone) this.endLost(draft);
              const isLost = this.closeLost();
              // The other one only gives the focus to the panel, when no row can have it.
              grids.check();
              if (isLost && !grids.take()) keeper.take();
              keeper.check();
            });
          },
          { injector },
        ),
        afterRenderEffect(
          () => {
            const field = this.field()?.nativeElement;
            const [writing, written] = [rules.writing(), rules.written()];
            if (field && writing && written !== null) {
              untracked(() => draft.show(field, writing, written));
            }
          },
          { injector },
        ),
        afterRenderEffect(
          () => {
            if (this.viewer().notes.selected() !== null) untracked(() => this.showSelected());
          },
          { injector },
        ),
      ];
      destroyRef.onDestroy(() => {
        effects.forEach((each) => each.destroy());
        size.disconnect();
        draft.destroy();
        grids.destroy();
        keeper.destroy();
      });
    });
  }

  protected readonly format = (value: number) => this.numbers.format(value);

  protected labelOf(note: WjPdfNote): NoteLabel {
    const labels = this.labels();
    let label = labels.get(note);
    if (!label) {
      label = {
        name: nameOfNote(note, (kind) => this.kindOf(kind)),
        words: wordsOf(note) || this.kindOf(note.kind),
        comment: commentOf(note),
      };
      labels.set(note, label);
    }
    return label;
  }

  protected press(event: KeyboardEvent): void {
    const isMenuOpen = !!this.element.querySelector('.wj-pdf-notes-menu:popover-open');
    if (event.key === 'Escape' && isMenuOpen) {
      // The browser closes the menu by itself, and only the menu.
      event.stopPropagation();
    } else {
      this.rules.press(event);
    }
  }

  protected addLayer(): void {
    const id = this.rules.isReady() ? this.rules.add(this.texts().noteLayer) : null;
    if (id !== null) this.startName(id);
  }

  protected askLayer(id: string): void {
    this.layerAsked.set(id);
  }

  protected askNote(id: string): void {
    this.noteAsked.set(id);
  }

  /** The first entry has the focus: the menu is only there when it opens. */
  protected enterMenu(event: ToggleEvent): void {
    if (event.newState === 'open') {
      (event.target as Element).querySelector<HTMLElement>('button')?.focus();
    }
  }

  /** An entry of the menu of a layer. The focus goes back to its button first. */
  protected withLayer(run: (id: string) => void): void {
    const id = this.layerOfMenu()?.layer.id;
    this.layerMenu()?.nativeElement.hidePopover();
    if (id !== undefined) run(id);
  }

  /** As `withLayer`. */
  protected withNote(run: (id: string) => void): void {
    const id = this.noteOfMenu()?.id;
    this.noteMenu()?.nativeElement.hidePopover();
    if (id !== undefined) run(id);
  }

  protected readonly startName = (id: string) => this.rules.write('name', id);
  protected readonly startComment = (id: string) => this.rules.write('comment', id);
  protected readonly raise = (id: string) => this.rules.moveLayer(id, 'up');
  protected readonly lower = (id: string) => this.rules.moveLayer(id, 'down');
  protected readonly deleteLayer = (id: string) => this.rules.removeLayer(id);
  protected readonly deleteNote = (id: string) => this.rules.removeNote(id);

  protected moveTo(layer: string): void {
    this.withNote((id) => this.rules.moveNote(id, layer));
  }

  protected showMore(): void {
    const shown = this.noteButtons().length;
    this.rules.showMore();
    // To the first of the new ones: the button may be gone.
    afterNextRender(
      { write: () => this.noteButtons()[shown]?.focus() },
      { injector: this.injector },
    );
  }

  /** The layer or the note that the reader writes in is gone, closed or hidden. */
  private endLost(draft: DraftField<Writing>): void {
    draft.end(true);
    const writing = this.rules.writing();
    // The field may never have been there.
    if (writing) this.rules.endWriting(writing, null);
  }

  /** Closes the menu of what is gone, or closed. Whether the focus was in it, and has nowhere to go back. */
  private closeLost(): boolean {
    const isLayerOpen = this.layerOfMenu()?.layer.access === 'open';
    const lost = [
      isLayerOpen ? null : this.layerMenu(),
      this.rules.isOpen(this.noteAsked()) ? null : this.noteMenu(),
    ].map((menu) => menu?.nativeElement);
    const root = this.element.getRootNode() as Document | ShadowRoot;
    const last = root.activeElement;
    const hadFocus = lost.some((menu) => menu?.contains(last));
    lost.forEach((menu) => menu?.hidePopover());
    const { activeElement } = root;
    return hadFocus && (activeElement === last || !this.element.contains(activeElement));
  }

  private kindOf(kind: WjPdfNote['kind']): string {
    return this.texts()[`${kind}Note`];
  }

  private showSelected(): void {
    const row = this.element.querySelector('[aria-selected="true"]');
    if (row) scrollInto(this.element, row.getBoundingClientRect());
  }

  /** Nothing scrolls while another tab hides the panel. */
  private measure([{ contentRect }]: readonly ResizeObserverEntry[]): void {
    const isSeen = contentRect.height > 0;
    if (isSeen && !this.isSeen) this.showSelected();
    this.isSeen = isSeen;
  }

  private noteButtons(): readonly HTMLElement[] {
    return [...this.element.querySelectorAll<HTMLElement>('.wj-pdf-notes-note')];
  }
}
