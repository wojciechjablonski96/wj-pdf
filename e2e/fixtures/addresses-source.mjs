// The text of addresses.pdf, which make-pdf.mjs writes and the contract tests look for.

/** The lines of page 1, from its top. Each one is a piece of text, as in a file of a word processor. */
export const ADDRESS_LINES = [
  'Read https://addresses.test/start, then go on.',
  'Its home is www.addresses.test (and nothing else).',
  'Write to mailto:reader@addresses.test today.',
  'This one goes over the end of its line: https://addresses.test/half-',
  'way/there',
  'An email address alone, reader@addresses.test, stays text.',
  'So does a script, javascript:alert(1), and so does ftp://addresses.test/file.',
];

/** What becomes a link, as it is written, and where it goes. */
export const WRITTEN_LINKS = {
  'https://addresses.test/start': 'https://addresses.test/start',
  'www.addresses.test': 'https://www.addresses.test/',
  'mailto:reader@addresses.test': 'mailto:reader@addresses.test',
};

/** An address with a link of the author over it, which goes somewhere else. */
export const AUTHOR_LINK = {
  written: 'https://addresses.test/written',
  href: 'https://addresses.test/author',
};

/** On page 2, which the file turns by 90 degrees. */
export const TURNED_ADDRESS = 'https://addresses.test/turned';
