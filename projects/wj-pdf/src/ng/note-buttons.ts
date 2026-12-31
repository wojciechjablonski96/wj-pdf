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
  viewChild,
} from '@angular/core';

import type { NoteCommands } from '../core/note-commands';
import type { WjPdfNoteTool } from '../core/note-types';
import type { WjPdfTexts } from '../core/texts';
import { Icon } from './icon';
import { NoteLook } from './note-look';

/** For the names of the elements, in a page with more than one toolbar. */
let menus = 0;

/** The part of the toolbar for the notes: a button for each tool, or one for all where it is narrow. */
@Component({
  selector: 'wj-pdf-note-buttons',
  imports: [Icon, NoteLook],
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

  private readonly injector = inject(Injector);
  private readonly look = viewChild<ElementRef<HTMLElement>>('look');
  private readonly menu = viewChild.required<ElementRef<HTMLElement>>('menu');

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

  protected async add(picker: HTMLInputElement, failure: HTMLElement): Promise<void> {
    const file = picker.files?.[0];
    // Or the browser would say nothing when the reader takes the same file again.
    picker.value = '';
    const isAdded = !file || (await this.rules().addPicture(file));
    // The app may have taken the toolbar away meanwhile.
    if (!isAdded && failure.isConnected) {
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
