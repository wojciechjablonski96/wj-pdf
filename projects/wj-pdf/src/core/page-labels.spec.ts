import { labelOf, pageNamed, toPageLabels } from './page-labels';

describe('toPageLabels', () => {
  it.each<[string, unknown, readonly string[]]>([
    ['are those of the file', ['i', 'ii', '1'], ['i', 'ii', '1']],
    ['keep an empty one among the others', ['i', '', '1'], ['i', '', '1']],
    ['are clean', [' A\n1 ', 'i\u200Bi', '1'], ['A 1', 'ii', '1']],
    ['are not longer than 100 letters', ['x'.repeat(200), '2', '3'], ['x'.repeat(100), '2', '3']],
    ['are one for each page', ['i', 5], ['i', '', '']],
    ['say nothing when they are the numbers', ['1', '2', '3'], []],
    ['say nothing when all are empty', ['', ' ', ''], []],
    ['say nothing when they are the numbers or empty', ['1', '', '3'], []],
    ['are missing', null, []],
  ])('%s', (_, labels, expected) => {
    expect(toPageLabels(labels, 3)).toEqual(expected);
  });
});

describe('labelOf', () => {
  it('is the name of a page', () => {
    expect(labelOf(['i', 'ii'], 2)).toBe('ii');
  });

  it.each([
    ['an empty name', ['i', ''], 2],
    ['a page that is not there', ['i'], 2],
    ['no names', [], 1],
    ['names that are not read yet', null, 1],
  ])('is null with %s', (_, labels, page) => {
    expect(labelOf(labels, page)).toBeNull();
  });
});

describe('pageNamed', () => {
  const labels = ['i', 'II', 'ii', '1', '2', '2', ''];

  it.each<[string, string, number | null]>([
    ['the name as it is, before a similar one', 'ii', 3],
    ['the name in other capitals', 'I', 1],
    ['the first of two equal names', '2', 5],
    ['the name before the number', '1', 4],
    ['the number when no page has that name', '7', 7],
    ['a number over the last page', '900', 900],
    ['a name with spaces around', ' i ', 1],
    ['nothing, for an empty text', ' ', null],
    ['nothing, for a name that is not there', 'x', null],
    ['nothing, for a number that is not whole', '1.5', null],
  ])('is %s', (_, text, expected) => {
    expect(pageNamed(labels, text)).toBe(expected);
  });

  it.each([[null], [[]]])('is the number without names', (none) => {
    expect(pageNamed(none, '4')).toBe(4);
    expect(pageNamed(none, 'iv')).toBeNull();
  });
});
