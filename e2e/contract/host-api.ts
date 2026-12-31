export type HostZoom = number | 'page-width' | 'page-fit' | 'auto';
export type HostRotation = 0 | 90 | 180 | 270;
export type HostScroll = 'vertical' | 'horizontal' | 'wrapped' | 'page';
export type HostSpread = 'none' | 'odd' | 'even';

/** The tabs of the side panel. */
export type HostTab = 'thumbnails' | 'outline' | 'notes' | 'attachments' | 'fileLayers';

/** The groups of commands of the toolbar. */
export interface HostCommands {
  readonly sidePanel?: boolean;
  readonly back?: boolean;
  readonly search?: boolean;
  readonly page?: boolean;
  readonly zoom?: boolean;
  readonly pointerTool?: boolean;
  readonly layout?: boolean;
  readonly rotation?: boolean;
  readonly notes?: boolean;
  readonly fullscreen?: boolean;
  readonly present?: boolean;
  readonly print?: boolean;
  readonly download?: boolean;
  readonly properties?: boolean;
  readonly openFile?: boolean;
}

/** What to print, and how. */
export interface HostPrintOptions {
  readonly pages?: readonly number[];
  readonly resolution?: number;
  readonly notes?: boolean;
}

/** What the app gives to the viewer, and to its toolbar. */
export interface HostInputs {
  readonly src?: string | null;
  /** The headers that the viewer sends with `src`. It counts when `src` is given with it. */
  readonly headers?: Readonly<Record<string, string>> | null;
  /** The app reads `src` by itself, and gives its bytes. It counts when `src` is given with it. */
  readonly asBytes?: boolean;
  readonly password?: string | null;
  readonly page?: number;
  readonly zoom?: HostZoom;
  readonly scroll?: HostScroll;
  readonly spread?: HostSpread;
  readonly rotation?: HostRotation;
  readonly wheelZoom?: boolean;
  /** `null` is for an app that does not say it. */
  readonly textLinks?: boolean | null;
  readonly pointerTool?: HostPointerTool;
  /** `null` is for an app that does not say it. */
  readonly pageColors?: HostPageColors | null;
  readonly printOptions?: HostPrintOptions | null;
  /** Whether the app has the toolbar, above the viewer. */
  readonly toolbar?: boolean;
  /** What the app gives to this toolbar. */
  readonly commands?: HostCommands | null;
  readonly fileName?: string | null;
  /** Whether the app gives the toolbar an element for the full screen: all of the app. */
  readonly fullscreen?: boolean;
  /** Whether the search bar of this toolbar is open. */
  readonly searchOpen?: boolean;
  /** Whether its window with the properties of the document is open. */
  readonly propertiesOpen?: boolean;
  /** Whether the app has the side panel beside the viewer. The button of the toolbar changes it too. */
  readonly sidePanelOpen?: boolean;
  /** The tabs of this panel, and the one that is shown. */
  readonly tabs?: readonly HostTab[];
  readonly tab?: HostTab;
  /** What the app says of the layers of the file as soon as a document is open, by their `id`. */
  readonly layersAtOpening?: Readonly<Record<string, boolean>>;
  /** How many thumbnails the app has beside the viewer, from page 1, in elements of its own. */
  readonly thumbnails?: number;
}

/** What the app asks to the search of the viewer. Those not named stay as they are. */
export interface HostSearch {
  readonly query?: string;
  readonly matchCase?: boolean;
  readonly matchAccents?: boolean;
  readonly wholeWord?: boolean;
  readonly highlightAll?: boolean;
  /** Goes to another hit, after the rest. */
  readonly move?: 'next' | 'previous';
}

/** A note to add, as the app gives it to the viewer: its members are those of the library. */
export interface HostNote {
  readonly kind: 'highlight' | 'text' | 'drawing' | 'picture';
  readonly page: number;
  readonly [member: string]: unknown;
}

/** What the reader writes notes with. */
export type HostTool = 'highlight' | 'text' | 'drawing';

/** What the pointer of the reader does on the pages. */
export type HostPointerTool = 'text' | 'hand';

export interface HostPageColors {
  readonly background: string;
  readonly foreground: string;
}

/** What the app says once for all its viewers. */
export interface HostDefaults {
  readonly printOptions?: HostPrintOptions;
  readonly zoom?: HostZoom;
  readonly scroll?: HostScroll;
  readonly spread?: HostSpread;
  readonly textLinks?: boolean;
  readonly pageColors?: HostPageColors | null;
}

/** A place of a page, in the units of the file. */
export interface HostPlace {
  readonly page: number;
  readonly x: number;
  readonly y: number;
  readonly rotation: HostRotation;
}

/** Only plain data: it goes from the page to the test. */
export interface HostState {
  /** The models, as the app sees them. */
  readonly page: number;
  readonly zoom: HostZoom;
  readonly scroll: HostScroll;
  readonly spread: HostSpread;
  readonly rotation: HostRotation;
  readonly pointerTool: HostPointerTool;
  /** The readable signals. */
  readonly status: string;
  readonly error: { readonly kind: string; readonly httpStatus?: number } | null;
  readonly pageCount: number;
  /** Of the current page. */
  readonly pageSize: { readonly width: number; readonly height: number } | null;
  readonly progress: number | null;
  readonly effectiveZoom: number;
  /** Where the reader is, for `goTo`. */
  readonly place: { readonly page: number; readonly position: number } | null;
  readonly canGoBack: boolean;
  readonly hasNext: boolean;
  readonly hasPrevious: boolean;
  readonly presenting: boolean;
  readonly canPresent: boolean;
  readonly downloading: boolean;
  readonly printing: { readonly done: number; readonly total: number } | null;
  readonly focused: boolean;
  /** What the file says of itself. */
  readonly properties: Readonly<Record<string, unknown>> | null;
  readonly pageLabels: readonly string[] | null;
  readonly fileSignatures: readonly Readonly<Record<string, unknown>>[] | null;
  readonly attachments:
    | readonly { readonly id: string; readonly name: string; readonly description: string | null }[]
    | null;
  /** Without their titles. */
  readonly fileLayers:
    | readonly { readonly id: string; readonly name: string | null; readonly visible: boolean }[]
    | null;
  /** How many hits there are, and which one is the current one. */
  readonly search: {
    readonly status: string;
    readonly hits: number;
    readonly current: number | null;
    readonly page: number | null;
    readonly missing: number;
    readonly query: string;
  };
  readonly searchOpen: boolean;
  readonly propertiesOpen: boolean;
  /** `current` is the title of the entry of the current page. */
  readonly outline: { readonly status: string; readonly current: string | null };
  readonly sidePanelOpen: boolean;
  readonly tab: HostTab;
  /**
   * The outputs received since `open`. For `failed` the value is as in `error`, for
   * `passwordRequired` its `reason`, for `pageFailed` its `page`, for `printed` its `pages`. Those of the
   * toolbar are here too: for `downloadFailed` and `printFailed` it is as in `error`, for `fileOpened`
   * the name of the file.
   */
  readonly outputs: readonly { readonly name: string; readonly value: unknown }[];
}

/**
 * What the app of each framework puts in `window.host`. It starts without a viewer, and binds `page`,
 * `zoom`, `scroll`, `spread`, `rotation`, `pointerTool`, `searchOpen`, `propertiesOpen`, `sidePanelOpen` and `tab` both ways. The address has what is decided
 * once for the whole app: with
 * `renderWorker=false` pages are drawn on the main thread, with `texts=it` the toolbar is in Italian,
 * `commands` are those of the toolbar and `defaults` those of all the viewers, in JSON. A file that the reader opens from the toolbar goes
 * to the viewer.
 */
export interface HostApi {
  /** Creates the viewer with these inputs. Those not named are as in a viewer without them. */
  open(inputs: HostInputs): void;
  /** Changes the inputs, as an app does. Those not named stay as they are. */
  set(inputs: HostInputs): void;
  get(): HostState;
  goTo(page: number, position?: number, options?: { readonly remember?: boolean }): void;
  /** Returns what the viewer answers. */
  back(): boolean;
  goToNext(): boolean;
  goToPrevious(): boolean;
  present(): Promise<boolean>;
  stopPresenting(): void;
  selectAll(): void;
  /** Resolves to what the viewer answers. */
  download(fileName?: string, options?: { readonly notes?: boolean }): Promise<boolean>;
  /** Resolves to what the viewer answers, or to the `kind` of the error. */
  print(options?: HostPrintOptions): Promise<boolean | string>;
  cancelPrint(): void;
  /** Its bytes are read as text. */
  getAttachment(id: string): Promise<string | null>;
  /** Resolves to what the viewer answers. */
  downloadAttachment(id: string, fileName?: string): Promise<boolean>;
  setFileLayer(id: string, isVisible: boolean): void;
  resetFileLayers(): void;
  search(asked: HostSearch): void;
  /** Gives the field of the search bar to the reader. */
  openSearch(): void;
  /** Returns the name of the note, or `null` when the viewer refuses it. */
  addNote(note: HostNote): string | null;
  goToNote(id: string): boolean;
  /** Gives the reader a tool for the notes, or takes it away. */
  takeTool(tool: HostTool | null): void;
  /** Shows the file with the notes in the place of the one that is open. */
  openWithNotes(): Promise<void>;
  /** What is under a point of the window. */
  placeAt(x: number, y: number): HostPlace | null;
  /** Answers to the last `passwordRequired`. */
  submit(password: string): void;
  close(): void;
}

declare global {
  interface Window {
    host: HostApi;
  }
}
