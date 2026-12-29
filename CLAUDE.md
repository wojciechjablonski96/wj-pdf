# wj-pdf

Workspace of the PDF viewer `@wojciechjablonski/pdf-viewer-angular` (`projects/wj-pdf`), on the core of pdf.js.
React and Vue come later, on the same engine.

- `docs/wj-pdf-plan.md`: design decisions (D1 to D14), public API and steps. Step N is issue #N. Cite decisions as `(D4)`.
- `docs/analysis/browsers.md`: what was measured in real browsers, and what was not.
- `docs/analysis/spike/`: a throwaway prototype. Read it for ideas; do not copy it, and do not lint or fix it.
- `projects/wj-pdf/src/core/`: the engine, without any framework. `projects/wj-pdf/src/ng/`: the Angular component.
- `e2e/`: contract tests, the same for every framework, against hosts built from the packed library.

## Commands

| Command                                       | What it does                                                       |
| :-------------------------------------------- | :----------------------------------------------------------------- |
| `npm run lint`, `npm run format:check`        | ESLint, Stylelint, types of the contract tests; Prettier           |
| `npm test -- --watch=false`                   | Unit tests, in Chromium. One file: `--include='**/viewer.spec.ts'` |
| `npm run test:scripts`                        | Tests of the lint rules and of the generated documents             |
| `npm run build:host`                          | Builds and packs the library, then builds the host with it         |
| `npm run fixtures`                            | Writes the test documents in `e2e/fixtures/generated/`             |
| `npm run test:contract -- --project=chromium` | Contract tests; run `build:host` first                             |
| `npm run bench`                               | Compares with ng2-pdf-viewer, by hand only; run `fixtures` first   |
| `npm run api:pdf`                             | Updates the report of the public API, `projects/wj-pdf/etc/`       |

Playwright's Firefox and WebKit are not signed, and Windows Smart App Control blocks them: do not work around it. CI runs
the three browsers on Linux.

## Rules

- `core/` imports no framework, not even a type, except in `core/signals.ts` (D2, D3).
- The library depends on Angular, `pdfjs-dist` and `tslib` only.
- Only the core API of pdf.js is used, not its viewer (D1). No iframe.
- A change of the public API updates its report.
- One component, one class for each file; templates and styles in their own files. No Angular suffixes in names.
- An exception to a lint rule is one line, with the reason after `--`.
- Documentation, code and commits are in English.

## Workflow

- One GitHub issue per branch, `<issue>-<short-slug>` off `main`, and a pull request with `Closes #<issue>`, or
  `Part of #<issue>` when something is missing.
- Commits and titles are Conventional Commits. Pull requests are squash-merged.
- Merging needs `ci-ok` green, SonarQube included. GitHub does not enforce it while the repository is private: check it by hand.
- release-please will write the version and the changelog from step 11: never edit them by hand. Publishing on npm is for good:
  only when the owner asks.

## Analysis with egm, implementation with ecc

`.claude/settings.json` enables both plugins. This file wins where they differ.

1. **Analysis of a feature: egm, before any code.** Write the analysis in `docs/analysis/<issue>-<short-slug>.md`, have it
   reviewed by `egm:egm-synthesizer`, and correct it. Only the owner can start the `/egm:*` skills. Decisions go in the plan.
2. **Implementation: the pipeline of ecc that fits the work.**

   | Work                              | Skill                     |
   | :-------------------------------- | :------------------------ |
   | A new feature, a step of the plan | `ecc:orch-add-feature`    |
   | Something that works must change  | `ecc:orch-change-feature` |
   | A defect: first a test that fails | `ecc:orch-fix-defect`     |
   | Same behaviour, better structure  | `ecc:orch-refine-code`    |

   Each one stops twice for the owner: after the plan, and before the commit. The review is by `ecc:code-reviewer` and
   `ecc:typescript-reviewer`; fix what is CRITICAL or HIGH before the commit.

If a plugin is not loaded, say so before starting: do not replace it in silence.
