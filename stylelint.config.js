// @ts-check
/** @type {import('stylelint').Config} */
module.exports = {
  extends: ['stylelint-config-standard'],
  // Built files, and the packages of the site.
  ignoreFiles: ['**/{node_modules,dist,.astro}/**', 'projects/wj-pdf-docs/public/**'],
  // An exception says why, and one that is no longer needed goes away.
  reportNeedlessDisables: true,
  reportInvalidScopeDisables: true,
  reportDescriptionlessDisables: true,
  rules: {
    // Also `--global--name`, for which Angular has no namespace.
    'custom-property-pattern': '^(global--)?[a-z][a-z0-9]*(-[a-z0-9]+)*$',
    'selector-class-pattern': [
      '^[a-z][a-z0-9]*(-[a-z0-9]+)*$',
      { message: 'Expected class selector "%s" to be kebab-case' },
    ],
    // rem for spacing and sizes, also in container queries, and em in media queries: all of it grows with
    // the letters of the reader. px only where a hairline must stay a hairline.
    'unit-disallowed-list': [
      ['px'],
      {
        ignoreProperties: {
          px: ['/^border/', '/^outline/', 'box-shadow', '/^--([a-z]+-)?(edge|ring)$/'],
        },
      },
    ],
  },
  overrides: [
    {
      files: ['**/*.astro'],
      customSyntax: 'postcss-html',
      // The scoped styles of Astro.
      rules: {
        'selector-pseudo-class-no-unknown': [true, { ignorePseudoClasses: ['global'] }],
      },
    },
    {
      // The same rules of structure as in wj-grid.
      files: ['projects/wj-pdf/**/*.css'],
      rules: {
        'max-nesting-depth': [1, { ignoreAtRules: ['media', 'supports', 'container'] }],
        'selector-max-compound-selectors': 3,
        'selector-max-id': 0,
        'selector-no-qualifying-type': true,
      },
    },
  ],
};
