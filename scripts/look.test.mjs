// The look is described in three places: the styles, the site and the theme file.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (file) => readFileSync(`projects/wj-pdf/${file}`, 'utf8');
const namesIn = (text, pattern) => [
  ...new Set(Array.from(text.matchAll(pattern), ([, name]) => name)),
];

/** One for each component: they are not inside one another, so they share no variables. */
const SHEETS = ['viewer.css', 'toolbar.css', 'outline.css'];
const FOCUS_RING = 'wj-pdf-focus-ring-color';

/** Those that the styles read with a value of their own, so not `--wj-pdf-zoom`. */
const usedIn = (sheet) =>
  namesIn(read(`src/core/${sheet}`), /var\(\s*--global--(wj-pdf-[a-z-]+),/g);
const used = [...new Set(SHEETS.flatMap(usedIn))].sort();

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

test('the property that the components share has the same default in all', () => {
  const all = SHEETS.flatMap(usedIn);
  const shared = used.filter((name) => all.indexOf(name) !== all.lastIndexOf(name));
  assert.deepEqual(shared, [FOCUS_RING]);
  const defaults = SHEETS.map(
    (sheet) => read(`src/core/${sheet}`).match(new RegExp(`--global--${FOCUS_RING}, (.+)\\);`))[1],
  );
  assert.equal(new Set(defaults).size, 1);
});

test('the site has all the properties, and no other', () => {
  const page = read('../wj-pdf-docs/src/content/docs/look/colours.mdx');
  const rows = namesIn(page, /^\| `--(wj-pdf-[a-z-]+)`/gm).sort();
  assert.deepEqual(rows, used);
});

test('the package gives the theme file to Sass', () => {
  // Angular finds the file also without this entry; other tools do not.
  const { sass } = JSON.parse(read('package.json')).exports['./theme/*'];
  assert.ok(existsSync(`projects/wj-pdf/${sass.replace('*', 'material')}`));
});

test('the Material theme gives its colours to all components, which are beside one another', () => {
  const theme = read('theme/material.scss');
  for (const sheet of SHEETS) {
    const component = `wj-pdf-${sheet.replace('.css', '')}`;
    assert.match(theme, new RegExp(`^  \\.${component}[ ,]`, 'm'));
  }
  const set = namesIn(theme, /^\s*--(wj-pdf-[a-z-]+):/gm);
  const missing = ['toolbar.css', 'outline.css']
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
