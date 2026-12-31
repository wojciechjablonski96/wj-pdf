import { safeFileName, safeName } from './safe-name';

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
    ['has one space for the blanks of Braille', 'a\u2800\u2800 \u2800b', 'a b'],
    ['is not longer than the limit', 'x'.repeat(50), 'x'.repeat(10)],
    ['is empty when nothing is seen', '\u200B \u200D', ''],
    ['is empty when it is not a text', 12, ''],
  ])('%s', (_, name, expected) => {
    expect(safeName(name, 10)).toBe(expected);
  });
});

describe('safeFileName', () => {
  it.each<[string, unknown, string]>([
    ['is the one of the file', 'report 1.pdf', 'report 1.pdf'],
    ['has no folders', '../../a/evil.exe', 'evil.exe'],
    ['has no folders of Windows', String.raw`C:\a\evil.exe`, 'evil.exe'],
    ['has no folders behind what is not seen', 'a/\u0000..\u200B/b.txt', 'b.txt'],
    ['does not hide its end', 'invoice.pdf          .exe', 'invoice.pdf .exe'],
    [
      'does not hide its end behind Braille',
      `invoice.pdf${'\u2800'.repeat(99)}.exe`,
      'invoice.pdf .exe',
    ],
    ['has no order of its own', 'invoice\u202Efdp.exe', 'invoicefdp.exe'],
    ['is empty when it is a folder', 'a/', ''],
    ['is empty when it is the folder itself', '..', ''],
    ['is empty when nothing is seen', '\u200B', ''],
    ['is empty when it is not a text', null, ''],
  ])('%s', (_, name, expected) => {
    expect(safeFileName(name)).toBe(expected);
  });

  it('is cut in the middle when it is too long', () => {
    const name = safeFileName(`${'a'.repeat(500)}.exe`);
    expect(name).toHaveLength(255);
    expect(name).toMatch(/^a+…a+\.exe$/);
  });

  it('is not cut in the middle of a letter', () => {
    // Each one is two units long, and both cuts fall inside one.
    const name = safeFileName(`${'\u{1F600}'.repeat(150)}.txt`);
    expect(name).toMatch(/^\u{1F600}+…\u{1F600}+\.txt$/u);
  });

  it('is not cut when it is as long as it can be', () => {
    const name = 'a'.repeat(255);
    expect(safeFileName(name)).toBe(name);
  });
});
