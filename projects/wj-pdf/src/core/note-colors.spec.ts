import { colorsFor } from './note-colors';
import { NOTE_STYLE } from './note-style';
import type { WjPdfNoteColors } from './note-types';
import { resolveViewerTexts } from './texts';

const TEXTS = resolveViewerTexts();

const colors = (kind: 'highlight' | 'text' | 'drawing', color: string, given: unknown = {}) =>
  colorsFor(kind, color, given as WjPdfNoteColors, TEXTS);
const namesOf = (...given: Parameters<typeof colors>) => colors(...given).map(({ name }) => name);

const OURS = { name: 'Our violet', color: '#7a3cff' };

describe('the colours of a note', () => {
  it('have what a new note begins with', () => {
    // The first is the one given here, which is not among them.
    expect(colors('highlight', '#123456')[1]!.color).toBe(NOTE_STYLE.highlight.color);
    const dark = colors('text', '#123456').map(({ color }) => color);
    expect(dark).toContain(NOTE_STYLE.text.color);
    expect(dark).toContain(NOTE_STYLE.drawing.color);
  });

  it('are the light ones for a highlight, and the dark ones for the others', () => {
    expect(namesOf('highlight', '#ffdd57')).toEqual(['Yellow', 'Green', 'Blue', 'Pink', 'Coral']);
    expect(namesOf('text', '#000000')).toEqual(['Black', 'Red', 'Pink', 'Green', 'Blue']);
    expect(namesOf('drawing', '#000000')).toEqual(namesOf('text', '#000000'));
  });

  it('begin with that of the note, when it is another', () => {
    expect(colors('highlight', '#123456')[0]).toEqual({ name: 'Another colour', color: '#123456' });
    expect(colors('highlight', '#123456')).toHaveLength(6);
  });

  it('are those of the app, for the kinds that it gives', () => {
    const given = { highlight: [OURS] };
    expect(colors('highlight', '#7a3cff', given)).toEqual([OURS]);
    expect(namesOf('highlight', '#ffdd57', given)).toEqual(['Another colour', 'Our violet']);
    expect(namesOf('text', '#000000', given)).toHaveLength(5);
  });

  it('are in small letters, as in a note, and each one once', () => {
    const given = { text: [{ name: 'Our violet', color: '#7A3CFF' }, OURS] };
    expect(colors('text', '#7a3cff', given)).toEqual([OURS]);
  });

  it('can be none: only that of the note stays', () => {
    expect(namesOf('text', '#000000', { text: [] })).toEqual(['Another colour']);
  });

  it('leave out what is wrong, and are ours when nothing said is a list', () => {
    const wrong = [
      null,
      'red',
      { name: ' ', color: '#000000' },
      { name: 'Red', color: 'red' },
      OURS,
    ];
    expect(colors('text', '#7a3cff', { text: wrong })).toEqual([OURS]);
    for (const given of [null, undefined, 'red', { text: 'red' }, { text: null }]) {
      expect(namesOf('text', '#000000', given)).toHaveLength(5);
    }
  });
});
