import type { Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';

/** So many pages that the toolbar asks before it prints them. */
const COUNT = 501;
export const MANY = '/fixtures/many.pdf';

/** It is made here, and not with the other documents: only the print needs it. */
export async function giveManyPages(page: Page): Promise<void> {
  const document = await PDFDocument.create();
  for (let i = 0; i < COUNT; i++) {
    document.addPage([600, 450]).drawRectangle({ x: 40, y: 40, width: 99, height: 99 });
  }
  const body = Buffer.from(await document.save());
  await page.route(`**${MANY}`, (route) => route.fulfill({ contentType: 'application/pdf', body }));
}
