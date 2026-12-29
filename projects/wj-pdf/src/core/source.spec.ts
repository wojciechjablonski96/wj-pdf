import type { WjPdfSource } from './loader';
import { isSameSource } from './source';

const BYTES = new Uint8Array([1, 2]);
const ADDRESS = new URL('a.pdf', document.baseURI);

describe('isSameSource, the same', () => {
  it.each<[string, WjPdfSource | null, WjPdfSource | null]>([
    ['nothing', null, null],
    ['the same address', 'a.pdf', 'a.pdf'],
    ['a relative and an absolute address', 'a.pdf', ADDRESS.href],
    ['an address and a URL', 'a.pdf', ADDRESS],
    ['two URLs', ADDRESS, new URL(ADDRESS)],
    ['an address and a request', 'a.pdf', { url: 'a.pdf' }],
    ['no headers and empty ones', { url: 'a.pdf' }, { url: 'a.pdf', headers: {} }],
    ['no cookies and none asked', { url: 'a.pdf' }, { url: 'a.pdf', withCredentials: false }],
    [
      'headers in another order',
      { url: 'a.pdf', headers: { a: '1', b: '2' } },
      { url: 'a.pdf', headers: { b: '2', a: '1' } },
    ],
    ['the same bytes', BYTES, BYTES],
    ['an address that is not valid', 'http://', 'http://'],
  ])('%s', (_, a, b) => {
    expect(isSameSource(a, b)).toBe(true);
    expect(isSameSource(b, a)).toBe(true);
  });
});

describe('isSameSource, another one', () => {
  it.each<[string, WjPdfSource | null, WjPdfSource | null]>([
    ['nothing and an address', null, 'a.pdf'],
    ['nothing and bytes', null, BYTES],
    ['another address', 'a.pdf', 'b.pdf'],
    ['another query', 'a.pdf', 'a.pdf?v=2'],
    [
      'another header',
      { url: 'a.pdf', headers: { a: '1' } },
      { url: 'a.pdf', headers: { a: '2' } },
    ],
    ['a header more', { url: 'a.pdf', headers: { a: '1' } }, 'a.pdf'],
    ['cookies', { url: 'a.pdf', withCredentials: true }, 'a.pdf'],
    ['bytes with the same content', BYTES, new Uint8Array(BYTES)],
    ['bytes and an address', BYTES, 'a.pdf'],
    ['an address that is not valid', 'http://', 'a.pdf'],
  ])('%s', (_, a, b) => {
    expect(isSameSource(a, b)).toBe(false);
    expect(isSameSource(b, a)).toBe(false);
  });
});
