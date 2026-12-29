/**
 * Runs `act` with what `read` returns: once soon, and then when that changes, by `Object.is`.
 * Several changes may be told as one. `act` never runs before `watch` returns, nor after the
 * returned function was called. What `act` reads is not followed. `read` runs again only when a signal
 * that it read has changed: it may return a new object each time. `watch` may be called anywhere:
 * in an `act`, in an effect of the framework, after a promise.
 */
export type Watch = <V>(read: () => V, act: (value: V) => void) => () => void;
