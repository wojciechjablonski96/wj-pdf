import { foldText } from './folded-text';
import { MAX_QUERY, searchPattern, type SearchSettings } from './search-pattern';

/** What a query finds in a page. */
function found(page: string, query: string, settings: Partial<SearchSettings> = {}): string[] {
  const pattern = searchPattern({
    query,
    matchCase: false,
    matchAccents: false,
    wholeWord: false,
    ...settings,
  });
  const { text, startOf, endOf } = foldText(page);
  return [...text.matchAll(pattern!)].map(({ 0: hit, index }) =>
    page.slice(startOf(index), endOf(index + hit.length)),
  );
}

describe('searchPattern', () => {
  it.each([
    ['The the THE', 'the', ['The', 'the', 'THE']],
    ['Łódź łódź', 'ŁÓDŹ', ['Łódź', 'łódź']],
    ['one\ntwo', 'one two', ['one\ntwo']],
    ['a.b axb', 'a.b', ['a.b']],
    ['(a|b) [c] {d} ^$ \\ * + ? /', '(a|b) [c] {d} ^$ \\ * + ? /', ['(a|b) [c] {d} ^$ \\ * + ? /']],
    ['it’s', "it's", ['it’s']],
    ["it's", 'it’s', ["it's"]],
    ['nothing here', 'other', []],
  ])('finds in %j what %j says', (page, query, hits) => {
    expect(found(page, query)).toEqual(hits);
  });

  it.each([
    ['automatic', ['auto-\nmatic', 'automatic']],
    ['auto-matic', ['auto-\nmatic', 'auto-matic']],
    ['auto-\nmatic', ['auto-\nmatic', 'automatic', 'auto-matic']],
    ['auto', ['auto', 'auto', 'auto']],
  ])('finds %j across lines', (query, hits) => {
    expect(found('auto-\nmatic automatic auto-matic', query)).toEqual(hits);
  });

  it('finds a hyphen before a number across lines', () => {
    expect(found('COVID-\n19 COVID-19', 'covid-19')).toEqual(['COVID-\n19', 'COVID-19']);
  });

  it.each([
    ['cafe café cafe\u0301', 'cafe', ['cafe', 'café', 'cafe\u0301']],
    ['cafe café', 'café', ['cafe', 'café']],
    ['Jabłoński', 'jablonski', ['Jabłoński']],
    ['Jablonski', 'JABŁOŃSKI', ['Jablonski']],
    ['Øresund đ ħ ŧ ı', 'oresund d h t i', ['Øresund đ ħ ŧ ı']],
    ['ệ', 'e', ['ệ']],
    ['か が', 'か', ['か']],
    ['か が', 'が', ['が']],
    ['가 각', '가', ['가']],
    ['कि क', 'क', ['कि', 'क'].map((letter) => letter[0])],
  ])('without accents finds in %j what %j says', (page, query, hits) => {
    expect(found(page, query)).toEqual(hits);
  });

  it.each([
    ['cafe café cafe\u0301', 'cafe', ['cafe']],
    ['cafe café cafe\u0301', 'café', ['café', 'cafe\u0301']],
    ['cafés cafes', 'cafe', ['cafe']],
    ['Jabłoński Jablonski', 'jablonski', ['Jablonski']],
    ['e ệ ẹ', 'ẹ', ['ẹ']],
  ])('with accents finds in %j what %j says', (page, query, hits) => {
    expect(found(page, query, { matchAccents: true })).toEqual(hits);
  });

  it('finds an accent alone, also without accents', () => {
    expect(found('a ´ b', '´')).toEqual(['´']);
    expect(found('e\u0301', '\u0301')).toHaveLength(1);
  });

  it('tells small letters from capital ones when asked', () => {
    expect(found('The the Łl', 'the', { matchCase: true })).toEqual(['the']);
    expect(found('The the Łl', 'L', { matchCase: true })).toEqual(['Ł']);
  });

  it.each([
    ['the then other the', 'the', ['the', 'the']],
    ['café cafés', 'cafe', ['café']],
    ['x_the the1 (the)', 'the', ['the']],
    ['auto-\nmatic', 'matic', []],
    ['auto-\nmatic', 'auto', []],
    ['auto-\nmatic', 'automatic', ['auto-\nmatic']],
    ['one two three', 'two three', ['two three']],
  ])('finds only whole words in %j for %j', (page, query, hits) => {
    expect(found(page, query, { wholeWord: true })).toEqual(hits);
  });

  // The last one is a letter that stands for eighteen.
  it.each(['', '  \n ', 'x'.repeat(MAX_QUERY + 1), '\ufdfa'.repeat(MAX_QUERY)])(
    'looks for nothing with query %#',
    (query) => {
      expect(
        searchPattern({ query, matchCase: false, matchAccents: false, wholeWord: false }),
      ).toBeNull();
    },
  );

  it('takes a query whose letters all have an accent', () => {
    expect(
      found('é'.repeat(MAX_QUERY), 'é'.repeat(MAX_QUERY), { matchAccents: true }),
    ).toHaveLength(1);
  });

  it('takes the longest query, and answers soon also on the worst page', () => {
    const query = 'é'.repeat(MAX_QUERY - 1) + 'b';
    const page = 'é'.repeat(50_000);
    const start = performance.now();
    expect(found(page, query)).toEqual([]);
    expect(found(page, query, { matchAccents: true })).toEqual([]);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
