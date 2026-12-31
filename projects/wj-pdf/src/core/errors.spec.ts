import { isWorkerMissing, toError, withoutSecrets } from './errors';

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

  it('tells that a password is needed', () => {
    expect(toError(named('PasswordException', 'No password given')).kind).toBe('password');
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

  it('does not keep the secrets of an address, in the message or in the cause', () => {
    const message =
      'Unexpected server response (403) while retrieving PDF "https://a.b/c.pdf?token=s3cret".';
    const error = toError(named('ResponseException', message, { status: 403, missing: false }));
    const clean = 'Unexpected server response (403) while retrieving PDF "https://a.b/c.pdf".';
    expect(error).toMatchObject({ kind: 'network', httpStatus: 403, message: clean });
    expect(error.cause).toBeInstanceOf(Error);
    expect(error.cause).toMatchObject({
      name: 'ResponseException',
      message: clean,
      status: 403,
      missing: false,
    });
    expect(`${error.stack} ${(error.cause as Error).stack}`).not.toContain('s3cret');
  });
});

describe('withoutSecrets', () => {
  it.each([
    ['"https://a.b/c.pdf?token=1&x=2#page=3"', '"https://a.b/c.pdf"'],
    ['"https://a.b/c.pdf#key=1"', '"https://a.b/c.pdf"'],
    ['"https://a.b?token=1"', '"https://a.b"'],
    ["of https://a.b/c.pdf?name='x'&token=1 failed", 'of https://a.b/c.pdf failed'],
    ['https://me:pass@a.b/c.pdf', 'https://a.b/c.pdf'],
    ['https://me:p@ss@a.b/c.pdf', 'https://a.b/c.pdf'],
    ['//[bad?token=1 is not a valid URL.', '//[bad is not a valid URL.'],
    ['"https://a.b/1?t=1" and "https://a.b/2?t=2"', '"https://a.b/1" and "https://a.b/2"'],
    ['"https://a.b/me@home.pdf"', '"https://a.b/me@home.pdf"'],
    ['What is this? #1', 'What is this? #1'],
  ])('leaves the path of an address: %s', (text, clean) => {
    expect(withoutSecrets(text)).toBe(clean);
  });

  it('cleans all the texts of an error, as the details that pdf.js adds', () => {
    const text = 'TypeError: "https://a.b/c.pdf?token=1"';
    const error = withoutSecrets(named('UnknownErrorException', text, { details: text }));
    expect(error).toMatchObject({
      name: 'UnknownErrorException',
      message: 'TypeError: "https://a.b/c.pdf"',
      details: 'TypeError: "https://a.b/c.pdf"',
    });
  });

  it('keeps the class and the stack of the error, without the secrets of its message', () => {
    const cause = new TypeError('Failed: "https://a.b/c.pdf?token=1"');
    cause.stack = `TypeError: ${cause.message}\n at https://a.b/main.js?v=2:3:4`;
    const clean = withoutSecrets(cause);
    expect(clean).toBeInstanceOf(TypeError);
    expect(clean).toMatchObject({
      name: 'TypeError',
      stack: 'TypeError: Failed: "https://a.b/c.pdf"\n at https://a.b/main.js?v=2:3:4',
    });
  });

  it('cleans the cause of the error too', () => {
    const inner = new Error('Failed: "https://a.b/c.pdf?token=1"');
    expect(withoutSecrets(new Error('No page', { cause: inner }))).toMatchObject({
      message: 'No page',
      cause: { message: 'Failed: "https://a.b/c.pdf"' },
    });
  });

  it('gives an error that can be read, for one of the browser', () => {
    const cause = new DOMException('Failed: "https://a.b/c.pdf?token=1"', 'NetworkError');
    const clean = withoutSecrets(cause) as DOMException;
    expect(clean).toMatchObject({ name: 'NetworkError', message: 'Failed: "https://a.b/c.pdf"' });
    expect(() => clean.code).not.toThrow();
  });

  it.each([new Error('nothing to hide'), null, undefined, 7])('leaves the rest: %s', (cause) => {
    expect(withoutSecrets(cause)).toBe(cause);
  });

  it('is quick with a long text', () => {
    const start = performance.now();
    withoutSecrets(`${'a'.repeat(100_000)} ${'//a@'.repeat(50_000)}`);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
