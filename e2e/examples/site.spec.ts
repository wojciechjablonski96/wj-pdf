import { expect, test } from '@playwright/test';

/** From the address of the examples to that of the site around them. */
const SITE = '../';

test('a page shows its example, with the theme that the reader chooses', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(`${SITE}reading/page-and-zoom/`);

  const example = page.frameLocator('iframe.example').first();
  await expect(example.locator('.wj-pdf-page canvas').first()).toBeVisible();
  await expect(example.locator('html')).toHaveCSS('color-scheme', 'light');

  await page.getByLabel('Select theme').first().selectOption('dark');
  await expect(example.locator('html')).toHaveCSS('color-scheme', 'dark');
});

test('a page shows the files of its example', async ({ page }) => {
  await page.goto(`${SITE}reading/page-and-zoom/`);
  await page.getByRole('tab', { name: 'basic.html' }).click();
  await expect(page.getByRole('tabpanel', { name: 'basic.html' })).toContainText('<wj-pdf-viewer');
});

test('the first page leads to the installation', async ({ page }) => {
  await page.goto(SITE);
  await page.getByRole('link', { name: 'Install and show a PDF' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Install' })).toBeVisible();
});
