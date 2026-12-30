import {
  ChangeDetectionStrategy,
  Component,
  inject,
  LOCALE_ID,
  Service,
  signal,
  viewChild,
  type EnvironmentProviders,
  type Provider,
} from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';

import type { WjPdfCommands } from '../core/commands';
import type { WjPdfZoom } from '../core/engine';
import type { WjPdfSource } from '../core/loader';
import type { WjPdfTexts } from '../core/texts';
import { WJ_PDF_IT } from '../core/texts-it';
import { provideWjPdf } from './provide';
import { WjPdfToolbar } from './toolbar';
import { WjPdfViewer } from './viewer';

const FIFTY = '/wj-test/fifty.pdf';
const ASSETS = '/wj-test/pdfjs/';

@Component({
  imports: [WjPdfToolbar, WjPdfViewer],
  template: `
    <form [style.width.px]="width()" (submit)="submitted.set(true)">
      <wj-pdf-toolbar [commands]="commands()" [viewer]="other() ?? viewer" />
      <wj-pdf-viewer #viewer [src]="src()" [(page)]="page" [(zoom)]="zoom" />
    </form>
  `,
  styles: 'wj-pdf-viewer { height: 700px }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class App {
  readonly src = signal<WjPdfSource | null>(FIFTY);
  readonly width = signal(1000);
  readonly page = signal(1);
  readonly zoom = signal<WjPdfZoom>(1);
  readonly commands = signal<WjPdfCommands | null>(null);
  readonly submitted = signal(false);
  readonly other = signal<WjPdfViewer | null>(null);
  readonly viewer = viewChild.required(WjPdfViewer);
}

/** What an app reads its texts and its permissions from. */
@Service()
class Session {
  readonly texts = signal<Partial<WjPdfTexts>>({});
  readonly canTurn = signal(true);
}

async function opened(
  prepare?: (app: App) => void,
  ...providers: (EnvironmentProviders | Provider)[]
) {
  TestBed.configureTestingModule({
    providers: providers.length > 0 ? providers : [provideWjPdf({ assets: ASSETS })],
  });
  const fixture = TestBed.createComponent(App);
  const app = fixture.componentInstance;
  prepare?.(app);
  await fixture.whenStable();
  if (app.src() === FIFTY) {
    await vi.waitFor(() => expect(app.viewer().status()).toBe('ready'), { timeout: 20_000 });
    await fixture.whenStable();
  }
  return { app, fixture, bar: new Bar(fixture) };
}

/** The toolbar as the reader finds it, by the names of its commands. */
class Bar {
  readonly element: HTMLElement;

  constructor(private readonly fixture: ComponentFixture<App>) {
    this.element = (fixture.nativeElement as HTMLElement).querySelector('wj-pdf-toolbar')!;
  }

  find<E extends HTMLElement = HTMLElement>(name: string): E {
    const element = this.element.querySelector<E>(`[aria-label="${name}"]`) ?? this.entry(name);
    return element as E;
  }

  names(): string[] {
    const all = this.element.querySelectorAll<HTMLElement>('button, input, select');
    return Array.from(all, (each) => each.ariaLabel ?? each.textContent.trim());
  }

  async press(name: string): Promise<void> {
    this.find(name).click();
    await this.fixture.whenStable();
  }

  isOff(name: string): boolean {
    return this.find(name).ariaDisabled === 'true';
  }

  get field(): HTMLInputElement {
    return this.element.querySelector('input')!;
  }

  get list(): HTMLSelectElement {
    return this.element.querySelector('select')!;
  }

  get menu(): HTMLElement | null {
    return this.element.querySelector('[popover]');
  }

  async write(text: string): Promise<void> {
    this.field.focus();
    this.field.value = text;
    this.field.dispatchEvent(new Event('input', { bubbles: true }));
    await this.fixture.whenStable();
  }

  /** Whether the browser may go on with the key. */
  async key(key: string, target: HTMLElement = this.field): Promise<boolean> {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    const goesOn = target.dispatchEvent(event);
    await this.fixture.whenStable();
    return goesOn;
  }

  async take(value: string): Promise<void> {
    this.list.value = value;
    this.list.dispatchEvent(new Event('change', { bubbles: true }));
    await this.fixture.whenStable();
  }

  chosen(): string {
    return this.list.selectedOptions[0]!.textContent.trim();
  }

  private entry(name: string): HTMLElement | undefined {
    const entries = this.element.querySelectorAll<HTMLElement>('[popover] button');
    return Array.from(entries).find((each) => each.textContent.trim() === name);
  }
}

const isOpen = (menu: HTMLElement | null) => menu?.matches(':popover-open') ?? false;

describe('WjPdfToolbar', () => {
  it('goes through the pages', async () => {
    const { app, bar } = await opened();
    expect(bar.element.role).toBe('group');
    expect(bar.element.ariaLabel).toBe('PDF toolbar');
    expect(bar.element.textContent).toContain('of 50');
    expect(bar.isOff('Previous page')).toBe(true);
    await bar.press('Previous page');
    expect(app.page()).toBe(1);

    await bar.press('Next page');
    await vi.waitFor(() => expect(app.page()).toBe(2));
    expect(bar.field.value).toBe('2');
    await bar.press('Last page');
    await vi.waitFor(() => expect(app.page()).toBe(50));
    expect(bar.isOff('Next page')).toBe(true);
    expect(bar.isOff('Last page')).toBe(true);
    await bar.press('First page');
    await vi.waitFor(() => expect(app.page()).toBe(1));
  });

  it('goes to the page that the reader writes, and only then', async () => {
    const { app, bar } = await opened();
    await bar.write('7');
    expect(app.page()).toBe(1);
    // The app may have the toolbar in a form.
    expect(await bar.key('Enter')).toBe(false);
    await vi.waitFor(() => expect(app.page()).toBe(7));
    expect(app.submitted()).toBe(false);

    await bar.write('9');
    bar.field.blur();
    await vi.waitFor(() => expect(app.page()).toBe(9));
  });

  it('puts back the page when there is no such page, or with Esc', async () => {
    const { app, bar } = await opened();
    await bar.write('99');
    await bar.key('Enter');
    expect(bar.field.value).toBe('1');
    await bar.write('8');
    // The first Esc is ours, the next one is of whatever the toolbar is in.
    expect(await bar.key('Escape')).toBe(false);
    expect(bar.field.value).toBe('1');
    expect(await bar.key('Escape')).toBe(true);
    bar.field.blur();
    expect(app.page()).toBe(1);
  });

  it('does not keep what was written for another document', async () => {
    const { app, fixture, bar } = await opened();
    await bar.write('8');
    app.src.set(null);
    await fixture.whenStable();
    expect(bar.field.value).toBe('1');
  });

  it('does not keep what was written for another viewer', async () => {
    const { app, fixture, bar } = await opened();
    const other = TestBed.createComponent(App);
    await vi.waitFor(() => expect(other.componentInstance.viewer().status()).toBe('ready'));
    await bar.write('8');
    app.other.set(other.componentInstance.viewer());
    await fixture.whenStable();
    expect(bar.field.value).toBe('1');
  });

  it('puts back the page also when the keys are faster than the drawing', async () => {
    const { bar } = await opened();
    for (const key of ['Enter', 'Escape']) {
      bar.field.value = '99';
      bar.field.dispatchEvent(new Event('input', { bubbles: true }));
      await bar.key(key);
      expect(bar.field.value, key).toBe('1');
    }
  });

  it('selects the page at the first click, and then lets the reader place the cursor', async () => {
    const { field } = (await opened((app) => app.page.set(12))).bar;
    const selected = () => field.value.slice(field.selectionStart!, field.selectionEnd!);
    // As WebKit does: when the button goes up it puts the cursor where the click is, after the events.
    const click = () => {
      field.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      field.focus();
      const isLeft = field.dispatchEvent(new MouseEvent('mouseup', { cancelable: true }));
      field.click();
      if (isLeft) {
        field.setSelectionRange(1, 1);
      }
    };
    click();
    expect(selected()).toBe('12');
    click();
    expect(selected()).toBe('');
  });

  it('keeps Esc for itself only when it has something to undo or to close', async () => {
    const { bar } = await opened();
    // The dialogs of Angular Material listen to the key, and do not ask who has used it.
    const outside = vi.fn();
    bar.element.parentElement!.addEventListener('keydown', outside);
    await bar.write('8');
    await bar.key('Escape');
    const button = bar.find('More commands');
    await bar.press('More commands');
    await bar.key('Escape', button);
    expect(outside).not.toHaveBeenCalled();
    bar.menu!.hidePopover();
    await bar.key('Escape', button);
    await bar.key('Escape');
    expect(outside).toHaveBeenCalledTimes(2);
  });

  it('tells the number of pages with the field', async () => {
    const { bar } = await opened();
    const id = bar.field.getAttribute('aria-describedby')!;
    expect(document.getElementById(id)?.textContent).toBe('of 50');
  });

  it('takes a language written with an underscore, as Angular does', async () => {
    const locale = { provide: LOCALE_ID, useValue: 'en_US' };
    const { bar } = await opened(undefined, provideWjPdf({ assets: ASSETS }), locale);
    expect(bar.chosen()).toBe('100%');
  });

  it('changes the zoom, and shows the one in use', async () => {
    const { app, fixture, bar } = await opened();
    expect(bar.chosen()).toBe('100%');
    await bar.press('Zoom in');
    expect(app.zoom()).toBe(1.2);
    expect(bar.chosen()).toBe('120%');
    await bar.press('Zoom out');
    expect(bar.chosen()).toBe('100%');
    expect(bar.list.textContent).not.toContain('120%');
    await bar.take('150');
    expect(app.zoom()).toBe(1.5);
    await bar.take('page-fit');
    expect(app.zoom()).toBe('page-fit');
    expect(bar.chosen()).toBe('Whole page');
    app.zoom.set(10);
    await fixture.whenStable();
    expect(bar.chosen()).toBe('1,000%');
    expect(bar.isOff('Zoom in')).toBe(true);
  });

  it('turns the pages', async () => {
    const { app, bar } = await opened();
    await bar.press('Rotate clockwise');
    expect(app.viewer().rotation()).toBe(90);
    await bar.press('Rotate counterclockwise');
    await bar.press('Rotate counterclockwise');
    expect(app.viewer().rotation()).toBe(270);
  });

  it('is off without a document', async () => {
    const { app, bar } = await opened((app) => app.src.set(null));
    expect(bar.element.textContent).not.toContain('of ');
    expect([bar.field.disabled, bar.list.disabled]).toEqual([true, true]);
    for (const name of ['Zoom in', 'Zoom out', 'Next page', 'Last page', 'Rotate clockwise']) {
      expect(bar.isOff(name), name).toBe(true);
      await bar.press(name);
    }
    expect(app.zoom()).toBe(1);
    expect(app.viewer().rotation()).toBe(0);
  });

  it('shows how much of the document has arrived', async () => {
    const { app, fixture, bar } = await opened((app) => app.src.set('/wj-test/stuck.pdf'));
    const line = bar.find('Loading');
    expect(line.role).toBe('progressbar');
    expect(line.ariaValueNow).toBeNull();
    app.src.set(FIFTY);
    await vi.waitFor(() => expect(app.viewer().status()).toBe('ready'), { timeout: 20_000 });
    await fixture.whenStable();
    expect(bar.find('Loading')).toBeUndefined();
  });

  it.each(['ltr', 'rtl'])(
    'runs along the whole line when the length is unknown, %s',
    async (dir) => {
      const { bar } = await opened((app) => app.src.set('/wj-test/stuck.pdf'));
      bar.element.dir = dir;
      const line = bar.find('Loading');
      const piece = line.firstElementChild!;
      const [animation] = piece.getAnimations();
      const { left, width } = line.getBoundingClientRect();
      animation!.pause();
      const places = [0.25, 0.5, 0.75].map((part) => {
        animation!.currentTime = part * 1400;
        const box = piece.getBoundingClientRect();
        return (box.left + box.width / 2 - left) / width;
      });
      expect(places[0]).toBeLessThan(0.3);
      expect(places[1]).toBeCloseTo(0.5, 1);
      expect(places[2]).toBeGreaterThan(0.7);
    },
  );
});

describe('WjPdfToolbar, its menu', () => {
  it('closes after a command, and gives the focus back to its button', async () => {
    const { bar } = await opened();
    const button = bar.find('More commands');
    await bar.press('More commands');
    expect(isOpen(bar.menu)).toBe(true);
    // It is off: nothing happens.
    await bar.press('First page');
    expect(isOpen(bar.menu)).toBe(true);
    bar.find('Last page').focus();
    await bar.press('Last page');
    expect(isOpen(bar.menu)).toBe(false);
    expect(document.activeElement).toBe(button);
  });

  it('stays open after a turn', async () => {
    const { bar } = await opened();
    await bar.press('More commands');
    await bar.press('Rotate clockwise');
    expect(isOpen(bar.menu)).toBe(true);
  });

  it('has an id of its own in each toolbar', async () => {
    const { bar } = await opened();
    const other = TestBed.createComponent(App);
    await other.whenStable();
    expect(new Bar(other).menu!.id).not.toBe(bar.menu!.id);
  });
});

describe('WjPdfToolbar, what the app decides', () => {
  const PAGE = ['Previous page', 'Next page', 'Page'];
  const ZOOM = ['Zoom out', 'Zoom in', 'Zoom'];
  const ENDS = ['First page', 'Last page'];
  const TURNS = ['Rotate clockwise', 'Rotate counterclockwise'];

  it('shows the commands that the app wants, also while it is open', async () => {
    const { app, fixture, bar } = await opened((app) => app.src.set(null));
    const shown = async (commands: WjPdfCommands) => {
      app.commands.set(commands);
      await fixture.whenStable();
      return bar.names();
    };
    const lines = () => bar.element.querySelectorAll('hr').length;
    expect(bar.names()).toEqual([...PAGE, ...ZOOM, 'More commands', ...ENDS, ...TURNS]);
    expect(lines()).toBe(1);
    expect(await shown({ page: false })).toEqual([...ZOOM, 'More commands', ...TURNS]);
    expect(lines()).toBe(0);
    expect(await shown({ rotation: false })).toEqual([...PAGE, ...ZOOM, 'More commands', ...ENDS]);
    expect(lines()).toBe(0);
    await bar.press('More commands');
    expect(isOpen(bar.menu)).toBe(true);
    expect(await shown({ page: false, rotation: false })).toEqual(ZOOM);
    expect(bar.menu).toBeNull();
    expect(await shown({ page: false, rotation: false, zoom: false })).toEqual([]);
    expect(bar.element.getBoundingClientRect().height).toBe(44);
  });

  it('asks the whole app for what the toolbar does not say', async () => {
    const commands = { page: false, zoom: false };
    const { bar } = await opened(
      (app) => app.commands.set({ zoom: true }),
      provideWjPdf({ assets: ASSETS, commands }),
    );
    expect(bar.names()).toEqual([...ZOOM, 'More commands', ...TURNS]);
  });

  it('follows the functions of the app', async () => {
    const { fixture, bar } = await opened(
      undefined,
      provideWjPdf({
        assets: ASSETS,
        texts: () => inject(Session).texts(),
        commands: () => ({ rotation: inject(Session).canTurn() }),
      }),
    );
    expect(bar.names()).toContain('Rotate clockwise');
    const session = TestBed.inject(Session);
    session.canTurn.set(false);
    session.texts.set(WJ_PDF_IT);
    await fixture.whenStable();
    expect(bar.names()).toEqual([
      'Pagina precedente',
      'Pagina successiva',
      'Pagina',
      'Riduci',
      'Ingrandisci',
      'Zoom',
      'Altri comandi',
      'Prima pagina',
      'Ultima pagina',
    ]);
    expect(bar.element.textContent).toContain('di 50');
    expect(bar.find('Riduci').title).toBe('Riduci');
  });

  it('takes some texts of the app, fixed', async () => {
    const texts = { nextPage: 'Avanti' };
    const { bar } = await opened(undefined, provideWjPdf({ assets: ASSETS, texts }));
    expect(bar.names().slice(0, 2)).toEqual(['Previous page', 'Avanti']);
  });
});

describe('WjPdfToolbar, its width', () => {
  it.each([1000, 760, 759, 420, 320])('keeps everything inside at %d pixels', async (width) => {
    const { bar } = await opened((app) => app.width.set(width));
    const { left, right } = bar.element.getBoundingClientRect();
    expect(right - left).toBe(width);
    const shown = bar.names().filter((name) => bar.find(name).getClientRects().length > 0);
    const small = ['Page', 'Zoom', 'More commands'];
    expect(shown).toEqual(width < 760 ? small : [...PAGE_AND_ZOOM, 'More commands']);
    for (const name of shown) {
      const box = bar.find(name).getBoundingClientRect();
      expect(box.left, name).toBeGreaterThanOrEqual(left);
      expect(box.right, name).toBeLessThanOrEqual(right);
    }
  });

  it('keeps everything inside also with long texts', async () => {
    const texts = { ...WJ_PDF_IT, pageCount: () => 'di 100.000' };
    const { bar } = await opened(
      (app) => app.width.set(320),
      provideWjPdf({ assets: ASSETS, texts }),
    );
    const { right } = bar.element.getBoundingClientRect();
    expect(bar.find('Altri comandi').getBoundingClientRect().right).toBeLessThanOrEqual(right - 8);
    const list = bar.list.getBoundingClientRect();
    expect(list.right).toBeLessThanOrEqual(bar.find('Altri comandi').getBoundingClientRect().left);
    expect(list.width).toBeGreaterThan(80);
    const count = document.getElementById(bar.field.getAttribute('aria-describedby')!)!;
    expect(count.getBoundingClientRect().right).toBeLessThanOrEqual(list.left);
  });

  it('leaves the space to what the app has beside it', async () => {
    const { bar } = await opened();
    const row = document.createElement('div');
    row.style.cssText = 'display: flex; inline-size: 900px';
    const save = document.createElement('button');
    save.textContent = 'Save a copy';
    document.body.append(row);
    row.append(save);
    const alone = save.getBoundingClientRect().width;
    row.prepend(bar.element);
    bar.element.style.padding = '4px';
    const box = save.getBoundingClientRect();
    expect(box.width).toBeCloseTo(alone, 0);
    expect(box.right).toBeCloseTo(row.getBoundingClientRect().right, 0);
    row.remove();
  });

  it('keeps its height in a column that is too short', async () => {
    const { bar } = await opened();
    const column = bar.element.parentElement!;
    column.style.cssText = 'display: flex; flex-direction: column; block-size: 100px';
    expect(bar.element.getBoundingClientRect().height).toBe(44);
  });

  const PAGE_AND_ZOOM = ['Previous page', 'Next page', 'Page', 'Zoom out', 'Zoom in', 'Zoom'];
});
