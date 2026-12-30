import { resolveTexts, type WjPdfTexts } from './texts';
import { WJ_PDF_IT } from './texts-it';

describe('resolveTexts', () => {
  it('is in English when the app says nothing', () => {
    const texts = resolveTexts();
    expect(texts.nextPage).toBe('Next page');
    expect(texts.pageCount('1,200')).toBe('of 1,200');
  });

  it('replaces only what the app gives', () => {
    const texts = resolveTexts({ nextPage: 'Avanti', page: undefined });
    expect(texts.nextPage).toBe('Avanti');
    expect(texts.page).toBe('Page');
    expect(texts.previousPage).toBe('Previous page');
  });

  it('is in English for what an app without strict types gives by mistake', () => {
    expect(resolveTexts(null).nextPage).toBe('Next page');
    // As in a file of translations, which has no functions.
    const texts = { pageCount: 'of {n}', page: null } as unknown as Partial<WjPdfTexts>;
    expect(resolveTexts(texts).pageCount('3')).toBe('of 3');
    expect(resolveTexts(texts).page).toBe('Page');
  });

  it('has all the texts in Italian', () => {
    const english = resolveTexts();
    const same = (Object.keys(english) as (keyof WjPdfTexts)[]).filter(
      (key) => String(WJ_PDF_IT[key]) === String(english[key]),
    );
    // The word is the same in both.
    expect(same).toEqual(['zoom']);
    expect(Object.keys(WJ_PDF_IT).sort()).toEqual(Object.keys(english).sort());
    expect(WJ_PDF_IT.pageCount('120')).toBe('di 120');
  });
});
