import { InjectionToken, makeEnvironmentProviders, type EnvironmentProviders } from '@angular/core';

import type { LoaderConfig, WjPdfConfig } from '../core/config';

export const WJ_PDF_CONFIG = new InjectionToken<WjPdfConfig>('WJ_PDF_CONFIG');

/**
 * Says where the app serves the files of pdf.js, for every `<wj-pdf-viewer>`. Without it a viewer
 * throws when it is created.
 */
export function provideWjPdf(config: WjPdfConfig): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: WJ_PDF_CONFIG, useValue: config }]);
}

/** Where the mistakes of the developer are told: in the console, and nowhere in production (D7). */
export function warnWhen(isDevelopment: boolean): LoaderConfig['warn'] {
  return isDevelopment ? (message) => console.warn(message) : undefined;
}
