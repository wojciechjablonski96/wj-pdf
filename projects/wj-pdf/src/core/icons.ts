/** The icons of the toolbar, of the side panel and of the notes, as lines on a grid of 20. They are ours, and need no font and no file. */
export const ICONS = {
  previous: 'M5 12.5l5-5l5 5',
  next: 'M5 7.5l5 5l5-5',
  back: 'M8 4.5l-4.5 4.5l4.5 4.5M3.5 9h8a5 5 0 0 1 5 5v1.5',
  first: 'M5 4.5h10M5 14l5-5l5 5',
  last: 'M5 15.5h10M5 6l5 5l5-5',
  smaller: 'M5 10h10',
  larger: 'M5 10h10M10 5v10',
  clockwise: 'M15.5 10a5.5 5.5 0 1 1-1.8-4.1M14 2.8v3.4h-3.4',
  counterclockwise: 'M4.5 10a5.5 5.5 0 1 0 1.8-4.1M6 2.8v3.4h3.4',
  hand: 'M6.5 11V5.75a1.25 1.25 0 0 1 2.5 0V9.5M9 9.5V4.25a1.25 1.25 0 0 1 2.5 0V9.5M11.5 9.5V5.25a1.25 1.25 0 0 1 2.5 0v5M14 10.25V7.75a1.25 1.25 0 0 1 2.5 0v4.5a4.75 4.75 0 0 1-4.75 4.75h-1a5 5 0 0 1-4.1-2.1L3.7 11.6a1.25 1.25 0 0 1 2-1.5l.8 1',
  fullscreen: 'M4 8V4h4M12 4h4v4M16 12v4h-4M8 16H4v-4',
  windowed: 'M8 4v4H4M12 4v4h4M16 12h-4v4M4 12h4v4',
  print: 'M6 7.5v-4h8v4M6 14H3.5V7.5h13V14H14M6 11.5h8v5h-8z',
  download: 'M10 3.5v9M6 9l4 4l4-4M4 16.5h12',
  open: 'M3 15.5v-11h5l1.5 2H17v9z',
  info: 'M16.5 10a6.5 6.5 0 1 1-13 0a6.5 6.5 0 1 1 13 0M10 9.3v4M10 6.6v.6',
  search: 'M13.25 8.5a4.75 4.75 0 1 1-9.5 0a4.75 4.75 0 1 1 9.5 0M12 12l4.5 4.5',
  panel: 'M3.5 4.5h13v11h-13zM8 4.5v11',
  thumbnails:
    'M4 4h4.5v4.5h-4.5zM11.5 4h4.5v4.5h-4.5zM4 11.5h4.5v4.5h-4.5zM11.5 11.5h4.5v4.5h-4.5z',
  outline: 'M4 5h12M7 10h9M7 15h9',
  attachments:
    'M14.5 9.5l-5.2 5.2a2.9 2.9 0 0 1-4.1-4.1l6-6a1.9 1.9 0 0 1 2.7 2.7l-5.8 5.8a.9.9 0 0 1-1.3-1.3l5-5',
  fileLayers: 'M10 3.5l7 3.75l-7 3.75l-7-3.75zM3 10.25l7 3.75l7-3.75M3 13.25l7 3.75l7-3.75',
  close: 'M5.5 5.5l9 9M14.5 5.5l-9 9',
  comment: 'M3.5 4.5h13v9.5h-7l-3.5 3v-3h-2.5z',
  delete: 'M4 6h12M8 6V3.8h4V6M5.6 6l.7 10.2h7.4L14.4 6M8.6 9v4.4M11.4 9v4.4',
  highlight: 'M11.5 3.5l5 5l-6.5 6.5h-3.5l-1.5-1.5v-3.5zM3.5 17h13',
  text: 'M4.5 6V4.5h11V6M10 4.5v11M8 15.5h4',
  drawing: 'M4 16l1-4l8.5-8.5l3 3l-8.5 8.5zM11.5 5.5l3 3',
  signature:
    'M3 16.5h14M3.5 12.5c3.5-1 6.5-9 4.5-9.5s-3 8.5-1.5 9.5s2.5-4 3.5-4s0 3.5 1.2 3.5s1.3-2 2.3-2s.5 2 3 1.5',
  picture: 'M3 4h14v12h-14zM3 13.5l4-4l3.5 3.5l2-2l4.5 4.5M13.75 7.25a1 1 0 1 1-2 0a1 1 0 1 1 2 0',
  notes: 'M4 3.5h12v9l-3.5 4h-8.5zM16 12.5h-3.5v4M7 7.5h6M7 10.5h3',
  undo: 'M7 4.5l-3.5 3.5l3.5 3.5M3.5 8h8a4 4 0 0 1 0 8h-3',
  redo: 'M13 4.5l3.5 3.5l-3.5 3.5M16.5 8h-8a4 4 0 0 0 0 8h3',
  menu: 'M5 5.5h10M5 10h10M5 14.5h10',
  shown:
    'M2.5 10c4-6.5 11-6.5 15 0c-4 6.5-11 6.5-15 0M12.25 10a2.25 2.25 0 1 1-4.5 0a2.25 2.25 0 1 1 4.5 0',
  hidden: 'M2.5 10c4-6.5 11-6.5 15 0c-4 6.5-11 6.5-15 0M4.5 16l11-12',
  locked: 'M5 9h10v7.5h-10zM7 9V6.5a3 3 0 0 1 6 0V9',
  unlocked: 'M5 9h10v7.5h-10zM7 9V6a3 3 0 0 1 5.8-1',
  more: 'M10 4.7v.6M10 9.7v.6M10 14.7v.6',
} as const;

export type IconName = keyof typeof ICONS;
