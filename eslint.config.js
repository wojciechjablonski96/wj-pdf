// @ts-check
const eslint = require('@eslint/js');
const { defineConfig, globalIgnores } = require('eslint/config');
const tseslint = require('typescript-eslint');
const angular = require('angular-eslint');
const eslintConfigPrettier = require('eslint-config-prettier');
const sonarjs = require('eslint-plugin-sonarjs');
const globals = require('globals');

/** core/ is shared by Angular, React and Vue (docs/wj-pdf-plan.md, D2). */
const OTHER_FRAMEWORKS = '@vue/|(react|react-dom|vue)(/|$)';
const FRAMEWORKS = `^(@angular/|${OTHER_FRAMEWORKS})`;
const OUTSIDE_CORE = {
  regex: '^(\\.\\./)+(ng/|public-api)',
  message: 'core/ may not import a component.',
};

/** Finds the imports in the middle of a file, which `no-restricted-imports` does not see. */
function inTheMiddle(regex, message) {
  const source = regex.replaceAll('/', '\\/');
  return {
    selector: `:matches(TSImportType, ImportExpression)[source.value=/${source}/]`,
    message,
  };
}

/** Prefix of the selectors of a project. */
function selectors(prefix) {
  return {
    '@angular-eslint/directive-selector': [
      'error',
      { type: 'attribute', prefix, style: 'camelCase' },
    ],
    '@angular-eslint/component-selector': [
      'error',
      { type: 'element', prefix, style: 'kebab-case' },
    ],
  };
}

module.exports = defineConfig([
  // The spike is a throwaway prototype, dense on purpose.
  globalIgnores([
    'dist/',
    'coverage/',
    'docs/',
    'playwright-report/',
    'test-results/',
    '.angular/',
    '**/.astro/',
    'projects/wj-pdf-docs/dist/',
    'projects/wj-pdf-docs/public/examples/',
  ]),
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  {
    // The scripts and the configuration; some of them run a part of their code in a page.
    files: ['**/*.{js,mjs}'],
    extends: [eslint.configs.recommended, eslintConfigPrettier],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    files: ['**/*.ts'],
    extends: [
      eslint.configs.recommended,
      tseslint.configs.recommended,
      tseslint.configs.stylistic,
      angular.configs.tsRecommended,
      eslintConfigPrettier,
    ],
    processor: angular.processInlineTemplates,
    plugins: { sonarjs },
    rules: {
      ...selectors('wj'),
      // Templates and styles in their own files, one class per file.
      '@angular-eslint/component-max-inline-declarations': ['error', { template: 0, styles: 0 }],
      'max-classes-per-file': ['error', 1],
      // Readable methods: SonarSource's defaults for TypeScript.
      'sonarjs/cognitive-complexity': ['error', 15],
      'max-depth': ['error', 3],
      'max-params': ['error', 7],
      'max-lines-per-function': ['error', { max: 200, skipBlankLines: true, skipComments: true }],
      'sonarjs/no-identical-functions': 'error',
    },
  },
  {
    // Test hosts and stubs live next to the spec that uses them.
    files: ['**/*.spec.ts'],
    rules: {
      '@angular-eslint/component-max-inline-declarations': 'off',
      'max-classes-per-file': 'off',
    },
  },
  { files: ['e2e/{hosts,bench}/**/*.ts'], rules: selectors('host') },
  { files: ['projects/wj-pdf-examples/**/*.ts'], rules: selectors('example') },
  // Checked by scripts/core-imports.test.mjs.
  {
    files: ['projects/wj-pdf/src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            OUTSIDE_CORE,
            { regex: FRAMEWORKS, message: 'Only core/signals.ts may import a framework.' },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        inTheMiddle(FRAMEWORKS, 'core/ may not import a framework.'),
        inTheMiddle(OUTSIDE_CORE.regex, OUTSIDE_CORE.message),
      ],
    },
  },
  {
    files: ['projects/wj-pdf/src/core/signals.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            OUTSIDE_CORE,
            { regex: `^(${OTHER_FRAMEWORKS})`, message: 'These signals are of Angular (D3).' },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.html'],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
    rules: {
      '@angular-eslint/template/conditional-complexity': ['error', { maxComplexity: 3 }],
      '@angular-eslint/template/prefer-template-literal': 'error',
      '@angular-eslint/template/prefer-contextual-for-variables': 'error',
      '@angular-eslint/template/prefer-self-closing-tags': 'error',
      '@angular-eslint/template/attributes-order': 'error',
      '@angular-eslint/template/prefer-at-empty': 'error',
    },
  },
]);
