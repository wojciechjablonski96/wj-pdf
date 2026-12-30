# wj-pdf

A PDF viewer component for Angular, built on signals. [pdf.js](https://github.com/mozilla/pdf.js) reads and
draws the pages; the DOM and the state are ours, with no iframe. React and Vue are planned on the same engine.

Nothing is published yet. The Angular component shows a document, scrolls, zooms, and lets the reader select and copy the text:

- [How to use it](projects/wj-pdf/README.md), in short
- [The site](projects/wj-pdf-docs/README.md): the guide, with its live examples. `npm ci --prefix projects/wj-pdf-docs` once, then `npm run start:docs`
- [Examples](projects/wj-pdf-examples/src/app): the app that the site shows, with one page for each
- [Plan](docs/wj-pdf-plan.md): design, milestones and steps
- [Spike](docs/analysis/spike): the throwaway prototype behind the numbers in the plan

## Development

Node 24. `npm install`, then see the commands in [CLAUDE.md](CLAUDE.md#commands).

## CI

Jobs run on a self-hosted runner labelled `podman`, the `gh-runner-wj-pdf` container; while it is offline they wait in
the queue. Only the pull requests of Dependabot and from forks run on GitHub-hosted runners. **Before the repository
becomes public, every job must go back to them:** a fork can change the workflow too.

To register the runner again, on a machine with Podman and the `gh-runner` image:

```bash
export RUNNER_TOKEN=$(gh api -X POST repos/wojciechjablonski96/wj-pdf/actions/runners/registration-token -q .token)
podman run -d --name gh-runner-wj-pdf --restart=always --shm-size=1g \
  -e RUNNER_TOKEN -e RUNNER_URL=https://github.com/wojciechjablonski96/wj-pdf \
  -e RUNNER_NAME=wojciech-pc-wj-pdf \
  -v gh-runner-wj-pdf-data:/actions-runner localhost/gh-runner:2.338.0
```

In Git Bash prefix the second command with `MSYS_NO_PATHCONV=1`. Podman's socket is not mounted: no job needs it, and it gives control of the other containers.

## License

[MIT](LICENSE)
