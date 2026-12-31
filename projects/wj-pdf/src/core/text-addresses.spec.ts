import { MAX_TEXT } from './page-text';
import { addressesIn, type TextPiece } from './text-addresses';

const SIZE = 10;

/** A piece of a line at this place, in points. Its letters are half as wide as they are high. */
function piece(str: string, x = 0, y = 0, more: Partial<TextPiece> = {}): TextPiece {
  const width = str.length * (SIZE / 2);
  return { str, hasEOL: false, transform: [SIZE, 0, 0, SIZE, x, y], width, ...more };
}

/** The lines of a page, each one a piece. */
function lines(...texts: string[]): TextPiece[] {
  return texts.map((text, line) => piece(text, 0, -line * 12, { hasEOL: line < texts.length - 1 }));
}

const hrefs = (...texts: string[]) => addressesIn(lines(...texts)).map(({ href }) => href);
const written = (text: string) => addressesIn(lines(text)).map((address) => address.written);

describe('addressesIn, what is found', () => {
  it.each([
    ['See https://a.example/x now', 'https://a.example/x'],
    ['http://a.example', 'http://a.example/'],
    ['HTTPS://A.EXAMPLE/X', 'https://a.example/X'],
    ['www.a.example/x', 'https://www.a.example/x'],
    ['mailto:one@a.example', 'mailto:one@a.example'],
    ['Link:https://a.example', 'https://a.example/'],
    ['(https://a.example)', 'https://a.example/'],
  ])('finds the address of %j', (text, href) => {
    expect(hrefs(text)).toEqual([href]);
  });

  it.each([
    'one@a.example',
    'https://bank.example@evil.example',
    'https://one:two@evil.example/',
    'xhttps://a.example',
    'éwww.a.example',
    '𝒳www.a.example',
    'one@www.a.example',
    '/www.a.example',
    'mail.www.a.example',
    'ftp://a.example',
    'javascript:alert(1)',
    'www.example',
    'www.example.',
    'www..a.example',
    'www.',
    'https://',
    'https://?x',
    'mailto:',
    'mailto:one',
    'mailto:@a.example',
    'mailto:one@',
    // The browser reads it as a slash, and a reader as the name of somebody at the bank.
    'https://evil.example\\@bank.example',
    'mailto:one\\two@a.example',
  ])('finds nothing in %j', (text) => {
    expect(hrefs(text)).toEqual([]);
  });

  it('looks for nothing inside one that is refused', () => {
    expect(hrefs('https://bank.example@evil.example,www.a.example www.b.example')).toEqual([
      'https://www.b.example/',
    ]);
  });

  it('gives the letters as they are written, and the address as the browser opens it', () => {
    const [address] = addressesIn(lines('to https://bаnk.example/ü.'));
    expect(address.written).toBe('https://bаnk.example/ü');
    expect(address.href).toBe('https://xn--bnk-6cd.example/%C3%BC');
  });

  it('takes away a last letter of two units as a whole', () => {
    expect(written('https://a.example/x\u{10100}')).toEqual(['https://a.example/x']);
  });

  it('refuses one that is too long', () => {
    const long = `https://a.example/${'x'.repeat(8192)}`;
    expect(hrefs(`${long} www.b.example`)).toEqual(['https://www.b.example/']);
    expect(hrefs(long.slice(0, 8192))).toHaveLength(1);
  });
});

describe('addressesIn, where an address ends', () => {
  it.each([
    ' ',
    '\u00a0',
    '\t',
    '<',
    '>',
    '"',
    '«',
    '»',
    '“',
    '”',
    '„',
    '‹',
    '›',
    '`',
    '。',
    '、',
    '」',
    '，',
    '（',
  ])('ends at %j', (end) => {
    expect(written(`https://a.example/x${end}y z`)).toEqual(['https://a.example/x']);
  });

  it.each([
    ['https://a.example/x.', 'https://a.example/x'],
    ['https://a.example/x...', 'https://a.example/x'],
    ['https://a.example/x?!', 'https://a.example/x'],
    ['https://a.example/x…', 'https://a.example/x'],
    ['‘https://a.example/x’,', 'https://a.example/x'],
    ["'https://a.example/it's'", "https://a.example/it's"],
    ['(https://a.example/x).', 'https://a.example/x'],
    ['https://a.example/x_(y)', 'https://a.example/x_(y)'],
    ['(https://a.example/x_(y))', 'https://a.example/x_(y)'],
    ['[https://a.example/x]', 'https://a.example/x'],
    ['{https://a.example/x}', 'https://a.example/x'],
    ['https://a.example/x(', 'https://a.example/x'],
    ['https://a.example/x)y', 'https://a.example/x)y'],
    ['https://a.example/ z', 'https://a.example/'],
    ['https://a.example/x- z', 'https://a.example/x-'],
  ])('cleans the end of %j', (text, address) => {
    expect(written(text)).toEqual([address]);
  });
});

describe('addressesIn, with a character that is not seen', () => {
  it.each([
    '\u0007',
    '\u202E',
    '\uD800',
    '\u034F',
    '\uFE0F',
    '\u3164',
    '\u200B',
    '\u00AD',
    '\u2800',
    '\uFEFF',
    '\u034F\u200B',
  ])('gives no half of an address that has %j in it', (unseen) => {
    expect(hrefs(`https://bank.co${unseen}m/login`)).toEqual([]);
  });

  it('takes one that nothing follows as the end', () => {
    expect(hrefs('https://a.example/x\u200B y')).toEqual(['https://a.example/x']);
    expect(hrefs('https://a.example/x\u200B', 'y')).toEqual(['https://a.example/x']);
    expect(hrefs('https://a.example/x\u200B')).toEqual(['https://a.example/x']);
  });
});

describe('addressesIn, at the end of a line', () => {
  it.each([...'/-_=&?%#', '\u2010', '\u00ad', '\u00ad ', '/ '])(
    'does not know whether the address goes on after %j',
    (end) => {
      expect(hrefs(`https://a.example/x${end}`, 'y')).toEqual([]);
      expect(hrefs(`https://a.example/x${end}`, '', ' ')).toHaveLength(1);
    },
  );

  it.each([
    ['com/x', 0],
    ['7', 0],
    [' com', 0],
    ['The next', 1],
    ['(next)', 1],
  ])('looks at the next line after a full stop: %j', (next, count) => {
    expect(hrefs('https://example.', next)).toHaveLength(count);
  });

  it('takes any other end as the end, and never the next line', () => {
    expect(hrefs('https://a.example/x', 'y')).toEqual(['https://a.example/x']);
    expect(hrefs('"https://a.example/"', 'y')).toEqual(['https://a.example/']);
  });

  it('knows a line by its place too', () => {
    const [first, second] = [piece('https://a.example/', 0, 100), piece('x', 0, 88)];
    expect(addressesIn([first, second])).toEqual([]);
  });

  it('knows the end of a cell of a table, with a blank after it or not', () => {
    const [cell, rest] = [piece('https://a.example/'), piece('install', 0, -12)];
    const end = 18 * (SIZE / 2);
    const beside = (x: number) => piece('Guide', x);
    expect(addressesIn([cell, beside(end + 11), rest])).toEqual([]);
    expect(addressesIn([cell, piece(' ', end), beside(end + 11), rest])).toEqual([]);
    expect(addressesIn([piece('https://a.example/', 200), beside(0), rest])).toEqual([]);
    expect(addressesIn([cell, piece(' ', end), beside(end + 9), rest])).toHaveLength(1);
  });
});

describe('addressesIn, in more pieces', () => {
  const START = 'https://a.exa';
  const WIDTH = START.length * (SIZE / 2);
  const joined = (second: TextPiece, first = piece(START)) =>
    addressesIn([first, second]).map((address) => address.written);

  it('joins those that touch, and says which ones', () => {
    const pieces = [piece('at '), piece(START, 15), piece('mple/x.', 15 + WIDTH + 1.9)];
    expect(addressesIn(pieces)).toEqual([
      {
        written: 'https://a.example/x',
        href: 'https://a.example/x',
        parts: [
          { piece: 1, from: 0, to: START.length },
          { piece: 2, from: 0, to: 6 },
        ],
      },
    ]);
  });

  it('counts an empty piece as nothing, and as the end of the line that it says', () => {
    const empty = piece('', 0, 0);
    const rest = piece('mple', WIDTH);
    expect(addressesIn([piece(START), empty, rest])[0].parts).toEqual([
      { piece: 0, from: 0, to: START.length },
      { piece: 2, from: 0, to: 4 },
    ]);
    const cut = addressesIn([piece(START), { ...empty, hasEOL: true }, rest]);
    expect(cut[0].written).toBe(START);
  });

  it('joins those of a line that is turned', () => {
    const up = { transform: [0, SIZE, -SIZE, 0, 50, 0] };
    const next = { transform: [0, SIZE, -SIZE, 0, 50, WIDTH] };
    expect(joined(piece('mple', 0, 0, next), piece(START, 0, 0, up))).toEqual([
      'https://a.example',
    ]);
  });

  it.each([
    ['far', piece('mple', WIDTH + 2.1)],
    ['before', piece('mple', WIDTH - 40)],
    ['higher', piece('mple', WIDTH, 3)],
    ['small', piece('mple', 0, 0, { transform: [7, 0, 0, 7, WIDTH, 0] })],
    ['turned', piece('mple', 0, 0, { transform: [0, SIZE, -SIZE, 0, WIDTH, 0] })],
    ['nowhere', piece('mple', Number.NaN)],
    ['flat', piece('mple', 0, 0, { transform: [0, 0, 0, 0, WIDTH, 0] })],
    ['without a place', piece('mple', 0, 0, { transform: [] })],
  ])('does not join one that is %s', (_, second) => {
    expect(joined(second)).toEqual([START]);
  });

  it('takes one that is turned by a quarter, and none that is slanted', () => {
    const turned = (degrees: number) => {
      const [cos, sin] = [Math.cos, Math.sin].map((of) => SIZE * of((degrees * Math.PI) / 180));
      const transform = [cos, sin, -sin, cos, 0, 0];
      return addressesIn([piece('https://a.example', 0, 0, { transform })]).length;
    };
    expect([0, 90, 180, 270, 1, 91].map(turned)).toEqual([1, 1, 1, 1, 1, 1]);
    expect([45, 10, 80, 135, 225, Number.NaN].map(turned)).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('keeps the start of a word over two pieces', () => {
    expect(addressesIn([piece('x'), piece('www.a.example', 5)])).toEqual([]);
    expect(addressesIn([piece('x'), piece('www.a.example', 15)])).toHaveLength(1);
  });
});

describe('addressesIn, with a hostile text', () => {
  it('reads the first part of a long page, and not the address that is cut there', () => {
    const fill = 'x '.repeat(MAX_TEXT / 2 - 10);
    const text = `www.a.example ${fill}`;
    expect(hrefs(`${text.slice(0, MAX_TEXT - 16)}https://a.example/long`)).toEqual([
      'https://www.a.example/',
    ]);
    expect(hrefs(`${text.slice(0, MAX_TEXT)} www.b.example`)).toHaveLength(1);
  });

  it('does not say that a line is the last one when the page is cut after it', () => {
    const address = 'https://a.example/';
    const text = `${'x '.repeat(MAX_TEXT).slice(0, MAX_TEXT - address.length - 1)}${address}`;
    expect(addressesIn([piece(text, 0, 0, { hasEOL: true }), piece('more')])).toEqual([]);
  });

  it.each([
    ['starts', 'www.'],
    ['starts apart', 'www. '],
    ['schemes', 'https://'],
    ['mails', 'mailto:@'],
    ['brackets', 'https://a.example/((((((((((((((())))))))))))))))))))'],
    ['closing brackets', ')'],
    ['full stops', '.'],
    ['blanks', ' '],
    ['ends of line', '\n'],
    ['soft hyphens', '\u00ad'],
    ['short addresses', 'www.a.b '],
  ])('is quick with 200,000 characters of %s', (_, part) => {
    const text = `https://a.example/${part.repeat(MAX_TEXT / part.length)}`;
    const start = performance.now();
    addressesIn([piece(text)]);
    addressesIn(Array.from(text, (letter, index) => piece(letter, index * 5)));
    // Some tens of milliseconds, and minutes if each one read the others again.
    expect(performance.now() - start).toBeLessThan(5000);
  });
});
