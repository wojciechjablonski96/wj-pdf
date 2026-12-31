# Contributing to wj-pdf

Thank you for your help. A good report of a problem is worth as much as code.

## Ask, report, propose

- **A question:** [Discussions](https://github.com/wojciechjablonski96/wj-pdf/discussions/categories/q-a).
  Look first in the [guides](https://wojciechjablonski96.github.io/wj-pdf/).
- **A bug or an idea:** [open an issue](https://github.com/wojciechjablonski96/wj-pdf/issues/new/choose).
  The form asks for what is needed to work on it.
- **A vulnerability:** never in public. See [SECURITY.md](SECURITY.md).

The [plan](docs/wj-pdf-plan.md) says what comes next.

## Change the code

1. **Start from an issue.** For a small fix, open the pull request at once. For a feature or a change of the
   public API, wait for an answer in the issue before you write code: it needs an
   [analysis](docs/analysis) first, and may not fit the viewer.
2. **Set up** the repository: Node 24, `npm ci`, then `npx playwright install chromium`, because the unit tests
   run in a browser. [CLAUDE.md](CLAUDE.md#commands) lists every command and says where the code is.
3. **Write the test first.** A fix starts from a test that fails without it. What a reader sees or does also needs
   a contract test, in `e2e/contract/`: it runs against an app built with the packed library.
4. **Update what describes it:** for a feature, a guide and a live example; for a change of the public API, its
   report (`npm run api:pdf`) and the reference of the site.
5. **Check it,** as CI does:

   ```bash
   npm run lint
   npm run format:check
   npm test -- --watch=false
   npm run test:scripts
   npm run fixtures
   npm run build:host
   npm run test:contract -- --project=chromium
   ```

   When the public API changes, `npm run api:pdf` updates its report. When a guide or an example changes, run
   `npm run build:docs` and `npm run test:examples -- --project=chromium`.

Five rules have no exception:

- The library depends only on Angular (`core`, `common`), `pdfjs-dist` and `tslib`.
- `projects/wj-pdf/src/core/` imports no framework, except in `signals.ts`: React and Vue will use it too.
- No code or text comes from another viewer, and nothing from the viewer that pdf.js ships.
- Sizes are in `rem`, so that the viewer grows with the letters of the reader. `px` is only for thin lines, such as
  borders and shadows, and for what is measured on the page of the PDF. Stylelint checks it.
- What the mouse does, the keyboard does too. Drawing a line is the one thing that needs a pointer.

## Open the pull request

- Its **title** is a [Conventional Commit](https://www.conventionalcommits.org/), such as
  `fix: the search bar closes with Escape`. It becomes an entry of the changelog, and decides
  [the next version](docs/releasing.md#from-a-commit-to-npm).
- Its **text** becomes the message of the commit on `main`. Say what changes and why, and close the issue
  with `Closes #123`. Never write the version or `CHANGELOG.md` by hand.
- It is merged when the check `ci-ok` is green and the review is done. The analysis of SonarQube does not run on
  a pull request from a fork: its absence is not an error of yours.

## Sign your commits off

Contributions are under the [MIT licence](LICENSE) of the project. There is no agreement to sign. Instead, a
`Signed-off-by` line in each commit says that you wrote the code, or may give it, in the words of the
[Developer Certificate of Origin](https://developercertificate.org/). Git adds the line:

```bash
git commit -s
```

If you use an AI tool, you answer for its output as for your own code: read it, understand it and test it.
