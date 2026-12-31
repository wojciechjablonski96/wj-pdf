/**
 * The signals of the engine, and the only file of core/ that imports a framework (D3). The builds
 * for React and Vue replace it with signals of our own.
 */
export { computed, linkedSignal, signal, untracked } from '@angular/core';
export type { Signal, WritableSignal } from '@angular/core';

/**
 * Runs writes that belong together, so that nobody is told of a state between them. Angular tells
 * its readers after the running code has ended, so here there is nothing to add.
 */
export function batch<V>(run: () => V): V {
  return run();
}
