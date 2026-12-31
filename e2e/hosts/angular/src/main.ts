import { bootstrapApplication } from '@angular/platform-browser';
import { provideWjPdf, WJ_PDF_IT } from '@wojciechjablonski/pdf-viewer-angular';

import { Host } from './host';

const address = new URLSearchParams(location.search);

bootstrapApplication(Host, {
  providers: [
    provideWjPdf({
      assets: '/pdfjs/',
      renderWorker: address.get('renderWorker') === 'false' ? false : undefined,
      texts: address.get('texts') === 'it' ? WJ_PDF_IT : undefined,
      commands: JSON.parse(address.get('commands') ?? '{}'),
      defaults: { printOptions: JSON.parse(address.get('printOptions') ?? '{}') },
    }),
  ],
}).catch((err) => console.error(err));
