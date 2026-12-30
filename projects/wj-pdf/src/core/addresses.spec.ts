import { hostOf, shortText } from './addresses';

describe('shortText', () => {
  it.each<[string, unknown, string]>([
    ['is on one line', ' Part\n\t one ', 'Part one'],
    ['is not longer than the limit', 'x'.repeat(50), 'x'.repeat(10)],
    ['does not end with half a character', 'x'.repeat(9) + '\u{1F600}', 'x'.repeat(9)],
    ['has no order of its own', 'a\u202Ecod\u202C.exe', 'acod.exe'],
    ['has no control characters', 'a\u0000b\u009Fc', 'abc'],
    ['keeps what joins the letters', '\u0645\u200C\u0647', '\u0645\u200C\u0647'],
    ['is empty when nothing is seen', '\u200B\u3164\u2800 \u00AD', ''],
    ['is empty when it is not a text', 12, ''],
  ])('%s', (_, text, expected) => {
    expect(shortText(text, 10)).toBe(expected);
  });
});

describe('hostOf', () => {
  it.each([
    ['https://a.example:8080/b?c=d', 'a.example:8080'],
    ['mailto:someone@a.example?subject=x', 'someone@a.example'],
    ['tel:+390000', '+390000'],
  ])('says where %s goes', (address, expected) => {
    expect(hostOf(address)).toBe(expected);
  });
});
