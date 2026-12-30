import { toError, WjPdfError } from './errors';
import type { ReadyState, WjPdfSource } from './loader';
import { absoluteUrl } from './source';
import { startTimeLimit } from './time-limit';

/** A connection that drops is not told by pdf.js: only nothing arriving any more shows it. */
const SILENCE = 30_000;

const NAME = 'document.pdf';

/** What a name must not have: folders, and letters that are not seen or that change the order of others. */
const UNSAFE = /[/\\\p{Cc}\p{Bidi_Control}]/u;

/** The part of an open document that the bytes of its file come from. */
export interface OpenFile extends Pick<ReadyState, 'closed' | 'onArrival'> {
  readonly document: Pick<ReadyState['document'], 'getData' | 'getDownloadInfo'>;
}

/**
 * The bytes of the file, as it was opened, or `null` when the document is closed before they are
 * all here. The file is not asked for again: the bytes come from the document that is open.
 */
export function dataOf({ document: pdf, closed, onArrival }: OpenFile): Promise<Uint8Array | null> {
  return new Promise((resolve, reject) => {
    if (closed.aborted) {
      resolve(null);
      return;
    }
    let isOver = false;
    let stopLimit: () => void = () => undefined;
    const waitForMore = () => {
      stopLimit();
      stopLimit = startTimeLimit(SILENCE, () => {
        end(() => reject(new WjPdfError('network', new Error('The file stopped arriving.'))));
      });
    };
    const stopListening = onArrival(waitForMore);
    const stopWaiting = () => {
      stopListening();
      stopLimit();
    };
    const end = (settle: () => void) => {
      if (!isOver) {
        isOver = true;
        stopWaiting();
        closed.removeEventListener('abort', giveUp);
        settle();
      }
    };
    const giveUp = () => end(() => resolve(null));
    closed.addEventListener('abort', giveUp);
    waitForMore();

    const read = async () => {
      // Asking for the bytes of a file that is still arriving would send most of it twice.
      await pdf.getDownloadInfo();
      stopWaiting();
      if (!isOver) {
        const data = await pdf.getData();
        end(() => resolve(data));
      }
    };
    read().catch((cause: unknown) => end(() => reject(toError(cause))));
  });
}

/**
 * The name to save a file with: the one in its address, when it is the name of a PDF. Never the
 * query, which can have a key or a signature in it.
 */
export function fileNameOf(source: WjPdfSource | null): string {
  if (!source || source instanceof Uint8Array) {
    return NAME;
  }
  const url = typeof source === 'string' || source instanceof URL ? source : source.url;
  try {
    const path = new URL(absoluteUrl(url)).pathname;
    const name = decodeURIComponent(path.slice(path.lastIndexOf('/') + 1));
    return /.\.pdf$/i.test(name) && !UNSAFE.test(name) ? name : NAME;
  } catch {
    return NAME;
  }
}
