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
  /** The same when the pages have names, and the field shows the name. */
  readonly namedPageCount: (page: string, count: string) => string;
  readonly zoomOut: string;
  readonly zoomIn: string;
  /** The name of the list of zooms. */
  readonly zoom: string;
  /** The width of the page, but never too large. */
  readonly automaticZoom: string;
  readonly pageWidth: string;
  readonly pageFit: string;
  readonly rotateClockwise: string;
  readonly rotateCounterclockwise: string;
  readonly enterFullscreen: string;
  readonly exitFullscreen: string;
  /** The entry of the menu that shows the pages on the whole screen, one at a time. */
  readonly present: string;
  /** In the presentation, the button that ends it. */
  readonly endPresentation: string;
  readonly print: string;
  /** While the pages are prepared for the print window of the browser. */
  readonly printing: (page: string, count: string) => string;
  /** For screen readers, just before that window. */
  readonly printReady: string;
  /** The question when the pages are many. */
  readonly printMany: (count: string) => string;
  /** After it, when the toolbar has the download too. */
  readonly printOrDownload: string;
  readonly download: string;
  readonly openFile: string;
  /** What the file says of itself: the entry of the menu, and the name of its window. */
  readonly properties: string;
  /** To the place before a jump. */
  readonly goBack: string;
  /** Moves the document with the mouse, in place of selecting its text. */
  readonly handTool: string;
  /** The names of two lists, and of what is in them. */
  readonly scroll: string;
  readonly verticalScroll: string;
  /** All the pages in one row. */
  readonly horizontalScroll: string;
  /** As many pages side by side as there is room for. */
  readonly wrappedScroll: string;
  /** One page at a time, or two side by side, that the reader turns. */
  readonly pageScroll: string;
  readonly spread: string;
  readonly noSpread: string;
  /** Which page is on the left. */
  readonly oddSpread: string;
  readonly evenSpread: string;
  readonly closeProperties: string;
  readonly fileTitle: string;
  readonly fileAuthor: string;
  readonly fileSubject: string;
  readonly fileKeywords: string;
  readonly fileProgram: string;
  readonly fileProducer: string;
  readonly fileCreated: string;
  readonly fileModified: string;
  readonly fileVersion: string;
  readonly fileSize: string;
  readonly filePages: string;
  readonly filePageSize: string;
  /** In millimetres. The paper is such as "A4", and `null` when it has no name. */
  readonly pageSize: (width: string, height: string, paper: string | null) => string;
  readonly fileForm: string;
  /** What tells screen readers what is a title, a list or a table. */
  readonly fileTags: string;
  readonly yes: string;
  readonly no: string;
  /** The name of the list of the signatures of the file. */
  readonly fileSignatures: string;
  /** Always over that list: it must not be taken away. */
  readonly signaturesNotVerified: string;
  readonly signatureNotRead: string;
  readonly signerName: string;
  readonly signedAt: string;
  readonly signatureReason: string;
  readonly signatureLocation: string;
  /** How much of the file the signature covers, and the two answers. */
  readonly changedAfter: string;
  /** The button of the menu. */
  readonly menu: string;
  /** The name of the line that shows how much of the document has arrived. */
  readonly loading: string;
  /** The button that opens the search, and the name of the bar. */
  readonly search: string;
  /** The name of the field of the search, which is also in it while it is empty. */
  readonly searchField: string;
  /** Such as "3 of 12". The numbers are already written for the reader, as in all the others. */
  readonly searchCount: (current: string, count: string) => string;
  /** The page of the hit, for screen readers, after the count. */
  readonly searchPage: (page: string) => string;
  readonly noResults: string;
  /** While nothing is found yet. */
  readonly searching: string;
  /** How many pages may have more hits, after the count. */
  readonly searchMissing: (count: string) => string;
  readonly previousResult: string;
  readonly nextResult: string;
  readonly highlightAll: string;
  readonly matchCase: string;
  readonly matchAccents: string;
  readonly wholeWord: string;
  readonly closeSearch: string;
  /** The button that opens and closes the panel of the app, beside the pages. */
  readonly sidePanel: string;
  /** The name of the list of thumbnails, and of its tab. */
  readonly thumbnails: string;
  /** The name of a thumbnail, for screen readers. */
  readonly thumbnail: (page: string) => string;
  /** The button that opens the tools for the notes, where the toolbar is narrow. */
  readonly notes: string;
  /** The buttons that take a tool for the notes. */
  readonly highlightTool: string;
  readonly textTool: string;
  readonly drawingTool: string;
  /** The button that adds a picture from a file, and what it says of a file that it cannot add. */
  readonly addPicture: string;
  readonly pictureNotAdded: string;
  /** The button that opens the window for a signature, and the name of that window. */
  readonly addSignature: string;
  readonly signatureNotAdded: string;
  /** The name of the list of the signatures that the reader has kept. */
  readonly signatures: string;
  /** The name of the signature comes after. */
  readonly deleteSignature: string;
  /** The three ways to make one, and the name of their group. */
  readonly signatureWay: string;
  readonly drawSignature: string;
  readonly typeSignature: string;
  readonly loadSignature: string;
  /** Where the reader draws, and the button that begins again. */
  readonly signaturePad: string;
  readonly clearSignature: string;
  /** The field where the reader types it. */
  readonly signatureText: string;
  readonly choosePicture: string;
  readonly pictureNotRead: string;
  readonly signatureColor: string;
  /** What screen readers will say of it: the usual one is `signature`. */
  readonly signatureName: string;
  readonly signature: string;
  readonly keepSignature: string;
  readonly placeSignature: string;
  readonly cancel: string;
  /** What a new note begins with. */
  readonly noteColor: string;
  readonly noteThickness: string;
  readonly noteOpacity: string;
  readonly noteSize: string;
  readonly undo: string;
  readonly redo: string;
  /** The name of the outline, and of its tab. */
  readonly outline: string;
  readonly noOutline: string;
  readonly outlineFailed: string;
  /** The name of the list of the attachments, and of its tab. */
  readonly attachments: string;
  readonly noAttachments: string;
  /** What is said of one that cannot be given to the reader, and of one that needs a password. */
  readonly attachmentFailed: string;
  readonly attachmentLocked: string;
  /** The name of the list of the layers of the file, and of its tab. Those of the notes are `noteLayers`. */
  readonly fileLayers: string;
  readonly noFileLayers: string;
  /** The name of the document, when the app gives no `label`. */
  readonly document: string;
  /** The name of a page of the document, for screen readers. */
  readonly documentPage: (page: string, count: string) => string;
  /** Two pages side by side, for screen readers, when the reader turns the pages one band at a time. */
  readonly documentPages: (first: string, second: string, count: string) => string;
  /** The same as `documentPage` for a page with a name, such as "iv": also of a thumbnail. */
  readonly namedPage: (name: string, page: string, count: string) => string;
  /** The name of a link to a page, when the file gives none. */
  readonly linkToPage: (page: string) => string;
  /** In the place of a page that cannot be drawn. With an empty text there is nothing. */
  readonly pageNotShown: string;
  /** The name of a layer of notes that the app has not named. */
  readonly noteLayer: string;
  /** What each kind of note is, for screen readers: its words, or what it shows, come after. */
  readonly highlightNote: string;
  readonly textNote: string;
  readonly drawingNote: string;
  readonly pictureNote: string;
  /** For screen readers, after what the reader has done to the notes. */
  readonly highlighted: string;
  /** Some of the selected pages are not ready, or are too many. */
  readonly notHighlighted: string;
  /** A line of the reader finds no more room in the notes. */
  readonly notDrawn: string;
  readonly written: string;
  /** What the reader has written finds no more room in the notes. */
  readonly notWritten: string;
  readonly noteDeleted: string;
  readonly undone: string;
  readonly redone: string;
  /** The name of the bar of the selected note, for screen readers. */
  readonly noteTools: string;
  readonly smallerNote: string;
  readonly largerNote: string;
  /** The button that opens the comment of a note, and the name of its field. */
  readonly noteComment: string;
  readonly deleteNote: string;
  /** The name of the list of the layers of notes. */
  readonly noteLayers: string;
  readonly addLayer: string;
  /** Two switches. The name of the layer comes after, as it does for its menu. */
  readonly showLayer: string;
  readonly lockLayer: string;
  /** In the place of the second one, when the app keeps the layer as it is. */
  readonly fixedLayer: string;
  readonly layerMenu: string;
  readonly renameLayer: string;
  /** The name of the field with the new name. */
  readonly layerName: string;
  readonly raiseLayer: string;
  readonly lowerLayer: string;
  readonly deleteLayer: string;
  /** For screen readers, after what the reader has done to a layer or to a note. */
  readonly layerDeleted: string;
  readonly moved: string;
  /** In the place of the list of the notes, while there are none to see. */
  readonly noNotes: string;
  /** Over the notes of a page. */
  readonly notesOfPage: (page: string) => string;
  /** The button after the last of the notes, when they are too many to show at once. */
  readonly moreNotes: string;
  readonly noteMenu: string;
  /** What comes before the names of the layers where a note can go. */
  readonly moveNoteTo: string;
  /** The colours of a note. */
  readonly yellow: string;
  readonly green: string;
  readonly blue: string;
  readonly pink: string;
  readonly coral: string;
  readonly black: string;
  readonly red: string;
  /** The one that a note has, when it is none of these. */
  readonly otherColor: string;
  /** For screen readers, while the text of the whole document is read for a copy. */
  readonly copying: string;
  /** For screen readers, after a copy of the whole document. */
  readonly copied: string;
  /** The same, when some pages have no text in it: how many. */
  readonly copiedPart: (missing: string) => string;
}

/** Those of the bar of a note. */
export type NoteTexts = Pick<
  WjPdfTexts,
  | 'noteTools'
  | 'smallerNote'
  | 'largerNote'
  | 'noteComment'
  | 'deleteNote'
  | 'yellow'
  | 'green'
  | 'blue'
  | 'pink'
  | 'coral'
  | 'black'
  | 'red'
  | 'otherColor'
>;

/** Those of the viewer itself. */
export type ViewerTexts = NoteTexts &
  Pick<
    WjPdfTexts,
    | 'document'
    | 'documentPage'
    | 'documentPages'
    | 'namedPage'
    | 'linkToPage'
    | 'pageNotShown'
    | 'noteLayer'
    | 'highlightNote'
    | 'textNote'
    | 'drawingNote'
    | 'pictureNote'
    | 'highlighted'
    | 'notHighlighted'
    | 'written'
    | 'notWritten'
    | 'notDrawn'
    | 'noteDeleted'
    | 'undone'
    | 'redone'
    | 'copying'
    | 'copied'
    | 'copiedPart'
    | 'previousPage'
    | 'nextPage'
    | 'endPresentation'
  >;

const VIEWER: ViewerTexts = {
  document: 'PDF document',
  documentPage: (page, count) => `Page ${page} of ${count}`,
  documentPages: (first, second, count) => `Pages ${first} and ${second} of ${count}`,
  namedPage: (name, page, count) => `Page ${name}, ${page} of ${count}`,
  linkToPage: (page) => `Page ${page}`,
  pageNotShown: 'This page cannot be shown',
  noteLayer: 'Notes',
  highlightNote: 'Highlight',
  textNote: 'Text note',
  drawingNote: 'Drawing',
  pictureNote: 'Picture',
  highlighted: 'Highlighted',
  notHighlighted: 'Not highlighted: select less text',
  written: 'Written',
  notWritten: 'Not written: there is no room for more',
  notDrawn: 'Not drawn: there is no room for more',
  noteDeleted: 'Note deleted',
  undone: 'Undone',
  redone: 'Redone',
  noteTools: 'Selected note',
  smallerNote: 'Smaller',
  largerNote: 'Larger',
  noteComment: 'Comment',
  deleteNote: 'Delete the note',
  yellow: 'Yellow',
  green: 'Green',
  blue: 'Blue',
  pink: 'Pink',
  coral: 'Coral',
  black: 'Black',
  red: 'Red',
  otherColor: 'Another colour',
  copying: 'Copying',
  copied: 'Copied',
  copiedPart: (missing) => `Copied. Pages without their text: ${missing}`,
  previousPage: 'Previous page',
  nextPage: 'Next page',
  endPresentation: 'End the presentation',
};

/** A function: an app with the viewer alone does not carry it. */
const english = (): WjPdfTexts => ({
  ...VIEWER,
  toolbar: 'PDF toolbar',
  firstPage: 'First page',
  lastPage: 'Last page',
  page: 'Page',
  pageCount: (count) => `of ${count}`,
  namedPageCount: (page, count) => `(${page} of ${count})`,
  zoomOut: 'Zoom out',
  zoomIn: 'Zoom in',
  zoom: 'Zoom',
  automaticZoom: 'Automatic',
  pageWidth: 'Page width',
  pageFit: 'Whole page',
  rotateClockwise: 'Rotate clockwise',
  rotateCounterclockwise: 'Rotate counterclockwise',
  enterFullscreen: 'Full screen',
  exitFullscreen: 'Exit full screen',
  present: 'Present',
  print: 'Print',
  printing: (page, count) => `Preparing page ${page} of ${count}`,
  printReady: 'The pages are ready to print',
  printMany: (count) => `Preparing ${count} pages takes time and a lot of memory.`,
  printOrDownload: 'It is better to download the file, and to print that.',
  download: 'Download',
  openFile: 'Open a file',
  menu: 'More commands',
  loading: 'Loading',
  search: 'Find',
  searchField: 'Find in the document',
  searchCount: (current, count) => `${current} of ${count}`,
  searchPage: (page) => `page ${page}`,
  noResults: 'No results',
  searching: 'Searching',
  searchMissing: (count) => `pages not searched: ${count}`,
  previousResult: 'Previous result',
  nextResult: 'Next result',
  highlightAll: 'Highlight all',
  matchCase: 'Match case',
  matchAccents: 'Match accents',
  wholeWord: 'Whole words',
  closeSearch: 'Close the search',
  sidePanel: 'Side panel',
  thumbnails: 'Pages',
  thumbnail: (page) => `Page ${page}`,
  notes: 'Notes',
  highlightTool: 'Highlight',
  textTool: 'Write',
  drawingTool: 'Draw',
  addPicture: 'Add a picture',
  pictureNotAdded:
    'The picture was not added. It must be a PNG, a JPEG or a WebP, not too large, with a page in sight.',
  addSignature: 'Add a signature',
  signatureNotAdded:
    'The signature was not added. There must be a page in sight, and room in the notes.',
  signatures: 'Kept signatures',
  deleteSignature: 'Delete',
  signatureWay: 'How to make it',
  drawSignature: 'Draw',
  typeSignature: 'Type',
  loadSignature: 'Picture',
  signaturePad: 'Draw here with the mouse, a pen or a finger',
  clearSignature: 'Clear',
  signatureText: 'Your name',
  choosePicture: 'Choose a picture',
  pictureNotRead: 'It must be a PNG, a JPEG or a WebP, not too large.',
  signatureColor: 'Ink',
  signatureName: 'Description',
  signature: 'Signature',
  keepSignature: 'Keep it in the list',
  placeSignature: 'Add',
  cancel: 'Cancel',
  properties: 'Document properties',
  goBack: 'Go back',
  handTool: 'Hand tool',
  scroll: 'Scroll',
  verticalScroll: 'Vertical',
  horizontalScroll: 'Horizontal',
  wrappedScroll: 'Grid',
  pageScroll: 'One page at a time',
  spread: 'Pages side by side',
  noSpread: 'None',
  oddSpread: 'Odd on the left',
  evenSpread: 'Even on the left',
  closeProperties: 'Close',
  fileTitle: 'Title',
  fileAuthor: 'Author',
  fileSubject: 'Subject',
  fileKeywords: 'Keywords',
  fileProgram: 'Written with',
  fileProducer: 'PDF made with',
  fileCreated: 'Created',
  fileModified: 'Changed',
  fileVersion: 'PDF version',
  fileSize: 'Size of the file',
  filePages: 'Pages',
  filePageSize: 'Size of this page',
  pageSize: (width, height, paper) => `${width} × ${height} mm${paper ? ` (${paper})` : ''}`,
  fileForm: 'Form',
  fileTags: 'Tags for screen readers',
  yes: 'Yes',
  no: 'No',
  fileSignatures: 'Signatures',
  signaturesNotVerified: 'Not verified by this viewer',
  signatureNotRead: 'The file has a place for a signature, or a signature that cannot be read.',
  signerName: 'Name in the file',
  signedAt: 'Date',
  signatureReason: 'Reason',
  signatureLocation: 'Place',
  changedAfter: 'Something was added after it',
  noteColor: 'Colour',
  noteThickness: 'Thickness',
  noteOpacity: 'Opacity',
  noteSize: 'Size',
  undo: 'Undo',
  redo: 'Redo',
  outline: 'Outline',
  noOutline: 'This document has no outline',
  outlineFailed: 'The outline cannot be read',
  attachments: 'Attachments',
  noAttachments: 'This document has no attachments',
  attachmentFailed: 'It could not be downloaded',
  attachmentLocked: 'It needs a password, which this viewer cannot ask for',
  fileLayers: 'Layers of the document',
  noFileLayers: 'This document has no layers',
  noteLayers: 'Layers',
  addLayer: 'Add a layer',
  showLayer: 'Show the layer',
  lockLayer: 'Lock the layer',
  fixedLayer: 'This layer cannot be changed',
  layerMenu: 'Options of the layer',
  renameLayer: 'Rename',
  layerName: 'Name of the layer',
  raiseLayer: 'Move up',
  lowerLayer: 'Move down',
  deleteLayer: 'Delete the layer',
  layerDeleted: 'Layer deleted',
  moved: 'Moved',
  noNotes: 'There are no notes',
  notesOfPage: (page) => `Page ${page}`,
  moreNotes: 'Show more',
  noteMenu: 'Options of the note',
  moveNoteTo: 'Move to',
});

/**
 * The texts of the app, and in English those that it does not give, or that are of another type: a
 * file of translations has no functions, and an app may have nothing until it has arrived.
 */
export function resolveTexts(texts?: Partial<WjPdfTexts> | null): WjPdfTexts {
  return complete(english(), texts);
}

/** As `resolveTexts`, for the viewer alone. */
export function resolveViewerTexts(texts?: Partial<WjPdfTexts> | null): ViewerTexts {
  return complete(VIEWER, texts);
}

function complete<T extends Partial<WjPdfTexts>>(all: T, texts?: Partial<WjPdfTexts> | null): T {
  const given = Object.entries(texts ?? {}).filter(
    ([name, text]) => typeof text === typeof all[name as keyof T],
  );
  return { ...all, ...Object.fromEntries(given) };
}
