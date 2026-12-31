import { NEW } from '../../testing/note-samples';
import { openNotes } from '../../testing/open-notes';
import type { Notes } from './notes';
import type { WjPdfNotesData } from './note-types';

/** The same numbers at each run, so that a failure can be seen again. */
function numbersFrom(seed: number): (max: number) => number {
  let state = seed;
  return (max) => {
    state = (state * 48_271) % 2_147_483_647;
    return state % max;
  };
}

/** One thing that a reader or an app may do, good or not. `isApart`: also what the undo passes over. */
function act(notes: Notes, below: (max: number) => number, isApart: boolean): void {
  const note = notes.notes()[below(notes.notes().length + 1)]?.id ?? 'nobody';
  const layer = notes.layers()[below(notes.layers().length + 1)]?.id;
  const kinds = Object.values(NEW);
  const place = (below(2_000_000) - 1_000_000) / 997;
  const closed = isApart && below(4) === 0;
  const acts = [
    () => notes.add({ ...kinds[below(kinds.length)], layer }),
    () => notes.add({ ...kinds[below(kinds.length)], comment: ' '.repeat(below(3)) }),
    () => notes.add({ ...NEW.drawing, lines: [[place, -place, place / 3, 0]] } as never),
    () => notes.change(note, { x: place, y: place / 7 }),
    () => notes.change(note, { layer }),
    () => notes.remove(note),
    () => notes.addLayer({ access: closed ? 'locked' : 'open' }),
    () => notes.changeLayer(layer ?? '', { name: `N${below(9)}`, visible: below(2) === 0 }),
    () => notes.changeLayer(layer ?? '', { access: closed ? 'fixed' : 'open' }),
    () => notes.moveLayer(layer ?? '', below(3)),
    () => below(4) === 0 && notes.removeLayer(layer ?? ''),
    () => notes.setCurrentLayer(layer ?? null),
    () => notes.undo(),
    () => notes.undo(),
    () => notes.redo(),
  ];
  const run = acts[below(acts.length)];
  if (below(5) > 0) {
    run();
    return;
  }
  const both = () => {
    run();
    act(notes, below, isApart);
  };
  notes.edit(both, { undo: !isApart || below(3) > 0 });
}

function afterMany(seed: number, isApart: boolean): Notes {
  const { notes } = openNotes();
  const below = numbersFrom(seed);
  for (let i = 0; i < 60; i++) act(notes, below, isApart);
  return notes;
}

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

describe('Notes, whatever is done', () => {
  it.each(SEEDS)('gives data that it takes back whole: %i', (seed) => {
    const data = afterMany(seed, true).export() as WjPdfNotesData;
    const layers = data.layers.map(({ id }) => id);
    expect(data.notes.filter(({ layer }) => !layers.includes(layer))).toEqual([]);
    expect(new Set(data.notes.map(({ id }) => id)).size).toBe(data.notes.length);

    const { notes } = openNotes();
    const saved: unknown = JSON.parse(JSON.stringify(data));
    for (const mode of ['replace', 'layers'] as const) {
      expect(notes.apply(saved, { mode })).toMatchObject({ skipped: 0, notes: data.notes.length });
      expect(notes.export()).toEqual(data);
    }
  });

  it.each(SEEDS)('undoes all, and makes all again: %i', (seed) => {
    const notes = afterMany(seed, false);
    const data = notes.export();
    let steps = 0;
    while (notes.undo()) steps++;
    expect(notes.notes()).toEqual([]);
    expect(notes.layers()).toEqual([]);
    while (steps > 0 && notes.redo()) steps--;
    expect(steps).toBe(0);
    expect(notes.export()).toEqual(data);
  });
});
