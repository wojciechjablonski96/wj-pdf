import type { WjPdfRequest, WjPdfSource } from './loader';

/** Like every other address in the page, from `<base href>`; pdf.js would ignore it. */
export function absoluteUrl(url: string | URL): string {
  return new URL(url, document.baseURI).href;
}

/** The source as it is now: the app may change its object later. Bytes are not copied. */
export function copyOf(source: WjPdfSource | null): WjPdfSource | null {
  if (!source || source instanceof Uint8Array) {
    return source;
  }
  const { url, headers, withCredentials } = requestOf(source);
  return { url: String(url), headers: { ...headers }, withCredentials };
}

/**
 * Whether two sources ask for the same file in the same way. The app may make a new object at each
 * render: only its content counts. Bytes are not read, because they can be many megabytes.
 */
export function isSameSource(a: WjPdfSource | null, b: WjPdfSource | null): boolean {
  if (a === b) {
    return true;
  }
  if (!a || !b || a instanceof Uint8Array || b instanceof Uint8Array) {
    return false;
  }
  const [one, other] = [requestOf(a), requestOf(b)];
  return (
    addressOf(one.url) === addressOf(other.url) &&
    !!one.withCredentials === !!other.withCredentials &&
    isSameHeaders(one.headers ?? {}, other.headers ?? {})
  );
}

function requestOf(source: string | URL | WjPdfRequest): WjPdfRequest {
  return typeof source === 'string' || source instanceof URL ? { url: source } : source;
}

/** The loader tells of an address that is not valid; here it is only compared. */
function addressOf(url: string | URL): string {
  try {
    return absoluteUrl(url);
  } catch {
    return String(url);
  }
}

type HeaderMap = Readonly<Record<string, string>>;

function isSameHeaders(a: HeaderMap, b: HeaderMap): boolean {
  const names = Object.keys(a);
  return names.length === Object.keys(b).length && names.every((name) => a[name] === b[name]);
}
