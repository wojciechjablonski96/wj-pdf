import { inject, LOCALE_ID } from '@angular/core';

/** The language of the app, as `Intl` wants it: Angular takes "en_US" too, and the browser does not. */
export function injectLocale(): string {
  return inject(LOCALE_ID).replaceAll('_', '-');
}
