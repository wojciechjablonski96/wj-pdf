import type { WjPdfNewNote, WjPdfNoteLayer } from '../src/core/note-types';

const NOW = '2026-12-31T10:00:00.000Z';

export const LINE = [10, 720, 110, 720, 10, 700, 110, 700];

/** One of each kind, with all that it needs and nothing more. */
export const NEW: {
  readonly [K in WjPdfNewNote['kind']]: Extract<WjPdfNewNote, { readonly kind: K }>;
} = {
  highlight: { kind: 'highlight', page: 1, quads: [LINE], text: 'words' },
  text: { kind: 'text', page: 1, x: 10, y: 20, text: 'Hello' },
  drawing: { kind: 'drawing', page: 2, lines: [[1, 2, 3, 4]] },
  picture: {
    kind: 'picture',
    page: 3,
    x: 0,
    y: 0,
    width: 10,
    height: 20,
    data: 'data:image/png;base64,iVBORw0KGgo=',
  },
};

const STYLE = {
  highlight: { color: '#ffdd57', opacity: 1 },
  text: { color: '#000000', size: 14, rotation: 0 },
  drawing: { color: '#e03131', opacity: 1, thickness: 2 },
  picture: { rotation: 0 },
};

/** A whole note as it is saved, with these members in the place of the good ones. */
export function savedNote(kind: keyof typeof NEW = 'text', members: object = {}): object {
  return {
    ...{ id: kind, layer: 'l', created: NOW, changed: NOW },
    ...STYLE[kind],
    ...NEW[kind],
    ...members,
  };
}

export function savedLayer(members: object = {}): WjPdfNoteLayer {
  return { id: 'l', name: 'Layer', visible: true, access: 'open', ...members };
}
