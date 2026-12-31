import type { WjPdfRotation } from './rotation';

/** What every note has. */
export interface WjPdfNoteCommon {
  /** From 1 to 100 characters. */
  readonly id: string;
  /** The `id` of its layer. */
  readonly layer: string;
  /** From 1. */
  readonly page: number;
  readonly comment?: string | undefined;
  readonly author?: string | undefined;
  /** A date, as `toISOString()` writes it. */
  readonly created: string;
  /** The same, for the last change. */
  readonly changed: string;
}

/** Text of the document with a colour over it. */
export interface WjPdfHighlight extends WjPdfNoteCommon {
  readonly kind: 'highlight';
  /** `#rrggbb`. */
  readonly color: string;
  /** From 0.05 to 1. */
  readonly opacity: number;
  /** For each line 8 numbers: `x` and `y` of its top left, top right, bottom left and bottom right corner. */
  readonly quads: readonly (readonly number[])[];
  /** The words under it. */
  readonly text: string;
}

/** Text written on the page. */
export interface WjPdfTextNote extends WjPdfNoteCommon {
  readonly kind: 'text';
  /** `#rrggbb`. */
  readonly color: string;
  /** The top left corner of the first line, as the writer saw it. */
  readonly x: number;
  readonly y: number;
  /** Of the letters, from 4 to 200. */
  readonly size: number;
  /** How far the page was turned, clockwise, for who wrote it. */
  readonly rotation: WjPdfRotation;
  /** A line ends only where the writer ended it. */
  readonly text: string;
}

/** Lines drawn by hand. */
export interface WjPdfDrawing extends WjPdfNoteCommon {
  readonly kind: 'drawing';
  /** `#rrggbb`. */
  readonly color: string;
  /** From 0.05 to 1. */
  readonly opacity: number;
  /** Of the pen, from 0.25 to 100. */
  readonly thickness: number;
  /** For each line `x` and `y` in turn. */
  readonly lines: readonly (readonly number[])[];
}

/** A picture on the page. */
export interface WjPdfPicture extends WjPdfNoteCommon {
  readonly kind: 'picture';
  /** The lowest left corner of its box in the file. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** How far the page was turned, clockwise, for who put it there. The box does not turn. */
  readonly rotation: WjPdfRotation;
  /** A PNG, a JPEG or a WebP as a `data:` address, in base64. */
  readonly data: string;
  /** What it shows, for who does not see it. */
  readonly alt?: string | undefined;
}

/**
 * A note over a page. Its places are in the units of the file: points, upwards, in the page before
 * any turn. `viewer.notes.change()` changes one.
 */
export type WjPdfNote = WjPdfHighlight | WjPdfTextNote | WjPdfDrawing | WjPdfPicture;

/**
 * A place in the document. With a `kind` and its words it is a text to add:
 * `{ kind: 'text', text: 'Here', ...place }`. A picture needs also its size.
 */
export interface WjPdfNotePlace {
  /** From 1. */
  readonly page: number;
  /** In the units of the file, as in a note. */
  readonly x: number;
  readonly y: number;
  /** How far the page is turned, clockwise, for who looks at it now. */
  readonly rotation: WjPdfRotation;
}

/** `'locked'`: the reader must unlock it first. `'fixed'`: the reader can only hide it. */
export type WjPdfNoteAccess = 'open' | 'locked' | 'fixed';

/** A group of notes, which is shown or hidden as a whole. */
export interface WjPdfNoteLayer {
  /** From 1 to 100 characters. */
  readonly id: string;
  readonly name: string;
  readonly visible: boolean;
  /** What the reader may do with its notes. It never stops the app, and protects no data. */
  readonly access: WjPdfNoteAccess;
}

/** A layer to add. What is left out: a new `id`, a name in the language of the reader, visible, open. */
export type WjPdfNewNoteLayer = {
  readonly [M in keyof WjPdfNoteLayer]?: WjPdfNoteLayer[M] | undefined;
};

/** What to change in a layer. What is left out, or `undefined`, stays as it is. */
export type WjPdfNoteLayerChange = Omit<WjPdfNewNoteLayer, 'id'>;

/**
 * A note to add. What may be left out comes from the style, the current layer, or the library, which
 * also writes the dates.
 */
export type WjPdfNewNote<N extends WjPdfNote = WjPdfNote> = N extends WjPdfNote
  ? Omit<N, 'created' | 'changed' | WjPdfNoteDefault> & {
      readonly [M in keyof N & WjPdfNoteDefault]?: N[M] | undefined;
    }
  : never;

/** The members that a new note may leave out. */
export type WjPdfNoteDefault =
  'id' | 'layer' | 'color' | 'opacity' | 'size' | 'thickness' | 'rotation';

/**
 * What to change in a note. `undefined` takes away what a note may do without. A member of another
 * kind of note is refused.
 */
export type WjPdfNoteChange<N extends WjPdfNote = WjPdfNote> = N extends WjPdfNote
  ? Partial<Omit<N, 'id' | 'kind' | 'created' | 'changed'>>
  : never;

/** A colour that the reader can choose. */
export interface WjPdfNoteColor {
  /** What it is called, for who does not see it: `Yellow`. */
  readonly name: string;
  /** `#rrggbb`. */
  readonly color: string;
}

/** The colours that the reader can choose, for each kind of note. Without a list, those of the library. */
export interface WjPdfNoteColors {
  readonly highlight?: readonly WjPdfNoteColor[];
  readonly text?: readonly WjPdfNoteColor[];
  readonly drawing?: readonly WjPdfNoteColor[];
}

/** What a new note begins with, when it does not say. */
export interface WjPdfNoteStyle {
  readonly highlight: { readonly color: string; readonly opacity: number };
  readonly text: { readonly color: string; readonly size: number };
  readonly drawing: {
    readonly color: string;
    readonly opacity: number;
    readonly thickness: number;
  };
}

/** What the reader writes notes with. */
export type WjPdfNoteTool = 'highlight' | 'text' | 'drawing';

/** A button of the toolbar for the notes: one that takes a tool, or adds a picture or a signature. */
export type WjPdfNoteButton = WjPdfNoteTool | 'picture' | 'signature';

/** The notes of a document as plain data, to save. */
export interface WjPdfNotesData {
  readonly format: 'wj-pdf-notes';
  readonly version: 1;
  /** Which document they belong to. */
  readonly document: {
    readonly fingerprint: string;
    readonly revision: string | null;
    readonly pages: number;
  };
  /** From the lowest to the highest. */
  readonly layers: readonly WjPdfNoteLayer[];
  /** Layer by layer. In a layer, the last one is over the others. */
  readonly notes: readonly WjPdfNote[];
}

export interface WjPdfNotesApplyOptions {
  /**
   * `'replace'`, the default, forgets the notes that are there. With `'layers'` each layer that
   * comes in takes the place of the one with the same `id`, and the others stay.
   */
  readonly mode?: 'replace' | 'layers';
  /** Applies also the notes of another document. `false` when it is left out. */
  readonly anyDocument?: boolean;
  /** The `id` of the only layers to take. The others in the data are not looked at. */
  readonly layers?: readonly string[];
}

export interface WjPdfNotesExportOptions {
  /** The `id` of the layers to give. All of them when it is left out. */
  readonly layers?: readonly string[];
}

/** With any other than `'applied'`, the layers and the notes have not changed. */
export type WjPdfNotesStatus =
  'applied' | 'no-document' | 'unknown-format' | 'newer-version' | 'other-document';

/** What `viewer.notes.apply()` did. */
export interface WjPdfNotesApplied {
  readonly status: WjPdfNotesStatus;
  /**
   * `'changed'`: the same document, with other contents or another number of pages. `null` when
   * there was nothing to compare.
   */
  readonly document: 'same' | 'changed' | 'other' | null;
  /** How many layers were applied. */
  readonly layers: number;
  /** How many notes were applied. */
  readonly notes: number;
  /** How many layers and notes were left out, because they are wrong or too many. */
  readonly skipped: number;
}
