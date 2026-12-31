# wj-pdf-docs

## Overview

The guide of `wj-pdf` (#11): Markdown pages made into a static site by [Starlight](https://starlight.astro.build), with the live
examples of [`wj-pdf-examples`](../wj-pdf-examples/src/app). It is at
<https://wojciechjablonski96.github.io/wj-pdf/>; [Releasing](../../docs/releasing.md#the-documentation-site) says how it gets there.

A package of its own, with its own lock file: the workspace does not install it.

## Running

Once: `npm ci --prefix projects/wj-pdf-docs`.

- `npm run start:docs`: the site on `http://localhost:4321/wj-pdf/`, made again at every change of a page or an example. The search works
  only in the built site.
- `npm run build:docs`: the examples, the site in `dist/`, a check of its links and of what it loads (`scripts/check-docs.mjs`), and one of
  the reference (`scripts/check-reference.mjs`).
- `npm run test:examples`: the tests of the built site and of its examples, in the browsers.

## The look

- `src/styles/site.css` has the colours and the widths. The colours follow those of the viewer (`projects/wj-pdf/src/core/viewer.css` and
  `toolbar.css`): when they change there, change them here.
- `public/favicon.svg` is the mark, in the header too.
- The typeface is Hanken Grotesk, from its npm package; its licence is in `public/licenses/`.
- `src/assets/material.png` is the `toolbar` example with the theme file and the first colours of Material 3, light and dark. Nothing
  notices an old one: draw it again when the toolbar or the theme changes.

## Writing a page

1. A file in `src/content/docs/`, and its place in the sidebar (`astro.config.mjs`).
2. `<Example name="basic" title="…" height={36} />` shows an example and its files. `name` is its folder; `title` names the frame for screen
   readers; `height` is in rem. One for each page: each is a running application. `bare` leaves out its files, for the first page.
3. Say only what the code does and what was tried.

A link to another page is `../../` and then its address from the root of the site, such as `../../start/limits/`. It works under any path; one
that begins with `/` leaves the site, and `build:docs` refuses it.

## The reference

`src/content/docs/reference.md` is written by hand. `build:docs` compares it with the report of the public API
(`projects/wj-pdf/etc/wj-pdf.api.md`): a `###` heading for each export, and a row for each member or value.
What a row says is for the review.

## Invariants

- Nothing is loaded from another host: no fonts, no analytics, no cookies. `build:docs` checks the pages and the stylesheets.
- The code beside an example is the file that runs, and the parts of `angular.json` and the policy are read from the examples.
