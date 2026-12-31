import type { WjPdfScroll, WjPdfSpread } from './bands';
import type { WjPdfZoom } from './engine';
import { WjPdfError } from './errors';
import type { WjPdfPointerTool } from './hand-tool';
import type { WjPdfStatus } from './loader';
import type { WjPdfRotation } from './rotation';
import { computed, signal } from './signals';
import { Toolbar } from './toolbar';

/** What the toolbar sees of a viewer, without a document. */
class FakeViewer {
  readonly status = signal<WjPdfStatus>('ready');
  readonly progress = signal<number | null>(1);
  readonly page = signal(1);
  readonly pageCount = signal(120);
  readonly pageLabels = signal<readonly string[] | null>(null);
  readonly zoom = signal<WjPdfZoom>(1);
  /** What a zoom that is a word gives. */
  readonly fitting = signal(1.37);
  readonly effectiveZoom = computed(() => {
    const zoom = this.zoom();
    return typeof zoom === 'number' ? zoom : this.fitting();
  });
  readonly scroll = signal<WjPdfScroll>('vertical');
  readonly spread = signal<WjPdfSpread>('none');
  readonly rotation = signal<WjPdfRotation>(0);
  readonly pointerTool = signal<WjPdfPointerTool>('text');
  readonly downloading = signal(false);
  readonly canGoBack = signal(false);
  /** How many pages one step is. */
  readonly beside = signal(1);
  readonly hasNext = computed(
    () => this.status() === 'ready' && this.page() + this.beside() <= this.pageCount(),
  );
  readonly hasPrevious = computed(() => this.status() === 'ready' && this.page() > this.beside());
  readonly back = vi.fn(() => true);
  readonly canPresent = signal(true);
  readonly present = vi.fn(async () => true);
  readonly visited: number[] = [];
  /** What it was asked to download, with which name. */
  readonly downloads: [name: string | undefined, notes: boolean | undefined][] = [];
  answer: () => Promise<boolean> = async () => true;

  goTo(page: number): void {
    this.visited.push(page);
    this.page.set(page);
  }

  goToNext(): boolean {
    return this.step(this.hasNext(), this.beside());
  }

  goToPrevious(): boolean {
    return this.step(this.hasPrevious(), -this.beside());
  }

  private step(isThere: boolean, by: number): boolean {
    if (isThere) {
      this.goTo(this.page() + by);
    }
    return isThere;
  }

  download(fileName?: string, options?: { readonly notes?: boolean }): Promise<boolean> {
    this.downloads.push([fileName, options?.notes]);
    return this.answer();
  }
}

describe('Toolbar, the presentation', () => {
  it('begins only with a document', () => {
    const { viewer, toolbar } = toolbarOf();
    viewer.status.set('loading');
    expect(toolbar.present()).toBe(false);
    expect(viewer.present).not.toHaveBeenCalled();
    viewer.status.set('ready');
    expect(toolbar.present()).toBe(true);
    expect(viewer.present).toHaveBeenCalledOnce();
  });
});

function toolbarOf(page = 1) {
  const viewer = new FakeViewer();
  viewer.page.set(page);
  return { viewer, toolbar: new Toolbar(signal(viewer)) };
}

it('takes the hand and leaves it, also without a document', () => {
  const { viewer, toolbar } = toolbarOf();
  viewer.status.set('idle');
  expect(toolbar.isHand()).toBe(false);
  expect(toolbar.toggleHand()).toBe(true);
  expect(viewer.pointerTool()).toBe('hand');
  expect(toolbar.isHand()).toBe(true);
  toolbar.toggleHand();
  expect(viewer.pointerTool()).toBe('text');
});

describe('Toolbar, the layout', () => {
  it('goes from a pair of pages to the next, and to the ends one page at a time', () => {
    const { viewer, toolbar } = toolbarOf(118);
    viewer.beside.set(2);
    expect(toolbar.goOn()).toBe(true);
    expect(toolbar.goBack()).toBe(true);
    viewer.page.set(119);
    expect(toolbar.canGoOn()).toBe(false);
    expect(toolbar.goOn()).toBe(false);
    // The last page is beside the current one.
    expect(toolbar.canGoToLast()).toBe(true);
    expect(toolbar.goToLast()).toBe(true);
    expect(viewer.visited).toEqual([120, 118, 120]);
  });

  it('takes the scroll and the spread, also without a document', () => {
    const { viewer, toolbar } = toolbarOf();
    viewer.status.set('idle');
    toolbar.takeSpread('even');
    expect([viewer.spread(), toolbar.spread(), toolbar.canSpread()]).toEqual([
      'even',
      'even',
      true,
    ]);
    toolbar.takeScroll('wrapped');
    expect([viewer.scroll(), toolbar.scroll(), toolbar.canSpread()]).toEqual([
      'wrapped',
      'wrapped',
      false,
    ]);
    // It is there again when the reader leaves the grid.
    expect(toolbar.spread()).toBe('even');
    toolbar.takeScroll('horizontal');
    expect([viewer.scroll(), toolbar.canSpread()]).toEqual(['horizontal', false]);
    toolbar.takeScroll('page');
    expect([viewer.scroll(), toolbar.canSpread()]).toEqual(['page', true]);
  });

  it('shows what the viewer does with a value that is not one', () => {
    const { viewer, toolbar } = toolbarOf();
    viewer.scroll.set('sideways' as WjPdfScroll);
    viewer.spread.set('both' as WjPdfSpread);
    expect([toolbar.scroll(), toolbar.spread()]).toEqual(['vertical', 'none']);
  });
});

describe('Toolbar, the names of the pages', () => {
  function named(page = 1) {
    const all = toolbarOf(page);
    all.viewer.pageCount.set(5);
    all.viewer.pageLabels.set(['i', 'ii', 'A-1', 'A-1', '']);
    return all;
  }

  it('are in the field, and the number where there is none', () => {
    const { viewer, toolbar } = named(2);
    expect(toolbar.hasLabels()).toBe(true);
    expect(toolbar.pageText()).toBe('ii');
    viewer.page.set(5);
    expect(toolbar.pageText()).toBe('5');
    viewer.pageLabels.set([]);
    viewer.page.set(2);
    expect(toolbar.hasLabels()).toBe(false);
    expect(toolbar.pageText()).toBe('2');
  });

  it.each([
    ['ii', 2],
    [' II ', 2],
    ['a-1', 3],
    ['4', 4],
  ])('go to the page of %j', (text, page) => {
    const { viewer, toolbar } = named(1);
    toolbar.typePage(text);
    expect(toolbar.enterPage()).toBe(true);
    expect(viewer.visited).toEqual([page]);
  });

  it.each(['iii', '6', '0', ''])('go nowhere with %j', (text) => {
    const { viewer, toolbar } = named(1);
    toolbar.typePage(text);
    expect(toolbar.enterPage()).toBe(false);
    expect(viewer.visited).toEqual([]);
  });

  it('do not move from the second of two pages with one name', () => {
    const { viewer, toolbar } = named(4);
    toolbar.typePage('A-1');
    expect(toolbar.enterPage()).toBe(false);
    expect(viewer.visited).toEqual([]);
  });
});

describe('Toolbar, the pages', () => {
  it('goes to the pages around, and to the ends', () => {
    const { viewer, toolbar } = toolbarOf(5);
    expect(toolbar.goBack()).toBe(true);
    expect(toolbar.goOn()).toBe(true);
    expect(toolbar.goToLast()).toBe(true);
    expect(toolbar.goToFirst()).toBe(true);
    expect(viewer.visited).toEqual([4, 5, 120, 1]);
  });

  it('does nothing beyond the ends', () => {
    const { viewer, toolbar } = toolbarOf(1);
    expect(toolbar.canGoBack()).toBe(false);
    expect(toolbar.canGoOn()).toBe(true);
    expect([toolbar.goBack(), toolbar.goToFirst()]).toEqual([false, false]);
    viewer.page.set(120);
    expect(toolbar.canGoBack()).toBe(true);
    expect(toolbar.canGoOn()).toBe(false);
    expect([toolbar.goOn(), toolbar.goToLast()]).toEqual([false, false]);
    expect(viewer.visited).toEqual([]);
  });

  it.each<WjPdfStatus>(['idle', 'loading', 'password', 'failed'])(
    'does nothing while the status is %s',
    (status) => {
      const { viewer, toolbar } = toolbarOf(5);
      viewer.status.set(status);
      toolbar.typePage('7');
      const done = [
        toolbar.goBack(),
        toolbar.goOn(),
        toolbar.goToFirst(),
        toolbar.goToLast(),
        toolbar.enterPage(),
        toolbar.zoomIn(),
        toolbar.zoomOut(),
        toolbar.turn(90),
        toolbar.download(null, true, () => undefined),
      ];
      expect(done).toEqual(done.map(() => false));
      expect(viewer.visited).toEqual([]);
      expect(viewer.downloads).toEqual([]);
      expect(viewer.zoom()).toBe(1);
      expect(viewer.rotation()).toBe(0);
    },
  );
});

describe('Toolbar, the page field', () => {
  it('follows the page, except while a text of the reader is in it', () => {
    const { viewer, toolbar } = toolbarOf(5);
    expect(toolbar.pageText()).toBe('5');
    viewer.page.set(6);
    expect(toolbar.pageText()).toBe('6');
    toolbar.typePage('1');
    viewer.page.set(7);
    expect(toolbar.pageText()).toBe('1');
    expect(toolbar.cancelPage()).toBe(true);
    expect(toolbar.pageText()).toBe('7');
    expect(toolbar.cancelPage()).toBe(false);
  });

  it.each([
    ['12', 12],
    [' 12 ', 12],
    ['012', 12],
    ['120', 120],
  ])('goes to the page written as "%s"', (text, page) => {
    const { viewer, toolbar } = toolbarOf(5);
    toolbar.typePage(text);
    expect(toolbar.enterPage()).toBe(true);
    expect(viewer.visited).toEqual([page]);
    expect(toolbar.pageText()).toBe(String(page));
  });

  it.each(['0', '999', '121', '2.5', '', ' ', 'two', '-3', '1e1', '0x5', '٣'])(
    'puts back the page after "%s"',
    (text) => {
      const { viewer, toolbar } = toolbarOf(5);
      toolbar.typePage(text);
      expect(toolbar.enterPage()).toBe(false);
      expect(viewer.visited).toEqual([]);
      expect(toolbar.pageText()).toBe('5');
    },
  );

  it('stays where it is when the reader changed nothing', () => {
    const { viewer, toolbar } = toolbarOf(5);
    expect(toolbar.enterPage()).toBe(false);
    toolbar.typePage('5');
    expect(toolbar.enterPage()).toBe(false);
    expect(viewer.visited).toEqual([]);
  });
});

describe('Toolbar, the zoom', () => {
  it.each([
    [1, 1.2, 0.83],
    [0.15, 0.18, 0.13],
    [0.11, 0.13, 0.1],
    [9, 10, 7.5],
  ])('from %d goes up to %d and down to %d', (zoom, larger, smaller) => {
    const { viewer, toolbar } = toolbarOf();
    viewer.zoom.set(zoom);
    toolbar.zoomIn();
    expect(viewer.zoom()).toBe(larger);
    viewer.zoom.set(zoom);
    toolbar.zoomOut();
    expect(viewer.zoom()).toBe(smaller);
  });

  it('starts from the zoom in use when it is a word', () => {
    const { viewer, toolbar } = toolbarOf();
    viewer.zoom.set('page-width');
    toolbar.zoomIn();
    expect(viewer.zoom()).toBe(1.64);
  });

  it('stops at the limits', () => {
    const { viewer, toolbar } = toolbarOf();
    viewer.zoom.set(0.1);
    expect([toolbar.canZoomOut(), toolbar.canZoomIn()]).toEqual([false, true]);
    expect(toolbar.zoomOut()).toBe(false);
    viewer.zoom.set(10);
    expect([toolbar.canZoomOut(), toolbar.canZoomIn()]).toEqual([true, false]);
    expect(toolbar.zoomIn()).toBe(false);
    expect(viewer.zoom()).toBe(10);
  });

  it('knows which entry of the list is in use', () => {
    const { viewer, toolbar } = toolbarOf();
    const used = () => [toolbar.zoomEntry(), toolbar.otherZoom()];
    expect(used()).toEqual(['100', null]);
    viewer.zoom.set(1.004);
    expect(used()).toEqual(['100', null]);
    viewer.zoom.set(1.006);
    expect(used()).toEqual(['101', 101]);
    viewer.zoom.set('page-fit');
    expect(used()).toEqual(['page-fit', null]);
    viewer.zoom.set('page-width');
    expect(used()).toEqual(['page-width', null]);
    // An app without strict types.
    viewer.fitting.set(1.1);
    viewer.zoom.set('1.1' as never);
    expect(used()).toEqual(['110', 110]);
  });

  it('writes what the reader takes from the list', () => {
    const { viewer, toolbar } = toolbarOf();
    toolbar.takeZoom('page-fit');
    expect(viewer.zoom()).toBe('page-fit');
    toolbar.takeZoom('75');
    expect(viewer.zoom()).toBe(0.75);
    toolbar.takeZoom('page-width');
    expect(viewer.zoom()).toBe('page-width');
    toolbar.takeZoom('auto');
    expect(viewer.zoom()).toBe('auto');
    expect([toolbar.zoomEntry(), toolbar.otherZoom()]).toEqual(['auto', null]);
  });
});

describe('Toolbar, the way back', () => {
  it('is that of the viewer, and off while there is none', () => {
    const { viewer, toolbar } = toolbarOf();
    expect([toolbar.canReturn(), toolbar.return()]).toEqual([false, false]);
    expect(viewer.back).not.toHaveBeenCalled();
    viewer.canGoBack.set(true);
    expect([toolbar.canReturn(), toolbar.return()]).toEqual([true, true]);
    expect(viewer.back).toHaveBeenCalledOnce();
    // It is not the page before.
    expect(viewer.visited).toEqual([]);
  });
});

describe('Toolbar, the turn', () => {
  it('goes round in both directions', () => {
    const { viewer, toolbar } = toolbarOf();
    toolbar.turn(270);
    expect(viewer.rotation()).toBe(270);
    toolbar.turn(90);
    expect(viewer.rotation()).toBe(0);
    toolbar.turn(90);
    expect(viewer.rotation()).toBe(90);
  });

  it('starts from what the reader sees, whatever the app gave', () => {
    const { viewer, toolbar } = toolbarOf();
    viewer.rotation.set(45 as WjPdfRotation);
    toolbar.turn(90);
    expect(viewer.rotation()).toBe(90);
    viewer.rotation.set(-90 as WjPdfRotation);
    toolbar.turn(90);
    expect(viewer.rotation()).toBe(0);
  });
});

describe('Toolbar, the loading line', () => {
  it('is there while the document arrives, as long as the part that has', () => {
    const { viewer, toolbar } = toolbarOf();
    expect(toolbar.isLoading()).toBe(false);
    viewer.status.set('loading');
    viewer.progress.set(null);
    expect([toolbar.isLoading(), toolbar.arrived()]).toEqual([true, null]);
    viewer.progress.set(0.426);
    expect(toolbar.arrived()).toBe(43);
  });

  it('is there also while the file arrives for a download', () => {
    const { viewer, toolbar } = toolbarOf();
    viewer.downloading.set(true);
    expect(toolbar.isLoading()).toBe(true);
  });
});

describe('Toolbar, the download', () => {
  it('asks the viewer, with the name of the app when there is one', () => {
    const { viewer, toolbar } = toolbarOf();
    const failed = vi.fn();
    expect(toolbar.download(null, true, failed)).toBe(true);
    expect(toolbar.download('report.pdf', false, failed)).toBe(true);
    expect(viewer.downloads).toEqual([
      [undefined, true],
      ['report.pdf', false],
    ]);
    expect(failed).not.toHaveBeenCalled();
  });

  it('is off while there is one', () => {
    const { viewer, toolbar } = toolbarOf();
    expect(toolbar.canDownload()).toBe(true);
    viewer.downloading.set(true);
    expect(toolbar.canDownload()).toBe(false);
    expect(toolbar.download(null, true, () => undefined)).toBe(false);
    expect(viewer.downloads).toEqual([]);
  });

  it('tells why it failed', async () => {
    const { viewer, toolbar } = toolbarOf();
    const lost = new WjPdfError('network', new Error('lost'));
    viewer.answer = () => Promise.reject(lost);
    const error = await new Promise((resolve) => toolbar.download(null, true, resolve));
    expect(error).toBe(lost);
  });
});
