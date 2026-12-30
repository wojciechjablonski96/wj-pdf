/**
 * Which groups of commands the toolbar shows. What is missing is decided by `provideWjPdf()`, and
 * then by the library. Hiding a command does not protect the document.
 */
export interface WjPdfCommands {
  /** Previous, next, first and last page, the page field and the number of pages. On by default. */
  readonly page?: boolean;
  /** Smaller, larger and the list of zooms. On by default. */
  readonly zoom?: boolean;
  /** The two turns. On by default. */
  readonly rotation?: boolean;
}

export type ShownCommands = Required<WjPdfCommands>;

const DEFAULTS: ShownCommands = { page: true, zoom: true, rotation: true };

/** Each command is decided alone: the toolbar comes before the app, and the app before the library. */
export function shownCommands(
  toolbar: WjPdfCommands | null,
  app: WjPdfCommands | undefined,
): ShownCommands {
  const isShown = (name: keyof WjPdfCommands) => toolbar?.[name] ?? app?.[name] ?? DEFAULTS[name];
  return { page: isShown('page'), zoom: isShown('zoom'), rotation: isShown('rotation') };
}
