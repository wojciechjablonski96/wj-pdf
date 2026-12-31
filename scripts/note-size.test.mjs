// What the notes add to every app with the viewer, also to one that never uses them: the engine has
// their data, because its methods answer at once. The rest is imported at the first note (D19).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

/**
 * In bytes, compressed. Raise it only for something worth it: it was 5,666 when it was written, and
 * 6,089 with the selected note and the steps of a key that is held, and 6,256 with the tool and the
 * author of the reader, and with more notes added all or none.
 */
const LIMIT = 6_400;

test('the notes in the engine stay small', async () => {
  const { outputFiles } = await build({
    entryPoints: ['projects/wj-pdf/src/core/notes.ts'],
    bundle: true,
    external: ['@angular/core'],
    format: 'esm',
    minify: true,
    target: 'es2022',
    write: false,
  });
  const size = gzipSync(outputFiles[0].contents).length;
  assert.ok(size <= LIMIT, `${size} bytes`);
});
