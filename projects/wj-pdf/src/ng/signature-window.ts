import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  model,
  output,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';

import { newId } from '../core/new-id';
import { INKS, SignatureMaker, WAYS } from '../core/signature-maker';
import { INK } from '../core/signature-pad';
import { HANDWRITING } from '../core/signature-picture';
import {
  labelled,
  listOf,
  type PlacedSignature,
  placedAs,
  signaturesIn,
  type WjPdfSignature,
} from '../core/signatures';
import type { WjPdfTexts } from '../core/texts';
import { Icon } from './icon';

/** For the names of the elements, in a page with more than one toolbar. */
let windows = 0;

/** Where the reader makes a signature, or takes one that they have kept. It opens as soon as it is there. */
@Component({
  selector: 'wj-pdf-signature-window',
  imports: [Icon],
  templateUrl: './signature-window.html',
  styleUrl: '../core/signature.css',
  // The styles are shared with the windows of the other frameworks, and use class names only.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignatureWindow {
  readonly texts = input.required<WjPdfTexts>();
  readonly signatures = model.required<readonly WjPdfSignature[]>();
  /** The one to put on the page. The window is closed by then, and the focus is where it was. */
  readonly placed = output<PlacedSignature>();
  readonly closed = output();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly rules = new SignatureMaker();
  protected readonly kept = computed(() => labelled(signaturesIn(this.signatures())));
  protected readonly isKeeping = signal(false);
  protected readonly id = `wj-pdf-signature-${++windows}`;
  protected readonly ways = WAYS;
  protected readonly inks = INKS;
  protected readonly ink = INK;
  protected readonly handwriting = HANDWRITING;

  constructor() {
    afterNextRender({ write: () => this.dialog().nativeElement.showModal() });
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected place(signature: Pick<WjPdfSignature, 'name' | 'data'>): void {
    // First, or the note on the page could not have the focus.
    this.close();
    this.placed.emit(placedAs(signature));
  }

  protected submit(event: Event): void {
    event.preventDefault();
    // The toolbar may be in a form of the app.
    event.stopPropagation();
    this.add();
  }

  private add(): void {
    const made = this.rules.make(this.texts().signature);
    if (made && this.isKeeping()) {
      this.signatures.set([...listOf(this.signatures()), { id: newId(), ...made }]);
    }
    if (made) {
      this.place(made);
    }
  }

  /** The button goes away with it: the focus must not be lost. */
  protected forget({ id }: WjPdfSignature): void {
    this.signatures.update((given) => listOf(given).filter((one) => one?.id !== id));
    this.dialog().nativeElement.querySelector<HTMLElement>('input:checked')?.focus();
  }

  protected load(picker: HTMLInputElement): void {
    const file = picker.files?.[0];
    // Or the browser would say nothing when the reader takes the same file again.
    picker.value = '';
    if (file) {
      void this.rules.load(file);
    }
  }
}
