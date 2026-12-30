import { computed, Service, signal } from '@angular/core';
import { WJ_PDF_IT } from '@wojciechjablonski/pdf-viewer-angular';

/** The language of the app. `provideWjPdf({ texts: () => inject(Language).texts() })` reads it. */
@Service()
export class Language {
  readonly isItalian = signal(false);
  /** A text that is missing is in English: with nothing, all are. */
  readonly texts = computed(() => (this.isItalian() ? WJ_PDF_IT : {}));
}
