// The sizes that Stylelint refuses: with the real configuration, on files that do not exist.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import stylelint from 'stylelint';

async function refusedIn(code, file = 'projects/wj-pdf/src/core/new.css') {
  const { results } = await stylelint.lint({ code, codeFilename: file });
  return results.flatMap(({ warnings }) => warnings.map((warning) => warning.rule));
}
const queryOf = (query) => `${query} {\n  .a {\n    color: red;\n  }\n}\n`;

test('a container query is in rem', async () => {
  assert.deepEqual(await refusedIn(queryOf('@container (inline-size < 760px)')), [
    'wj-pdf/container-no-px',
  ]);
  assert.deepEqual(await refusedIn(queryOf('@container bar (width < 47.5rem)')), []);
});

test('a media query and a size are not in px', async () => {
  for (const code of [queryOf('@media (width < 760px)'), '.a {\n  border-spacing: 8px;\n}\n']) {
    assert.deepEqual(await refusedIn(code), ['unit-disallowed-list']);
  }
});

test('a hairline is in px', async () => {
  const code =
    '.a {\n  --focus-ring: 2px;\n\n  border-block-end: 1px solid;\n  outline: 2px solid;\n}\n';
  assert.deepEqual(await refusedIn(code), []);
});

test('the rules are the same in SCSS', async () => {
  const file = 'projects/wj-pdf/theme/new.scss';
  assert.deepEqual(await refusedIn('.a {\n  padding: 8px;\n}\n', file), ['unit-disallowed-list']);
  assert.deepEqual(await refusedIn(queryOf('@container (width < 760px)'), file), [
    'wj-pdf/container-no-px',
  ]);
});

test('the styles of an Astro file are checked, also after a tag that closes itself', async () => {
  const code = '<iframe title="a" />\n\n<style>\n  .a {\n    padding: 8px;\n  }\n</style>\n';
  assert.deepEqual(await refusedIn(code, 'projects/wj-pdf-docs/src/components/New.astro'), [
    'unit-disallowed-list',
  ]);
});
