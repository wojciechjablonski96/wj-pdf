import type { PDFDocumentProxy } from 'pdfjs-dist';

import { withoutSecrets } from './errors';
import { toValue } from './file-properties';
import { computed, linkedSignal, untracked, type Signal, type WritableSignal } from './signals';
import { startTimeLimit, TIME_LIMIT } from './time-limit';

/** A part of the pages that the file lets the reader hide. */
export interface WjPdfFileLayer {
  readonly kind: 'layer';
  /** Good only for this file. */
  readonly id: string;
  /** `null` when the file gives none. */
  readonly name: string | null;
  readonly visible: boolean;
  /** Showing it hides the others of its group. */
  readonly isOneOfMany: boolean;
  /** Always empty today: pdf.js does not tell which layers are under another one. */
  readonly children: readonly WjPdfFileLayerEntry[];
}

/** A title over some layers, which cannot be shown or hidden itself. */
export interface WjPdfFileLayerGroup {
  readonly kind: 'group';
  /** `null` for the layers that the file does not put in an order. */
  readonly name: string | null;
  readonly children: readonly WjPdfFileLayerEntry[];
}

export type WjPdfFileLayerEntry = WjPdfFileLayer | WjPdfFileLayerGroup;

/** The layers after so many are left out of the list: a file can have any number. */
export const MAX_LAYERS = 20_000;

type LayerConfig = Awaited<ReturnType<PDFDocumentProxy['getOptionalContentConfig']>>;
type LayerDocument = Pick<PDFDocumentProxy, 'getOptionalContentConfig'>;
type States = ReadonlyMap<string, boolean>;

/** What a drawing shows of the layers. */
export interface LayersLook {
  /** Two with the same key show the same. Empty when it is as the file says. */
  readonly key: string;
  /** What to give to pdf.js, a new one for each drawing. Nothing when it is as the file says. */
  readonly config?: (intent: 'display' | 'print') => Promise<LayerConfig>;
}

export const AS_IN_FILE: LayersLook = { key: '' };

/** What is used of a layer of pdf.js, whose types say nothing of it. */
interface RawLayer {
  readonly name?: unknown;
  readonly visible: boolean;
  /** The groups it is in, each of which shows one at a time. */
  readonly rbGroups?: readonly ReadonlySet<string>[];
}

interface Layer {
  readonly name: string | null;
  /** As the file says. */
  readonly isVisible: boolean;
  readonly groups: readonly ReadonlySet<string>[];
}

/** An entry of the list, where a layer is its id. */
type Item = string | { readonly name: string | null; readonly items: readonly Item[] };

interface Known {
  readonly layers: ReadonlyMap<string, Layer>;
  readonly items: readonly Item[];
  /** Some are not in the list. */
  readonly isCut: boolean;
}

const NOTHING: Known = { layers: new Map(), items: [], isCut: false };

/** What the app asked for: a layer, and whether to see it. */
type Asked = readonly [id: string, isVisible: boolean];

interface State {
  /** `null` until it is read. */
  readonly known: Known | null;
  /** What was asked before that, in this order. */
  readonly asked: readonly Asked[];
  /** Of all the layers, as they are now. */
  readonly states: States;
}

const UNKNOWN: State = { known: null, asked: [], states: new Map() };

export interface FileLayersOptions {
  readonly document: Signal<LayerDocument | null>;
  readonly warn?: (message: string) => void;
  /** In milliseconds, to read them: pages may wait for it. */
  readonly timeLimit?: number;
}

/** The layers of the file, and what the reader and the app chose to see of them. */
export class FileLayers {
  private readonly state: WritableSignal<State>;
  /** The document that `reading` is about. */
  private asked: LayerDocument | null = null;
  private reading: Promise<void> = Promise.resolve();

  /** `null` without a document, and until they are read. */
  readonly entries: Signal<readonly WjPdfFileLayerEntry[] | null>;
  /** `null` while somebody asked for something, and it is not known yet what it does. */
  readonly look: Signal<LayersLook | null>;

  constructor(private readonly options: FileLayersOptions) {
    this.state = linkedSignal<LayerDocument | null, State>({
      source: options.document,
      computation: () => UNKNOWN,
    });
    this.entries = computed(() => {
      const { known, states } = this.state();
      return known && known.items.map((item) => toEntry(item, known, states));
    });
    this.look = computed(() => lookOf(options.document(), this.state()));
  }

  /** To call when the document changes. */
  update(): void {
    const document = untracked(this.options.document);
    if (document !== this.asked) {
      this.asked = document;
      this.reading = document ? this.read(document) : Promise.resolve();
    }
  }

  /** Shows a layer, or hides it. One that the document does not have changes nothing. */
  set(id: string, isVisible: boolean): void {
    if (untracked(this.options.document)) {
      this.state.update((state) =>
        state.known
          ? { ...state, states: changed(state.known, state.states, [id, isVisible]) }
          : { ...state, asked: [...state.asked, [id, isVisible]] },
      );
    }
  }

  /** Back to what the file says. */
  reset(): void {
    this.state.update(({ known }) => (known ? asInFile(known) : UNKNOWN));
  }

  /** As it is now, or as soon as it is known. */
  async looked(): Promise<LayersLook> {
    if (!untracked(this.look)) {
      // The app can ask as soon as the document is open, before anybody has called it.
      this.update();
      await this.reading;
    }
    return untracked(this.look) ?? AS_IN_FILE;
  }

  private async read(document: LayerDocument): Promise<void> {
    const { warn, timeLimit = TIME_LIMIT } = this.options;
    let stopTimeLimit: () => void = () => undefined;
    const late = new Promise<never>((_, reject) => {
      stopTimeLimit = startTimeLimit(timeLimit, () =>
        reject(new Error(`They did not arrive in ${timeLimit / 1000} seconds.`)),
      );
    });
    const isOpen = () => untracked(this.options.document) === document;
    let known = NOTHING;
    try {
      known = toKnown(await Promise.race([document.getOptionalContentConfig(), late]));
      if (isOpen() && known.isCut) {
        warn?.(`The document has more than ${MAX_LAYERS} layers: the others are not in the list.`);
      }
    } catch (cause) {
      if (isOpen()) {
        warn?.(`The layers of the document cannot be read: ${String(withoutSecrets(cause))}`);
      }
    } finally {
      stopTimeLimit();
    }
    if (isOpen()) {
      this.state.update(({ asked }) => {
        const first = asInFile(known);
        const states = asked.reduce((now, one) => changed(known, now, one), first.states);
        return { ...first, states };
      });
    }
  }
}

function asInFile(known: Known): State {
  const states = new Map(Array.from(known.layers, ([id, { isVisible }]) => [id, isVisible]));
  return { known, asked: [], states };
}

/** What is already so changes nothing: an app can give back what it kept, in any order. */
function changed({ layers }: Known, states: States, [id, isVisible]: Asked): States {
  if (!states.has(id) || states.get(id) === isVisible) {
    return states;
  }
  const next = new Map(states);
  if (isVisible) {
    layers.get(id)!.groups.forEach((group) => group.forEach((other) => next.set(other, false)));
  }
  return next.set(id, isVisible);
}

function lookOf(
  document: LayerDocument | null,
  { known, asked, states }: State,
): LayersLook | null {
  if (!document || !known) {
    return asked.length ? null : AS_IN_FILE;
  }
  const chosen = [...known.layers].filter(([id, { isVisible }]) => states.get(id) !== isVisible);
  if (!chosen.length) {
    return AS_IN_FILE;
  }
  return {
    key: chosen.map(([id]) => id).join(' '),
    config: async (intent) => {
      const config = await document.getOptionalContentConfig({ intent });
      // All of them: on paper the file may say something else. The groups have been followed already.
      states.forEach((isVisible, id) => config.setVisibility(id, isVisible, false));
      return config;
    },
  };
}

function toKnown(config: LayerConfig): Known {
  const layers = new Map(
    Array.from(config as Iterable<[string, RawLayer]>, ([id, { name, visible, rbGroups }]) => [
      id,
      { name: toValue(name), isVisible: visible, groups: rbGroups ?? [] },
    ]),
  );
  const listed = new Set<string>();
  let isCut = false;
  const itemsOf = (order: readonly unknown[]): readonly Item[] =>
    order.map(itemOf).filter((item) => item !== null);
  const itemOf = (raw: unknown): Item | null => {
    if (typeof raw !== 'string') {
      const { name, order } = raw as { readonly name: unknown; readonly order: readonly unknown[] };
      const items = itemsOf(order);
      // A title over nothing has nothing to choose.
      return items.length ? { name: toValue(name), items } : null;
    }
    if (!layers.has(raw) || listed.has(raw)) {
      return null;
    }
    if (listed.size === MAX_LAYERS) {
      isCut = true;
      return null;
    }
    listed.add(raw);
    return raw;
  };
  return { layers, items: itemsOf(config.getOrder() ?? []), isCut };
}

function toEntry(item: Item, known: Known, states: States): WjPdfFileLayerEntry {
  if (typeof item !== 'string') {
    const children = item.items.map((child) => toEntry(child, known, states));
    return { kind: 'group', name: item.name, children };
  }
  const { name, groups } = known.layers.get(item)!;
  return {
    kind: 'layer',
    id: item,
    name,
    visible: states.get(item)!,
    isOneOfMany: groups.some((group) => group.size > 1),
    children: [],
  };
}
