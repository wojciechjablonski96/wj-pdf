/** How the reader sees every page, in degrees clockwise, on top of the rotation written in the file. */
export type WjPdfRotation = 0 | 90 | 180 | 270;

/** The text of a page turned like this goes on upwards. The file turns its pages to be read. */
export function isUpwards(rotation: WjPdfRotation): boolean {
  return rotation >= 180;
}

/** An app without types can give anything: whole quarters are brought into range, the rest is 0. */
export function toRotation(degrees: number): WjPdfRotation {
  const turn = ((degrees % 360) + 360) % 360;
  return turn % 90 === 0 ? (turn as WjPdfRotation) : 0;
}
