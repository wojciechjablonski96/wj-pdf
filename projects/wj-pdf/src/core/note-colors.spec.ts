import { colorsFor, DARK_COLORS, LIGHT_COLORS } from './note-colors';
import { NOTE_STYLE } from './note-style';

describe('the colours of a note', () => {
  it('have what a new note begins with, first or not', () => {
    expect(LIGHT_COLORS[0].color).toBe(NOTE_STYLE.highlight.color);
    const dark = DARK_COLORS.map(({ color }) => color);
    expect(dark).toContain(NOTE_STYLE.text.color);
    expect(dark).toContain(NOTE_STYLE.drawing.color);
  });

  it('are the light ones for a highlight, and the dark ones for the others', () => {
    expect(colorsFor(true, '#ffdd57')).toBe(LIGHT_COLORS);
    expect(colorsFor(false, '#000000')).toBe(DARK_COLORS);
  });

  it('begin with that of the note, when it is another', () => {
    expect(colorsFor(true, '#123456')).toEqual([
      { name: 'otherColor', color: '#123456' },
      ...LIGHT_COLORS,
    ]);
  });
});
