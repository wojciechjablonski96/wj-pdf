import { documentOf, openNotes } from '../../testing/open-notes';

const FILE = new Blob(['picture']);

describe('addPicture', () => {
  it('adds a note in one step, in the layer of the moment, and selects it', async () => {
    const { notes, layers } = openNotes();
    const id = await notes.addPicture(FILE, { alt: 'A flag' });
    expect(notes.notes()).toMatchObject([
      { id, kind: 'picture', alt: 'A flag', layer: layers()[0] },
    ]);
    expect(notes.selected()).toBe(id);
    notes.undo();
    expect(notes.notes()).toEqual([]);
    expect(await notes.addPicture(FILE)).not.toBeNull();
    expect(notes.notes()[0]).not.toHaveProperty('alt');
  });

  it('shows the layer of the moment, and says who wrote it', async () => {
    const { notes, layers } = openNotes();
    await notes.addPicture(FILE);
    notes.changeLayer(layers()[0], { visible: false });
    notes.author.set('Ada');
    const id = await notes.addPicture(FILE, null as unknown as undefined);
    expect(notes.layers()[0].visible).toBe(true);
    expect(notes.selected()).toBe(id);
    expect(notes.notes().at(-1)).toMatchObject({ id, author: 'Ada' });
  });

  it('is null for what is no picture, and without a document', async () => {
    const { notes, opened } = openNotes();
    expect(await notes.addPicture(new Blob([]))).toBeNull();
    expect(await notes.addPicture(FILE, { alt: 'a'.repeat(10_001) })).toBeNull();
    opened.set(null);
    expect(await notes.addPicture(FILE)).toBeNull();
  });

  it('is null when another document has come meanwhile', async () => {
    const { notes, opened } = openNotes();
    const adding = notes.addPicture(FILE);
    opened.set(documentOf('two'));
    expect(await adding).toBeNull();
    expect(notes.notes()).toEqual([]);
  });
});
