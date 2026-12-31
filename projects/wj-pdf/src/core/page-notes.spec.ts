import type { PDFPageProxy } from 'pdfjs-dist';

import { deferred } from '../../testing/deferred';
import { savedNote } from '../../testing/note-samples';
import type { WjPdfNote } from './note-types';
import { NO_NOTES, showNotes, type NotesPart } from './page-notes';
import { Part } from './part';
import type { Signal } from './signals';

/** Stands for `NotesView`: only what it is told. */
const told: string[] = [];
class View {
  constructor() {
    told.push('new');
  }
  update(notes: readonly WjPdfNote[]): void {
    told.push(notes.map(({ id }) => id).join());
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
  const stop = showNotes(document.createElement('div'), {} as PDFPageProxy, {
    notes: (() => NO_NOTES) as Signal<readonly WjPdfNote[]>,
    part: new Part(load, () => undefined) as unknown as NotesPart,
    watch: (_: unknown, act: unknown) => {
      give = act as typeof give;
      return () => told.push('unwatched');
    },
    kindName: String,
  });
  const arrive = async () => {
    code.resolve({ NotesView: View });
    await code.promise;
    await new Promise((done) => setTimeout(done));
  };
  return { load, give, stop, arrive };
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

  it('a page that went away meanwhile gets nothing', async () => {
    const { give, stop, arrive } = shownPage();
    give([note('a')]);
    stop();
    await arrive();
    expect(told).toEqual(['unwatched']);
  });
});
