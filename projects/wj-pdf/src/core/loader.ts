import type { PDFDocumentLoadingTask, PDFDocumentProxy, TextLayer } from 'pdfjs-dist';

import { assetUrls, drawsInWorker, setWorkers, type LoaderConfig } from './config';
import { isWorkerMissing, toError, WjPdfError } from './errors';
import type { ReadDate } from './file-properties';
import type { Size } from './layout';
import { pageSize } from './page-viewport';
import { batch, signal, type Signal } from './signals';
import { absoluteUrl } from './source';

type PdfJs = typeof import('pdfjs-dist');

/** A file to ask for with headers or cookies. */
export interface WjPdfRequest {
  readonly url: string | URL;
  readonly headers?: Readonly<Record<string, string>>;
  /** Sends cookies also to another origin. */
  readonly withCredentials?: boolean;
}

export type WjPdfSource = string | URL | Uint8Array | WjPdfRequest;

/** A new one for each question, also when the same wrong password is given twice. */
export interface WjPdfPasswordRequest {
  readonly reason: 'needed' | 'wrong';
  /** Answers. Only the first answer counts. */
  submit(password: string): void;
}

export type WjPdfStatus = 'idle' | 'loading' | 'password' | 'ready' | 'failed';

export interface ReadyState {
  readonly status: 'ready';
  readonly document: PDFDocumentProxy;
  readonly firstPage: Size;
  /** Only the loader imports pdf.js, when there is a document to open. */
  readonly TextLayer: typeof TextLayer;
  readonly readDate: ReadDate;
  /** Aborted when the document is closed. */
  readonly closed: AbortSignal;
  /** Calls `act` each time that more of the file arrives. Returns what stops it. */
  onArrival(act: () => void): () => void;
}

export type LoadState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | { readonly status: 'password'; readonly request: WjPdfPasswordRequest }
  | ReadyState
  | { readonly status: 'failed'; readonly error: WjPdfError };

/** What happens to a document while it opens. Nothing is told after it is closed. */
interface Listener {
  state(state: LoadState): void;
  /** From 0 to 1, or `null` when the size of the file is unknown. */
  progress(part: number | null): void;
}

/**
 * A file can declare any number of pages, and pdf.js believes it. The layout has an entry for each,
 * and this many are already more than a browser can scroll.
 */
const MAX_PAGES = 100_000;

/**
 * The pixels of an image, as the file declares them. pdf.js leaves out a larger one, and draws the
 * rest of the page. A drawing of 841 by 1189 mm, scanned at 600 dots an inch, has 558 million.
 */
const MAX_IMAGE_PIXELS = 600_000_000;

const IDLE: LoadState = { status: 'idle' };
const LOADING: LoadState = { status: 'loading' };

/** The document of one viewer: at most one is open, or opening. */
export class Loader {
  private readonly current = signal<LoadState>(IDLE);
  private readonly part = signal<number | null>(null);
  private closeCurrent: () => void = () => undefined;

  readonly state: Signal<LoadState> = this.current;
  /** How much of the file has arrived, from 0 to 1, or `null` when it is unknown. */
  readonly progress: Signal<number | null> = this.part;

  constructor(private readonly config: LoaderConfig) {}

  /** Opens a document in the place of the one that is open. Returns what closes it. */
  load(source: WjPdfSource, password: string | null = null): () => void {
    this.closeCurrent();
    this.reset(LOADING);
    const close = open(this.config, source, password, {
      state: (state) => this.current.set(state),
      progress: (part) => this.part.set(part),
    });
    this.closeCurrent = close;
    return () => {
      close();
      if (this.closeCurrent === close) {
        this.reset(IDLE);
      }
    };
  }

  private reset(state: LoadState): void {
    batch(() => {
      this.current.set(state);
      this.part.set(null);
    });
  }
}

/** Opens a document, and returns what closes it and stops its workers, at any moment (D8). */
function open(
  config: LoaderConfig,
  source: WjPdfSource,
  password: string | null,
  listener: Listener,
): () => void {
  const closing = new AbortController();
  const closed = closing.signal;
  const arrivals = new Set<() => void>();
  /** The file was asked for, and none of it has arrived. */
  let isWaiting = false;
  let isReady = false;
  let release: () => Promise<void> = async () => undefined;

  const close = () => {
    if (!closed.aborted) {
      closing.abort();
      // pdf.js rejects when it is stopped in the middle of something: there is nobody to tell.
      release().catch(() => undefined);
    }
  };

  const watch = (task: PDFDocumentLoadingTask, { PasswordException, PasswordResponses }: PdfJs) => {
    const needed = PasswordResponses.NEED_PASSWORD;
    task.onProgress = ({ loaded, total }: { loaded: number; total: number }) => {
      isWaiting &&= loaded === 0;
      if (!closed.aborted) {
        listener.progress(total > 0 ? Math.min(1, loaded / total) : null);
      }
      arrivals.forEach((act) => act());
    };
    task.onPassword = (answer: (password: string) => void, reason: number) => {
      if (closed.aborted) {
        // Without an answer pdf.js would wait for it, and never stop its workers.
        throw new Error('The document was closed.');
      }
      if (isReady) {
        // An attachment can have a password of its own. Only who asked for it is told.
        throw new PasswordException('The attachment needs a password.', reason);
      }
      let isAnswered = false;
      const submit = (value: string) => {
        if (!isAnswered && !closed.aborted) {
          isAnswered = true;
          listener.state(LOADING);
          answer(value);
        }
      };
      const request: WjPdfPasswordRequest = {
        reason: reason === needed ? 'needed' : 'wrong',
        submit,
      };
      listener.state({ status: 'password', request });
    };
  };

  const run = async () => {
    // Before anything is awaited: from then on the caller may change the bytes.
    const file = fileOf(source);
    const pdfjs = await import('pdfjs-dist');
    if (closed.aborted) {
      return;
    }
    const urls = assetUrls(config.assets, pdfjs.version, document.baseURI);
    setWorkers(pdfjs.GlobalWorkerOptions, urls, config);
    // A worker for each document, also when the page has a shared `workerPort`: pdf.js refuses to
    // open a document on a port while the one before is being closed.
    const worker = new pdfjs.PDFWorker();
    release = async () => worker.destroy();
    // Until `getDocument` listens to it, a worker stopped early would be an unhandled rejection.
    worker.promise.catch(() => undefined);
    const task = pdfjs.getDocument({
      ...file,
      password: password ?? undefined,
      worker,
      maxImageSize: MAX_IMAGE_PIXELS,
      disableWorkerRendering: !drawsInWorker(config),
      cMapUrl: urls.cMaps,
      standardFontDataUrl: urls.fonts,
      wasmUrl: urls.wasm,
      iccUrl: urls.colorProfiles,
    });
    release = () => task.destroy().finally(() => worker.destroy());
    watch(task, pdfjs);

    isWaiting = !(source instanceof Uint8Array);
    const pdf = await task.promise;
    if (pdf.numPages > MAX_PAGES) {
      throw new WjPdfError('invalid', new Error(`The file declares ${pdf.numPages} pages.`));
    }
    const firstPage = pageSize(await pdf.getPage(1));
    if (!closed.aborted) {
      const { PDFDateString, TextLayer } = pdfjs;
      const readDate = (text: string) => PDFDateString.toDateObject(text);
      const onArrival = (act: () => void) => {
        arrivals.add(act);
        return () => arrivals.delete(act);
      };
      isReady = true;
      listener.state({
        status: 'ready',
        document: pdf,
        firstPage,
        TextLayer,
        readDate,
        closed,
        onArrival,
      });
    }
  };

  run().catch((cause: unknown) => {
    if (closed.aborted) {
      return;
    }
    close();
    if (isWorkerMissing(cause)) {
      config.warn?.(
        `The files of pdf.js are not in "${config.assets}": check the "assets" of provideWjPdf(). ` +
          'Reload the page after that, because pdf.js does not try again.',
      );
    }
    listener.state({ status: 'failed', error: toError(cause, isWaiting) });
  });

  return close;
}

/** What to open, in the words of pdf.js. */
function fileOf(source: WjPdfSource) {
  if (source instanceof Uint8Array) {
    // A copy: pdf.js gives the bytes to its worker, and the caller would be left with none.
    return { data: new Uint8Array(source) };
  }
  if (typeof source === 'string' || source instanceof URL) {
    return { url: addressOf(source) };
  }
  const { url, headers, withCredentials } = source;
  checked('The headers of the document are not valid.', () => new Headers(headers ?? {}));
  return {
    url: addressOf(url),
    httpHeaders: { ...headers },
    withCredentials,
  };
}

/**
 * No browser asks for an address with a user name or a password. It refuses at once, before pdf.js
 * listens: its error, with the password, would go to the console as an unhandled rejection.
 */
function addressOf(source: string | URL): string {
  const address = checked('The address of the document is not valid.', () => absoluteUrl(source));
  const { username, password } = new URL(address);
  if (username || password) {
    const problem = `The address has a user name or a password: ${address}`;
    throw new WjPdfError('network', new Error(problem));
  }
  return address;
}

/** The browser's own error is not kept: it can repeat the value, which can have a secret in it. */
function checked<T>(problem: string, read: () => T): T {
  try {
    return read();
  } catch {
    throw new Error(problem);
  }
}
