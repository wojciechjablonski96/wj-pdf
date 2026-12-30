import { emptyPages } from '../../testing/raw-pdf';
import { Loader } from './loader';
import { pageSize, pageViewport } from './page-viewport';

describe('pageViewport', () => {
  let close: () => void = () => undefined;

  afterEach(() => close());

  /** The page of a file that says this of its rotation. */
  async function pageWith(rotate: string) {
    const loader = new Loader({ assets: '/wj-test/pdfjs/' });
    close = loader.load(emptyPages([[600, 450]], `/Rotate ${rotate}`));
    await vi.waitFor(() => expect(loader.state().status).toBe('ready'), 10_000);
    const state = loader.state();
    if (state.status !== 'ready') {
      throw new Error('The document is not open');
    }
    return state.document.getPage(1);
  }

  it.each([
    ['90', 90],
    ['-90', 270],
    ['450', 90],
    ['45', 0],
    // Not a number, but pdf.js gives them back as they are.
    ['(90)', 90],
    ['[90]', 90],
    ['(90 )', 90],
    ['(-90)', 270],
  ])('adds the rotation of the reader to %s in the file', async (written, inFile) => {
    const page = await pageWith(written);
    for (const rotation of [0, 90, 180, 270] as const) {
      expect(pageViewport(page, 1, rotation).rotation).toBe((inFile + rotation) % 360);
    }
    expect(pageSize(page).width).toBeCloseTo(inFile % 180 ? 600 : 800, 5);
  });
});
