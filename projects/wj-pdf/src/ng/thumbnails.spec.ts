import { ChangeDetectionStrategy, Component, signal, viewChildren } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { emptyPages } from '../../testing/raw-pdf';
import type { WjPdfSource } from '../core/loader';
import { WJ_PDF_IT } from '../core/texts-it';
import { provideWjPdf } from './provide';
import { WjPdfThumbnails } from './thumbnails';
import { WjPdfViewer } from './viewer';

const pages = (count: number, width = 600, height = 800) =>
  emptyPages(Array.from({ length: count }, () => [width, height] as [number, number]));

@Component({
  imports: [WjPdfThumbnails, WjPdfViewer],
  template: `
    <div style="display: flex; block-size: 500px; margin-block-end: 200vh; line-height: 20px">
      @if (hasList()) {
        <wj-pdf-thumbnails
          [hidden]="isHidden()"
          [style]="style()"
          [viewer]="useOther() ? other : viewer"
        />
      }
      <wj-pdf-viewer #viewer style="flex: 1" [src]="src()" [(page)]="page" />
      <wj-pdf-viewer #other style="flex: 1" [src]="otherSrc()" />
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class App {
  readonly src = signal<WjPdfSource | null>(pages(200));
  readonly otherSrc = signal<WjPdfSource | null>(null);
  readonly page = signal(1);
  readonly hasList = signal(true);
  readonly isHidden = signal(false);
  readonly useOther = signal(false);
  readonly style = signal('');
  readonly viewers = viewChildren(WjPdfViewer);
}

async function opened(prepare?: (app: App) => void) {
  TestBed.configureTestingModule({
    providers: [provideWjPdf({ assets: '/wj-test/pdfjs/', texts: WJ_PDF_IT })],
  });
  const fixture = TestBed.createComponent(App);
  const app = fixture.componentInstance;
  prepare?.(app);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const list = () => root.querySelector<HTMLElement>('wj-pdf-thumbnails')!;
  const rows = () => Array.from(list().querySelectorAll<HTMLElement>('[role="option"]'));
  const numbers = () => rows().map((row) => Number(row.textContent));
  const row = (page: number) => rows()[numbers().indexOf(page)];
  const waitFor = async (check: () => void) => {
    await vi.waitFor(check, { timeout: 20_000 });
    await fixture.whenStable();
  };
  return {
    app,
    list,
    rows,
    numbers,
    row,
    waitFor,
    settle: () => fixture.whenStable(),
    /** Whether all of the row is in the window of the list. */
    isIn: (page: number) => {
      const [window, box] = [list(), row(page)].map((each) => each.getBoundingClientRect());
      return box.top >= window.top - 1 && box.bottom <= window.bottom + 1;
    },
    marked: () => list().querySelector('[aria-current="page"]')?.textContent,
    stops: () =>
      rows()
        .filter((each) => each.tabIndex === 0)
        .map((each) => each.textContent),
    waitForRows: () => waitFor(() => expect(rows().length).toBeGreaterThan(2)),
    waitForRow: (page: number) => waitFor(() => expect(numbers()).toContain(page)),
    press: async (key: string) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      document.activeElement!.dispatchEvent(event);
      await fixture.whenStable();
      return event.defaultPrevented;
    },
  };
}

describe('WjPdfThumbnails, the rows', () => {
  it('is a list with a name, and says the place of each row in it', async () => {
    const { list, rows, numbers, marked, stops, waitForRows } = await opened();
    await waitForRows();
    expect(list().querySelector('[role="listbox"]')!.ariaLabel).toBe('Pagine');
    expect(numbers().slice(0, 3)).toEqual([1, 2, 3]);
    expect(numbers().length).toBeLessThan(8);
    const { ariaLabel, ariaPosInSet, ariaSetSize } = rows()[2];
    expect([ariaLabel, ariaPosInSet, ariaSetSize]).toEqual(['Pagina 3', '3', '200']);
    expect([marked(), stops()]).toEqual(['1', ['1']]);
  });

  it('are where they must be, and drawn', async () => {
    const { list, rows, waitFor, waitForRows } = await opened();
    await waitForRows();
    const [first, second, third] = rows().map((each) => each.getBoundingClientRect());
    expect(first.top).toBeCloseTo(list().getBoundingClientRect().top);
    expect(second.top).toBeCloseTo(first.bottom, 0);
    expect(third.top).toBeCloseTo(second.bottom, 0);
    await waitFor(() => expect(rows()[0].querySelector('canvas')).not.toBeNull());
    const paper = rows()[0].querySelector('.wj-pdf-thumbnails-paper')!.getBoundingClientRect();
    expect(paper.width).toBeCloseTo(110, 0);
    expect(paper.height).toBeCloseTo((110 * 800) / 600, 0);
  });

  it('come and go with the scroll, and only those near the window are drawn', async () => {
    const { list, rows, row, numbers, waitFor, waitForRows, waitForRow } = await opened();
    await waitForRows();
    list().scrollTop = rows()[0].offsetHeight * 100;
    await waitForRow(101);
    expect(numbers().length).toBeLessThan(9);
    expect(numbers()[0]).toBe(1);
    await waitFor(() => expect(row(101).querySelector('canvas')).not.toBeNull());
    expect(row(1).querySelector('canvas')).toBeNull();
  });

  it('puts a page of another shape in the middle of its box', async () => {
    const { rows, waitFor, waitForRows } = await opened((app) => {
      app.src.set(
        emptyPages([
          [600, 800],
          [800, 600],
          [600, 800],
        ]),
      );
    });
    await waitForRows();
    const paper = () => rows()[1].querySelector('.wj-pdf-thumbnails-paper')!;
    await waitFor(() => expect(paper().clientHeight).toBeLessThan(paper().clientWidth));
    const box = rows()[1].querySelector('.wj-pdf-thumbnails-box')!.getBoundingClientRect();
    const { top, bottom } = paper().getBoundingClientRect();
    expect(top - box.top).toBeCloseTo(box.bottom - bottom, 0);
    expect(rows()[1].offsetHeight).toBe(rows()[0].offsetHeight);
  });

  it('keeps the row at the top when the rows get higher', async () => {
    const { app, list, rows, waitFor, waitForRows, waitForRow, settle } = await opened();
    await waitForRows();
    const before = rows()[0].getBoundingClientRect().height;
    list().scrollTop = before * 50;
    await waitForRow(51);
    app.style.set('--wj-pdf-thumbnail-width: 200px');
    await settle();
    const height = () => rows()[0].getBoundingClientRect().height;
    await waitFor(() => {
      expect(height()).toBeGreaterThan(before);
      expect(list().scrollTop / height()).toBeCloseTo(50, 1);
    });
  });

  it('are few also in a list that no one gives a height', async () => {
    const { app, list, rows, settle, waitForRows } = await opened();
    await waitForRows();
    app.style.set('align-self: flex-start; min-block-size: 400px');
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 200));
    await settle();
    expect(list().clientHeight).toBe(400);
    expect(rows().length).toBeLessThan(8);
  });

  it('shows the mark of another viewer, whose rows are higher', async () => {
    const { app, row, isIn, waitFor, waitForRow, waitForRows } = await opened((each) => {
      each.src.set(pages(200, 800, 400));
      each.otherSrc.set(pages(200, 400, 800));
    });
    await waitForRows();
    await waitFor(() => expect(app.viewers()[1].pageCount()).toBe(200));
    app.viewers()[1].goTo(150);
    await waitFor(() => expect(app.viewers()[1].page()).toBe(150));
    app.useOther.set(true);
    await waitForRow(150);
    await waitFor(() => expect(row(150).offsetHeight).toBeGreaterThan(200));
    await waitFor(() => expect(isIn(150)).toBe(true));
  });

  it('has none while nobody sees them, and shows the mark when they come back', async () => {
    const { app, rows, isIn, waitFor, waitForRows, waitForRow, settle } = await opened((each) => {
      each.isHidden.set(true);
    });
    const { pageCount } = app.viewers()[0];
    await waitFor(() => expect(pageCount()).toBe(200));
    expect(rows()).toEqual([]);
    app.page.set(90);
    app.isHidden.set(false);
    await settle();
    await waitForRows();
    await waitForRow(90);
    await waitFor(() => expect(isIn(90)).toBe(true));
    app.isHidden.set(true);
    await waitFor(() => expect(rows()).toEqual([]));
    app.isHidden.set(false);
    await waitForRow(91);
    await waitFor(() => expect(isIn(90)).toBe(true));
  });
});

describe('WjPdfThumbnails, the mark', () => {
  it('follows the viewer, and the list goes with it', async () => {
    const { app, list, marked, isIn, waitFor, waitForRows, waitForRow } = await opened();
    await waitForRows();
    app.page.set(2);
    await waitFor(() => expect(marked()).toBe('2'));
    expect(list().scrollTop).toBe(0);
    app.page.set(120);
    await waitForRow(121);
    expect([marked(), isIn(120)]).toEqual(['120', true]);
    expect(document.scrollingElement!.scrollTop).toBe(0);
  });

  it('waits for the pointer to leave the list', async () => {
    const { app, list, isIn, waitFor, waitForRows, waitForRow } = await opened();
    await waitForRows();
    list().dispatchEvent(new PointerEvent('pointerenter'));
    app.page.set(120);
    await waitForRow(120);
    expect(list().scrollTop).toBe(0);
    list().dispatchEvent(new PointerEvent('pointerleave'));
    await waitFor(() => expect(isIn(120)).toBe(true));
  });
});

describe('WjPdfThumbnails, the reader', () => {
  it('goes to a page with a click, and the focus stays on the row', async () => {
    const { app, row, stops, settle, waitForRows } = await opened();
    await waitForRows();
    row(3).querySelector<HTMLElement>('.wj-pdf-thumbnails-paper')!.click();
    await settle();
    expect(app.page()).toBe(3);
    expect(document.activeElement).toBe(row(3));
    expect(stops()).toEqual(['3']);
    row(2).dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    await settle();
    expect(app.page()).toBe(3);
  });

  it('goes to a row that is not there yet with the keys, and to its page', async () => {
    const { app, rows, row, isIn, press, waitFor, waitForRows } = await opened();
    await waitForRows();
    rows()[0].focus();
    expect(await press('End')).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(row(200)));
    expect([isIn(200), app.page()]).toEqual([true, 1]);
    expect(await press('ArrowUp')).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(row(199)));
    expect(await press('Enter')).toBe(true);
    await waitFor(() => expect(app.page()).toBe(199));
    expect(await press('x')).toBe(false);
  });

  it('keeps the focus on its row when that leaves the window', async () => {
    const { list, rows, row, press, waitFor, waitForRows, waitForRow } = await opened();
    await waitForRows();
    rows()[1].focus();
    list().scrollTop = rows()[0].offsetHeight * 89;
    await waitForRow(90);
    expect(document.activeElement).toBe(row(2));
    await press('ArrowDown');
    await waitFor(() => expect(document.activeElement).toBe(row(3)));
    expect(list().scrollTop).toBeLessThan(1000);
  });

  it('has the focus on the mark after another document', async () => {
    const { app, list, rows, row, press, waitFor, waitForRows } = await opened();
    await waitForRows();
    rows()[0].focus();
    await press('End');
    await waitFor(() => expect(document.activeElement).toBe(row(200)));
    app.src.set(pages(30, 800, 600));
    await waitFor(() => expect(rows()[0]?.ariaSetSize).toBe('30'));
    await waitFor(() => expect(document.activeElement).toBe(row(1)));
    expect(list().scrollTop).toBe(0);
    app.src.set(null);
    await waitFor(() => expect(rows()).toEqual([]));
    expect(document.activeElement).toBe(list());
  });

  it('has the focus on the mark of another viewer, whose pages are drawn', async () => {
    const { app, rows, row, waitFor, waitForRows } = await opened((each) => {
      each.otherSrc.set(pages(40, 300, 300));
    });
    await waitForRows();
    await waitFor(() => expect(app.viewers()[1].pageCount()).toBe(40));
    row(3).focus();
    app.useOther.set(true);
    await waitFor(() => expect(rows()[0].ariaSetSize).toBe('40'));
    expect(document.activeElement).toBe(row(1));
    await waitFor(() => {
      const paper = row(1).querySelector('.wj-pdf-thumbnails-paper')!;
      expect(paper.clientHeight).toBe(paper.clientWidth);
      expect(paper.querySelector('canvas')).not.toBeNull();
    });
  });
});

describe('WjPdfThumbnails, the end', () => {
  it('draws no more, and leaves the viewer as it was', async () => {
    const { app, rows, settle, waitFor, waitForRows } = await opened();
    await waitForRows();
    const paper = rows()[0].querySelector('.wj-pdf-thumbnails-paper')!;
    await waitFor(() => expect(paper.querySelector('canvas')).not.toBeNull());
    app.hasList.set(false);
    await settle();
    app.page.set(5);
    await settle();
    expect(app.viewers()[0].page()).toBe(5);
    expect([paper.childElementCount, paper.classList.length]).toEqual([0, 1]);
  });
});
