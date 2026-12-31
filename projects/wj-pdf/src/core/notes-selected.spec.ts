import { documentOf, openNotes } from '../../testing/open-notes';

describe('the selected note', () => {
  it('is one that is shown, or none', () => {
    const { notes, write, shown } = openNotes();
    write('a');
    expect(notes.selected()).toBeNull();
    expect(notes.select('a')).toBe(true);
    expect(notes.selected()).toBe('a');
    expect(shown).toEqual([]);
    expect(notes.select('nobody')).toBe(false);
    expect(notes.selected()).toBe('a');
    expect(notes.select(null)).toBe(true);
    expect(notes.selected()).toBeNull();
  });

  it('is the one where the app brings the reader', () => {
    const { notes, write, shown } = openNotes();
    write('a');
    expect(notes.goTo('a')).toBe(true);
    expect(notes.selected()).toBe('a');
    expect(shown).toEqual(['a']);
  });

  it('may be in a layer that is not open, but not in one that is hidden', () => {
    const { notes, write } = openNotes();
    notes.addLayer({ id: 'one' });
    write('a', 'one');
    notes.changeLayer('one', { access: 'fixed' });
    expect(notes.select('a')).toBe(true);
    expect(notes.picked()).toMatchObject({ note: { id: 'a' }, isOpen: false });
    notes.changeLayer('one', { access: 'open' });
    expect(notes.picked()?.isOpen).toBe(true);
    notes.changeLayer('one', { visible: false });
    expect(notes.selected()).toBeNull();
    expect([notes.select('a'), notes.goTo('a')]).toEqual([false, false]);
    notes.changeLayer('one', { visible: true });
    expect(notes.selected()).toBeNull();
  });

  it('is none after it was deleted, also when it is back', () => {
    const { notes, write } = openNotes();
    write('a');
    notes.select('a');
    notes.change('a', { x: 40 });
    expect(notes.selected()).toBe('a');
    notes.remove('a');
    expect(notes.selected()).toBeNull();
    notes.undo();
    expect(notes.notes()).toHaveLength(1);
    expect(notes.selected()).toBeNull();
  });

  it('stays when the same note is applied again, and goes with its document', () => {
    const { notes, write, opened } = openNotes();
    write('a');
    notes.select('a');
    const data = notes.export();
    notes.apply(data);
    expect(notes.selected()).toBe('a');
    opened.set(documentOf('two'));
    expect(notes.selected()).toBeNull();
    expect(notes.select(null)).toBe(true);
    opened.set(null);
    expect([notes.select(null), notes.selected()]).toEqual([false, null]);
  });
});

describe('changeMore', () => {
  const xOf = ({ notes }: ReturnType<typeof openNotes>) =>
    notes.notes().map((note) => 'x' in note && note.x);

  it('is one step with the change before', () => {
    const all = openNotes();
    const { notes, write } = all;
    write('a');
    notes.change('a', { x: 20 });
    notes.changeMore('a', { x: 21 });
    notes.changeMore('a', { x: 22 });
    notes.undo();
    expect(xOf(all)).toEqual([10]);
    notes.redo();
    expect(xOf(all)).toEqual([22]);
  });

  it('is a step of its own after anything else', () => {
    const all = openNotes();
    const { notes, write } = all;
    write('a');
    // After the note was made: that step stays.
    notes.changeMore('a', { x: 20 });
    write('b');
    notes.changeMore('a', { x: 21 });
    notes.undo();
    expect(xOf(all)).toEqual([20, 10]);
    notes.undo();
    notes.undo();
    expect(xOf(all)).toEqual([10]);
  });

  it('forgets what was undone', () => {
    const { notes, write } = openNotes();
    write('a');
    notes.change('a', { x: 20 });
    notes.change('a', { x: 30 });
    notes.undo();
    notes.changeMore('a', { x: 21 });
    expect(notes.canRedo()).toBe(false);
  });
});

it('says the same thing twice', () => {
  const { notes } = openNotes();
  expect(notes.said()).toBeNull();
  notes.say('undone');
  expect(notes.said()).toEqual({ what: 'undone', count: 1 });
  notes.say('undone');
  expect(notes.said()).toEqual({ what: 'undone', count: 2 });
});
