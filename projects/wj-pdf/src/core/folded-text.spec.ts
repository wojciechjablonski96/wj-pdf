import { foldQuery, foldText } from './folded-text';

/** The part of the page that a part of the searched text comes from. */
function partOf(page: string, part: string): string {
  const { text, startOf, endOf } = foldText(page);
  const at = text.indexOf(part);
  expect(at, `${JSON.stringify(part)} in ${JSON.stringify(text)}`).toBeGreaterThanOrEqual(0);
  return page.slice(startOf(at), endOf(at + part.length));
}

describe('foldText', () => {
  it.each([
    ['Japanese', '日' + '\n'.repeat(200_000)],
    ['blanks', 'a' + ' '.repeat(200_000)],
    ['hyphens', 'a-'.repeat(100_000)],
    ['accents', 'a' + '\u0301'.repeat(200_000)],
    ['accents out of their order', 'a' + '\u0301\u0316'.repeat(100_000)],
    ['accents and hyphens', ('a' + '\u0301'.repeat(50) + '-').repeat(4_000)],
    ['blanks and hyphens', 'a-' + ' '.repeat(200_000)],
  ])('is quick with a page of %s', (_, page) => {
    const start = performance.now();
    foldText(page);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it.each([
    ['a letter with an accent', 'café', 'cafe\u0301'],
    ['a letter and its accent apart', 'cafe\u0301', 'cafe\u0301'],
    ['a small number', 'x²', 'x2'],
    ['a ligature', 'o\ufb03ce', 'office'],
    ['a fraction', '½', '1/2'],
    ['a Korean syllable', '각', '각'],
    ['a Korean syllable in parts', '\u1100\u1161\u11a8', '각'],
    ['an accent alone', 'a´b', 'a´b'],
    ['a Japanese letter with its mark', 'が', 'か\u3099'],
    ['blanks', 'a  b\u00a0c\td', 'a b c d'],
    ['an end of line', 'one\ntwo', 'one two'],
    ['blanks around an end of line', 'one \n two', 'one two'],
    ['blanks with nothing between', 'a \0 b', 'a b'],
    ['an end of line in Japanese', '日本\n語です', '日本語て\u3099す'],
    ['an end of line between two scripts', '日本\nPDF', '日本 PDF'],
    ['a hyphen at the end of a line', 'auto-\nmatic', 'auto\u0002matic'],
    ['the other hyphen there', 'auto\u2010\nmatic', 'auto\u0002matic'],
    ['a soft hyphen there', 'auto\u00ad\nmatic', 'auto\u0002matic'],
    ['a hyphen after an accent there', 'cafe\u0301-\nbar', 'cafe\u0301\u0002bar'],
    ['a hyphen before a number there', 'COVID-\n19', 'COVID-19'],
    ['a dash after a blank there', 'one -\ntwo', 'one - two'],
    ['a soft hyphen inside a line', 'auto\u00admatic', 'automatic'],
    ['quotes', '“it’s” „so‟ ‘a’', '"it\'s" "so" \'a\''],
    ['dashes', 'a–b—c−d‑e', 'a-b-c-d-e'],
    ['what cannot be seen', 'a\0b\u200bc\ufeffd\u0002e', 'abcde'],
    ['a letter of two units', '𝐀b', 'Ab'],
    ['nothing', '', ''],
  ])('prepares %s', (_, page, text) => {
    expect(foldText(page).text).toBe(text);
  });

  it('stops at the limit, also when one letter becomes many', () => {
    expect(foldText('½½½½', 5)).toMatchObject({ text: '1/21/', isCut: true });
    expect(foldText('½ab', 5)).toMatchObject({ text: '1/2ab', isCut: false });
    expect(foldText('abcdef', 5)).toMatchObject({ text: 'abcde', isCut: true });
  });

  it.each([
    ['cafés here', 'here', 'here'],
    ['a café', 'cafe\u0301', 'café'],
    ['a café', 'cafe', 'café'],
    ['the o\ufb03ce opens', 'ff', '\ufb03'],
    ['the o\ufb03ce opens', 'opens', 'opens'],
    ['x ½ y', '1', '½'],
    ['one \n two three', 'three', 'three'],
    ['one \n two three', 'e t', 'e \n t'],
    ['an auto-\nmatic door', 'auto\u0002matic', 'auto-\nmatic'],
    ['an auto-\nmatic door', 'matic', 'matic'],
    ['a\0\0b\0c', 'bc', 'b\0c'],
    ['日本\n語', '本語', '本\n語'],
    ['²²²³', '3', '³'],
    ['é' + '\u0301'.repeat(35) + 'b', 'b', 'b'],
  ])('knows where in %j is %j', (page, part, found) => {
    expect(partOf(page, part)).toBe(found);
  });
});

describe('foldQuery', () => {
  it.each([
    ['  café  noir ', 'cafe\u0301 noir'],
    ['“so”', '"so"'],
    ['\n', ''],
    ['   ', ''],
  ])('prepares %j like the page, without the blanks around', (query, text) => {
    expect(foldQuery(query)).toBe(text);
  });
});
