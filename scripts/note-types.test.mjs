// The types of the notes in an app with the strictest options, where `undefined` is not the same as a
// member that is left out. The library itself is not built with them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import ts from 'typescript';

const FILE = 'projects/wj-pdf/src/core/app-of-the-test.ts';

/** What the compiler says of this code, line by line. */
function errorsOf(lines) {
  const text = `import type { WjPdfNotes } from './notes';
declare const notes: WjPdfNotes; declare const maybe: string | undefined;
${lines.join('\n')}`;
  const options = {
    exactOptionalPropertyTypes: true,
    module: ts.ModuleKind.ES2022,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    noEmit: true,
    skipLibCheck: true,
    strict: true,
    target: ts.ScriptTarget.ES2022,
    types: [],
  };
  const host = ts.createCompilerHost(options);
  const { fileExists, readFile, getSourceFile } = host;
  host.fileExists = (name) => name === FILE || fileExists(name);
  host.readFile = (name) => (name === FILE ? text : readFile(name));
  host.getSourceFile = (name, ...rest) =>
    name === FILE ? ts.createSourceFile(name, text, rest[0]) : getSourceFile(name, ...rest);
  const program = ts.createProgram([FILE], options, host);
  const source = program.getSourceFile(FILE);
  return program
    .getSemanticDiagnostics(source)
    .map(({ start }) => source.getLineAndCharacterOfPosition(start).line - 2);
}

test('what the guide says can be written', () => {
  const lines = [
    `notes.change('1', { comment: undefined, author: undefined, alt: undefined });`,
    `notes.add({ kind: 'text', page: 1, x: 1, y: 1, text: '', layer: maybe, color: maybe, comment: maybe });`,
    `notes.addLayer({ name: maybe });`,
    `notes.changeLayer('1', { name: maybe, visible: true });`,
    `notes.change('1', { layer: 'other' });`,
  ];
  assert.deepEqual(errorsOf(lines), []);
});

test('what can only fail cannot be written', () => {
  const lines = [
    `notes.change('1', { text: undefined });`,
    `notes.change('1', { id: '2' });`,
    `notes.changeLayer('1', { id: '2' });`,
    `notes.add({ kind: 'text', page: 1, x: 1, y: 1 });`,
    `notes.add({ kind: 'text', page: 1, x: 1, y: 1, text: '', quads: [] });`,
  ];
  assert.deepEqual(errorsOf(lines), [0, 1, 2, 3, 4]);
});
