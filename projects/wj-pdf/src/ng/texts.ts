import { computed, inject, Injector, runInInjectionContext, type Signal } from '@angular/core';

import type { WjPdfDefaults } from '../core/config';
import { resolveTexts, resolveViewerTexts, type ViewerTexts, type WjPdfTexts } from '../core/texts';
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
  return injectWith(resolveTexts);
}

/** Those of the viewer alone: an app without the toolbar does not carry the others. */
export function injectViewerTexts(): Signal<ViewerTexts> {
  return injectWith(resolveViewerTexts);
}

/** What the app decided for all its viewers. */
export function injectDefaults(): Signal<WjPdfDefaults> {
  const injector = inject(Injector);
  const config = inject(WJ_PDF_CONFIG, { optional: true });
  return computed(() => readIn(injector, config?.defaults) ?? {});
}

function injectWith<T>(resolve: (texts?: Partial<WjPdfTexts>) => T): Signal<T> {
  const injector = inject(Injector);
  // The viewer already says what to do when it is missing.
  const config = inject(WJ_PDF_CONFIG, { optional: true });
  return computed(() => resolve(readIn(injector, config?.texts)));
}
