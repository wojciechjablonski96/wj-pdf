import { ChangeDetectionStrategy, Component, signal, viewChildren } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { emptyPages, outlinePages, type RawEntry } from '../../testing/raw-pdf';
import type { WjPdfSource } from '../core/loader';
import type { WjPdfOutlineEntry } from '../core/outline';
import { WJ_PDF_IT } from '../core/texts-it';
import { WjPdfOutline } from './outline';
import { provideWjPdf } from './provide';
import { WjPdfViewer } from './viewer';

const BOOK: readonly RawEntry[] = [
  { title: 'One', page: 1 },
  {
    title: 'Two',
    page: 2,
    open: true,
    children: [
      { title: 'Two and a bit', page: 3, children: [{ title: 'Deep', page: 4 }] },
      { title: 'Site', url: 'https://example.com/' },
    ],
  },
  { title: 'Part', children: [{ title: 'Three', page: 6 }] },
];
const book = () => outlinePages(8, BOOK);
/** Ninety entries, one for each page: more than the panel can show. */
const long = () => {
  const entries = Array.from({ length: 90 }, (_, index) => {
    return { title: `Chapter ${index + 1}`, page: index + 1 };
  });
  return outlinePages(90, entries);
};
const plain = () => emptyPages([[600, 800]]);

@Component({
  imports: [WjPdfOutline, WjPdfViewer],
  template: `
    <div style="display: flex; block-size: 400px; margin-block-end: 200vh">
      @if (hasOutline()) {
        <wj-pdf-outline
          [hidden]="isHidden()"
          [viewer]="useOther() ? other : viewer"
          [(openEntries)]="openEntries"
        />
      }
      <wj-pdf-viewer #viewer style="flex: 1" [src]="src()" [(page)]="page" />
      <wj-pdf-viewer #other style="flex: 1" [src]="otherSrc()" />
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class App {
  readonly src = signal<WjPdfSource | null>(book());
  readonly otherSrc = signal<WjPdfSource | null>(null);
  readonly page = signal(1);
  readonly hasOutline = signal(true);
  readonly isHidden = signal(false);
  readonly useOther = signal(false);
  readonly openEntries = signal<ReadonlySet<WjPdfOutlineEntry> | null>(null);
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
  const panel = () => root.querySelector<HTMLElement>('wj-pdf-outline')!;
  const rows = () => Array.from(root.querySelectorAll<HTMLElement>('[role="treeitem"]'));
  const titles = () => rows().map((row) => row.textContent.trim());
  const row = (title: string) => rows().find((each) => each.textContent.trim() === title)!;
  const waitFor = async (check: () => void) => {
    await vi.waitFor(check, { timeout: 20_000 });
    await fixture.whenStable();
  };
  return {
    app,
    panel,
    rows,
    titles,
    row,
    waitFor,
    settle: () => fixture.whenStable(),
    outline: () => app.viewers()[0].outline,
    marked: () => root.querySelector('[aria-current="location"]')?.textContent.trim(),
    line: () => root.querySelector('[role="status"]')!.textContent,
    waitForRows: () => waitFor(() => expect(rows().length).toBeGreaterThan(0)),
    press: async (key: string) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      document.activeElement!.dispatchEvent(event);
      await fixture.whenStable();
      return event.defaultPrevented;
    },
  };
}

/** Whether all of the row is in the window of the panel. */
function isIn(panel: HTMLElement, row: HTMLElement): boolean {
  const [window, box] = [panel, row].map((each) => each.getBoundingClientRect());
  return box.top >= window.top - 1 && box.bottom <= window.bottom + 1;
}

describe('WjPdfOutline, the rows', () => {
  it('is a tree with a name, and says the place of each row in it', async () => {
    const { panel, rows, titles, waitForRows } = await opened();
    await waitForRows();
    expect(titles()).toEqual(['One', 'Two', 'Two and a bit', 'Site', 'Part']);
    expect(panel().querySelector('[role="tree"]')!.ariaLabel).toBe('Indice');
    const numbers = rows().map((row) => {
      return [row.ariaLevel, row.ariaPosInSet, row.ariaSetSize, row.ariaExpanded];
    });
    expect(numbers).toEqual([
      ['1', '1', '3', null],
      ['1', '2', '3', 'true'],
      ['2', '1', '2', 'false'],
      ['2', '2', '2', null],
      ['1', '3', '3', 'false'],
    ]);
    expect(rows().map((row) => row.tabIndex)).toEqual([0, -1, -1, -1, -1]);
  });

  it('has a real link for an address, and no link for the others', async () => {
    const { panel, row, waitForRows } = await opened();
    await waitForRows();
    const link = row('Site').querySelector('a')!;
    expect(link.href).toBe('https://example.com/');
    expect([link.target, link.rel, link.tabIndex]).toEqual(['_blank', 'noopener noreferrer', -1]);
    // The title is of the file, which may say another address.
    expect(link.title).toBe('example.com');
    expect(row('Site').ariaDescription).toBe('example.com');
    expect(panel().querySelectorAll('a')).toHaveLength(1);
  });

  it('goes to the place of a row, marks it, and keeps the focus on it', async () => {
    const { app, row, marked, waitFor, waitForRows } = await opened();
    await waitForRows();
    row('Two and a bit')
      .querySelector('span:last-child')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await waitFor(() => expect(app.page()).toBe(3));
    expect(marked()).toBe('Two and a bit');
    expect(document.activeElement).toBe(row('Two and a bit'));
    expect(row('Two and a bit').tabIndex).toBe(0);
  });

  it('opens and closes with the arrow, without going anywhere', async () => {
    const { app, row, titles, settle, waitForRows } = await opened();
    await waitForRows();
    const arrow = row('Two and a bit').querySelector('.wj-pdf-outline-arrow') as HTMLElement;
    const { width, height } = arrow.getBoundingClientRect();
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(24);
    arrow.click();
    await settle();
    expect(titles()).toContain('Deep');
    expect(app.openEntries()?.size).toBe(2);
    expect(app.page()).toBe(1);
    arrow.click();
    await settle();
    expect(titles()).not.toContain('Deep');
  });

  it('opens and closes a row that goes nowhere, with a click on it', async () => {
    const { row, titles, settle, waitForRows } = await opened();
    await waitForRows();
    row('Part').click();
    await settle();
    expect(titles()).toContain('Three');
  });

  it('moves with the keys, which do not scroll the app', async () => {
    const { app, row, press, waitFor, waitForRows } = await opened();
    await waitForRows();
    row('One').focus();
    expect(await press('ArrowDown')).toBe(true);
    expect(document.activeElement).toBe(row('Two'));
    expect(await press('Tab')).toBe(false);
    await press('Enter');
    await waitFor(() => expect(app.page()).toBe(2));
    expect(document.activeElement).toBe(row('Two'));
  });

  it('follows the keys that come before the rows are drawn', async () => {
    const { row, settle, waitForRows } = await opened();
    await waitForRows();
    row('Part').focus();
    for (const key of ['ArrowRight', 'ArrowRight']) {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    }
    await settle();
    expect(document.activeElement).toBe(row('Three'));
  });

  it('opens an address with Enter through its link', async () => {
    const { row, press, waitForRows } = await opened();
    await waitForRows();
    const clicked = vi.fn((event: Event) => event.preventDefault());
    row('Site').querySelector('a')!.addEventListener('click', clicked);
    row('Site').focus();
    await press('Enter');
    expect(clicked).toHaveBeenCalledOnce();
    row('Site').click();
    expect(clicked).toHaveBeenCalledTimes(2);
  });

  it('shows a dash for an empty title', async () => {
    const src = outlinePages(1, [{ title: '', page: 1 }]);
    const { titles, waitForRows } = await opened((app) => app.src.set(src));
    await waitForRows();
    expect(titles()).toEqual(['–']);
  });
});

describe('WjPdfOutline, the line instead of the rows', () => {
  it('says that there is no outline, and nothing without a document', async () => {
    const { app, line, rows, waitFor } = await opened((app) => app.src.set(null));
    expect(line()).toBe('');
    app.src.set(plain());
    await waitFor(() => expect(line()).toBe('Questo documento non ha un indice'));
    expect(rows()).toHaveLength(0);
  });

  it('says that it is loading', async () => {
    const { app, line, waitForRows } = await opened((app) => app.src.set(null));
    const said: string[] = [];
    const observer = new MutationObserver(() => said.push(line()));
    const status = document.querySelector('[role="status"]')!;
    observer.observe(status, { characterData: true, childList: true, subtree: true });
    app.src.set(book());
    await waitForRows();
    observer.disconnect();
    expect(said).toContain('Caricamento');
    expect(line()).toBe('');
  });
});

describe('WjPdfOutline, when it is seen', () => {
  it('reads nothing while it is hidden, and has no box', async () => {
    const { app, panel, outline, waitFor, waitForRows } = await opened((app) =>
      app.isHidden.set(true),
    );
    await waitFor(() => expect(app.viewers()[0].status()).toBe('ready'));
    expect(panel().getClientRects()).toHaveLength(0);
    expect(outline().status()).toBe('idle');
    app.isHidden.set(false);
    await waitForRows();
  });

  it('keeps the open branches while it is hidden, and shows the mark when it comes back', async () => {
    const { app, panel, row, waitFor, waitForRows, marked } = await opened((app) =>
      app.src.set(long()),
    );
    await waitForRows();
    app.isHidden.set(true);
    app.page.set(80);
    await waitFor(() => expect(marked()).toBe('Chapter 80'));
    app.isHidden.set(false);
    await waitFor(() => expect(isIn(panel(), row('Chapter 80'))).toBe(true));
  });

  it('is made again as it was when the app keeps the open branches', async () => {
    const { app, row, titles, settle, waitForRows } = await opened();
    await waitForRows();
    row('Part').click();
    await settle();
    app.hasOutline.set(false);
    await settle();
    expect(titles()).toEqual([]);
    app.hasOutline.set(true);
    await waitForRows();
    expect(titles()).toContain('Three');
  });

  it('reads the outline of another viewer', async () => {
    const { app, titles, waitFor, waitForRows } = await opened((app) =>
      app.otherSrc.set(outlinePages(1, [{ title: 'Of the other', page: 1 }])),
    );
    await waitForRows();
    app.useOther.set(true);
    await waitFor(() => expect(titles()).toEqual(['Of the other']));
  });
});

describe('WjPdfOutline, the mark', () => {
  it('follows the reader, and scrolls only the panel', async () => {
    const { app, panel, row, marked, waitFor, waitForRows } = await opened((app) =>
      app.src.set(long()),
    );
    await waitForRows();
    await waitFor(() => expect(marked()).toBe('Chapter 1'));
    app.page.set(60);
    await waitFor(() => expect(marked()).toBe('Chapter 60'));
    await waitFor(() => expect(isIn(panel(), row('Chapter 60'))).toBe(true));
    app.page.set(5);
    await waitFor(() => expect(isIn(panel(), row('Chapter 5'))).toBe(true));
    expect(document.scrollingElement!.scrollTop).toBe(0);
  });

  it('is found among many rows, each on one line', async () => {
    const entries = Array.from({ length: 1100 }, (_, index) => {
      return { title: `Chapter ${index + 1}${' with a long title'.repeat(9)}`, page: index + 1 };
    });
    const { app, panel, rows, marked, waitFor, waitForRows } = await opened((app) =>
      app.src.set(outlinePages(1100, entries)),
    );
    await waitForRows();
    app.page.set(800);
    await waitFor(() => expect(marked()).toContain('Chapter 800 '));
    await waitFor(() => expect(isIn(panel(), rows()[799])).toBe(true));
    const heights = [0, 799, 1099].map((index) => rows()[index].offsetHeight);
    expect(heights).toEqual([28, 28, 28]);
    expect(rows()[799].querySelector('span')!.title).toBe(entries[799].title);
  });

  it('is seen at once when the outline of another viewer is already read', async () => {
    const { app, panel, row, marked, waitFor, waitForRows } = await opened((app) =>
      app.otherSrc.set(long()),
    );
    await waitForRows();
    const other = app.viewers()[1];
    other.outline.load();
    other.goTo(70);
    await waitFor(() => expect(other.outline.current()?.title).toBe('Chapter 70'));
    app.useOther.set(true);
    await waitFor(() => expect(marked()).toBe('Chapter 70'));
    expect(isIn(panel(), row('Chapter 70'))).toBe(true);
  });

  it('does not move the rows under the pointer, but when it leaves', async () => {
    const { app, panel, row, marked, settle, waitFor, waitForRows } = await opened((app) =>
      app.src.set(long()),
    );
    await waitForRows();
    panel().dispatchEvent(new PointerEvent('pointerenter'));
    app.page.set(60);
    await waitFor(() => expect(marked()).toBe('Chapter 60'));
    expect(panel().scrollTop).toBe(0);
    panel().dispatchEvent(new PointerEvent('pointerleave'));
    expect(isIn(panel(), row('Chapter 60'))).toBe(true);

    // Nothing is late now, and the reader looks at something else.
    panel().scrollTop = 0;
    panel().dispatchEvent(new PointerEvent('pointerenter'));
    panel().dispatchEvent(new PointerEvent('pointerleave'));
    await settle();
    expect(panel().scrollTop).toBe(0);
  });
});

describe('WjPdfOutline, the focus', () => {
  it('goes to the parent when the app closes the branch', async () => {
    const { app, row, settle, waitForRows } = await opened();
    await waitForRows();
    row('Two and a bit').focus();
    app.openEntries.set(new Set());
    await settle();
    expect(document.activeElement).toBe(row('Two'));
  });

  it('waits on the panel for the rows of another document', async () => {
    const { app, panel, row, settle, waitForRows } = await opened();
    await waitForRows();
    row('Two').focus();
    app.src.set(null);
    await settle();
    expect(document.activeElement).toBe(panel());
    app.src.set(book());
    await waitForRows();
    expect(document.activeElement).toBe(row('One'));
    expect(panel().hasAttribute('tabindex')).toBe(false);
  });

  it('is not taken when it is somewhere else', async () => {
    const { app, settle, waitForRows } = await opened();
    await waitForRows();
    app.src.set(null);
    await settle();
    app.src.set(book());
    await waitForRows();
    expect(document.activeElement).toBe(document.body);
  });
});
