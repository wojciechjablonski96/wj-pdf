import { readFile } from 'node:fs/promises';

import { expect, type Download, type Page } from '@playwright/test';

import type { HostInputs } from './host-api';
import { ENCRYPTED, fixture, HEAVY, SMALL, TEXT } from './viewer-page';
import { test } from './viewer-test';

const button = (page: Page) =>
  page.locator('.wj-pdf-toolbar-bar').getByRole('button', { name: 'Download' });

/** Whether the reader has the file as it is on the server. The bytes are too many for a message. */
async function isWhole(download: Download, path: string): Promise<boolean> {
  return (await fixture(path)).equals(await readFile(await download.path()));
}

const CASES: readonly { title: string; path: string; inputs: HostInputs; name: string }[] = [
  {
    title: 'from an address, whose query is not in the name',
    path: TEXT,
    inputs: { src: `${TEXT}?key=secret` },
    name: 'text.pdf',
  },
  {
    title: 'that needs a header',
    path: SMALL,
    inputs: { src: `${SMALL}?locked`, headers: { 'x-key': 'open' } },
    name: 'small.pdf',
  },
  {
    title: 'from bytes, with the name that the app gives',
    path: SMALL,
    inputs: { src: SMALL, asBytes: true, fileName: 'Report 7.pdf' },
    name: 'Report 7.pdf',
  },
  {
    title: 'with a password, which stays in it',
    path: ENCRYPTED,
    inputs: { src: ENCRYPTED, password: 'sesame' },
    name: 'encrypted.pdf',
  },
];

for (const { title, path, inputs, name } of CASES) {
  test(`the reader downloads a document ${title}`, async ({ page, viewer }) => {
    await viewer.read({ ...inputs, toolbar: true });
    const asked = page.waitForEvent('download');
    await button(page).click();
    const download = await asked;
    expect(download.suggestedFilename()).toBe(name);
    expect(await isWhole(download, path)).toBe(true);
    await expect(button(page)).toHaveAttribute('aria-disabled', 'false');
    expect(await viewer.told('downloadFailed')).toEqual([]);
  });
}

test('a file that is still arriving is sent once, and downloaded once', async ({
  page,
  viewer,
  request,
  browserName,
}) => {
  const id = `download-${browserName}-${Date.now()}`;
  await viewer.read({ src: `${HEAVY}?hold=${id}&ranges`, toolbar: true });
  const names: string[] = [];
  page.on('download', (download) => names.push(download.suggestedFilename()));
  const asked = page.waitForEvent('download');
  // The app asks, and the button of the toolbar knows it.
  const answers = Promise.all([viewer.download('Mine.pdf'), viewer.download('Other.pdf')]);
  await expect(button(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByRole('progressbar', { name: 'Loading' })).toBeVisible();
  expect((await viewer.get()).downloading).toBe(true);
  await request.get(`/release?id=${id}`);
  expect(await isWhole(await asked, HEAVY)).toBe(true);
  expect(await answers).toEqual([true, true]);
  await expect(button(page)).toHaveAttribute('aria-disabled', 'false');
  expect(names).toEqual(['Mine.pdf']);
  const { length } = await fixture(HEAVY);
  const sent = Number(await (await request.get(`/sent?id=${id}`)).text());
  expect(sent / length).toBeLessThan(1.15);
});
