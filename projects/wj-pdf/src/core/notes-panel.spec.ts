import { openNotes } from '../../testing/open-notes';
import { NEW } from '../../testing/note-samples';
import type { WjPdfNewNote } from './note-types';
import { NotesPanel } from './notes-panel';
import { signal } from './signals';
import { resolveTexts } from './texts';

const TEXTS = resolveTexts();

function opened() {
  const { notes, opened: document, write } = openNotes();
  const pageCount = signal(3);
  const panel = new NotesPanel(signal({ notes, pageCount }));
  const add = (id: string, more: object = {}) =>
    notes.add({ ...NEW.text, id, ...more } as WjPdfNewNote);
  return {
    notes,
    document,
    pageCount,
    panel,
    write,
    add,
    names: () => panel.layers().map(({ layer }) => layer.name),
    /** The notes of each page. */
    pages: () => panel.pages().map(({ page, rows }) => [page, ...rows.map(({ note }) => note.id)]),
    said: () => panel.said()?.text,
  };
}

describe('NotesPanel, the layers', () => {
  it('are from the highest, with how many notes they have', () => {
    const { notes, panel, write } = opened();
    notes.addLayer({ id: 'a', name: 'A' });
    notes.addLayer({ id: 'b', name: 'B', visible: false });
    write('1', 'a');
    write('2', 'a');
    write('3', 'b');
    expect(panel.layers().map(({ layer, count }) => [layer.id, count])).toEqual([
      ['b', 1],
      ['a', 2],
    ]);
    expect(panel.layers().map(({ isFirst, isLast }) => [isFirst, isLast])).toEqual([
      [true, false],
      [false, true],
    ]);
  });

  it('a new one is the current one, with a name that no other has', () => {
    const { notes, panel, names } = opened();
    const ids = [panel.add('Notes'), panel.add('Notes'), panel.add('Notes')];
    expect(names()).toEqual(['Notes 3', 'Notes 2', 'Notes']);
    expect(notes.currentLayer()).toBe(ids[2]);
    expect(panel.layers().map(({ isCurrent }) => isCurrent)).toEqual([true, false, false]);
  });

  it('there is no new one without a document', () => {
    const { document, pageCount, panel } = opened();
    expect(panel.isReady()).toBe(true);
    document.set(null);
    pageCount.set(0);
    expect(panel.isReady()).toBe(false);
    expect(panel.add('Notes')).toBeNull();
  });

  it('are shown, locked and chosen', () => {
    const { notes, panel } = opened();
    notes.addLayer({ id: 'a' });
    notes.addLayer({ id: 'b' });
    const layer = () => panel.rowOf('a')!.layer;
    panel.choose(layer());
    expect(notes.currentLayer()).toBe('a');
    panel.toggleShown(layer());
    expect(layer().visible).toBe(false);
    panel.toggleShown(layer());
    expect(layer().visible).toBe(true);
    panel.toggleLocked(layer());
    expect(layer().access).toBe('locked');
    panel.toggleLocked(layer());
    expect(layer().access).toBe('open');
  });

  it('take a new name, but not an empty one', () => {
    const { notes, panel, names } = opened();
    notes.addLayer({ id: 'a', name: 'A' });
    panel.rename('a', '  Mine ');
    expect(names()).toEqual(['Mine']);
    panel.rename('a', '  ');
    panel.rename('a', 'Mine');
    expect(names()).toEqual(['Mine']);
    notes.undo();
    expect(names()).toEqual(['A']);
  });

  it('go up and down, and no further than the others', () => {
    const { notes, panel, names, said } = opened();
    for (const name of ['c', 'b', 'a']) notes.addLayer({ id: name, name });
    panel.moveLayer('a', 'up');
    panel.moveLayer('c', 'down');
    expect(names()).toEqual(['a', 'b', 'c']);
    expect(said()).toBeUndefined();
    panel.moveLayer('b', 'up');
    expect(names()).toEqual(['b', 'a', 'c']);
    panel.moveLayer('b', 'down');
    panel.moveLayer('b', 'down');
    expect(names()).toEqual(['a', 'c', 'b']);
    expect(said()).toBe('moved');
  });

  it('go away with their notes, and come back', () => {
    const { notes, panel, names, pages, said, write } = opened();
    notes.addLayer({ id: 'a', name: 'A' });
    write('1', 'a');
    panel.removeLayer('a');
    expect([names(), pages(), said()]).toEqual([[], [], 'layerDeleted']);
    notes.undo();
    expect([names(), pages()]).toEqual([['A'], [[1, '1']]]);
  });

  it.each(['locked', 'fixed'] as const)('stay as they are while they are %s', (access) => {
    const { notes, panel, said, write } = opened();
    notes.addLayer({ id: 'a', name: 'A' });
    notes.addLayer({ id: 'b', name: 'B', access });
    write('1', 'b');
    const before = [notes.layers(), notes.notes()];
    panel.rename('b', 'Mine');
    panel.moveLayer('b', 'down');
    panel.removeLayer('b');
    panel.comment('1', 'why');
    panel.moveNote('1', 'a');
    panel.removeNote('1');
    expect([notes.layers(), notes.notes()]).toEqual(before);
    expect(said()).toBeUndefined();
    panel.toggleLocked(panel.rowOf('b')!.layer);
    expect(panel.rowOf('b')!.layer.access).toBe(access === 'locked' ? 'open' : 'fixed');
  });
});

describe('NotesPanel, what the reader writes', () => {
  it('is the name of a layer, or the comment of a note', () => {
    const { notes, panel, add } = opened();
    notes.addLayer({ id: 'a', name: 'A' });
    add('1', { layer: 'a', comment: 'why' });
    add('2', { layer: 'a' });
    expect(panel.written()).toBeNull();
    panel.write('name', 'a');
    expect([panel.isWriting('name', 'a'), panel.isWriting('comment', 'a')]).toEqual([true, false]);
    expect(panel.written()).toBe('A');
    panel.write('comment', '1');
    expect(panel.written()).toBe('why');
    panel.write('comment', '2');
    expect(panel.written()).toBe('');
  });

  it('has nothing to be written in when it is closed, hidden or gone', () => {
    const { notes, panel, add } = opened();
    notes.addLayer({ id: 'a', name: 'A' });
    add('1', { layer: 'a' });
    notes.changeLayer('a', { visible: false });
    panel.write('comment', '1');
    expect(panel.written()).toBeNull();
    panel.write('name', 'a');
    expect(panel.written()).toBe('A');
    notes.changeLayer('a', { access: 'locked' });
    expect(panel.written()).toBeNull();
    panel.write('name', 'nobody');
    expect(panel.written()).toBeNull();
  });

  it('ends once, and only that', () => {
    const { notes, panel, add } = opened();
    notes.addLayer({ id: 'a', name: 'A' });
    add('1', { layer: 'a' });
    panel.write('name', 'a');
    const name = panel.writing()!;
    panel.write('comment', '1');
    panel.endWriting(name, 'Mine');
    expect([panel.rowOf('a')!.layer.name, panel.isWriting('comment', '1')]).toEqual(['Mine', true]);
    panel.endWriting(panel.writing()!, null);
    expect([panel.writing(), notes.notes()[0].comment]).toEqual([null, undefined]);
  });

  it('keeps its row, however many come before', () => {
    const { notes, panel, add } = opened();
    notes.edit(() => {
      for (let index = 0; index < 501; index++) add(`${index}`, { page: 2 });
    });
    panel.write('comment', '499');
    add('first', { page: 1 });
    add('second', { page: 1 });
    const rows = panel.pages().flatMap((page) => page.rows.map(({ note }) => note.id));
    expect(rows).toContain('499');
  });
});

describe('NotesPanel, the notes', () => {
  it('are those that are shown, for each page', () => {
    const { notes, add, pages } = opened();
    notes.addLayer({ id: 'a' });
    notes.addLayer({ id: 'b' });
    add('1', { layer: 'a', page: 3 });
    add('2', { layer: 'b', page: 1 });
    add('3', { layer: 'a', page: 1 });
    expect(pages()).toEqual([
      [1, '3', '2'],
      [3, '1'],
    ]);
    notes.changeLayer('b', { visible: false });
    expect(pages()).toEqual([
      [1, '3'],
      [3, '1'],
    ]);
  });

  it('say which one is selected, and which ones may change', () => {
    const { notes, panel, write } = opened();
    notes.addLayer({ id: 'a' });
    notes.addLayer({ id: 'b', access: 'locked' });
    write('1', 'a');
    write('2', 'b');
    notes.select('2');
    expect(panel.pages()[0].rows.map(({ isOpen, isSelected }) => [isOpen, isSelected])).toEqual([
      [true, false],
      [false, true],
    ]);
  });

  it('are open when the reader may change them', () => {
    const { notes, panel, write } = opened();
    notes.addLayer({ id: 'a' });
    write('1', 'a');
    expect([panel.isOpen('1'), panel.isOpen('2'), panel.isOpen(null)]).toEqual([
      true,
      false,
      false,
    ]);
    notes.changeLayer('a', { access: 'locked' });
    expect(panel.isOpen('1')).toBe(false);
  });

  it('take a comment, and lose it when it is empty', () => {
    const { notes, panel, write } = opened();
    write('1');
    panel.comment('1', 'why\nnot');
    expect(notes.notes()[0].comment).toBe('why\nnot');
    panel.comment('1', ' \n');
    expect(notes.notes()[0].comment).toBeUndefined();
    const [before] = notes.notes();
    panel.comment('1', '');
    panel.comment('nobody', 'why');
    expect(notes.notes()[0]).toBe(before);
  });

  it('take a comment that was begun before the app hid the layer', () => {
    const { notes, panel, write } = opened();
    notes.addLayer({ id: 'a' });
    write('1', 'a');
    notes.changeLayer('a', { visible: false });
    panel.comment('1', 'why');
    expect(notes.notes()[0].comment).toBe('why');
  });

  it('go to another layer that is open and shown', () => {
    const { notes, panel, said, write } = opened();
    notes.addLayer({ id: 'a' });
    notes.addLayer({ id: 'b' });
    notes.addLayer({ id: 'c', access: 'locked' });
    notes.addLayer({ id: 'd', visible: false });
    write('1', 'a');
    expect(panel.targetsOf(panel.noteOf('1')).map(({ id }) => id)).toEqual(['b']);
    expect(panel.targetsOf(null)).toEqual([]);
    panel.moveNote('1', 'c');
    expect(said()).toBeUndefined();
    panel.moveNote('1', 'b');
    expect([notes.notes()[0].layer, said()]).toEqual(['b', 'moved']);
  });

  it('are deleted, and the keys bring them back', () => {
    const { ids, panel, write, press } = withKeys();
    write('1');
    panel.removeNote('1');
    expect(ids()).toEqual([]);
    expect(panel.spoken(TEXTS)).toBe('Note deleted');
    expect(press({ code: 'KeyZ', key: 'z', ctrlKey: true })).toBe(true);
    expect(ids()).toEqual(['1']);
    expect(panel.spoken(TEXTS)).toBe('Undone\u00a0');
    expect(press({ code: 'KeyY', key: 'y', ctrlKey: true })).toBe(true);
    expect(ids()).toEqual([]);
    expect(panel.spoken(TEXTS)).toBe('Redone');
  });

  it('leave to the app the keys that do nothing here', () => {
    const { panel, press } = withKeys();
    expect(press({ code: 'KeyZ', key: 'z', ctrlKey: true })).toBe(false);
    expect(press({ code: 'KeyA', key: 'a' })).toBe(false);
    expect(panel.spoken(TEXTS)).toBe('');
  });
});

function withKeys() {
  const all = opened();
  return {
    ...all,
    ids: () => all.notes.notes().map(({ id }) => id),
    /** Whether the key was for the notes. */
    press: (init: KeyboardEventInit) => {
      const event = new KeyboardEvent('keydown', { cancelable: true, ...init });
      all.panel.press(event);
      return event.defaultPrevented;
    },
  };
}

describe('NotesPanel, with a great many notes', () => {
  function many(count: number) {
    const all = opened();
    all.notes.edit(() => {
      for (let index = 0; index < count; index++) all.write(`n${index}`);
    });
    return { ...all, shown: () => all.panel.pages().flatMap(({ rows }) => rows).length };
  }

  it('shows some of them, and more when the reader asks', () => {
    const { panel, shown } = many(1200);
    expect([shown(), panel.hasMore()]).toEqual([500, true]);
    panel.showMore();
    expect([shown(), panel.hasMore()]).toEqual([1000, true]);
    panel.showMore();
    expect([shown(), panel.hasMore()]).toEqual([1200, false]);
  });

  it('always shows the selected one, and keeps what it has shown', () => {
    const { notes, shown } = many(1200);
    expect(shown()).toBe(500);
    notes.select('n700');
    expect(shown()).toBe(1000);
    notes.select(null);
    expect(shown()).toBe(1000);
  });

  it('begins again with the notes of another document', () => {
    const { notes, panel, shown, write } = many(600);
    panel.showMore();
    expect(shown()).toBe(600);
    notes.edit(() => notes.layers().forEach(({ id }) => notes.removeLayer(id)));
    expect(shown()).toBe(0);
    for (let index = 0; index < 501; index++) write(`m${index}`);
    expect(shown()).toBe(500);
  });
});
