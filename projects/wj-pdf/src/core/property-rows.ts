import type { WjPdfFileProperties } from './file-properties';
import type { WjPdfFileSignature } from './file-signatures';
import { paperOf } from './paper';
import { computed, type Signal } from './signals';
import type { WjPdfTexts } from './texts';

/** What the list uses of a viewer: only public members. */
export interface PropertiesViewer {
  readonly properties: Signal<WjPdfFileProperties | null>;
  readonly fileSignatures: Signal<readonly WjPdfFileSignature[] | null>;
  readonly page: Signal<number>;
  readonly pageCount: Signal<number>;
  pageSize(page: number): { readonly width: number; readonly height: number } | null;
}

/** A name and its value, both already written for the reader. */
export interface PropertyRow {
  readonly name: string;
  readonly value: string;
}

export interface SignatureRows {
  readonly id: string;
  readonly rows: readonly PropertyRow[];
}

/** From the largest. As the systems of the readers count, a kilobyte is 1,000 bytes. */
const UNITS = [
  ['gigabyte', 1e9],
  ['megabyte', 1e6],
  ['kilobyte', 1e3],
  ['byte', 1],
] as const;

/** What the file says of itself, in rows for the reader. What the file does not say has no row. */
export class PropertyRows {
  private readonly numbers: Intl.NumberFormat;
  private readonly dates: Intl.DateTimeFormat;

  constructor(
    private readonly viewer: Signal<PropertiesViewer>,
    private readonly texts: Signal<WjPdfTexts>,
    private readonly locale: string,
  ) {
    this.numbers = new Intl.NumberFormat(locale);
    this.dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  }

  readonly rows = computed(() => {
    const [texts, file] = [this.texts(), this.viewer().properties()];
    return present([
      [texts.fileTitle, file?.title],
      [texts.fileAuthor, file?.author],
      [texts.fileSubject, file?.subject],
      [texts.fileKeywords, file?.keywords],
      [texts.fileCreated, this.date(file?.created)],
      [texts.fileModified, this.date(file?.modified)],
      [texts.fileProgram, file?.program],
      [texts.fileProducer, file?.producer],
      [texts.fileVersion, file?.version],
      [texts.fileSize, file?.size ? this.size(file.size) : null],
      [texts.filePages, this.pages()],
      [texts.filePageSize, this.pageSize()],
      [texts.fileForm, file && this.answer(file.hasForm)],
      [texts.fileTags, file && this.answer(file.isTagged)],
    ]);
  });

  readonly signatures = computed((): readonly SignatureRows[] =>
    (this.viewer().fileSignatures() ?? []).map((signature) => ({
      id: signature.id,
      rows: this.rowsOf(signature),
    })),
  );

  /** The file says that it may have a signature, and there is none to show. */
  readonly isSignatureNotRead = computed(
    () =>
      this.viewer().properties()?.hasSignatures === true &&
      this.viewer().fileSignatures()?.length === 0,
  );

  private rowsOf(signature: WjPdfFileSignature): readonly PropertyRow[] {
    const texts = this.texts();
    return present([
      [texts.signerName, signature.name ?? '–'],
      [texts.signedAt, this.date(signature.date)],
      [texts.signatureReason, signature.reason],
      [texts.signatureLocation, signature.location],
      // "No" would read as a check that nobody did.
      [texts.changedAfter, signature.changedAfter ? texts.yes : null],
    ]);
  }

  private pages(): string | null {
    const count = this.viewer().pageCount();
    return count > 0 ? this.numbers.format(count) : null;
  }

  /** Of the page in use, as the reader sees it: the pages of a file can be of many sizes. */
  private pageSize(): string | null {
    const viewer = this.viewer();
    const size = viewer.pageCount() > 0 ? viewer.pageSize(viewer.page()) : null;
    if (!size) {
      return null;
    }
    const { width, height, name } = paperOf(size);
    return this.texts().pageSize(this.numbers.format(width), this.numbers.format(height), name);
  }

  private size(bytes: number): string {
    const [unit, one] = UNITS.find((it) => bytes >= it[1]) ?? ['byte', 1];
    const style = { style: 'unit', unit, maximumFractionDigits: 1 } as const;
    return new Intl.NumberFormat(this.locale, style).format(bytes / one);
  }

  private date(date: Date | null | undefined): string | null {
    return date ? this.dates.format(date) : null;
  }

  private answer(isSo: boolean): string {
    return isSo ? this.texts().yes : this.texts().no;
  }
}

function present(
  rows: readonly (readonly [string, string | null | undefined])[],
): readonly PropertyRow[] {
  return rows.flatMap(([name, value]) => (value ? [{ name, value }] : []));
}
