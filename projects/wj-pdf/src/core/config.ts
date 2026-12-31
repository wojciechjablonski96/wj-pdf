import type { WjPdfScroll, WjPdfSpread } from './bands';
import type { WjPdfCommands } from './commands';
import type { WjPdfZoom } from './engine';
import type { WjPdfPointerTool } from './hand-tool';
import type { WjPdfPageColors } from './page-colors';
import type { WjPdfPrintOptions } from './print';
import type { WjPdfTexts } from './texts';

/** What the viewers do when the app says nothing else to one of them. */
export interface WjPdfDefaults {
  /** What to print, and how. Each option counts alone. */
  readonly printOptions?: WjPdfPrintOptions;
  /** Whether the addresses written in the text are links. They are not when it is absent. */
  readonly textLinks?: boolean;
  /**
   * The zoom at the start, `page-width` when it is absent. The reader changes it: it is read when a
   * viewer is made, and not again.
   */
  readonly zoom?: WjPdfZoom;
  /** How the pages follow each other at the start, `vertical` when it is absent. It is read as `zoom`. */
  readonly scroll?: WjPdfScroll;
  /** Which pages are side by side at the start, `none` when it is absent. It is read as `zoom`. */
  readonly spread?: WjPdfSpread;
  /** The tool of the pointer at the start, `text` when it is absent. It is read as `zoom`. */
  readonly pointerTool?: WjPdfPointerTool;
  /** The colours of the pages, those of the file when it is absent. */
  readonly pageColors?: WjPdfPageColors | null;
}

/** What the app decides once for all its viewers. */
export interface WjPdfConfig {
  /** Where the app serves the files of the `pdfjs-dist` package, such as `/pdfjs/`. */
  readonly assets: string;
  /**
   * Whether pages are drawn in a worker of their own. `'auto'`, the default, does it in every
   * browser: where it is not possible, pdf.js draws on the main thread by itself.
   */
  readonly renderWorker?: 'auto' | boolean;
  /**
   * The texts of the toolbar, in place of the English ones: all or some of them, or a function that
   * gives them. The function can use `inject()` and signals, and the toolbar follows it.
   */
  readonly texts?: Partial<WjPdfTexts> | (() => Partial<WjPdfTexts>);
  /**
   * Which commands the toolbars show, unless a toolbar says otherwise. It can be a function, as
   * `texts`.
   */
  readonly commands?: WjPdfCommands | (() => WjPdfCommands);
  /** What each viewer does, unless its own inputs say otherwise. It can be a function, as `texts`. */
  readonly defaults?: WjPdfDefaults | (() => WjPdfDefaults);
}

export interface LoaderConfig extends WjPdfConfig {
  /** Tells the developer of a mistake. Not given in production. */
  readonly warn?: (message: string) => void;
}

export interface AssetUrls {
  readonly parsingWorker: string;
  readonly renderWorker: string;
  readonly cMaps: string;
  readonly fonts: string;
  readonly wasm: string;
  readonly colorProfiles: string;
}

/** The global settings of pdf.js, shared by everything that uses it in the page. */
export interface WorkerSettings {
  workerSrc: string;
  rendererSrc: string;
}

export function drawsInWorker({ renderWorker = 'auto' }: WjPdfConfig): boolean {
  return renderWorker !== false;
}

/**
 * The addresses of the files of pdf.js. They are absolute, because the workers would read a relative
 * one from their own folder. The version keeps an old worker in the cache from being used.
 */
export function assetUrls(assets: string, version: string, base: string): AssetUrls {
  const folder = new URL(assets.endsWith('/') ? assets : `${assets}/`, base).href;
  return {
    parsingWorker: `${folder}build/pdf.worker.min.mjs?v=${version}`,
    renderWorker: `${folder}build/pdf.renderer.min.mjs?v=${version}`,
    cMaps: `${folder}cmaps/`,
    fonts: `${folder}standard_fonts/`,
    wasm: `${folder}wasm/`,
    colorProfiles: `${folder}iccs/`,
  };
}

/** Says to pdf.js where its workers are, unless something else in the page already did (D7). */
export function setWorkers(settings: WorkerSettings, urls: AssetUrls, config: LoaderConfig): void {
  const set = (name: keyof WorkerSettings, url: string) => {
    settings[name] ||= url;
    if (settings[name] !== url) {
      config.warn?.(
        `pdf.js already has its ${name}, "${settings[name]}": it is used instead of "${url}".`,
      );
    }
  };
  set('workerSrc', urls.parsingWorker);
  if (drawsInWorker(config)) {
    set('rendererSrc', urls.renderWorker);
  }
}
