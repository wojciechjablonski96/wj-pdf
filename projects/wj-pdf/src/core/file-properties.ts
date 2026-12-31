import { shortText } from './addresses';

/** What the file says of itself. Nobody checks it: whoever writes the file writes this too. */
export interface WjPdfFileProperties {
  readonly title: string | null;
  readonly author: string | null;
  readonly subject: string | null;
  readonly keywords: string | null;
  /** The program the document was written with. */
  readonly program: string | null;
  /** The one that made the PDF of it. */
  readonly producer: string | null;
  readonly created: Date | null;
  readonly modified: Date | null;
  /** The version of the format, such as `1.7`. */
  readonly version: string | null;
  /** In bytes. `null` while it is unknown. */
  readonly size: number | null;
  /** Any form, also one that is made only with XFA. */
  readonly hasForm: boolean;
  /** A signature, or a place for one: `fileSignatures` has those that are there. */
  readonly hasSignatures: boolean;
  /** Whether it has tags, which tell screen readers what is a title, a list or a table. */
  readonly isTagged: boolean;
}

/** What pdf.js reads in the file, where any value can be of any type. */
export interface FileMetadata {
  readonly info: object;
  /** The XMP. */
  readonly metadata: { get(name: string): unknown } | null;
  readonly contentLength: number | null;
  readonly hasStructTree: boolean;
}

/** Reads a date as the format writes it, such as `D:20240131`. */
export type ReadDate = (text: string) => Date | null;

/** In letters. A title is much shorter: this only stops a hostile file. */
const MAX_VALUE = 10_000;

/** The dates of the XMP. Without it the browser finds a date in almost any text. */
const ISO_DATE = /^\d{4}(-\d\d(-\d\d(T\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)?)?)?)?$/;

/** A value written in a file, on one line. `null` when nothing of it would be seen. */
export function toValue(value: unknown): string | null {
  return shortText(value, MAX_VALUE) || null;
}

export function toDate(value: unknown, read: ReadDate): Date | null {
  const date = typeof value === 'string' ? read(value.trim()) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

/** `null` when pdf.js could not read them: then all is as in a file that says nothing. */
export function toProperties(file: FileMetadata | null, readDate: ReadDate): WjPdfFileProperties {
  const info = (file?.info ?? {}) as Readonly<Record<string, unknown>>;
  const xmp = (name: string) => file?.metadata?.get(name);
  // In the XMP the titles in more languages come glued together: so it is the second choice.
  const text = (key: string, name: string) => toValue(info[key]) ?? toValue(joined(xmp(name)));
  const date = (key: string, name: string) =>
    toDate(info[key], readDate) ?? toDate(xmp(name), readIsoDate);

  return {
    title: text('Title', 'dc:title'),
    author: text('Author', 'dc:creator'),
    subject: text('Subject', 'dc:description'),
    keywords: text('Keywords', 'pdf:keywords'),
    program: text('Creator', 'xmp:creatortool'),
    producer: text('Producer', 'pdf:producer'),
    created: date('CreationDate', 'xmp:createdate'),
    modified: date('ModDate', 'xmp:modifydate'),
    version: toValue(info['PDFFormatVersion']),
    size: file?.contentLength || null,
    hasForm: info['IsAcroFormPresent'] === true || info['IsXFAPresent'] === true,
    hasSignatures: info['IsSignaturesPresent'] === true,
    isTagged: file?.hasStructTree === true,
  };
}

function readIsoDate(text: string): Date | null {
  return ISO_DATE.test(text) ? new Date(text) : null;
}

/** The authors are a list. */
function joined(value: unknown): unknown {
  return Array.isArray(value) ? value.filter((it) => toValue(it)).join(', ') : value;
}
