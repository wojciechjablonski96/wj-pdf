import { bootstrapApplication } from '@angular/platform-browser';
import { GlobalWorkerOptions } from 'pdfjs-dist';

import { Host } from './host';

// The same files of pdf.js as in the host of our viewer.
Object.assign(window, { pdfWorkerSrc: '/pdfjs/build/pdf.worker.min.mjs' });
if (new URLSearchParams(location.search).get('renderWorker') !== 'false') {
  GlobalWorkerOptions.rendererSrc = '/pdfjs/build/pdf.renderer.min.mjs';
}

bootstrapApplication(Host).catch((err) => console.error(err));
