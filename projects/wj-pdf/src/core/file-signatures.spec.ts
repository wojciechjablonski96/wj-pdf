import { PDFDateString } from 'pdfjs-dist';

import { toFileSignatures } from './file-signatures';

const read = (signatures: readonly object[] | null) =>
  toFileSignatures(signatures, (text) => PDFDateString.toDateObject(text));

describe('toFileSignatures', () => {
  it('has what the file says, in its order', () => {
    const second = {
      id: '9R',
      signerName: ' Ada\nLovelace ',
      signingTime: 'D:20240131100000Z',
      reason: 'I agree',
      location: 'London',
      coversWholeDocument: true,
      modificationsAfterSignature: 0,
    };
    const first = { id: '5R', coversWholeDocument: false, modificationsAfterSignature: 1 };

    expect(read([second, first])).toEqual([
      {
        id: '9R',
        name: 'Ada Lovelace',
        date: new Date('2024-01-31T10:00:00Z'),
        reason: 'I agree',
        location: 'London',
        changedAfter: false,
      },
      {
        id: '5R',
        name: null,
        date: null,
        reason: null,
        location: null,
        changedAfter: true,
      },
    ]);
  });

  it('tells what was added without an update of the file', () => {
    const [signature] = read([
      { id: '5R', coversWholeDocument: false, modificationsAfterSignature: 0 },
    ]);

    expect(signature.changedAfter).toBe(true);
  });

  it('does not guess what is unknown', () => {
    const [signature] = read([{ id: '5R', signerName: 5, signingTime: 'yesterday' }]);

    expect(signature).toMatchObject({ name: null, date: null, changedAfter: false });
  });

  it('is empty without signatures', () => {
    expect(read(null)).toEqual([]);
  });
});
