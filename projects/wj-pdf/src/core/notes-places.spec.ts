import { openNotes } from '../../testing/open-notes';

describe('goTo', () => {
  it('asks for a note that the reader can see', () => {
    const { notes, shown, write } = openNotes();
    notes.addLayer({ id: 'layer' });
    write('a', 'layer');
    expect(notes.goTo('a')).toBe(true);
    notes.changeLayer('layer', { access: 'fixed' });
    expect(notes.goTo('a')).toBe(true);
    expect(shown).toEqual(['a', 'a']);
  });

  it('refuses the others', () => {
    const { notes, shown, write, opened } = openNotes();
    notes.addLayer({ id: 'layer' });
    write('a', 'layer');
    expect(notes.goTo('b')).toBe(false);
    notes.changeLayer('layer', { visible: false });
    expect(notes.goTo('a')).toBe(false);
    opened.set(null);
    expect(notes.goTo('a')).toBe(false);
    expect(shown).toEqual([]);
  });

  it('changes nothing that must be saved', () => {
    const { notes, write } = openNotes();
    write('a');
    notes.markSaved(notes.export()!);
    notes.goTo('a');
    expect(notes.unsaved()).toBe(false);
  });
});

describe('placeAt', () => {
  it('gives what the viewer finds, which goes in a new note', () => {
    const { notes } = openNotes();
    const place = notes.placeAt(10, 20)!;
    expect(place).toEqual({ page: 1, x: 10, y: 20, rotation: 0 });
    const id = notes.add({ kind: 'text', text: 'Here', ...place });
    expect(notes.notes()).toEqual([expect.objectContaining({ id, ...place })]);
  });

  it('is null without a document', () => {
    const { notes, opened } = openNotes();
    opened.set(null);
    expect(notes.placeAt(10, 20)).toBeNull();
  });
});
