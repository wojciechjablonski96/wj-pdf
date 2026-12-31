// The look is described in three places: the styles, the site and the theme file.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (file) => readFileSync(`projects/wj-pdf/${file}`, 'utf8');
const namesIn = (text, pattern) => [
  ...new Set(Array.from(text.matchAll(pattern), ([, name]) => name)),
];

/** One for each component. Each works alone, so they share no variables. */
const SHEETS = [
  'viewer.css',
  'toolbar.css',
  'outline.css',
  'thumbnails.css',
  'notes-panel.css',
  'file-panel.css',
  'side-panel.css',
];

/** Those that the styles read with a value of their own, so not `--wj-pdf-zoom`. */
const usedIn = (sheet) =>
  namesIn(read(`src/core/${sheet}`), /var\(\s*--global--(wj-pdf-[a-z-]+),/g);
const used = [...new Set(SHEETS.flatMap(usedIn))].sort();

/** What follows the name of the property, up to the end of its `var()`. */
function defaultOf(name, sheet) {
  const styles = read(`src/core/${sheet}`);
  const start =
    styles.search(new RegExp(`--global--${name}(?![a-z-])`)) + `--global--${name}`.length;
  let end = start;
  for (let depth = 1; depth > 0; end++) {
    if (styles[end] === '(') depth++;
    if (styles[end] === ')') depth--;
  }
  return styles
    .slice(start + 1, end - 1)
    .replace(/\s+/g, ' ')
    .trim();
}

for (const sheet of SHEETS) {
  test(`${sheet} reads each property in one place, and never sets it`, () => {
    const styles = read(`src/core/${sheet}`);
    assert.ok(usedIn(sheet).length > 0);
    for (const name of usedIn(sheet)) {
      assert.equal(styles.split(new RegExp(`--global--${name}(?![a-z-])`)).length, 2, name);
    }
    assert.doesNotMatch(styles, /--(global--)?wj-pdf-[a-z-]+\s*:/);
  });
}

test('a property that the components share has the same default in all', () => {
  assert.equal(defaultOf('wj-pdf-focus-ring-color', 'outline.css'), 'light-dark(#3b5ba9, #a9c0f5)');
  for (const name of used) {
    const sheets = SHEETS.filter((sheet) => usedIn(sheet).includes(name));
    const [first, ...others] = sheets.map((sheet) => defaultOf(name, sheet));
    assert.notEqual(first, '');
    for (const other of others) assert.equal(other, first, name);
  }
});

test('the site has all the properties, and no other', () => {
  const page = read('../wj-pdf-docs/src/content/docs/look/colours.mdx');
  const rows = namesIn(page, /^\| `--(wj-pdf-[a-z-]+)`/gm).sort();
  assert.deepEqual(rows, used);
});

test('the package gives the theme file to Sass', () => {
  // Angular finds the file also without this entry; other tools do not.
  const { sass } = JSON.parse(read('package.json')).exports['./theme/*'];
  assert.ok(existsSync(`projects/wj-pdf/${sass.replaceAll('*', 'material')}`));
});

test('the Material theme gives its colours to all components', () => {
  const theme = read('theme/material.scss');
  for (const sheet of SHEETS) {
    const component = `wj-pdf-${sheet.replace('.css', '')}`;
    assert.match(theme, new RegExp(`^  \\.${component}[ ,:]`, 'm'));
  }
  const set = namesIn(theme, /^\s*--(wj-pdf-[a-z-]+):/gm);
  const missing = ['toolbar.css', 'outline.css', 'side-panel.css']
    .flatMap(usedIn)
    .filter((name) => !set.includes(name));
  assert.deepEqual(missing, []);
});

test('the Material theme sets only properties that the styles read', () => {
  const set = namesIn(read('theme/material.scss'), /^\s*--(wj-pdf-[a-z-]+):/gm);
  assert.ok(set.length > 0);
  assert.deepEqual(
    set.filter((name) => !used.includes(name)),
    [],
  );
});
