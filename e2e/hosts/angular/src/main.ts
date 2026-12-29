import { bootstrapApplication } from '@angular/platform-browser';
import { provideWjPdf } from '@wojciechjablonski/pdf-viewer-angular';

import { Host } from './host';

const isOnMainThread = new URLSearchParams(location.search).get('renderWorker') === 'false';

bootstrapApplication(Host, {
  providers: [
    provideWjPdf({ assets: '/pdfjs/', renderWorker: isOnMainThread ? false : undefined }),
  ],
}).catch((err) => console.error(err));
