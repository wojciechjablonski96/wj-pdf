import { ICONS, type IconName } from './icons';
import { BarPlace } from './note-bar-place';
import { MAX_TEXT } from './note-check';
import { colorsFor } from './note-colors';
import type { NoteBox } from './note-shapes';
import type { WjPdfNote } from './note-types';
import { isPlainTab, NOTE_BAR_CLASS } from './tab-order';
import type { NoteTexts } from './texts';

/** The keys that go through the buttons: to the next, or to the one before. */
const STEPS: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowLeft: -1 };

/** What the reader asks for. */
export interface BarActions {
  readonly paint: (color: string) => void;
  readonly size: (isLarger: boolean) => void;
  /** Whether it is kept. */
  readonly comment: (text: string) => boolean;
  readonly remove: () => void;
  /** Gives the focus back to the note. */
  readonly leave: () => void;
}

/** What may change while the note is selected. */
export interface BarState {
  readonly note: WjPdfNote;
  /** Its place as the reader sees it, as a part of the sides of the page. */
  readonly box: NoteBox;
  readonly canShrink: boolean;
  readonly canGrow: boolean;
}

const colorOf = (note: WjPdfNote) => (note.kind === 'picture' ? null : note.color);

/**
 * The bar of a selected note: its colour, its size, its comment, and the button that deletes it. A note
 * that the reader cannot change has only its comment, to read.
 */
export class NoteBar {
  private readonly element: HTMLElement;
  private readonly tools: HTMLElement;
  private readonly field: HTMLTextAreaElement;
  private readonly place: BarPlace;
  private readonly colors = new Map<HTMLElement, string>();
  private smaller: HTMLElement | null = null;
  private larger: HTMLElement | null = null;
  private opener: HTMLElement | null = null;
  /** The comment of the note, and how the field has it: with its own ends of the lines. */
  private comment = '';
  private written = '';

  constructor(
    sheet: HTMLElement,
    private readonly note: WjPdfNote,
    private readonly isOpen: boolean,
    private readonly texts: NoteTexts,
    private readonly actions: BarActions,
  ) {
    const { ownerDocument } = sheet;
    this.element = ownerDocument.createElement('div');
    this.element.className = NOTE_BAR_CLASS;
    this.tools = ownerDocument.createElement('div');
    this.field = ownerDocument.createElement('textarea');
    if (isOpen) {
      this.addTools();
    }
    this.addField(!!note.comment);
    this.place = new BarPlace(sheet, this.element);
  }

  /** Whether this is the bar for the note, as the reader may use it now. */
  isOf(note: WjPdfNote, isOpen: boolean): boolean {
    return this.note.id === note.id && this.isOpen === isOpen;
  }

  update({ note, box, canShrink, canGrow }: BarState): void {
    const color = colorOf(note);
    this.colors.forEach((own, button) =>
      button.setAttribute('aria-pressed', String(own === color)),
    );
    this.smaller?.setAttribute('aria-disabled', String(!canShrink));
    this.larger?.setAttribute('aria-disabled', String(!canGrow));
    this.receive(note.comment ?? '');
    this.place.follow(box);
  }

  hide(isHidden: boolean): void {
    this.place.hide(isHidden);
  }

  /** Gives the focus to the first thing to use. */
  focus(): void {
    (this.isOpen ? this.current() : this.field).focus({ preventScroll: true });
  }

  /** Keeps the comment that the reader is writing. */
  save(): void {
    const { value } = this.field;
    // Only blanks are no comment.
    if (this.isOpen && value !== this.written && this.actions.comment(value.trim() && value)) {
      this.written = value;
    }
  }

  remove(): void {
    this.save();
    this.place.remove();
  }

  /** What the reader is writing wins over a change of the app. */
  private receive(comment: string): void {
    if (comment === this.comment) {
      return;
    }
    this.comment = comment;
    if (this.field.value === this.written) {
      this.field.value = comment;
      this.written = this.field.value;
    }
  }

  private addTools(): void {
    const { texts, note, actions } = this;
    this.tools.className = 'wj-pdf-note-tools';
    this.tools.setAttribute('role', 'toolbar');
    this.tools.setAttribute('aria-label', texts.noteTools);
    const color = colorOf(note);
    for (const one of color === null ? [] : colorsFor(note.kind === 'highlight', color)) {
      const button = this.addButton(texts[one.name], () => actions.paint(one.color));
      button.classList.add('wj-pdf-note-color');
      button.style.setProperty('--color', one.color);
      this.colors.set(button, one.color);
    }
    if (note.kind !== 'highlight') {
      this.smaller = this.addButton(texts.smallerNote, () => actions.size(false), 'smaller');
      this.larger = this.addButton(texts.largerNote, () => actions.size(true), 'larger');
    }
    this.opener = this.addButton(texts.noteComment, () => this.toggle(), 'comment');
    this.addButton(texts.deleteNote, () => actions.remove(), 'delete');
    this.allow(this.tools.querySelector('button')!);
    this.tools.addEventListener('focusin', ({ target }) => this.allow(target as HTMLElement));
    this.tools.addEventListener('keydown', (event) => this.pressed(event));
    this.element.append(this.tools);
  }

  private addButton(name: string, act: () => void, icon?: IconName): HTMLButtonElement {
    const button = this.tools.ownerDocument.createElement('button');
    button.type = 'button';
    button.title = name;
    button.setAttribute('aria-label', name);
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-disabled') !== 'true') {
        act();
      }
    });
    if (icon) {
      button.append(this.newIcon(icon));
    }
    return this.tools.appendChild(button);
  }

  private newIcon(name: IconName): SVGElement {
    const make = (tag: 'svg' | 'path') =>
      this.tools.ownerDocument.createElementNS('http://www.w3.org/2000/svg', tag);
    const svg = make('svg');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('aria-hidden', 'true');
    const path = svg.appendChild(make('path'));
    path.setAttribute('d', ICONS[name]);
    return svg;
  }

  private addField(isShown: boolean): void {
    const { field } = this;
    field.rows = 3;
    field.maxLength = MAX_TEXT;
    field.readOnly = !this.isOpen;
    field.setAttribute('aria-label', this.texts.noteComment);
    field.addEventListener('change', () => this.save());
    field.addEventListener('keydown', (event) => {
      if (!this.isOpen && isPlainTab(event, true)) {
        event.preventDefault();
        this.actions.leave();
      }
      // One that only reads leaves the key to the note, which is no longer selected.
      if (event.key === 'Escape' && this.isOpen && !event.defaultPrevented && !event.isComposing) {
        event.preventDefault();
        this.toggle();
      }
    });
    this.element.append(field);
    this.show(isShown);
  }

  private show(isShown: boolean): void {
    this.field.hidden = !isShown;
    this.opener?.setAttribute('aria-expanded', String(isShown));
  }

  private toggle(): void {
    const isShown = this.field.hasAttribute('hidden');
    this.save();
    this.show(isShown);
    (isShown ? this.field : this.opener)?.focus({ preventScroll: true });
  }

  private buttons(): HTMLElement[] {
    return [...this.tools.querySelectorAll('button')];
  }

  /** The only button that `Tab` stops at. */
  private current(): HTMLElement {
    return this.buttons().find((button) => button.tabIndex === 0)!;
  }

  private allow(target: HTMLElement): void {
    this.buttons().forEach((button) => (button.tabIndex = button === target ? 0 : -1));
  }

  private pressed(event: KeyboardEvent): void {
    const { key, shiftKey, ctrlKey, altKey, metaKey, defaultPrevented } = event;
    if (ctrlKey || altKey || metaKey || defaultPrevented) {
      return;
    }
    if (isPlainTab(event, true)) {
      event.preventDefault();
      this.actions.leave();
      return;
    }
    if (shiftKey || !Object.hasOwn(STEPS, key)) {
      return;
    }
    event.preventDefault();
    const buttons = this.buttons();
    const isLeftward = getComputedStyle(this.tools).direction === 'rtl';
    const next = buttons.indexOf(this.current()) + (isLeftward ? -STEPS[key] : STEPS[key]);
    buttons.at(next % buttons.length)!.focus({ preventScroll: true });
  }
}
