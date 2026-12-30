import { shownCommands } from './commands';

const ALL = { page: true, zoom: true, rotation: true };

describe('shownCommands', () => {
  it('has all of them when nobody says anything', () => {
    expect(shownCommands(null, undefined)).toEqual(ALL);
    expect(shownCommands({}, {})).toEqual(ALL);
  });

  it('asks the toolbar first, then the app, one by one', () => {
    const shown = shownCommands({ page: true, zoom: false }, { page: false, rotation: false });
    expect(shown).toEqual({ page: true, zoom: false, rotation: false });
  });

  it('takes what is not a value as if it were not there', () => {
    const empty = { page: undefined, zoom: null } as unknown as { page?: boolean };
    expect(shownCommands(empty, { page: false, zoom: false })).toEqual({
      page: false,
      zoom: false,
      rotation: true,
    });
  });
});
