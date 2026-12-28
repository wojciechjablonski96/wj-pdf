import { assetUrls, drawsInWorker, setWorkers } from './config';

const BASE = 'https://example.com/app/page?q=1';

describe('config', () => {
  it('draws in a worker unless told not to', () => {
    const assets = '/pdfjs/';
    expect(drawsInWorker({ assets })).toBe(true);
    expect(drawsInWorker({ assets, renderWorker: 'auto' })).toBe(true);
    expect(drawsInWorker({ assets, renderWorker: true })).toBe(true);
    expect(drawsInWorker({ assets, renderWorker: false })).toBe(false);
  });

  it('gives absolute addresses, with the version of the workers', () => {
    expect(assetUrls('pdfjs', '6.5.438', BASE)).toEqual({
      parsingWorker: 'https://example.com/app/pdfjs/build/pdf.worker.min.mjs?v=6.5.438',
      renderWorker: 'https://example.com/app/pdfjs/build/pdf.renderer.min.mjs?v=6.5.438',
      cMaps: 'https://example.com/app/pdfjs/cmaps/',
      fonts: 'https://example.com/app/pdfjs/standard_fonts/',
      wasm: 'https://example.com/app/pdfjs/wasm/',
      colorProfiles: 'https://example.com/app/pdfjs/iccs/',
    });
  });

  it.each(['/pdfjs', '/pdfjs/', 'https://example.com/pdfjs/'])(
    'accepts the folder %s',
    (assets) => {
      expect(assetUrls(assets, '1', BASE).cMaps).toBe('https://example.com/pdfjs/cmaps/');
    },
  );

  describe('setWorkers', () => {
    const urls = assetUrls('/pdfjs/', '1', BASE);

    it('sets what is empty', () => {
      const settings = { workerSrc: '', rendererSrc: '' };
      const warn = vi.fn();
      setWorkers(settings, urls, { assets: '/pdfjs/', warn });
      setWorkers(settings, urls, { assets: '/pdfjs/', warn });
      expect(settings).toEqual({ workerSrc: urls.parsingWorker, rendererSrc: urls.renderWorker });
      expect(warn).not.toHaveBeenCalled();
    });

    it('keeps what is there, and warns', () => {
      const settings = { workerSrc: '/other.mjs', rendererSrc: '' };
      const warn = vi.fn();
      setWorkers(settings, urls, { assets: '/pdfjs/', warn });
      expect(settings).toEqual({ workerSrc: '/other.mjs', rendererSrc: urls.renderWorker });
      expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('/other.mjs'));
    });

    it('leaves the render worker alone when it is not wanted', () => {
      const settings = { workerSrc: '', rendererSrc: '' };
      setWorkers(settings, urls, { assets: '/pdfjs/', renderWorker: false });
      expect(settings.rendererSrc).toBe('');
    });
  });
});
