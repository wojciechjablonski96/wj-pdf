// The links on the first page of links.pdf, which make-pdf.mjs writes and the contract tests expect. They
// are apart from it, because the tests do not load pdf-lib.

/** What the links of page 1 of links.pdf say, in order. The long one is on two lines. */
export const SHOWN_LINKS = [
  'A named place',
  'A page and a place',
  'Lower in this page',
  'A rotated page',
  'A cut page',
  'The web',
  'A letter',
  'A phone',
  'a link that begins and that ends here',
];

/** The words just below the place where a link goes. The last ones are a line of page 1. */
export const TARGETS = {
  'A named place': 'Here is the name',
  'A page and a place': 'Here is the place',
  'A rotated page': 'Here is the middle',
  'A cut page': 'Here is the rectangle',
  'Lower in this page': 'A file',
};

/** Those of the same page that must never be there: what each one says, and its action. */
export const FORBIDDEN = {
  'A script': { S: 'URI', URI: 'javascript:document.title="hacked"' },
  'A script after a space': { S: 'URI', URI: ' JavaScript:document.title="hacked"' },
  'A script with a tab': { S: 'URI', URI: 'java\tscript:document.title="hacked"' },
  'A script of the document': { S: 'JavaScript', JS: 'app.alert(1)' },
  'Some data': { S: 'URI', URI: 'data:text/html,hacked' },
  'A file': { S: 'URI', URI: 'file:///c:/windows/win.ini' },
  'An old server': { S: 'URI', URI: 'ftp://links.test/file' },
  'A blob': { S: 'URI', URI: 'blob:https://links.test/1' },
  'A relative address': { S: 'URI', URI: 'other.html' },
  'A program': { S: 'Launch', F: 'calc.exe' },
  'A lost name': { S: 'GoTo', D: 'nowhere' },
  'A page too far': { S: 'GoTo', D: [99, 'Fit'] },
  'The next page': { S: 'Named', N: 'NextPage' },
  'No destination': null,
};

export const FORBIDDEN_LINKS = Object.keys(FORBIDDEN);
