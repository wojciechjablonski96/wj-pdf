/**
 * Why a document could not be opened, or its file could not be given:
 * - `network`: the file did not arrive, or not all of it; `httpStatus` says more when the server answered;
 * - `invalid`: the file is not a PDF, or it is damaged;
 * - `version`: the files of pdf.js that the app serves are of another version;
 * - `unknown`: `cause` has the error of pdf.js.
 */
export type WjPdfErrorKind = 'network' | 'invalid' | 'version' | 'unknown';

/** Made by the viewer only: an app reads it, and may use `instanceof`. */
export class WjPdfError extends Error {
  override readonly name = 'WjPdfError';

  constructor(
    readonly kind: WjPdfErrorKind,
    cause: unknown,
    readonly httpStatus?: number,
  ) {
    super(messageOf(cause), { cause });
  }
}

/** What the browsers say, in English, when a connection drops. Safari translates some of them. */
const CONNECTION_LOST =
  /failed to fetch|network ?error|error in input stream|load failed|connection was lost/i;

/**
 * Makes an error of ours from one of pdf.js, which are told apart by their name. A failed request
 * has no name of its own: it is recognised because we were still waiting for the first byte, or by
 * its text.
 */
export function toError(cause: unknown, isWaiting = false): WjPdfError {
  if (cause instanceof WjPdfError) {
    return cause;
  }
  const { name, status } = Object(cause) as { name?: string; status?: number };
  const message = messageOf(cause);
  if (name === 'ResponseException') {
    // 0 is not an answer of a server.
    return new WjPdfError('network', cause, status || undefined);
  }
  if (name === 'InvalidPDFException') {
    return new WjPdfError('invalid', cause);
  }
  if (message.includes('does not match the Worker version')) {
    return new WjPdfError('version', cause);
  }
  const isNetwork = !isWorkerMissing(cause) && (isWaiting || CONNECTION_LOST.test(message));
  return new WjPdfError(isNetwork ? 'network' : 'unknown', cause);
}

/** The parsing worker did not start, neither as a worker nor on the main thread. */
export function isWorkerMissing(cause: unknown): boolean {
  return messageOf(cause).startsWith('Setting up fake worker failed');
}

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
