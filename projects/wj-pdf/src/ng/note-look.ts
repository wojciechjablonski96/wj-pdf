import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import type { NoteCommands, NoteRange } from '../core/note-commands';
import type { WjPdfTexts } from '../core/texts';

/** What a new note begins with: the colour, and what else its tool has. */
@Component({
  selector: 'wj-pdf-note-look',
  templateUrl: './note-look.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wj-pdf-toolbar-choices' },
})
export class NoteLook {
  readonly rules = input.required<NoteCommands>();
  readonly texts = input.required<WjPdfTexts>();
  /** Write a number, and a part of one, for the reader. */
  readonly format = input.required<(value: number) => string>();
  readonly percentText = input.required<(percent: number) => string>();

  protected readonly colors = computed(() => this.rules().colors(this.texts()));

  protected textOf(name: NoteRange['name']): string {
    const value = this.rules().amount(name);
    return name === 'opacity' ? this.percentText()(value * 100) : this.format()(value);
  }
}
