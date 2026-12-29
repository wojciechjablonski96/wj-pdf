import { computed, effect, untracked, type Injector } from '@angular/core';

import type { Watch } from '../core/watch';

/** The `watch` that the engine asks for, made of the effects of a component. */
export function watchIn(injector: Injector): Watch {
  return (read, act) => {
    // An effect runs again when a signal changes, and a computed tells whether the value did.
    const value = computed(read);
    const run = () => {
      const now = value();
      untracked(() => act(now));
    };
    // Angular refuses an effect that is created while another one runs.
    const running = untracked(() => effect(run, { injector }));
    return () => running.destroy();
  };
}
