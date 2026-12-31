import { deferred } from '../../testing/deferred';
import { pictureOf } from '../../testing/pictures';
import { pictureSize } from './picture-size';
import { SignatureMaker } from './signature-maker';

afterEach(() => {
  vi.restoreAllMocks();
});

function draw({ pad }: SignatureMaker): void {
  vi.spyOn(Element.prototype, 'setPointerCapture').mockReturnValue(undefined);
  const press = (event: PointerEvent) => pad.press(event);
  document.body.addEventListener('pointerdown', press, { once: true });
  document.body.dispatchEvent(new PointerEvent('pointerdown'));
}

describe('SignatureMaker', () => {
  it('makes what is drawn, with its name or the usual one', () => {
    const maker = new SignatureMaker();
    expect(maker.isReady()).toBe(false);
    expect(maker.make('Signature')).toBeNull();
    draw(maker);
    expect(maker.isReady()).toBe(true);
    expect(maker.make('Signature')).toMatchObject({ name: 'Signature' });
    maker.name.set(' Of Ada ');
    const made = maker.make('Signature')!;
    expect(made.name).toBe('Of Ada');
    expect(pictureSize(made.data)).not.toBeNull();
  });

  it('makes what is typed, which is its name', () => {
    const maker = new SignatureMaker();
    maker.way.set('type');
    maker.name.set('Another');
    maker.text.set('  ');
    expect(maker.isReady()).toBe(false);
    maker.text.set(' Ada ');
    expect(maker.make('Signature')).toMatchObject({ name: 'Ada' });
    maker.text.set('\u200b');
    expect(maker.make('Signature')).toBeNull();
  });

  it('has the colour of the ink', () => {
    const maker = new SignatureMaker();
    maker.way.set('type');
    maker.text.set('Ada');
    const black = maker.make('')!.data;
    maker.color.set('#c92a2a');
    expect(maker.make('')!.data).not.toBe(black);
  });

  it('has the picture of a file, and tells one that is wrong', async () => {
    const maker = new SignatureMaker();
    maker.way.set('load');
    await maker.load(new Blob(['no picture']));
    expect([maker.isWrong(), maker.isReady()]).toEqual([true, false]);
    await maker.load(await pictureOf('png', 40, 20));
    expect([maker.isWrong(), maker.isReady()]).toEqual([false, true]);
    expect(maker.make('Signature')).toEqual({ name: 'Signature', data: maker.loaded() });
    // Each way has its own.
    maker.way.set('draw');
    expect(maker.isReady()).toBe(false);
  });

  it('has nothing while it reads a file, not the one before', async () => {
    const maker = new SignatureMaker();
    maker.choose('load');
    await maker.load(await pictureOf('png', 40, 20));
    const read = maker.load(await pictureOf('png', 20, 20));
    expect(maker.isReady()).toBe(false);
    await read;
    expect(maker.isReady()).toBe(true);
  });

  it('takes a new line after the pad went away under a finger', () => {
    const maker = new SignatureMaker();
    draw(maker);
    maker.choose('type');
    maker.choose('draw');
    draw(maker);
    expect(maker.pad.path().split('M')).toHaveLength(3);
  });

  it('has the last file, also when another one takes longer', async () => {
    const maker = new SignatureMaker();
    const slow = await pictureOf('png', 40, 20);
    const bytes = await slow.arrayBuffer();
    const arrival = deferred<ArrayBuffer>();
    vi.spyOn(slow, 'arrayBuffer').mockReturnValue(arrival.promise);
    const first = maker.load(slow);
    await maker.load(await pictureOf('png', 10, 10));
    arrival.resolve(bytes);
    await first;
    expect(pictureSize(maker.loaded()!)).toEqual({ width: 10, height: 10 });
  });
});
