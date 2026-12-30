export type HostZoom = number | 'page-width' | 'page-fit';
export type HostRotation = 0 | 90 | 180 | 270;

/** The groups of commands of the toolbar. */
export interface HostCommands {
  readonly page?: boolean;
  readonly zoom?: boolean;
  readonly rotation?: boolean;
}

/** What the app gives to the viewer, and to its toolbar. */
export interface HostInputs {
  readonly src?: string | null;
  readonly password?: string | null;
  readonly page?: number;
  readonly zoom?: HostZoom;
  readonly rotation?: HostRotation;
  readonly wheelZoom?: boolean;
  /** Whether the app has the toolbar, above the viewer. */
  readonly toolbar?: boolean;
  /** What the app gives to this toolbar. */
  readonly commands?: HostCommands | null;
}

/** Only plain data: it goes from the page to the test. */
export interface HostState {
  /** The models, as the app sees them. */
  readonly page: number;
  readonly zoom: HostZoom;
  readonly rotation: HostRotation;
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
 * What the app of each framework puts in `window.host`. It starts without a viewer, and binds `page`,
 * `zoom` and `rotation` both ways. The address has what is decided once for the whole app: with
 * `renderWorker=false` pages are drawn on the main thread, with `texts=it` the toolbar is in Italian,
 * and `commands` are those of the toolbar, in JSON.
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
