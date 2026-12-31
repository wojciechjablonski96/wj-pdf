import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  model,
  signal,
  viewChild,
} from '@angular/core';

import type { NoteCommands } from '../core/note-commands';
import type { WjPdfNoteTool } from '../core/note-types';
import type { PlacedSignature, WjPdfSignature } from '../core/signatures';
import type { WjPdfTexts } from '../core/texts';
import { Icon } from './icon';
import { NoteLook } from './note-look';
import { SignatureWindow } from './signature-window';

/** For the names of the elements, in a page with more than one toolbar. */
let menus = 0;

/** The part of the toolbar for the notes: a button for each tool, or one for all where it is narrow. */
@Component({
  selector: 'wj-pdf-note-buttons',
  imports: [Icon, NoteLook, SignatureWindow],
  templateUrl: './note-buttons.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wj-pdf-note-buttons' },
})
export class NoteButtons {
  readonly rules = input.required<NoteCommands>();
  readonly texts = input.required<WjPdfTexts>();
  /** Write a number, and a part of one, for the reader. */
  readonly format = input.required<(value: number) => string>();
  readonly percentText = input.required<(percent: number) => string>();
  /** Those that the reader has kept. */
  readonly signatures = model.required<readonly WjPdfSignature[]>();

  private readonly injector = inject(Injector);
  private readonly look = viewChild<ElementRef<HTMLElement>>('look');
  private readonly menu = viewChild.required<ElementRef<HTMLElement>>('menu');
  private readonly failure = viewChild.required<ElementRef<HTMLElement>>('failure');

  protected readonly menuId = `wj-pdf-toolbar-notes-${++menus}`;
  protected readonly icon = computed(() => {
    const tool = this.rules().inUse();
    return tool ? this.rules().icon(tool) : 'notes';
  });
  /** Of the button for all: it tells the tool in use to who does not see it. */
  protected readonly name = computed(() => {
    const tool = this.rules().inUse();
    const { notes } = this.texts();
    return tool ? `${notes}, ${this.texts()[this.rules().text(tool)]}` : notes;
  });
  /** That of another tool is another one, and closed. */
  protected readonly isLookOpen = linkedSignal({
    source: () => this.rules().inUse(),
    computation: () => false,
  });
  protected readonly isSigning = signal(false);
  /** What could not be added, the last time. */
  protected readonly failed = signal<'picture' | 'signature'>('picture');
  /** Two that are the same must still be two texts, or the second is not said. */
  protected readonly spoken = computed(() => {
    const said = this.rules().said();
    return said ? this.texts()[said.text] + (said.count % 2 ? '' : '\u00a0') : '';
  });

  /** The window of the system for the files. The menu would stay over the new picture. */
  protected pick(picker: HTMLInputElement): void {
    if (this.rules().isReady()) {
      this.menu().nativeElement.hidePopover();
      picker.click();
    }
  }

  /** As above, the menu would stay over it. */
  protected sign(): void {
    if (this.rules().isReady()) {
      this.menu().nativeElement.hidePopover();
      this.isSigning.set(true);
    }
  }

  protected async addSignature(signature: PlacedSignature): Promise<void> {
    if (!(await this.rules().addSignature(signature))) {
      this.tell('signature');
    }
  }

  protected async add(picker: HTMLInputElement): Promise<void> {
    const file = picker.files?.[0];
    // Or the browser would say nothing when the reader takes the same file again.
    picker.value = '';
    if (file && !(await this.rules().addPicture(file))) {
      this.tell('picture');
    }
  }

  private tell(what: 'picture' | 'signature'): void {
    this.failed.set(what);
    const failure = this.failure().nativeElement;
    // The app may have taken the toolbar away meanwhile.
    if (failure.isConnected) {
      failure.showPopover();
    }
  }

  /** With the keyboard, also for the tool that is already in use. */
  protected openLook(event: Event, tool: WjPdfNoteTool): void {
    const look = this.rules().inUse() === tool ? this.look()?.nativeElement : null;
    if (look) {
      event.preventDefault();
      look.showPopover();
      look.querySelector<HTMLElement>('button, input')?.focus();
    }
  }

  protected take(event: MouseEvent, tool: WjPdfNoteTool): void {
    if (!this.rules().toggle(tool)) {
      return;
    }
    const menu = this.menu().nativeElement;
    // With the keyboard, the text tool has just given the reader a field on the page.
    if (event.detail === 0 && tool === 'text') {
      menu.hidePopover();
    } else if (!menu.matches(':popover-open')) {
      const show = () => this.look()?.nativeElement.showPopover();
      afterNextRender({ write: show }, { injector: this.injector });
    }
  }
}
