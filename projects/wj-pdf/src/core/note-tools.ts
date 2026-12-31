import type { Corner } from './highlight-quads';
import type { WjPdfNotePlace, WjPdfNoteTool } from './note-types';
import type { Notes } from './notes';
import { Part } from './part';
import type { WjPdfRotation } from './rotation';
import type { PageHosts } from './selected-pages';
import type { Watch } from './watch';

/** What a tool needs of the viewer. */
export interface ToolOptions {
  readonly scroller: HTMLElement;
  readonly hosts: PageHosts;
  readonly pageCount: () => number;
  /** How far a page, from 0, is turned in the window, by the file and by the reader. */
  readonly turnOf: (index: number) => WjPdfRotation | null;
  /** The place in the file of a point of the window, also out of the page, which is in this box. */
  readonly placeOn: (index: number, box: DOMRect, point: Corner) => WjPdfNotePlace | null;
  /** Told each time that the notes of a page, from 1, are drawn. */
  readonly drawn: Set<(page: number) => void>;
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

/** Starts a tool. Returns what stops it. */
type Start = (options: ToolOptions) => () => void;

/** Where each tool comes from. */
type Loaders = Readonly<Record<WjPdfNoteTool, () => Promise<Start>>>;

const LOADERS: Loaders = {
  highlight: async () => (await import('./highlight-tool')).startHighlight,
  drawing: async () => (await import('./drawing-tool')).startDrawing,
};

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
    drawing: new Part(loaders.drawing, failed),
  };
  const { tool } = options.notes;
  let stop: () => void = nothing;
  let isWanted = {};

  const leave = () => {
    isWanted = {};
    stop();
    stop = nothing;
  };
  const take = async (part: Part<Start>) => {
    const mine = isWanted;
    const start = await part.get();
    if (mine !== isWanted) return;
    if (start) {
      stop = start(options);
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
    stopWatch();
    leave();
  };
}
