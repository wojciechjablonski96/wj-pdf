import { MAX_ATTACHMENTS, toAttachments, type WjPdfAttachment } from './attachments';
import { withoutSecrets } from './errors';
import { toProperties, type FileMetadata, type WjPdfFileProperties } from './file-properties';
import { toFileSignatures, type WjPdfFileSignature } from './file-signatures';
import type { ReadyState } from './loader';
import { toPageLabels } from './page-labels';
import { linkedSignal, untracked, type Signal, type WritableSignal } from './signals';

/** In milliseconds. A viewer that nobody sees draws no page, and its app may still ask. */
const READING_WAIT = 2000;

/** What the details need of a document that is open. */
type OpenFile = Pick<ReadyState, 'document' | 'readDate'>;

export interface FileDetailsOptions {
  readonly file: Signal<OpenFile | null>;
  readonly warn?: (message: string) => void;
}

/**
 * What the file says beside its pages. It is read once for each document, by itself, when the reader
 * has a page to look at. What cannot be read is as in a file that does not have it.
 */
export class FileDetails {
  /** `null` until they are read, as all of these. */
  readonly properties: WritableSignal<WjPdfFileProperties | null>;
  readonly pageLabels: WritableSignal<readonly string[] | null>;
  readonly signatures: WritableSignal<readonly WjPdfFileSignature[] | null>;
  readonly attachments: WritableSignal<readonly WjPdfAttachment[] | null>;

  private asked: OpenFile | null = null;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(private readonly options: FileDetailsOptions) {
    this.properties = this.forEachFile<WjPdfFileProperties>();
    this.pageLabels = this.forEachFile<readonly string[]>();
    this.signatures = this.forEachFile<readonly WjPdfFileSignature[]>();
    this.attachments = this.forEachFile<readonly WjPdfAttachment[]>();
  }

  /** To call when the document changes. */
  update(): void {
    clearTimeout(this.timer);
    if (untracked(this.options.file)) {
      this.timer = setTimeout(() => this.read(), READING_WAIT);
    }
  }

  /** Reads them, if nobody did it yet. */
  read(): void {
    clearTimeout(this.timer);
    const file = untracked(this.options.file);
    if (file && file !== this.asked) {
      this.asked = file;
      void this.readLabels(file);
      void this.readProperties(file);
      void this.readAttachments(file);
    }
  }

  private async readLabels(file: OpenFile): Promise<void> {
    const { document } = file;
    const labels = await this.ask(file, 'names of the pages', () => document.getPageLabels());
    if (this.isOpen(file)) {
      this.pageLabels.set(toPageLabels(labels, document.numPages));
    }
  }

  private async readAttachments(file: OpenFile): Promise<void> {
    const found = await this.ask(file, 'attachments', () => file.document.getAttachments());
    if (this.isOpen(file)) {
      if (found && found.size > MAX_ATTACHMENTS) {
        this.options.warn?.(
          `The document has more than ${MAX_ATTACHMENTS} attachments: the others are not in the list.`,
        );
      }
      this.attachments.set(toAttachments(found));
    }
  }

  private async readProperties(file: OpenFile): Promise<void> {
    const { document, readDate } = file;
    const metadata = await this.ask(file, 'properties', () => document.getMetadata());
    if (!this.isOpen(file)) {
      return;
    }
    const properties = toProperties(metadata as FileMetadata | null, readDate);
    this.properties.set(properties);
    void this.readSize(file);
    const signatures = properties.hasSignatures
      ? await this.ask(file, 'signatures', () => document.getSignatures())
      : null;
    if (this.isOpen(file)) {
      this.signatures.set(toFileSignatures(signatures, readDate));
    }
  }

  /** The one of the server can be that of a compressed answer. The real one comes with the whole file. */
  private async readSize(file: OpenFile): Promise<void> {
    const info = await this.ask(file, 'size', () => file.document.getDownloadInfo());
    if (info && this.isOpen(file)) {
      this.properties.update((known) => known && { ...known, size: info.length });
    }
  }

  /** Each question fails alone. `null` when it does. */
  private async ask<T>(
    file: OpenFile,
    what: string,
    question: () => Promise<T>,
  ): Promise<T | null> {
    try {
      return await question();
    } catch (cause) {
      if (this.isOpen(file)) {
        const reason = String(withoutSecrets(cause));
        this.options.warn?.(`The ${what} of the document cannot be read: ${reason}`);
      }
      return null;
    }
  }

  private isOpen(file: OpenFile): boolean {
    return untracked(this.options.file) === file;
  }

  private forEachFile<T>(): WritableSignal<T | null> {
    return linkedSignal<OpenFile | null, T | null>({
      source: this.options.file,
      computation: () => null,
    });
  }
}
