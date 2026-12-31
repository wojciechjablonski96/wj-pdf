import { shownCommands } from './commands';

/** What the library shows when nobody says anything. */
const USUAL = {
  sidePanel: false,
  search: true,
  page: true,
  back: true,
  zoom: true,
  rotation: true,
  layout: true,
  pointerTool: true,
  notes: false,
  fullscreen: true,
  present: true,
  print: true,
  download: true,
  properties: true,
  openFile: false,
};

describe('shownCommands', () => {
  it('has all but the side panel, the notes and the files of the reader, when nobody says anything', () => {
    expect(shownCommands(null, undefined)).toEqual(USUAL);
    expect(shownCommands({}, {})).toEqual(USUAL);
  });

  it('asks the toolbar first, then the app, one by one', () => {
    const shown = shownCommands(
      { page: true, zoom: false, notes: true, openFile: true, sidePanel: true },
      {
        search: false,
        page: false,
        rotation: false,
        layout: false,
        pointerTool: false,
        print: false,
        download: false,
        properties: false,
        fullscreen: false,
        present: false,
      },
    );
    expect(shown).toEqual({
      sidePanel: true,
      search: false,
      page: true,
      back: true,
      zoom: false,
      rotation: false,
      layout: false,
      pointerTool: false,
      notes: true,
      fullscreen: false,
      present: false,
      print: false,
      download: false,
      properties: false,
      openFile: true,
    });
  });

  it('takes what is not a value as if it were not there', () => {
    const empty = { page: undefined, zoom: null } as unknown as { page?: boolean };
    expect(shownCommands(empty, { page: false, zoom: false })).toEqual({
      ...USUAL,
      page: false,
      back: true,
      zoom: false,
    });
  });
});
