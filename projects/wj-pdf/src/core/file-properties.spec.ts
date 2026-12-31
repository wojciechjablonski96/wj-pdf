import { PDFDateString } from 'pdfjs-dist';

import { toDate, toProperties, type FileMetadata } from './file-properties';

const readDate = (text: string) => PDFDateString.toDateObject(text);

function file(info: object, xmp: Readonly<Record<string, unknown>> = {}): FileMetadata {
  return {
    info,
    metadata: { get: (name) => xmp[name] },
    contentLength: null,
    hasStructTree: false,
  };
}

const read = (info: object, xmp?: Readonly<Record<string, unknown>>) =>
  toProperties(file(info, xmp), readDate);

const NOTHING = {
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

const XMP = {
  'dc:title': 'X title',
  'dc:creator': ['Ada', ' ', 'Bob'],
  'dc:description': 'X subject',
  'pdf:keywords': 'x, y',
  'xmp:creatortool': 'X program',
  'pdf:producer': 'X producer',
  'xmp:createdate': '2024-01-31T10:00:00+01:00',
  'xmp:modifydate': '2024-02-01',
};

describe('toProperties', () => {
  it('has what the file says', () => {
    const info = {
      Title: ' The\ntitle ',
      Author: 'Ada',
      Subject: 'Subject',
      Keywords: 'a, b',
      Creator: 'Writer',
      Producer: 'Maker',
      CreationDate: "D:20240131100000+01'00'",
      ModDate: 'D:20240201',
      PDFFormatVersion: '1.7',
    };

    expect(read(info, XMP)).toEqual({
      ...NOTHING,
      title: 'The title',
      author: 'Ada',
      subject: 'Subject',
      keywords: 'a, b',
      program: 'Writer',
      producer: 'Maker',
      created: new Date('2024-01-31T09:00:00Z'),
      modified: new Date('2024-02-01T00:00:00Z'),
      version: '1.7',
    });
  });

  it.each<[string, object]>([
    ['is silent', {}],
    ['has only spaces', { Title: ' ', Author: '\n', Creator: '', CreationDate: ' ' }],
    ['has values of another type', { Title: 5, Author: ['Ada'], Producer: {}, ModDate: 2024 }],
    ['has dates that cannot be read', { CreationDate: 'yesterday', ModDate: 'D:x' }],
  ])('reads the XMP when Info %s', (_, info) => {
    expect(read(info, XMP)).toEqual({
      ...NOTHING,
      title: 'X title',
      author: 'Ada, Bob',
      subject: 'X subject',
      keywords: 'x, y',
      program: 'X program',
      producer: 'X producer',
      created: new Date('2024-01-31T09:00:00Z'),
      modified: new Date('2024-02-01T00:00:00Z'),
    });
  });

  it('has nothing when nothing can be read', () => {
    expect(read({}, { 'dc:title': [], 'xmp:createdate': 'soon' })).toEqual(NOTHING);
    expect(toProperties({ ...file({}), metadata: null }, readDate)).toEqual(NOTHING);
    expect(toProperties(null, readDate)).toEqual(NOTHING);
  });

  it.each(['1', 'Version 2', '2024-01-31T10', '31 January 2024'])(
    'does not guess a date from %s',
    (text) => {
      expect(read({}, { 'xmp:createdate': text }).created).toBeNull();
    },
  );

  it.each([
    ['2024', '2024-01-01T00:00:00Z'],
    ['2024-01-31', '2024-01-31T00:00:00Z'],
    ['2024-01-31T10:00Z', '2024-01-31T10:00:00Z'],
    ['2024-01-31T10:00:30.5+01:00', '2024-01-31T09:00:30.500Z'],
  ])('reads the date %s', (text, expected) => {
    expect(read({}, { 'xmp:createdate': text }).created).toEqual(new Date(expected));
  });

  it('has the size that the server says', () => {
    expect(toProperties({ ...file({}), contentLength: 1200 }, readDate).size).toBe(1200);
    expect(toProperties({ ...file({}), contentLength: 0 }, readDate).size).toBeNull();
  });

  it.each([
    ['a form', { IsAcroFormPresent: true }, { hasForm: true }],
    ['a form made with XFA', { IsXFAPresent: true }, { hasForm: true }],
    ['a signature', { IsSignaturesPresent: true }, { hasSignatures: true }],
  ])('tells %s', (_, info, expected) => {
    expect(read(info)).toEqual({ ...NOTHING, ...expected });
  });

  it('tells the tags', () => {
    expect(toProperties({ ...file({}), hasStructTree: true }, readDate).isTagged).toBe(true);
  });

  it('cuts a value that nobody would read', () => {
    expect(read({ Title: 'x'.repeat(50_000) }).title).toHaveLength(10_000);
  });
});

describe('toDate', () => {
  it('is null for a date that is not one', () => {
    expect(toDate('x', () => new Date(Number.NaN))).toBeNull();
  });
});
