// Knows nothing of a framework. The signals are Angular's or ours: the build picks.
import { computed, signal } from '#signals';
import { AnnotationMode, GlobalWorkerOptions, TextLayer, getDocument, type PDFDocumentProxy, type PDFPageProxy } from 'pdfjs-dist';
import { pageAt, pageOffsets, type Size } from './layout';

/** Runs `act` with what `read` gives, now and after each change. Each framework brings its own. */
export type Watch = <V>(read: () => V, act: (value: V) => void) => () => void;
export type Zoom = number | 'page-width';

export function configure(assets: string, renderInWorker: boolean) {
  GlobalWorkerOptions.workerSrc = `${assets}build/pdf.worker.min.mjs`;
  if (renderInWorker) GlobalWorkerOptions.rendererSrc = `${assets}build/pdf.renderer.min.mjs`;
}

type RenderJob = ReturnType<PDFPageProxy['render']>;
export class PdfEngine {
  readonly doc = signal<PDFDocumentProxy | null>(null);
  readonly error = signal<unknown>(null);
  readonly sizes = signal<readonly Size[]>([]);
  readonly viewport = signal<Size>({ width: 0, height: 0 });
  readonly scrollTop = signal(0);
  readonly zoom = signal<Zoom>('page-width');
  /** The scale the canvases are drawn for: `scale`, once it stops changing. */
  readonly drawScale = signal(0);
  readonly scale = computed(() => { const z = this.zoom(); return z === 'page-width' ? Math.max(0.1, (this.viewport().width - 24) / (this.sizes()[0]?.width ?? 600)) : z; });
  readonly offsets = computed(() => pageOffsets(this.sizes(), this.scale()));
  readonly width = computed(() => this.sizes().reduce((m, s) => Math.max(m, s.width), 0) * this.scale());
  readonly page = signal(1);
  readonly visible = computed<readonly number[]>(() => {
    const o = this.offsets(), n = this.sizes().length; if (!n || !this.viewport().width) return [];
    const first = Math.max(0, pageAt(o, this.scrollTop()) - 1), last = Math.min(n - 1, pageAt(o, this.scrollTop() + this.viewport().height) + 1);
    return Array.from({ length: last - first + 1 }, (_, k) => first + k);
  }, { equal: (a, b) => a.length === b.length && a[0] === b[0] });
  private anchor = { page: 0, part: 0 };
  private scroller!: HTMLElement;
  private readonly waiting = new Map<number, () => RenderJob>();
  private running: { index: number; job: RenderJob } | null = null;
  private enqueue(index: number, start: () => RenderJob): () => void {
    this.waiting.set(index, start); queueMicrotask(() => this.next());
    return () => { if (this.waiting.get(index) === start) this.waiting.delete(index); if (this.running?.index === index) this.running.job.cancel(); };
  }
  private next(): void {
    if (this.running || !this.waiting.size) return;
    const current = this.page() - 1, index = [...this.waiting.keys()].sort((a, b) => Math.abs(a - current) - Math.abs(b - current) || b - a)[0];
    const start = this.waiting.get(index)!; this.waiting.delete(index); const job = start(); this.running = { index, job };
    job.promise.catch(() => undefined).then(() => { this.running = null; this.next(); });
  }
  constructor(private readonly watch: Watch) {}

  attach(scroller: HTMLElement): () => void {
    this.scroller = scroller;
    const measure = () => this.viewport.set({ width: scroller.clientWidth, height: scroller.clientHeight });
    const onScroll = () => { const top = scroller.scrollTop, o = this.offsets(), p = pageAt(o, top + 1); this.anchor = { page: p, part: (top - o[p]) / (o[p + 1] - o[p]) }; this.scrollTop.set(top); this.page.set(p + 1); };
    const ro = new ResizeObserver(measure); ro.observe(scroller); scroller.addEventListener('scroll', onScroll, { passive: true });
    let timer = 0;
    const stop = this.watch(() => this.scale(), (s) => { clearTimeout(timer); if (!this.drawScale()) this.drawScale.set(s); else timer = window.setTimeout(() => this.drawScale.set(s), 150); });
    return () => { ro.disconnect(); scroller.removeEventListener('scroll', onScroll); clearTimeout(timer); stop(); };
  }
  /** Opens a document; the clean-up stops the loading or destroys what was loaded, with its workers. */
  load(src: string, assets: string): () => void {
    const task = getDocument({ url: src, cMapUrl: `${assets}cmaps/`, standardFontDataUrl: `${assets}standard_fonts/`, wasmUrl: `${assets}wasm/`, iccUrl: `${assets}iccs/` });
    let stopped = false;
    (async () => { const doc = await task.promise; const vp = (await doc.getPage(1)).getViewport({ scale: 1 }); if (stopped) return; this.anchor = { page: 0, part: 0 }; this.page.set(1); this.sizes.set(Array.from({ length: doc.numPages }, () => ({ width: vp.width, height: vp.height }))); this.drawScale.set(this.scale()); this.doc.set(doc); })().catch((e) => { if (!stopped) this.error.set(e); });
    return () => { stopped = true; this.doc.set(null); this.sizes.set([]); void task.destroy(); };
  }
  /** To call after each draw: what is under the eye stays there when sizes or zoom move the pages. */
  keepPlace(): void {
    const o = this.offsets(), { page, part } = this.anchor; if (o.length < page + 2) return;
    const top = o[page] + part * (o[page + 1] - o[page]); if (Math.abs(this.scroller.scrollTop - top) > 1) this.scroller.scrollTop = top;
  }
  goTo(page: number): void { if (page === this.page() || !this.sizes().length) return; this.anchor = { page: page - 1, part: 0 }; this.page.set(page); this.scroller.scrollTop = this.offsets()[page - 1]; }
  /** Draws a page in `host`: canvas, text, links. */
  paint(index: number, host: HTMLElement): () => void {
    const doc = this.doc(); if (!doc) return () => {};
    const surface = host.appendChild(Object.assign(document.createElement('div'), { className: 'surface' })), text = host.appendChild(Object.assign(document.createElement('div'), { className: 'textLayer' }));
    let over = false; const undo: (() => void)[] = [];
    (async () => {
      const page = await doc.getPage(index + 1); if (over) return;
      const vp = page.getViewport({ scale: 1 }), old = this.sizes()[index];
      if (old && (old.width !== vp.width || old.height !== vp.height)) this.sizes.update((a) => a.with(index, { width: vp.width, height: vp.height }));
      let cancel = () => {};
      undo.push(this.watch(() => this.drawScale(), (scale) => { cancel(); cancel = this.enqueue(index, () => this.draw(page, surface, scale)); }), () => { cancel(); for (const c of surface.querySelectorAll('canvas')) c.width = 0; });
      const layer = new TextLayer({ textContentSource: page.streamTextContent(), container: text, viewport: vp }); undo.push(() => layer.cancel());
      layer.render().catch((e: Error) => { if (e.name !== 'AbortException') console.error('text', e); });
      for (const a of await page.getAnnotations()) if (a.subtype === 'Link' && !over) this.link(a, vp, host);
    })().catch((e) => { if (!over) console.error('page', e); });
    return () => { over = true; undo.forEach((u) => u()); host.replaceChildren(); };
  }
  private draw(page: PDFPageProxy, surface: HTMLElement, scale: number) {
    const viewport = page.getViewport({ scale: scale * devicePixelRatio }), canvas = document.createElement('canvas'); canvas.width = Math.floor(viewport.width); canvas.height = Math.floor(viewport.height);
    // Shown while it is drawn only by the render worker: on the main thread each slice would also paint the page.
    const isFirst = !!GlobalWorkerOptions.rendererSrc && !surface.firstChild; if (isFirst) surface.append(canvas);
    const task = page.render({ canvas, viewport, annotationMode: AnnotationMode.ENABLE, partialFrames: isFirst });
    // The old drawing stays, stretched by CSS, until the new one is ready.
    task.promise.then(() => { performance.mark(`wj-finished-${page.pageNumber - 1}`); for (const c of surface.querySelectorAll('canvas')) if (c !== canvas) { c.width = 0; c.remove(); } surface.append(canvas); }, (e: Error) => { if (e.name !== 'RenderingCancelledException') console.error('render', e); });
    return task;
  }
  private link(a: any, vp: any, host: HTMLElement) {
    const [x1, y1] = vp.convertToViewportPoint(a.rect[0], a.rect[1]), [x2, y2] = vp.convertToViewportPoint(a.rect[2], a.rect[3]), pc = (v: number, of: number) => `${(100 * v) / of}%`;
    const el = Object.assign(document.createElement('a'), { className: 'link', href: a.url ?? '#', ariaLabel: a.contentsObj?.str || a.url || 'link' });
    Object.assign(el.style, { left: pc(Math.min(x1, x2), vp.width), top: pc(Math.min(y1, y2), vp.height), width: pc(Math.abs(x2 - x1), vp.width), height: pc(Math.abs(y2 - y1), vp.height) });
    if (!a.url) el.onclick = (e) => { e.preventDefault(); void this.goToDest(a.dest); };
    host.append(el);
  }
  private async goToDest(dest: any) { const d = this.doc()!, to = typeof dest === 'string' ? await d.getDestination(dest) : dest; if (to) this.goTo((typeof to[0] === 'object' ? await d.getPageIndex(to[0]) : to[0]) + 1); }
}
