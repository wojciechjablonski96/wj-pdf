import assert from 'node:assert/strict';
import { test } from 'node:test';

import { problemsInReference } from './check-reference.mjs';

const REPORT = `
// @public
export function provideIt(config: ItConfig): EnvironmentProviders;

// @public
export interface ItConfig {
    readonly assets: string;
    readonly texts?: Partial<ItTexts> | (() => Partial<ItTexts>);
}

// @public
export type ItKind = 'network' | 'page-fit';

// @public
export const IT_TEXTS: ItTexts;

// @public
export class ItViewer {
    constructor();
    goTo(page: number, position?: number): void;
    // (undocumented)
    readonly page: ModelSignal<number>;
    // (undocumented)
    static ɵcmp: i0.ɵɵComponentDeclaration<ItViewer, "it-viewer", never, {
        "page": {
            "alias": "page";
        };
    }, {}, never, never, true, never>;
}
`;

const PAGE = `
## Functions

### \`provideIt()\`

Says it.

### \`ItConfig\`

| Member | What it is |
| :-- | :-- |
| \`assets\` | Where |
| \`texts\` | Words |

### \`ItKind\`

| Value | What it is |
| :-- | :-- |
| \`'network'\` | Lost |
| \`'page-fit'\` | Whole |

### \`IT_TEXTS\`

## Components

### \`ItViewer\`

| Member | What it is |
| :-- | :-- |
| \`[(page)]\` | The page |
| \`goTo(page, position?)\` | Goes |
`;

test('accepts a page with every export and every member', () => {
  assert.deepEqual(problemsInReference(REPORT, PAGE), []);
});

test('finds a member that is not in the section of its export', () => {
  // Another section has it, and a description names it: neither counts.
  const page = PAGE.replace('| `assets` | Where |', '| `texts` | Not `assets` |').replace(
    '| `[(page)]` | The page |',
    '| `[(page)]` | The page |\n| `assets` | Where |',
  );

  assert.deepEqual(problemsInReference(REPORT, page), [
    'ItConfig: assets is missing',
    'ItViewer: assets is not in the public API',
  ]);
});

test('finds an export without a section, and a section without an export', () => {
  const page = PAGE.replace('### `IT_TEXTS`', '### `IT_WORDS`');

  assert.deepEqual(problemsInReference(REPORT, page), [
    'IT_TEXTS has no section',
    'IT_WORDS is not in the public API',
  ]);
});

test('finds a value of a type that is missing', () => {
  const page = PAGE.replace("| `'page-fit'` | Whole |\n", '');

  assert.deepEqual(problemsInReference(REPORT, page), ['ItKind: page-fit is missing']);
});

test('accepts two members in one row', () => {
  const page = PAGE.replace('| `assets` | Where |\n| `texts` |', '| `assets`, `texts` |');

  assert.deepEqual(problemsInReference(REPORT, page), []);
});

test('reads a report with the ends of line of Windows', () => {
  assert.deepEqual(problemsInReference(REPORT.replaceAll('\n', '\r\n'), PAGE), []);
});

test('a report without exports is a mistake', () => {
  assert.throws(() => problemsInReference('', PAGE), /no export/);
});

test('sees accessors, generic methods and static members', () => {
  const report = `
// @public
export class It {
    find<T>(name: string): T;
    get zoom(): number;
    set zoom(value: number);
    static create(): It;
}
`;
  assert.deepEqual(problemsInReference(report, '### `It`\n\nSays it.\n'), [
    'It: find is missing',
    'It: zoom is missing',
    'It: create is missing',
  ]);
});

test('refuses an export that it cannot read', () => {
  const report = `${REPORT}\n// @public\nexport enum ItSide {\n    Left = 0\n}\n`;
  assert.throws(() => problemsInReference(report, PAGE), /export enum ItSide/);
});
