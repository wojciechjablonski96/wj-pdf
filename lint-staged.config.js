// @ts-check
// Pre-commit checks on the staged files (.husky/pre-commit). Checks only: nothing is
// rewritten behind the author's back; `npm run format` and `npx eslint --fix` fix what they report.
/** @type {import('lint-staged').Configuration} */
module.exports = {
  '*.{ts,html,css,scss,js,mjs,json}': 'prettier --check',
  '*.{ts,html}': 'eslint --max-warnings 0 --no-warn-ignored',
  '*.{css,scss,astro}': 'stylelint',
};
