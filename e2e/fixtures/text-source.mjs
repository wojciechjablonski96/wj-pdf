// The text of text.pdf, which print-pdf.mjs prints and the contract tests expect. It is apart from the
// printing, so that a test does not start a browser of its own.

/** Two to five lines for each paragraph. They are short: nothing may wrap, on any machine. */
const PARAGRAPHS = [
  [
    'The quick brown fox jumps over the lazy',
    'dog, and the officer files an affidavit',
    'about it before the end of the day.',
  ],
  [
    'A naïve café in Kraków serves crème',
    'brûlée; the façade was painted by Łukasz',
    'and Zoë, in “quotes” — with a dash.',
  ],
  ['Pack my box with 5 dozen jugs: 1,234.56', 'euro, 78 % of the price, §9 & more.'],
  [
    'Sphinx of black quartz, judge my vow!',
    'Then scroll to the next page, select the',
    'words and copy them to an e-mail, with',
    'no word lost and none twice.',
  ],
];

/** @typedef {{ kind: 'title' | 'plain' | 'bold' | 'small' | 'code', text: string }} Line */

/** @returns {Line[]} */
function columnOf(page, first) {
  return Array.from({ length: 6 }, (_, position) => {
    const kind = position === 2 ? 'bold' : 'plain';
    return PARAGRAPHS[(page + first + position) % PARAGRAPHS.length].map((text) => ({
      kind,
      text,
    }));
  }).flat();
}

/**
 * The parts of a page, from 1, in the order in which they are read.
 *
 * @param {number} page
 * @returns {{ head: Line[], left: Line[], right: Line[], foot: Line[] }}
 */
export function partsOf(page) {
  return {
    head: [
      { kind: 'title', text: `Page ${page}` },
      // An explicit ligature, U+FB03: the text of the page has its three letters.
      { kind: 'plain', text: `The o\uFB03ce opens at ${(page % 12) + 1} o’clock.` },
    ],
    left: columnOf(page, 0),
    right: columnOf(page, 1),
    foot: [
      { kind: 'code', text: `const page = document.getPage(${page});` },
      { kind: 'small', text: `Small letters at the foot of page ${page}, as in a note.` },
    ],
  };
}

/**
 * What a reader copies from a page, from 1: a line for each line.
 *
 * @param {number} page
 * @returns {string}
 */
export function textOfPage(page) {
  const { head, left, right, foot } = partsOf(page);
  return [...head, ...left, ...right, ...foot].map(({ text }) => text).join('\n');
}
