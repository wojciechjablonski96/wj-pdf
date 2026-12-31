import type { PDFPageProxy } from 'pdfjs-dist';

import { Loader } from '../src/core/loader';

/** Page 1 of a document, and what closes it. */
export async function openPage(
  source: string | Uint8Array,
): Promise<{ readonly page: PDFPageProxy; readonly close: () => void }> {
  const loader = new Loader({ assets: '/wj-test/pdfjs/' });
  const close = loader.load(source);
  await vi.waitFor(() => expect(loader.state().status).toBe('ready'), 10_000);
  const state = loader.state();
  if (state.status !== 'ready') {
    throw new Error('The document is not open');
  }
  return { page: await state.document.getPage(1), close };
}
