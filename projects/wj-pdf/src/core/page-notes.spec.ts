import type { PDFPageProxy } from 'pdfjs-dist';

import { deferred } from '../../testing/deferred';
import { savedNote } from '../../testing/note-samples';
import type { WjPdfNote } from './note-types';
import type { NotesView } from './notes-view';
import { NO_NOTES, showNotes, type NotesPart } from './page-notes';
import { Part } from './part';
import type { WjPdfRotation } from './rotation';
import { signal, type Signal } from './signals';
import { resolveViewerTexts } from './texts';

/** Stands for `NotesView`: only what it is told. */
const told: string[] = [];
class View {
  constructor() {
    told.push('new');
  }
  update(notes: readonly WjPdfNote[]): void {
    told.push(notes.map(({ id }) => id).join());
  }
  showFrame(): void {
    told.push('frame');
  }
  remove(): void {
    told.push('removed');
  }
}

/** A page whose notes change with `give()`, and whose code arrives with `code`. */
function shownPage() {
  const code = deferred<{ NotesView: typeof View }>();
  const load = vi.fn(() => code.promise);
  let give!: (notes: readonly WjPdfNote[]) => void;
  let pick!: () => void;
  const views = new Map<number, NotesView>();
  const drawn = vi.fn();
  const notes = (() => NO_NOTES) as Signal<readonly WjPdfNote[]>;
  const picked = signal(null);
  const turn = signal<WjPdfRotation>(0);
  const stop = showNotes(document.createElement('div'), { pageNumber: 3 } as PDFPageProxy, {
    notes,
    picked,
    part: new Part(load, () => undefined) as unknown as NotesPart,
    watch: (read: unknown, act: unknown) => {
      if (read === picked) {
        pick = act as typeof pick;
      } else if (read !== turn) {
        give = (now) => (act as (value: object) => void)({ now });
      }
      return () => told.push('unwatched');
    },
    views,
    drawn,
    kindName: String,
    texts: resolveViewerTexts,
    turn,
    actions: {
      origin: signal(null),
      colors: signal({}),
      layers: signal([]),
      change: vi.fn(),
      changeMore: vi.fn(),
      remove: vi.fn(),
      say: vi.fn(),
    },
    frameRemoved: vi.fn(),
  });
  const arrive = async () => {
    code.resolve({ NotesView: View });
    await code.promise;
    await new Promise((done) => setTimeout(done));
  };
  return { load, give, pick, stop, arrive, views, drawn };
}

const note = (id: string) => savedNote('text', { id }) as WjPdfNote;

describe('the notes of a page, while their code arrives', () => {
  beforeEach(() => told.splice(0));

  it('a page without notes does not ask for it', () => {
    const { load, give } = shownPage();
    give(NO_NOTES);
    expect(load).not.toHaveBeenCalled();
  });

  it('shows the last ones, once', async () => {
    const { give, arrive } = shownPage();
    give([note('a')]);
    give([note('a'), note('b')]);
    await arrive();
    expect(told[0]).toBe('new');
    expect(told.filter((what) => what === 'new')).toHaveLength(1);
    expect(told.at(-1)).toBe('a,b');
  });

  it('shows none that were taken away meanwhile', async () => {
    const { give, arrive } = shownPage();
    give([note('a')]);
    give(NO_NOTES);
    await arrive();
    expect(told.at(-1)).toBe('');
  });

  it('tells each time that the page shows them', async () => {
    const { give, arrive, drawn } = shownPage();
    give(NO_NOTES);
    expect(drawn).toHaveBeenCalledTimes(1);
    give([note('a')]);
    expect(drawn).toHaveBeenCalledTimes(1);
    await arrive();
    expect(drawn).toHaveBeenCalledTimes(2);
    give(NO_NOTES);
    expect(drawn).toHaveBeenCalledTimes(3);
  });

  it('a page that went away meanwhile gets nothing', async () => {
    const { give, stop, arrive } = shownPage();
    give([note('a')]);
    stop();
    await arrive();
    expect(told).toEqual(['unwatched', 'unwatched', 'unwatched']);
  });

  it('is told of a note that is selected, and is found by its page', async () => {
    const { give, pick, stop, arrive, views } = shownPage();
    give([note('a')]);
    pick();
    expect(views.size).toBe(0);
    await arrive();
    pick();
    expect(told).toEqual(['new', 'a', 'frame']);
    expect([...views.keys()]).toEqual([3]);
    stop();
    expect(told.at(-1)).toBe('removed');
    expect(views.size).toBe(0);
  });
});
