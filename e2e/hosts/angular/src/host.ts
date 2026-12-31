import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import {
  WjPdfSidePanel,
  WjPdfToolbar,
  WjPdfViewer,
  type WjPdfCommands,
  type WjPdfError,
  type WjPdfFileLayer,
  type WjPdfFileLayerEntry,
  type WjPdfNewNote,
  type WjPdfPageColors,
  type WjPdfPasswordRequest,
  type WjPdfGoToOptions,
  type WjPdfPointerTool,
  type WjPdfPrintOptions,
  type WjPdfRotation,
  type WjPdfScroll,
  type WjPdfSidePanelTab,
  type WjPdfSignature,
  type WjPdfSource,
  type WjPdfSpread,
  type WjPdfZoom,
} from '@wojciechjablonski/pdf-viewer-angular';

import type {
  HostApi,
  HostInputs,
  HostNote,
  HostPlace,
  HostPrintOptions,
  HostSearch,
  HostState,
  HostTool,
} from '../../../contract/host-api';

/** The inputs as in a viewer without them, for those that a test does not name. */
const DEFAULTS: Required<HostInputs> = {
  src: null,
  headers: null,
  asBytes: false,
  password: null,
  page: 1,
  zoom: 'page-width',
  scroll: 'vertical',
  spread: 'none',
  rotation: 0,
  wheelZoom: true,
  textLinks: null,
  pointerTool: 'text',
  pageColors: null,
  printOptions: null,
  toolbar: false,
  commands: null,
  fileName: null,
  fullscreen: false,
  searchOpen: false,
  propertiesOpen: false,
  sidePanelOpen: false,
  tabs: ['thumbnails', 'outline'],
  tab: 'thumbnails',
  layersAtOpening: {},
  thumbnails: 0,
};

/** The layers of an entry, without the titles over them. */
function layersOf(entry: WjPdfFileLayerEntry): WjPdfFileLayer[] {
  return entry.kind === 'layer' ? [entry] : entry.children.flatMap((child) => layersOf(child));
}

/** The app that the contract tests open. It uses the package as npm would install it. */
@Component({
  selector: 'host-root',
  imports: [WjPdfSidePanel, WjPdfToolbar, WjPdfViewer],
  templateUrl: './host.html',
  styleUrl: './host.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Host implements HostApi {
  protected readonly isOpen = signal(false);
  protected readonly src = signal<WjPdfSource | null>(null);
  protected readonly password = signal<string | null>(null);
  protected readonly page = signal(1);
  protected readonly zoom = signal<WjPdfZoom>('page-width');
  protected readonly scroll = signal<WjPdfScroll>('vertical');
  protected readonly spread = signal<WjPdfSpread>('none');
  protected readonly rotation = signal<WjPdfRotation>(0);
  protected readonly wheelZoom = signal(true);
  protected readonly textLinks = signal<boolean | undefined>(undefined);
  protected readonly pointerTool = signal<WjPdfPointerTool>('text');
  protected readonly pageColors = signal<WjPdfPageColors | undefined>(undefined);
  protected readonly printOptions = signal<WjPdfPrintOptions | null>(null);
  protected readonly hasToolbar = signal(false);
  protected readonly commands = signal<WjPdfCommands | null>(null);
  protected readonly fileName = signal<string | null>(null);
  protected readonly fullscreenElement = signal<HTMLElement | null>(null);
  protected readonly searchOpen = signal(false);
  protected readonly propertiesOpen = signal(false);
  protected readonly sidePanelOpen = signal(false);
  protected readonly signatures = signal<readonly WjPdfSignature[]>([]);
  protected readonly tabs = signal<readonly WjPdfSidePanelTab[]>([]);
  protected readonly tab = signal<WjPdfSidePanelTab>('thumbnails');
  /** The pages. */
  protected readonly thumbnails = signal<readonly number[]>([]);

  private readonly viewer = viewChild(WjPdfViewer);
  private readonly toolbar = viewChild(WjPdfToolbar);
  private readonly papers = viewChildren<ElementRef<HTMLElement>>('paper');
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private outputs: HostState['outputs'] = [];
  private request: WjPdfPasswordRequest | null = null;
  private layersAtOpening: Readonly<Record<string, boolean>> = {};
  /** The last one whose bytes were asked for. */
  private reading: File | Response | null = null;

  constructor() {
    window.host = this;
    effect((onCleanup) => {
      const viewer = this.viewer();
      const stops = this.papers().map(({ nativeElement }, index) =>
        viewer?.drawThumbnail(index + 1, nativeElement),
      );
      onCleanup(() => stops.forEach((stop) => stop?.()));
    });
  }

  open(inputs: HostInputs): void {
    this.outputs = [];
    this.set({ ...DEFAULTS, ...inputs });
    this.isOpen.set(true);
  }

  set(inputs: HostInputs): void {
    const { password, page, zoom, rotation, wheelZoom, textLinks, printOptions, thumbnails } =
      inputs;
    const { pointerTool, pageColors, scroll, spread } = inputs;
    void this.setSource(inputs);
    this.setToolbar(inputs);
    this.setPanel(inputs);
    if (password !== undefined) this.password.set(password);
    if (page !== undefined) this.page.set(page);
    if (zoom !== undefined) this.zoom.set(zoom);
    if (scroll !== undefined) this.scroll.set(scroll);
    if (spread !== undefined) this.spread.set(spread);
    if (rotation !== undefined) this.rotation.set(rotation);
    if (wheelZoom !== undefined) this.wheelZoom.set(wheelZoom);
    if (textLinks !== undefined) this.textLinks.set(textLinks ?? undefined);
    if (pointerTool !== undefined) this.pointerTool.set(pointerTool);
    if (pageColors !== undefined) this.pageColors.set(pageColors ?? undefined);
    if (printOptions !== undefined) this.printOptions.set(printOptions);
    if (thumbnails !== undefined) {
      this.thumbnails.set(Array.from({ length: thumbnails }, (_, index) => index + 1));
    }
  }

  get(): HostState {
    // Angular adds the viewer a moment after `open()`.
    const viewer = this.viewer();
    const error = viewer?.error();
    const hits = viewer?.search.hits() ?? [];
    const current = viewer?.search.current() ?? null;
    return {
      page: this.page(),
      zoom: this.zoom(),
      scroll: this.scroll(),
      spread: this.spread(),
      rotation: this.rotation(),
      pointerTool: this.pointerTool(),
      status: viewer?.status() ?? 'idle',
      error: error ? this.plain(error) : null,
      pageCount: viewer?.pageCount() ?? 0,
      pageSize: viewer?.pageSize(this.page()) ?? null,
      progress: viewer?.progress() ?? null,
      effectiveZoom: viewer?.effectiveZoom() ?? 1,
      place: viewer?.place() ?? null,
      canGoBack: viewer?.canGoBack() ?? false,
      hasNext: viewer?.hasNext() ?? false,
      hasPrevious: viewer?.hasPrevious() ?? false,
      presenting: viewer?.presenting() ?? false,
      canPresent: viewer?.canPresent() ?? false,
      downloading: viewer?.downloading() ?? false,
      printing: viewer?.printing() ?? null,
      focused: viewer?.focused() ?? false,
      properties: viewer?.properties() ? { ...viewer.properties() } : null,
      pageLabels: viewer?.pageLabels() ?? null,
      fileSignatures: viewer?.fileSignatures()?.map((signature) => ({ ...signature })) ?? null,
      attachments: viewer?.attachments() ?? null,
      fileLayers: viewer?.fileLayers()?.flatMap((entry) => layersOf(entry)) ?? null,
      search: {
        status: viewer?.search.status() ?? 'idle',
        hits: hits.length,
        current,
        page: current === null ? null : hits[current].page,
        missing: viewer?.search.missing() ?? 0,
        query: viewer?.search.query() ?? '',
      },
      searchOpen: this.searchOpen(),
      propertiesOpen: this.propertiesOpen(),
      outline: {
        status: viewer?.outline.status() ?? 'idle',
        current: viewer?.outline.current()?.title ?? null,
      },
      sidePanelOpen: this.sidePanelOpen(),
      tab: this.tab(),
      outputs: this.outputs,
    };
  }

  goTo(page: number, position?: number, options?: WjPdfGoToOptions): void {
    this.viewer()?.goTo(page, position, options);
  }

  back(): boolean {
    return this.viewer()?.back() ?? false;
  }

  goToNext(): boolean {
    return this.viewer()?.goToNext() ?? false;
  }

  goToPrevious(): boolean {
    return this.viewer()?.goToPrevious() ?? false;
  }

  present(): Promise<boolean> {
    return this.viewer()?.present() ?? Promise.resolve(false);
  }

  stopPresenting(): void {
    this.viewer()?.stopPresenting();
  }

  selectAll(): void {
    this.viewer()?.selectAll();
  }

  async download(fileName?: string, options?: { readonly notes?: boolean }): Promise<boolean> {
    return (await this.viewer()?.download(fileName, options)) ?? false;
  }

  async print(options?: HostPrintOptions): Promise<boolean | string> {
    try {
      return (await this.viewer()?.print(options)) ?? false;
    } catch (error) {
      return (error as WjPdfError).kind;
    }
  }

  cancelPrint(): void {
    this.viewer()?.cancelPrint();
  }

  async getAttachment(id: string): Promise<string | null> {
    const bytes = await this.viewer()?.getAttachment(id);
    return bytes ? new TextDecoder().decode(bytes) : null;
  }

  async downloadAttachment(id: string, fileName?: string): Promise<boolean> {
    return (await this.viewer()?.downloadAttachment(id, fileName)) ?? false;
  }

  setFileLayer(id: string, isVisible: boolean): void {
    this.viewer()?.setFileLayer(id, isVisible);
  }

  resetFileLayers(): void {
    this.viewer()?.resetFileLayers();
  }

  search({ move, ...settings }: HostSearch): void {
    const search = this.viewer()?.search;
    if (!search) return;
    const { query, matchCase, matchAccents, wholeWord, highlightAll } = settings;
    if (query !== undefined) search.query.set(query);
    if (matchCase !== undefined) search.matchCase.set(matchCase);
    if (matchAccents !== undefined) search.matchAccents.set(matchAccents);
    if (wholeWord !== undefined) search.wholeWord.set(wholeWord);
    if (highlightAll !== undefined) search.highlightAll.set(highlightAll);
    if (move) search[move]();
  }

  openSearch(): void {
    this.toolbar()?.openSearch();
  }

  addNote(note: HostNote): string | null {
    return this.viewer()?.notes.add(note as unknown as WjPdfNewNote) ?? null;
  }

  goToNote(id: string): boolean {
    return this.viewer()?.notes.goTo(id) ?? false;
  }

  takeTool(tool: HostTool | null): void {
    this.viewer()?.notes.tool.set(tool);
  }

  async openWithNotes(): Promise<void> {
    this.src.set((await this.viewer()?.notes.toPdf()) ?? null);
  }

  placeAt(x: number, y: number): HostPlace | null {
    return this.viewer()?.notes.placeAt(x, y) ?? null;
  }

  submit(password: string): void {
    this.request?.submit(password);
  }

  close(): void {
    this.isOpen.set(false);
  }

  protected loaded(event: unknown): void {
    this.told('loaded', event);
    for (const [id, isVisible] of Object.entries(this.layersAtOpening)) {
      this.setFileLayer(id, isVisible);
    }
  }

  protected told(name: string, value: unknown): void {
    this.outputs = [...this.outputs, { name, value }];
  }

  protected asked(request: WjPdfPasswordRequest): void {
    this.request = request;
    this.told('passwordRequired', request.reason);
  }

  protected async opened(file: File): Promise<void> {
    this.told('fileOpened', file.name);
    this.fileName.set(file.name);
    await this.setBytes(file);
  }

  protected plain({ kind, httpStatus }: WjPdfError): HostState['error'] {
    return { kind, httpStatus };
  }

  private async setSource({ src, headers, asBytes }: HostInputs): Promise<void> {
    if (src === undefined) return;
    this.reading = null;
    if (src && asBytes) {
      await this.setBytes(await fetch(src));
    } else {
      this.src.set(src && headers ? { url: src, headers } : src);
    }
  }

  private async setBytes(file: File | Response): Promise<void> {
    this.reading = file;
    const bytes = new Uint8Array(await file.arrayBuffer());
    // Another document may have been chosen meanwhile.
    if (this.reading === file) this.src.set(bytes);
  }

  private setToolbar(inputs: HostInputs): void {
    const { toolbar, commands, fileName, fullscreen, searchOpen, propertiesOpen } = inputs;
    if (toolbar !== undefined) this.hasToolbar.set(toolbar);
    if (commands !== undefined) this.commands.set(commands);
    if (fileName !== undefined) this.fileName.set(fileName);
    if (searchOpen !== undefined) this.searchOpen.set(searchOpen);
    if (propertiesOpen !== undefined) this.propertiesOpen.set(propertiesOpen);
    if (fullscreen !== undefined) this.fullscreenElement.set(fullscreen ? this.element : null);
  }

  private setPanel({ sidePanelOpen, tabs, tab, layersAtOpening }: HostInputs): void {
    if (layersAtOpening !== undefined) this.layersAtOpening = layersAtOpening;
    if (sidePanelOpen !== undefined) this.sidePanelOpen.set(sidePanelOpen);
    if (tabs !== undefined) this.tabs.set(tabs);
    if (tab !== undefined) this.tab.set(tab);
  }
}
