import { openNotes } from '../../testing/open-notes';
import { followTools, type ToolOptions } from './note-tools';
import type { WjPdfNoteTool } from './note-types';
import type { Watch } from './watch';

/** The tools of a viewer, where the test says which one the app has chosen. */
function followed(highlight: () => Promise<() => () => void>) {
  const { notes } = openNotes();
  const warn = vi.fn();
  let told: (tool: unknown) => void = () => undefined;
  const watch: Watch = (_, act) => {
    told = act as typeof told;
    return () => undefined;
  };
  const options = { notes, watch } as unknown as ToolOptions;
  const drawing = () => Promise.reject(new Error('not asked'));
  const stop = followTools(options, warn, { highlight, text: drawing, drawing });
  const choose = (tool: WjPdfNoteTool | null) => {
    notes.tool.set(tool);
    told(tool);
  };
  return { notes, warn, stop, choose };
}

const later = () => new Promise((resolve) => setTimeout(resolve));

describe('followTools', () => {
  it('leaves a tool that does not come, says why, and tries again', async () => {
    const load = vi.fn(() => Promise.reject(new Error('no network')));
    const { notes, warn, choose } = followed(load);
    choose('highlight');
    await vi.waitFor(() => expect(notes.tool()).toBeNull());
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      'The tool for the notes cannot be used: Error: no network',
    );
    choose('highlight');
    await vi.waitFor(() => expect(notes.tool()).toBeNull());
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('starts a tool once, and stops it', async () => {
    const end = vi.fn();
    const start = vi.fn(() => end);
    const { choose, stop } = followed(() => Promise.resolve(start));
    choose('highlight');
    choose(null);
    choose('highlight');
    await later();
    expect(start).toHaveBeenCalledOnce();
    expect(end).not.toHaveBeenCalled();
    stop();
    expect(end).toHaveBeenCalledOnce();
  });

  it('tells a tool whether the reader has just pressed a button with a key', async () => {
    const isByKey: unknown[] = [];
    const start = (...given: unknown[]) => {
      isByKey.push(given[1]);
      return () => undefined;
    };
    const { choose, stop } = followed(() => Promise.resolve(start));
    const now = performance.now();
    const clock = vi.spyOn(performance, 'now');
    const choosesAfter = async (detail: number, after: number) => {
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
      clock.mockReturnValue(now + after);
      choose('highlight');
      await later();
    };
    await choosesAfter(0, 100);
    await choosesAfter(0, 5000);
    await choosesAfter(1, 100);
    expect(isByKey).toEqual([true, false, false]);
    stop();
    clock.mockRestore();
  });

  it('does not start one that comes after the viewer has gone', async () => {
    const start = vi.fn(() => () => undefined);
    const { choose, stop } = followed(() => Promise.resolve(start));
    choose('highlight');
    stop();
    await later();
    expect(start).not.toHaveBeenCalled();
  });
});
