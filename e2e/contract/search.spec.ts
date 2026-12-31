import { expect } from '@playwright/test';

import { NEEDLES } from '../fixtures/search-source.mjs';
import type { HostRotation, HostSearch } from './host-api';
import { MIXED, SEARCH } from './viewer-page';
import { test } from './viewer-test';

const PAGES = [NEEDLES.top, NEEDLES.right, NEEDLES.end, NEEDLES.landscape, NEEDLES.turned];

test('a query marks what it finds, and leaves the reader there', async ({ viewer }) => {
  await viewer.read({ src: SEARCH });
  expect(await viewer.find({ query: 'port' })).toBe(2);
  await expect.poll(() => viewer.marks('wj-pdf-hit')).toEqual(['port', 'port']);
  expect((await viewer.get()).search).toEqual({
    ...{ status: 'done', hits: 2, current: null, page: null, missing: 0, query: 'port' },
  });
  expect((await viewer.top())?.position).toBeCloseTo(0, 2);
  expect(await viewer.told('pageChanged')).toEqual([]);
});

const FOUND: readonly (readonly [HostSearch, readonly string[]])[] = [
  [{ query: 'PORT' }, ['port', 'port']],
  [{ query: 'port', wholeWord: true }, ['port']],
  [{ query: 'cafe' }, ['café', 'cafe']],
  [{ query: 'café', matchAccents: true }, ['café']],
  [{ query: 'case', matchCase: true }, ['case']],
  [{ query: 'go over the end' }, ['go overthe end']],
  [{ query: 'hyphenated' }, ['hyphe-nated']],
  [{ query: 'COVID-19' }, ['COVID-19']],
  [{ query: 'COVID-' }, ['COVID-']],
  [{ query: 'nothing of this' }, []],
  // The longest expressions: a browser may refuse them.
  [{ matchAccents: true, query: 'é'.repeat(200) }, []],
  [{ query: 'é'.repeat(200) }, []],
];

for (const [asked, texts] of FOUND) {
  test(`${JSON.stringify(asked).slice(0, 60)} finds ${texts.length}`, async ({ viewer }) => {
    await viewer.read({ src: SEARCH });
    await viewer.drawnWithText(1);
    expect(await viewer.find(asked)).toBe(texts.length);
    await expect.poll(() => viewer.marks('wj-pdf-hit')).toEqual(texts);
    expect((await viewer.get()).search.missing).toBe(0);
  });
}

test('marks only the current hit when the app asks so', async ({ viewer }) => {
  await viewer.read({ src: SEARCH });
  expect(await viewer.find({ query: 'port', highlightAll: false })).toBe(2);
  expect((await viewer.nextHit()).text).toBe('port');
  expect(await viewer.marks('wj-pdf-hit')).toEqual([]);
});

test('goes to each hit, also on pages that are not there yet', async ({ viewer }) => {
  await viewer.read({ src: SEARCH });
  await viewer.find({ query: 'needle' });
  for (const [index, page] of PAGES.entries()) {
    expect((await viewer.nextHit()).text).toBe('needle');
    expect((await viewer.get()).search).toMatchObject({ current: index, page });
  }
  await viewer.nextHit();
  expect((await viewer.get()).search.current).toBe(0);
  await viewer.nextHit('previous');
  expect((await viewer.get()).search.current).toBe(PAGES.length - 1);
});

for (const rotation of [90, 180, 270] as const satisfies readonly HostRotation[]) {
  test(`goes to each hit on pages turned by ${rotation}`, async ({ viewer }) => {
    await viewer.read({ src: SEARCH, rotation });
    await viewer.find({ query: 'needle' });
    for (const page of PAGES) {
      expect((await viewer.nextHit()).text).toBe('needle');
      expect((await viewer.get()).search.page).toBe(page);
    }
  });
}

test('goes to each hit at 400 %, from the side too', async ({ viewer }) => {
  await viewer.read({ src: SEARCH, zoom: 4 });
  await viewer.find({ query: 'needle' });
  for (const page of PAGES) {
    expect((await viewer.nextHit()).text).toBe('needle');
    expect((await viewer.get()).search.page).toBe(page);
  }
});

test('goes to the page of a hit that is not yet looked for', async ({ viewer }) => {
  await viewer.read({ src: SEARCH });
  // All in one go, as an app that opens a document on a text.
  await viewer.search({ query: 'needle', move: 'next' });
  await expect.poll(async () => (await viewer.currentHit())?.isInside).toBe(true);
  expect((await viewer.get()).search.page).toBe(NEEDLES.top);
});

test('another query takes the place of the one before', async ({ viewer }) => {
  await viewer.read({ src: MIXED });
  await viewer.search({ query: 'needle' });
  expect(await viewer.find({ query: 'needle is here' })).toBe(10);
  await viewer.search({ query: '' });
  await expect.poll(() => viewer.marks('wj-pdf-hit')).toEqual([]);
  expect((await viewer.get()).search).toMatchObject({ status: 'idle', hits: 0 });
});

test('the marks have their colours, and the letters stay', async ({ page, viewer }) => {
  await viewer.read({ src: SEARCH });
  await viewer.drawnWithText(1);
  await viewer.find({ query: 'case', matchCase: true });
  await viewer.nextHit();
  const paper = async () => (await viewer.coloursOfHit()).paper;
  await expect.poll(paper).not.toEqual([255, 255, 255]);
  const { paper: orange, darkest } = await viewer.coloursOfHit();
  // More red than blue, whatever the exact colour.
  expect(orange[0] - orange[2]).toBeGreaterThan(100);
  expect(Math.max(...darkest)).toBeLessThan(120);
  await page.addStyleTag({
    content: '.wj-pdf-viewer { --wj-pdf-current-hit-background: rgb(0 200 0 / 50%) }',
  });
  await expect.poll(async () => (await paper())[0]).toBeLessThan(160);
});

test('the marks are there with forced colours', async ({ browserName, page, viewer }) => {
  test.skip(browserName === 'webkit', 'It has no forced colours');
  await page.emulateMedia({ forcedColors: 'active' });
  await viewer.read({ src: SEARCH });
  await viewer.drawnWithText(1);
  await viewer.find({ query: 'case', matchCase: true });
  await viewer.nextHit();
  await expect.poll(async () => (await viewer.coloursOfHit()).paper).not.toEqual([255, 255, 255]);
});

// How long it takes is for the bench: the machine of CI is shared.
test('goes to ten hits in 500 pages', async ({ viewer }) => {
  // In WebKit a jump can take seven seconds there, and the search fifteen.
  test.setTimeout(240_000);
  await viewer.read({ src: MIXED });
  expect(await viewer.find({ query: 'the needle' })).toBe(10);
  for (let hit = 0; hit < 10; hit++) {
    await viewer.nextHit();
    expect((await viewer.get()).search).toMatchObject({ current: hit, page: hit * 50 + 1 });
  }
});
