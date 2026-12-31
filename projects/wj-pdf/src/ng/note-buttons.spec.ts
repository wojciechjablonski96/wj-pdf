import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type { WjPdfCommands } from '../core/commands';
import type { WjPdfSource } from '../core/loader';
import type { WjPdfNoteButton } from '../core/note-types';
import { deferred } from '../../testing/deferred';
import { pictureOf } from '../../testing/pictures';
import { provideWjPdf } from './provide';
import { WjPdfToolbar } from './toolbar';
import { WjPdfViewer } from './viewer';

@Component({
  imports: [WjPdfToolbar, WjPdfViewer],
  template: `
    <div [style.width.px]="width()">
      <wj-pdf-toolbar [commands]="commands()" [noteTools]="tools()" [viewer]="viewer" />
      <wj-pdf-viewer #viewer [src]="src()" />
    </div>
  `,
  styles: 'wj-pdf-viewer { height: 500px }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class App {
  readonly src = signal<WjPdfSource | null>('/wj-test/small.pdf');
  readonly width = signal(1100);
  readonly commands = signal<WjPdfCommands | null>({ notes: true });
  readonly tools = signal<readonly WjPdfNoteButton[] | null>(null);
  readonly viewer = viewChild.required(WjPdfViewer);
}

const TOOLS = ['Highlight', 'Write', 'Draw', 'Add a picture', 'Add a signature'];

async function opened(prepare?: (app: App) => void) {
  TestBed.configureTestingModule({
    providers: [provideWjPdf({ assets: '/wj-test/pdfjs/' })],
  });
  const fixture = TestBed.createComponent(App);
  const app = fixture.componentInstance;
  prepare?.(app);
  await fixture.whenStable();
  const { notes, status } = app.viewer();
  if (app.src()) {
    await vi.waitFor(() => expect(status()).toBe('ready'), { timeout: 20_000 });
  }
  const bar = (fixture.nativeElement as HTMLElement).querySelector('wj-pdf-toolbar')!;
  if (app.commands()?.notes) {
    await vi.waitFor(() => expect(bar.querySelector('.wj-pdf-note-buttons')).not.toBeNull());
  }
  await fixture.whenStable();

  const seen = () =>
    Array.from(bar.querySelectorAll<HTMLElement>('button, input')).filter(
      (each) => each.getClientRects().length > 0,
    );
  const nameOf = (each: HTMLElement) =>
    each.ariaLabel ?? each.closest('label')?.textContent.trim() ?? each.textContent.trim();
  /** Only what the reader sees. */
  const find = <E extends HTMLElement>(name: string) =>
    seen().find((each) => nameOf(each) === name) as E;
  return {
    app,
    bar,
    find,
    fixture,
    notes,
    names: () => seen().map(nameOf),
    /** With the mouse, or with the keyboard, which counts no clicks. */
    press: async (name: string, detail = 1) => {
      find(name).dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
      await fixture.whenStable();
    },
    look: () => bar.querySelector<HTMLElement>('.wj-pdf-toolbar-look:popover-open'),
    menu: () => bar.querySelector<HTMLElement>('.wj-pdf-note-buttons [id]:popover-open'),
    spoken: () => bar.querySelector('.wj-pdf-note-buttons [role="status"]')!.textContent,
    write: () =>
      notes.add({
        kind: 'drawing',
        page: 1,
        lines: [[10, 10, 50, 50]],
        color: '#e03131',
        thickness: 2,
        opacity: 1,
      }),
  };
}

describe('The buttons for the notes', () => {
  it('are there only when the app wants them', async () => {
    const { app, bar, fixture, names } = await opened((app) => app.commands.set(null));
    expect(bar.querySelector('.wj-pdf-note-buttons')).toBeNull();
    expect(names()).not.toContain('Undo');
    app.commands.set({ notes: true });
    await vi.waitFor(() => expect(names()).toContain('Undo'));
    app.tools.set(['drawing']);
    await fixture.whenStable();
    expect(names()).toContain('Draw');
    expect(names()).not.toContain('Write');
  });

  it('are off without a document', async () => {
    const { find, notes, press } = await opened((app) => app.src.set(null));
    for (const name of [...TOOLS, 'Undo', 'Redo']) {
      expect(find(name).ariaDisabled, name).toBe('true');
    }
    await press('Draw');
    expect(notes.tool()).toBeNull();
  });

  it('take a tool, show what it begins with, and put it down', async () => {
    const { find, look, names, notes, press } = await opened();
    await press('Draw');
    expect(notes.tool()).toBe('drawing');
    expect(find('Draw').ariaPressed).toBe('true');
    expect(look()!.ariaLabel).toBe('Draw');
    expect(names()).toEqual(expect.arrayContaining(['Black', 'Red', 'Thickness', 'Opacity']));
    await press('Write');
    expect(notes.tool()).toBe('text');
    expect(look()!.ariaLabel).toBe('Write');
    expect(names()).toContain('Size');
    expect(names()).not.toContain('Thickness');
    await press('Write');
    expect(notes.tool()).toBeNull();
    expect(look()).toBeNull();
  });

  it('open it with the arrow down too, for the tool in use', async () => {
    const { find, look, notes, press } = await opened();
    const down = () =>
      find('Write').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
      );
    expect(down()).toBe(true);
    await press('Write', 0);
    expect(notes.tool()).toBe('text');
    expect(look()).toBeNull();
    expect(down()).toBe(false);
    expect(look()).not.toBeNull();
    expect(document.activeElement).toBe(find('Black'));
    await vi.waitFor(() => expect(find('Write').ariaExpanded).toBe('true'));
    // It is already open.
    expect(down()).toBe(false);
    expect(look()).not.toBeNull();
  });

  it('open under the button', async () => {
    const { find, look, press } = await opened();
    await press('Highlight');
    const button = find('Highlight').getBoundingClientRect();
    const box = look()!.getBoundingClientRect();
    expect(box.top).toBeGreaterThanOrEqual(button.bottom);
    expect(box.top - button.bottom).toBeLessThan(20);
    expect(box.left).toBeLessThan(button.right);
    expect(box.right).toBeGreaterThan(button.left);
  });

  it('open nothing when the app takes the tool', async () => {
    const { find, fixture, look, notes } = await opened();
    notes.tool.set('drawing');
    await fixture.whenStable();
    expect(find('Draw').ariaPressed).toBe('true');
    expect(look()).toBeNull();
  });

  it('change the colour and the numbers of a new note', async () => {
    const { find, fixture, notes, press } = await opened();
    await press('Draw');
    await press('Blue');
    expect(find('Blue').ariaPressed).toBe('true');
    expect(find('Red').ariaPressed).toBe('false');
    const slide = async (name: string, value: string) => {
      const slider = find<HTMLInputElement>(name);
      slider.value = value;
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      await fixture.whenStable();
    };
    expect(find<HTMLInputElement>('Thickness').value).toBe('2');
    expect(find<HTMLInputElement>('Opacity').value).toBe('1');
    await slide('Thickness', '6');
    await slide('Opacity', '0.5');
    expect(notes.style().drawing).toEqual({ color: '#3558a8', thickness: 6, opacity: 0.5 });
    expect(find('Thickness').getAttribute('aria-valuetext')).toBe('6');
    expect(find('Opacity').getAttribute('aria-valuetext')).toBe('50%');
  });
});

describe('The buttons for the notes, a picture', () => {
  const FAILURE = '.wj-pdf-toolbar-failure:popover-open';

  /** As the window of the system does, which a test cannot open. */
  function choose(bar: Element, ...files: File[]) {
    const picker = bar.querySelector<HTMLInputElement>('.wj-pdf-note-buttons input[type="file"]')!;
    const data = new DataTransfer();
    files.forEach((file) => data.items.add(file));
    picker.files = data.files;
    picker.dispatchEvent(new Event('change'));
    return picker;
  }

  const spyOnPicker = () =>
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined);

  afterEach(() => vi.restoreAllMocks());

  it('comes from a file, and has the focus', async () => {
    const { bar, notes, press } = await opened();
    const click = spyOnPicker();
    await press('Draw');
    await press('Add a picture');
    expect(click).toHaveBeenCalledOnce();
    const picker = choose(bar, new File([await pictureOf('png', 40, 20)], 'flag.png'));
    expect(picker.value).toBe('');
    await vi.waitFor(() => expect(notes.notes()).toMatchObject([{ kind: 'picture', page: 1 }]));
    expect(notes.tool()).toBeNull();
    await vi.waitFor(() => expect(document.activeElement!.className).toContain('note-frame'));
    expect(bar.querySelector(FAILURE)).toBeNull();
  });

  it('is not there when the file has none, and the reader is told', async () => {
    // There is room for the message at the left of its button.
    const { bar, find, notes, spoken } = await opened((app) =>
      app.commands.set({ notes: true, print: false }),
    );
    choose(bar, new File(['words'], 'flag.png', { type: 'image/png' }));
    await vi.waitFor(() => expect(bar.querySelector(FAILURE)).not.toBeNull());
    const failure = bar.querySelector(FAILURE)!;
    expect(failure.textContent).toContain('must be a PNG, a JPEG or a WebP');
    expect(spoken()).toContain('was not added');
    const [button, box] = [find('Add a picture'), failure].map((each) =>
      each.getBoundingClientRect(),
    );
    expect(box.top).toBeGreaterThanOrEqual(button.bottom);
    expect(box.right).toBeCloseTo(button.right, 0);
    expect(notes.notes()).toEqual([]);
  });

  it('is not asked for without a document, nor when the reader changes their mind', async () => {
    const { bar, press, spoken } = await opened((app) => app.src.set(null));
    const click = spyOnPicker();
    await press('Add a picture');
    expect(click).not.toHaveBeenCalled();
    choose(bar);
    expect(spoken()).toBe('');
  });

  it('shows nothing when the toolbar is gone meanwhile', async () => {
    const { app, bar, fixture } = await opened();
    const show = vi.spyOn(HTMLElement.prototype, 'showPopover');
    const file = new File(['words'], 'flag.png');
    const bytes = deferred<ArrayBuffer>();
    const read = vi.spyOn(file, 'arrayBuffer').mockReturnValue(bytes.promise);
    choose(bar, file);
    await vi.waitFor(() => expect(read).toHaveBeenCalledOnce());
    app.commands.set({ notes: false });
    await fixture.whenStable();
    bytes.resolve(new ArrayBuffer(5));
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(show).not.toHaveBeenCalled();
  });

  it('closes the menu, where the toolbar is narrow', async () => {
    const { bar, find, menu, press } = await opened((app) => app.width.set(700));
    const click = spyOnPicker();
    find('Notes').click();
    expect(menu()).not.toBeNull();
    await press('Add a picture');
    expect(menu()).toBeNull();
    expect(click).toHaveBeenCalledOnce();
    choose(bar, new File(['words'], 'flag.png'));
    await vi.waitFor(() => expect(bar.querySelector(FAILURE)).not.toBeNull());
    expect(bar.querySelector(FAILURE)!.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      find('Notes').getBoundingClientRect().bottom,
    );
  });
});

describe('The buttons for the notes, undo and redo', () => {
  it('go back and forth, and say it', async () => {
    const { find, fixture, notes, press, spoken, write } = await opened();
    write();
    write();
    await fixture.whenStable();
    expect(find('Undo').ariaDisabled).toBe('false');
    expect(find('Redo').ariaDisabled).toBe('true');
    await press('Undo');
    const first = spoken();
    expect(first.trim()).toBe('Undone');
    await press('Undo');
    expect(spoken().trim()).toBe('Undone');
    expect(spoken()).not.toBe(first);
    expect(notes.notes()).toHaveLength(0);
    await press('Redo');
    expect(spoken().trim()).toBe('Redone');
    expect(notes.notes()).toHaveLength(1);
  });

  it('have their keys in the whole toolbar, when the app wants the buttons', async () => {
    const { app, find, fixture, notes, write } = await opened();
    write();
    const undo = () =>
      find('Zoom in').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true, bubbles: true }),
      );
    app.commands.set({ notes: false });
    await fixture.whenStable();
    undo();
    expect(notes.notes()).toHaveLength(1);
    app.commands.set({ notes: true });
    await fixture.whenStable();
    undo();
    expect(notes.notes()).toHaveLength(0);
  });
});

describe('The buttons for the notes, Escape', () => {
  it('closes what is open first, and then puts down the tool', async () => {
    const { find, fixture, look, notes, press } = await opened();
    const escape = () =>
      find('Draw').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    await press('Draw');
    escape();
    expect(notes.tool()).toBe('drawing');
    // The browser does it, with a real key.
    look()!.hidePopover();
    escape();
    await fixture.whenStable();
    expect(notes.tool()).toBeNull();
  });
});

describe('The buttons for the notes, where the toolbar is narrow', () => {
  it('are in one menu, which stays open to choose the look', async () => {
    const { find, menu, names, notes, press } = await opened((app) => app.width.set(900));
    expect(names()).toContain('Notes');
    expect(names()).not.toContain('Draw');
    find('Notes').click();
    expect(menu()).not.toBeNull();
    expect(names()).toEqual(expect.arrayContaining([...TOOLS, 'Undo', 'Redo']));
    await press('Draw');
    expect(notes.tool()).toBe('drawing');
    expect(menu()).not.toBeNull();
    expect(names()).toContain('Thickness');
    expect(find('Notes, Draw').classList).toContain('wj-pdf-toolbar-on');
  });

  it('close when the keyboard takes the tool for the text, which opens a field', async () => {
    const { find, menu, notes, press } = await opened((app) => app.width.set(900));
    find('Notes').click();
    await press('Write', 0);
    expect(notes.tool()).toBe('text');
    expect(menu()).toBeNull();
  });

  it('leave nothing open when the width changes', async () => {
    const { app, bar, find, fixture, press } = await opened();
    await press('Draw');
    expect(find('Draw').ariaExpanded).not.toBeNull();
    app.width.set(900);
    await fixture.whenStable();
    expect(bar.querySelector('.wj-pdf-toolbar-look')!.getClientRects()).toHaveLength(0);
  });

  it.each([1100, 1000, 999, 760, 420, 320])('stay inside at %d pixels', async (width) => {
    const { bar } = await opened((app) => {
      app.width.set(width);
      app.commands.set({ notes: true, sidePanel: true });
    });
    const { left, right } = bar.getBoundingClientRect();
    const all = Array.from(bar.querySelectorAll('button, select')).filter(
      (each) => each.getClientRects().length > 0,
    );
    for (const each of all) {
      const box = each.getBoundingClientRect();
      expect(box.left, each.outerHTML).toBeGreaterThanOrEqual(left);
      expect(box.right, each.outerHTML).toBeLessThanOrEqual(right);
    }
  });
});
