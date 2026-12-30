export type HostZoom = number | 'page-width' | 'page-fit';
export type HostRotation = 0 | 90 | 180 | 270;

/** What the app gives to the viewer. */
export interface HostInputs {
  readonly src?: string | null;
  readonly password?: string | null;
  readonly page?: number;
  readonly zoom?: HostZoom;
  readonly rotation?: HostRotation;
}

/** Only plain data: it goes from the page to the test. */
export interface HostState {
  /** The models, as the app sees them. */
  readonly page: number;
  readonly zoom: HostZoom;
  /** The readable signals. */
  readonly status: string;
  readonly error: { readonly kind: string; readonly httpStatus?: number } | null;
  readonly pageCount: number;
  readonly progress: number | null;
  readonly effectiveZoom: number;
  /**
   * The outputs received since `open`. For `failed` the value is as in `error`, for
   * `passwordRequired` its `reason`, for `pageFailed` its `page`.
   */
  readonly outputs: readonly { readonly name: string; readonly value: unknown }[];
}

/**
 * What the app of each framework puts in `window.host`. It starts without a viewer, and binds `page`
 * and `zoom` both ways. With `?renderWorker=false` in the address, pages are drawn on the main thread.
 */
export interface HostApi {
  /** Creates the viewer with these inputs. Those not named are as in a viewer without them. */
  open(inputs: HostInputs): void;
  /** Changes the inputs, as an app does. Those not named stay as they are. */
  set(inputs: HostInputs): void;
  get(): HostState;
  goTo(page: number, position?: number): void;
  /** Answers to the last `passwordRequired`. */
  submit(password: string): void;
  close(): void;
}

declare global {
  interface Window {
    host: HostApi;
  }
}
