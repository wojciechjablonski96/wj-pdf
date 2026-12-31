import type { WjPdfFileProperties } from './file-properties';
import type { WjPdfFileSignature } from './file-signatures';
import { PropertyRows } from './property-rows';
import { signal } from './signals';
import { resolveTexts } from './texts';
import { WJ_PDF_IT } from './texts-it';

const NOTHING: WjPdfFileProperties = {
  title: null,
  author: null,
  subject: null,
  keywords: null,
  program: null,
  producer: null,
  created: null,
  modified: null,
  version: null,
  size: null,
  hasForm: false,
  hasSignatures: false,
  isTagged: false,
};
const SIGNATURE: WjPdfFileSignature = {
  id: '5R',
  name: null,
  date: null,
  reason: null,
  location: null,
  changedAfter: false,
};

/** An A4 page, in CSS pixels. */
const A4 = { width: (595 * 96) / 72, height: (842 * 96) / 72 };

function setUp(locale = 'en', texts = resolveTexts()) {
  const viewer = {
    properties: signal<WjPdfFileProperties | null>(NOTHING),
    fileSignatures: signal<readonly WjPdfFileSignature[] | null>([]),
    page: signal(1),
    pageCount: signal(1200),
    pageSize: (page: number) =>
      page === 1 ? A4 : page === 2 ? { width: A4.height, height: A4.width } : null,
  };
  const list = new PropertyRows(signal(viewer), signal(texts), locale);
  const asked = () => Object.fromEntries(list.rows().map(({ name, value }) => [name, value]));
  return { viewer, list, asked };
}

describe('PropertyRows', () => {
  it('has a row only for what the file says', () => {
    expect(setUp().asked()).toEqual({
      Pages: '1,200',
      'Size of this page': '210 × 297 mm (A4)',
      Form: 'No',
      'Tags for screen readers': 'No',
    });
  });

  it('writes all that the file says, for the reader', () => {
    const { viewer, asked } = setUp();
    viewer.properties.set({
      title: 'A title',
      author: 'An author',
      subject: 'A subject',
      keywords: 'some, words',
      program: 'A program',
      producer: 'Another',
      created: new Date(2024, 0, 31, 12, 30),
      modified: new Date(2024, 1, 1, 9, 5),
      version: '1.7',
      size: 2_345_678,
      hasForm: true,
      hasSignatures: false,
      isTagged: true,
    });
    const rows = asked();
    expect(rows).toMatchObject({
      Title: 'A title',
      Author: 'An author',
      Subject: 'A subject',
      Keywords: 'some, words',
      'Written with': 'A program',
      'PDF made with': 'Another',
      'PDF version': '1.7',
      'Size of the file': '2.3 MB',
      Form: 'Yes',
      'Tags for screen readers': 'Yes',
    });
    expect(rows['Created']).toContain('Jan 31, 2024');
    expect(rows['Changed']).toContain('Feb 1, 2024');
  });

  it.each([
    [1, '1 byte'],
    [999, '999 byte'],
    [1_500, '1.5 kB'],
    [3e9, '3 GB'],
  ])('writes %i bytes', (size, text) => {
    const { viewer, asked } = setUp();
    viewer.properties.set({ ...NOTHING, size });
    expect(asked()['Size of the file']).toBe(text);
  });

  it('follows the page in use, and says nothing of a page that is not there', () => {
    const { viewer, asked } = setUp('it', resolveTexts(WJ_PDF_IT));
    viewer.page.set(2);
    expect(asked()['Formato di questa pagina']).toBe('297 × 210 mm (A4)');
    viewer.page.set(3);
    expect(asked()['Formato di questa pagina']).toBeUndefined();
  });

  it('is empty without a document', () => {
    const { viewer, list } = setUp();
    viewer.properties.set(null);
    viewer.fileSignatures.set(null);
    viewer.pageCount.set(0);
    expect([list.rows(), list.signatures(), list.isSignatureNotRead()]).toEqual([[], [], false]);
  });
});

describe('PropertyRows, the signatures', () => {
  it('have what the file writes, and only the changes that are sure', () => {
    const { viewer, list } = setUp();
    viewer.fileSignatures.set([
      SIGNATURE,
      {
        id: '6R',
        name: 'Jane',
        date: new Date(2024, 0, 31),
        reason: 'I agree',
        location: 'Milan',
        changedAfter: false,
      },
      { ...SIGNATURE, changedAfter: true },
    ]);
    const [first, second, third] = list
      .signatures()
      .map(({ rows }) => rows.map(({ name, value }) => `${name}: ${value}`));
    expect(first).toEqual(['Name in the file: –']);
    expect(second).toEqual([
      'Name in the file: Jane',
      expect.stringContaining('Date: Jan 31, 2024'),
      'Reason: I agree',
      'Place: Milan',
    ]);
    expect(third).toContain('Something was added after it: Yes');
  });

  it('are said to be missing only once they are read', () => {
    const { viewer, list } = setUp();
    expect(list.isSignatureNotRead()).toBe(false);
    viewer.properties.set({ ...NOTHING, hasSignatures: true });
    viewer.fileSignatures.set(null);
    expect(list.isSignatureNotRead()).toBe(false);
    viewer.fileSignatures.set([]);
    expect(list.isSignatureNotRead()).toBe(true);
    viewer.fileSignatures.set([SIGNATURE]);
    expect(list.isSignatureNotRead()).toBe(false);
  });
});
