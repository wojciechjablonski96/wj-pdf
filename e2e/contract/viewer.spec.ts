import { expect } from '@playwright/test';

import { ENCRYPTED, MIXED, SMALL, ViewerPage } from './viewer-page';
import { test } from './viewer-test';

/** The sizes of mixed.pdf in points, repeated for its 500 pages: see e2e/fixtures/make-pdf.mjs. */
const SIZES = [
  [595, 842],
  [595, 842],
  [842, 595],
  [595, 842],
  [842, 1191],
];
const CSS_PIXELS = 96 / 72;

/** The page of mixed.pdf at the top of the window, for the app and for the reader. */
async function expectAt(viewer: ViewerPage, page: number, position = 0): Promise<void> {
  // All together: the app knows its new page before the viewer has moved.
  await expect(async () => {
    const [state, top] = [await viewer.get(), await viewer.top()];
    expect(state.page).toBe(page);
    const [width, height] = SIZES[(page - 1) % SIZES.length].map(
      (points) => points * CSS_PIXELS * state.effectiveZoom,
    );
    expect(Math.abs((top?.width ?? 0) - width)).toBeLessThan(1);
    expect(Math.abs((top?.height ?? 0) - height)).toBeLessThan(1);
    expect(top?.position).toBeCloseTo(position, 2);
    expect(top?.hasInk).toBe(true);
  }).toPass({ timeout: 10_000 });
}

for (const renderWorker of [true, false]) {
  test.describe(`viewer, render worker ${renderWorker ? 'on' : 'off'}`, () => {
    test.use({ renderWorker });

    test('works under the Content Security Policy, without an iframe', async ({ page }) => {
      const viewer = new ViewerPage(page);
      const response = await viewer.start({ renderWorker });
      expect(response?.headers()['content-security-policy']).toContain("worker-src 'self'");
      await viewer.read({ src: MIXED });
      await expectAt(viewer, 1);
      await expect(page.locator('wj-pdf-viewer')).toHaveCount(1);
      await expect(page.locator('iframe')).toHaveCount(0);
      expect(await viewer.told('loaded')).toEqual([{ pageCount: 500 }]);
      expect(viewer.problems).toEqual([]);
    });

    test('opens at the page of the app', async ({ viewer }) => {
      await viewer.read({ src: MIXED, page: 41 });
      await expectAt(viewer, 41);
    });

    test('follows the page of the app, up to the last one', async ({ viewer }) => {
      await viewer.read({ src: MIXED });
      await viewer.set({ page: 400 });
      await expectAt(viewer, 400);
      await viewer.goTo(43, 0.5);
      await expectAt(viewer, 43, 0.5);
      await viewer.set({ page: 9999 });
      await expectAt(viewer, 500);
    });

    test('tells the app the page that the reader scrolls to', async ({ viewer, page }) => {
      await viewer.read({ src: MIXED });
      await expectAt(viewer, 1);
      const height = (await viewer.top())?.height ?? 0;
      await page.locator('wj-pdf-viewer').hover();
      await page.mouse.wheel(0, height * 1.5);
      await expect.poll(async () => (await viewer.get()).page).toBe(2);
      // It stays where the reader left it: the answer of the app does not go to the top of the page.
      await expect.poll(async () => (await viewer.top())?.position).toBeGreaterThan(0.3);
    });

    test('keeps the place when the zoom changes', async ({ viewer }) => {
      await viewer.read({ src: MIXED, page: 41, zoom: 1 });
      await viewer.goTo(41, 0.25);
      await expectAt(viewer, 41, 0.25);
      for (const zoom of [0.5, 3, 'page-width'] as const) {
        await viewer.set({ zoom });
        if (zoom === 'page-width') {
          await expect.poll(async () => (await viewer.get()).effectiveZoom).not.toBe(3);
        } else {
          await expect.poll(async () => (await viewer.get()).effectiveZoom).toBe(zoom);
        }
        await expectAt(viewer, 41, 0.25);
      }
    });

    test('zooms with Ctrl and the wheel, and the browser does not', async ({ viewer, page }) => {
      await viewer.read({ src: MIXED, page: 41, zoom: 1 });
      await expectAt(viewer, 41);
      // A browser that a test drives does not zoom: what it was told is what can be seen.
      const prevented = page.evaluate(
        () =>
          new Promise<boolean>((tell) => {
            addEventListener('wheel', (event) => tell(event.defaultPrevented), { passive: true });
          }),
      );
      await page.locator('wj-pdf-viewer').hover();
      await page.keyboard.down('Control');
      await page.mouse.wheel(0, -100);
      await page.keyboard.up('Control');
      await expect.poll(async () => (await viewer.get()).zoom).toBeGreaterThan(1);
      const { zoom, effectiveZoom } = await viewer.get();
      expect(effectiveZoom).toBe(zoom);
      await expectAt(viewer, 41);
      expect(await prevented).toBe(true);
    });

    test('asks for the password until it is right', async ({ viewer }) => {
      await viewer.open({ src: ENCRYPTED });
      await expect.poll(() => viewer.told('passwordRequired')).toEqual(['needed']);
      expect((await viewer.get()).status).toBe('password');
      await viewer.submit('wrong');
      await expect.poll(() => viewer.told('passwordRequired')).toEqual(['needed', 'wrong']);
      await viewer.submit('sesame');
      await expect.poll(async () => (await viewer.get()).status).toBe('ready');
      expect((await viewer.get()).pageCount).toBe(3);
    });

    test('opens with the password of the app', async ({ viewer }) => {
      await viewer.read({ src: ENCRYPTED, password: 'sesame' });
      expect(await viewer.told('passwordRequired')).toEqual([]);
    });

    test('tells that a file is not there', async ({ viewer, page }) => {
      // On a busy machine pdf.js also leaves it as a rejection that nobody handles (#76).
      await page.evaluate(() =>
        addEventListener('unhandledrejection', (event) => {
          const { name, message } = Object(event.reason) as { name?: unknown; message?: unknown };
          if (name === 'ResponseException' && /\/nothing\.pdf"/.test(String(message))) {
            event.preventDefault();
          }
        }),
      );
      await viewer.open({ src: '/fixtures/nothing.pdf' });
      const error = { kind: 'network', httpStatus: 404 };
      await expect.poll(() => viewer.told('failed')).toEqual([error]);
      expect(await viewer.get()).toMatchObject({ status: 'failed', error });
      // The browser writes it by itself.
      const others = viewer.problems.filter((problem) => !problem.includes('404'));
      viewer.problems.splice(0, Infinity, ...others);
    });

    test('tells how much of the file has arrived', async ({ viewer, page }, { testId }) => {
      const id = `${testId}-${renderWorker}`;
      await viewer.open({ src: `${MIXED}?hold=${id}` });
      await expect.poll(async () => (await viewer.get()).progress).toBeGreaterThan(0);
      const { progress, status } = await viewer.get();
      expect(progress).toBeLessThan(1);
      expect(status).toBe('loading');
      await page.request.get(`/release?id=${id}`);
      await expect.poll(async () => (await viewer.get()).status).toBe('ready');
    });

    test('has few pages in the document of the browser', async ({ viewer }) => {
      await viewer.read({ src: MIXED, zoom: 0.5 });
      for (const page of [1, 41, 43, 400, 500]) {
        await viewer.goTo(page);
        // Near the end the last page cannot reach the top edge.
        await expect.poll(async () => (await viewer.top())?.hasInk).toBe(true);
        const { all, visible } = await viewer.mounted();
        expect(visible).toBeGreaterThan(0);
        expect(all).toBeLessThanOrEqual(visible + 2);
      }
    });

    test('leaves no worker when it is closed, and opens again', async ({ viewer, page }) => {
      for (const src of [MIXED, SMALL]) {
        await viewer.read({ src });
        await expect.poll(async () => (await viewer.top())?.hasInk).toBe(true);
        expect(page.workers().length).toBe(renderWorker ? 2 : 1);
        await viewer.close();
        await expect(page.locator('wj-pdf-viewer')).toHaveCount(0);
        await expect.poll(() => page.workers().length).toBe(0);
      }
    });
  });
}
