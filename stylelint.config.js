// @ts-check
/** @type {import('stylelint').Config} */
module.exports = {
  extends: ['stylelint-config-standard'],
  rules: {
    // Also `--global--name`, for which Angular has no namespace.
    'custom-property-pattern': '^(global--)?[a-z][a-z0-9]*(-[a-z0-9]+)*$',
  },
};
