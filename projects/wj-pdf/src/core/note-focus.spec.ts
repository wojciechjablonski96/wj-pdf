import { NEW } from '../../testing/note-samples';
import { addStyles, EngineHost, frames } from '../../testing/engine-host';
import type { WjPdfNewNote } from './note-types';

const hosts: EngineHost[] = [];
const outside = document.createElement('button');
let removeStyles: () => void;

beforeAll(async () => {
  removeStyles = await addStyles();
});

afterAll(() => removeStyles());

beforeEach(() => {
  document.body.append(outside);
  outside.focus();
});

afterEach(() => {
  hosts.splice(0).forEach((host) => host.unmount());
  outside.remove();
});

async function opened(): Promise<EngineHost> {
  const host = new EngineHost();
  hosts.push(host);
  host.give({ src: '/wj-test/fifty.pdf' });
  host.mount();
  await host.until(() => expect(host.host(1)?.querySelector('canvas')).toBeTruthy());
  return host;
}

const note = (page: number, more: object = {}) =>
  ({ ...NEW.text, x: 100, y: 400, text: 'words', page, ...more }) as WjPdfNewNote;
const focused = () => document.activeElement?.className;
const FRAME = 'wj-pdf-note-frame';

describe('goTo with the focus', () => {
  it('gives it to a note that the reader already sees', async () => {
    const host = await opened();
    const { notes } = host.engine;
    const id = notes.add(note(1))!;
    await host.until(() => expect(host.host(1)!.querySelector('[role="img"]')).toBeTruthy());
    expect(notes.goTo(id, { focus: true })).toBe(true);
    expect(focused()).toContain(FRAME);
  });

  it('gives it to a note of a page far away, once it is there', async () => {
    const host = await opened();
    const { notes } = host.engine;
    const id = notes.add(note(30))!;
    notes.goTo(id, { focus: true });
    expect(document.activeElement).toBe(outside);
    await host.until(() => expect(focused()).toContain(FRAME));
    expect(host.host(30)!.contains(document.activeElement)).toBe(true);
  });

  it('gives it from one note to another, whose page is far away', async () => {
    const host = await opened();
    const { notes } = host.engine;
    const [near, far] = [notes.add(note(1))!, notes.add(note(30))!];
    notes.goTo(near, { focus: true });
    await host.until(() => expect(focused()).toContain(FRAME));
    notes.goTo(far, { focus: true });
    await host.until(() => expect(host.host(30)?.contains(document.activeElement)).toBe(true));
    expect(focused()).toContain(FRAME);
  });

  it('gives it to a note of a layer that the reader cannot change', async () => {
    const host = await opened();
    const { notes } = host.engine;
    notes.addLayer({ id: 'a', access: 'fixed' });
    const id = notes.add(note(1, { layer: 'a' }))!;
    notes.goTo(id, { focus: true });
    await host.until(() => expect(focused()).toContain(FRAME));
  });

  it('knows what has it in a shadow root of the app', async () => {
    const host = await opened();
    const holder = document.createElement('div');
    const root = holder.attachShadow({ mode: 'open' });
    const [from, to] = [document.createElement('button'), document.createElement('button')];
    await addStyles(root);
    root.append(host.scroller, from, to);
    document.body.append(holder);
    const { notes } = host.engine;
    const [first, second] = [notes.add(note(30))!, notes.add(note(40))!];
    from.focus();
    notes.goTo(first, { focus: true });
    await host.until(() => expect(root.activeElement?.className).toContain(FRAME));
    from.focus();
    notes.goTo(second, { focus: true });
    to.focus();
    await host.until(() => expect(host.host(40)?.querySelector(`.${FRAME}`)).toBeTruthy());
    await frames(2);
    expect(root.activeElement).toBe(to);
    holder.remove();
  });

  it('leaves it where it is, if the app does not ask', async () => {
    const host = await opened();
    const { notes } = host.engine;
    const id = notes.add(note(30))!;
    for (const options of [undefined, {}, { focus: false }, null as never]) {
      notes.goTo(id, options);
      await host.until(() => expect(host.host(30)?.querySelector(`.${FRAME}`)).toBeTruthy());
      await frames(2);
      expect(document.activeElement).toBe(outside);
    }
  });

  it('gives it when the app asks from an event in the pages', async () => {
    const host = await opened();
    const { notes } = host.engine;
    const id = notes.add(note(30))!;
    const inside = host.scroller.firstElementChild!;
    inside.addEventListener('keydown', () => notes.goTo(id, { focus: true }), { once: true });
    inside.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true }));
    await host.until(() => expect(document.activeElement?.classList).toContain(FRAME));
  });

  it.each([
    ['another element has it', () => other.focus()],
    ['another note is selected', (host: EngineHost) => host.engine.notes.select(null)],
    ['the reader goes to another page, beside it', (host: EngineHost) => host.engine.goTo(29)],
    [
      'the reader turns the wheel',
      (host: EngineHost) => host.scroller.dispatchEvent(new WheelEvent('wheel')),
    ],
  ])('does not take it when %s in the meantime', async (_what, meanwhile) => {
    document.body.append(other);
    const host = await opened();
    const { notes } = host.engine;
    const id = notes.add(note(30))!;
    notes.goTo(id, { focus: true });
    meanwhile(host);
    const before = document.activeElement;
    await host.until(() => expect(host.host(30)?.querySelector('[role="img"]')).toBeTruthy());
    notes.select(id);
    await host.until(() => expect(host.host(30)!.querySelector(`.${FRAME}`)).toBeTruthy());
    expect(document.activeElement).toBe(before);
    other.remove();
  });
});

const other = document.createElement('button');
