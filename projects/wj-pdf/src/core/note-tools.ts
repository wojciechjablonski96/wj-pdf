import type { PDFPageProxy } from 'pdfjs-dist';

import type { Corner } from './highlight-quads';
import type { WjPdfNotePlace, WjPdfNoteTool } from './note-types';
import type { Notes } from './notes';
import type { NotesView, NotesViewOptions } from './notes-view';
import { Part } from './part';
import type { WjPdfRotation } from './rotation';
import type { PageHosts } from './selected-pages';
import type { Watch } from './watch';

/** What a tool needs of the viewer. */
export interface ToolOptions {
  readonly scroller: HTMLElement;
  readonly hosts: PageHosts;
  readonly pageCount: () => number;
  /** A page, from 0. `null` until it has arrived. */
  readonly pageOf: (index: number) => PDFPageProxy | null;
  /** The pages with notes that are drawn, from 1. */
  readonly views: ReadonlyMap<number, NotesView>;
  /** How far a page, from 0, is turned in the window, by the file and by the reader. */
  readonly turnOf: (index: number) => WjPdfRotation | null;
  /** The place in the file of a point of the window, also out of the page, which is in this box. */
  readonly placeOn: (index: number, box: DOMRect, point: Corner) => WjPdfNotePlace | null;
  /** Told each time that the notes of a page, from 1, are drawn. */
  readonly drawn: Set<(page: number) => void>;
  /** Told when a page, from 1, is about to leave the DOM. */
  readonly left: Set<(page: number) => void>;
  readonly kindName: NotesViewOptions['kindName'];
  readonly watch: Watch;
  readonly notes: Pick<
    Notes,
    | 'notes'
    | 'origin'
    | 'style'
    | 'tool'
    | 'author'
    | 'layers'
    | 'currentLayer'
    | 'changeLayer'
    | 'addAll'
    | 'change'
    | 'remove'
    | 'edit'
    | 'select'
    | 'say'
  >;
}

/**
 * Starts a tool. `isByKey` when the reader has taken it with the keyboard: then they have no pointer to say
 * where. Returns what stops it.
 */
type Start = (options: ToolOptions, isByKey: boolean) => () => void;

/** Where each tool comes from. */
type Loaders = Readonly<Record<WjPdfNoteTool, () => Promise<Start>>>;

const LOADERS: Loaders = {
  highlight: async () => (await import('./highlight-tool')).startHighlight,
  text: async () => (await import('./text-tool')).startText,
  drawing: async () => (await import('./drawing-tool')).startDrawing,
};

/** In milliseconds: from the click on a button to the tool that the app sets. */
const SOON = 1000;

/** An app without types can give anything. */
export function isTool(value: unknown): value is WjPdfNoteTool {
  return typeof value === 'string' && Object.hasOwn(LOADERS, value);
}

const nothing = () => undefined;

/** Downloads each tool the first time that the reader takes it. Returns what stops the one in use. */
export function followTools(
  options: ToolOptions,
  warn: (problem: string) => void,
  loaders = LOADERS,
): () => void {
  const failed = (cause: unknown) =>
    warn(`The tool for the notes cannot be used: ${String(cause)}`);
  const parts: Readonly<Record<WjPdfNoteTool, Part<Start>>> = {
    highlight: new Part(loaders.highlight, failed),
    text: new Part(loaders.text, failed),
    drawing: new Part(loaders.drawing, failed),
  };
  const { tool } = options.notes;
  let stop: () => void = nothing;
  let isWanted = {};
  /** When the reader has pressed a button with a key, if they have clicked nothing since. */
  let keyed = -Infinity;
  const clicked = ({ detail, timeStamp }: MouseEvent) => (keyed = detail ? -Infinity : timeStamp);
  document.addEventListener('click', clicked, { capture: true });

  const leave = () => {
    isWanted = {};
    stop();
    stop = nothing;
  };
  const take = async (part: Part<Start>) => {
    const mine = isWanted;
    const isByKey = performance.now() - keyed < SOON;
    const start = await part.get();
    if (mine !== isWanted) return;
    if (start) {
      stop = start(options, isByKey);
    } else {
      // The app shows which one is in use.
      tool.set(null);
    }
  };
  const stopWatch = options.watch(tool, (name) => {
    leave();
    if (isTool(name)) void take(parts[name]);
  });
  return () => {
    document.removeEventListener('click', clicked, { capture: true });
    stopWatch();
    leave();
  };
}
