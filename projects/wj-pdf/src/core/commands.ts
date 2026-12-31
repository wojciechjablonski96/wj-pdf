/**
 * Which groups of commands the toolbar shows. What is missing is decided by `provideWjPdf()`, and
 * then by the library. Hiding a command does not protect the document.
 */
export interface WjPdfCommands {
  /**
   * The button that opens and closes a panel of the app, such as a `<wj-pdf-side-panel>`: see
   * `sidePanelOpen`. Off by default.
   */
  readonly sidePanel?: boolean;
  /** The bar that looks for a text in the document. On by default. */
  readonly search?: boolean;
  /** Previous, next, first and last page, the page field and the number of pages. On by default. */
  readonly page?: boolean;
  /** Back to the place before a jump, such as that of a link, in the menu. On by default. */
  readonly back?: boolean;
  /** Smaller, larger and the list of zooms. On by default. */
  readonly zoom?: boolean;
  /** The two turns. On by default. */
  readonly rotation?: boolean;
  /** The list of the scrolls and that of the pages side by side, in the menu. On by default. */
  readonly layout?: boolean;
  /**
   * The hand that moves the document with the mouse, in the menu. It is not shown where there are only
   * fingers, which already move it. On by default.
   */
  readonly pointerTool?: boolean;
  /**
   * The tools for the notes, the undo and the redo. Off by default: what the reader writes is lost, if
   * the app does not save it.
   */
  readonly notes?: boolean;
  /** Needs the `fullscreenElement` of the toolbar, and a browser that allows it. On by default. */
  readonly fullscreen?: boolean;
  /** The presentation: one page at a time, on the whole screen. Where the browser allows it. On by default. */
  readonly present?: boolean;
  /** Also `Ctrl+P` and `Cmd+P`, with the focus in the toolbar or in its viewer. On by default. */
  readonly print?: boolean;
  /** On by default. */
  readonly download?: boolean;
  /** The window that tells what the file says of itself, in the menu. On by default. */
  readonly properties?: boolean;
  /** Gives a file of the reader to the app, which decides what to do with it. Off by default. */
  readonly openFile?: boolean;
}

export type ShownCommands = Required<WjPdfCommands>;

const DEFAULTS: ShownCommands = {
  sidePanel: false,
  search: true,
  page: true,
  back: true,
  zoom: true,
  rotation: true,
  layout: true,
  pointerTool: true,
  notes: false,
  fullscreen: true,
  present: true,
  print: true,
  download: true,
  properties: true,
  openFile: false,
};

/** Each command is decided alone: the toolbar comes before the app, and the app before the library. */
export function shownCommands(
  toolbar: WjPdfCommands | null,
  app: WjPdfCommands | undefined,
): ShownCommands {
  const isShown = (name: keyof WjPdfCommands) => toolbar?.[name] ?? app?.[name] ?? DEFAULTS[name];
  return {
    sidePanel: isShown('sidePanel'),
    search: isShown('search'),
    page: isShown('page'),
    back: isShown('back'),
    zoom: isShown('zoom'),
    rotation: isShown('rotation'),
    layout: isShown('layout'),
    pointerTool: isShown('pointerTool'),
    notes: isShown('notes'),
    fullscreen: isShown('fullscreen'),
    present: isShown('present'),
    print: isShown('print'),
    download: isShown('download'),
    properties: isShown('properties'),
    openFile: isShown('openFile'),
  };
}
