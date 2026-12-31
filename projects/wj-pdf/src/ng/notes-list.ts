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

import { FocusKeeper } from '../core/focus-keeper';
import { GridFocus } from '../core/grid-focus';
import { MAX_NAME, MAX_TEXT } from '../core/note-check';
import { commentOf, nameOfNote, wordsOf } from '../core/note-name';
import type { WjPdfNote } from '../core/note-types';
import { NotesPanel } from '../core/notes-panel';
import { scrollInto } from '../core/scroll-into';
import { Icon } from './icon';
import { injectLocale } from './locale';
import { injectTexts } from './texts';
import type { WjPdfViewer } from './viewer';

/** For the names of the elements, in a page with more than one panel. */
let panels = 0;

/** What is in the panel of the notes: the layers, and the notes in them. */
@Component({
  selector: 'wj-pdf-notes-list',
  imports: [Icon],
  templateUrl: './notes-list.html',
  styleUrl: '../core/notes-list.css',
  // The styles are shared with the panels of the other frameworks, and use class names only.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wj-pdf-notes-list', '(keydown)': 'rules.press($event)' },
})
export class NotesList {
  readonly viewer = input.required<WjPdfViewer>();
  readonly layers = input.required<boolean>();

  private readonly injector = inject(Injector);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly numbers = new Intl.NumberFormat(injectLocale());
  /** Of the name of a layer, or of a comment: there is only one at a time. */
  private readonly field = viewChild<ElementRef<HTMLInputElement | HTMLTextAreaElement>>('field');
  private readonly layerMenu = viewChild<ElementRef<HTMLElement>>('layerMenu');
  private readonly noteMenu = viewChild<ElementRef<HTMLElement>>('noteMenu');

  protected readonly maxName = MAX_NAME;
  protected readonly maxText = MAX_TEXT;
  protected readonly id = `wj-pdf-notes-${++panels}`;
  protected readonly texts = injectTexts();
  protected readonly rules = new NotesPanel(this.viewer);
  /** The layer whose name the reader is writing. */
  protected readonly renamed = signal<string | null>(null);
  /** The note whose comment the reader is writing. */
  protected readonly commented = signal<string | null>(null);
  private readonly layerAsked = signal<string | null>(null);
  private readonly noteAsked = signal<string | null>(null);
  /** What the menus are for. */
  protected readonly layerOfMenu = computed(() => this.rules.rowOf(this.layerAsked()));
  protected readonly noteOfMenu = computed(() => this.rules.noteOf(this.noteAsked()));
  protected readonly targets = computed(() =>
    this.layers() ? this.rules.targetsOf(this.noteOfMenu()) : [],
  );

  constructor() {
    const { injector } = this;
    const destroyRef = inject(DestroyRef);
    // Not on the server.
    afterNextRender(() => {
      const grids = new GridFocus(this.element);
      const keeper = new FocusKeeper(this.element);
      const rows = afterRenderEffect(
        () => {
          this.layers();
          this.rules.layers();
          this.rules.pages();
          this.renamed();
          this.commented();
          untracked(() => {
            this.closeLost();
            // The other one only gives the focus to the panel, when no row can have it.
            grids.check();
            keeper.check();
          });
        },
        { injector },
      );
      const field = afterRenderEffect(
        () => {
          const element = this.field()?.nativeElement;
          element?.focus();
          if (element instanceof HTMLInputElement) element.select();
        },
        { injector },
      );
      const selected = afterRenderEffect(
        () => {
          if (this.viewer().notes.selected() !== null) untracked(() => this.showSelected());
        },
        { injector },
      );
      destroyRef.onDestroy(() => {
        rows.destroy();
        field.destroy();
        selected.destroy();
        grids.destroy();
        keeper.destroy();
      });
    });
  }

  protected readonly format = (value: number) => this.numbers.format(value);

  protected wordsOf(note: WjPdfNote): string {
    return wordsOf(note) || this.kindOf(note.kind);
  }

  protected commentOf(note: WjPdfNote): string {
    return commentOf(note);
  }

  protected nameOf(note: WjPdfNote): string {
    return nameOfNote(note, (kind) => this.kindOf(kind));
  }

  protected addLayer(): void {
    const id = this.rules.isReady() ? this.rules.add(this.texts().noteLayer) : null;
    if (id !== null) this.renamed.set(id);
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

  protected readonly startName = (id: string) => this.renamed.set(id);
  protected readonly startComment = (id: string) => this.commented.set(id);
  protected readonly raise = (id: string) => this.rules.moveLayer(id, 'up');
  protected readonly lower = (id: string) => this.rules.moveLayer(id, 'down');
  protected readonly deleteLayer = (id: string) => this.rules.removeLayer(id);
  protected readonly deleteNote = (id: string) => this.rules.removeNote(id);

  protected moveTo(layer: string): void {
    this.withNote((id) => this.rules.moveNote(id, layer));
  }

  /** The keys of the field of a name. */
  protected pressName(event: KeyboardEvent): void {
    // `Enter` also ends a word in some languages.
    if (event.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      this.endName(true);
    } else if (event.key === 'Escape') {
      this.keepKey(event);
      this.endName(false);
    }
  }

  /** The keys of the field of a comment, which has lines. */
  protected pressComment(event: KeyboardEvent): void {
    if (event.key === 'Escape' && !event.isComposing) {
      this.keepKey(event);
      this.endComment();
    }
  }

  protected leaveName(): void {
    if (this.isLeft()) this.endName(true);
  }

  protected leaveComment(): void {
    if (this.isLeft()) this.endComment();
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

  /** A field leaves the DOM with the focus, and some browsers say so: only the first time counts. */
  private endName(isKept: boolean): void {
    const id = this.renamed();
    const name = this.field()?.nativeElement.value;
    this.renamed.set(null);
    if (id !== null && name !== undefined && isKept) this.rules.rename(id, name);
  }

  private endComment(): void {
    const id = this.commented();
    const words = this.field()?.nativeElement.value;
    this.commented.set(null);
    if (id !== null && words !== undefined) this.rules.comment(id, words);
  }

  /** `Escape` is for the field: it must not close a dialog of the app too. */
  private keepKey(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
  }

  /** Not when the reader only goes to another window. */
  private isLeft(): boolean {
    const { activeElement } = this.element.getRootNode() as Document | ShadowRoot;
    return activeElement !== this.field()?.nativeElement;
  }

  /** What the reader was on may be gone, or closed. */
  private closeLost(): void {
    if (this.rules.rowOf(this.renamed())?.layer.access !== 'open') this.renamed.set(null);
    if (!this.rules.isOpen(this.commented())) this.commented.set(null);
    if (this.layerOfMenu()?.layer.access !== 'open') this.layerMenu()?.nativeElement.hidePopover();
    if (!this.rules.isOpen(this.noteAsked())) this.noteMenu()?.nativeElement.hidePopover();
  }

  private kindOf(kind: WjPdfNote['kind']): string {
    return this.texts()[`${kind}Note`];
  }

  private showSelected(): void {
    const row = this.element.querySelector('[aria-selected="true"]');
    if (row) scrollInto(this.element, row.getBoundingClientRect());
  }

  private noteButtons(): readonly HTMLElement[] {
    return [...this.element.querySelectorAll<HTMLElement>('.wj-pdf-notes-note')];
  }
}
