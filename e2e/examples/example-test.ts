import { expect, test as base, type Locator, type Page } from '@playwright/test';

/**
 * pdf.js can also leave the answer of the server unhandled, when its worker is late (#76). Only the page
 * can tell it from others: Chromium gives the test no more than the name of its class, made short.
 */
function passOverMissingFile(): void {
  addEventListener('unhandledrejection', (event) => {
    const { name, message } = Object(event.reason) as { name?: unknown; message?: unknown };
    if (name === 'ResponseException' && /\/missing\.pdf"/.test(String(message))) {
      event.preventDefault();
    }
  });
}

/** An example, open in a browser. */
export class ExamplePage {
  /** Errors of the console and of the page, and files that are missing. */
  readonly problems: string[] = [];
  /** The addresses asked for outside the folder of the examples. */
  readonly strangers: string[] = [];

  constructor(
    readonly page: Page,
    folder: string,
  ) {
    page.on('console', (message) => {
      // Not every browser writes a missing file here: below is where they are seen.
      if (message.type() === 'error' && !message.text().includes('404')) {
        this.problems.push(message.text());
      }
    });
    page.on('response', (response) => {
      // The one that the example about errors asks for.
      if (response.status() >= 400 && !response.url().endsWith('/missing.pdf')) {
        this.problems.push(`${response.status()} ${response.url()}`);
      }
    });
    page.on('pageerror', (error) => this.problems.push(error.message));
    page.on('request', (request) => {
      const url = request.url();
      if (!/^(blob|data):/.test(url) && !url.startsWith(folder)) this.strangers.push(url);
    });
  }

  async open(name: string): Promise<void> {
    await this.page.goto(`#/${name}`);
    // From styles.css, which the policy leaves out with `inlineCritical` (see angular.json).
    await expect(this.page.locator('.example-bar').first()).toHaveCSS('display', 'flex');
  }

  /** The page with this title, after its number, is drawn and in view. Other pages can name it. */
  async expectPage(title: string): Promise<void> {
    const page = this.page
      .locator('.wj-pdf-page')
      .filter({ hasText: new RegExp(String.raw`^\d*\s*${title}`) });
    await expect(page.locator('canvas')).toBeVisible();
    const texts = page.locator('.wj-pdf-text').getByText(title, { exact: true });
    await expect(texts.first()).toBeInViewport();
  }

  button(name: string): Locator {
    return this.page.getByRole('button', { name, exact: true });
  }
}

/** A test with an example. It fails when the console has an error, or when another place is asked. */
export const test = base.extend<{ example: ExamplePage }>({
  example: async ({ page, baseURL }, use) => {
    if (!baseURL) throw new Error('The configuration has no address');
    await page.addInitScript(passOverMissingFile);
    const example = new ExamplePage(page, baseURL);
    await use(example);
    expect(example.problems).toEqual([]);
    expect(example.strangers).toEqual([]);
  },
});
