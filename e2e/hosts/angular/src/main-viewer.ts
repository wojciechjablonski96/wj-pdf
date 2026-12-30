import { bootstrapApplication } from '@angular/platform-browser';
import { provideWjPdf, WjPdfViewer } from '@wojciechjablonski/pdf-viewer-angular';

// An app that does not use the toolbar. Nobody opens it: the contract tests read its files, where
// nothing of the toolbar must be.
bootstrapApplication(WjPdfViewer, { providers: [provideWjPdf({ assets: '/pdfjs/' })] }).catch(
  (err) => console.error(err),
);
