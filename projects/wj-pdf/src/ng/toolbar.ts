import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  model,
  output,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';

import { shownCommands, type WjPdfCommands } from '../core/commands';
import type { WjPdfError } from '../core/errors';
import { FinePointer } from '../core/fine-pointer';
import { FullScreen } from '../core/full-screen';
import { NoteCommands } from '../core/note-commands';
import type { WjPdfNoteButton } from '../core/note-types';
import { PrintCommands } from '../core/print-commands';
import { followPrintKey } from '../core/print-key';
import { SearchRules } from '../core/search-rules';
import type { WjPdfSignature } from '../core/signatures';
import { Toolbar, ZOOM_PERCENTS } from '../core/toolbar';
import { Icon } from './icon';
import { injectLocale } from './locale';
import { NoteButtons } from './note-buttons';
import { PrintWindow } from './print-window';
import { PropertiesWindow } from './properties-window';
import { WJ_PDF_CONFIG } from './provide';
import { SearchBar } from './search-bar';
import { injectTexts, readIn } from './texts';
import type { WjPdfViewer } from './viewer';
import { watchIn } from './watch';

/** For the names of the elements, in a page with more than one toolbar. */
let toolbars = 0;

/**
 * The commands of a viewer: side panel, search, page, zoom, notes, rotation, full screen, print, download. It is
 * optional: it uses only the public members of the viewer, so an app can have a toolbar of its own instead.
 */
@Component({
  selector: 'wj-pdf-toolbar',
  imports: [Icon, NoteButtons, PrintWindow, PropertiesWindow, SearchBar],
  templateUrl: './toolbar.html',
  styleUrl: '../core/toolbar.css',
  // The styles are shared with the toolbars of the other frameworks, and use class names only.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wj-pdf-toolbar',
    role: 'group',
    '[attr.aria-label]': 'texts().toolbar',
    '(keydown)': 'press($event)',
  },
})
export class WjPdfToolbar {
  /** The viewer that it commands. */
  readonly viewer = input.required<WjPdfViewer>();
  /** Which commands it shows. What is missing is decided by `provideWjPdf()`. */
  readonly commands = input<WjPdfCommands | null>(null);
  /**
   * What the full screen command shows on the whole screen: the element of the app that has both the
   * toolbar and the viewer in it. Without one there is no such command.
   */
  readonly fullscreenElement = input<HTMLElement | null>(null);
  /** The name of the downloaded file. Without one it is that in the address of the document. */
  readonly fileName = input<string | null>(null);
  /** Whether the downloaded file has the notes that are shown, if there are any. */
  readonly downloadNotes = input(true);
  /** The buttons of the command `notes`, in this order. Without them, all. */
  readonly noteTools = input<readonly WjPdfNoteButton[] | null>(null);
  /**
   * The signatures that the reader has kept, to use again. They belong to a person, and not to a
   * document: the library stores them nowhere, and the app decides whether to save them, and where.
   */
  readonly signatures = model<readonly WjPdfSignature[]>([]);
  /** Whether the search bar is open. Without the command `search` it is always `false`. */
  readonly searchOpen = model(false);
  /**
   * Whether the panel of the app is open, as the button of the command `sidePanel` shows. The toolbar
   * has no panel: the app shows its own, such as a `<wj-pdf-side-panel>`, while this is `true`.
   */
  readonly sidePanelOpen = model(false);

  /**
   * Whether the window with the properties of the document is open. The app can open it also without the
   * command `properties`, which only decides what the reader finds in the menu.
   */
  readonly propertiesOpen = model(false);

  /** The reader chose a file, with the command `openFile`. The viewer does not open it by itself. */
  readonly fileOpened = output<File>();
  /** The file could not be given to the reader, who asked for it here. */
  readonly downloadFailed = output<WjPdfError>();
  /** The pages could not be prepared for the print that the reader asked for here. */
  readonly printFailed = output<WjPdfError>();

  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  // The viewer already says what to do when it is missing.
  private readonly config = inject(WJ_PDF_CONFIG, { optional: true });
  private readonly locale = injectLocale();
  private readonly numbers = new Intl.NumberFormat(this.locale);
  private readonly percentages = new Intl.NumberFormat(this.locale, { style: 'percent' });

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly menu = viewChild<ElementRef<HTMLElement>>('menu');
  private readonly menuButton = viewChild<ElementRef<HTMLElement>>('menuButton');
  private readonly searchBar = viewChild(SearchBar);
  private readonly picker = viewChild<ElementRef<HTMLElement>>('picker');

  /** The press of the pointer that is going on, or was the last, is what gives the focus to the field. */
  private isEntering = false;

  /** @internal */
  protected readonly rules = new Toolbar(this.viewer);
  /** @internal */
  protected readonly search = new SearchRules(this.viewer, this.searchOpen);
  /** @internal */
  protected readonly notes = new NoteCommands(this.viewer, this.noteTools);
  /** @internal */
  protected readonly printing = new PrintCommands(this.viewer);
  /** @internal */
  protected readonly format = (value: number) => this.numbers.format(value);
  /** @internal */
  protected readonly percentText = (percent: number) => this.percentages.format(percent / 100);
  /** @internal */
  protected readonly fullScreen = new FullScreen(this.fullscreenElement);
  private readonly finePointer = new FinePointer();
  /** @internal */
  protected readonly texts = injectTexts();
  /** @internal */
  protected readonly shown = computed(() => {
    const shown = shownCommands(this.commands(), readIn(this.injector, this.config?.commands));
    return {
      ...shown,
      fullscreen: shown.fullscreen && this.fullScreen.isPossible(),
      present: shown.present && this.viewer().canPresent(),
      pointerTool: shown.pointerTool && this.finePointer.isThere(),
    };
  });
  /** @internal */
  protected readonly hasFileCommands = computed(() => {
    const { openFile, print, download, fullscreen, present, properties } = this.shown();
    return openFile || print || download || fullscreen || present || properties;
  });
  /** @internal */
  protected readonly hasPlaceCommands = computed(() => this.shown().back || this.shown().page);
  /** @internal */
  protected readonly hasViewCommands = computed(
    () => this.shown().rotation || this.shown().layout || this.shown().pointerTool,
  );
  /** @internal */
  protected readonly hasFileButtons = computed(() => {
    const { print, download, fullscreen } = this.shown();
    return print || download || fullscreen;
  });
  /**
   * From the first print on: the window closes by itself, and gives the focus back.
   * @internal
   */
  protected readonly hasPrintWindow = linkedSignal<boolean, boolean>({
    source: this.printing.isOpen,
    computation: (isOpen, before) => isOpen || (before?.value ?? false),
  });
  /**
   * As that of the print.
   * @internal
   */
  protected readonly hasPropertiesWindow = linkedSignal<boolean, boolean>({
    source: this.propertiesOpen,
    computation: (isOpen, before) => isOpen || (before?.value ?? false),
  });
  /** @internal */
  protected readonly printSpoken = computed(() => {
    const at = this.printing.spokenPage();
    if (at) {
      return this.texts().printing(this.format(at.page), this.format(at.total));
    }
    return this.printing.isPrepared() ? this.texts().printReady : '';
  });
  /** @internal */
  protected readonly fullScreenText = computed(() =>
    this.fullScreen.isOn() ? this.texts().exitFullscreen : this.texts().enterFullscreen,
  );
  /** @internal */
  protected readonly pageCount = computed(() => {
    if (!this.rules.isReady()) {
      return '';
    }
    const { pageCount, namedPageCount } = this.texts();
    const count = this.format(this.rules.pageCount());
    return this.rules.hasLabels()
      ? namedPageCount(this.format(this.viewer().page()), count)
      : pageCount(count);
  });
  /** @internal */
  protected readonly percents = ZOOM_PERCENTS;
  /** @internal */
  protected readonly menuId = `wj-pdf-toolbar-menu-${++toolbars}`;
  /** @internal */
  protected readonly countId = `wj-pdf-toolbar-count-${toolbars}`;

  constructor() {
    // What was written for a document is not for the next one, nor for another viewer.
    effect(() => {
      this.viewer();
      this.rules.isReady();
      untracked(() => {
        this.rules.cancelPage();
        this.printing.forget();
      });
    });
    effect(() => {
      // Also when the app opens it later.
      if (!this.shown().search && this.searchOpen()) {
        this.searchOpen.set(false);
      }
    });
    effect(() => {
      // Without the command there is no window, and nobody could stop it.
      if (!this.shown().print) {
        untracked(() => this.printing.cancel());
      }
    });
    // Not on the server.
    afterNextRender(() => {
      this.destroyRef.onDestroy(this.fullScreen.attach());
      this.destroyRef.onDestroy(this.finePointer.attach());
      this.destroyRef.onDestroy(this.search.attach(watchIn(this.injector)));
      this.destroyRef.onDestroy(followPrintKey((event) => this.pressPrint(event)));
    });
    this.destroyRef.onDestroy(() => this.printing.cancel());
  }

  /**
   * Opens the search bar, and gives the focus to its field with the text selected, also when it is
   * already open: for the `Ctrl+F` of the app.
   */
  openSearch(): void {
    untracked(() => this.searchBar()?.open());
  }

  /** @internal */
  protected pressField(field: HTMLInputElement): void {
    this.isEntering = !field.matches(':focus');
  }

  /** @internal */
  protected releaseField(event: Event, field: HTMLInputElement): void {
    if (!this.isEntering) {
      return;
    }
    // Or WebKit, after this event and the click, puts the cursor where the click is.
    event.preventDefault();
    if (field.selectionStart === field.selectionEnd) {
      field.select();
    }
  }

  /** @internal */
  protected enterPage(field: HTMLInputElement): void {
    this.rules.enterPage();
    this.showPage(field);
  }

  /** @internal */
  protected cancelPage(event: Event, field: HTMLInputElement): void {
    if (this.rules.cancelPage()) {
      this.showPage(field);
      // Or it would also close the dialog that the toolbar may be in: that of the browser asks
      // whether the key was used, and those of Angular Material listen to it from outside.
      event.preventDefault();
      event.stopPropagation();
    }
  }

  /** @internal */
  protected download(): boolean {
    return this.rules.download(this.fileName(), this.downloadNotes(), (error) => {
      // The toolbar may be gone while the viewer, and so the download, goes on.
      if (!this.destroyRef.destroyed) {
        this.downloadFailed.emit(error);
      }
    });
  }

  /** @internal */
  protected print(): boolean {
    return this.printing.start((error) => this.failPrint(error));
  }

  /** @internal */
  protected confirmPrint(): void {
    this.printing.confirm((error) => this.failPrint(error));
  }

  private failPrint(error: WjPdfError): void {
    // As for the download.
    if (!this.destroyRef.destroyed) {
      this.printFailed.emit(error);
    }
  }

  /**
   * With a document open the key is always ours, also when there is nothing to begin: the browser would
   * print only the pages near the window.
   */
  private pressPrint(event: KeyboardEvent): boolean {
    const isHere =
      this.viewer().focused() || event.composedPath().includes(this.element.nativeElement);
    if (!this.shown().print || !isHere || !this.rules.isReady()) {
      return false;
    }
    // The window of the print would be behind one that is open here, as that of the signatures.
    if (!this.element.nativeElement.querySelector('dialog:modal')) {
      this.print();
    }
    return true;
  }

  /** @internal */
  protected openProperties(): boolean {
    this.propertiesOpen.set(true);
    return true;
  }

  /** @internal */
  protected openPicker(): void {
    this.picker()?.nativeElement.click();
  }

  /** @internal */
  protected takeFile(picker: HTMLInputElement): void {
    const file = picker.files?.[0];
    // Or the browser would say nothing when the reader takes the same file again.
    picker.value = '';
    if (file) {
      this.fileOpened.emit(file);
    }
  }

  /** @internal */
  protected press(event: KeyboardEvent): void {
    const isMenuOpen = !!this.element.nativeElement.querySelector(
      '.wj-pdf-toolbar-menu:popover-open',
    );
    if (event.key === 'Escape' && isMenuOpen) {
      // The browser closes the menu by itself, and only the menu.
      event.stopPropagation();
    } else if (this.shown().notes) {
      this.notes.press(event);
    }
  }

  /**
   * The button of the menu has the focus before: it is where the focus comes back at the end.
   * @internal
   */
  protected present(): void {
    this.closeAfter(this.rules.isReady());
    this.rules.present();
  }

  /** @internal */
  protected closeAfter(isDone: boolean): void {
    if (isDone) {
      this.menu()?.nativeElement.hidePopover();
      this.menuButton()?.nativeElement.focus();
    }
  }

  /**
   * The template does not write again a text that it did not see change: as with two fast keys, or when the
   * viewer gets to the page that was written before the next drawing.
   */
  private showPage(field: HTMLInputElement): void {
    const show = () => (field.value = this.rules.pageText());
    show();
    afterNextRender({ write: show }, { injector: this.injector });
  }
}
