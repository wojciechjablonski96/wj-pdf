import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import {
  WjPdfViewer,
  type WjPdfError,
  type WjPdfPasswordRequest,
  type WjPdfRotation,
  type WjPdfZoom,
} from '@wojciechjablonski/pdf-viewer-angular';

import type { HostApi, HostInputs, HostState } from '../../../contract/host-api';

/** The app that the contract tests open. It uses the package as npm would install it. */
@Component({
  selector: 'host-root',
  imports: [WjPdfViewer],
  templateUrl: './host.html',
  styleUrl: './host.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Host implements HostApi {
  protected readonly isOpen = signal(false);
  protected readonly src = signal<string | null>(null);
  protected readonly password = signal<string | null>(null);
  protected readonly page = signal(1);
  protected readonly zoom = signal<WjPdfZoom>('page-width');
  protected readonly rotation = signal<WjPdfRotation>(0);

  private readonly viewer = viewChild(WjPdfViewer);
  private outputs: HostState['outputs'] = [];
  private request: WjPdfPasswordRequest | null = null;

  constructor() {
    window.host = this;
  }

  open(inputs: HostInputs): void {
    this.outputs = [];
    this.set({ src: null, password: null, page: 1, zoom: 'page-width', rotation: 0, ...inputs });
    this.isOpen.set(true);
  }

  set({ src, password, page, zoom, rotation }: HostInputs): void {
    if (src !== undefined) this.src.set(src);
    if (password !== undefined) this.password.set(password);
    if (page !== undefined) this.page.set(page);
    if (zoom !== undefined) this.zoom.set(zoom);
    if (rotation !== undefined) this.rotation.set(rotation);
  }

  get(): HostState {
    // Angular adds the viewer a moment after `open()`.
    const viewer = this.viewer();
    const error = viewer?.error();
    return {
      page: this.page(),
      zoom: this.zoom(),
      status: viewer?.status() ?? 'idle',
      error: error ? this.plain(error) : null,
      pageCount: viewer?.pageCount() ?? 0,
      progress: viewer?.progress() ?? null,
      effectiveZoom: viewer?.effectiveZoom() ?? 1,
      outputs: this.outputs,
    };
  }

  goTo(page: number, position?: number): void {
    this.viewer()?.goTo(page, position);
  }

  submit(password: string): void {
    this.request?.submit(password);
  }

  close(): void {
    this.isOpen.set(false);
  }

  protected told(name: string, value: unknown): void {
    this.outputs = [...this.outputs, { name, value }];
  }

  protected asked(request: WjPdfPasswordRequest): void {
    this.request = request;
    this.told('passwordRequired', request.reason);
  }

  protected plain({ kind, httpStatus }: WjPdfError): HostState['error'] {
    return { kind, httpStatus };
  }
}
