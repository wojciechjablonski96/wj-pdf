// What tagged.pdf says, which print-pdf.mjs prints with the tags of Chromium: headings, lists, a table over
// more pages, a picture, languages, links. It is apart from the printing, which needs a browser.

/** The rows of the long table, which goes over more than one page. */
export const ROWS = 40;

/** The language of the paragraph that the file has twice in its parent. */
export const TWICE = 'fr';

const PICTURE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="teal"/></svg>',
)}`;

const STYLES = `
  @page { size: A4; margin: 20mm; @bottom-center { content: "Foot of the page" } }
  body { margin: 0; font: 12pt/1.4 "Times New Roman", serif }
  .next { break-before: page }
  td, th { border: 1px solid; padding: 1mm 4mm }
`;

const rows = Array.from(
  { length: ROWS },
  (_, index) => `<tr><td>Row ${index + 1}</td><td>${(index + 1) * 10}</td></tr>`,
).join('');

export const TAGGED = `<!doctype html>
<html lang="en">
  <head><title>A tagged document</title><style>${STYLES}</style></head>
  <body>
    <h1>Annual report</h1>
    <p>Read <a href="https://links.test/site">the site</a> before the rest.</p>
    <ul>
      <li>First point</li>
      <li>Second point<ul><li>Inner point</li></ul></li>
    </ul>
    <h2>Figures</h2>
    <img alt="A teal rectangle" src="${PICTURE}" width="200" height="100">
    <p lang="it">Una frase in italiano.</p>
    <p>Go to <a href="#end">the end</a> now.</p>
    <p lang="${TWICE}">Une phrase deux fois.</p>
    <h2 class="next">Values</h2>
    <table>
      <thead><tr><th>Name</th><th>Value</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <h2 class="next" id="end">The end</h2>
    <p>Nothing more.</p>
  </body>
</html>`;
