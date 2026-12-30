/** What the library says to the reader. An app gives its own with `provideWjPdf({ texts })`. */
export interface WjPdfTexts {
  /** The name of the whole toolbar, for screen readers. */
  readonly toolbar: string;
  readonly previousPage: string;
  readonly nextPage: string;
  readonly firstPage: string;
  readonly lastPage: string;
  /** The name of the field with the number of the page. */
  readonly page: string;
  /** What follows the field, such as "of 120". The number is already written for the reader. */
  readonly pageCount: (count: string) => string;
  readonly zoomOut: string;
  readonly zoomIn: string;
  /** The name of the list of zooms. */
  readonly zoom: string;
  readonly pageWidth: string;
  readonly pageFit: string;
  readonly rotateClockwise: string;
  readonly rotateCounterclockwise: string;
  readonly enterFullscreen: string;
  readonly exitFullscreen: string;
  readonly download: string;
  readonly openFile: string;
  /** The button of the menu. */
  readonly menu: string;
  /** The name of the line that shows how much of the document has arrived. */
  readonly loading: string;
}

const ENGLISH: WjPdfTexts = {
  toolbar: 'PDF toolbar',
  previousPage: 'Previous page',
  nextPage: 'Next page',
  firstPage: 'First page',
  lastPage: 'Last page',
  page: 'Page',
  pageCount: (count) => `of ${count}`,
  zoomOut: 'Zoom out',
  zoomIn: 'Zoom in',
  zoom: 'Zoom',
  pageWidth: 'Page width',
  pageFit: 'Whole page',
  rotateClockwise: 'Rotate clockwise',
  rotateCounterclockwise: 'Rotate counterclockwise',
  enterFullscreen: 'Full screen',
  exitFullscreen: 'Exit full screen',
  download: 'Download',
  openFile: 'Open a file',
  menu: 'More commands',
  loading: 'Loading',
};

/**
 * The texts of the app, and in English those that it does not give, or that are of another type: a
 * file of translations has no functions, and an app may have nothing until it has arrived.
 */
export function resolveTexts(texts?: Partial<WjPdfTexts> | null): WjPdfTexts {
  const given = Object.entries(texts ?? {}).filter(
    ([name, text]) => typeof text === typeof ENGLISH[name as keyof WjPdfTexts],
  );
  return { ...ENGLISH, ...Object.fromEntries(given) };
}
