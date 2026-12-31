import { safeName } from './safe-name';

describe('safeName', () => {
  it.each<[string, unknown, string]>([
    ['is on one line', ' Part\n\t one ', 'Part one'],
    ['has nothing that is not seen', 'i\u200Bv\u2060\uFEFF', 'iv'],
    ['has no order of its own', 'a\u202Ecod\u202C.exe\u200F', 'acod.exe'],
    ['has one space where a letter was not seen', 'a \u200B b', 'a b'],
    ['keeps what joins the letters', '\u0645\u200C\u0647', '\u0645\u200C\u0647'],
    ['keeps the shape of a letter', '\u2764\uFE0F', '\u2764\uFE0F'],
    ['keeps the shape of a Chinese letter', '\u8FBA\u{E0100}', '\u8FBA\u{E0100}'],
    ['keeps the shape of a Mongolian letter', '\u1820\u180B', '\u1820\u180B'],
    ['is not longer than the limit', 'x'.repeat(50), 'x'.repeat(10)],
    ['is empty when nothing is seen', '\u200B \u200D', ''],
    ['is empty when it is not a text', 12, ''],
  ])('%s', (_, name, expected) => {
    expect(safeName(name, 10)).toBe(expected);
  });
});
