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

/** One page of this width and height, in points. */
export function onePage(width: string, height: string): Uint8Array {
  return rawPdf([
    '<</Type/Catalog/Pages 2 0 R>>',
    '<</Type/Pages/Count 1/Kids[3 0 R]>>',
    `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${width} ${height}]>>`,
  ]);
}
