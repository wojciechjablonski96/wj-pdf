import type { WjPdfNotes } from './notes';

/** The tabs that the side panel can have. */
export type WjPdfSidePanelTab = 'thumbnails' | 'outline' | 'notes' | 'attachments' | 'fileLayers';

const TABS: readonly WjPdfSidePanelTab[] = [
  'thumbnails',
  'outline',
  'notes',
  'attachments',
  'fileLayers',
];

/** The tabs that the app asks for, once each. It may name one that comes with another version. */
export function shownTabs(asked: readonly WjPdfSidePanelTab[]): readonly WjPdfSidePanelTab[] {
  return Array.from(new Set(asked)).filter((tab) => TABS.includes(tab));
}

/** The one to show: the first, when the app chooses one that is not there. */
export function chosenTab(
  tabs: readonly WjPdfSidePanelTab[],
  asked: WjPdfSidePanelTab,
): WjPdfSidePanelTab | null {
  return tabs.includes(asked) ? asked : (tabs.at(0) ?? null);
}

/** Where a key goes from a tab, round at the ends. `null` when it is not a key of the tabs. */
export function tabAfter(
  key: string,
  tabs: readonly WjPdfSidePanelTab[],
  tab: WjPdfSidePanelTab,
): WjPdfSidePanelTab | null {
  const index = tabs.indexOf(tab);
  switch (key) {
    case 'ArrowRight':
      return tabs[(index + 1) % tabs.length];
    case 'ArrowLeft':
      return tabs.at(index - 1) ?? null;
    case 'Home':
      return tabs[0];
    case 'End':
      return tabs.at(-1) ?? null;
    default:
      return null;
  }
}

/** Whether the list of the notes has any. */
export function hasNotesToSee({ layers, notes }: Pick<WjPdfNotes, 'layers' | 'notes'>): boolean {
  const hidden = new Set(layers().map(({ id, visible }) => (visible ? null : id)));
  return notes().some(({ layer }) => !hidden.has(layer));
}
