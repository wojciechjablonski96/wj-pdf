// Checks the built documentation of wj-pdf: every link and every anchor inside the
// site leads somewhere, and every example a page frames exists. Nothing is loaded from another
// host, and the picture for shared links, if a page has one, is there.
import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BASE, SITE } from '../projects/wj-pdf-docs/address.mjs';

const ID = /\sid="([^"]*)"/g;
/** A tag with its attributes. The code a page shows has `&lt;` there, so it is none. */
const TAG = /<([a-z][\w-]*)\s((?:"[^"]*"|[^">])*)>/gi;
/** The value of `rel` in the links that load nothing. */
const LOADS_NOTHING = /^(?:canonical|alternate|sitemap)$/;
/** What a stylesheet loads: `url(…)`, also after `@import`, or `@import "…"`. */
const STYLE_ADDRESS = /(?:\burl\(|@import(?!\s*url\())\s*["']?([^"')\s]+)/gi;
/** The styles inside a page. */
const STYLES = /<style[^>]*>(.*?)<\/style>/gis;
const ANOTHER_HOST = /^(?:https?:)?\/\//i;
const EXAMPLE = /\/examples\/index\.html#\/([^"?]*)$/;
/** The examples are an application: its own pages are not those of the site. */
const EXAMPLES_FOLDER = 'examples/';

/** The files of the site, as paths with `/`: names count with their case, as on a server. */
const filesOf = (site) =>
  new Set(
    readdirSync(site, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name).slice(join(site, '/').length))
      .map((path) => path.replaceAll('\\', '/')),
  );

const pagesOf = (files) =>
  [...files].filter((file) => file.endsWith('.html') && !file.startsWith(EXAMPLES_FOLDER));

const matchesIn = (html, pattern) => [...html.matchAll(pattern)].map(([, value]) => value);

const unescaped = (value) => value.replaceAll('&amp;', '&').replaceAll(/&#(?:38|x26);/g, '&');
/** An address in a `style` attribute has its quotes written so. */
const withoutQuotes = (style) => style.replaceAll(/&(?:quot|apos|#34|#39|#x22|#x27);/gi, '');

/** The path a link asks for, from the root of the site; as it is written when it is not valid. */
function decoded(path) {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/** The file that a site under `base` serves for the link of a page, or undefined. */
function servedFile(files, page, address, base) {
  if (address === '') {
    return page;
  }
  const root = `${base}/`;
  const folder = address.startsWith('/') ? '/' : posix.join(root, posix.dirname(page));
  const path = posix.join(folder, decoded(address));
  if (!path.startsWith(root)) {
    return undefined;
  }
  const file = path.slice(root.length);
  return [file, posix.join(file, 'index.html')].find((candidate) => files.has(candidate));
}

const attributeOf = (attributes, name) =>
  new RegExp(String.raw`(?:^|\s)${name}="([^"]*)"`).exec(attributes)?.[1];

const tagsOf = (html) =>
  [...html.matchAll(TAG)].map(([, name, attributes]) => ({
    name: name.toLowerCase(),
    valueOf: (attribute) => attributeOf(attributes, attribute),
  }));

const loadedByStyles = (css) => matchesIn(css, STYLE_ADDRESS);

/** The addresses in a `srcset`: each is followed by a width or a density. */
const addressesIn = (srcset = '') => srcset.split(/,\s+/).map((one) => one.trim().split(/\s/)[0]);

const hrefsOf = (tag) => [tag.valueOf('href'), tag.valueOf('xlink:href')];

/** The files in the attributes of a tag, but for those in `href`. */
const filesInTag = (tag) => [
  ...['src', 'poster', 'data'].map((name) => tag.valueOf(name)),
  ...['srcset', 'imagesrcset'].flatMap((name) => addressesIn(tag.valueOf(name))),
];

const loadedByTag = (tag) => {
  const isLoadingLink = tag.name === 'link' && !LOADS_NOTHING.test(tag.valueOf('rel'));
  const isLoadingHref = isLoadingLink || ['image', 'use'].includes(tag.name);
  return [
    ...filesInTag(tag),
    ...(isLoadingHref ? hrefsOf(tag) : []),
    ...loadedByStyles(withoutQuotes(tag.valueOf('style') ?? '')),
  ].filter(Boolean);
};

/** The addresses that a page loads by itself: not those a reader follows. */
const loadedByPage = (html) => [
  ...tagsOf(html).flatMap(loadedByTag),
  ...matchesIn(html, STYLES).flatMap(loadedByStyles),
];

/** One line for each address that a file, a page or a stylesheet, loads from another host. */
const loadsFromElsewhere = (file, content) =>
  (file.endsWith('.css') ? loadedByStyles(content) : loadedByPage(content))
    .filter((address) => ANOTHER_HOST.test(address))
    .map((address) => `${file} loads ${address}, from another host`);

const pictureOf = (html) =>
  tagsOf(html)
    .find((tag) => tag.name === 'meta' && tag.valueOf('property') === 'og:image')
    ?.valueOf('content');

/**
 * What is wrong in the site built in `site`, one line each; `examples` are the names there are, `base`
 * is the path the site is served under, and `origin` the scheme and host.
 */
export function problemsIn(site, examples, base = '', origin = '') {
  const files = filesOf(site);
  const read = (file) => readFileSync(join(site, file), 'utf8');

  function problemOf(page, link) {
    const example = EXAMPLE.exec(link)?.[1];
    if (example !== undefined && !examples.includes(example)) {
      return 'is no example';
    }
    const [address, anchor] = link.split('#');
    const file = servedFile(files, page, address.split('?')[0], base);
    if (!file) {
      return 'leads to no page';
    }
    const isPartOfPage = Boolean(anchor) && example === undefined && file.endsWith('.html');
    return isPartOfPage && !matchesIn(read(file), ID).includes(decoded(anchor))
      ? 'leads to no part of the page'
      : undefined;
  }

  function linkProblems(page, html) {
    const links = tagsOf(html)
      .flatMap((tag) => [...hrefsOf(tag), ...filesInTag(tag).filter(Boolean)])
      .filter((link) => link !== undefined)
      .map(unescaped)
      .filter((link) => !/^([a-z]+:|\/\/)/i.test(link));
    return [...new Set(links)]
      .map((link) => ({ link, problem: problemOf(page, link) }))
      .filter(({ problem }) => problem)
      .map(({ link, problem }) => `${page}: ${link} ${problem}`);
  }

  function pictureProblems(page, html) {
    const picture = pictureOf(html);
    const root = `${origin}${base}/`;
    const isThere =
      picture === undefined || (picture.startsWith(root) && files.has(picture.slice(root.length)));
    return isThere ? [] : [`${page} has the picture ${picture}, which is not a file of the site`];
  }

  const inPages = pagesOf(files).flatMap((page) => {
    const html = read(page);
    return [...linkProblems(page, html), ...pictureProblems(page, html)];
  });
  const loaded = [...files]
    .filter((file) => /\.(?:html|css)$/.test(file))
    .flatMap((file) => loadsFromElsewhere(file, read(file)));
  return [...inPages, ...loaded];
}

/** The names of the examples, from the routes of their app: another name would show the list of them. */
export const exampleNames = (routes) => matchesIn(routes, /\bpath: '([\w-]+)'/g);

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const projects = join(dirname(fileURLToPath(import.meta.url)), '..', 'projects');
  const site = join(projects, 'wj-pdf-docs', 'dist');
  const examples = exampleNames(
    readFileSync(join(projects, 'wj-pdf-examples', 'src', 'app', 'routes.ts'), 'utf8'),
  );
  const problems = problemsIn(site, examples, BASE, SITE);
  console.log(
    problems.join('\n') || `The ${pagesOf(filesOf(site)).length} pages lead where they say.`,
  );
  process.exitCode = problems.length > 0 ? 1 : 0;
}
