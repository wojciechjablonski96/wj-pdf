import { NEW, savedLayer, savedNote } from '../../testing/note-samples';
import { dataOf, documentOf, openNotes as open } from '../../testing/open-notes';
import type { WjPdfNewNote, WjPdfNoteChange, WjPdfNotesData } from './note-types';

describe('Notes without a document', () => {
  it('has nothing, and does nothing', () => {
    const { notes } = open(null);
    let runs = 0;
    notes.edit(() => runs++);
    expect(runs).toBe(1);
    expect([notes.layers(), notes.notes(), notes.currentLayer()]).toEqual([[], [], null]);
    expect([notes.unsaved(), notes.incomplete(), notes.canUndo(), notes.canRedo()]).toEqual(
      Array(4).fill(false),
    );
    expect([notes.add(NEW.text), notes.addLayer(), notes.export()]).toEqual([null, null, null]);
    expect([notes.setCurrentLayer(null), notes.undo(), notes.redo()]).toEqual(Array(3).fill(false));
    expect(notes.apply(dataOf([], []))).toEqual({
      ...{ status: 'no-document', document: null },
      ...{ layers: 0, notes: 0, skipped: 0 },
    });
  });

  it('forgets the notes of a document with the document', () => {
    const { notes, opened } = open();
    notes.style.set({ ...notes.style(), text: { color: '#111111', size: 20 } });
    notes.add(NEW.text);
    notes.apply(null);
    const data = notes.export() as WjPdfNotesData;
    opened.set(documentOf('two'));
    expect([notes.notes(), notes.layers(), notes.currentLayer()]).toEqual([[], [], null]);
    expect([notes.unsaved(), notes.incomplete(), notes.canUndo()]).toEqual([false, false, false]);
    expect(notes.markSaved(data)).toBe(false);
    expect(notes.style().text.size).toBe(20);
  });
});

describe('the layers', () => {
  it('adds them over the others, with what is left out', () => {
    const { notes, say } = open();
    const first = notes.addLayer();
    notes.addLayer({ id: 'b', name: 'B', visible: false, access: 'fixed' });
    say('');
    notes.addLayer();
    expect(notes.layers()).toEqual([
      { id: first, name: 'My notes', visible: true, access: 'open' },
      { id: 'b', name: 'B', visible: false, access: 'fixed' },
      expect.objectContaining({ name: 'Notes' }),
    ]);
    expect(first).toMatch(/^[0-9a-f]{32}$/);
    expect(notes.currentLayer()).toBeNull();
  });

  it('refuses a wrong one, one that is there, and one too many', () => {
    const { notes } = open();
    notes.addLayer({ id: 'a' });
    const wrong = [{ id: 'a' }, { name: '' }, { access: 'x' }, { color: 'red' }, null, 5];
    expect(wrong.map((layer) => notes.addLayer(layer as object))).toEqual(Array(6).fill(null));
    for (let i = 1; i < 100; i++) notes.addLayer();
    expect(notes.addLayer()).toBeNull();
    expect(notes.add({ ...NEW.text })).toBeNull();
    expect(notes.layers()).toHaveLength(100);
  });

  it('changes and moves them', () => {
    const { notes, layers } = open();
    ['a', 'b', 'c'].forEach((id) => notes.addLayer({ id, name: id }));
    expect(notes.changeLayer('a', { name: 'A', visible: false, access: 'locked' })).toBe(true);
    expect(notes.layers()[0]).toEqual({ id: 'a', name: 'A', visible: false, access: 'locked' });
    expect(notes.moveLayer('a', 2)).toBe(true);
    expect(layers()).toEqual(['b', 'c', 'a']);
    expect(notes.moveLayer('a', 0)).toBe(true);
    expect(layers()).toEqual(['a', 'b', 'c']);
    expect([-1, 3, 0.5, NaN].map((index) => notes.moveLayer('a', index))).toEqual(
      Array(4).fill(false),
    );
    expect(notes.moveLayer('x', 0)).toBe(false);
    expect(notes.changeLayer('x', { name: 'X' })).toBe(false);
    expect(notes.changeLayer('b', { name: 'B', access: 'x' as 'open' })).toBe(false);
    expect(notes.layers()[1].name).toBe('b');
  });

  it('removes one with its notes', () => {
    const { notes, ids, write } = open();
    ['a', 'b'].forEach((id) => notes.addLayer({ id }));
    write('1', 'a');
    write('2', 'b');
    expect([notes.removeLayer('a'), notes.removeLayer('a')]).toEqual([true, false]);
    expect(ids()).toEqual(['2']);
  });

  it('lets the reader write only in an open one', () => {
    const { notes } = open();
    notes.addLayer({ id: 'a' });
    notes.addLayer({ id: 'b', access: 'locked' });
    expect(['a', 'b', 'x'].map((id) => notes.setCurrentLayer(id))).toEqual([true, false, false]);
    expect(notes.currentLayer()).toBe('a');
    notes.changeLayer('a', { access: 'fixed' });
    expect(notes.currentLayer()).toBeNull();
    notes.changeLayer('a', { access: 'open' });
    notes.setCurrentLayer('a');
    notes.removeLayer('a');
    expect(notes.currentLayer()).toBeNull();
    expect(notes.setCurrentLayer(null)).toBe(true);
  });
});

describe('the notes', () => {
  it.each(['highlight', 'text', 'drawing', 'picture'] as const)(
    'begins one with the style: %s',
    (kind) => {
      const { notes } = open();
      const id = notes.add(NEW[kind]);
      const [note] = notes.notes();
      const { created, changed, layer } = note;
      expect(note).toEqual(savedNote(kind, { id, created, changed, layer }));
      expect(created).toBe(changed);
      expect(Math.abs(Date.parse(created) - Date.now())).toBeLessThan(10_000);
    },
  );

  it('takes the good part of a style', () => {
    const { notes } = open();
    notes.style.set({ text: { color: 'red', size: 30 } } as never);
    notes.add(NEW.text);
    notes.add(NEW.drawing);
    notes.style.set(null as never);
    notes.add(NEW.text);
    expect(notes.notes()).toMatchObject([
      { color: '#000000', size: 30 },
      { thickness: 2 },
      { size: 14 },
    ]);
  });

  it('puts one without a layer in the current one, or makes it once', () => {
    const { notes, layers, write } = open();
    notes.addLayer({ id: 'teacher' });
    write('1');
    write('2');
    expect(layers()).toEqual(['teacher', notes.currentLayer()]);
    expect(new Set(notes.notes().map(({ layer }) => layer))).toEqual(new Set([layers()[1]]));
    write('3', 'teacher');
    expect(notes.notes().map(({ id }) => id)).toEqual(['3', '1', '2']);
  });

  it('refuses a wrong one, and makes no layer for it', () => {
    const { notes, write } = open();
    const wrong = [null, {}, { kind: 'x' }, { ...NEW.text, page: 9 }, { ...NEW.text, quads: [] }];
    expect(wrong.map((note) => notes.add(note as WjPdfNewNote))).toEqual(Array(5).fill(null));
    expect(write('1', 'nowhere')).toBeNull();
    expect(notes.layers()).toEqual([]);
    expect([write('1'), write('1')]).toEqual(['1', null]);
  });

  it('makes all of a change or nothing', () => {
    const { notes, write } = open();
    write('1');
    const [old] = notes.notes();
    const wrong = [{ x: 5, size: 1 }, { quads: [] }, { text: undefined }, { layer: 'x' }, null];
    expect(wrong.map((change) => notes.change('1', change as WjPdfNoteChange))).toEqual(
      Array(5).fill(false),
    );
    expect(notes.change('x', { page: 1 })).toBe(false);
    expect(notes.notes()[0]).toBe(old);
    expect(notes.change('1', { x: 5, comment: 'Look' })).toBe(true);
    expect(notes.notes()[0]).toMatchObject({ x: 5, comment: 'Look', created: old.created });
    expect(notes.change('1', { comment: undefined })).toBe(true);
    expect(notes.notes()[0]).not.toHaveProperty('comment');
  });

  it('does nothing for a change that changes nothing', () => {
    const { notes } = open();
    const id = notes.add(NEW.drawing) as string;
    const [note] = notes.notes();
    notes.markSaved(notes.export() as WjPdfNotesData);
    expect(notes.change(id, { lines: [[1, 2, 3, 4.001]] })).toBe(true);
    expect(notes.notes()[0]).toBe(note);
    expect(notes.unsaved()).toBe(false);
  });

  it('keeps the place of a note, or puts it over those of its new layer', () => {
    const { notes, ids, write } = open();
    ['a', 'b'].forEach((id) => notes.addLayer({ id }));
    ['1', '2'].forEach((id) => write(id, 'a'));
    write('3', 'b');
    notes.change('1', { page: 2 });
    expect(ids()).toEqual(['1', '2', '3']);
    notes.change('1', { layer: 'b' });
    expect(ids()).toEqual(['2', '3', '1']);
    expect([notes.remove('3'), notes.remove('3')]).toEqual([true, false]);
    expect(ids()).toEqual(['2', '1']);
  });

  it('has room for so many numbers and no more', () => {
    const { notes } = open();
    const lines = [Array<number>(200_000).fill(1)];
    const added = Array.from({ length: 26 }, () => notes.add({ ...NEW.drawing, lines } as never));
    expect(added.filter(Boolean)).toHaveLength(25);
    const small = { ...NEW.text, id: 's' };
    expect(notes.add(small)).toBe('s');
    expect(notes.remove(added[0] as string)).toBe(true);
    expect(notes.add({ ...NEW.drawing, lines } as never)).not.toBeNull();
  });
});

describe('undo and redo', () => {
  it('goes back and forth, to the very same notes', () => {
    const { notes, write, layers } = open();
    write('1');
    const [first] = notes.notes();
    notes.change('1', { page: 2 });
    const [second] = notes.notes();
    notes.remove('1');
    expect([notes.canUndo(), notes.canRedo()]).toEqual([true, false]);
    expect(notes.undo()).toBe(true);
    expect(notes.notes()[0]).toBe(second);
    notes.undo();
    expect(notes.notes()[0]).toBe(first);
    notes.undo();
    expect([layers(), notes.canUndo(), notes.undo()]).toEqual([[], false, false]);
    notes.redo();
    expect(notes.notes()[0]).toBe(first);
    expect(notes.currentLayer()).toBe(first.layer);
    notes.redo();
    notes.redo();
    expect([notes.notes(), notes.canRedo(), notes.redo()]).toEqual([[], false, false]);
  });

  it('puts back a layer with its notes, in their order', () => {
    const { notes, ids, layers, write } = open();
    ['a', 'b'].forEach((id) => notes.addLayer({ id }));
    ['1', '2', '3'].forEach((id) => write(id, 'a'));
    notes.remove('2');
    notes.removeLayer('a');
    notes.undo();
    expect([ids(), layers()]).toEqual([
      ['1', '3'],
      ['a', 'b'],
    ]);
    notes.undo();
    expect(ids()).toEqual(['1', '2', '3']);
    notes.moveLayer('a', 1);
    notes.undo();
    expect(layers()).toEqual(['a', 'b']);
  });

  it('forgets what was undone after a new step, and the steps before the last 100', () => {
    const { notes, write } = open();
    write('1');
    for (let page = 0; page < 101; page++) notes.change('1', { x: page });
    notes.undo();
    notes.change('1', { x: 500 });
    expect(notes.canRedo()).toBe(false);
    let count = 0;
    while (notes.undo()) count++;
    expect(count).toBe(100);
    expect(notes.notes()[0]).toMatchObject({ x: 0 });
  });

  it('makes one step of an edit, also when it fails', () => {
    const { notes, ids, write } = open();
    expect(() =>
      notes.edit(() => {
        write('1');
        notes.edit(() => write('2'));
        expect(notes.undo()).toBe(false);
        throw new Error('Mine.');
      }),
    ).toThrow('Mine.');
    expect(ids()).toEqual(['1', '2']);
    notes.undo();
    expect([ids(), notes.canUndo()]).toEqual([[], false]);
    notes.redo();
    expect(ids()).toEqual(['1', '2']);
  });

  it('renames a layer twice in one step', () => {
    const { notes } = open();
    notes.addLayer({ id: 'a', name: 'A' });
    notes.edit(() => ['B', 'C'].forEach((name) => notes.changeLayer('a', { name })));
    notes.undo();
    expect(notes.layers()[0].name).toBe('A');
    notes.redo();
    expect(notes.layers()[0].name).toBe('C');
  });

  it('makes no step without the undo', () => {
    const { notes, ids, write } = open();
    write('1');
    notes.edit(() => ['2', '3'].forEach((id) => write(id)), { undo: false });
    expect(notes.unsaved()).toBe(true);
    notes.edit(() => {
      write('4');
      notes.edit(() => write('5'), { undo: false });
    });
    notes.undo();
    expect(ids()).toEqual(['1', '2', '3', '5']);
    // The layer that came with the first note is not empty.
    expect(notes.canUndo()).toBe(false);
  });

  it('does not undo what is seen, nor who may write', () => {
    const { notes } = open();
    notes.addLayer({ id: 'a', name: 'A' });
    notes.changeLayer('a', { name: 'B' });
    notes.changeLayer('a', { visible: false });
    notes.undo();
    expect(notes.layers()[0]).toEqual({ id: 'a', name: 'A', visible: false, access: 'open' });
    notes.changeLayer('a', { access: 'locked' });
    expect([notes.canUndo(), notes.canRedo()]).toEqual([false, false]);
  });

  it('passes over a layer that is not open, until it is', () => {
    const { notes, ids, write } = open();
    ['a', 'b'].forEach((id) => notes.addLayer({ id }));
    write('1', 'a');
    write('2', 'b');
    notes.changeLayer('b', { access: 'locked' });
    notes.undo();
    expect(ids()).toEqual(['2']);
    notes.changeLayer('b', { access: 'open' });
    notes.undo();
    expect(ids()).toEqual([]);
  });

  it('passes over a note that was changed since in another way', () => {
    const { notes, write } = open();
    write('1');
    notes.change('1', { x: 1 });
    notes.edit(() => notes.change('1', { x: 2 }), { undo: false });
    expect([notes.undo(), notes.notes()[0]]).toEqual([false, expect.objectContaining({ x: 2 })]);
  });
});

describe('unsaved', () => {
  it('is true after a change, until its data is safe', () => {
    const { notes, write } = open();
    expect(notes.unsaved()).toBe(false);
    write('1');
    const older = notes.export() as WjPdfNotesData;
    expect(notes.unsaved()).toBe(true);
    write('2');
    expect([notes.markSaved(older), notes.unsaved()]).toEqual([true, true]);
    const newer = notes.export() as WjPdfNotesData;
    expect([notes.markSaved(newer), notes.unsaved()]).toEqual([true, false]);
    expect([notes.markSaved(older), notes.unsaved()]).toEqual([true, false]);
    notes.undo();
    expect(notes.unsaved()).toBe(true);
  });

  it('knows only the whole of an export', () => {
    const { notes, layers, write } = open();
    write('1');
    const part = notes.export({ layers: layers() }) as WjPdfNotesData;
    const copy = { ...(notes.export() as WjPdfNotesData) };
    const wrong = [part, copy, null, undefined, 'x'] as WjPdfNotesData[];
    expect(wrong.map((data) => notes.markSaved(data))).toEqual(Array(5).fill(false));
    expect(notes.unsaved()).toBe(true);
  });

  it('is about work, not about what is seen', () => {
    const { notes } = open();
    notes.addLayer({ id: 'a' });
    notes.markSaved(notes.export() as WjPdfNotesData);
    notes.changeLayer('a', { visible: false });
    notes.moveLayer('a', 0);
    expect(notes.unsaved()).toBe(false);
    notes.changeLayer('a', { access: 'locked' });
    expect(notes.unsaved()).toBe(true);
  });
});

describe('export and apply', () => {
  it('takes back all of what it gave', () => {
    const { notes, layers } = open();
    notes.addLayer({ id: 'a', name: 'A', visible: false, access: 'fixed' });
    Object.values(NEW).forEach((note) => notes.add({ ...note, layer: 'a', comment: ' ' }));
    Object.values(NEW).forEach((note) => notes.add({ ...note, author: 'Me' }));
    notes.moveLayer('a', 1);
    const data = notes.export() as WjPdfNotesData;
    expect([Object.isFrozen(data), Object.isFrozen(data.notes)]).toEqual([true, true]);
    const other = open().notes;
    expect(other.apply(JSON.parse(JSON.stringify(data)))).toEqual({
      ...{ status: 'applied', document: 'same' },
      ...{ layers: 2, notes: 8, skipped: 0 },
    });
    expect(other.export()).toEqual(data);
    expect([other.unsaved(), other.incomplete(), other.canUndo()]).toEqual(Array(3).fill(false));
    expect(notes.export({ layers: ['a', 'x'] })?.notes).toHaveLength(4);
    expect(notes.export({ layers: ['a'] })?.layers.map(({ id }) => id)).toEqual([layers()[1]]);
  });

  it.each([
    [null, 'unknown-format'],
    ['{}', 'unknown-format'],
    [[], 'unknown-format'],
    [dataOf([], [], { format: 'other' }), 'unknown-format'],
    [dataOf([], [], { version: '1' }), 'unknown-format'],
    [dataOf([], [], { version: 0 }), 'unknown-format'],
    [dataOf([], [], { document: null }), 'unknown-format'],
    [dataOf({}, []), 'unknown-format'],
    [dataOf([], 'x'), 'unknown-format'],
    [dataOf(null, null, { version: 2 }), 'newer-version'],
    [dataOf([], [], { document: { fingerprint: 'two' } }), 'other-document'],
    [dataOf([], [], { document: {} }), 'other-document'],
  ])('changes nothing with data it cannot use: %#', (data, status) => {
    const { notes, ids, write } = open();
    write('1');
    expect(notes.apply(data)).toMatchObject({ status, layers: 0, notes: 0, skipped: 0 });
    expect([ids(), notes.canUndo(), notes.unsaved()]).toEqual([['1'], true, true]);
    expect(notes.incomplete()).toBe(true);
    notes.apply(dataOf([], []));
    expect([ids(), notes.incomplete()]).toEqual([[], false]);
  });

  it('knows another version of the document', () => {
    const { notes } = open(documentOf('one', 'r2'));
    const apply = (document: object, anyDocument?: boolean) =>
      notes.apply(dataOf([], [], { document }), { anyDocument });
    const base = { fingerprint: 'one', revision: 'r2', pages: 3 };
    expect(apply(base).document).toBe('same');
    expect(apply({ ...base, revision: 'r1' })).toMatchObject({
      status: 'applied',
      document: 'changed',
    });
    expect(apply({ ...base, pages: 4 }).document).toBe('changed');
    expect(apply({ ...base, fingerprint: 'two' }, true)).toMatchObject({
      status: 'applied',
      document: 'other',
    });
  });

  it('leaves out what is wrong, and counts it', () => {
    const { notes, ids, layers } = open();
    const applied = notes.apply(
      dataOf(
        [savedLayer(), savedLayer({ name: 'Again' }), savedLayer({ id: '__proto__' }), null],
        [
          savedNote('text', { id: 'constructor' }),
          savedNote('text', { id: 'constructor', x: 99 }),
          savedNote('text', { id: '__proto__', layer: '__proto__' }),
          savedNote('text', { layer: 'nowhere' }),
          savedNote('text', { page: 4 }),
          undefined,
        ],
      ),
    );
    expect(applied).toMatchObject({ status: 'applied', layers: 2, notes: 2, skipped: 6 });
    expect([layers(), ids()]).toEqual([
      ['l', '__proto__'],
      ['constructor', '__proto__'],
    ]);
    expect(notes.layers()[0].name).toBe('Layer');
    expect(notes.notes()[0]).toMatchObject({ x: 10 });
    expect([notes.incomplete(), notes.unsaved()]).toEqual([true, false]);
  });

  it('has room for so many and no more', () => {
    const { notes } = open();
    const layers = Array.from({ length: 101 }, (_, i) => savedLayer({ id: i ? `l${i}` : 'l' }));
    const many = Array.from({ length: 20_001 }, (_, i) => savedNote('text', { id: `n${i}` }));
    const applied = notes.apply(dataOf(layers, many));
    expect(applied).toMatchObject({ layers: 100, notes: 20_000, skipped: 2 });
    expect(notes.add({ ...NEW.text, layer: 'l' })).toBeNull();
  });

  it('puts whole layers in the place of the old ones', () => {
    const { notes, ids, layers, write } = open();
    ['a', 'b', 'c'].forEach((id) => notes.addLayer({ id }));
    ['1', '2'].forEach((id) => write(id, 'a'));
    write('3', 'b');
    notes.setCurrentLayer('b');
    notes.markSaved(notes.export() as WjPdfNotesData);
    const data = dataOf(
      [savedLayer({ id: 'new' }), savedLayer({ id: 'b' })],
      [
        savedNote('text', { id: '3', layer: 'b', x: 77 }),
        savedNote('text', { id: '1', layer: 'new' }),
      ],
    );
    expect(notes.apply(data, { mode: 'layers' })).toMatchObject({
      layers: 2,
      notes: 2,
      skipped: 0,
    });
    expect(layers()).toEqual(['a', 'b', 'c', 'new']);
    expect(ids().slice(0, 3)).toEqual(['1', '2', '3']);
    expect(ids()[3]).toMatch(/^[0-9a-f]{32}$/);
    expect(notes.notes()[2]).toMatchObject({ x: 77 });
    expect([notes.unsaved(), notes.currentLayer()]).toEqual([true, null]);
    // The step of the note in the replaced layer is gone, those of the others are not.
    notes.undo();
    expect(ids().slice(0, 2)).toEqual(['1', '3']);
  });

  it('starts the steps again after an apply in the middle of an edit', () => {
    const { notes, ids, write } = open();
    notes.edit(() => {
      write('1');
      notes.apply(dataOf([savedLayer()], [savedNote()]));
      write('2', 'l');
    });
    expect(ids()).toEqual(['text', '2']);
    notes.undo();
    expect([ids(), notes.canUndo()]).toEqual([['text'], false]);
  });
});
