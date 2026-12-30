import { computed, inject, Injector, runInInjectionContext, type Signal } from '@angular/core';

import { resolveTexts, type WjPdfTexts } from '../core/texts';
import { WJ_PDF_CONFIG } from './provide';

/** The app gives a value, or a function that can use `inject()` and signals. */
export function readIn<V extends object>(
  injector: Injector,
  value: V | (() => V) | undefined,
): V | undefined {
  return typeof value === 'function' ? runInInjectionContext(injector, value as () => V) : value;
}

/** What a component says to the reader: the texts of the app, or those of the library. */
export function injectTexts(): Signal<WjPdfTexts> {
  const injector = inject(Injector);
  // The viewer already says what to do when it is missing.
  const config = inject(WJ_PDF_CONFIG, { optional: true });
  return computed(() => resolveTexts(readIn(injector, config?.texts)));
}
