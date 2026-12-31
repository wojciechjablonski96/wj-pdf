import { readdirSync, readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

/** All the code of an app, as `npm run build:host` wrote it. */
const codeOf = (folder: string) =>
  readdirSync(folder)
    .filter((name) => name.endsWith('.js'))
    .map((name) => readFileSync(`${folder}/${name}`, 'utf8'))
    .join('\n');

test('an app without the toolbar and the panel does not carry them, nor their texts', () => {
  const [app, viewerOnly] = ['dist/host-angular', 'dist/host-angular-viewer'].map(codeOf);
  expect(viewerOnly).toContain('wj-pdf-viewer');
  expect(viewerOnly).toContain('This page cannot be shown');
  for (const part of [
    // The bar of a note has its colours, `--wj-pdf-toolbar-…`.
    /wj-pdf-toolbar(?!-)/,
    'wj-pdf-search-bar',
    'wj-pdf-outline',
    // The viewer has a class for each drawing, `wj-pdf-thumbnail`.
    'wj-pdf-thumbnails',
    'wj-pdf-side-panel',
    'wj-pdf-notes-panel',
    'There are no notes',
    'This document has no outline',
    'More commands',
    'Altri comandi',
  ]) {
    expect(app).toMatch(part);
    expect(viewerOnly).not.toMatch(part);
  }
});
