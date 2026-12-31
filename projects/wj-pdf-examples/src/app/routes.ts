import type { Routes } from '@angular/router';

/** One for each example, with the name of its folder. The first page is the list of them. */
export const routes: Routes = [
  {
    path: 'basic',
    title: 'A viewer, with its page and its zoom',
    loadComponent: () => import('./basic/basic').then((m) => m.Basic),
  },
  {
    path: 'toolbar',
    title: 'The toolbar, and its options',
    loadComponent: () => import('./toolbar/toolbar').then((m) => m.Toolbar),
  },
  {
    path: 'own-toolbar',
    title: 'A toolbar of your own',
    loadComponent: () => import('./own-toolbar/own-toolbar').then((m) => m.OwnToolbar),
  },
  {
    path: 'password',
    title: 'A document with a password',
    loadComponent: () => import('./password/password').then((m) => m.Password),
  },
  {
    path: 'bytes',
    title: 'The bytes from a service',
    loadComponent: () => import('./bytes/bytes').then((m) => m.Bytes),
  },
  {
    path: 'errors',
    title: 'Errors, and opening again',
    loadComponent: () => import('./errors/errors').then((m) => m.Errors),
  },
  {
    path: 'place',
    title: 'The place found again at the next visit',
    loadComponent: () => import('./place/place').then((m) => m.Place),
  },
  {
    path: 'layout',
    title: 'Two pages side by side, or a grid',
    loadComponent: () => import('./layout/layout').then((m) => m.Layout),
  },
  {
    path: 'search',
    title: 'A search made by the app',
    loadComponent: () => import('./search/search').then((m) => m.Search),
  },
  {
    path: 'notes',
    title: 'Notes that are saved by themselves',
    loadComponent: () => import('./notes/notes').then((m) => m.Notes),
  },
  {
    path: 'outline',
    title: 'The outline of the document',
    loadComponent: () => import('./outline/outline').then((m) => m.Outline),
  },
  {
    path: 'thumbnails',
    title: 'The thumbnails of the pages',
    loadComponent: () => import('./thumbnails/thumbnails').then((m) => m.Thumbnails),
  },
  {
    path: 'look',
    title: 'The look, light and dark',
    loadComponent: () => import('./look/look').then((m) => m.Look),
  },
  {
    path: '',
    title: 'Examples of wj-pdf',
    loadComponent: () => import('./index/index').then((m) => m.Index),
  },
  { path: '**', redirectTo: '' },
];
