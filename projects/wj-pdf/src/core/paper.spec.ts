import { paperOf } from './paper';

/** The sides are in points, as in a file. */
const paper = (width: number, height: number) =>
  paperOf({ width: (width * 96) / 72, height: (height * 96) / 72 });

describe('paperOf', () => {
  it.each([
    ['A3', 842, 1191, 297, 420],
    ['A4', 595, 842, 210, 297],
    ['A5', 420, 595, 148, 210],
    ['Letter', 612, 792, 216, 279],
    ['Legal', 612, 1008, 216, 356],
  ])('knows %s', (name, width, height, wide, high) => {
    expect(paper(width, height)).toEqual({ name, width: wide, height: high });
  });

  it('knows a paper that lies', () => {
    expect(paper(842, 595)).toEqual({ name: 'A4', width: 297, height: 210 });
  });

  it('gives no name to the others', () => {
    expect(paper(595, 838)).toEqual({ name: null, width: 210, height: 296 });
    expect(paper(200, 100)).toEqual({ name: null, width: 71, height: 35 });
  });
});
