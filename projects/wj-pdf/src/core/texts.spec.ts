import { resolveTexts, resolveViewerTexts, type WjPdfTexts } from './texts';
import { WJ_PDF_IT } from './texts-it';

describe('resolveTexts', () => {
  it('is in English when the app says nothing', () => {
    const texts = resolveTexts();
    expect(texts.nextPage).toBe('Next page');
    expect(texts.pageCount('1,200')).toBe('of 1,200');
    expect(texts.documentPage('3', '1,200')).toBe('Page 3 of 1,200');
    expect(texts.documentPages('2', '3', '1,200')).toBe('Pages 2 and 3 of 1,200');
    expect(texts.linkToPage('4')).toBe('Page 4');
    expect(texts.copiedPart('3')).toBe('Copied. Pages without their text: 3');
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

  it('gives the viewer only its own', () => {
    const texts = resolveViewerTexts({ document: 'Documento', firstPage: 'Inizio' });
    expect(texts.document).toBe('Documento');
    expect(texts.linkToPage('4')).toBe('Page 4');
    expect(Object.keys(texts)).toEqual([
      'document',
      'documentPage',
      'documentPages',
      'namedPage',
      'linkToPage',
      'pageNotShown',
      'noteLayer',
      'highlightNote',
      'textNote',
      'drawingNote',
      'pictureNote',
      'highlighted',
      'notHighlighted',
      'written',
      'notWritten',
      'notDrawn',
      'noteDeleted',
      'undone',
      'redone',
      'noteTools',
      'smallerNote',
      'largerNote',
      'noteComment',
      'deleteNote',
      'yellow',
      'green',
      'blue',
      'pink',
      'coral',
      'black',
      'red',
      'otherColor',
      'copying',
      'copied',
      'copiedPart',
      'previousPage',
      'nextPage',
      'endPresentation',
    ]);
  });

  it.each([
    ['English', resolveTexts()],
    ['Italian', WJ_PDF_IT],
  ])('says the numbers and the names that it is given, in %s', (_, texts) => {
    for (const [key, text] of Object.entries(texts)) {
      if (typeof text === 'function') {
        const given = ['first', 'second'].slice(0, text.length);
        const said = (text as (...given: string[]) => string)(...given);
        given.forEach((each) => expect(said, key).toContain(each));
      }
    }
  });

  it('has all the texts in Italian', () => {
    const english = resolveTexts();
    const same = (Object.keys(english) as (keyof WjPdfTexts)[]).filter(
      (key) => String(WJ_PDF_IT[key]) === String(english[key]),
    );
    // They are the same in both.
    expect(same).toEqual(['zoom', 'pageSize', 'no']);
    expect(Object.keys(WJ_PDF_IT).sort()).toEqual(Object.keys(english).sort());
    expect(WJ_PDF_IT.pageCount('120')).toBe('di 120');
    expect(WJ_PDF_IT.documentPage('3', '120')).toBe('Pagina 3 di 120');
    expect(WJ_PDF_IT.documentPages('2', '3', '120')).toBe('Pagine 2 e 3 di 120');
    expect(WJ_PDF_IT.namedPage('iii', '3', '120')).toBe('Pagina iii, 3 di 120');
    expect(WJ_PDF_IT.namedPageCount('3', '120')).toBe('(3 di 120)');
    expect(WJ_PDF_IT.pageSize('100', '200', null)).toBe('100 × 200 mm');
    expect(WJ_PDF_IT.pageSize('210', '297', 'A4')).toBe('210 × 297 mm (A4)');
    expect(WJ_PDF_IT.linkToPage('4')).toBe('Pagina 4');
    expect(WJ_PDF_IT.copiedPart('3')).toBe('Copiato. Pagine senza il loro testo: 3');
  });
});
