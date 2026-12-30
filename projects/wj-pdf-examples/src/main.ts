import { inject } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, withHashLocation } from '@angular/router';
import { provideWjPdf } from '@wojciechjablonski/pdf-viewer-angular';

import { App } from './app/app';
import { routes } from './app/routes';
import { Language } from './app/toolbar/language';

bootstrapApplication(App, {
  providers: [
    provideRouter(routes, withHashLocation()),
    // Without a slash before it, it follows the <base> of the page: the app runs in any folder.
    provideWjPdf({ assets: 'pdfjs/', texts: () => inject(Language).texts() }),
  ],
}).catch((err) => console.error(err));
