# Releasing

The version, the changelog and the release come from the commits on `main`; nothing is written by hand. The jobs are
`release`, `package`, `attach`, `publish` and `site` in [`ci.yml`](../.github/workflows/ci.yml).

**Nothing is released yet.** The first version on npm is 1.0.0, when the viewer is finished (step 18 of the
[plan](wj-pdf-plan.md)). Until then these jobs are skipped: they run only while the variable `RELEASES` of the repository is
`on`. [The first version](#the-first-version) says how to turn them on.

## From a commit to npm

1. A pull request is squash-merged. Its title is a [Conventional Commit](https://www.conventionalcommits.org/).
2. [release-please](https://github.com/googleapis/release-please-action) opens or updates the release pull request: the new
   version in `projects/wj-pdf/package.json`, and `projects/wj-pdf/CHANGELOG.md`. Only commits that touch `projects/wj-pdf` count.
3. Merging that pull request tags `v<version>` and creates the GitHub release. Then the package is built from that commit, if its
   `ci-ok` is green, and attached to the release.
4. `publish` waits for the owner, who is asked by the environment `npm`. Then it publishes the same file on npm.
5. Then the [documentation site](#the-documentation-site) of that tag goes online.

| Title                                           | Version    |
| :---------------------------------------------- | :--------- |
| `fix: ...`, `perf: ...`                         | patch      |
| `feat: ...`                                     | minor      |
| `feat!: ...`, or `BREAKING CHANGE:` in the text | major      |
| `docs`, `test`, `ci`, `chore`, `refactor`       | no release |

`main` takes only pull requests with a green `ci-ok`. CI does not start by itself on the release pull request, because GitHub
starts no workflow for what a workflow opens. Close it and reopen it: CI runs, and it can be merged. Do it again when
release-please updates it.

### A change that breaks

- The title has `!`, and the text of the pull request ends with a `BREAKING CHANGE:` footer, after the line that closes the
  issue. The repository puts that text in the squashed commit, and release-please copies the footer into the changelog.
- The footer is one paragraph of plain text, without a table. It says what to write instead, as pairs: `old` → `new`. It also
  says which uses the compiler does not find.
- After the merge, read the changelog in the release pull request. To correct an entry, add the right message to the text of
  the **merged** pull request, between `BEGIN_COMMIT_OVERRIDE` and `END_COMMIT_OVERRIDE`: release-please reads it the next time it
  runs. Never edit `CHANGELOG.md`.

## The documentation site

<https://wojciechjablonski96.github.io/wj-pdf/>. Until 1.0.0 it is the site of `main`, put online by hand; from then on it is the site
of the last release, so its guides say what the version on npm does. [`site.yml`](../.github/workflows/site.yml) publishes it:

```bash
gh workflow run site.yml --ref main
```

After 1.0.0, start it from a tag (`--ref v1.2.3`) when the site of the last release is missing. Start it from `main` only to
correct a guide, and only while no release pull request is open: otherwise the guides would describe what npm does not have.

GitHub Pages is turned on in the settings of the repository, with GitHub Actions as its source. Its environment, `github-pages`,
takes deployments only from `main` and from tags `v*`.

## The first version

npm trusts a workflow instead of a token ([trusted publishing](https://docs.npmjs.com/trusted-publishers)), but only for a package
that exists. So the first version is published by the same job with a token that lives one day. All of this is for the
owner, and publishing cannot be undone.

1. In the settings of the repository, under Actions, let GitHub Actions create pull requests. Look at the environment `npm`: it must
   **ask for the owner's approval**, let no one skip it, and take deployments from `main` only. Without it, merging the release pull
   request publishes at once.
2. On npmjs.com make a granular token that may publish, with the shortest life there is, and save it as the secret
   `NPM_TOKEN` of the **environment** `npm`, not of the repository.
3. Turn the releases on: `gh variable set RELEASES --body on`. The next push to `main` opens the release pull request, with
   version 1.0.0: `release-as` in [`release-please-config.json`](../release-please-config.json) asks for it.
4. Close and reopen that pull request, wait for `ci-ok`, merge it, and approve the job `publish`.
5. Delete the token on npmjs.com and the secret.
6. In one pull request, remove `release-as` from `release-please-config.json`, or every later version would be 1.0.0 again, and
   the lines of `NODE_AUTH_TOKEN` from the job `publish`, or npm would be given an empty token.
7. Set the trust, with npm 11.15 or later and two-factor authentication:

   ```bash
   npm trust github @wojciechjablonski/pdf-viewer-angular --repo wojciechjablonski96/wj-pdf --file ci.yml --env npm --allow-publish
   ```

   It expires if no version is published through it within two days: do this when a release pull request is ready to be merged.
   If it has expired, remove it and add it again.
8. In the settings of the package on npmjs.com, ask for two-factor authentication and disallow tokens.

- `publish` must run on a GitHub-hosted runner: npm does not accept self-hosted ones.
- Renaming the repository, `ci.yml` or the environment breaks the trust: add it again.

## When something goes wrong

- **`package` or `attach` failed.** The tag and the GitHub release are there, and nothing is on npm. Re-run the failed job, not the
  whole run: `release` would find nothing to do, and skip the rest.
- **`publish` failed.** Fix the cause, then re-run the failed job: it publishes the file that `package` built. The file is also on
  the GitHub release.
- **`site` failed.** The package is already on npm. Re-run the failed job, or publish the site
  [by hand](#the-documentation-site). After a later release do neither for the older one: it would put the older site back.
- **A bad version is out.** A version on npm cannot be replaced. Revert the commit in a pull request titled `fix: ...` and
  release again; `npm deprecate` the bad version.
