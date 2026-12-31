// The lint rules that keep core/ free of any framework (D2, D3 of docs/wj-pdf-plan.md).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ESLint } from 'eslint';

const eslint = new ESLint();

async function rulesBroken(file, code) {
  return rulesBrokenAt(`projects/wj-pdf/src/${file}`, code);
}

async function rulesBrokenAt(filePath, code) {
  const [result] = await eslint.lintText(`${code}\n`, { filePath });
  return result.messages.map((message) => message.ruleId);
}

const FORBIDDEN = {
  'an import': "import { signal } from '@angular/core';\nexport const a = signal(0);",
  'an import of a type': "import type { Signal } from '@angular/core';\nexport type A = Signal<1>;",
  'an export': "export { signal } from '@angular/core';",
  'an import of React': "import { useState } from 'react';\nexport const a = useState;",
  'an import of Vue': "import { ref } from '@vue/reactivity';\nexport const a = ref;",
  'an import of the component':
    "import { WjPdfViewer } from '../ng/viewer';\nexport const a = WjPdfViewer;",
};
for (const [name, code] of Object.entries(FORBIDDEN)) {
  test(`${name} fails in core/`, async () => {
    assert.deepEqual(await rulesBroken('core/engine.ts', code), ['no-restricted-imports']);
  });
}

const FORBIDDEN_IN_THE_MIDDLE = {
  'an import() of Angular': "export const a = () => import('@angular/core');",
  'an import() type of Angular': "export type A = import('@angular/core').Signal<1>;",
  'an import() of the component': "export const a = () => import('../ng/viewer');",
  'an import() type of the public API': "export type A = import('../public-api').WjPdfZoom;",
};
for (const [name, code] of Object.entries(FORBIDDEN_IN_THE_MIDDLE)) {
  test(`${name} fails in core/`, async () => {
    assert.deepEqual(await rulesBroken('core/engine.ts', code), ['no-restricted-syntax']);
  });
}

test('core/signals.ts may import Angular, and nothing else of a framework', async () => {
  assert.deepEqual(await rulesBroken('core/signals.ts', FORBIDDEN['an export']), []);
  for (const name of ['an import of React', 'an import of Vue', 'an import of the component']) {
    const broken = await rulesBroken('core/signals.ts', FORBIDDEN[name]);
    assert.deepEqual(broken, ['no-restricted-imports'], name);
  }
});

test('the scripts have rules too', async () => {
  for (const file of ['scripts/check-docs.mjs', 'stylelint.config.js']) {
    assert.deepEqual(await rulesBrokenAt(file, 'const a = b;'), ['no-unused-vars', 'no-undef']);
  }
});

test('core/ may import its own files, and pdf.js on demand', async () => {
  const code = "import { a } from './layout';\nexport const b = () => [a, import('pdfjs-dist')];";
  assert.deepEqual(await rulesBroken('core/loader.ts', code), []);
});

test('the component may import Angular', async () => {
  assert.deepEqual(await rulesBroken('ng/viewer.ts', FORBIDDEN['an import']), []);
});
