import { isWorkerMissing, toError } from './errors';

/** An error with the name that pdf.js gives it. */
function named(name: string, message = '', more: object = {}): Error {
  return Object.assign(new Error(message), { name }, more);
}

describe('toError', () => {
  it('keeps the cause and its message', () => {
    const cause = named('InvalidPDFException', 'Invalid PDF structure.');
    const error = toError(cause);
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ kind: 'invalid', cause, message: cause.message });
  });

  it('gives the status of the answer', () => {
    const error = toError(named('ResponseException', '', { status: 404 }));
    expect(error).toMatchObject({ kind: 'network', httpStatus: 404 });
  });

  it('gives no status when there was no answer', () => {
    const error = toError(named('ResponseException', '', { status: 0 }));
    expect(error).toMatchObject({ kind: 'network', httpStatus: undefined });
  });

  it('recognises files of pdf.js of another version', () => {
    const message = 'The API version "6.5.438" does not match the Worker version "6.0.0".';
    expect(toError(named('UnknownErrorException', message), true).kind).toBe('version');
  });

  it.each([
    'Failed to fetch',
    'network error',
    'NetworkError when attempting to fetch resource.',
    'Error in input stream',
    'Load failed',
    'The network connection was lost.',
  ])('recognises a connection that drops: %s', (message) => {
    expect(toError(named('UnknownErrorException', message)).kind).toBe('network');
  });

  it('takes any other error for a network one only before the first byte', () => {
    const cause = named('UnknownErrorException', 'Connessione persa');
    expect(toError(cause, true).kind).toBe('network');
    expect(toError(cause, false).kind).toBe('unknown');
  });

  it('does not take a missing worker for a missing document', () => {
    const cause = new Error('Setting up fake worker failed: "Failed to fetch".');
    expect(isWorkerMissing(cause)).toBe(true);
    expect(toError(cause, true).kind).toBe('unknown');
  });

  it.each([null, undefined, 'text', 7])('accepts what is not an error: %s', (cause) => {
    expect(toError(cause)).toMatchObject({ kind: 'unknown', message: String(cause), cause });
  });
});
