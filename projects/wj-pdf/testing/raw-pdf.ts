/** A PDF of these objects, numbered from 1, where the first one is the catalog. For files that no library writes. */
function rawPdf(objects: readonly string[], more = ''): Uint8Array {
  let text = '%PDF-1.7\n';
  const entries = objects.map((object, index) => {
    const start = String(text.length).padStart(10, '0');
    text += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return `${start} 00000 n \n`;
  });
  const size = objects.length + 1;
  const table = `xref\n0 ${size}\n0000000000 65535 f \n${entries.join('')}`;
  const trailer = `trailer\n<</Size ${size}/Root 1 0 R${more}>>\nstartxref\n${text.length}\n%%EOF`;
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

/**
 * Four A4 pages with the names "i", "ii", "A-1" and "A-1", a title, a date, and a place for a signature:
 * empty, or with a signature that nobody made, and that covers the whole file.
 */
export function detailedPages(isSigned = false): Uint8Array {
  const page = '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>';
  const write = (range: string) =>
    rawPdf(
      [
        '<</Type/Catalog/Pages 2 0 R/AcroForm<</SigFlags 3/Fields[8 0 R]>>' +
          '/PageLabels<</Nums[0<</S/r>>2<</S/D/P(A-)>>3<</S/D/P(A-)>>]>>>>',
        '<</Type/Pages/Count 4/Kids[3 0 R 4 0 R 5 0 R 6 0 R]>>',
        ...[page, page, page, page],
        '<</Title(A small file)/CreationDate(D:20240131120000Z)>>',
        `<</FT/Sig/T(One)${isSigned ? '/V 9 0 R' : ''}>>`,
        '<</Type/Sig/Filter/Adobe.PPKLite/SubFilter/adbe.pkcs7.detached/Name(Jane)/Reason(I agree)' +
          `/ByteRange[${range}]/Contents<3000>>>`,
      ],
      '/Info 7 0 R',
    );
  const empty = '0 0000 0000 0000';
  const text = new TextDecoder().decode(write(empty));
  // All the file but the signature itself.
  const start = text.indexOf('<3000>');
  const end = start + '<3000>'.length;
  const range = [start, end, text.length - end].map((each) => String(each).padStart(4, '0'));
  return write(`0 ${range.join(' ')}`);
}

/** A file inside a PDF: its key, then what the file writes of it. */
export interface RawAttachment {
  readonly key: string;
  readonly name?: string;
  readonly description?: string;
  /** Without it the file has only its name. */
  readonly text?: string;
}

/** An empty page, and these files in it. With `isLocked` only they need a password, which nobody knows. */
export function attachedFiles(files: readonly RawAttachment[], isLocked = false): Uint8Array {
  const first = 5;
  const names = files.map(({ key }, i) => `(${key})${first + i * 2} 0 R`).join('');
  const unknown = '7'.repeat(64);
  return rawPdf(
    [
      `<</Type/Catalog/Pages 2 0 R/Names<</EmbeddedFiles<</Names[${names}]>>>>>>`,
      '<</Type/Pages/Count 1/Kids[3 0 R]>>',
      '<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 450]>>',
      '<</Filter/Standard/V 4/R 4/Length 128/P -4/StmF/Identity/StrF/Identity/EFF/StdCF' +
        `/CF<</StdCF<</CFM/AESV2/AuthEvent/EFOpen/Length 16>>>>/O<${unknown}>/U<${unknown}>>>`,
      ...files.flatMap(({ name, description, text }, i) => [
        `<</Type/Filespec${name === undefined ? '' : `/F(${name})`}` +
          `${description === undefined ? '' : `/Desc(${description})`}` +
          `${text === undefined ? '' : `/EF<</F ${first + i * 2 + 1} 0 R>>`}>>`,
        `<</Type/EmbeddedFile/Length ${text?.length ?? 0}>>\nstream\n${text ?? ''}\nendstream`,
      ]),
    ],
    isLocked ? '/Encrypt 4 0 R/ID[<00><00>]' : '',
  );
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

/** An entry of an outline: it goes to a page, from 1, or to an address, or nowhere. */
export interface RawEntry {
  readonly title: string;
  readonly page?: number;
  readonly url?: string;
  readonly open?: boolean;
  readonly children?: readonly RawEntry[];
}

/** So many empty pages of 600 by 800 points, and an outline. */
export function outlinePages(count: number, entries: readonly RawEntry[]): Uint8Array {
  const pages = Array.from({ length: count }, (_, index) => `${index + 3} 0 R`);
  // The number of the outline itself. Its entries come after it.
  const root = count + 3;
  const objects: string[] = [];
  const write = (siblings: readonly RawEntry[], parent: number): readonly number[] => {
    const numbers = siblings.map(() => root + objects.push(''));
    siblings.forEach(({ title, page, url, open, children = [] }, index) => {
      const own = numbers[index];
      const below = write(children, own);
      objects[own - root - 1] = [
        `<</Title(${title})/Parent ${parent} 0 R`,
        index > 0 ? `/Prev ${numbers[index - 1]} 0 R` : '',
        index < siblings.length - 1 ? `/Next ${numbers[index + 1]} 0 R` : '',
        page ? `/Dest[${page + 2} 0 R/XYZ 0 800 0]` : '',
        url ? `/A<</S/URI/URI(${url})>>` : '',
        below.length > 0 ? `/First ${below[0]} 0 R/Last ${below.at(-1)} 0 R` : '',
        `/Count ${open ? below.length : -below.length}>>`,
      ].join('');
    });
    return numbers;
  };
  const first = write(entries, root);
  return rawPdf([
    `<</Type/Catalog/Pages 2 0 R/Outlines ${root} 0 R>>`,
    `<</Type/Pages/Count ${count}/Kids[${pages.join(' ')}]>>`,
    ...pages.map(() => '<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]>>'),
    `<</Type/Outlines/First ${first[0]} 0 R/Last ${first.at(-1)} 0 R/Count ${first.length}>>`,
    ...objects,
  ]);
}

/** A layer of a page, with a square of 100 points of a colour like `1 0 0`. */
export interface RawLayer {
  readonly name?: string;
  /** Black, when it is not said. */
  readonly color?: string;
  readonly isHidden?: boolean;
  /** Whether it is on the paper, when the file says it. */
  readonly isPrinted?: boolean;
}

/**
 * A page with a square for each layer, one beside the other. In what the file says of them, `order` and
 * `groups` (each shows one at a time), the layers are the objects from number 5: `5 0 R`, `6 0 R`.
 */
export function layeredPage(
  layers: readonly RawLayer[],
  { order = '', groups = '' }: { readonly order?: string; readonly groups?: string } = {},
): Uint8Array {
  const all = layers.map((_, index) => `${5 + index} 0 R`);
  const hidden = all.filter((_, index) => layers[index].isHidden);
  const names = all.map((layer, index) => `/L${index} ${layer}`);
  const draw = layers
    .map(
      ({ color = '0 0 0' }, index) =>
        `/OC /L${index} BDC ${color} rg ${index * 100} 0 100 100 re f EMC`,
    )
    .join('\n');
  const usage = (isPrinted: boolean) =>
    `/Usage<</Print<</PrintState/${isPrinted ? 'ON' : 'OFF'}>>>>`;
  return rawPdf([
    `<</Type/Catalog/Pages 2 0 R/OCProperties<</OCGs[${all.join(' ')}]/D<</OFF[${hidden.join(' ')}]` +
      `${order && `/Order[${order}]`}${groups && `/RBGroups[${groups}]`}>>>>>>`,
    '<</Type/Pages/Count 1/Kids[3 0 R]>>',
    `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${layers.length * 100} 100]/Contents 4 0 R` +
      `/Resources<</Properties<<${names.join('')}>>>>>>`,
    `<</Length ${draw.length}>>\nstream\n${draw}\nendstream`,
    ...layers.map(
      ({ name, isPrinted }) =>
        `<</Type/OCG${name === undefined ? '' : `/Name(${name})`}` +
        `${isPrinted === undefined ? '' : usage(isPrinted)}>>`,
    ),
  ]);
}
