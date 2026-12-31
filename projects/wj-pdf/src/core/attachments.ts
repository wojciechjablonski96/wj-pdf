import { toError } from './errors';
import { toValue } from './file-properties';
import type { ReadyState } from './loader';
import { safeFileName } from './safe-name';
import { saveFile } from './save-file';
import { unlessAborted } from './unless-aborted';

/** A file that is inside the document. */
export interface WjPdfAttachment {
  /** Good only for this file. */
  readonly id: string;
  /** The name that `downloadAttachment()` saves it with. */
  readonly name: string;
  readonly description: string | null;
}

/** What the attachments need of a document that is open. */
export interface FileWithAttachments extends Pick<ReadyState, 'closed'> {
  readonly document: Pick<ReadyState['document'], 'getAttachments' | 'getAttachmentContent'>;
}

/** What pdf.js says of an attachment, where any value can be missing. */
interface RawAttachment {
  /** The other name, `filename`, is "unnamed" when there is none. */
  readonly rawFilename?: unknown;
  readonly description?: unknown;
}

/** Those after so many are left out of the list: a file can have any number. */
export const MAX_ATTACHMENTS = 20_000;

/** When the file gives no name, or one with nothing to see. */
const NO_NAME = 'attachment';

export function toAttachments(
  attachments: ReadonlyMap<string, object> | null,
): readonly WjPdfAttachment[] {
  const first = [...(attachments ?? [])].slice(0, MAX_ATTACHMENTS);
  return first.map(([id, raw]: [string, RawAttachment]) => ({
    id,
    name: nameOf(raw),
    description: toValue(raw.description),
  }));
}

function nameOf({ rawFilename }: RawAttachment): string {
  return safeFileName(rawFilename) || NO_NAME;
}

interface Running {
  readonly file: FileWithAttachments;
  readonly id: string;
  readonly result: Promise<boolean>;
}

/** Gives the files that are inside a document. */
export class Attachments {
  private running: readonly Running[] = [];

  /**
   * The bytes of an attachment. `null` when the document does not have it, when the file has only its
   * name, and when the document is closed meanwhile.
   */
  async read(file: FileWithAttachments, id: string): Promise<Uint8Array | null> {
    return (await this.find(file, id))?.data ?? null;
  }

  /** Gives it to the reader. Resolves to whether it did. While it is on its way, asking again changes nothing. */
  download(file: FileWithAttachments, id: string, name?: string): Promise<boolean> {
    const same = this.running.find((one) => one.file === file && one.id === id);
    if (same) {
      return same.result;
    }
    const result = this.give(file, id, name).finally(() => {
      this.running = this.running.filter((one) => one !== running);
    });
    const running: Running = { file, id, result };
    this.running = [...this.running, running];
    return result;
  }

  private async give(file: FileWithAttachments, id: string, name?: string): Promise<boolean> {
    const found = await this.find(file, id);
    if (found) {
      // Never its real type: a browser could open it, instead of saving it.
      saveFile(found.data, name ?? found.name, 'application/octet-stream');
    }
    return found !== null;
  }

  private async find({ document, closed }: FileWithAttachments, id: string) {
    try {
      // pdf.js would also give what is attached to a note on a page, which is not in our list.
      const raw = (await unlessAborted(closed, document.getAttachments()))?.get(id);
      const data = raw ? await unlessAborted(closed, document.getAttachmentContent(id)) : null;
      return raw && data ? { name: nameOf(raw), data } : null;
    } catch (cause) {
      if (closed.aborted) {
        return null;
      }
      throw toError(cause);
    }
  }
}
