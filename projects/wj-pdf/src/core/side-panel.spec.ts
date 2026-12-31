import { chosenTab, shownTabs, tabAfter, type WjPdfSidePanelTab } from './side-panel';

const BOTH: readonly WjPdfSidePanelTab[] = ['thumbnails', 'outline'];

describe('the tabs of the side panel', () => {
  it('are those of the app, in its order, once each, without the unknown ones', () => {
    expect(shownTabs(['outline', 'thumbnails'])).toEqual(['outline', 'thumbnails']);
    expect(shownTabs(['outline', 'outline'])).toEqual(['outline']);
    expect(shownTabs(['notes' as WjPdfSidePanelTab, 'outline'])).toEqual(['outline']);
    expect(shownTabs([])).toEqual([]);
  });

  it('show the first one when the chosen one is not there', () => {
    expect(chosenTab(BOTH, 'outline')).toBe('outline');
    expect(chosenTab(['outline'], 'thumbnails')).toBe('outline');
    expect(chosenTab([], 'thumbnails')).toBeNull();
  });

  it('go round with the keys', () => {
    expect(tabAfter('ArrowRight', BOTH, 'thumbnails')).toBe('outline');
    expect(tabAfter('ArrowRight', BOTH, 'outline')).toBe('thumbnails');
    expect(tabAfter('ArrowLeft', BOTH, 'thumbnails')).toBe('outline');
    expect(tabAfter('ArrowLeft', BOTH, 'outline')).toBe('thumbnails');
    expect(tabAfter('Home', BOTH, 'outline')).toBe('thumbnails');
    expect(tabAfter('End', BOTH, 'thumbnails')).toBe('outline');
    expect(tabAfter('ArrowDown', BOTH, 'thumbnails')).toBeNull();
  });
});
