import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  Injector,
  LOCALE_ID,
  signal,
  viewChild,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { NEW } from '../../testing/note-samples';
import type { WjPdfNotesData } from '../core/note-types';
import { WJ_PDF_IT } from '../core/texts-it';
import { provideWjPdf } from './provide';
import { WjPdfViewer } from './viewer';

/** An app that applies its notes when the document is open, as the guide says. */
@Component({
  imports: [WjPdfViewer],
  template: `<p>{{ count() }}</p>
    <wj-pdf-viewer [src]="src()" (loaded)="loaded()" />`,
  styles: 'wj-pdf-viewer { width: 1000px; height: 700px }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class App {
  readonly src = signal<string | null>('/wj-test/three.pdf');
  readonly viewer = viewChild.required(WjPdfViewer);
  /** A signal of the app over one of the notes. */
  readonly count = computed(() => this.viewer().notes.notes().length);
  readonly answers: string[] = [];
  saved: WjPdfNotesData | null = null;

  loaded(): void {
    this.answers.push(this.saved ? this.viewer().notes.apply(this.saved).status : 'nothing');
  }
}

const until = (check: () => void) => vi.waitFor(check, { timeout: 20_000, interval: 10 });

async function opened() {
  TestBed.configureTestingModule({
    providers: [
      provideWjPdf({ assets: '/wj-test/pdfjs/', texts: WJ_PDF_IT }),
      { provide: LOCALE_ID, useValue: 'it' },
    ],
  });
  const fixture = TestBed.createComponent(App);
  const app = fixture.componentInstance;
  const root = fixture.nativeElement as HTMLElement;
  const shown = () => root.querySelector('p')?.textContent;
  const said = () => [...root.querySelectorAll('[role=status]')].at(-1)!.textContent;
  await until(() => expect(app.answers).toEqual(['nothing']));
  return { app, notes: app.viewer().notes, shown, said, root };
}

describe('WjPdfViewer, its notes', () => {
  it('has them for the open document, and forgets them with it', async () => {
    const { app, notes, shown } = await opened();
    notes.add(NEW.text);
    expect(notes.layers()).toMatchObject([{ name: 'Note' }]);
    await until(() => expect(shown()).toBe('1'));

    app.src.set('/wj-test/fifty.pdf');
    await until(() => expect(app.answers).toHaveLength(2));
    expect(notes.notes()).toEqual([]);
    await until(() => expect(shown()).toBe('0'));
    app.src.set(null);
    await until(() => expect(notes.export()).toBeNull());
  });

  it('says what the keys did, also when it is the same again', async () => {
    const { notes, said, root } = await opened();
    const undo = () =>
      root
        .querySelector('.wj-pdf-scroller')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    expect(said()).toBe('');
    notes.add(NEW.text);
    notes.add(NEW.text);
    undo();
    await until(() => expect(said()).toBe('Annullato'));
    undo();
    // Not the same words for a screen reader, that says only what changes.
    await until(() => expect(said()).toBe('Annullato\u00a0'));
  });

  it('applies what was saved as soon as the document is loaded', async () => {
    const { app, notes } = await opened();
    notes.add(NEW.highlight);
    app.saved = notes.export();
    expect(app.saved?.document.pages).toBe(3);
    expect(app.saved?.document.fingerprint).toMatch(/^[0-9a-f]{32}$/);

    app.src.set('/wj-test/fifty.pdf');
    await until(() => expect(app.answers).toEqual(['nothing', 'other-document']));
    expect([notes.notes(), notes.incomplete()]).toEqual([[], true]);
    app.src.set('/wj-test/three.pdf');
    await until(() => expect(app.answers[2]).toBe('applied'));
    expect(notes.export()).toEqual(app.saved);
    expect([notes.unsaved(), notes.incomplete()]).toEqual([false, false]);
  });

  it('takes the notes of an effect of the app, which runs once', async () => {
    const { notes, shown } = await opened();
    const page = signal(1);
    let runs = 0;
    effect(
      () => {
        const now = page();
        if (++runs < 10) notes.edit(() => notes.add({ ...NEW.text, page: now }), { undo: false });
      },
      { injector: TestBed.inject(Injector) },
    );
    await until(() => expect(shown()).toBe('1'));
    page.set(2);
    await until(() => expect(shown()).toBe('2'));
    expect(runs).toBe(2);
  });
});
