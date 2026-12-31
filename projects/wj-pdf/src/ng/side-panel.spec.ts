import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { attachedFiles, emptyPages, layeredPage, outlinePages } from '../../testing/raw-pdf';
import type { WjPdfSource } from '../core/loader';
import type { WjPdfOutlineEntry } from '../core/outline';
import type { WjPdfSidePanelTab } from '../core/side-panel';
import { provideWjPdf } from './provide';
import { WjPdfSidePanel } from './side-panel';
import { WjPdfViewer } from './viewer';

const book = () => {
  const children = [{ title: 'Two', page: 2 }];
  return outlinePages(3, [{ title: 'One', page: 1, children }]);
};

@Component({
  imports: [WjPdfSidePanel, WjPdfViewer],
  template: `
    <div style="display: flex; block-size: 500px">
      <wj-pdf-side-panel
        [noteLayers]="noteLayers()"
        [tabs]="tabs()"
        [viewer]="viewer"
        [(openEntries)]="openEntries"
        [(tab)]="tab"
      />
      <wj-pdf-viewer #viewer style="flex: 1" [src]="src()" />
      <wj-pdf-side-panel [viewer]="viewer" />
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class App {
  readonly src = signal<WjPdfSource | null>(book());
  readonly tabs = signal<readonly WjPdfSidePanelTab[]>(['thumbnails', 'outline']);
  readonly tab = signal<WjPdfSidePanelTab>('thumbnails');
  readonly noteLayers = signal(true);
  readonly openEntries = signal<ReadonlySet<WjPdfOutlineEntry> | null>(null);
}

async function opened(prepare?: (app: App) => void) {
  TestBed.configureTestingModule({ providers: [provideWjPdf({ assets: '/wj-test/pdfjs/' })] });
  const fixture = TestBed.createComponent(App);
  const app = fixture.componentInstance;
  prepare?.(app);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const panel = root.querySelector<HTMLElement>('wj-pdf-side-panel')!;
  const all = (selector: string) => Array.from(panel.querySelectorAll<HTMLElement>(selector));
  const waitFor = async (check: () => void) => {
    await vi.waitFor(check, { timeout: 20_000 });
    await fixture.whenStable();
  };
  return {
    app,
    root,
    panel,
    all,
    waitFor,
    settle: () => fixture.whenStable(),
    tabs: () => all('[role="tab"]'),
    /** The lists that are seen. */
    seen: () =>
      all('wj-pdf-thumbnails, wj-pdf-outline, wj-pdf-notes, .wj-pdf-file-panel')
        .filter((each) => each.checkVisibility())
        .map((each) => each.localName),
    press: async (key: string, more: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more });
      document.activeElement!.dispatchEvent(event);
      await fixture.whenStable();
      return event.defaultPrevented;
    },
  };
}

describe('WjPdfSidePanel', () => {
  it('has a tab for each list, with names that go together', async () => {
    const { root, panel, all, tabs, seen } = await opened();
    expect(panel.querySelector('[role="tablist"]')!.ariaLabel).toBe('Side panel');
    const said = tabs().map((tab) => [tab.ariaLabel, tab.title, tab.ariaSelected, tab.tabIndex]);
    expect(said).toEqual([
      ['Pages', 'Pages', 'true', 0],
      ['Outline', 'Outline', 'false', -1],
    ]);
    const contents = all('[role="tabpanel"]');
    expect(tabs().map((tab) => tab.getAttribute('aria-controls'))).toEqual(
      contents.map((each) => each.id),
    );
    expect(contents.map((each) => each.getAttribute('aria-labelledby'))).toEqual(
      tabs().map((tab) => tab.id),
    );
    const ids = Array.from(root.querySelectorAll('[id]'), (each) => each.id);
    expect(new Set(ids).size).toBe(8);
    expect(seen()).toEqual(['wj-pdf-thumbnails']);
  });

  it('shows the tab that the reader or the app chooses, and tells the app', async () => {
    const { app, tabs, seen, settle } = await opened();
    tabs()[1].click();
    await settle();
    expect([app.tab(), seen()]).toEqual(['outline', ['wj-pdf-outline']]);
    app.tab.set('thumbnails');
    await settle();
    expect(seen()).toEqual(['wj-pdf-thumbnails']);
  });

  it('goes round the tabs with the keys', async () => {
    const { app, tabs, press } = await opened();
    tabs()[0].focus();
    for (const [key, index] of [
      ['ArrowRight', 1],
      ['ArrowRight', 0],
      ['ArrowLeft', 1],
      ['Home', 0],
      ['End', 1],
    ] as const) {
      expect(await press(key)).toBe(true);
      expect(document.activeElement).toBe(tabs()[index]);
      expect(app.tab()).toBe(['thumbnails', 'outline'][index]);
    }
    expect(await press('Home', { ctrlKey: true })).toBe(false);
    expect(await press('ArrowDown')).toBe(false);
    expect(app.tab()).toBe('outline');
  });

  it('has no tabs with one list, and nothing with none', async () => {
    const { app, panel, all, tabs, seen, settle } = await opened((each) => {
      each.tabs.set(['outline']);
    });
    expect(tabs()).toEqual([]);
    expect(all('[role="tablist"], [role="tabpanel"]')).toEqual([]);
    expect(seen()).toEqual(['wj-pdf-outline']);
    // The choice of the app is left alone.
    expect(app.tab()).toBe('thumbnails');
    app.tabs.set([]);
    await settle();
    expect(panel.childElementCount).toBe(0);
  });

  it('lets the focus in an empty content, and not in one with rows', async () => {
    const { app, all, waitFor } = await opened((each) => each.src.set(null));
    const stops = () => all('[role="tabpanel"]').map((each) => each.getAttribute('tabindex'));
    expect(stops()).toEqual(['0', '0']);
    app.src.set(emptyPages([[600, 800]]));
    await waitFor(() => expect(stops()).toEqual([null, '0']));
  });

  it('has the attachments and the layers of the file when the app asks for them', async () => {
    const { app, all, tabs, seen, waitFor, settle } = await opened((each) => {
      each.src.set(layeredPage([{ name: 'Red' }]));
      each.tabs.set(['attachments', 'fileLayers']);
      each.tab.set('fileLayers');
    });
    expect(tabs().map((tab) => tab.ariaLabel)).toEqual(['Attachments', 'Layers of the document']);
    await waitFor(() => expect(all('[type="checkbox"]').length).toBe(1));
    const [first, second] = all('[role="tabpanel"]');
    expect(second.tabIndex).toBe(-1);
    tabs()[0].click();
    await waitFor(() => expect(first.textContent).toContain('no attachments'));
    expect([app.tab(), seen()]).toEqual(['attachments', ['wj-pdf-attachments']]);
    // Nothing in it can have the focus.
    expect(first.tabIndex).toBe(0);

    app.src.set(attachedFiles([{ key: 'a', name: 'a.txt', text: 'a' }]));
    await waitFor(() => expect(all('.wj-pdf-attachments button').length).toBe(1));
    await settle();
    expect([first.tabIndex, second.tabIndex]).toEqual([-1, 0]);
  });

  it('has the notes when the app asks for them', async () => {
    const { app, all, tabs, seen, waitFor, settle } = await opened((each) => {
      each.tabs.set(['thumbnails', 'notes']);
    });
    expect(tabs().map((tab) => tab.ariaLabel)).toEqual(['Pages', 'Notes']);
    expect(all('wj-pdf-notes')).toEqual([]);
    tabs()[1].click();
    await waitFor(() => expect(all('wj-pdf-notes-list').length).toBe(1));
    expect([app.tab(), seen()]).toEqual(['notes', ['wj-pdf-notes']]);
    const content = all('[role="tabpanel"]')[1];
    // There is a button for the layers: it has the focus itself.
    expect(content.tabIndex).toBe(-1);
    app.noteLayers.set(false);
    await settle();
    expect(all('wj-pdf-notes-list button:not([popover] *)')).toEqual([]);
    expect(content.tabIndex).toBe(0);
  });

  it('keeps the open branches, and the focus when the app changes the tab', async () => {
    const { app, all, tabs, waitFor, settle } = await opened((each) => each.tab.set('outline'));
    const rows = () => all('[role="treeitem"]');
    await waitFor(() => expect(rows().length).toBe(1));
    rows()[0].querySelector<HTMLElement>('.wj-pdf-outline-arrow')!.click();
    await settle();
    expect([rows().length, app.openEntries()?.size]).toEqual([2, 1]);
    expect(document.activeElement).toBe(rows()[0]);
    app.tab.set('thumbnails');
    await settle();
    expect(document.activeElement).toBe(tabs()[0]);
    app.tab.set('outline');
    await settle();
    expect(rows().length).toBe(2);
  });

  it('keeps the focus when the app takes a tab away', async () => {
    const { app, panel, all, tabs, waitFor, settle } = await opened();
    await waitFor(() => expect(all('[role="option"]').length).toBe(3));
    app.tabs.set(['outline', 'thumbnails']);
    await settle();
    all('[role="option"]')[1].focus();
    app.tabs.set(['outline']);
    await settle();
    expect(document.activeElement).toBe(panel);
    app.tabs.set(['thumbnails', 'outline']);
    await settle();
    tabs()[1].focus();
    app.tabs.set(['thumbnails']);
    await settle();
    expect(document.activeElement).toBe(panel);
  });

  it('draws its icons, although there is no toolbar', async () => {
    const { all } = await opened();
    const [icon] = all('.wj-pdf-side-panel-tab svg').map((each) => getComputedStyle(each));
    expect([icon.width, icon.fill]).toEqual(['20px', 'none']);
    expect(icon.stroke).toBe(icon.color);
  });

  it('gives its size to the lists, which have no edge of their own', async () => {
    const { panel, all, waitFor } = await opened();
    await waitFor(() => expect(all('[role="option"]').length).toBe(3));
    const list = all('wj-pdf-thumbnails')[0].getBoundingClientRect();
    const box = panel.getBoundingClientRect();
    expect(box.width).toBe(240);
    expect(list.width).toBe(239);
    expect(list.bottom).toBe(box.bottom);
    expect(list.top - box.top).toBe(44);
    const edges = all('wj-pdf-thumbnails, wj-pdf-outline').map(
      (each) => getComputedStyle(each).borderInlineEndWidth,
    );
    expect(edges).toEqual(['0px', '0px']);
  });
});
