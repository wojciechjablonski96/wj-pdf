import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { configure } from './core/engine'; import { PdfViewer } from './ng/viewer';
const q = new URLSearchParams(location.search); configure(new URL('pdfjs/', document.baseURI).href, q.get('renderer') !== 'main');
@Component({ selector: 'app-root', imports: [PdfViewer], changeDetection: ChangeDetectionStrategy.OnPush, styles: `:host{display:block;height:100vh}`, template: `@if (open()) { <wj-pdf-viewer [src]="src()" [(page)]="page" [(zoom)]="zoom" /> }` })
class App { src = signal(q.get('src') ?? '/big.pdf'); page = signal(1); zoom = signal<any>('page-width'); open = signal(true); viewer = viewChild(PdfViewer);
  constructor() { (window as any).app = { page: () => this.page(), setPage: (p: number) => this.page.set(p), setZoom: (z: any) => this.zoom.set(z), setSrc: (s: string) => this.src.set(s), close: () => this.open.set(false) }; } }
bootstrapApplication(App).catch(console.error);
