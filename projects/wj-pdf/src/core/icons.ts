/** The icons of the toolbar, as lines on a grid of 20. They are ours, and need no font and no file. */
export const ICONS = {
  previous: 'M5 12.5l5-5l5 5',
  next: 'M5 7.5l5 5l5-5',
  first: 'M5 4.5h10M5 14l5-5l5 5',
  last: 'M5 15.5h10M5 6l5 5l5-5',
  smaller: 'M5 10h10',
  larger: 'M5 10h10M10 5v10',
  clockwise: 'M15.5 10a5.5 5.5 0 1 1-1.8-4.1M14 2.8v3.4h-3.4',
  counterclockwise: 'M4.5 10a5.5 5.5 0 1 0 1.8-4.1M6 2.8v3.4h3.4',
  menu: 'M5 5.5h10M5 10h10M5 14.5h10',
} as const;

export type IconName = keyof typeof ICONS;
