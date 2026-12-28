import { TestBed } from '@angular/core/testing';

import { WjPdfViewer } from './viewer';

describe('WjPdfViewer', () => {
  it('renders an empty element', async () => {
    const fixture = TestBed.createComponent(WjPdfViewer);
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).childElementCount).toBe(0);
  });
});
