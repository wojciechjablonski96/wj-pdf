import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';

import { exampleNames, problemsIn } from './check-docs.mjs';

let site;

beforeEach(() => {
  site = mkdtempSync(join(tmpdir(), 'check-docs-'));
});

afterEach(() => rmSync(site, { recursive: true }));

function page(path, html) {
  const file = join(site, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}

test('accepts links to pages, to their parts, and to other sites', () => {
  page(
    'index.html',
    '<a href="/sort/">a</a> <a href="/sort/#keys">b</a> <a href="https://x.org">c</a>',
  );
  page('sort/index.html', '<h2 id="keys">Keys</h2> <a href="#keys">d</a> <a href="../">e</a>');

  assert.deepEqual(problemsIn(site, []), []);
});

test('leaves out the code that a page shows', () => {
  page('index.html', '<pre>&lt;img src="/report.pdf" /&gt;</pre> <p>a href="/none/"</p>');

  assert.deepEqual(problemsIn(site, []), []);
});

test('finds a link to a page that is not there', () => {
  page('index.html', '<a href="/sorting/">a</a>');

  assert.deepEqual(problemsIn(site, []), ['index.html: /sorting/ leads to no page']);
});

test('finds a link to a part that is not there', () => {
  page('index.html', '<a href="/sort/#keyboard">a</a>');
  page('sort/index.html', '<h2 id="keys">Keys</h2>');

  assert.deepEqual(problemsIn(site, []), [
    'index.html: /sort/#keyboard leads to no part of the page',
  ]);
});

test('finds an example that is not there, and does not read the pages of the examples', () => {
  page('index.html', '<iframe src="/examples/index.html#/sort"></iframe>');
  page('filter/index.html', '<iframe src="/examples/index.html#/filtre"></iframe>');
  page('examples/index.html', '<script src="gone.js"></script>');

  assert.deepEqual(problemsIn(site, ['sort', 'filter']), [
    'filter/index.html: /examples/index.html#/filtre is no example',
  ]);
});

test('tells upper from lower case, and names a link that is not valid', () => {
  page('index.html', '<a href="/Sort/">a</a> <a href="/50%">b</a>');
  page('sort/index.html', '');

  assert.deepEqual(problemsIn(site, []), [
    'index.html: /Sort/ leads to no page',
    'index.html: /50% leads to no page',
  ]);
});

test('a site under a path has its links under it, or relative', () => {
  page('index.html', '<a href="/pdf/sort/">a</a> <a href="sort/#keys">b</a> <a href="/pdf/">c</a>');
  page(
    'sort/index.html',
    '<h2 id="keys">Keys</h2> <a href="../">d</a> <iframe src="/pdf/examples/index.html#/sort">',
  );
  page('examples/index.html', '');

  assert.deepEqual(problemsIn(site, ['sort'], '/pdf'), []);
});

test('finds a link that leaves the path of the site', () => {
  page('index.html', '<a href="/sort/">a</a> <a href="/pdfs/sort/">b</a>');
  page('sort/index.html', '<a href="../../sort/">c</a>');

  assert.deepEqual(problemsIn(site, [], '/pdf'), [
    'index.html: /sort/ leads to no page',
    'index.html: /pdfs/sort/ leads to no page',
    'sort/index.html: ../../sort/ leads to no page',
  ]);
});

test('finds an example that is not there in a site under a path', () => {
  page('index.html', '<iframe src="/pdf/examples/index.html#/filtre"></iframe>');
  page('examples/index.html', '');

  assert.deepEqual(problemsIn(site, ['filter'], '/pdf'), [
    'index.html: /pdf/examples/index.html#/filtre is no example',
  ]);
});

test('finds an example outside the path of the site', () => {
  page('index.html', '<iframe src="/examples/index.html#/sort"></iframe>');
  page('examples/index.html', '');

  assert.deepEqual(problemsIn(site, ['sort'], '/pdf'), [
    'index.html: /examples/index.html#/sort leads to no page',
  ]);
});

test('finds what a page loads from another host', () => {
  page(
    'index.html',
    `<link rel="stylesheet" href="https://x.org/a.css"> <link rel="preconnect" href="//x.org">
     <img alt="a > b" src="https://x.org/a.png"> <script src="http://x.org/a.js"></script>`,
  );

  assert.deepEqual(problemsIn(site, []), [
    'index.html loads https://x.org/a.css, from another host',
    'index.html loads //x.org, from another host',
    'index.html loads https://x.org/a.png, from another host',
    'index.html loads http://x.org/a.js, from another host',
  ]);
});

test('accepts links that load nothing, and addresses in the code a page shows', () => {
  page(
    'index.html',
    `<link rel="canonical" href="https://x.org/"> <link rel="alternate" href="https://x.org/it/">
     <img src="data:image/png;base64,AA"> <code>&lt;img src="https://x.org/a.png"&gt;</code>`,
  );

  assert.deepEqual(problemsIn(site, []), []);
});

test('finds what a stylesheet loads from another host, those of the examples too', () => {
  page('a.css', '@import "https://x.org/b.css"; a { src: url(//x.org/c.woff2) }');
  page('examples/b.css', "a { background: url( 'https://x.org/d.png' ) }");
  page(
    'c.css',
    `@import './d.css'; a { background: url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'>") }
     b { background: url(/e.png) }`,
  );

  assert.deepEqual(
    problemsIn(site, []).toSorted((a, b) => a.localeCompare(b)),
    [
      'a.css loads //x.org/c.woff2, from another host',
      'a.css loads https://x.org/b.css, from another host',
      'examples/b.css loads https://x.org/d.png, from another host',
    ],
  );
});

test('the picture of a page is a file of the site, under its public address', () => {
  const picture = (address) => `<meta property="og:image" content="${address}"/>`;
  page('share.png', '');
  page('index.html', picture('https://me.org/pdf/share.png'));
  page('a.html', picture('https://me.org/pdf/gone.png'));
  page('b.html', picture('/pdf/share.png'));
  page('c.html', picture('https://me.org.evil.org/pdf/share.png'));

  assert.deepEqual(problemsIn(site, [], '/pdf', 'https://me.org'), [
    'a.html has the picture https://me.org/pdf/gone.png, which is not a file of the site',
    'b.html has the picture /pdf/share.png, which is not a file of the site',
    'c.html has the picture https://me.org.evil.org/pdf/share.png, which is not a file of the site',
  ]);
});

test('finds a stylesheet that another one loads with url()', () => {
  page('a.css', '@import url("https://x.org/a.css"); @import url( //x.org/b.css );');

  assert.deepEqual(problemsIn(site, []), [
    'a.css loads https://x.org/a.css, from another host',
    'a.css loads //x.org/b.css, from another host',
  ]);
});

test('finds what the styles in a page load, and what the page of the examples does', () => {
  page(
    'index.html',
    `<style>a { mask: url("data:image/svg+xml,<svg>"); background: url(https://x.org/a.png) }</style>
     <p style="background: url(&quot;https://x.org/b.png&quot;)"></p> <code>url(https://x.org/c.png)</code>`,
  );
  page('examples/index.html', '<link rel="stylesheet" href="https://x.org/a.css">');

  assert.deepEqual(
    problemsIn(site, []).toSorted((a, b) => a.localeCompare(b)),
    [
      'examples/index.html loads https://x.org/a.css, from another host',
      'index.html loads https://x.org/a.png, from another host',
      'index.html loads https://x.org/b.png, from another host',
    ],
  );
});

test('reads the names of the examples from the routes of their app', () => {
  const routes = `[
    { path: 'own-toolbar', title: 'One' },
    { path: '', title: 'The list' },
    { path: '**', redirectTo: '' },
  ]`;
  assert.deepEqual(exampleNames(routes), ['own-toolbar']);
});

test('finds pictures and objects from another host, or that are not there', () => {
  page(
    'index.html',
    `<img srcset="https://x.org/a.png 2x, gone.png 1x"><video poster="https://x.org/p.png"></video>
     <object data="https://x.org/o.pdf"></object><svg><image xlink:href="https://x.org/i.png"/></svg>
     <link rel="preload" imagesrcset="https://x.org/s.png 1x">`,
  );

  assert.deepEqual(problemsIn(site, []), [
    'index.html: gone.png leads to no page',
    ...['a.png', 'p.png', 'o.pdf', 'i.png', 's.png'].map(
      (file) => `index.html loads https://x.org/${file}, from another host`,
    ),
  ]);
});
