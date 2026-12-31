import { closeFiles, openFile } from '../../testing/open-file';
import { layeredPage } from '../../testing/raw-pdf';
import { AS_IN_FILE, type LayersLook } from './file-layers';
import { RenderQueue } from './render-queue';
import { Thumbnail } from './thumbnail';

afterEach(() => {
  closeFiles();
  vi.restoreAllMocks();
});

/** The browser measures the host when it draws a frame, which can be late when many tests run. */
const PATIENT = { timeout: 10_000 };

describe('Thumbnail', () => {
  it('does not wait to draw what the layers were, when they are not known any more', async () => {
    const { document: file } = await openFile(layeredPage([{ name: 'One' }]));
    const host = document.body.appendChild(document.createElement('div'));
    Object.assign(host.style, { width: '150px', height: '150px' });
    const queue = new RenderQueue(() => 0);
    const cancel = vi.fn();
    const add = vi.spyOn(queue, 'add').mockReturnValue(cancel);
    let layers: LayersLook | null = AS_IN_FILE;
    const thumbnail = new Thumbnail(0, host, {
      document: () => file,
      rotation: () => 0,
      colors: () => null,
      layers: () => layers,
      queue,
      isRead: () => false,
      sized: vi.fn(),
      hasFailed: () => false,
      failed: vi.fn(),
    });
    thumbnail.update();
    await vi.waitFor(() => expect(add).toHaveBeenCalledTimes(1), PATIENT);

    layers = null;
    thumbnail.update();
    await vi.waitFor(() => expect(cancel).toHaveBeenCalledTimes(1), PATIENT);

    layers = AS_IN_FILE;
    thumbnail.update();
    await vi.waitFor(() => expect(add).toHaveBeenCalledTimes(2), PATIENT);

    thumbnail.stop();
    host.remove();
  });
});
