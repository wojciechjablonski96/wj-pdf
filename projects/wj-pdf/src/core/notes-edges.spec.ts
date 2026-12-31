import { NEW, savedLayer, savedNote } from '../../testing/note-samples';
import { dataOf, openNotes } from '../../testing/open-notes';
import type { WjPdfNotesData } from './note-types';
import { computed } from './signals';

describe('the undo and what is not a step', () => {
  it('makes again a layer as it was when it went away', () => {
    const { notes, ids, write } = openNotes();
    notes.edit(() => {
      notes.addLayer({ id: 'a', access: 'locked' });
      write('1', 'a');
    });
    notes.changeLayer('a', { access: 'open', visible: false });
    expect([notes.undo(), ids()]).toEqual([true, []]);
    expect([notes.canRedo(), notes.redo(), ids()]).toEqual([true, true, ['1']]);
    expect(notes.layers()[0]).toMatchObject({ access: 'open', visible: false });
  });

  it('keeps what is seen through a step that makes and renames a layer', () => {
    const { notes } = openNotes();
    notes.edit(() => {
      notes.addLayer({ id: 'a', name: 'One' });
      notes.changeLayer('a', { name: 'Two' });
    });
    notes.changeLayer('a', { visible: false });
    notes.undo();
    notes.redo();
    expect(notes.layers()).toEqual([{ id: 'a', name: 'Two', visible: false, access: 'open' }]);
  });

  it('leaves in its place what was moved since without a step', () => {
    const { notes, ids, layers, write } = openNotes();
    ['a', 'b'].forEach((id) => notes.addLayer({ id }));
    ['1', '2', '3'].forEach((id) => write(id, 'a'));
    notes.changeLayer('a', { name: 'New' });
    notes.change('2', { x: 99 });
    notes.edit(() => [notes.moveLayer('a', 1), notes.remove('1')], { undo: false });
    notes.undo();
    expect(ids()).toEqual(['2', '3']);
    notes.undo();
    expect(layers()).toEqual(['b', 'a']);
    expect(notes.layers()[1].name).not.toBe('New');
  });
});

describe('apply inside an edit', () => {
  it('leaves nothing to undo in any of the steps around it', () => {
    const { notes, layers } = openNotes();
    const data = dataOf([savedLayer()], []);
    notes.edit(() => {
      notes.addLayer(savedLayer());
      notes.edit(() => notes.apply(data), { undo: false });
    });
    expect([notes.canUndo(), notes.undo(), layers()]).toEqual([false, false, ['l']]);
  });

  it('keeps the step when it touches other layers', () => {
    const { notes, ids, write } = openNotes();
    ['a', 'l'].forEach((id) => notes.addLayer({ id }));
    const data = dataOf([savedLayer()], [savedNote()]);
    notes.edit(() => {
      write('1', 'a');
      notes.apply(data, { mode: 'layers' });
    });
    expect([notes.undo(), ids()]).toEqual([true, ['text']]);
  });
});

describe('the current layer', () => {
  it('is none after it was closed or taken away, also when it is back', () => {
    const { notes } = openNotes();
    notes.addLayer({ id: 'a' });
    notes.setCurrentLayer('a');
    notes.changeLayer('a', { access: 'locked' });
    notes.changeLayer('a', { access: 'open' });
    expect(notes.currentLayer()).toBeNull();
    notes.setCurrentLayer('a');
    notes.removeLayer('a');
    notes.addLayer({ id: 'a' });
    expect(notes.currentLayer()).toBeNull();
  });
});

describe('incomplete', () => {
  const mine = dataOf([savedLayer()], [savedNote(), savedNote('text', { id: 'bad', page: 9 })]);
  const other = dataOf([savedLayer({ id: 'b' })], []);

  it('stays after other layers were taken whole', () => {
    const { notes } = openNotes();
    notes.apply(mine);
    notes.apply(other, { mode: 'layers' });
    expect(notes.incomplete()).toBe(true);
    notes.apply(other);
    expect(notes.incomplete()).toBe(false);
  });

  it('ends when the app has saved all the same, with data from after it', () => {
    const { notes } = openNotes();
    const before = notes.export() as WjPdfNotesData;
    notes.apply(mine);
    notes.markSaved(before);
    expect(notes.incomplete()).toBe(true);
    notes.markSaved(notes.export() as WjPdfNotesData);
    expect(notes.incomplete()).toBe(false);
  });
});

describe('apply with layers', () => {
  it('looks at no other layer', () => {
    const { notes, ids, layers, write } = openNotes();
    notes.addLayer({ id: 'mine' });
    write('1', 'mine');
    const data = dataOf(
      [savedLayer(), savedLayer({ id: 'mine', access: 'fixed' }), null],
      [savedNote(), savedNote('text', { id: '2', layer: 'mine' }), 'wrong'],
    );
    expect(notes.apply(data, { mode: 'layers', layers: ['l'] })).toMatchObject({
      ...{ layers: 1, notes: 1, skipped: 0 },
    });
    expect([layers(), ids()]).toEqual([
      ['mine', 'l'],
      ['1', 'text'],
    ]);
    expect(notes.layers()[0].access).toBe('open');
  });
});

describe('data that is not from JSON', () => {
  it('is not read without an end', () => {
    const { notes } = openNotes();
    const endless = [1, 2, 3, 4, 5, 6, 7, 8];
    endless[Symbol.iterator] = function* () {
      for (;;) yield 1;
    };
    expect(notes.add({ ...NEW.highlight, quads: [endless] } as never)).not.toBeNull();
    expect(notes.notes()[0]).toMatchObject({ quads: [[1, 2, 3, 4, 5, 6, 7, 8]] });
    const huge = 4_294_967_295;
    expect(notes.apply(dataOf([savedLayer()], new Array(huge)))).toMatchObject({ skipped: huge });
  });
});

describe('what changes', () => {
  it('refuses a member that never changes, and takes the one that is the same', () => {
    const { notes, write } = openNotes();
    write('1');
    const [note] = notes.notes();
    const change = (value: object) => notes.change('1', value as never);
    expect([change({ id: '2' }), change({ kind: 'drawing' }), change({ created: 'x' })]).toEqual([
      ...[false, false, false],
    ]);
    expect([change({ ...note, x: 5 }), notes.notes()[0]]).toMatchObject([true, { x: 5 }]);
    const rename = (value: object) => notes.changeLayer(note.layer, value as never);
    expect([rename({ id: 'other' }), rename({ id: note.layer, name: 'New' })]).toEqual([
      ...[false, true],
    ]);
    expect(rename({ name: undefined, visible: false })).toBe(true);
    expect(notes.layers()[0]).toMatchObject({ name: 'New', visible: false });
  });

  it('is told only to who reads it', () => {
    const { notes, write } = openNotes();
    write('1');
    const runs = { layers: 0, notes: 0 };
    const layers = computed(() => (notes.layers(), ++runs.layers));
    const all = computed(() => (notes.notes(), ++runs.notes));
    const read = () => (layers(), all(), { ...runs });
    expect(read()).toEqual({ layers: 1, notes: 1 });
    notes.change('1', { x: 5 });
    expect(read()).toEqual({ layers: 1, notes: 2 });
    notes.changeLayer(notes.layers()[0].id, { visible: false });
    expect(read()).toEqual({ layers: 2, notes: 2 });
    notes.edit(() => undefined);
    expect(read()).toEqual({ layers: 2, notes: 2 });
    notes.addLayer({ id: 'b' });
    write('2', 'b');
    notes.moveLayer('b', 0);
    expect([read(), notes.notes().map(({ id }) => id)]).toEqual([
      { layers: 3, notes: 3 },
      ['2', '1'],
    ]);
  });
});
