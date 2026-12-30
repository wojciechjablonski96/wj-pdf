/** A PDF of these objects, numbered from 1, where the first one is the catalog. For files that no library writes. */
function rawPdf(objects: readonly string[]): Uint8Array {
  let text = '%PDF-1.7\n';
  const entries = objects.map((object, index) => {
    const start = String(text.length).padStart(10, '0');
    text += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return `${start} 00000 n \n`;
  });
  const size = objects.length + 1;
  const table = `xref\n0 ${size}\n0000000000 65535 f \n${entries.join('')}`;
  const trailer = `trailer\n<</Size ${size}/Root 1 0 R>>\nstartxref\n${text.length}\n%%EOF`;
  return new TextEncoder().encode(text + table + trailer);
}

/** Says that it has `count` pages, and pdf.js believes it. It has two. */
export function falseCount(count: number): Uint8Array {
  return rawPdf([
    '<</Type/Catalog/Pages 2 0 R>>',
    `<</Type/Pages/Count ${count}/Kids[3 0 R 5 0 R]>>`,
    `<</Type/Pages/Parent 2 0 R/Count ${count - 1}/Kids[4 0 R]>>`,
    '<</Type/Page/Parent 3 0 R/MediaBox[0 0 600 450]>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 450]>>',
  ]);
}

/** Empty pages of these widths and heights, in points, and what else the file says of each of them. */
export function emptyPages(
  sizes: readonly (readonly [string | number, string | number])[],
  more = '',
) {
  const pages = sizes.map((_, index) => `${index + 3} 0 R`).join(' ');
  return rawPdf([
    '<</Type/Catalog/Pages 2 0 R>>',
    `<</Type/Pages/Count ${sizes.length}/Kids[${pages}]>>`,
    ...sizes.map(
      ([width, height]) => `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${width} ${height}]${more}>>`,
    ),
  ]);
}

/** Pages of 600 by 800 points, each with these lines: what to write, and the `Tm` of its place. */
export function textPages(pages: readonly (readonly (readonly [string, string])[])[], more = '') {
  const kids = pages.map((_, index) => `${4 + index * 2} 0 R`).join(' ');
  return rawPdf([
    '<</Type/Catalog/Pages 2 0 R>>',
    `<</Type/Pages/Count ${pages.length}/Kids[${kids}]>>`,
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
    ...pages.flatMap((lines, index) => {
      const draw = lines
        .map(([text, place]) => `BT /F 1 Tf ${place} Tm (${text}) Tj ET`)
        .join('\n');
      return [
        `<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Contents ${5 + index * 2} 0 R` +
          `/Resources<</Font<</F 3 0 R>>>>${more}>>`,
        `<</Length ${draw.length}>>\nstream\n${draw}\nendstream`,
      ];
    }),
  ]);
}

/** A page covered by a black image that declares these pixels, and has the data of a few of them. */
export function blackImage(width: number, height: number): Uint8Array {
  const [draw, data] = ['600 0 0 450 0 0 cm /I Do', '00>'];
  return rawPdf([
    '<</Type/Catalog/Pages 2 0 R>>',
    '<</Type/Pages/Count 1/Kids[3 0 R]>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 450]/Contents 4 0 R/Resources<</XObject<</I 5 0 R>>>>>>',
    `<</Length ${draw.length}>>\nstream\n${draw}\nendstream`,
    `<</Type/XObject/Subtype/Image/Width ${width}/Height ${height}/ColorSpace/DeviceGray` +
      `/BitsPerComponent 1/Filter/ASCIIHexDecode/Length ${data.length}>>\nstream\n${data}\nendstream`,
  ]);
}
