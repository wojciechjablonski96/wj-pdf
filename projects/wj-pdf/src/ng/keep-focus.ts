import {
  afterNextRender,
  afterRenderEffect,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  untracked,
} from '@angular/core';

import { FocusKeeper } from '../core/focus-keeper';

/**
 * Gives the focus to the component when the row that had it leaves the DOM. `rows` reads what the rows
 * are made of. To call in a constructor.
 */
export function keepFocus(rows: () => unknown): void {
  const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const injector = inject(Injector);
  const destroyRef = inject(DestroyRef);
  // Not on the server.
  afterNextRender(() => {
    const keeper = new FocusKeeper(element);
    destroyRef.onDestroy(() => keeper.destroy());
    afterRenderEffect(
      () => {
        rows();
        untracked(() => keeper.check());
      },
      { injector },
    );
  });
}
