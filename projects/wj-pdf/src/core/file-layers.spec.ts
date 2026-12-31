import type { PDFDocumentProxy } from 'pdfjs-dist';

import { deferred } from '../../testing/deferred';
import { closeFiles, openFile } from '../../testing/open-file';
import { layeredPage } from '../../testing/raw-pdf';
import {
  AS_IN_FILE,
  FileLayers,
  MAX_LAYERS,
  type FileLayersOptions,
  type WjPdfFileLayerEntry,
} from './file-layers';
import { signal } from './signals';

const RED = '1 0 0';
const THREE = [
  { name: 'One', color: RED },
  { name: 'Two', color: RED },
  { name: 'Three', color: RED },
];
const [ONE, TWO, THIRD] = ['5R', '6R', '7R'];

type Document = Pick<PDFDocumentProxy, 'getOptionalContentConfig'>;

const warn = vi.fn<(message: string) => void>();

afterEach(() => {
  closeFiles();
  warn.mockReset();
});

function layersOf(first: Document | null, options: Partial<FileLayersOptions> = {}) {
  const document = signal(first);
  const layers = new FileLayers({ document, warn, ...options });
  layers.update();
  return { document, layers };
}

const known = (layers: FileLayers) => vi.waitFor(() => expect(layers.entries()).not.toBeNull());

async function open(...page: Parameters<typeof layeredPage>): Promise<FileLayers> {
  const { document } = await openFile(layeredPage(...page));
  const { layers } = layersOf(document);
  await known(layers);
  return layers;
}

/** The names of the visible ones, in the order of the list. */
function shown(entries: readonly WjPdfFileLayerEntry[] | null): unknown[] {
  return (entries ?? []).flatMap((entry) =>
    entry.kind === 'group' ? shown(entry.children) : entry.visible ? [entry.name] : [],
  );
}

/** What pdf.js would answer, with an order of its own. */
function documentOf(order: unknown, ids: readonly string[] = [ONE, TWO]): Document {
  const layers = ids.map((id) => [id, { name: id, visible: true, rbGroups: [] }]);
  const config = { getOrder: () => order, [Symbol.iterator]: () => layers[Symbol.iterator]() };
  return { getOptionalContentConfig: async () => config } as unknown as Document;
}

describe('FileLayers, the list', () => {
  it('has the layers in the order of the file, under their titles', async () => {
    const layers = await open(THREE, { order: '7 0 R [(Walls) 5 0 R]' });

    expect(layers.entries()).toEqual([
      { kind: 'layer', id: THIRD, name: 'Three', visible: true, isOneOfMany: false, children: [] },
      {
        kind: 'group',
        name: 'Walls',
        children: [
          { kind: 'layer', id: ONE, name: 'One', visible: true, isOneOfMany: false, children: [] },
        ],
      },
      {
        kind: 'group',
        name: null,
        children: [
          { kind: 'layer', id: TWO, name: 'Two', visible: true, isOneOfMany: false, children: [] },
        ],
      },
    ]);
  });

  it('has all of them when the file has no order, and says which have no name', async () => {
    const layers = await open([{ color: RED }, { name: 'Two', color: RED, isHidden: true }]);

    expect(layers.entries()).toMatchObject([
      { id: ONE, name: null, visible: true },
      { id: TWO, name: 'Two', visible: false },
    ]);
  });

  it('is empty when the file has none', async () => {
    const { document } = await openFile('/wj-test/small.pdf');
    const { layers } = layersOf(document);

    await known(layers);

    expect(layers.entries()).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('has a layer once, and no title over nothing', async () => {
    const { layers } = layersOf(
      documentOf([ONE, { name: 'Again', order: [ONE, '99R'] }, { name: 'More', order: [TWO] }]),
    );

    await known(layers);

    expect(layers.entries()).toMatchObject([
      { id: ONE },
      { kind: 'group', name: 'More', children: [{ id: TWO }] },
    ]);
  });

  it('leaves out those that are too many, which still can be hidden', async () => {
    const ids = Array.from({ length: MAX_LAYERS + 1 }, (_, index) => `${index}R`);
    const { layers } = layersOf(documentOf(ids, ids));

    await known(layers);

    expect(layers.entries()).toHaveLength(MAX_LAYERS);
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('20000'));
    layers.set(ids.at(-1)!, false);
    expect(layers.look()!.key).toBe(ids.at(-1));
  });
});

describe('FileLayers, the choices', () => {
  it('hide and show a layer, until they are as in the file again', async () => {
    const layers = await open(THREE);
    expect(layers.look()).toBe(AS_IN_FILE);

    layers.set(TWO, false);
    expect(shown(layers.entries())).toEqual(['One', 'Three']);
    expect(layers.look()!.key).toBe(TWO);

    layers.set(TWO, true);
    expect(layers.look()).toBe(AS_IN_FILE);
  });

  it('change nothing for a layer that the file does not have', async () => {
    const layers = await open(THREE);

    layers.set('99R', false);

    expect(layers.look()).toBe(AS_IN_FILE);
  });

  it('go away all together', async () => {
    const layers = await open(THREE);
    layers.set(ONE, false);
    layers.set(TWO, false);

    layers.reset();

    expect(shown(layers.entries())).toEqual(['One', 'Two', 'Three']);
    expect(layers.look()).toBe(AS_IN_FILE);
  });

  it('show one layer of a group at a time', async () => {
    const [one, two, three] = THREE;
    const layers = await open([one, { ...two, isHidden: true }, three], {
      groups: '[5 0 R 6 0 R]',
    });
    expect(layers.entries()).toMatchObject([
      { isOneOfMany: true },
      { isOneOfMany: true },
      { isOneOfMany: false },
    ]);

    layers.set(TWO, true);
    expect(shown(layers.entries())).toEqual(['Two', 'Three']);

    layers.set(TWO, false);
    expect(shown(layers.entries())).toEqual(['Three']);
  });

  it('are the same when they are given back in any order', async () => {
    const [one, two, three] = THREE;
    const page = [[one, { ...two, isHidden: true }, three], { groups: '[5 0 R 6 0 R]' }] as const;
    const layers = await open(...page);
    layers.set(TWO, true);
    layers.set(THIRD, false);
    const kept = layers.entries()!.filter((entry) => entry.kind === 'layer');

    for (const order of [kept, [...kept].reverse()]) {
      const next = await open(...page);
      order.forEach(({ id, visible }) => next.set(id, visible));
      expect(next.entries()).toEqual(kept);
    }
  });

  it('leave alone a group that the file opens with two layers in view', async () => {
    const layers = await open(THREE, { groups: '[5 0 R 6 0 R]' });

    layers.set(ONE, true);

    expect(shown(layers.entries())).toEqual(['One', 'Two', 'Three']);
    expect(layers.look()).toBe(AS_IN_FILE);
  });

  it('are given to each drawing in an object of its own, with all the layers', async () => {
    const [one, two, three] = THREE;
    const layers = await open([one, { ...two, isPrinted: false }, three]);
    layers.set(ONE, false);
    const { config } = layers.look()!;

    const [first, second] = await Promise.all([config!('display'), config!('print')]);

    expect(first).not.toBe(second);
    for (const each of [first, second]) {
      expect([ONE, TWO, THIRD].map((id) => each.getGroup(id).visible)).toEqual([false, true, true]);
    }
  });
});

describe('FileLayers, before they are known', () => {
  it('keep what is asked, and only then the pages wait', async () => {
    const { document } = await openFile(layeredPage(THREE));
    const { layers } = layersOf(document);
    expect(layers.entries()).toBeNull();
    expect(layers.look()).toBe(AS_IN_FILE);

    layers.set(ONE, false);
    layers.set(TWO, false);
    layers.set(TWO, true);
    expect(layers.look()).toBeNull();

    expect((await layers.looked()).key).toBe(ONE);
    expect(shown(layers.entries())).toEqual(['Two', 'Three']);
    expect((await layers.looked()).key).toBe(ONE);
  });

  it('are looked at as asked, also when nobody has told that the document changed', async () => {
    const layers = new FileLayers({ document: signal(documentOf([ONE, TWO])), warn });
    layers.set(ONE, false);

    expect((await layers.looked()).key).toBe(ONE);
  });

  it('are read once for each document, and what was chosen stays', async () => {
    const document = documentOf([ONE, TWO]);
    const read = vi.spyOn(document, 'getOptionalContentConfig');
    const { layers } = layersOf(document);
    await known(layers);
    layers.set(ONE, false);

    layers.update();
    await layers.looked();

    expect(read).toHaveBeenCalledTimes(1);
    expect(layers.look()?.key).toBe(ONE);
  });

  it('forget what was asked, when the app does', async () => {
    const { document } = await openFile(layeredPage(THREE));
    const { layers } = layersOf(document);
    layers.set(ONE, false);

    layers.reset();

    expect(layers.look()).toBe(AS_IN_FILE);
  });

  it('do nothing without a document', async () => {
    const { layers } = layersOf(null);

    layers.set(ONE, false);
    layers.reset();

    expect(layers.entries()).toBeNull();
    expect(await layers.looked()).toBe(AS_IN_FILE);
  });

  it('are those of the document that is open', async () => {
    const answer = deferred<never>();
    const { document, layers } = layersOf({ getOptionalContentConfig: () => answer.promise });
    layers.set(ONE, false);

    document.set(documentOf([TWO]));
    layers.update();
    answer.reject(new Error('closed'));
    await known(layers);

    expect(layers.look()).toBe(AS_IN_FILE);
    expect(layers.entries()).toMatchObject([{ id: TWO }]);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('FileLayers, when they cannot be read', () => {
  it('are none, and the pages do not wait any more', async () => {
    const { layers } = layersOf({
      getOptionalContentConfig: () => Promise.reject(new Error('broken')),
    });
    layers.set(ONE, false);

    expect(await layers.looked()).toBe(AS_IN_FILE);

    expect(layers.entries()).toEqual([]);
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('broken'));
  });

  it('are none also when they never arrive', async () => {
    const never = deferred<never>();
    const { layers } = layersOf(
      { getOptionalContentConfig: () => never.promise },
      { timeLimit: 20 },
    );
    layers.set(ONE, false);

    expect(await layers.looked()).toBe(AS_IN_FILE);

    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('0.02 seconds'));
  });
});
