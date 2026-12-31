import type { HostNote } from './host-api';

/** A picture of one red pixel. */
export const RED =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==';

/** One of each kind, on the first page. */
export const NOTES: readonly HostNote[] = [
  {
    kind: 'highlight',
    page: 1,
    quads: [[60, 760, 200, 760, 60, 740, 200, 740]],
    text: 'the words under it',
  },
  { kind: 'text', page: 1, x: 60, y: 500, text: 'Hello' },
  { kind: 'drawing', page: 1, lines: [[60, 400, 200, 380, 60, 360]], comment: 'An arrow' },
  { kind: 'picture', page: 1, x: 60, y: 200, width: 100, height: 50, data: RED, alt: 'A stamp' },
];
