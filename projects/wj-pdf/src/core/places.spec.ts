import { columnLayout, type Size } from './layout';
import { Place } from './place';
import { Places } from './places';
import { computed, signal } from './signals';

const PAGE: Size = { width: 600, height: 800 };
const FIRST = { query: 'one' };
const SECOND = { query: 'two' };

/** A reader who is moved by jumps, as the engine does it. */
class Jumper {
  readonly place = new Place(
    computed(() =>
      columnLayout(
        Array.from({ length: 200 }, () => PAGE),
        1,
      ),
    ),
    signal(700),
    signal(900),
  );
  asked: unknown = FIRST;
  readonly places = new Places(this.place, () => this.asked);

  goTo(page: number, position?: number): void {
    this.place.goTo(page, position);
    this.place.restore({ top: this.place.edge(), left: 0 });
  }

  jump(page: number, position?: number): void {
    const from = this.place.mark();
    this.goTo(page, position);
    this.places.jumped(from);
  }

  hit(page: number, asked = this.asked): void {
    this.asked = asked;
    const from = this.place.mark();
    this.goTo(page);
    this.places.found(from);
  }

  /** The pages where `back` goes, one after the other. */
  backs(): number[] {
    const pages: number[] = [];
    for (let to = this.places.take(); to && to !== 'here'; to = this.places.take()) {
      this.place.returnTo(to);
      pages.push(this.place.page());
    }
    return pages;
  }
}

describe('Places', () => {
  let reader: Jumper;

  beforeEach(() => {
    reader = new Jumper();
  });

  it('have nothing to go back to at the start', () => {
    expect(reader.places.canGoBack()).toBe(false);
    expect(reader.places.take()).toBeNull();
  });

  it('go back through the jumps, the last one first', () => {
    reader.jump(10);
    reader.goTo(12);
    reader.jump(50);
    expect(reader.places.canGoBack()).toBe(true);
    expect(reader.backs()).toEqual([12, 1]);
    expect(reader.places.canGoBack()).toBe(false);
  });

  it('do not keep a jump that moves nobody', () => {
    reader.jump(1);
    reader.jump(1, 0.001);
    expect(reader.places.canGoBack()).toBe(false);
  });

  it('keep the last 50', () => {
    for (let page = 2; page < 80; page++) {
      reader.jump(page);
    }
    const pages = reader.backs();
    expect(pages).toHaveLength(50);
    expect(pages.at(-1)).toBe(29);
  });

  it('forget everything with the document', () => {
    reader.jump(10);
    reader.places.expect();
    reader.places.clear();
    expect(reader.places.canGoBack()).toBe(false);
    expect(reader.places.take()).toBeNull();
  });
});

describe('Places with a jump on its way', () => {
  let reader: Jumper;

  beforeEach(() => {
    reader = new Jumper();
  });

  it('have only to stop it', () => {
    reader.jump(10);
    const end = reader.places.expect();
    expect(reader.places.take()).toBe('here');
    end();
    expect(reader.backs()).toEqual([1]);
  });

  it('do not wait any more when the reader moves', () => {
    reader.places.expect();
    expect(reader.places.canGoBack()).toBe(true);
    reader.goTo(3);
    expect(reader.places.canGoBack()).toBe(false);
  });

  it('end the wait of that jump, and not of the next one', () => {
    const endFirst = reader.places.expect();
    const endSecond = reader.places.expect();
    endFirst();
    expect(reader.places.canGoBack()).toBe(true);
    endSecond();
    expect(reader.places.canGoBack()).toBe(false);
  });
});

describe('Places with a search', () => {
  let reader: Jumper;

  beforeEach(() => {
    reader = new Jumper();
    reader.goTo(5);
  });

  it('are one for all the hits of a text, also when the reader scrolls between two', () => {
    reader.hit(10);
    reader.hit(20);
    reader.goTo(25);
    reader.hit(30);
    expect(reader.backs()).toEqual([5]);
  });

  it('wait for the first hit that moves the reader', () => {
    reader.hit(5);
    expect(reader.places.canGoBack()).toBe(false);
    reader.goTo(6);
    reader.hit(10);
    reader.hit(20);
    expect(reader.backs()).toEqual([6]);
  });

  it('are one for who is still typing', () => {
    reader.hit(10);
    reader.hit(20, SECOND);
    expect(reader.backs()).toEqual([5]);
  });

  it('are two for another text after the reader has moved', () => {
    reader.hit(10);
    reader.goTo(11);
    reader.hit(20, SECOND);
    expect(reader.backs()).toEqual([11, 5]);
  });

  it('are two after the text was emptied', () => {
    reader.hit(10);
    reader.places.endSearch();
    reader.hit(20);
    expect(reader.backs()).toEqual([10, 5]);
  });

  it('are two after another jump', () => {
    reader.hit(10);
    reader.jump(15);
    reader.hit(20);
    expect(reader.backs()).toEqual([15, 10, 5]);
  });

  it('are two after going back', () => {
    reader.hit(10);
    const from = reader.places.take();
    expect(from).toEqual(expect.objectContaining({ index: 4 }));
    reader.goTo(5);
    reader.hit(20);
    expect(reader.backs()).toEqual([5]);
  });

  it('are two after a hit on its way was stopped', () => {
    reader.hit(10);
    reader.places.expect();
    expect(reader.places.take()).toBe('here');
    reader.places.forget();
    reader.hit(20);
    expect(reader.backs()).toEqual([10, 5]);
  });
});
