# Documentation site and release 0.1

**Two later decisions of the owner change this document.** On 2026-12-30: nothing goes on npm until the viewer is finished. On 2026-12-31: the
repository and the site are public now, and the first version is 1.0.0. So parts 1 to 5 are done now, and parts 6 and 7 come after step 18 of the plan.
Where this document says 0.1, read 1.0.0. S7 is replaced by [Releasing](../releasing.md#the-first-version): a token is used
once, for one day. The jobs of S6 are written in part 4, and stay off until the variable `RELEASES` is `on`; building and attaching the package are
jobs of their own, so that no code of a dependency runs where `main` can be written.

Status: approved by the owner on 2026-12-30, with the six choices at the end. Issue #11, step 11 of [the plan](../wj-pdf-plan.md). D1 to D18 are decisions of the
plan, S1 to S9 those of this document. Reviewed with egm and corrected.

## Problem

The viewer works and is tested, but nobody can install it: it is not on npm, the repository is private, and the guide is one long README
without a running example. Version 0.1 needs a place to read and try, a way to release that does not depend on memory, and a first
publication, which npm does not let us take back.

## Goals and non-goals

- A developer who follows only the install page sees a PDF in a new Angular app, with no error in the console.
- Each guide leads to an example that runs, and shows the code that runs.
- A merge of the release pull request puts the package on npm and the site online, with no password or token kept anywhere.
- We learn within a week that a new pdf.js breaks the viewer.
- Not here: search, outline, thumbnails (0.2); notes (0.3); pages for React and Vue; a site in more than one language; the documentation
  of old versions; a beta channel, as wj-grid has.

## What is there today

Checked on 2026-12-30.

| Subject              | State                                                                                                                 |
| :------------------- | :-------------------------------------------------------------------------------------------------------------------- |
| Guide                | `projects/wj-pdf/README.md`, 363 lines, complete, "not on npm yet"                                                    |
| New app              | Angular 22, README only, package from its `.tgz`: installs, builds and shows a PDF. One defect, S3                    |
| npm                  | The name is free. `@wojciechjablonski/grid-angular`, of the same owner, is released by its CI                         |
| Repository           | Private. No Pages, no protection of `main`, no Dependabot file, no release job                                        |
| release-please       | Configured in step 2, manifest at `0.0.0`, never run                                                                  |
| CI                   | On a container of the owner. The README says that it must go back to GitHub's machines before the repository is public |
| History              | 49 commits. A search for the usual forms of tokens and keys, finds none. The README names the owner's runner and computer |
| Real iPhone, Android | Not tried (#1). By the plan, 0.1 is not released before the iPhone is                                                 |

The sister repository, [wj-grid](https://github.com/wojciechjablonski96/wj-grid), has solved most of this: a site with Astro and Starlight
on GitHub Pages, an app of examples, and a release by CI. We take what it does unless a line below says otherwise.

## Decisions

### S1. The repository becomes public before the release

| Needs                                                 | Public | Private, free plan                         |
| :---------------------------------------------------- | :----- | :----------------------------------------- |
| [GitHub Pages](https://docs.github.com/en/repositories/creating-and-managing-repositories/about-repositories) | yes    | no                                         |
| [Provenance](https://docs.npmjs.com/generating-provenance-statements/) on npm: proof of the commit it is built from | yes    | no                                         |
| Links from the guide to issues and code               | work   | 404 for everyone else                      |
| `ci-ok` required by GitHub before a merge             | yes    | by hand, as today                          |
| CI on the owner's container                           | no: a fork could run its code there | yes |

The package on npm is public in any case, and its code can be read there. Going public also shows the issues, the pull requests, and the
[history and logs of all past CI runs](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility).
A paid plan of GitHub gives Pages to a private repository, but not provenance.

**The order matters: the runner on the owner's computer goes away before, not after.** A fork can change the workflow and ask for that runner,
also when our own jobs no longer use it, and GitHub says that self-hosted runners
[should almost never be used for public repositories](https://docs.github.com/en/actions/reference/security/secure-use). So:

1. All jobs on machines of GitHub: `ubuntu-24.04` for the ones with a browser, because the tests of WebKit and Firefox fail
   on 26.04 (another build of WebKit, other fonts), and `ubuntu-latest` for the others. GitHub did not start them while the repository was private, because of the billing of the account: that pull
   request became green, and was merged, only after step 4.
2. The runner is removed from GitHub, and its container from the computer, by the owner. The part of the README about it goes away.
3. A search for secrets in the whole history with a tool made for it; a look at the logs, and the runs that say too much are deleted; a new
   token for SonarQube.
4. Public.
5. Secret scanning, push protection, private reports of vulnerabilities, and a rule on `main` that requires `ci-ok`. CI of a pull request from
   outside waits for the owner's yes. A squash takes title and text from the pull request. Discussions are on, for the questions. The environment `npm`
   asks for the owner, and takes `main` only.
6. Pages, with GitHub Actions as its source; its environment takes `main` and the tags `v*`.

SonarQube stays: wj-grid is public, runs on `ubuntu-latest`, and reaches the same server. A pull request from a fork does not get the token and
skips the analysis, as now. A `SECURITY.md` says how to report a defect: the library opens files of strangers.

### S2. The site: Astro and Starlight, in `projects/wj-pdf-docs/`

As wj-grid: its own `package.json` and lock file, so that the tools of the site are not among those of the library; nothing loaded from another
host; relative links; the address in one file (`https://wojciechjablonski96.github.io/wj-pdf/`). From 0.1.0 the
site describes the last release, not `main`; until then it comes from `main`, started by hand, and says that the package is not on npm.

| Group     | Pages                                                                                        | Examples                             |
| :-------- | :------------------------------------------------------------------------------------------- | :----------------------------------- |
| Start     | What it is; install; Content Security Policy; limits; versions and stability                 | `basic`                              |
| Document  | Address, headers and bytes; password; errors, and opening again; download                    | `bytes`, `password`, `errors`, `toolbar` |
| Reading   | Page, zoom and rotation; links, selecting and copying; the place found again                 | `basic`, `place`                     |
| Toolbar   | The ready one, with its options and texts; one of your own                                   | `toolbar`, `own-toolbar`             |
| Look      | Properties, dark, Material                                                                   | `look`; for Material a picture       |
| Reference | One page: components, functions, types                                                       | none                                 |

The text comes from the README, which becomes short: what it is, install, one example, a link to the site. Two complete guides would drift
apart, and the README on npm changes only with a release.

**The reference is written by hand and checked by a script.** wj-grid makes it from the API model with about 350 lines of scripts and more than
200 of tests, for a much larger API. Here there are 2 components, 1 function, 1 constant and 13 types. The page has a section for each export, and
the script fails when a member that is in `etc/wj-pdf.api.md` is not named in the section of its export: `page` and `zoom` are in several.
It does not see a wrong description: that is for the review. The check of links and of other hosts is copied from wj-grid.

The table of the properties of the look moves from the README to its page, and `scripts/look.test.mjs`, which compares it with the stylesheets,
follows it.

### S3. The install page repairs what the README misses

`ng build` puts the critical CSS in the page, with an inline script that loads the rest. The policy that we recommend blocks that script:
there is an error in the console, and the global stylesheet is never applied. Tried and working, in the production options of `angular.json`:

```json
"optimization": { "scripts": true, "styles": { "minify": true, "inlineCritical": false }, "fonts": true }
```

It goes in the page about the policy, and in the README at once, with the examples (part 2). The host of the contract tests missed it because
its stylesheet is not in the page: the examples have a global one, and a test sees that it is applied. The nonce of Angular is still not tried, and
the page says so.

**Two more corrections.** `npm install … pdfjs-dist` takes the newest major: when 7 comes out, npm refuses it, because the library asks for 6. The
command becomes `pdfjs-dist@6`. And `assets: '/pdfjs/'` is wrong for an app served in a folder: there it is `'pdfjs/'`, which follows the
`<base>` of the page.

**The code in the pages is the code that runs.** The pages show the files of the examples, and also the two parts of `angular.json`, the assets
and the optimization, taken from the real file.

### S4. The examples are one app, tested as it is served

`projects/wj-pdf-examples/`: one folder and one address (`#/basic`) for each example, built into the site, and shown in the pages in a frame of
the same origin with the source beside it. The frames load only when they come near the window: each has a viewer and its workers.

| Example          | Shows                                                                                                  |
| :--------------- | :----------------------------------------------------------------------------------------------------- |
| `basic`          | An address, `page` and `zoom`                                                                          |
| `toolbar`        | The toolbar, with switches for its commands, the language, and opening a file of the reader            |
| `own-toolbar`    | Buttons made with the public API only                                                                  |
| `password`       | `(passwordRequired)`, also after a wrong one                                                           |
| `bytes`          | A `Uint8Array` that a service has fetched, and in the text the same with `headers`                     |
| `errors`         | `(failed)`, a message by `kind`, and opening again                                                     |
| `place`          | `page`, `zoom` and `rotation` kept in `localStorage`, and found at the next visit                      |
| `look`           | The properties, light and dark                                                                         |

`errors` and `look` are not in the issue: they are the two parts of the guide that are hardest to understand without seeing them.

- **They use the packed library**, like the hosts of the contract tests: a file missing from the package breaks our site first.
  `scripts/install-packed.mjs` learns their folder.
- **They have our policy**, in a `<meta>`: GitHub Pages cannot send headers. It covers the page, not the workers, whose
  policy comes with their own file: the contract tests, whose server sends it with every file, cover those.
- **Two documents, both ours and in the repository:** `encrypted.pdf`, which is there, and a new one of about 20 pages, with links, a table of
  contents and a landscape page, printed with Chromium as those of step 8. Under 500 kB. No document of others, no licence to follow.
- **They run in any folder**: `<base href="./">`, `assets: 'pdfjs/'` and relative addresses of the documents, as in wj-grid.
- **The test runs on what is built**, in the three browsers, with Playwright: each example draws page 1, has no error in the console, and asks
  nothing of another host. `errors` is the exception to the second: the browser itself writes a 404 there, and only that one is allowed. A unit
  test would see neither the policy, nor the workers, nor the addresses in a folder. It has a configuration and a small server of its own,
  with a base path and without our header, which would block the scripts of the pages of Starlight. In part 2 it opens the examples alone; from
  part 3, the same examples in the built site, under `/wj-pdf/`. It is a job of its own in CI, and `ci-ok` waits for it.

### S5. A new pdf.js is tried by Dependabot, not by a job of ours

The plan asks for a weekly job, `pdfjs-latest.yml`. Dependabot, which we need anyway and wj-grid has, does the same without code of ours: every
week it looks for a new `pdfjs-dist`, and opens a pull request with it, on which the whole CI runs in three browsers.

| Subject            | Weekly job                                             | Dependabot                                              |
| :----------------- | :----------------------------------------------------- | :------------------------------------------------------ |
| Code to keep       | a workflow, a script that opens an issue               | a few lines of configuration                            |
| When it breaks     | a red run, that someone must notice                    | a red pull request, open until someone decides          |
| When it works      | nothing changes, and we still develop on the old one   | one merge, and we are on the new one                    |
| A new major        | tried                                                  | tried, but green is not enough: see below               |

`pdfjs-dist` goes alone, not in a group, so that a red check has one possible cause. Angular goes in one group, as in wj-grid. The other
packages, the site and the actions of the workflows are updated weekly too, with the groups of wj-grid and one for Playwright. The limit of open pull
requests is raised, so that those of the tools do not keep out that of pdf.js. When the notes of 0.3 depend on plain data that pdf.js does not promise, their contract tests run here too.

Two things that this changes, and their answers:

- **The oldest pdf.js that we accept is no longer the one we develop with.** Today both are 6.5.438. The peer range stays `^6.5.438`, or users
  would have to update with us, so a job runs the contract tests with 6.5.438 too, in Chromium.
- **A new major can be green and still wrong.** The range is in `projects/wj-pdf/package.json`, which Dependabot is not told to watch, and our hosts
  install without looking at it. A major is taken by hand: range, install command and pages together.

### S6. Releases: release-please and trusted publishing, as in wj-grid

After `ci-ok`, only on `main`: `release` opens or updates the release pull request, and when that is merged tags, builds from the tag and attaches
the `.tgz`; `publish` puts that same file on npm; `site` publishes the site of that tag. No token is stored: npm trusts `ci.yml` of this
repository ([trusted publishing](https://docs.npmjs.com/trusted-publishers)). `publish`, and the last job of the site, install and build nothing, so no
other code runs where the permission to publish is. `docs/releasing.md` says all this, and what to do when a job fails.

- **A release must not be stopped halfway.** Today a second push to `main` cancels the CI of the first. Between the tag and npm that would leave a
  version that no later run publishes. As in wj-grid, each push to `main` gets a group of its own, and `release` runs one at a time.
- **These jobs arrive last** (part 7). Before `v0.0.1` exists they would propose 1.0.0 at every push, or fail because Actions may not open pull
  requests. The workflow of the site is separate, `site.yml`, can be started by hand, and comes before.

Two settings of GitHub are needed: Actions may open pull requests, and a squash takes title and text from the pull request, so that a
`BREAKING CHANGE:` footer reaches the changelog. CI does not start by itself on the release pull request: it is closed and opened again.

### S7. The first publication is a 0.0.1 by hand, and 0.1.0 comes from CI

**Replaced on 2026-12-31.** There is no 0.0.1: CI publishes 1.0.0 itself, once, with a token that lives one day, and with provenance. The trust is set
after it, for the version that follows. What is below is the reasoning of the first plan.

npm accepts the trust only for a package that exists, and drops it when nothing is published through it within
[two days](https://docs.npmjs.com/trusted-publishers).

| Way                                     | For                                          | Against                                                                    |
| :-------------------------------------- | :------------------------------------------- | :------------------------------------------------------------------------- |
| **0.0.1 by hand, then 0.1.0 by CI**     | 0.1.0 has provenance, and proves the release jobs | A 0.0.1 stays on npm for good. It is a working version, marked as deprecated |
| 0.1.0 by hand                           | One version less                             | The version we announce has no provenance; the trust needs a 0.1.1 in two days |

wj-grid did the first. With the manifest at `0.0.0` and no release, release-please would propose **1.0.0** (read in its code, version 17.13.1). The
order, in which the two days start only when all the rest is ready:

1. A `chore:` pull request writes 0.0.1 in `package.json` and in the manifest. It is the only time that the version is written by hand, against the
   rule of `CLAUDE.md`: release-please cannot start otherwise.
2. The owner publishes 0.0.1 from a clean folder of that commit, and `v0.0.1` is created on it.
3. Actions may open pull requests. A `feat:` pull request adds the release jobs and the `homepage` of the package, and takes "not on npm yet" out of the
   READMEs and of the install page. Its message ends with one `feat:` line for each thing the viewer does:
   [each becomes a line of the changelog](https://github.com/googleapis/release-please), which would otherwise be almost empty.
4. release-please opens the pull request of 0.1.0. It is closed and opened again, and becomes green.
5. The owner sets the trust, and the pull request is merged at once.
6. We look at npm, the provenance and the site, and make a new app from npm.
7. The owner deprecates 0.0.1, asks for two-factor authentication on the package, and disallows tokens.

### S8. Before 0.1.0: the phone, and what is small and open

- **The iPhone (#1) still blocks the release.** Two trials, with different questions:
  - *The numbers of step 1*, with the measuring page of the spike, on the local network, as [browsers.md](browsers.md#what-is-missing) says. They
    settle what is a guess for Safari today: the largest canvas, the render worker, the build of pdf.js.
  - *The use*, on the site: `basic`, `toolbar`, `password` and `place`. Read, zoom with the fingers, turn the phone, select, follow a link; then
    `heavy.pdf` of our tests, 40.8 MB, sent to the phone before and opened with "Open a file".

  It fails with a crash, a tab that reloads by itself, a page that stays blank, or a number over the limits of step 1. If the package changes
  after it, the second trial is done again. Android the same way, not blocking: #1 stays open until then.
- **#38, errors and images.** Its first point, addresses with a token in the messages of errors, changes what `WjPdfError` says: cheaper before the
  first release than after. The limit on the size of images protects the memory of the reader from a hostile file. Both go before 0.1.0.
- **#31, gaps of CI and lint** is in the milestone of 0.1 and touches the same file as S6: it goes with it. For
  example, today CI is green without SonarQube when its token is missing.
- Not blocking: #36, the workers of pdf.js that stay in memory when a document is closed after its worker has died; #47, a canvas shown at
  almost, and not exactly, its own pixels, so that the text can be a little less sharp. The first goes in the limits.

### S9. The limits are on one page

Each with what the reader or the developer sees, and what to do:

- a selection keeps 50 pages, and the copied text ends there (D10); `Ctrl` and `A` takes only the mounted pages; the text is copied plain;
- the browser prints only the mounted pages: offer the download;
- forms are shown but cannot be filled in; scripts and links that give commands do not run (D15);
- no search, outline or thumbnails yet, and what is planned;
- a download needs about three times the size of the file in memory;
- `page` can stop before the last with `'page-fit'` and short pages at the end;
- one `src` for one document: how to open it again;
- the policy needs `'unsafe-inline'` for the styles;
- a file made to do harm can use about 1 GB for its links; workers can stay after a crash (#36);
- no full screen on an iPhone;
- which browsers are tested, by CI and by hand, and what was never tried.

## Work

| Part                          | What                                                                                              | Issue            |
| :---------------------------- | :------------------------------------------------------------------------------------------------ | :--------------- |
| 1. Hardening                  | #38, through `ecc:orch-fix-defect`                                                                | Closes #38       |
| 2. Examples                   | The app of S4, its document, its tests; the corrections of S3 in the README; the plan             | Part of #11      |
| 3. Site                       | The pages, the scripts that check them, the short README, the site built in CI                    | Part of #11      |
| 4. Before going public        | `site.yml`, Dependabot, the job with the oldest pdf.js, `SECURITY.md`, `docs/releasing.md`, #31; last, the jobs on GitHub's machines | Part of #11, closes #31 |
| 5. Public, site online        | The list of S1; then the site from `main`, by hand                                                | Part of #11      |
| 6. Trial on the iPhone        | The owner, with the list of S8                                                                    | Part of #1       |
| 7. 0.0.1, then 0.1.0          | The list of S7                                                                                    | Closes #11       |

Each part also corrects what it makes false: the weekly job and the private repository in the plan, the folders in
`sonar-project.properties`, the CI section of the README. `CLAUDE.md` still says "D1 to D16" and that GitHub does not enforce `ci-ok`: it is the
owner's file, and the new text is proposed in part 5.

Parts 1 to 4 need nothing public. **Part 5 needs a yes of its own, and part 7 two**, one for 0.0.1 and one for 0.1.0: going public and publishing
cannot really be undone. A yes to this document approves the plan, not these.
The site is shown to the owner on a local address before part 3 is merged.

## Tests

- Each example, in the three browsers, on the built site (S4).
- The scripts of S2 have tests of their own: a member missing from the section of its export, a dead link, a file from another host.
- The contract tests with the oldest pdf.js that we accept (S5).
- By hand, before 0.0.1 and after 0.1.0: a new Angular app that follows only the install page, the second time from npm.
- The release jobs run for the first time with 0.1.0. A dry run cannot prove the trust: npm does not check it when it is saved.

## Risks

| Risk                                                            | Answer                                                                                                    |
| :-------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------- |
| The trust does not work, or the run is stopped: a tag, and nothing on npm | `publish` can be started again alone. The file is on the GitHub release, and can be published by hand     |
| A bad version is out                                            | It cannot be replaced: `npm deprecate` it, and release a correction                                       |
| Something private is in the logs or in the history              | Looked for in the list of S1, before it is public. GitHub masks the secrets of CI in the logs             |
| The iPhone shows a defect that takes long                       | The site stays online with "not on npm yet", and the release waits                                        |
| CI on GitHub's machines is slower than on the container         | Accepted: free for a public repository. wj-grid keeps the browsers in a cache                             |
| A viewer in each page makes the site heavy                      | A frame loads when it is near the window. The files of pdf.js are 5.3 MB, of which a page takes only its own |

## Choices of the owner

Approved on 2026-12-30, as they are written here.

1. **Public repository**, before the release, in the order of S1. Issues, pull requests and old logs become visible too. The other way is a
   paid plan of GitHub: the site works, there is no provenance, and the links to code and issues lead nowhere.
2. **The site** in the style of that of wj-grid, on GitHub Pages, with the eight examples of S4 (S2, S4).
3. **Dependabot instead of the weekly job** of the plan, with one more CI job for the oldest pdf.js that we accept (S5).
4. **0.0.1 by hand, then 0.1.0 by CI**, with the version written by hand that one time (S7).
5. **#38 and #31 before 0.1.0**: tokens in error messages and enormous images; gaps in CI and lint (S8).
6. **The iPhone still blocks 0.1** (S8). The other way is to release, and write that it was not tried.
