import { readdirSync, readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

/** All the code of an app, as `npm run build:host` wrote it. */
const codeOf = (folder: string) =>
  readdirSync(folder)
    .filter((name) => name.endsWith('.js'))
    .map((name) => readFileSync(`${folder}/${name}`, 'utf8'))
    .join('\n');

test('an app without the toolbar and the outline does not carry them, nor their texts', () => {
  const [app, viewerOnly] = ['dist/host-angular', 'dist/host-angular-viewer'].map(codeOf);
  expect(viewerOnly).toContain('wj-pdf-viewer');
  for (const part of [
    'wj-pdf-toolbar',
    'wj-pdf-search-bar',
    'wj-pdf-outline',
    'This document has no outline',
    'More commands',
    'Altri comandi',
  ]) {
    expect(app).toContain(part);
    expect(viewerOnly).not.toContain(part);
  }
});
