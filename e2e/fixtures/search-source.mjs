// The text of search.pdf, which make-pdf.mjs writes and the contract tests look for.

/** The lines of page 1, from its top. Each one is a piece of text, as in a file of a word processor. */
export const SEARCH_LINES = [
  'The report is in the port.',
  'A café, and another cafe.',
  'One CASE and one case.',
  'These words go over',
  'the end of their line.',
  'This one has a hyphen, and is hyphe-',
  'nated by the file.',
  'The pages on COVID-',
  '19 keep their hyphen.',
];

/**
 * The needles, one for each page that is named: on a page of 842 by 595 points, and on one that the
 * file turns by 90 degrees.
 */
export const NEEDLES = { top: 10, right: 20, end: 30, landscape: 35, turned: 40 };
