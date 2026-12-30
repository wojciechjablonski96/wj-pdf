// The look of the viewer is described in three places: the styles, the README and the theme file.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (file) => readFileSync(`projects/wj-pdf/${file}`, 'utf8');
const namesIn = (text, pattern) => [
  ...new Set(Array.from(text.matchAll(pattern), ([, name]) => name)),
];

/** Those that the styles read with a value of their own, so not `--wj-pdf-zoom`. */
const used = namesIn(read('src/core/viewer.css'), /var\(\s*--global--(wj-pdf-[a-z-]+),/g).sort();

test('the styles read each property in one place, and never set it', () => {
  const styles = read('src/core/viewer.css');
  assert.ok(used.length > 0);
  for (const name of used) {
    assert.equal(styles.split(`--global--${name}`).length, 2, name);
  }
  assert.doesNotMatch(styles, /--(global--)?wj-pdf-[a-z-]+\s*:/);
});

test('the README has all the properties, and no other', () => {
  const rows = namesIn(read('README.md'), /^\| `--(wj-pdf-[a-z-]+)`/gm).sort();
  assert.deepEqual(rows, used);
});

test('the package gives the theme file to Sass', () => {
  // Angular finds the file also without this entry; other tools do not.
  const { sass } = JSON.parse(read('package.json')).exports['./theme/*'];
  assert.ok(existsSync(`projects/wj-pdf/${sass.replace('*', 'material')}`));
});

test('the Material theme sets only properties that the styles read', () => {
  const set = namesIn(read('theme/material.scss'), /^\s*--(wj-pdf-[a-z-]+):/gm);
  assert.ok(set.length > 0);
  assert.deepEqual(
    set.filter((name) => !used.includes(name)),
    [],
  );
});
