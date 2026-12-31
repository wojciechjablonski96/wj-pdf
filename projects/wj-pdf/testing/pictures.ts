/** A picture as the browser writes it: its left half is red, and the other one blue. */
export function pictureOf(type: string, width: number, height: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#ff0000';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#0000ff';
  context.fillRect(width / 2, 0, width, height);
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob!), `image/${type}`));
}

/** The same photo, which says that it must be turned by a quarter, as those of a phone do. */
export async function turned(jpeg: Blob): Promise<Blob> {
  const exif = [
    ...[0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0],
    // Highest byte first, one entry: the turn, a number of two bytes, 6.
    ...[0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1],
    ...[1, 18, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0],
  ];
  return new Blob([jpeg.slice(0, 2), new Uint8Array(exif), jpeg.slice(2)], { type: jpeg.type });
}
