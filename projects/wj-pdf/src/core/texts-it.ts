import type { WjPdfTexts } from './texts';

/** The texts in Italian, for `provideWjPdf({ texts: WJ_PDF_IT })`. */
export const WJ_PDF_IT: WjPdfTexts = {
  toolbar: 'Barra degli strumenti del PDF',
  previousPage: 'Pagina precedente',
  nextPage: 'Pagina successiva',
  firstPage: 'Prima pagina',
  lastPage: 'Ultima pagina',
  page: 'Pagina',
  pageCount: (count) => `di ${count}`,
  zoomOut: 'Riduci',
  zoomIn: 'Ingrandisci',
  zoom: 'Zoom',
  pageWidth: 'Larghezza pagina',
  pageFit: 'Pagina intera',
  rotateClockwise: 'Ruota in senso orario',
  rotateCounterclockwise: 'Ruota in senso antiorario',
  enterFullscreen: 'Schermo intero',
  exitFullscreen: 'Esci da schermo intero',
  download: 'Scarica',
  openFile: 'Apri un file',
  menu: 'Altri comandi',
  loading: 'Caricamento',
};
