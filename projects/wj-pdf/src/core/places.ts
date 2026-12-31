import type { Anchor, Place } from './place';
import { computed, signal, untracked, type Signal } from './signals';

/** The oldest goes away. */
const MAX_PLACES = 50;

/** A jump that is on its way. */
interface Coming {
  /** Where the reader waits for it. */
  readonly from: Anchor;
}

/** The hits of a search are one jump. */
interface Searching {
  /** What is looked for, by `===`. */
  readonly asked: unknown;
  /** Where the last hit left the reader. */
  readonly mark: Anchor;
  readonly isAdded: boolean;
}

/**
 * The places from which the reader has jumped, to go back to them: a link, an entry of the outline, a
 * hit of the search, or a jump of the app. It moves nobody: the engine does, and says it here.
 */
export class Places {
  private readonly kept = signal<readonly Anchor[]>([]);
  private readonly coming = signal<Coming | null>(null);
  private searching: Searching | null = null;

  /** A jump is on its way, and the reader is still where they asked for it. */
  private readonly isWaiting = computed(() => {
    const coming = this.coming();
    return !!coming && this.place.isUnmoved(coming.from);
  });

  readonly canGoBack: Signal<boolean> = computed(() => this.kept().length > 0 || this.isWaiting());

  constructor(
    private readonly place: Pick<Place, 'mark' | 'isAt' | 'isUnmoved'>,
    private readonly asked: () => unknown,
  ) {}

  /** A jump begins, and will arrive later. Returns what ends the wait of this jump only. */
  expect(): () => void {
    const coming: Coming = { from: this.place.mark() };
    this.coming.set(coming);
    return () => {
      if (untracked(this.coming) === coming) {
        this.forget();
      }
    };
  }

  /** No jump is on its way any more. */
  forget(): void {
    this.coming.set(null);
  }

  /** The reader was brought away from a place, by anything but a search. */
  jumped(from: Anchor): void {
    this.endSearch();
    if (!this.place.isAt(from)) {
      this.add(from);
    }
  }

  /** The reader was brought to a hit. Only the first one that moves them adds the place. */
  found(from: Anchor): void {
    const asked = this.asked();
    const last = this.searching;
    // Who types the rest of a word is still where the last hit is.
    const isSame = last?.asked === asked || last?.mark === from;
    let isAdded = isSame && !!last?.isAdded;
    if (!isAdded && !this.place.isAt(from)) {
      this.add(from);
      isAdded = true;
    }
    this.searching = { asked, mark: this.place.mark(), isAdded };
  }

  /** The next hit is of another search. */
  endSearch(): void {
    this.searching = null;
  }

  /**
   * Where to go back to: it is not kept any more. `null` when there is nothing, and `'here'` when the
   * jump is still on its way, so it is enough to stop it.
   */
  take(): Anchor | 'here' | null {
    return untracked(() => {
      if (this.isWaiting()) {
        this.endSearch();
        return 'here';
      }
      const kept = this.kept();
      const last = kept.at(-1);
      if (!last) {
        return null;
      }
      this.endSearch();
      this.kept.set(kept.slice(0, -1));
      return last;
    });
  }

  /** They are places of the document that is closing. */
  clear(): void {
    this.forget();
    this.endSearch();
    this.kept.set([]);
  }

  private add(from: Anchor): void {
    this.kept.set([...untracked(this.kept), from].slice(-MAX_PLACES));
  }
}
