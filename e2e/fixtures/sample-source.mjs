// The pages of sample.pdf, the document of the examples: see print-sample.mjs. All is ours: the text is
// written here, and the tables and the drawings are computed.

const range = (count, start = 0) => Array.from({ length: count }, (_, index) => start + index);
const thousands = (value) => value.toLocaleString('en-US');

function table(head, rows) {
  const line = (cells, tag) =>
    `<tr>${cells.map((cell) => `<${tag}>${cell}</${tag}>`).join('')}</tr>`;
  return `<table><thead>${line(head, 'th')}</thead><tbody>${rows.map((row) => line(row, 'td')).join('')}</tbody></table>`;
}

const svg = (width, height, content, label) =>
  `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${label}">${content}</svg>`;

const lineThrough = (points, colour) =>
  `<polyline points="${points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')}" fill="none" stroke="${colour}" stroke-width="2"/>`;

// ----- The computed parts -----

function primesUpTo(limit) {
  return range(limit - 1, 2).filter((number) =>
    range(Math.floor(Math.sqrt(number)) - 1, 2).every((divisor) => number % divisor !== 0),
  );
}

function fibonacci(count) {
  const numbers = [1, 1];
  while (numbers.length < count) numbers.push(numbers.at(-1) + numbers.at(-2));
  return numbers;
}

const NUMERALS = [
  [1000, 'M'],
  [900, 'CM'],
  [500, 'D'],
  [400, 'CD'],
  [100, 'C'],
  [90, 'XC'],
  [50, 'L'],
  [40, 'XL'],
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
];

function roman(number) {
  let [rest, text] = [number, ''];
  for (const [value, letters] of NUMERALS) {
    while (rest >= value) {
      text += letters;
      rest -= value;
    }
  }
  return text;
}

/** The sheets from A0 to A10, in millimetres: each one is half of the one before, cut down. */
function sheets() {
  const all = [[841, 1189]];
  while (all.length < 11) {
    const [width, height] = all.at(-1);
    all.push([Math.floor(height / 2), width]);
  }
  return all;
}

const corners = (count, [x, y], radius, turn = 0) =>
  range(count).map((index) => {
    const angle = (2 * Math.PI * index) / count - Math.PI / 2 + turn;
    return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];
  });

const COLOURS = ['#3b5ba9', '#a9483b', '#3b8a5c', '#a07a1c', '#7a3ba9', '#1c8a94'];

// ----- The drawings -----

function sheetsDrawing() {
  const parts = sheets().map(([width, height], index) => {
    const [w, h] = [width / 4, height / 4];
    return `<rect x="1" y="1" width="${w}" height="${h}" fill="none" stroke="${COLOURS[index % 6]}"/>
      ${index < 6 ? `<text x="${w - 5}" y="${h - 5}" text-anchor="end" font-size="${15 - index}">A${index}</text>` : ''}`;
  });
  return svg(213, 300, parts.join(''), 'The sheets from A0 to A10, one on the other');
}

function wavesDrawing() {
  const [width, middle, height] = [960, 230, 190];
  const wave = (of) =>
    range(481).map((step) => [step * 2, middle - height * of((step / 480) * 4 * Math.PI)]);
  const marks = range(9).map((index) => {
    const x = (index * width) / 8;
    return `<line x1="${x}" y1="20" x2="${x}" y2="440" stroke="#ddd"/><text x="${x + 4}" y="455" font-size="13">${index * 90}°</text>`;
  });
  return svg(
    1000,
    470,
    `${marks.join('')}<line x1="0" y1="${middle}" x2="${width}" y2="${middle}" stroke="#888"/>
     ${lineThrough(wave(Math.sin), COLOURS[0])}${lineThrough(wave(Math.cos), COLOURS[1])}`,
    'Two waves, sine and cosine, over two turns',
  );
}

function polygonsDrawing() {
  const shapes = range(9, 3).map((count, index) => {
    const centre = [100 + (index % 3) * 200, 100 + Math.floor(index / 3) * 210];
    const points = corners(count, centre, 80).map((point) => point.map((n) => n.toFixed(1)).join());
    return `<polygon points="${points.join(' ')}" fill="${COLOURS[index % 6]}22" stroke="${COLOURS[index % 6]}" stroke-width="2"/>
      <text x="${centre[0]}" y="${centre[1] + 7}" text-anchor="middle" font-size="22">${count}</text>`;
  });
  return svg(600, 620, shapes.join(''), 'Regular polygons with 3 to 11 sides');
}

function spiralDrawing() {
  const points = range(1201).map((step) => {
    const angle = (step / 1200) * 16 * Math.PI;
    const radius = 5.6 * angle;
    return [300 + radius * Math.cos(angle), 300 + radius * Math.sin(angle)];
  });
  return svg(600, 600, lineThrough(points, COLOURS[4]), 'A spiral with eight turns');
}

function starsDrawing() {
  const stars = range(48).map((index) => {
    const centre = [50 + (index % 6) * 100, 50 + Math.floor(index / 6) * 100];
    const [outer, inner] = [corners(6, centre, 48), corners(6, centre, 24, Math.PI / 6)];
    const points = outer.flatMap((point, side) => [point, inner[side]]);
    const colour = COLOURS[(index + Math.floor(index / 6)) % 6];
    return `<polygon points="${points.map((point) => point.map((n) => n.toFixed(1)).join()).join(' ')}" fill="${colour}"/>`;
  });
  return svg(600, 800, stars.join(''), 'Rows of stars with six points');
}

function colours() {
  const cells = range(12).flatMap((hue) =>
    range(5).map((step) => {
      const colour = `hsl(${hue * 30} 60% ${30 + step * 13}%)`;
      return `<div style="background:${colour};color:${step < 2 ? '#fff' : '#111'}">${hue * 30}°, ${30 + step * 13}%</div>`;
    }),
  );
  return `<div class="colours">${cells.join('')}</div>`;
}

// ----- The words -----

const COLUMNS_TEXT = [
  `A page of a PDF is not a text that flows. It is a list of things to draw: this letter here, that line
  there, a picture in this corner. Nobody has to say which letters make a word, and which words make a
  line, because paper does not ask.`,
  `A program that lets you select the text has to find the lines again. It looks at where each piece is,
  how large it is and which way it goes, and it guesses the order in which you would read it. With two
  columns, as here, the guess has to go down the first one before it starts the second.`,
  `Try it. Begin a selection in the middle of this column, and take it to the middle of the other one.
  Then copy it, and paste it somewhere: the lines should come in the order in which you read them.`,
  `The same is true for what you hear. A screen reader has no page to look at, only the text in its
  order. A document made with care also says what is a title, what is a table, and what a picture shows.
  This one does.`,
  `Zoom in until one column fills the window. The letters stay sharp, because the page is drawn again at
  the new size, and is not a photograph that becomes larger. While the new drawing is on its way you see
  the old one, stretched for a moment.`,
  `Then turn the page. The text turns with it, and you can still select it. When you go back, the place
  where you were reading is the same.`,
];

const SMALL_PRINT = `This paragraph is printed small, as the parts of a contract that nobody reads. Paper
  is held nearer to the eyes. On a screen it is the page that has to come nearer: with the zoom of the
  viewer, with a pinch, or with the wheel and the Ctrl key.`;

const ALPHABETS = [
  ['Latin', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz'],
  ['Greek', 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ', 'αβγδεζηθικλμνξοπρστυφχψω'],
  ['Cyrillic', 'АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ', 'абвгдежзийклмнопрстуфхцчшщъыьэюя'],
];

const ACCENTS = [
  ['French', 'àâæçéèêëîïôœùûüÿ'],
  ['German', 'äöüß'],
  ['Italian', 'àèéìòù'],
  ['Polish', 'ąćęłńóśźż'],
  ['Czech', 'áčďéěíňóřšťúůýž'],
  ['Spanish', 'áéíñóúü¿¡'],
  ['Turkish', 'çğıöşü'],
];

const paragraph = (text) => `<p>${text}</p>`;
const link = (id, text) => `<a href="#${id}">${text}</a>`;

/** What is on each page: its title, its content, and the kind of the page when it is not the usual one. */
const CHAPTERS = [
  {
    id: 'try',
    title: 'What to try',
    content: `<p>Each page of this document is there for a reason. Open it in a viewer, and look at how it behaves.</p>
      <ul>
        <li>${link('contents', 'The contents')} are links. So is each “${link('contents', 'Contents')}” at the end of a page.</li>
        <li>${link('waves', 'One page')} is wider than the others. Choose “Whole page” and scroll over it.</li>
        <li>${link('columns', 'Two columns')} are there to be selected and copied.</li>
        <li>${link('small', 'The small print')} is there to be zoomed.</li>
        <li>${link('stars', 'The stars')} and ${link('colours', 'the colours')} show how fast a page is drawn.</li>
        <li><a href="https://example.com/">A link to the web</a> opens a new tab, and the document stays where it is.</li>
      </ul>`,
  },
  {
    id: 'sheets',
    title: 'Sheets of paper',
    content: `<p>Each sheet is the one before cut in half, without the part of a millimetre that is left. The shape is
      always the same: the long side is about 1.414 times the short one, the square root of two.</p>
      <div class="beside">${table(
        ['Sheet', 'Width, mm', 'Height, mm'],
        sheets().map(([width, height], index) => [`A${index}`, width, height]),
      )}${sheetsDrawing()}</div>`,
  },
  {
    id: 'squares',
    title: 'Squares and cubes',
    content: table(
      ['Number', 'Square', 'Cube', 'Square root'],
      range(30, 1).map((n) => [n, n ** 2, thousands(n ** 3), Math.sqrt(n).toFixed(4)]),
    ),
  },
  {
    id: 'primes',
    title: 'Prime numbers',
    content: `<p>The ${primesUpTo(1000).length} prime numbers under 1,000: each one can be divided only by itself and by 1.</p>
      <p class="numbers">${primesUpTo(1000)
        .map((prime) => `<span>${prime}</span>`)
        .join(' ')}</p>`,
  },
  {
    id: 'waves',
    title: 'Two waves',
    kind: 'wide',
    content: `${wavesDrawing()}<p>This page lies on its side. The first wave is the sine of the angle, the second is its cosine: the same
      wave, a quarter of a turn before.</p>`,
  },
  {
    id: 'times',
    title: 'Times table',
    content: table(
      ['×', ...range(12, 1)],
      range(20, 1).map((n) => [`<b>${n}</b>`, ...range(12, 1).map((m) => n * m)]),
    ),
  },
  { id: 'polygons', title: 'Regular polygons', content: polygonsDrawing() },
  {
    id: 'columns',
    title: 'Two columns',
    content: `<div class="columns">${COLUMNS_TEXT.map(paragraph).join('')}</div>`,
  },
  {
    id: 'spiral',
    title: 'A spiral',
    content: `<p>At each turn the line is as far from the turn before: this is the spiral of Archimedes.</p>${spiralDrawing()}`,
  },
  {
    id: 'alphabets',
    title: 'Alphabets',
    content: `${ALPHABETS.map(([name, large, small]) => `<h2>${name}</h2><p class="letters">${large}<br/>${small}</p>`).join('')}
      <h2>With accents</h2>${table(['Language', 'Letters'], ACCENTS)}`,
  },
  {
    id: 'powers',
    title: 'Powers of two',
    content: table(
      ['Exponent', 'Power', 'In base 16'],
      range(33).map((n) => [n, thousands(2 ** n), (2 ** n).toString(16).toUpperCase()]),
    ),
  },
  { id: 'colours', title: 'Colours', content: colours() },
  {
    id: 'fibonacci',
    title: 'The numbers of Fibonacci',
    content: `<p>Each number is the sum of the two before. Divided by the one before, it comes nearer and nearer to 1.618034, the
      golden ratio.</p>${table(
        ['Place', 'Number', 'Divided by the one before'],
        fibonacci(30).map((n, index, all) => [
          index + 1,
          thousands(n),
          index ? (n / all[index - 1]).toFixed(6) : '',
        ]),
      )}`,
  },
  {
    id: 'small',
    title: 'Small print',
    content: `<div class="small">${range(9, 1)
      .map((n) => `<p>${n}. ${SMALL_PRINT}</p>`)
      .join('')}</div>`,
  },
  { id: 'stars', title: 'Stars', content: starsDrawing() },
  {
    id: 'roman',
    title: 'Roman numerals',
    content: `<div class="three">${[0, 1, 2]
      .map((column) =>
        table(
          ['Number', 'Roman'],
          range(30, 1 + column * 30).map((n) => [n, roman(n)]),
        ),
      )
      .join('')}</div>`,
  },
  {
    id: 'temperatures',
    title: 'Temperatures',
    content: table(
      ['Celsius', 'Fahrenheit', 'Kelvin'],
      range(29).map((n) => {
        const celsius = n * 5 - 40;
        return [celsius, (celsius * 9) / 5 + 32, (celsius + 273.15).toFixed(2)];
      }),
    ),
  },
  {
    id: 'end',
    title: 'The end',
    content: `<p>This is the last page. A viewer that says “20 of 20” here has counted well.</p>
      <p>Go back to ${link('contents', 'the contents')}, or to ${link('try', 'what to try')}.</p>`,
  },
];

/** The cover and the contents come before the chapters. */
const FIRST_CHAPTER = 3;

const sectionOf = ({ id, title, content, kind = '' }) =>
  `<section id="${id}" class="${kind}"><h1>${title}</h1>${content}
   <p class="back">${link('contents', 'Contents')}</p></section>`;

export function sampleBody() {
  const contents = CHAPTERS.map(
    ({ id, title }, index) =>
      `<li><a href="#${id}"><span>${title}</span><span>${index + FIRST_CHAPTER}</span></a></li>`,
  );
  return `<section class="cover"><div class="title">Numbers and shapes</div>
      <p>A sample document, to try a viewer with</p>${polygonsDrawing()}</section>
    <section id="contents"><h1>Contents</h1><ol>${contents.join('')}</ol></section>
    ${CHAPTERS.map(sectionOf).join('')}`;
}

export const SAMPLE_STYLES = `
  @page { size: A4; margin: 20mm; @bottom-center { content: counter(page); font: 9pt Sample } }
  @page wide { size: A4 landscape }
  @page :first { @bottom-center { content: none } }
  body { margin: 0; color: #1b1b1f; font: 11pt/1.5 Sample }
  section { break-after: page }
  section:last-child { break-after: auto }
  .wide { page: wide }
  .title { padding-top: 35mm; font-size: 34pt; font-weight: bold }
  .cover svg { width: 120mm; margin-top: 15mm }
  h1 { margin: 0 0 6mm; font-size: 22pt }
  h2 { margin: 6mm 0 1mm; font-size: 13pt }
  a { color: #3b5ba9 }
  ol { padding: 0; list-style: none; font-size: 12pt }
  ol a { display: flex; justify-content: space-between; padding: 1.6mm 0; border-bottom: 0.3mm solid #ddd; text-decoration: none }
  svg { display: block; max-width: 100%; max-height: 215mm; margin: auto }
  .cover svg { margin-left: 0 }
  .wide svg { max-height: 135mm }
  table { border-collapse: collapse; font-size: 9.5pt }
  th, td { padding: 0.7mm 4mm 0.7mm 0; border-bottom: 0.2mm solid #ddd; text-align: left }
  .beside, .three { display: flex; gap: 12mm; align-items: flex-start }
  .beside svg { width: 90mm; margin: 0 }
  .numbers span { display: inline-block; width: 12mm }
  .columns { columns: 2; column-gap: 10mm; text-align: justify }
  .columns p { margin: 0 0 3mm }
  .letters { margin: 0; font-size: 14pt; letter-spacing: 0.05em }
  .colours { display: grid; grid-template-columns: repeat(5, 1fr) }
  .colours div { padding: 4.6mm 2mm; font-size: 9pt }
  .small { width: 90mm; font-size: 5pt; line-height: 1.35 }
  .back { margin: 6mm 0 0; font-size: 9pt }
`;
