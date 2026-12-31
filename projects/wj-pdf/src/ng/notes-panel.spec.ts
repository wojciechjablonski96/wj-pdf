import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { NEW } from '../../testing/note-samples';
import type { WjPdfSource } from '../core/loader';
import type { WjPdfNewNote } from '../core/note-types';
import { WjPdfNotesPanel } from './notes-panel';
import { provideWjPdf } from './provide';
import { WjPdfViewer } from './viewer';

@Component({
  imports: [WjPdfNotesPanel, WjPdfViewer],
  template: `
    <div style="display: flex; block-size: 500px">
      @if (isOpen()) {
        <wj-pdf-notes [layers]="layers()" [viewer]="viewer" />
      }
      <wj-pdf-viewer #viewer style="flex: 1" [src]="src()" />
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class App {
  readonly src = signal<WjPdfSource | null>('/wj-test/small.pdf');
  readonly layers = signal(true);
  readonly isOpen = signal(true);
  readonly viewer = viewChild.required(WjPdfViewer);
}

async function opened(prepare?: (app: App) => void) {
  TestBed.configureTestingModule({ providers: [provideWjPdf({ assets: '/wj-test/pdfjs/' })] });
  const fixture = TestBed.createComponent(App);
  const app = fixture.componentInstance;
  prepare?.(app);
  await fixture.whenStable();
  const { notes, status } = app.viewer();
  if (app.src()) {
    await vi.waitFor(() => expect(status()).toBe('ready'), { timeout: 20_000 });
  }
  const root = fixture.nativeElement as HTMLElement;
  await vi.waitFor(() => expect(root.querySelector('.wj-pdf-notes-list')).not.toBeNull());
  await fixture.whenStable();
  const panel = root.querySelector<HTMLElement>('.wj-pdf-notes-list')!;
  const all = (selector: string) => Array.from(panel.querySelectorAll<HTMLElement>(selector));
  const settle = () => fixture.whenStable();
  /** The first one with this name, or with these words. */
  const button = (name: string) =>
    all('button').find((each) => (each.ariaLabel ?? each.textContent.trim()) === name)!;
  return {
    app,
    notes,
    panel,
    all,
    button,
    settle,
    click: async (name: string) => {
      button(name).focus();
      button(name).click();
      await settle();
    },
    /** Opens a menu, and waits until its first entry has the focus. */
    open: async (name: string) => {
      button(name).focus();
      button(name).click();
      await vi.waitFor(() =>
        expect(document.activeElement?.closest('.wj-pdf-notes-menu')).not.toBeNull(),
      );
      await settle();
    },
    /** What is written in the rows of the two grids. */
    rows: () => all('[role="row"]').map((row) => row.textContent.replaceAll(/\s+/g, ' ').trim()),
    entries: () =>
      all('.wj-pdf-notes-menu:popover-open button').map((entry) => [
        entry.textContent.trim(),
        entry.ariaDisabled,
      ]),
    field: () => panel.querySelector<HTMLInputElement>('.wj-pdf-notes-field'),
    press: async (key: string, init: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
      document.activeElement!.dispatchEvent(event);
      await settle();
      return event.defaultPrevented;
    },
    said: () => panel.querySelector('[role="status"]')!.textContent,
    add: (id: string, more: object = {}) =>
      notes.add({ ...NEW.text, id, page: 1, text: `Text ${id}`, ...more } as WjPdfNewNote),
  };
}

const focused = () => document.activeElement;
const nameOfFocused = () => focused()?.ariaLabel ?? focused()?.textContent.trim();

describe('WjPdfNotesPanel, the layers', () => {
  it('has a row for each, with what can be done to it', async () => {
    const { notes, all, rows, settle, add } = await opened();
    notes.addLayer({ id: 'a', name: 'Mine' });
    notes.addLayer({ id: 'b', name: 'Closed', access: 'locked' });
    notes.addLayer({ id: 'c', name: 'Firm', access: 'fixed' });
    notes.setCurrentLayer('a');
    add('1', { layer: 'a' });
    notes.changeLayer('a', { visible: false });
    await settle();
    expect(rows()).toEqual(['Firm 0', 'Closed 0', 'Mine 1']);
    expect(
      all('[role="grid"] button, [role="grid"] [role="img"]').map((each) => [
        each.ariaLabel ?? each.textContent.replaceAll(/\s+/g, ' ').trim(),
        each.ariaPressed ?? each.ariaCurrent ?? each.ariaDisabled,
      ]),
    ).toEqual([
      ['Show the layer, Firm', 'true'],
      ['This layer cannot be changed', null],
      ['Show the layer, Closed', 'true'],
      ['Closed 0', 'true'],
      ['Lock the layer, Closed', 'true'],
      ['Show the layer, Mine', 'false'],
      ['Mine 1', 'true'],
      ['Lock the layer, Mine', 'false'],
      ['Options of the layer, Mine', null],
    ]);
  });

  it('adds one, and asks for its name', async () => {
    const { notes, button, click, field, press } = await opened();
    await click('Add a layer');
    expect(focused()).toBe(field());
    expect([field()!.value, field()!.ariaLabel]).toEqual(['Notes', 'Name of the layer']);
    expect(field()!.selectionEnd).toBe(5);
    field()!.value = 'Mine';
    expect(await press('Enter', { isComposing: true })).toBe(false);
    expect(await press('Enter')).toBe(true);
    expect(notes.layers().map(({ name }) => name)).toEqual(['Mine']);
    expect(field()).toBeNull();
    // Its name is a button again.
    expect(focused()).toBe(
      button('Options of the layer, Mine')
        .closest('[role="row"]')!
        .querySelector('.wj-pdf-notes-layer'),
    );
  });

  it('gives up a name with Escape, and keeps it when the reader leaves', async () => {
    const { notes, button, click, field, press, settle } = await opened();
    notes.addLayer({ id: 'a', name: 'Mine' });
    await settle();
    for (const [name, leave] of [
      ['Mine', () => press('Escape')],
      ['Yours', () => Promise.resolve(button('Add a layer').focus())],
    ] as const) {
      await click('Options of the layer, Mine');
      await click('Rename');
      field()!.value = 'Yours';
      await leave();
      await settle();
      expect(notes.layers()[0].name).toBe(name);
      expect(field()).toBeNull();
    }
  });

  it('shows, locks and chooses', async () => {
    const { notes, button, click, settle } = await opened();
    notes.addLayer({ id: 'a', name: 'A' });
    notes.addLayer({ id: 'b', name: 'B' });
    notes.setCurrentLayer('b');
    await settle();
    await click('Show the layer, A');
    expect(notes.layers()[0].visible).toBe(false);
    button('Options of the layer, A')
      .closest('[role="row"]')!
      .querySelector<HTMLElement>('.wj-pdf-notes-layer')!
      .click();
    expect(notes.currentLayer()).toBe('a');
    await click('Lock the layer, A');
    expect(notes.layers()[0].access).toBe('locked');
    expect(button('Options of the layer, A')).toBeUndefined();
    expect(nameOfFocused()).toBe('Lock the layer, A');
  });

  it('moves one with its menu, and the focus goes with it', async () => {
    const { notes, click, entries, open, said, settle } = await opened();
    notes.addLayer({ id: 'a', name: 'A' });
    notes.addLayer({ id: 'b', name: 'B' });
    await settle();
    await open('Options of the layer, A');
    expect(nameOfFocused()).toBe('Rename');
    expect(entries()).toEqual([
      ['Rename', null],
      ['Move up', 'false'],
      ['Move down', 'true'],
      ['Delete the layer', null],
    ]);
    await click('Move up');
    expect(notes.layers().map(({ id }) => id)).toEqual(['b', 'a']);
    expect(nameOfFocused()).toBe('Options of the layer, A');
    expect([entries(), said()]).toEqual([[], 'Moved']);
  });

  it('deletes one, and the focus goes to the one that takes its place', async () => {
    const { notes, click, open, said, settle, press } = await opened();
    notes.addLayer({ id: 'a', name: 'A' });
    notes.addLayer({ id: 'b', name: 'B' });
    await settle();
    await open('Options of the layer, B');
    await click('Delete the layer');
    expect(notes.layers().map(({ id }) => id)).toEqual(['a']);
    expect(nameOfFocused()).toBe('Options of the layer, A');
    expect(said()).toBe('Layer deleted');
    expect(await press('z', { code: 'KeyZ', ctrlKey: true })).toBe(true);
    expect(notes.layers().map(({ id }) => id)).toEqual(['a', 'b']);
    expect(said()).toBe('Undone\u00a0');
  });

  it('closes what the app took away', async () => {
    const { notes, click, entries, field, open, settle } = await opened();
    notes.addLayer({ id: 'a', name: 'A' });
    await settle();
    await open('Options of the layer, A');
    notes.changeLayer('a', { access: 'locked' });
    await settle();
    expect(entries()).toEqual([]);
    notes.changeLayer('a', { access: 'open' });
    await settle();
    await open('Options of the layer, A');
    await click('Rename');
    field()!.value = 'Mine';
    notes.changeLayer('a', { access: 'fixed' });
    await settle();
    expect([field(), notes.layers()[0].name]).toEqual([null, 'A']);
  });

  it('keeps the focus when what a menu is for goes away', async () => {
    const { notes, panel, entries, open, press, settle } = await opened();
    notes.addLayer({ id: 'a', name: 'A' });
    notes.addLayer({ id: 'b', name: 'B' });
    await settle();
    await open('Options of the layer, B');
    await press('z', { code: 'KeyZ', ctrlKey: true });
    expect([entries(), nameOfFocused()]).toEqual([[], 'Options of the layer, A']);
    await open('Options of the layer, A');
    await press('z', { code: 'KeyZ', ctrlKey: true });
    expect([entries(), focused()]).toEqual([[], panel]);
  });

  it('keeps Escape for a menu that is open', async () => {
    const { notes, panel, open, press, settle } = await opened();
    notes.addLayer({ id: 'a', name: 'A' });
    await settle();
    const heard = vi.fn();
    panel.parentElement!.addEventListener('keydown', heard);
    await open('Options of the layer, A');
    await press('Escape');
    expect(heard).not.toHaveBeenCalled();
    panel.querySelector<HTMLElement>('.wj-pdf-notes-menu:popover-open')!.hidePopover();
    await press('Escape');
    expect(heard).toHaveBeenCalledOnce();
  });

  it('leaves the name to the reader who writes it, whatever the app does', async () => {
    const { notes, click, field, open, press, settle } = await opened();
    notes.addLayer({ id: 'a', name: 'A' });
    notes.addLayer({ id: 'b', name: 'B' });
    await settle();
    await open('Options of the layer, A');
    await click('Rename');
    notes.changeLayer('a', { name: 'Theirs' });
    await settle();
    expect(field()!.value).toBe('Theirs');
    field()!.value = 'Mine';
    notes.changeLayer('a', { name: 'Again' });
    notes.moveLayer('a', 1);
    await settle();
    expect([field()!.value, focused()]).toEqual(['Mine', field()]);
    await press('Enter');
    expect(notes.layers()[1].name).toBe('Mine');
  });

  it('are not there when the app says so, nor in the menu of a note', async () => {
    const { notes, all, button, entries, open, settle, add } = await opened((app) => {
      app.layers.set(false);
    });
    notes.addLayer({ id: 'a', name: 'A' });
    notes.addLayer({ id: 'b', name: 'B' });
    add('1', { layer: 'a' });
    await settle();
    expect(button('Add a layer')).toBeUndefined();
    expect(all('[role="grid"]').length).toBe(1);
    await open('Options of the note, Text note, Text 1');
    expect(entries().map(([name]) => name)).toEqual(['Comment', 'Delete the note']);
  });

  it('adds none without a document', async () => {
    const { button, click, field, rows } = await opened((app) => app.src.set(null));
    expect(button('Add a layer').ariaDisabled).toBe('true');
    await click('Add a layer');
    expect([field(), rows()]).toEqual([null, []]);
  });
});

describe('WjPdfNotesPanel, the notes', () => {
  it('has a row for each, with its page, its colour and its comment', async () => {
    const { notes, all, panel, rows, settle, add } = await opened();
    expect(panel.textContent).toContain('There are no notes');
    notes.addLayer({ id: 'a', name: 'A' });
    notes.setCurrentLayer('a');
    add('1', { page: 2, color: '#ff0000', comment: 'Why?' });
    notes.add({ ...NEW.drawing, id: '2', page: 1 } as WjPdfNewNote);
    await settle();
    expect(rows().slice(1)).toEqual(['Page 1', 'Drawing', 'Page 2', 'Text 1 Why?']);
    expect(panel.textContent).not.toContain('There are no notes');
    expect(all('.wj-pdf-notes-note').map((each) => each.ariaLabel)).toEqual([
      'Drawing',
      'Text note, Text 1, Why?',
    ]);
    expect(all('.wj-pdf-notes-color')[1].style.background).toBe('rgb(255, 0, 0)');
  });

  it('goes to one, which gets the focus on its page', async () => {
    const { app, notes, all, click, settle, add } = await opened();
    add('1', { page: 3 });
    await settle();
    await click('Text note, Text 1');
    expect(notes.selected()).toBe('1');
    expect(all('[aria-selected="true"]').length).toBe(1);
    await vi.waitFor(() => {
      expect(focused()?.closest('wj-pdf-viewer')).not.toBeNull();
      expect(app.viewer().page()).toBe(3);
    }, 20_000);
  });

  it('takes a comment', async () => {
    const { notes, click, field, open, press, settle, add } = await opened();
    add('1', { comment: 'Why?' });
    await settle();
    await open('Options of the note, Text note, Text 1, Why?');
    await click('Comment');
    expect(focused()).toBe(field());
    expect([field()!.value, field()!.ariaLabel]).toEqual(['Why?', 'Comment']);
    field()!.value = 'Because\nof this';
    expect(await press('Enter')).toBe(false);
    expect(await press('Escape')).toBe(true);
    expect(notes.notes()[0].comment).toBe('Because\nof this');
    expect(field()).toBeNull();
    expect(nameOfFocused()).toBe('Options of the note, Text note, Text 1, Because of this');
  });

  it('leaves a comment to the reader who writes it, whatever the app does', async () => {
    const { notes, click, field, open, settle, add } = await opened();
    notes.addLayer({ id: 'a', name: 'A' });
    add('1', { layer: 'a' });
    add('2', { layer: 'a', page: 2 });
    await settle();
    await open('Options of the note, Text note, Text 1');
    await click('Comment');
    field()!.value = 'Mine';
    notes.change('1', { comment: 'Theirs', page: 2 });
    await settle();
    expect([field()!.value, focused()]).toEqual(['Mine', field()]);
    notes.changeLayer('a', { visible: false });
    await settle();
    expect(field()).toBeNull();
    expect(notes.notes().find(({ id }) => id === '1')!.comment).toBe('Mine');
  });

  it('keeps a comment when the reader leaves it for the lock of its layer', async () => {
    const { notes, click, button, field, open, settle, add } = await opened();
    notes.addLayer({ id: 'a', name: 'A' });
    add('1', { layer: 'a' });
    await settle();
    await open('Options of the note, Text note, Text 1');
    await click('Comment');
    field()!.value = 'Mine';
    const lock = button('Lock the layer, A');
    lock.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    lock.focus();
    await new Promise(requestAnimationFrame);
    lock.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    lock.click();
    await settle();
    expect(notes.layers().find(({ id }) => id === 'a')!.access).toBe('locked');
    expect(notes.notes()[0].comment).toBe('Mine');
    expect(field()).toBeNull();
  });

  it('keeps a comment when the app takes the panel away', async () => {
    const { app, notes, click, field, open, settle, add } = await opened();
    add('1');
    await settle();
    await open('Options of the note, Text note, Text 1');
    await click('Comment');
    field()!.value = 'Mine';
    app.isOpen.set(false);
    await settle();
    expect(notes.notes()[0].comment).toBe('Mine');
  });

  it('moves one to another layer', async () => {
    const { notes, click, entries, open, said, settle, add } = await opened();
    notes.addLayer({ id: 'a', name: 'A' });
    notes.addLayer({ id: 'b', name: 'B' });
    add('1', { layer: 'a' });
    await settle();
    await open('Options of the note, Text note, Text 1');
    expect(entries().map(([name]) => name)).toEqual(['Comment', 'Delete the note', 'B']);
    await click('B');
    expect([notes.notes()[0].layer, said()]).toEqual(['b', 'Moved']);
  });

  it('deletes them, and the focus stays in the panel', async () => {
    const { notes, panel, click, open, said, settle, add } = await opened();
    add('1');
    add('2');
    await settle();
    await open('Options of the note, Text note, Text 1');
    await click('Delete the note');
    expect([notes.notes().length, said()]).toEqual([1, 'Note deleted']);
    expect(nameOfFocused()).toBe('Options of the note, Text note, Text 2');
    await open('Options of the note, Text note, Text 2');
    await click('Delete the note');
    expect(focused()).toBe(panel);
  });

  it('shows more, and the focus goes to the first of the others', async () => {
    const { notes, all, button, click, settle, add } = await opened();
    notes.edit(() => {
      for (let index = 0; index < 502; index++) add(`${index}`);
    });
    await settle();
    expect(all('.wj-pdf-notes-note').length).toBe(500);
    await click('Show more');
    await settle();
    expect(all('.wj-pdf-notes-note').length).toBe(502);
    expect(button('Show more')).toBeUndefined();
    expect(nameOfFocused()).toBe('Text note, Text 500');
  });

  it('shows the row of the one that the reader selects on the page', async () => {
    const { notes, panel, all, settle, add } = await opened();
    for (let index = 0; index < 40; index++) add(`${index}`);
    await settle();
    expect(panel.scrollTop).toBe(0);
    notes.select('39');
    await settle();
    const { bottom } = all('[aria-selected="true"]')[0].getBoundingClientRect();
    expect(bottom).toBeLessThanOrEqual(panel.getBoundingClientRect().bottom + 1);
    expect(panel.scrollTop).toBeGreaterThan(0);
  });

  it('shows it as soon as the panel is seen again', async () => {
    const { notes, panel, settle, add } = await opened();
    for (let index = 0; index < 40; index++) add(`${index}`);
    await settle();
    const frame = panel.closest<HTMLElement>('wj-pdf-notes')!;
    frame.style.display = 'none';
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
    notes.select('39');
    await settle();
    frame.style.display = '';
    await vi.waitFor(() => expect(panel.scrollTop).toBeGreaterThan(0));
  });
});
