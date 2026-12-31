/**
 * Why a document could not be opened or printed, or its file or an attachment could not be given:
 * - `network`: the file, or code of the library, did not arrive, or not all of it; `httpStatus` says more when the server answered;
 * - `invalid`: the file is not a PDF, or it is damaged;
 * - `password`: the attachment needs a password, which the viewer does not ask for;
 * - `version`: the files of pdf.js that the app serves are of another version;
 * - `unknown`: `cause` has the error of pdf.js or of the browser.
 */
export type WjPdfErrorKind = 'network' | 'invalid' | 'password' | 'version' | 'unknown';

/**
 * Made by the viewer only: an app reads it, and may use `instanceof`. An app may also record it: the
 * addresses in `message` and `cause` have no query, fragment, user name or password.
 */
export class WjPdfError extends Error {
  override readonly name = 'WjPdfError';

  constructor(
    readonly kind: WjPdfErrorKind,
    cause: unknown,
    readonly httpStatus?: number,
  ) {
    const safe = withoutSecrets(cause);
    super(messageOf(safe), { cause: safe });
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
  if (name === 'PasswordException') {
    return new WjPdfError('password', cause);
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

/** An address: what comes before the host, then the host and the path, then the query and the fragment. */
const ADDRESS = /((?:\b[a-z][a-z\d+.-]{0,20}:)?\/\/)(?:[^\s"/?#]*@)?([^\s"?#]*)(?:[?#][^\s"]*)?/gi;

/**
 * The same error, or a copy when a text in it has an address with a query, a fragment, a user name
 * or a password: they can be the key to a private document, and apps record their errors.
 */
export function withoutSecrets(cause: unknown): unknown {
  if (typeof cause === 'string') {
    return cause.replace(ADDRESS, '$1$2');
  }
  if (!(cause instanceof Error)) {
    return cause;
  }
  const { name, message, stack } = cause;
  const texts = Object.entries({ ...cause, name, message, cause: cause.cause });
  const clean = texts.map(([key, value]) => [key, withoutSecrets(value)] as const);
  if (clean.every(([, value], index) => value === texts[index][1])) {
    return cause;
  }
  const copy = Object.assign(new Error(), Object.fromEntries(clean));
  // The properties of a `DOMException` throw when they are read from an object that is only like one.
  if (!(cause instanceof DOMException)) {
    Object.setPrototypeOf(copy, Object.getPrototypeOf(cause));
  }
  // Some browsers begin it with the message. The addresses of the scripts stay as they are.
  copy.stack = stack?.replaceAll(message, () => copy.message);
  return copy;
}
