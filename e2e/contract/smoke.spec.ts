import { expect, test } from '@playwright/test';

test('the host shows the component of the packed library', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));

  const response = await page.goto('/');

  expect(response?.headers()['content-security-policy']).toContain("worker-src 'self'");
  await expect(page.locator('wj-pdf-viewer')).toHaveCount(1);
  await expect(page.locator('wj-pdf-viewer > *')).toHaveCount(0);
  await expect(page.locator('iframe')).toHaveCount(0);
  expect(problems).toEqual([]);
});
