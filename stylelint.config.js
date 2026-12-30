// @ts-check
/** @type {import('stylelint').Config} */
module.exports = {
  extends: ['stylelint-config-standard'],
  // Built files, and the packages of the site.
  ignoreFiles: ['**/{node_modules,dist,.astro}/**', 'projects/wj-pdf-docs/public/**'],
  rules: {
    // Also `--global--name`, for which Angular has no namespace.
    'custom-property-pattern': '^(global--)?[a-z][a-z0-9]*(-[a-z0-9]+)*$',
  },
};
