export interface Deferred<V> {
  readonly promise: Promise<V>;
  readonly resolve: (value: V) => void;
  readonly reject: (cause: unknown) => void;
}

/** A promise that the test settles. `Promise.withResolvers` is newer than what we compile for. */
export function deferred<V>(): Deferred<V> {
  let settle!: Omit<Deferred<V>, 'promise'>;
  const promise = new Promise<V>((resolve, reject) => (settle = { resolve, reject }));
  return { promise, ...settle };
}
