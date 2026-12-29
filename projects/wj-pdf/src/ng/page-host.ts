import { DestroyRef, Directive, ElementRef, inject, input, type OnInit } from '@angular/core';

import type { Engine } from '../core/engine';

/** Draws a page of the engine in its element, for as long as the element is there. */
@Directive({ selector: '[wjPdfPage]' })
export class PageHost implements OnInit {
  /** From 0. It never changes: another page is another element. */
  readonly wjPdfPage = input.required<number>();
  readonly engine = input.required<Engine>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.destroyRef.onDestroy(this.engine().paint(this.wjPdfPage(), this.element));
  }
}
