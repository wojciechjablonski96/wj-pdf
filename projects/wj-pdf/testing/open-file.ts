import type { PDFDocumentProxy } from 'pdfjs-dist';

import { Loader, type ReadyState, type WjPdfSource } from '../src/core/loader';

/** What pdf.js reads of a note in a file. */
export interface ReadNote {
  readonly subtype: string;
  readonly rect: number[];
  readonly hasAppearance: boolean;
  readonly contentsObj: { readonly str: string };
  readonly titleObj: { readonly str: string };
  readonly quadPoints?: Float32Array;
  readonly inkLists?: Float32Array[];
}

const closing: (() => void)[] = [];

/** Closes all the files that are open. */
export function closeFiles(): void {
  closing.splice(0).forEach((close) => close());
}

/** Opens a file without a viewer, until `closeFiles()`. */
export async function openFile(source: WjPdfSource, password?: string): Promise<ReadyState> {
  const loader = new Loader({ assets: '/wj-test/pdfjs/' });
  closing.push(loader.load(source, password));
  await vi.waitFor(() => expect(loader.state().status).toBe('ready'), 10_000);
  return loader.state() as ReadyState;
}

/** The notes of a page, without the windows of their comments. */
export async function notesIn(document: PDFDocumentProxy, page = 1): Promise<ReadNote[]> {
  const all = await (await document.getPage(page)).getAnnotations();
  return (all as ReadNote[]).filter(({ subtype }) => subtype !== 'Popup');
}
