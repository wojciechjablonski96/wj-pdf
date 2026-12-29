import { TestBed } from '@angular/core/testing';

import { provideWjPdf, warnWhen, WJ_PDF_CONFIG } from './provide';

describe('provideWjPdf', () => {
  it('gives the configuration', () => {
    const config = { assets: '/pdfjs/', renderWorker: false };
    TestBed.configureTestingModule({ providers: [provideWjPdf(config)] });
    expect(TestBed.inject(WJ_PDF_CONFIG)).toEqual(config);
  });
});

describe('warnWhen', () => {
  afterEach(() => vi.restoreAllMocks());

  it('writes in the console in development', () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    warnWhen(true)?.('No files.');
    expect(warn.mock.calls).toEqual([['No files.']]);
  });

  it('is nothing in production', () => {
    expect(warnWhen(false)).toBeUndefined();
  });
});
