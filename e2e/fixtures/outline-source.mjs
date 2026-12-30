// The outline of outline.pdf, which make-pdf.mjs writes and the contract tests expect. It is apart from
// it, because the tests do not load pdf-lib.

export const OUTLINE_PAGES = 40;
/** The page that the file turns by 90. */
export const TURNED_PAGE = 5;

/** `to` is a page from 1, and the place in it as PDF writes it. The pages are of 595 by 842 points. */
export const ENTRIES = [
  {
    title: 'Chapter 1',
    to: [1, 'Fit'],
    isOpen: true,
    children: [
      { title: 'Section 1.1', to: [2, 'XYZ', 0, 421, 3] },
      { title: 'Section 1.2, turned', to: [TURNED_PAGE, 'XYZ', 297.5, 0, null] },
    ],
  },
  {
    title: 'Chapter 2',
    to: [10, 'Fit'],
    children: [
      { title: 'Section 2.1', to: [12, 'Fit'] },
      { title: 'Section 2.2, lower', to: [12, 'XYZ', 0, 421, 0] },
    ],
  },
  { title: 'Appendix', children: [{ title: 'Table', to: [30, 'Fit'] }] },
  { title: 'The web', url: 'https://links.test/web' },
  { title: 'A script', url: 'javascript:document.title="hacked"' },
  { title: 'A page too far', to: [99, 'Fit'] },
  // Bold and italic.
  { title: 'The end', to: [40, 'Fit'], style: 3 },
];

/** Those that are seen when the document opens. */
export const FIRST_ROWS = [
  'Chapter 1',
  'Section 1.1',
  'Section 1.2, turned',
  'Chapter 2',
  'Appendix',
  'The web',
  'A script',
  'A page too far',
  'The end',
];
