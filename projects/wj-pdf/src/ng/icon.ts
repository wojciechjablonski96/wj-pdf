import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from '@angular/core';

import { ICONS, type IconName } from '../core/icons';

/** An icon of ours, in the colour of the text around it. The name is on the button. */
@Component({
  selector: 'wj-pdf-icon',
  templateUrl: './icon.html',
  styleUrl: '../core/icon.css',
  // The styles are shared with the icons of the other frameworks, and use class names only.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Icon {
  readonly name = input.required<IconName>();

  protected readonly path = computed(() => ICONS[this.name()]);
}
